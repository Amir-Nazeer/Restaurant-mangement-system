import nodemailer from 'nodemailer';
import prisma from '../config/db';
import QRCode from 'qrcode';

// Create transporter - uses SMTP if configured, otherwise logs to console
const createTransporter = () => {
  const emailUser = process.env.EMAIL_USER;
  const emailPass = process.env.EMAIL_PASS;
  const emailHost = process.env.EMAIL_HOST || 'smtp.gmail.com';
  const emailPort = parseInt(process.env.EMAIL_PORT || '587');

  if (emailUser && emailPass) {
    return nodemailer.createTransport({
      host: emailHost,
      port: emailPort,
      secure: emailPort === 465,
      auth: { user: emailUser, pass: emailPass },
    });
  }

  // Development: use ethereal/test account or log-only mode
  console.log('[MarketingService] No EMAIL_USER configured — running in simulation mode');
  return null;
};

export class MarketingService {
  private static transporter = createTransporter();

  /**
   * Send a reservation confirmation email with check-in QR code
   */
  static async sendReservationConfirmation(reservation: any): Promise<boolean> {
    if (!reservation.guestEmail) {
      console.log(`[MarketingService] No guest email for reservation ${reservation.id} — skipping confirmation email`);
      return false;
    }

    try {
      // Fetch branch info if not included
      let branch = reservation.branch;
      if (!branch) {
        branch = await prisma.branch.findUnique({
          where: { id: reservation.branchId }
        });
      }

      const branchName = branch?.name || 'Bella Italia';
      const branchAddress = branch?.address || '';

      // Generate check-in QR Code
      const qrCodeDataUrl = await QRCode.toDataURL(reservation.id);

      const subject = `🍽️ Reservation Confirmed: ${branchName}`;
      
      const formattedDate = new Date(reservation.reservationTime).toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
      const formattedTime = new Date(reservation.reservationTime).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit'
      });

      const htmlBody = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; background: #0f0f0f; color: #e0e0e0; margin: 0; padding: 20px; }
    .container { max-width: 600px; margin: 0 auto; background: #1a1a1a; border-radius: 16px; overflow: hidden; border: 1px solid rgba(232,160,69,0.2); box-shadow: 0 4px 24px rgba(0,0,0,0.5); }
    .header { background: linear-gradient(135deg, rgba(232,160,69,0.15), #1a1a1a); border-bottom: 1px solid rgba(232,160,69,0.3); padding: 30px; text-align: center; }
    .header h1 { color: #e8a045; margin: 0; font-size: 26px; font-weight: 600; letter-spacing: 1px; }
    .header p { color: #aaa; margin: 8px 0 0; font-size: 14px; }
    .body { padding: 32px; }
    .greeting { font-size: 18px; color: #e8a045; margin-bottom: 20px; font-weight: 500; }
    .details-box { background: #111; border: 1px solid #333; border-radius: 12px; padding: 20px; margin-bottom: 24px; }
    .detail-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #222; }
    .detail-row:last-child { border-bottom: none; }
    .detail-label { color: #888; font-weight: 500; }
    .detail-value { color: #e0e0e0; font-weight: 600; }
    .qr-section { text-align: center; margin: 32px 0; background: #151515; padding: 24px; border-radius: 12px; border: 1px dashed rgba(232,160,69,0.3); }
    .qr-section p { color: #aaa; font-size: 14px; margin-bottom: 16px; }
    .qr-image { width: 180px; height: 180px; background: #fff; padding: 10px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.3); display: inline-block; }
    .footer { background: #111; padding: 20px; text-align: center; border-top: 1px solid #333; }
    .footer p { color: #666; font-size: 12px; margin: 4px 0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🍽️ ${branchName}</h1>
      <p>Your reservation is confirmed!</p>
    </div>
    <div class="body">
      <p class="greeting">Hello ${reservation.guestName},</p>
      <p>We are delighted to confirm your upcoming reservation. Here are your booking details:</p>
      
      <div class="details-box">
        <div class="detail-row">
          <span class="detail-label">Reservation Date</span>
          <span class="detail-value">${formattedDate}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Arrival Time</span>
          <span class="detail-value">${formattedTime}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Party Size</span>
          <span class="detail-value">${reservation.partySize} Guests</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Status</span>
          <span class="detail-value" style="color: #27ae60;">${reservation.status}</span>
        </div>
        ${reservation.table?.name ? `
        <div class="detail-row">
          <span class="detail-label">Table Assigned</span>
          <span class="detail-value">${reservation.table.name}</span>
        </div>` : ''}
      </div>

      <div class="qr-section">
        <p><strong>Speedy QR Check-In</strong><br>Show this QR code to the host when you arrive at the restaurant for instant check-in and seating.</p>
        <img class="qr-image" src="${qrCodeDataUrl}" alt="Check-in QR Code" />
      </div>

      ${branchAddress ? `<p style="font-size: 14px; color: #888; text-align: center; margin-top: 20px;">📍 Location: ${branchAddress}</p>` : ''}
    </div>
    <div class="footer">
      <p>© ${new Date().getFullYear()} ${branchName} & AI Restaurant Operating System.</p>
      <p>Need to make changes? Call us or log in to the guest portal.</p>
    </div>
  </div>
</body>
</html>`;

      await this.sendEmail(reservation.guestEmail, reservation.guestName, subject, htmlBody);
      return true;
    } catch (error) {
      console.error('[MarketingService] Failed to send reservation confirmation:', error);
      return false;
    }
  }

  /**
   * Send a single email (or simulate it)
   */
  static async sendEmail(to: string, toName: string, subject: string, htmlBody: string): Promise<boolean> {
    if (this.transporter) {
      try {
        await this.transporter.sendMail({
          from: `"AI ROS Restaurant" <${process.env.EMAIL_USER}>`,
          to: `"${toName}" <${to}>`,
          subject,
          html: htmlBody,
        });
        return true;
      } catch (error) {
        console.error('[MarketingService] Email send failed:', error);
        return false;
      }
    } else {
      // Simulation mode: log the email
      console.log('\n📧 [SIMULATED EMAIL]');
      console.log(`  To: ${toName} <${to}>`);
      console.log(`  Subject: ${subject}`);
      console.log(`  Body Preview: ${htmlBody.replace(/<[^>]+>/g, '').substring(0, 100)}...`);
      console.log('');
      return true; // Simulated success
    }
  }

  /**
   * Build an HTML email from a campaign template
   */
  static buildEmailHTML(campaign: {
    name: string;
    subject: string;
    bodyText: string;
    type: string;
  }, recipientName: string): string {
    const typeColors: Record<string, string> = {
      PROMOTIONAL: '#e8a045',
      WIN_BACK: '#9b59b6',
      BIRTHDAY: '#e74c3c',
      LOYALTY_REWARD: '#27ae60',
      ANNOUNCEMENT: '#2980b9',
    };

    const color = typeColors[campaign.type] || '#e8a045';

    return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
  body { font-family: 'Segoe UI', sans-serif; background: #0f0f0f; color: #e0e0e0; margin: 0; padding: 20px; }
  .container { max-width: 600px; margin: 0 auto; background: #1a1a1a; border-radius: 16px; overflow: hidden; border: 1px solid rgba(232,160,69,0.2); }
  .header { background: linear-gradient(135deg, ${color}22, #1a1a1a); border-bottom: 1px solid ${color}44; padding: 30px; text-align: center; }
  .header h1 { color: ${color}; margin: 0; font-size: 28px; }
  .header p { color: #999; margin: 8px 0 0; }
  .body { padding: 32px; }
  .greeting { font-size: 18px; color: #e8a045; margin-bottom: 16px; }
  .content { line-height: 1.8; color: #ccc; white-space: pre-wrap; }
  .cta { text-align: center; margin: 32px 0; }
  .cta a { background: ${color}; color: #000; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 16px; }
  .footer { background: #111; padding: 20px; text-align: center; border-top: 1px solid #333; }
  .footer p { color: #666; font-size: 12px; margin: 4px 0; }
</style></head>
<body>
  <div class="container">
    <div class="header">
      <h1>🍽️ AI Restaurant</h1>
      <p>${campaign.subject}</p>
    </div>
    <div class="body">
      <p class="greeting">Dear ${recipientName},</p>
      <div class="content">${campaign.bodyText.replace(/\n/g, '<br>')}</div>
      <div class="cta">
        <a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/book">Reserve a Table</a>
      </div>
    </div>
    <div class="footer">
      <p>© 2025 AI Restaurant Operating System. All rights reserved.</p>
      <p>You are receiving this email because you dined with us.</p>
    </div>
  </div>
</body>
</html>`;
  }

  /**
   * Create a new marketing campaign
   */
  static async createCampaign(data: {
    branchId: string;
    name: string;
    subject: string;
    bodyText: string;
    type: string;
    targetSegment?: {
      minVisits?: number;
      maxDaysSinceVisit?: number;
      isVip?: boolean;
      tags?: string[];
    };
    scheduledAt?: string;
  }) {
    return prisma.marketingCampaign.create({
      data: {
        branchId: data.branchId,
        name: data.name,
        subject: data.subject,
        bodyText: data.bodyText,
        type: data.type as any,
        targetSegment: data.targetSegment ? JSON.stringify(data.targetSegment) : null,
        scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
        status: 'DRAFT',
      },
    });
  }

  /**
   * Get all campaigns for a branch
   */
  static async getCampaigns(branchId: string) {
    return prisma.marketingCampaign.findMany({
      where: { branchId },
      include: { logs: { take: 5, orderBy: { sentAt: 'desc' } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Resolve target audience based on segment filters
   */
  static async resolveAudience(campaign: {
    targetSegment?: string | null;
  }): Promise<Array<{ email: string; name: string }>> {
    let where: any = {};

    if (campaign.targetSegment) {
      try {
        const segment = JSON.parse(campaign.targetSegment);

        if (segment.isVip === true) where.isVip = true;
        if (typeof segment.minVisits === 'number') where.visitCount = { gte: segment.minVisits };
        if (typeof segment.maxDaysSinceVisit === 'number') {
          const cutoffDate = new Date();
          cutoffDate.setDate(cutoffDate.getDate() - segment.maxDaysSinceVisit);
          where.lastVisitDate = { gte: cutoffDate };
        }
      } catch {}
    }

    const profiles = await prisma.customerProfile.findMany({
      where: { ...where, email: { not: null } },
      select: { email: true, name: true },
    });

    return profiles
      .filter(p => p.email)
      .map(p => ({ email: p.email!, name: p.name }));
  }

  /**
   * Dispatch a campaign immediately
   */
  static async dispatchCampaign(campaignId: string): Promise<{
    sent: number;
    failed: number;
    recipients: string[];
  }> {
    const campaign = await prisma.marketingCampaign.findUnique({ where: { id: campaignId } });
    if (!campaign) throw new Error('Campaign not found');
    if (campaign.status === 'SENT') throw new Error('Campaign already sent');

    const audience = await this.resolveAudience(campaign);

    let sent = 0;
    let failed = 0;
    const successRecipients: string[] = [];

    for (const recipient of audience) {
      const htmlBody = this.buildEmailHTML(campaign, recipient.name);
      const success = await this.sendEmail(recipient.email, recipient.name, campaign.subject, htmlBody);

      if (success) {
        sent++;
        successRecipients.push(recipient.email);
        await prisma.campaignLog.create({
          data: {
            campaignId,
            recipientEmail: recipient.email,
            recipientName: recipient.name,
            status: 'sent',
          },
        });
      } else {
        failed++;
        await prisma.campaignLog.create({
          data: {
            campaignId,
            recipientEmail: recipient.email,
            recipientName: recipient.name,
            status: 'failed',
          },
        });
      }
    }

    // Update campaign status
    await prisma.marketingCampaign.update({
      where: { id: campaignId },
      data: {
        status: 'SENT',
        sentAt: new Date(),
        recipientCount: sent,
      },
    });

    return { sent, failed, recipients: successRecipients };
  }

  /**
   * Generate AI-suggested campaign templates based on type
   */
  static getTemplates(): Record<string, { subject: string; bodyText: string }> {
    return {
      PROMOTIONAL: {
        subject: '🍽️ Special Offer Just For You!',
        bodyText: `We have an exclusive offer this week!\n\nEnjoy 20% off your next dining experience with us. Use code SAVORY20 at checkout.\n\nThis offer is valid until the end of the month. We can't wait to welcome you back!\n\nWarm regards,\nThe Restaurant Team`,
      },
      WIN_BACK: {
        subject: "We Miss You! It's Been a While 💛",
        bodyText: `It's been a while since your last visit, and we truly miss having you with us!\n\nAs a token of our appreciation, we'd like to offer you a complimentary appetizer on your next visit. Simply mention this email to your server.\n\nWe've added exciting new dishes to our menu that we think you'll love.\n\nSee you soon,\nThe Restaurant Team`,
      },
      BIRTHDAY: {
        subject: '🎂 Happy Birthday from Our Team!',
        bodyText: `Wishing you a very Happy Birthday! 🎉\n\nTo celebrate your special day, we'd love to treat you to a complimentary dessert during your birthday month!\n\nMake a reservation and let us know it's your birthday so we can make it extra special.\n\nWith warm wishes,\nThe Restaurant Team`,
      },
      LOYALTY_REWARD: {
        subject: '⭐ Your Loyalty Points Are Ready to Redeem!',
        bodyText: `Thank you for being one of our most valued guests!\n\nYou've accumulated enough loyalty points to enjoy a special reward. On your next visit, present this email to redeem your complimentary dish or drink of your choice.\n\nThank you for your continued support — it means the world to us.\n\nGratefully yours,\nThe Restaurant Team`,
      },
      ANNOUNCEMENT: {
        subject: '📣 Exciting News from Our Restaurant!',
        bodyText: `We have some exciting news to share with you!\n\nWe're thrilled to announce our brand new seasonal menu, featuring fresh, locally sourced ingredients and exciting new flavors.\n\nJoin us for a special preview dinner and be among the first to try our new creations.\n\nReservations are filling up fast — book your table today!\n\nBest regards,\nThe Restaurant Team`,
      },
    };
  }
}
