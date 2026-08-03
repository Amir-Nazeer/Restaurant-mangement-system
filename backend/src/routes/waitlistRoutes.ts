import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth';
import prisma from '../config/db';

const router = Router();

// GET waitlist for a branch
router.get('/branches/:branchId/waitlist', authenticate, async (req, res) => {
  try {
    const waitlist = await prisma.waitlist.findMany({
      where: {
        branchId: req.params.branchId,
        status: 'WAITING',
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ waitlist });
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch waitlist' });
  }
});

// POST add guest to waitlist
router.post('/branches/:branchId/waitlist', authenticate, async (req: any, res) => {
  const { guestName, guestPhone, partySize } = req.body;

  if (!guestName || !guestPhone || !partySize) {
    return res.status(400).json({ message: 'Name, phone, and party size are required' });
  }

  try {
    // Estimate wait time based on current waiting count
    const currentWaiting = await prisma.waitlist.count({
      where: { branchId: req.params.branchId, status: 'WAITING' },
    });
    const estimatedWait = (currentWaiting + 1) * 15; // ~15 min per party

    const entry = await prisma.waitlist.create({
      data: {
        branchId: req.params.branchId,
        customerId: req.user?.role === 'CUSTOMER' ? req.user.id : null,
        guestName,
        guestPhone,
        partySize: Number(partySize),
        estimatedWaitMinutes: estimatedWait,
        status: 'WAITING',
      },
    });

    // Emit real-time event if io is available
    const io = req.app.get('io');
    if (io) {
      io.to(req.params.branchId).emit('waitlist_update', { action: 'added', entry });
    }

    res.status(201).json({ entry });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to add to waitlist' });
  }
});

// PATCH seat a waitlist guest (convert to reservation)
router.patch(
  '/waitlist/:waitlistId/seat',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER', 'HOST']),
  async (req: any, res) => {
    try {
      const waitlistEntry = await prisma.waitlist.findUnique({
        where: { id: req.params.waitlistId },
      });

      if (!waitlistEntry || waitlistEntry.status !== 'WAITING') {
        return res.status(400).json({ message: 'Waitlist entry not found or already processed' });
      }

      // Find best available table
      const bestTable = await prisma.table.findFirst({
        where: {
          branchId: waitlistEntry.branchId,
          status: 'AVAILABLE',
          capacity: { gte: waitlistEntry.partySize },
        },
        orderBy: { capacity: 'asc' },
      });

      if (!bestTable) {
        return res.status(400).json({ message: 'No suitable table available right now' });
      }

      // Create a walk-in reservation
      const reservation = await prisma.reservation.create({
        data: {
          branchId: waitlistEntry.branchId,
          customerId: waitlistEntry.customerId,
          guestName: waitlistEntry.guestName,
          guestPhone: waitlistEntry.guestPhone,
          partySize: waitlistEntry.partySize,
          reservationTime: new Date(),
          tableId: bestTable.id,
          status: 'SEATED',
          durationMinutes: 90,
        },
        include: { table: { select: { name: true } } },
      });

      // Update table status to OCCUPIED
      await prisma.table.update({
        where: { id: bestTable.id },
        data: { status: 'OCCUPIED' },
      });

      // Mark waitlist entry as SEATED
      await prisma.waitlist.update({
        where: { id: req.params.waitlistId },
        data: { status: 'SEATED' },
      });

      // Emit real-time events
      const io = req.app.get('io');
      if (io) {
        io.to(waitlistEntry.branchId).emit('waitlist_update', { action: 'seated', entryId: waitlistEntry.id });
        io.to(waitlistEntry.branchId).emit('table_update', { tableId: bestTable.id, status: 'OCCUPIED' });
        io.to(waitlistEntry.branchId).emit('reservation_update', { action: 'created', reservation });
      }

      res.json({ reservation, seatedTable: bestTable.name });
    } catch (err) {
      console.error(err);
      res.status(500).json({ message: 'Failed to seat guest' });
    }
  }
);

// DELETE cancel waitlist entry
router.delete(
  '/waitlist/:waitlistId',
  authenticate,
  async (req: any, res) => {
    try {
      const entry = await prisma.waitlist.findUnique({ where: { id: req.params.waitlistId } });
      if (!entry) return res.status(404).json({ message: 'Waitlist entry not found' });

      await prisma.waitlist.update({
        where: { id: req.params.waitlistId },
        data: { status: 'CANCELLED' },
      });

      const io = req.app.get('io');
      if (io) {
        io.to(entry.branchId).emit('waitlist_update', { action: 'cancelled', entryId: entry.id });
      }

      res.json({ message: 'Removed from waitlist' });
    } catch (err) {
      res.status(500).json({ message: 'Failed to remove from waitlist' });
    }
  }
);

export default router;
