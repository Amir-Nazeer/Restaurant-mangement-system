import { Router, Request, Response } from 'express';
import { authenticate, requireRole } from '../middleware/auth';
import { MarketingService } from '../services/marketingService';

const router = Router();

// ─── GET /api/marketing/campaigns ───────────────────────────────────────────
// List all campaigns for a branch
router.get(
  '/campaigns',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER']),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { branchId } = req.query;
      if (!branchId) { res.status(400).json({ message: 'branchId required' }); return; }
      const campaigns = await MarketingService.getCampaigns(branchId as string);
      res.json({ campaigns });
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to fetch campaigns' });
    }
  }
);

// ─── GET /api/marketing/templates ───────────────────────────────────────────
// Get AI-suggested campaign templates
router.get(
  '/templates',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER']),
  async (_req: Request, res: Response): Promise<void> => {
    try {
      const templates = MarketingService.getTemplates();
      res.json({ templates });
    } catch (err: any) {
      res.status(500).json({ message: 'Failed to get templates' });
    }
  }
);

// ─── POST /api/marketing/campaigns ──────────────────────────────────────────
// Create a new campaign
router.post(
  '/campaigns',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER']),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { branchId, name, subject, bodyText, type, targetSegment, scheduledAt } = req.body;
      if (!branchId || !name || !subject || !bodyText) {
        res.status(400).json({ message: 'branchId, name, subject, and bodyText are required' }); return;
      }
      const campaign = await MarketingService.createCampaign({
        branchId, name, subject, bodyText,
        type: type || 'PROMOTIONAL',
        targetSegment,
        scheduledAt,
      });
      res.status(201).json({ campaign, message: 'Campaign created successfully' });
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to create campaign' });
    }
  }
);

// ─── POST /api/marketing/campaigns/:id/dispatch ─────────────────────────────
// Send a campaign to all target recipients
router.post(
  '/campaigns/:id/dispatch',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER']),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const result = await MarketingService.dispatchCampaign(req.params.id);
      res.json({
        message: `Campaign dispatched to ${result.sent} recipients`,
        ...result,
      });
    } catch (err: any) {
      console.error(err);
      if (err.message === 'Campaign already sent') {
        res.status(409).json({ message: 'This campaign has already been sent' }); return;
      }
      res.status(500).json({ message: 'Failed to dispatch campaign' });
    }
  }
);

// ─── GET /api/marketing/campaigns/:id/preview ───────────────────────────────
// Preview the email HTML for a campaign
router.get(
  '/campaigns/:id/preview',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER']),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { MarketingService: MS } = await import('../services/marketingService');
      const prisma = (await import('../config/db')).default;
      const campaign = await prisma.marketingCampaign.findUnique({ where: { id: req.params.id } });
      if (!campaign) { res.status(404).json({ message: 'Campaign not found' }); return; }

      const html = MarketingService.buildEmailHTML(campaign, 'Preview Guest');
      res.setHeader('Content-Type', 'text/html');
      res.send(html);
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to preview campaign' });
    }
  }
);

// ─── GET /api/marketing/campaigns/:id/audience-count ────────────────────────
// Get estimated audience size for a campaign
router.get(
  '/campaigns/:id/audience-count',
  authenticate,
  requireRole(['ADMIN', 'OWNER', 'MANAGER']),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const prisma = (await import('../config/db')).default;
      const campaign = await prisma.marketingCampaign.findUnique({ where: { id: req.params.id } });
      if (!campaign) { res.status(404).json({ message: 'Campaign not found' }); return; }

      const audience = await MarketingService.resolveAudience(campaign);
      res.json({ count: audience.length, recipients: audience.map(a => a.email) });
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ message: 'Failed to estimate audience' });
    }
  }
);

export default router;
