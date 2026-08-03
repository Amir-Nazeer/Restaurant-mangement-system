import prisma from '../config/db';

export class SeatingService {
  /**
   * Find the optimal table for a reservation.
   * Optimizes capacity matching (closest fit) and balances load across floor sections.
   */
  static async findOptimalTable(
    branchId: string,
    partySize: number,
    reservationTime: Date,
    durationMinutes = 90
  ) {
    const resvStart = new Date(reservationTime);
    const resvEnd = new Date(resvStart.getTime() + durationMinutes * 60 * 1000);

    // 1. Fetch all tables at this branch
    const allTables = await prisma.table.findMany({
      where: { branchId },
    });

    // 2. Fetch all reservations at this branch that overlap with the requested time window
    // Overlap condition: resv.reservationTime < resvEnd AND (resv.reservationTime + duration) > resvStart
    // Since we don't have direct end time in SQL, we can fetch today's reservations and filter in memory
    const startOfDay = new Date(resvStart);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(resvStart);
    endOfDay.setHours(23, 59, 59, 999);

    const overlappingReservations = await prisma.reservation.findMany({
      where: {
        branchId,
        reservationTime: { gte: startOfDay, lte: endOfDay },
        status: { notIn: ['CANCELLED', 'NO_SHOW'] },
        tableId: { not: null },
      },
    });

    const activeOverlappingTableIds = new Set<string>();

    for (const res of overlappingReservations) {
      const resStart = new Date(res.reservationTime);
      const resEnd = new Date(resStart.getTime() + res.durationMinutes * 60 * 1000);

      // Overlap calculation:
      const overlaps = resStart.getTime() < resEnd.getTime() && resStart.getTime() < resEnd.getTime() && (resStart < resvEnd && resEnd > resvStart);
      if (overlaps && res.tableId) {
        activeOverlappingTableIds.add(res.tableId);
      }
    }

    // 3. Filter candidates: must accommodate partySize, must not be occupied, must be in available state
    const candidates = allTables.filter(
      (table) => table.capacity >= partySize && !activeOverlappingTableIds.has(table.id)
    );

    if (candidates.length === 0) {
      return null;
    }

    // 4. Score each candidate table:
    // We want the lowest score.
    // Score components:
    // - Seat waste penalty: (table.capacity - partySize) * 10 (highly penalize putting 2 guests on an 8-seat table)
    // - Load balancer penalty: count how many tables in this table's section are already reserved/occupied today
    //   to avoid overwhelming a single server or section (like Indoor vs Outdoor).
    const sectionCounts: Record<string, number> = {};
    for (const res of overlappingReservations) {
      if (res.tableId) {
        const table = allTables.find((t) => t.id === res.tableId);
        if (table) {
          sectionCounts[table.section] = (sectionCounts[table.section] || 0) + 1;
        }
      }
    }

    const scoredCandidates = candidates.map((table) => {
      const seatWaste = table.capacity - partySize;
      const seatWastePenalty = seatWaste * 10;

      const sectionLoad = sectionCounts[table.section] || 0;
      const loadPenalty = sectionLoad * 2; // 2 points per occupied table in section

      // Small bonus for sections to keep a balanced feel (e.g. if we have a table section preference, we could factor it here)
      const totalScore = seatWastePenalty + loadPenalty;

      return {
        table,
        score: totalScore,
      };
    });

    // Sort by score asc (best match first)
    scoredCandidates.sort((a, b) => a.score - b.score);

    return scoredCandidates[0].table;
  }
}
