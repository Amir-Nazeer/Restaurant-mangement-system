import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // 1. Clean up existing data
  await prisma.reservation.deleteMany({});
  await prisma.waitlist.deleteMany({});
  await prisma.table.deleteMany({});
  await prisma.branch.deleteMany({});
  await prisma.restaurant.deleteMany({});
  await prisma.customerProfile.deleteMany({});
  await prisma.user.deleteMany({});

  // 2. Create Users
  const passwordHash = await bcrypt.hash('password123', 10);

  const admin = await prisma.user.create({
    data: {
      email: 'admin@airos.com',
      passwordHash,
      name: 'System Admin',
      role: 'ADMIN',
    },
  });

  const owner = await prisma.user.create({
    data: {
      email: 'mario@example.com',
      passwordHash,
      name: 'Chef Mario',
      role: 'OWNER',
    },
  });

  const customer = await prisma.user.create({
    data: {
      email: 'jane@example.com',
      passwordHash,
      name: 'Jane Doe',
      role: 'CUSTOMER',
    },
  });

  // Create Customer Profile for Jane
  await prisma.customerProfile.create({
    data: {
      userId: customer.id,
      name: customer.name,
      email: customer.email,
      phone: '+15551234567',
      visitCount: 3,
      totalSpend: 154.50,
      preferences: JSON.stringify({
        allergies: ['peanuts'],
        favoriteSection: 'Outdoor',
        favoriteTable: 'Table 7'
      })
    }
  });

  console.log('Created Users:', { admin: admin.email, owner: owner.email, customer: customer.email });

  // 3. Create Restaurant
  const restaurant = await prisma.restaurant.create({
    data: {
      name: 'Bella Italia',
      ownerId: owner.id,
    },
  });

  // 4. Create Branch
  const branch = await prisma.branch.create({
    data: {
      name: 'Bella Italia Downtown',
      address: '123 Main Street, Downtown',
      phone: '+15559876543',
      restaurantId: restaurant.id,
    },
  });

  console.log('Created Restaurant & Branch:', restaurant.name, '-', branch.name);

  // 5. Create Tables
  const tablesData = [
    { name: 'Table 1', capacity: 2, section: 'Indoor' },
    { name: 'Table 2', capacity: 2, section: 'Indoor' },
    { name: 'Table 3', capacity: 4, section: 'Indoor' },
    { name: 'Table 4', capacity: 4, section: 'Indoor' },
    { name: 'Table 5', capacity: 6, section: 'Indoor' },
    { name: 'Table 6', capacity: 8, section: 'Indoor' },
    { name: 'Table 7', capacity: 2, section: 'Outdoor' },
    { name: 'Table 8', capacity: 4, section: 'Outdoor' },
    { name: 'Table 9', capacity: 4, section: 'Bar' },
    { name: 'Table 10', capacity: 2, section: 'Bar' },
  ];

  for (const table of tablesData) {
    await prisma.table.create({
      data: {
        name: table.name,
        capacity: table.capacity,
        section: table.section,
        branchId: branch.id,
        status: 'AVAILABLE',
      },
    });
  }

  console.log('Created 10 tables successfully.');
  console.log('Database Seeding Completed!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
