import { Router, Request, Response } from 'express';
import { authenticate, requireRole } from '../middleware/auth';
import { CRMService } from '../services/crmService';
import { SentimentService } from '../services/sentimentService';

const router = Router();

// ─── GET /api/crm/customers ─────────────────────────────────────────────────
// List all customer profiles (manager/host)
router.get(
  '/customers',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER', 'HOST']),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const branchId = req.query.branchId as string | undefined;
      const customers = await CRMService.getAllCustomers(branchId);
      res.json({ customers });
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to fetch customers' });
    }
  }
);

// ─── GET /api/crm/stats ──────────────────────────────────────────────────────
// CRM summary statistics for a branch
router.get(
  '/stats',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER']),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { branchId } = req.query;
      if (!branchId) { res.status(400).json({ message: 'branchId required' }); return; }
      const stats = await CRMService.getCRMStats(branchId as string);
      res.json(stats);
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to fetch CRM stats' });
    }
  }
);

// ─── GET /api/crm/customers/:id ─────────────────────────────────────────────
// Get customer details + full reservation history
router.get(
  '/customers/:id',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER', 'HOST']),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const customer = await CRMService.getCustomerById(req.params.id);
      if (!customer) { res.status(404).json({ message: 'Customer not found' }); return; }
      res.json({ customer });
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to fetch customer' });
    }
  }
);

// ─── PATCH /api/crm/customers/:id ───────────────────────────────────────────
// Update VIP status, tags, notes, loyalty points
router.patch(
  '/customers/:id',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER']),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { isVip, tags, notes, loyaltyPoints, lifetimeValue } = req.body;
      const updated = await CRMService.updateCustomer(req.params.id, {
        isVip, tags, notes, loyaltyPoints, lifetimeValue,
      });
      res.json({ customer: updated, message: 'Customer updated successfully' });
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to update customer' });
    }
  }
);

// ─── POST /api/crm/customers/:id/award-points ───────────────────────────────
// Manually award loyalty points
router.post(
  '/customers/:id/award-points',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER']),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { points } = req.body;
      if (!points || isNaN(Number(points))) {
        res.status(400).json({ message: 'Valid points value required' }); return;
      }
      const updated = await CRMService.awardLoyaltyPoints(req.params.id, Number(points));
      res.json({ customer: updated, message: `${points} loyalty points awarded` });
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to award points' });
    }
  }
);

// ─── POST /api/crm/feedback ─────────────────────────────────────────────────
// Submit a review with AI sentiment analysis
router.post(
  '/feedback',
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { branchId, customerId, guestName, guestEmail, reservationId, rating, reviewText } = req.body;
      if (!branchId || !rating) {
        res.status(400).json({ message: 'branchId and rating are required' }); return;
      }
      const result = await SentimentService.submitReview({
        branchId, customerId, guestName, guestEmail, reservationId,
        rating: Number(rating), reviewText,
      });
      res.status(201).json(result);
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to submit feedback' });
    }
  }
);

// ─── GET /api/crm/sentiment/:branchId ───────────────────────────────────────
// Get AI sentiment dashboard for a branch
router.get(
  '/sentiment/:branchId',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER']),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const dashboard = await SentimentService.getBranchSentimentDashboard(req.params.branchId);
      res.json(dashboard);
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to fetch sentiment dashboard' });
    }
  }
);

// ─── POST /api/crm/analyze-sentiment ────────────────────────────────────────
// Analyze a text snippet instantly (no persistence)
router.post(
  '/analyze-sentiment',
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { text, rating } = req.body;
      if (!text || rating === undefined) {
        res.status(400).json({ message: 'text and rating are required' }); return;
      }
      const result = SentimentService.analyzeSentiment(text, Number(rating));
      res.json(result);
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to analyze sentiment' });
    }
  }
);

export default router;
