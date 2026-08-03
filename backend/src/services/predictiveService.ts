import prisma from '../config/db';

interface CalculateNoShowRiskInput {
  customerId?: string | null;
  guestPhone?: string | null;
  guestEmail?: string | null;
  partySize: number;
  reservationTime: Date;
  specialRequests?: string | null;
  createdAt?: Date;
}

export class PredictiveService {
  /**
   * Calculates the probability of a reservation being a no-show.
   * Returns an object containing the risk score (Low, Medium, High) and the probability (0.0 to 1.0).
   */
  static async calculateNoShowRisk(input: CalculateNoShowRiskInput): Promise<{ riskScore: string; noShowProbability: number }> {
    let probability = 0.15; // Base probability: 15%

    // 1. Analyze customer historical reliability
    let completedCount = 0;
    let cancellationCount = 0;
    let noShowCount = 0;

    // Search by customerId or contact details to build cross-booking history
    const whereClause: any = [];
    if (input.customerId) {
      whereClause.push({ customerId: input.customerId });
    }
    if (input.guestPhone) {
      whereClause.push({ guestPhone: input.guestPhone });
    }
    if (input.guestEmail) {
      whereClause.push({ guestEmail: input.guestEmail });
    }

    if (whereClause.length > 0) {
      const pastReservations = await prisma.reservation.findMany({
        where: {
          OR: whereClause,
        },
        select: {
          status: true,
        },
      });

      for (const res of pastReservations) {
        if (res.status === 'COMPLETED' || res.status === 'SEATED') completedCount++;
        else if (res.status === 'CANCELLED') cancellationCount++;
        else if (res.status === 'NO_SHOW') noShowCount++;
      }
    }

    // Adjust probability based on history
    if (noShowCount > 0) {
      probability += noShowCount * 0.25; // Massive penalty for past no-shows
    }
    if (cancellationCount > 0) {
      probability += cancellationCount * 0.08; // Small penalty for cancellations
    }
    if (completedCount > 0) {
      probability -= completedCount * 0.05; // Loyalty discount on risk
    }

    // If customer has a registered profile, they are generally more reliable
    if (input.customerId) {
      const profile = await prisma.customerProfile.findUnique({
        where: { userId: input.customerId },
      });
      if (profile) {
        probability -= 0.05;
        if (profile.visitCount > 5) probability -= 0.05;
        if (profile.totalSpend > 200) probability -= 0.03;
      }
    } else {
      // Unregistered guest is slightly higher risk
      probability += 0.05;
    }

    // 2. Adjust for party size
    if (input.partySize >= 6) {
      probability += 0.10; // Large tables are harder to coordinate
    }
    if (input.partySize >= 10) {
      probability += 0.15; // Very large tables
    }

    // 3. Adjust for booking lead time
    const bookingDate = input.createdAt ? new Date(input.createdAt) : new Date();
    const resvDate = new Date(input.reservationTime);
    const leadTimeMs = resvDate.getTime() - bookingDate.getTime();
    const leadDays = Math.max(0, leadTimeMs / (1000 * 60 * 60 * 24));

    if (leadDays > 14) {
      probability += 0.12; // Booked way in advance; higher forgetfulness
    } else if (leadDays > 7) {
      probability += 0.07;
    } else if (leadDays < 1) {
      probability -= 0.08; // Same-day booking is highly likely to show up
    }

    // 4. Adjust for peak weekend evening hours
    const day = resvDate.getDay(); // 0 = Sunday, 6 = Saturday
    const hour = resvDate.getHours();
    const isWeekend = day === 0 || day === 5 || day === 6; // Fri, Sat, Sun
    const isDinnerPeak = hour >= 18 && hour <= 21;

    if (isWeekend && isDinnerPeak) {
      probability += 0.06; // Busy peak slot
    }

    // 5. Special requests engagement factor
    if (input.specialRequests && input.specialRequests.trim().length > 0) {
      probability -= 0.05; // Engage customers show up
    }

    // Cap the probability between 2% and 95%
    probability = Math.max(0.02, Math.min(0.95, probability));

    // Determine risk score
    let riskScore = 'Low';
    if (probability >= 0.55) {
      riskScore = 'High';
    } else if (probability >= 0.25) {
      riskScore = 'Medium';
    }

    // Format probability to 2 decimal places
    probability = Math.round(probability * 100) / 100;

    return { riskScore, noShowProbability: probability };
  }

  /**
   * Generates predictive analytics for a branch:
   * - 7-day occupancy forecast
   * - Roster suggestions (staffing recommendation)
   * - High risk alerts list
   * - Weekly aggregated risk distribution
   */
  static async getPredictiveAnalytics(branchId: string) {
    const totalTables = await prisma.table.count({ where: { branchId } });

    // Generate date list for the next 7 days (including today)
    const forecasts = [];
    const now = new Date();

    // Base weekday values to simulate realistic restaurant seasonal load
    // 0: Sun, 1: Mon, 2: Tue, 3: Wed, 4: Thu, 5: Fri, 6: Sat
    const baseOccupancyByDay = [75, 25, 30, 35, 45, 80, 95];
    const baseCoversByDay = [120, 35, 40, 50, 70, 160, 200];

    for (let i = 0; i < 7; i++) {
      const forecastDate = new Date(now);
      forecastDate.setDate(now.getDate() + i);
      forecastDate.setHours(0, 0, 0, 0);

      const startOfDay = new Date(forecastDate);
      const endOfDay = new Date(forecastDate);
      endOfDay.setHours(23, 59, 59, 999);

      // Query reservations booked for this day
      const reservations = await prisma.reservation.findMany({
        where: {
          branchId,
          reservationTime: { gte: startOfDay, lte: endOfDay },
          status: { notIn: ['CANCELLED', 'NO_SHOW'] },
        },
        select: {
          partySize: true,
          noShowProbability: true,
          riskScore: true,
          reservationTime: true,
        },
      });

      const dayOfWeek = forecastDate.getDay();
      const dayName = forecastDate.toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' });

      // Calculate covers from reservations
      const reservedCovers = reservations.reduce((sum, r) => sum + r.partySize, 0);
      const bookingCount = reservations.length;

      // Calculate estimated no-shows on this day
      const expectedNoShows = reservations.reduce((sum, r) => sum + r.noShowProbability, 0);
      const expectedSuccessfulBookingsCount = Math.max(0, bookingCount - expectedNoShows);

      // Algorithmic occupancy estimation:
      // Mix historical baseline traffic + current actual bookings
      // If we have actual reservations, they increase the baseline, but are discounted by their no-show probability.
      const bookingOccupancyContribution = totalTables > 0 
        ? Math.min(100, (expectedSuccessfulBookingsCount / totalTables) * 60)
        : 0;

      const historicalBaseline = baseOccupancyByDay[dayOfWeek];
      // Weighted estimate: baseline + 0.4 * actual bookings contribution, capped at 100%
      let occupancyRate = Math.round(historicalBaseline * 0.6 + bookingOccupancyContribution * 0.8);
      if (bookingCount > totalTables * 0.8) {
        // High density bookings
        occupancyRate = Math.min(100, Math.round(bookingOccupancyContribution + 15));
      }
      occupancyRate = Math.max(15, Math.min(100, occupancyRate));

      // Calculate covers
      const totalCovers = Math.round(baseCoversByDay[dayOfWeek] * 0.5 + reservedCovers * 0.9);

      // Roster Recommendation Logic
      // 1 server per 15 covers for Lunch, 1 server per 8 covers for peak Dinner
      // For simplicity, let's break covers into Lunch (35%) and Dinner (65%)
      const lunchCovers = Math.round(totalCovers * 0.35);
      const dinnerCovers = Math.round(totalCovers * 0.65);

      const recServersLunch = Math.max(2, Math.ceil(lunchCovers / 12));
      const recKitchenLunch = Math.max(1, Math.ceil(lunchCovers / 20));
      const recHostsLunch = lunchCovers > 30 ? 2 : 1;

      const recServersDinner = Math.max(3, Math.ceil(dinnerCovers / 8));
      const recKitchenDinner = Math.max(2, Math.ceil(dinnerCovers / 12));
      const recHostsDinner = dinnerCovers > 50 ? 2 : 1;

      forecasts.push({
        date: forecastDate,
        dayName,
        dayOfWeek,
        bookingCount,
        reservedCovers,
        predictedCovers: totalCovers,
        occupancyRate,
        expectedNoShows: Math.round(expectedNoShows * 10) / 10,
        staffing: {
          lunch: {
            servers: recServersLunch,
            kitchen: recKitchenLunch,
            hosts: recHostsLunch,
            total: recServersLunch + recKitchenLunch + recHostsLunch,
          },
          dinner: {
            servers: recServersDinner,
            kitchen: recKitchenDinner,
            hosts: recHostsDinner,
            total: recServersDinner + recKitchenDinner + recHostsDinner,
          },
        },
      });
    }

    // Fetch upcoming high/medium risk reservations for today/tomorrow
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const endOfTomorrow = new Date();
    endOfTomorrow.setDate(startOfToday.getDate() + 2);
    endOfTomorrow.setHours(23, 59, 59, 999);

    const riskAlerts = await prisma.reservation.findMany({
      where: {
        branchId,
        reservationTime: { gte: startOfToday, lte: endOfTomorrow },
        status: { in: ['PENDING', 'CONFIRMED'] },
        riskScore: { in: ['Medium', 'High'] },
      },
      include: {
        table: { select: { name: true } },
      },
      orderBy: [
        { riskScore: 'desc' }, // High first
        { reservationTime: 'asc' },
      ],
    });

    return {
      forecasts,
      riskAlerts,
      summary: {
        totalUpcomingBookings: forecasts.reduce((sum, f) => sum + f.bookingCount, 0),
        totalPredictedCovers: forecasts.reduce((sum, f) => sum + f.predictedCovers, 0),
        avgOccupancyRate: Math.round(forecasts.reduce((sum, f) => sum + f.occupancyRate, 0) / 7),
        expectedWeeklyNoShows: Math.round(forecasts.reduce((sum, f) => sum + f.expectedNoShows, 0)),
      },
    };
  }
}
