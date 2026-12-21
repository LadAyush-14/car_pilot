import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const currentYear = new Date().getFullYear();

  // 1. Seed Staff Users (Admin & Employee)
  const adminPasswordHash = await bcrypt.hash('dealer123', 12);
  const employeePasswordHash = await bcrypt.hash('employee123', 12);

  const adminUser = await prisma.staffUser.upsert({
    where: { email: 'admin@motorledger.in' },
    update: { userId: 'admin' },
    create: {
      userId: 'admin',
      name: 'Rajesh Sharma',
      email: 'admin@motorledger.in',
      phone: '9820011223',
      role: 'Admin',
      accessScope: 'Full Admin',
      branch: 'Mumbai Main Showroom',
      passwordHash: adminPasswordHash,
      status: 'Active',
      canApproveSalesReady: true,
    },
  });

  await prisma.staffUser.upsert({
    where: { email: 'employee@motorledger.in' },
    update: { userId: 'employee' },
    create: {
      userId: 'employee',
      name: 'Amit Verma',
      email: 'employee@motorledger.in',
      phone: '9820044556',
      role: 'Employee',
      accessScope: 'Employee Entry',
      branch: 'Mumbai Main Showroom',
      passwordHash: employeePasswordHash,
      status: 'Active',
      canApproveSalesReady: false,
    },
  });

  // 2. Seed Default Dealership Profile
  let profile = await prisma.dealershipProfile.findFirst({
    where: { isDeleted: false },
  });

  if (!profile) {
    profile = await prisma.dealershipProfile.create({
      data: {
        name: 'MotorLedger Pre-Owned Cars Pvt. Ltd.',
        gstin: '27AABCM1234F1Z5',
        address: 'Plot 42, Link Road, Andheri West, Mumbai, Maharashtra 400053',
        phone: '+91 22 4099 8800',
        defaultGstRate: 18.0,
      },
    });
  }

  // 3. Seed Default Approver linked to Admin
  const existingApprover = await prisma.approver.findFirst({
    where: { profileId: profile.id, staffUserId: adminUser.id, isDeleted: false },
  });

  if (!existingApprover) {
    await prisma.approver.create({
      data: {
        profileId: profile.id,
        staffUserId: adminUser.id,
        name: adminUser.name,
        isActive: true,
      },
    });
  }

  // 4. Initialize Sequence Counters for Current Year
  for (const prefix of ['VCH', 'INV', 'RF']) {
    await prisma.sequence.upsert({
      where: { prefix_year: { prefix, year: currentYear } },
      update: {},
      create: {
        prefix,
        year: currentYear,
        lastValue: 0,
      },
    });
  }

  console.log('Seed completed: Dealership profile, Admin & Employee accounts, and sequences ready.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
