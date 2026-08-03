import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth';
import prisma from '../config/db';
import { PredictiveService } from '../services/predictiveService';
import { SeatingService } from '../services/seatingService';
import { MarketingService } from '../services/marketingService';

const router = Router();

// GET all branches for a restaurant (owner only for now, will expand)
router.get('/branches', authenticate, async (req: any, res) => {
  try {
    const branches = await prisma.branch.findMany({
      include: {
        restaurant: { select: { name: true } },
        _count: { select: { tables: true, reservations: true } }
      }
    });
    res.json({ branches });
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch branches' });
  }
});

// GET logged-in customer's own reservations
router.get('/reservations/my', authenticate, async (req: any, res) => {
  try {
    const reservations = await prisma.reservation.findMany({
      where: {
        customerId: req.user?.id,
      },
      include: {
        branch: {
          select: {
            name: true,
            address: true,
            phone: true,
          },
        },
        table: {
          select: {
            name: true,
            section: true,
          },
        },
      },
      orderBy: {
        reservationTime: 'desc',
      },
    });
    res.json({ reservations });
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch your reservations' });
  }
});

// GET tables for a specific branch
router.get('/branches/:branchId/tables', authenticate, async (req, res) => {
  try {
    const tables = await prisma.table.findMany({
      where: { branchId: req.params.branchId },
      orderBy: { name: 'asc' }
    });
    res.json({ tables });
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch tables' });
  }
});

// PATCH update table status (host/manager only)
router.patch(
  '/tables/:tableId/status',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER', 'HOST']),
  async (req, res) => {
    const { status } = req.body;
    const validStatuses = ['AVAILABLE', 'OCCUPIED', 'RESERVED', 'DIRTY'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: 'Invalid table status' });
    }
    try {
      const table = await prisma.table.update({
        where: { id: req.params.tableId },
        data: { status }
      });

      const io = req.app.get('io');
      if (io) {
        io.to(table.branchId).emit('table_update', { tableId: table.id, status: table.status });
      }

      res.json({ table });
    } catch (err) {
      res.status(500).json({ message: 'Failed to update table status' });
    }
  }
);

// GET today's reservations for a branch
router.get('/branches/:branchId/reservations/today', authenticate, async (req, res) => {
  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);

    const reservations = await prisma.reservation.findMany({
      where: {
        branchId: req.params.branchId,
        reservationTime: { gte: startOfDay, lte: endOfDay }
      },
      include: {
        table: { select: { name: true, section: true } }
      },
      orderBy: { reservationTime: 'asc' }
    });
    res.json({ reservations });
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch reservations' });
  }
});

// POST create a new reservation
router.post('/branches/:branchId/reservations', authenticate, async (req: any, res) => {
  const {
    guestName, guestEmail, guestPhone,
    partySize, reservationTime, specialRequests, durationMinutes
  } = req.body;

  if (!guestName || !guestPhone || !partySize || !reservationTime) {
    return res.status(400).json({ message: 'Name, phone, party size, and time are required' });
  }

  try {
    const pSize = Number(partySize);
    const dMinutes = Number(durationMinutes) || 90;
    const rTime = new Date(reservationTime);

    // Auto-assign best available table using SeatingService
    const assignedTable = await SeatingService.findOptimalTable(
      req.params.branchId,
      pSize,
      rTime,
      dMinutes
    );

    // Calculate AI No-Show Risk using PredictiveService
    const { riskScore, noShowProbability } = await PredictiveService.calculateNoShowRisk({
      customerId: req.user?.role === 'CUSTOMER' ? req.user.id : null,
      guestPhone,
      guestEmail,
      partySize: pSize,
      reservationTime: rTime,
      specialRequests,
    });

    const reservation = await prisma.reservation.create({
      data: {
        branchId: req.params.branchId,
        customerId: req.user?.role === 'CUSTOMER' ? req.user.id : null,
        guestName,
        guestEmail,
        guestPhone,
        partySize: pSize,
        reservationTime: rTime,
        durationMinutes: dMinutes,
        specialRequests,
        tableId: assignedTable?.id || null,
        status: assignedTable ? 'CONFIRMED' : 'PENDING',
        riskScore,
        noShowProbability,
      },
      include: { table: { select: { name: true } } }
    });

    // If table was auto-assigned, mark it as RESERVED
    if (assignedTable) {
      await prisma.table.update({
        where: { id: assignedTable.id },
        data: { status: 'RESERVED' }
      });
    }

    // Emit real-time event
    const io = req.app.get('io');
    if (io) {
      io.to(req.params.branchId).emit('reservation_update', { action: 'created', reservation });
      if (assignedTable) {
        io.to(req.params.branchId).emit('table_update', { tableId: assignedTable.id, status: 'RESERVED' });
      }
    }

    // Send confirmation email with QR code
    if (reservation.guestEmail) {
      MarketingService.sendReservationConfirmation(reservation).catch(err => {
        console.error('Failed to send reservation confirmation email:', err);
      });
    }

    res.status(201).json({ reservation });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to create reservation' });
  }
});

// PATCH cancel a reservation
router.patch(
  '/reservations/:reservationId/cancel',
  authenticate,
  async (req: any, res) => {
    try {
      const reservation = await prisma.reservation.findUnique({
        where: { id: req.params.reservationId },
      });

      if (!reservation) {
        return res.status(404).json({ message: 'Reservation not found' });
      }

      if (['CANCELLED', 'COMPLETED', 'NO_SHOW'].includes(reservation.status)) {
        return res.status(400).json({ message: 'Reservation cannot be cancelled in its current state' });
      }

      const updated = await prisma.reservation.update({
        where: { id: req.params.reservationId },
        data: { status: 'CANCELLED' },
      });

      // Free the table if one was assigned
      if (reservation.tableId) {
        await prisma.table.update({
          where: { id: reservation.tableId },
          data: { status: 'AVAILABLE' },
        });
        const io = req.app.get('io');
        if (io) {
          io.to(reservation.branchId).emit('table_update', { tableId: reservation.tableId, status: 'AVAILABLE' });
        }
      }

      const io = req.app.get('io');
      if (io) {
        io.to(reservation.branchId).emit('reservation_update', { action: 'cancelled', reservationId: reservation.id });
      }

      res.json({ reservation: updated, message: 'Reservation cancelled successfully' });
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: 'Failed to cancel reservation' });
    }
  }
);

// POST check-in a reservation (host/employee only)
router.post(
  '/reservations/:reservationId/check-in',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER', 'HOST']),
  async (req: any, res) => {
    try {
      const reservation = await prisma.reservation.findUnique({
        where: { id: req.params.reservationId },
      });

      if (!reservation) {
        return res.status(404).json({ message: 'Reservation not found' });
      }

      if (reservation.status === 'SEATED') {
        return res.status(400).json({ message: 'Reservation is already seated' });
      }

      if (['CANCELLED', 'COMPLETED', 'NO_SHOW'].includes(reservation.status)) {
        return res.status(400).json({ message: `Cannot check-in a reservation that is ${reservation.status}` });
      }

      let tableId = reservation.tableId;
      const io = req.app.get('io');

      if (!tableId) {
        // Try to auto-assign a table now using SeatingService
        const optimalTable = await SeatingService.findOptimalTable(
          reservation.branchId,
          reservation.partySize,
          new Date(),
          reservation.durationMinutes
        );
        if (optimalTable) {
          tableId = optimalTable.id;
        } else {
          return res.status(400).json({
            message: 'No table is currently available for this reservation size. Please assign a table manually.',
            requireManualTable: true
          });
        }
      }

      // Update reservation status to SEATED
      const updated = await prisma.reservation.update({
        where: { id: req.params.reservationId },
        data: {
          status: 'SEATED',
          tableId: tableId
        },
        include: { table: { select: { name: true, section: true } } }
      });

      // Update the table status to OCCUPIED
      if (tableId) {
        await prisma.table.update({
          where: { id: tableId },
          data: { status: 'OCCUPIED' }
        });
        if (io) {
          io.to(reservation.branchId).emit('table_update', { tableId, status: 'OCCUPIED' });
        }
      }

      if (io) {
        io.to(reservation.branchId).emit('reservation_update', { action: 'checkin', reservation: updated });
      }

      res.json({ reservation: updated, message: 'Guest checked in and seated successfully' });
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: 'Failed to check-in reservation' });
    }
  }
);

// PATCH modify a reservation (time, party size, special requests, status, tableId)
router.patch(
  '/reservations/:reservationId',
  authenticate,
  async (req: any, res) => {
    const { reservationTime, partySize, specialRequests, durationMinutes, status, tableId } = req.body;
    const isEmployee = ['ADMIN', 'OWNER', 'MANAGER', 'HOST'].includes(req.user?.role);

    try {
      const reservation = await prisma.reservation.findUnique({
        where: { id: req.params.reservationId },
      });

      if (!reservation) {
        return res.status(404).json({ message: 'Reservation not found' });
      }

      // Customer check: customers can only cancel or modify their own pending/confirmed reservation
      if (!isEmployee) {
        if (reservation.customerId !== req.user?.id) {
          return res.status(403).json({ message: 'Unauthorized' });
        }
        if (status && status !== 'CANCELLED') {
          return res.status(403).json({ message: 'Customers can only cancel reservations' });
        }
        if (tableId) {
          return res.status(403).json({ message: 'Customers cannot assign tables' });
        }
        if (['CANCELLED', 'COMPLETED', 'NO_SHOW', 'SEATED'].includes(reservation.status)) {
          return res.status(400).json({ message: 'Cannot modify reservation in its current state' });
        }
      }

      const updateData: any = {};
      if (reservationTime) updateData.reservationTime = new Date(reservationTime);
      if (partySize) updateData.partySize = Number(partySize);
      if (specialRequests !== undefined) updateData.specialRequests = specialRequests;
      if (durationMinutes) updateData.durationMinutes = Number(durationMinutes);
      
      const newStatus = status || reservation.status;
      if (status) updateData.status = status;

      // Recalculate AI Risk score if critical fields change
      if (reservationTime || partySize || specialRequests !== undefined) {
        const { riskScore, noShowProbability } = await PredictiveService.calculateNoShowRisk({
          customerId: reservation.customerId,
          guestPhone: reservation.guestPhone,
          guestEmail: reservation.guestEmail,
          partySize: partySize ? Number(partySize) : reservation.partySize,
          reservationTime: reservationTime ? new Date(reservationTime) : reservation.reservationTime,
          specialRequests: specialRequests !== undefined ? specialRequests : reservation.specialRequests,
        });
        updateData.riskScore = riskScore;
        updateData.noShowProbability = noShowProbability;
      }

      const io = req.app.get('io');
      let oldTableId = reservation.tableId;
      let targetTableId = tableId !== undefined ? tableId : oldTableId;

      // Handle tableId changes
      if (tableId !== undefined && tableId !== oldTableId) {
        updateData.tableId = tableId; // could be null

        // Free the old table
        if (oldTableId) {
          await prisma.table.update({
            where: { id: oldTableId },
            data: { status: 'AVAILABLE' },
          });
          if (io) {
            io.to(reservation.branchId).emit('table_update', { tableId: oldTableId, status: 'AVAILABLE' });
          }
        }

        // Occupy/Reserve the new table if not null
        if (tableId) {
          const tStatus = newStatus === 'SEATED' ? 'OCCUPIED' : (['CANCELLED', 'COMPLETED', 'NO_SHOW'].includes(newStatus) ? 'AVAILABLE' : 'RESERVED');
          await prisma.table.update({
            where: { id: tableId },
            data: { status: tStatus },
          });
          if (io) {
            io.to(reservation.branchId).emit('table_update', { tableId, status: tStatus });
          }
        }
      }

      // Handle status changes (if table didn't change, but status did)
      if (status && status !== reservation.status && (tableId === undefined || tableId === oldTableId)) {
        if (targetTableId) {
          let tStatus = 'RESERVED';
          if (status === 'SEATED') tStatus = 'OCCUPIED';
          else if (status === 'COMPLETED') tStatus = 'DIRTY';
          else if (['CANCELLED', 'NO_SHOW'].includes(status)) tStatus = 'AVAILABLE';

          await prisma.table.update({
            where: { id: targetTableId },
            data: { status: tStatus },
          });
          if (io) {
            io.to(reservation.branchId).emit('table_update', { tableId: targetTableId, status: tStatus });
          }
        }
      }

      // If party size changed and table was NOT manually updated
      if (partySize && Number(partySize) !== reservation.partySize && tableId === undefined) {
        // Free old table
        if (oldTableId) {
          await prisma.table.update({
            where: { id: oldTableId },
            data: { status: 'AVAILABLE' },
          });
          if (io) {
            io.to(reservation.branchId).emit('table_update', { tableId: oldTableId, status: 'AVAILABLE' });
          }
        }

        // Find optimal table using SeatingService
        const newTable = await SeatingService.findOptimalTable(
          reservation.branchId,
          Number(partySize),
          reservationTime ? new Date(reservationTime) : reservation.reservationTime,
          durationMinutes ? Number(durationMinutes) : reservation.durationMinutes
        );

        updateData.tableId = newTable?.id || null;

        if (newTable) {
          const tStatus = newStatus === 'SEATED' ? 'OCCUPIED' : (['CANCELLED', 'COMPLETED', 'NO_SHOW'].includes(newStatus) ? 'AVAILABLE' : 'RESERVED');
          await prisma.table.update({
            where: { id: newTable.id },
            data: { status: tStatus },
          });
          if (io) {
            io.to(reservation.branchId).emit('table_update', { tableId: newTable.id, status: tStatus });
          }
        }
      }

      const updated = await prisma.reservation.update({
        where: { id: req.params.reservationId },
        data: updateData,
        include: { table: { select: { name: true, section: true } } },
      });

      if (io) {
        io.to(reservation.branchId).emit('reservation_update', { action: 'modified', reservation: updated });
      }

      res.json({ reservation: updated, message: 'Reservation updated successfully' });
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: 'Failed to modify reservation' });
    }
  }
);

// POST walk-in: instant seat a guest without a reservation
router.post(
  '/branches/:branchId/walkin',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER', 'HOST']),
  async (req: any, res) => {
    const { guestName, guestPhone, partySize } = req.body;

    if (!guestName || !partySize) {
      return res.status(400).json({ message: 'Guest name and party size are required' });
    }

    try {
      // Find best available table
      const bestTable = await prisma.table.findFirst({
        where: {
          branchId: req.params.branchId,
          status: 'AVAILABLE',
          capacity: { gte: Number(partySize) },
        },
        orderBy: { capacity: 'asc' },
      });

      if (!bestTable) {
        return res.status(400).json({
          message: 'No suitable table available. Consider adding the guest to the waitlist.',
          suggestWaitlist: true,
        });
      }

      // Create a SEATED reservation immediately
      const reservation = await prisma.reservation.create({
        data: {
          branchId: req.params.branchId,
          guestName,
          guestPhone: guestPhone || 'Walk-in',
          partySize: Number(partySize),
          reservationTime: new Date(),
          tableId: bestTable.id,
          status: 'SEATED',
          durationMinutes: 90,
        },
        include: { table: { select: { name: true, section: true } } },
      });

      // Mark table as OCCUPIED
      await prisma.table.update({
        where: { id: bestTable.id },
        data: { status: 'OCCUPIED' },
      });

      const io = req.app.get('io');
      if (io) {
        io.to(req.params.branchId).emit('table_update', { tableId: bestTable.id, status: 'OCCUPIED' });
        io.to(req.params.branchId).emit('reservation_update', { action: 'walkin', reservation });
      }

      res.status(201).json({ reservation, message: `Seated at ${bestTable.name}` });
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: 'Failed to seat walk-in guest' });
    }
  }
);

// GET all reservations for a branch (paginated)
router.get('/branches/:branchId/reservations', authenticate, async (req, res) => {
  try {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 20;
    const status = req.query.status as string | undefined;
    const skip = (page - 1) * limit;

    const where: any = { branchId: req.params.branchId };
    if (status) where.status = status;

    const [reservations, total] = await Promise.all([
      prisma.reservation.findMany({
        where,
        include: { table: { select: { name: true, section: true } } },
        orderBy: { reservationTime: 'desc' },
        skip,
        take: limit,
      }),
      prisma.reservation.count({ where }),
    ]);

    res.json({ reservations, total, page, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch reservations' });
  }
});

// GET dashboard stats for a branch
router.get('/branches/:branchId/stats', authenticate, async (req, res) => {
  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);

    const [totalTables, occupiedTables, todayReservations, waitlistCount] = await Promise.all([
      prisma.table.count({ where: { branchId: req.params.branchId } }),
      prisma.table.count({ where: { branchId: req.params.branchId, status: 'OCCUPIED' } }),
      prisma.reservation.count({
        where: {
          branchId: req.params.branchId,
          reservationTime: { gte: startOfDay, lte: endOfDay },
          status: { notIn: ['CANCELLED', 'NO_SHOW'] }
        }
      }),
      prisma.waitlist.count({
        where: { branchId: req.params.branchId, status: 'WAITING' }
      })
    ]);

    const occupancyRate = totalTables > 0
      ? Math.round((occupiedTables / totalTables) * 100)
      : 0;

    res.json({
      stats: {
        totalTables,
        occupiedTables,
        occupancyRate,
        todayReservations,
        waitlistCount
      }
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch stats' });
  }
});

router.get(
  '/branches/:branchId/predictive-analytics',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER', 'HOST']),
  async (req, res) => {
    try {
      const data = await PredictiveService.getPredictiveAnalytics(req.params.branchId);
      res.json(data);
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to fetch predictive analytics' });
    }
  }
);

router.get(
  '/branches/:branchId/reports/daily',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER', 'HOST']),
  async (req, res) => {
    try {
      const branchId = req.params.branchId;
      const reservations = await prisma.reservation.findMany({
        where: { branchId },
        include: { table: { select: { name: true } } },
        orderBy: { reservationTime: 'asc' },
      });

      // Generate CSV content
      let csv = 'Reservation ID,Guest Name,Phone,Email,Party Size,Date,Time,Table,Status,No-Show Probability,Risk Score,Special Requests\n';
      for (const resv of reservations) {
        const dateStr = new Date(resv.reservationTime).toLocaleDateString('en-US');
        const timeStr = new Date(resv.reservationTime).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
        
        // Escape commas and quotes for CSV safety
        const name = `"${(resv.guestName || 'Guest').replace(/"/g, '""')}"`;
        const phone = `"${(resv.guestPhone || 'N/A').replace(/"/g, '""')}"`;
        const email = `"${(resv.guestEmail || 'N/A').replace(/"/g, '""')}"`;
        const table = `"${(resv.table?.name || 'Unassigned').replace(/"/g, '""')}"`;
        const requests = `"${(resv.specialRequests || '').replace(/"/g, '""')}"`;

        csv += `${resv.id},${name},${phone},${email},${resv.partySize},${dateStr},${timeStr},${table},${resv.status},${resv.noShowProbability},${resv.riskScore},${requests}\n`;
      }

      // Send file stream
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=daily-report-${branchId}-${new Date().toISOString().split('T')[0]}.csv`);
      res.status(200).send(csv);
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to generate report' });
    }
  }
);

export default router;

