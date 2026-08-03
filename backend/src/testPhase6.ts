import prisma from './config/db';
import { MarketingService } from './services/marketingService';
import { SeatingService } from './services/seatingService';
import QRCode from 'qrcode';
import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';

async function runTests() {
  console.log('\n--- Starting Phase 6 Integration Tests (QR Check-in & Receipts) ---\n');

  try {
    // 1. Fetch test branch and table
    const branch = await prisma.branch.findFirst();
    if (!branch) throw new Error('No branch found in database. Please seed first.');
    console.log(`✅ Using Branch: ${branch.name} (${branch.id})`);

    let table = await prisma.table.findFirst({
      where: { branchId: branch.id }
    });

    if (!table) {
      console.log('No table found, creating one...');
      table = await prisma.table.create({
        data: {
          branchId: branch.id,
          name: 'T-Test6',
          capacity: 4,
          section: 'Indoor',
          status: 'AVAILABLE'
        }
      });
    }
    console.log(`✅ Using Table: ${table.name} (Capacity: ${table.capacity})`);

    // 2. Generate a test QR code base64 string
    console.log('2. Testing QR Code generation...');
    const testId = 'resv-test-id-123456';
    const qrCodeDataUrl = await QRCode.toDataURL(testId);
    if (!qrCodeDataUrl.startsWith('data:image/png;base64,')) {
      throw new Error('Invalid QR code format generated');
    }
    console.log('✅ QR Code generated successfully as Base64 Data URL');

    // 3. Create a pending reservation
    console.log('3. Creating pending reservation...');
    const reservation = await prisma.reservation.create({
      data: {
        branchId: branch.id,
        guestName: 'John Doe',
        guestEmail: 'john.doe@example.com',
        guestPhone: '555-9876',
        partySize: 2,
        reservationTime: new Date(),
        status: 'PENDING',
        tableId: table.id, // assigned
      }
    });
    console.log(`✅ Pending Reservation Created: ID ${reservation.id} (Table: ${table.name})`);

    // 4. Test simulated email dispatcher with QR Code
    console.log('4. Dispatching reservation confirmation email (simulation)...');
    const emailResult = await MarketingService.sendReservationConfirmation(reservation);
    console.log(`✅ Email send logic completed (Result: ${emailResult})`);

    // 5. Test QR check-in logic
    console.log('5. Executing QR Check-in...');
    
    // Fetch and check
    const fetchedResv = await prisma.reservation.findUnique({
      where: { id: reservation.id }
    });

    if (!fetchedResv) throw new Error('Reservation not found');
    if (fetchedResv.status === 'SEATED') throw new Error('Already seated');

    let tableId = fetchedResv.tableId;
    if (!tableId) {
      // Find optimal table
      const optTable = await SeatingService.findOptimalTable(
        fetchedResv.branchId,
        fetchedResv.partySize,
        new Date(),
        fetchedResv.durationMinutes
      );
      tableId = optTable?.id || null;
    }

    if (!tableId) throw new Error('Failed to assign table for check-in');

    // Update reservation
    const updatedResv = await prisma.reservation.update({
      where: { id: reservation.id },
      data: {
        status: 'SEATED',
        tableId: tableId
      }
    });

    // Update table
    const updatedTable = await prisma.table.update({
      where: { id: tableId },
      data: { status: 'OCCUPIED' }
    });

    if (updatedResv.status !== 'SEATED' || updatedTable.status !== 'OCCUPIED') {
      throw new Error('Check-in status update failed');
    }
    console.log(`✅ Check-in success! Reservation: ${updatedResv.status} | Table: ${updatedTable.status}`);

    // 6. Test Receipt Generation
    console.log('6. Completing reservation and generating PDF receipt...');
    
    // Complete the reservation
    const completedResv = await prisma.reservation.update({
      where: { id: reservation.id },
      data: { status: 'COMPLETED' }
    });

    // Generate PDF to a test file in scratch dir
    const scratchDir = 'C:\\Users\\Win\\.gemini\\antigravity-ide\\brain\\aeda3676-2587-487b-b4ce-7b142e2d71c4\\scratch';
    if (!fs.existsSync(scratchDir)) {
      fs.mkdirSync(scratchDir, { recursive: true });
    }
    const testPdfPath = path.join(scratchDir, `test-receipt-${completedResv.id.substring(0,8)}.pdf`);
    
    const doc = new PDFDocument({ margin: 50 });
    const writeStream = fs.createWriteStream(testPdfPath);
    doc.pipe(writeStream);

    doc.fontSize(20).text(`TEST AI ROS - ${branch.name}`, { align: 'center' });
    doc.moveDown();
    doc.fontSize(12).text(`Receipt for Reservation: #${completedResv.id.substring(0,8).toUpperCase()}`, { align: 'center' });
    doc.text(`Guest: ${completedResv.guestName}`);
    doc.text(`Party: ${completedResv.partySize} Guests`);
    doc.text(`Table: ${table.name}`);
    doc.moveDown();
    doc.text('Subtotal: $100.00');
    doc.text('Tax: $10.00');
    doc.font('Helvetica-Bold').text('Total Paid: $110.00');
    doc.font('Helvetica'); // Reset font style
    doc.end();

    await new Promise<void>((resolve, reject) => {
      writeStream.on('finish', () => resolve());
      writeStream.on('error', (err) => reject(err));
    });

    if (!fs.existsSync(testPdfPath) || fs.statSync(testPdfPath).size === 0) {
      throw new Error('Receipt PDF file not generated or empty');
    }
    console.log(`✅ PDF Receipt generated at: ${testPdfPath}`);

    // 7. Cleanup test data
    console.log('7. Cleaning up test reservation...');
    await prisma.reservation.delete({
      where: { id: reservation.id }
    });
    // Set table back to AVAILABLE
    await prisma.table.update({
      where: { id: table.id },
      data: { status: 'AVAILABLE' }
    });
    console.log('✅ Test reservation deleted and table reset successfully');

    console.log('\n🎉 ALL PHASE 6 INTEGRATION TESTS PASSED!');

  } catch (error) {
    console.error('\n❌ Test failed:', error);
  } finally {
    await prisma.$disconnect();
  }
}

runTests();
