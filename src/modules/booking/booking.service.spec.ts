import { Test, TestingModule } from '@nestjs/testing';
import { BookingService } from './booking.service.js';
import { PrismaService } from '../../common/prisma.service.js';
import {
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { SlotStatus } from '../../common/types.js';

describe('BookingService', () => {
  let service: BookingService;
  let prisma: PrismaService;

  const mockPrisma = {
    payment: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    availabilitySlot: {
      update: jest.fn(),
    },
    consultation: {
      create: jest.fn(),
    },
    auditLog: {
      create: jest.fn(),
    },
    $transaction: jest.fn((callback) => callback(mockPrisma)),
    $queryRaw: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<BookingService>(BookingService);
    prisma = module.get<PrismaService>(PrismaService);

    jest.clearAllMocks();
  });

  it('should book a slot successfully when it is available', async () => {
    const patientId = 'patient-uuid';
    const dto = {
      slotId: 'slot-uuid',
      amount: 150.0,
      transactionId: 'tx_123456',
    };

    mockPrisma.payment.findUnique.mockResolvedValue(null);

    // Future date
    const futureDate = new Date();
    futureDate.setHours(futureDate.getHours() + 2);

    mockPrisma.$queryRaw.mockResolvedValue([
      {
        id: dto.slotId,
        doctorId: 'doctor-uuid',
        startTime: futureDate,
        endTime: new Date(),
        status: SlotStatus.AVAILABLE,
        version: 0,
      },
    ]);

    mockPrisma.availabilitySlot.update.mockResolvedValue({});
    mockPrisma.consultation.create.mockResolvedValue({
      id: 'consultation-uuid',
      status: 'SCHEDULED',
    });
    mockPrisma.payment.create.mockResolvedValue({});
    mockPrisma.auditLog.create.mockResolvedValue({});

    const result = await service.bookSlot(patientId, dto, 'idem-key');

    expect(result).toBeDefined();
    expect(result.consultationId).toBe('consultation-uuid');
    expect(mockPrisma.payment.findUnique).toHaveBeenCalledWith({
      where: { transactionId: dto.transactionId },
    });
    expect(mockPrisma.$queryRaw).toHaveBeenCalled();
    expect(mockPrisma.availabilitySlot.update).toHaveBeenCalledWith({
      where: { id: dto.slotId },
      data: { status: SlotStatus.BOOKED, version: { increment: 1 } },
    });
  });

  it('should throw ConflictException if transaction ID has already been processed', async () => {
    const patientId = 'patient-uuid';
    const dto = {
      slotId: 'slot-uuid',
      amount: 150.0,
      transactionId: 'tx_already_used',
    };

    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'existing-payment-id',
    });

    await expect(service.bookSlot(patientId, dto)).rejects.toThrow(
      ConflictException,
    );
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('should throw NotFoundException if the slot does not exist', async () => {
    const patientId = 'patient-uuid';
    const dto = {
      slotId: 'slot-does-not-exist',
      amount: 150.0,
      transactionId: 'tx_123',
    };

    mockPrisma.payment.findUnique.mockResolvedValue(null);
    mockPrisma.$queryRaw.mockResolvedValue([]); // No slot returned

    await expect(service.bookSlot(patientId, dto)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('should throw ConflictException if the slot is already booked', async () => {
    const patientId = 'patient-uuid';
    const dto = {
      slotId: 'slot-uuid',
      amount: 150.0,
      transactionId: 'tx_123',
    };

    mockPrisma.payment.findUnique.mockResolvedValue(null);
    mockPrisma.$queryRaw.mockResolvedValue([
      {
        id: dto.slotId,
        doctorId: 'doctor-uuid',
        startTime: new Date(Date.now() + 100000),
        status: SlotStatus.BOOKED, // Booked status
      },
    ]);

    await expect(service.bookSlot(patientId, dto)).rejects.toThrow(
      ConflictException,
    );
  });

  it('should throw BadRequestException if booking a slot in the past', async () => {
    const patientId = 'patient-uuid';
    const dto = {
      slotId: 'slot-uuid',
      amount: 150.0,
      transactionId: 'tx_123',
    };

    mockPrisma.payment.findUnique.mockResolvedValue(null);

    // Past date
    const pastDate = new Date();
    pastDate.setHours(pastDate.getHours() - 2);

    mockPrisma.$queryRaw.mockResolvedValue([
      {
        id: dto.slotId,
        doctorId: 'doctor-uuid',
        startTime: pastDate,
        status: SlotStatus.AVAILABLE,
      },
    ]);

    await expect(service.bookSlot(patientId, dto)).rejects.toThrow(
      BadRequestException,
    );
  });
});
