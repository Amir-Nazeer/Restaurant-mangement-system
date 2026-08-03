import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth';
import { StripeService } from '../services/stripeService';

const router = Router();

// ─── GET /api/payments/status ────────────────────────────────────────────────
// Check if Stripe is configured
router.get('/status', async (_req: Request, res: Response) => {
  res.json({
    stripeEnabled: StripeService.isEnabled(),
    mode: StripeService.isEnabled() ? 'live' : 'simulation',
  });
});

// ─── GET /api/payments/summary ───────────────────────────────────────────────
// Payment summary for a branch
router.get(
  '/summary',
  authenticate,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { branchId } = req.query;
      if (!branchId) { res.status(400).json({ message: 'branchId required' }); return; }
      const summary = await StripeService.getPaymentSummary(branchId as string);
      res.json(summary);
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to fetch payment summary' });
    }
  }
);

// ─── POST /api/payments/create-deposit-session ───────────────────────────────
// Create a Stripe checkout session for a reservation deposit
router.post(
  '/create-deposit-session',
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { reservationId, depositAmount } = req.body;
      if (!reservationId || !depositAmount) {
        res.status(400).json({ message: 'reservationId and depositAmount required' }); return;
      }

      // Fetch reservation details
      const prisma = (await import('../config/db')).default;
      const reservation = await prisma.reservation.findUnique({
        where: { id: reservationId },
        include: { branch: true },
      });
      if (!reservation) { res.status(404).json({ message: 'Reservation not found' }); return; }

      const session = await StripeService.createDepositSession({
        reservationId,
        branchName: reservation.branch.name,
        guestName: reservation.guestName || 'Guest',
        guestEmail: reservation.guestEmail || 'guest@example.com',
        partySize: reservation.partySize,
        reservationTime: reservation.reservationTime,
        depositAmount: Number(depositAmount),
      });

      res.json({
        sessionId: session.sessionId,
        url: session.url,
        mock: session.mock || false,
        message: session.mock
          ? 'Payment simulated (Stripe not configured). Add STRIPE_SECRET_KEY to enable real payments.'
          : 'Checkout session created. Redirect user to the URL.',
      });
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to create payment session' });
    }
  }
);

// ─── POST /api/payments/refund ────────────────────────────────────────────────
// Refund a deposit for a reservation
router.post(
  '/refund',
  authenticate,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { reservationId } = req.body;
      if (!reservationId) { res.status(400).json({ message: 'reservationId required' }); return; }
      const result = await StripeService.refundDeposit(reservationId);
      if (!result.refunded) {
        res.status(400).json({ message: 'No deposit to refund for this reservation' }); return;
      }
      res.json({
        ...result,
        message: result.mock
          ? 'Refund simulated (Stripe not configured)'
          : `Refund issued. ID: ${result.refundId}`,
      });
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to process refund' });
    }
  }
);

// ─── POST /api/payments/webhook ──────────────────────────────────────────────
// Stripe webhook handler (must use raw body)
router.post(
  '/webhook',
  async (req: Request, res: Response): Promise<void> => {
    const signature = req.headers['stripe-signature'] as string;
    try {
      const result = await StripeService.handleWebhookEvent(req.body as Buffer, signature);
      if (result.processed) {
        console.log(`[Stripe Webhook] Processed: ${result.event}`);
        res.json({ received: true });
      } else {
        res.json({ received: true, processed: false });
      }
    } catch (err: any) {
      console.error('[Stripe Webhook Error]', err.message);
      res.status(400).json({ message: err.message });
    }
  }
);

export default router;
