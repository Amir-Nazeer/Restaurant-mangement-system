import prisma from './config/db';

async function main() {
  const reservations = await prisma.reservation.findMany({
    include: { branch: true }
  });
  console.log('--- Current Reservations ---');
  for (const res of reservations) {
    console.log(`ID: ${res.id} | Name: ${res.guestName} | Email: ${res.guestEmail} | Status: ${res.status}`);
  }
}
main().finally(() => prisma.$disconnect());
