import prisma from '../config/db';

export class CRMService {
  /**
   * Get all customer profiles with enriched visit/spend statistics
   */
  static async getAllCustomers(branchId?: string) {
    const profiles = await prisma.customerProfile.findMany({
      include: {
        user: { select: { email: true, role: true, createdAt: true } },
        feedbackReviews: { select: { rating: true, sentimentScore: true, createdAt: true } },
      },
      orderBy: { lifetimeValue: 'desc' },
    });

    // Enrich with reservation stats
    const enriched = await Promise.all(
      profiles.map(async (profile) => {
        const whereClause: any = {};
        if (profile.userId) whereClause.customerId = profile.userId;
        else if (profile.email) whereClause.guestEmail = profile.email;
        else if (profile.phone) whereClause.guestPhone = profile.phone;

        if (branchId) whereClause.branchId = branchId;

        const [totalReservations, completedVisits, noShows, cancellations] = await Promise.all([
          prisma.reservation.count({ where: whereClause }),
          prisma.reservation.count({ where: { ...whereClause, status: 'COMPLETED' } }),
          prisma.reservation.count({ where: { ...whereClause, status: 'NO_SHOW' } }),
          prisma.reservation.count({ where: { ...whereClause, status: 'CANCELLED' } }),
        ]);

        const avgRating = profile.feedbackReviews.length > 0
          ? profile.feedbackReviews.reduce((sum, r) => sum + r.rating, 0) / profile.feedbackReviews.length
          : null;

        return {
          ...profile,
          stats: {
            totalReservations,
            completedVisits,
            noShows,
            cancellations,
            noShowRate: totalReservations > 0 ? Math.round((noShows / totalReservations) * 100) : 0,
            avgRating: avgRating ? Math.round(avgRating * 10) / 10 : null,
          },
        };
      })
    );

    return enriched;
  }

  /**
   * Get a specific customer profile with full history
   */
  static async getCustomerById(profileId: string) {
    const profile = await prisma.customerProfile.findUnique({
      where: { id: profileId },
      include: {
        user: { select: { email: true, role: true, createdAt: true } },
        feedbackReviews: {
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
    });

    if (!profile) return null;

    // Fetch reservation history
    const whereClause: any = {};
    if (profile.userId) whereClause.customerId = profile.userId;
    else if (profile.email) whereClause.guestEmail = profile.email;
    else if (profile.phone) whereClause.guestPhone = profile.phone;

    const reservations = await prisma.reservation.findMany({
      where: whereClause,
      include: { branch: { select: { name: true } }, table: { select: { name: true } } },
      orderBy: { reservationTime: 'desc' },
      take: 20,
    });

    return { ...profile, reservations };
  }

  /**
   * Update customer profile (VIP status, tags, notes, loyalty points)
   */
  static async updateCustomer(profileId: string, updates: {
    isVip?: boolean;
    tags?: string[];
    notes?: string;
    loyaltyPoints?: number;
    lifetimeValue?: number;
  }) {
    const data: any = {};
    if (updates.isVip !== undefined) data.isVip = updates.isVip;
    if (updates.tags !== undefined) data.tags = JSON.stringify(updates.tags);
    if (updates.notes !== undefined) data.notes = updates.notes;
    if (updates.loyaltyPoints !== undefined) data.loyaltyPoints = updates.loyaltyPoints;
    if (updates.lifetimeValue !== undefined) data.lifetimeValue = updates.lifetimeValue;

    return prisma.customerProfile.update({
      where: { id: profileId },
      data,
    });
  }

  /**
   * Award loyalty points to a customer
   */
  static async awardLoyaltyPoints(profileId: string, points: number) {
    const profile = await prisma.customerProfile.findUnique({ where: { id: profileId } });
    if (!profile) throw new Error('Customer not found');

    return prisma.customerProfile.update({
      where: { id: profileId },
      data: { loyaltyPoints: profile.loyaltyPoints + points },
    });
  }

  /**
   * Sync customer profile after a completed reservation
   * (auto-update visitCount, totalSpend, lastVisitDate, loyalty points)
   */
  static async syncAfterCompletedReservation(reservationId: string) {
    const reservation = await prisma.reservation.findUnique({
      where: { id: reservationId },
      include: { customer: { include: { profile: true } } },
    });

    if (!reservation) return;

    let profile = null;
    
    // Find by customerId, email, or phone
    if (reservation.customerId) {
      profile = await prisma.customerProfile.findUnique({ where: { userId: reservation.customerId } });
    }
    if (!profile && reservation.guestEmail) {
      const users = await prisma.customerProfile.findMany({ where: { email: reservation.guestEmail } });
      if (users.length > 0) profile = users[0];
    }
    if (!profile && reservation.guestPhone) {
      const users = await prisma.customerProfile.findMany({ where: { phone: reservation.guestPhone } });
      if (users.length > 0) profile = users[0];
    }

    if (!profile) {
      // Create profile on-the-fly for registered user or guest
      profile = await prisma.customerProfile.create({
        data: {
          userId: reservation.customerId || null,
          name: reservation.guestName || 'Customer',
          email: reservation.guestEmail,
          phone: reservation.guestPhone,
          visitCount: 0,
          totalSpend: 0,
        },
      });
    }

    // Estimate spend from party size (avg spend per head = $35)
    const estimatedSpend = reservation.partySize * 35;
    const newVisitCount = profile.visitCount + 1;
    const newTotalSpend = profile.totalSpend + estimatedSpend;
    const newLifetimeValue = newTotalSpend;

    // Auto-promote to VIP if spend > $500 or visits > 10
    const isVip = newTotalSpend >= 500 || newVisitCount >= 10;

    // Award 1 loyalty point per dollar spent (integer)
    const pointsEarned = Math.floor(estimatedSpend);

    await prisma.customerProfile.update({
      where: { id: profile.id },
      data: {
        visitCount: newVisitCount,
        totalSpend: newTotalSpend,
        lifetimeValue: newLifetimeValue,
        lastVisitDate: new Date(),
        isVip,
        loyaltyPoints: profile.loyaltyPoints + pointsEarned,
      },
    });
  }

  /**
   * Get CRM summary statistics for a branch
   */
  static async getCRMStats(branchId: string) {
    const [totalProfiles, vipCount, highRiskCustomers] = await Promise.all([
      prisma.customerProfile.count(),
      prisma.customerProfile.count({ where: { isVip: true } }),
      prisma.reservation.groupBy({
        by: ['guestPhone'],
        where: { branchId, status: 'NO_SHOW' },
        _count: { id: true },
        having: { id: { _count: { gte: 2 } } },
      }),
    ]);

    const topSpenders = await prisma.customerProfile.findMany({
      orderBy: { totalSpend: 'desc' },
      take: 5,
      select: { name: true, totalSpend: true, loyaltyPoints: true, isVip: true },
    });

    return {
      totalProfiles,
      vipCount,
      highRiskCount: highRiskCustomers.length,
      topSpenders,
    };
  }
}
