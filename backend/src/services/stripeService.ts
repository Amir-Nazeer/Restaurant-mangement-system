import Stripe from 'stripe';
import prisma from '../config/db';

// Initialize Stripe (gracefully falls back to mock mode if no key)
const stripeKey = process.env.STRIPE_SECRET_KEY;
const stripe = stripeKey ? new Stripe(stripeKey) : null;

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

export class StripeService {
  static isEnabled(): boolean {
    return !!stripe;
  }

  /**
   * Create a Stripe Checkout Session for a reservation deposit
   */
  static async createDepositSession(params: {
    reservationId: string;
    branchName: string;
    guestName: string;
    guestEmail: string;
    partySize: number;
    reservationTime: Date;
    depositAmount: number; // in dollars
  }): Promise<{ sessionId: string; url: string; mock?: boolean }> {
    const depositCents = Math.round(params.depositAmount * 100);

    if (!stripe) {
      // Mock mode: simulate session
      const mockSessionId = `mock_session_${params.reservationId}_${Date.now()}`;
      await prisma.reservation.update({
        where: { id: params.reservationId },
        data: {
          stripePaymentIntentId: mockSessionId,
          stripeDepositStatus: 'pending',
          depositAmount: params.depositAmount,
        },
      });
      return {
        sessionId: mockSessionId,
        url: `${FRONTEND_URL}/payments/success?session_id=${mockSessionId}&reservation_id=${params.reservationId}`,
        mock: true,
      };
    }

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      mode: 'payment',
      customer_email: params.guestEmail,
      line_items: [
        {
          price_data: {
            currency: 'usd',
            unit_amount: depositCents,
            product_data: {
              name: `Table Reservation Deposit — ${params.branchName}`,
              description: `${params.guestName} | Party of ${params.partySize} | ${params.reservationTime.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`,
              images: [], // Could include restaurant logo
            },
          },
          quantity: 1,
        },
      ],
      metadata: {
        reservationId: params.reservationId,
        guestName: params.guestName,
        branchName: params.branchName,
      },
      success_url: `${FRONTEND_URL}/payments/success?session_id={CHECKOUT_SESSION_ID}&reservation_id=${params.reservationId}`,
      cancel_url: `${FRONTEND_URL}/payments/cancelled?reservation_id=${params.reservationId}`,
    });

    // Update reservation with payment intent ID
    await prisma.reservation.update({
      where: { id: params.reservationId },
      data: {
        stripePaymentIntentId: session.id,
        stripeDepositStatus: 'pending',
        depositAmount: params.depositAmount,
      },
    });

    return { sessionId: session.id, url: session.url! };
  }

  /**
   * Handle Stripe webhook events
   */
  static async handleWebhookEvent(body: Buffer, signature: string): Promise<{ processed: boolean; event?: string }> {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!stripe || !webhookSecret) {
      return { processed: false };
    }

    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
    } catch (err: any) {
      throw new Error(`Webhook signature verification failed: ${err.message}`);
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const reservationId = session.metadata?.reservationId;

      if (reservationId) {
        await prisma.reservation.update({
          where: { id: reservationId },
          data: {
            depositCollected: true,
            stripeDepositStatus: 'paid',
            status: 'CONFIRMED',
          },
        });
        console.log(`[Stripe] Deposit paid for reservation ${reservationId}`);
      }
      return { processed: true, event: 'checkout.session.completed' };
    }

    if (event.type === 'checkout.session.expired') {
      const session = event.data.object as Stripe.Checkout.Session;
      const reservationId = session.metadata?.reservationId;
      if (reservationId) {
        await prisma.reservation.update({
          where: { id: reservationId },
          data: { stripeDepositStatus: 'expired' },
        });
      }
      return { processed: true, event: 'checkout.session.expired' };
    }

    return { processed: false };
  }

  /**
   * Refund a deposit for a cancelled reservation
   */
  static async refundDeposit(reservationId: string): Promise<{ refunded: boolean; refundId?: string; mock?: boolean }> {
    const reservation = await prisma.reservation.findUnique({ where: { id: reservationId } });
    if (!reservation) throw new Error('Reservation not found');

    if (!reservation.stripePaymentIntentId || !reservation.depositCollected) {
      return { refunded: false };
    }

    if (!stripe || reservation.stripePaymentIntentId.startsWith('mock_session_')) {
      // Mock mode
      await prisma.reservation.update({
        where: { id: reservationId },
        data: { stripeDepositStatus: 'refunded', depositCollected: false },
      });
      return { refunded: true, refundId: `mock_refund_${Date.now()}`, mock: true };
    }

    // Get payment intent from session
    const session = await stripe.checkout.sessions.retrieve(reservation.stripePaymentIntentId);
    if (!session.payment_intent) throw new Error('No payment intent found');

    const refund = await stripe.refunds.create({
      payment_intent: session.payment_intent as string,
    });

    await prisma.reservation.update({
      where: { id: reservationId },
      data: { stripeDepositStatus: 'refunded', depositCollected: false },
    });

    return { refunded: true, refundId: refund.id };
  }

  /**
   * Get payment summary for a branch
   */
  static async getPaymentSummary(branchId: string) {
    const [totalDeposits, paidCount, refundedCount, pendingCount] = await Promise.all([
      prisma.reservation.aggregate({
        where: { branchId, depositCollected: true },
        _sum: { depositAmount: true },
        _count: { id: true },
      }),
      prisma.reservation.count({ where: { branchId, stripeDepositStatus: 'paid' } }),
      prisma.reservation.count({ where: { branchId, stripeDepositStatus: 'refunded' } }),
      prisma.reservation.count({ where: { branchId, stripeDepositStatus: 'pending' } }),
    ]);

    return {
      totalRevenue: totalDeposits._sum.depositAmount || 0,
      totalTransactions: totalDeposits._count.id,
      paidCount,
      refundedCount,
      pendingCount,
      stripeEnabled: this.isEnabled(),
    };
  }
}
