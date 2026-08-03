import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth';
import prisma from '../config/db';
import PDFDocument from 'pdfkit';

const router = Router();

// ─── GET /api/receipts/:reservationId ───────────────────────────────────────
// Generate and download a PDF receipt for a completed reservation
router.get(
  '/:reservationId',
  authenticate,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { reservationId } = req.params;

      const reservation = await prisma.reservation.findUnique({
        where: { id: reservationId },
        include: {
          branch: true,
          customer: true,
        },
      });

      if (!reservation) {
        res.status(404).json({ message: 'Reservation not found' });
        return;
      }

      if (reservation.status !== 'COMPLETED') {
        res.status(400).json({ message: 'Can only generate receipts for completed reservations' });
        return;
      }

      // Customer Profile to fetch loyalty points
      let loyaltyPoints = 0;
      if (reservation.customerId) {
        const profile = await prisma.customerProfile.findUnique({
          where: { userId: reservation.customerId }
        });
        if (profile) loyaltyPoints = profile.loyaltyPoints;
      }

      // Generate PDF
      const doc = new PDFDocument({ margin: 50 });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=receipt-${reservationId.substring(0,8)}.pdf`);
      doc.pipe(res);

      // Header
      doc.fontSize(20).text(`AI ROS - ${reservation.branch.name}`, { align: 'center' });
      doc.moveDown();
      doc.fontSize(12).text(`Receipt for Reservation: #${reservationId.substring(0,8).toUpperCase()}`, { align: 'center' });
      doc.text(`Date: ${new Date().toLocaleDateString()}`, { align: 'center' });
      doc.moveDown(2);

      // Guest Details
      doc.fontSize(14).text('Guest Details', { underline: true });
      doc.fontSize(12).text(`Name: ${reservation.guestName}`);
      doc.text(`Email: ${reservation.guestEmail || 'N/A'}`);
      doc.text(`Phone: ${reservation.guestPhone || 'N/A'}`);
      doc.moveDown();

      // Reservation Details
      doc.fontSize(14).text('Dining Details', { underline: true });
      doc.fontSize(12).text(`Date & Time: ${reservation.reservationTime.toLocaleString()}`);
      doc.text(`Party Size: ${reservation.partySize} Guests`);
      doc.text(`Assigned Table: ${reservation.assignedTable || 'N/A'}`);
      doc.text(`Status: ${reservation.status}`);
      doc.moveDown();

      // Billing (Simulated for now, as we don't have a full POS integrated)
      const basePrice = 50 * reservation.partySize;
      const tax = basePrice * 0.1;
      const total = basePrice + tax;

      doc.fontSize(14).text('Billing Summary', { underline: true });
      doc.fontSize(12).text(`Subtotal: $${basePrice.toFixed(2)}`);
      doc.text(`Tax (10%): $${tax.toFixed(2)}`);
      doc.fontSize(14).text(`Total Paid: $${total.toFixed(2)}`, { bold: true });
      doc.moveDown();

      // Loyalty Points
      if (reservation.customerId) {
        doc.fontSize(12).text(`You earned loyalty points for this visit!`, { align: 'center', italic: true });
        doc.text(`Current Loyalty Points Balance: ${loyaltyPoints}`, { align: 'center', bold: true });
        doc.moveDown();
      }

      // Footer
      doc.fontSize(10).text('Thank you for dining with us!', { align: 'center' });
      doc.text('Powered by AI Restaurant Operating System', { align: 'center', italic: true });

      doc.end();
    } catch (err: any) {
      console.error('Error generating receipt:', err);
      // We cannot easily send JSON after piping, but if we haven't piped yet we can.
      if (!res.headersSent) {
        res.status(500).json({ message: 'Failed to generate receipt' });
      }
    }
  }
);

export default router;
