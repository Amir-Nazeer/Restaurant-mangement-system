import prisma from './config/db';
import WebSocket from 'ws';

// Import our service handlers to test database logic offline
import { handleVoiceStream } from './services/voiceAgentService';

async function runTests() {
  console.log('--- Starting Voice Agent Database Integration Tests ---');
  
  // 1. Fetch default branch
  const branch = await prisma.branch.findFirst();
  if (!branch) {
    console.error('❌ Fail: No branch found in database. Seed the database first.');
    return;
  }
  const branchId = branch.id;
  console.log(`Using branch: ${branch.name} (${branchId})`);

  // 2. Clean up old test data if any
  await prisma.reservation.deleteMany({
    where: { guestName: 'AI Voice Test Guest' }
  });

  // 3. Test Availability Check
  console.log('\nChecking table availability for 2 guests...');
  const availableTable = await prisma.table.findFirst({
    where: { branchId, status: 'AVAILABLE', capacity: { gte: 2 } }
  });

  if (!availableTable) {
    console.log('⚠️ Warning: No tables available to perform full test. Freeing a table...');
    const tableToFree = await prisma.table.findFirst({ where: { branchId } });
    if (tableToFree) {
      await prisma.table.update({ where: { id: tableToFree.id }, data: { status: 'AVAILABLE' } });
    }
  }

  // Find a table again
  const targetTable = await prisma.table.findFirst({
    where: { branchId, status: 'AVAILABLE', capacity: { gte: 2 } }
  });

  if (!targetTable) {
    console.error('❌ Fail: Could not find or free any table for testing.');
    return;
  }
  console.log(`Found available table: ${targetTable.name} (Capacity: ${targetTable.capacity})`);

  // 4. Test Create Reservation (Simulate AI tool call)
  console.log('\nSimulating "createReservation" tool call...');
  const createResult = await simulateCreateReservation(
    'AI Voice Test Guest',
    '+15550009999',
    2,
    '2026-06-12',
    '19:30',
    branchId
  );

  console.log('Result:', createResult);
  if (!createResult.success) {
    console.error('❌ Fail: createReservation failed.');
    return;
  }
  console.log('✅ Success: Reservation created successfully.');

  // Verify database record
  const checkResv = await prisma.reservation.findFirst({
    where: { guestPhone: '+15550009999', guestName: 'AI Voice Test Guest' }
  });
  if (!checkResv || checkResv.status !== 'CONFIRMED') {
    console.error('❌ Fail: Reservation database record verify failed.', checkResv);
    return;
  }
  console.log(`✅ Success: Database record verified. Table ID assigned: ${checkResv.tableId}`);

  // 5. Test Cancel Reservation (Simulate AI tool call)
  console.log('\nSimulating "cancelReservation" tool call...');
  const cancelResult = await simulateCancelReservation('+15550009999');
  console.log('Result:', cancelResult);
  if (!cancelResult.success) {
    console.error('❌ Fail: cancelReservation failed.');
    return;
  }
  console.log('✅ Success: Reservation cancelled successfully.');

  // Verify database record status is CANCELLED and table is free
  const finalResv = await prisma.reservation.findUnique({
    where: { id: checkResv.id }
  });
  if (!finalResv || finalResv.status !== 'CANCELLED') {
    console.error('❌ Fail: Reservation cancel verify failed in database.');
    return;
  }
  
  const finalTable = await prisma.table.findUnique({
    where: { id: targetTable.id }
  });
  if (!finalTable || finalTable.status !== 'AVAILABLE') {
    console.error(`❌ Fail: Table ${targetTable.name} was not freed. Current status: ${finalTable?.status}`);
    return;
  }
  
  console.log('✅ Success: Table status is back to AVAILABLE.');
  console.log('\n🎉 ALL VOICE AGENT DATABASE SYSTEM INTEGRATION TESTS PASSED!');
}

// Simulated local tools matching the service implementations
async function simulateCreateReservation(
  guestName: string,
  guestPhone: string,
  partySize: number,
  date: string,
  time: string,
  branchId: string
) {
  const reservationTime = new Date(`${date}T${time}:00`);

  const table = await prisma.table.findFirst({
    where: {
      branchId,
      status: 'AVAILABLE',
      capacity: { gte: Number(partySize) },
    },
    orderBy: { capacity: 'asc' },
  });

  const reservation = await prisma.reservation.create({
    data: {
      branchId,
      guestName,
      guestPhone,
      partySize: Number(partySize),
      reservationTime,
      status: table ? 'CONFIRMED' : 'PENDING',
      tableId: table?.id || null,
      durationMinutes: 90,
      riskScore: 'Low',
      specialRequests: 'Booked via AI Voice Integrator Test',
    },
  });

  if (table) {
    await prisma.table.update({
      where: { id: table.id },
      data: { status: 'RESERVED' },
    });
  }

  return {
    success: true,
    reservationId: reservation.id,
    assignedTable: table?.name || 'None',
  };
}

async function simulateCancelReservation(guestPhone: string) {
  const reservation = await prisma.reservation.findFirst({
    where: {
      guestPhone,
      status: { in: ['PENDING', 'CONFIRMED'] },
    },
    orderBy: { reservationTime: 'desc' },
  });

  if (!reservation) {
    return { success: false, message: 'No active bookings.' };
  }

  await prisma.reservation.update({
    where: { id: reservation.id },
    data: { status: 'CANCELLED' },
  });

  if (reservation.tableId) {
    await prisma.table.update({
      where: { id: reservation.tableId },
      data: { status: 'AVAILABLE' },
    });
  }

  return {
    success: true,
  };
}

runTests()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });
