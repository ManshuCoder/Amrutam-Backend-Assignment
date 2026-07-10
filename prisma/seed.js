import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seeding...');

  // Clean existing tables (in order of relationships)
  await prisma.auditLog.deleteMany({});
  await prisma.idempotencyKey.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.prescription.deleteMany({});
  await prisma.consultation.deleteMany({});
  await prisma.availabilitySlot.deleteMany({});
  await prisma.doctor.deleteMany({});
  await prisma.profile.deleteMany({});
  await prisma.user.deleteMany({});

  console.log('🧹 Cleaned existing records.');

  const saltRounds = 12;
  const adminPassword = await bcrypt.hash('adminpassword123', saltRounds);
  const doctorPassword = await bcrypt.hash('doctorpassword123', saltRounds);
  const patientPassword = await bcrypt.hash('patientpassword123', saltRounds);

  // 1. Create Admin
  const admin = await prisma.user.create({
    data: {
      email: 'admin@amrutam.com',
      passwordHash: adminPassword,
      role: 'ADMIN',
      profile: {
        create: {
          fullName: 'iv:tag:encryptedFullNameAdmin', // mock encrypted string representation
          phone: 'iv:tag:encryptedPhoneAdmin',
        },
      },
    },
  });
  console.log(`👤 Created Admin: ${admin.email}`);

  // 2. Create Doctors
  const doctor1 = await prisma.user.create({
    data: {
      email: 'cardio.doctor@amrutam.com',
      passwordHash: doctorPassword,
      role: 'DOCTOR',
      profile: {
        create: {
          fullName: 'iv:tag:encryptedFullNameDoc1',
          phone: 'iv:tag:encryptedPhoneDoc1',
        },
      },
      doctorProfile: {
        create: {
          specialization: 'Cardiology',
          qualifications: JSON.stringify(['MBBS', 'MD (Cardiology)']),
          rating: 4.8,
          bio: 'Senior Cardiologist with 12+ years of experience in heart care.',
        },
      },
    },
    include: { doctorProfile: true },
  });
  console.log(`👤 Created Doctor: ${doctor1.email}`);

  const doctor2 = await prisma.user.create({
    data: {
      email: 'ortho.doctor@amrutam.com',
      passwordHash: doctorPassword,
      role: 'DOCTOR',
      profile: {
        create: {
          fullName: 'iv:tag:encryptedFullNameDoc2',
          phone: 'iv:tag:encryptedPhoneDoc2',
        },
      },
      doctorProfile: {
        create: {
          specialization: 'Orthopedics',
          qualifications: JSON.stringify(['MBBS', 'MS (Orthopedics)']),
          rating: 4.6,
          bio: 'Orthopedic specialist in bone surgeries and joint care.',
        },
      },
    },
    include: { doctorProfile: true },
  });
  console.log(`👤 Created Doctor: ${doctor2.email}`);

  // 3. Create Patients
  const patient1 = await prisma.user.create({
    data: {
      email: 'patient1@amrutam.com',
      passwordHash: patientPassword,
      role: 'PATIENT',
      profile: {
        create: {
          fullName: 'iv:tag:encryptedFullNamePatient1',
          phone: 'iv:tag:encryptedPhonePatient1',
        },
      },
    },
  });
  console.log(`👤 Created Patient: ${patient1.email}`);

  const patient2 = await prisma.user.create({
    data: {
      email: 'patient2@amrutam.com',
      passwordHash: patientPassword,
      role: 'PATIENT',
      profile: {
        create: {
          fullName: 'iv:tag:encryptedFullNamePatient2',
          phone: 'iv:tag:encryptedPhonePatient2',
        },
      },
    },
  });
  console.log(`👤 Created Patient: ${patient2.email}`);

  // 4. Create Availability Slots for Doctors
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);

  const slotTimes = [
    { start: 9, end: 10 },
    { start: 11, end: 12 },
    { start: 14, end: 15 },
  ];

  for (const time of slotTimes) {
    const start = new Date(tomorrow);
    start.setHours(time.start, 0, 0, 0);

    const end = new Date(tomorrow);
    end.setHours(time.end, 0, 0, 0);

    await prisma.availabilitySlot.create({
      data: {
        doctorId: doctor1.doctorProfile.id,
        startTime: start,
        endTime: end,
        status: 'AVAILABLE',
      },
    });

    await prisma.availabilitySlot.create({
      data: {
        doctorId: doctor2.doctorProfile.id,
        startTime: start,
        endTime: end,
        status: 'AVAILABLE',
      },
    });
  }

  console.log('📅 Added availability slots for doctors tomorrow.');
  console.log('✅ Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
