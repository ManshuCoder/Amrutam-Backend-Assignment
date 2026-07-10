import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { CreateSlotDto } from './dto/create-slot.dto.js';
import { SlotStatus } from '../../common/types.js';

@Injectable()
export class SlotsService {
  constructor(private readonly prisma: PrismaService) {}

  async createSlot(userId: string, dto: CreateSlotDto) {
    // Find doctor profile
    const doctor = await this.prisma.doctor.findUnique({
      where: { userId },
    });
    if (!doctor) {
      throw new NotFoundException('Doctor profile not found for this user');
    }

    const start = new Date(dto.startTime);
    const end = new Date(dto.endTime);

    if (start <= new Date()) {
      throw new BadRequestException('Start time must be in the future');
    }
    if (end <= start) {
      throw new BadRequestException('End time must be after start time');
    }

    // Check for overlapping slots
    const overlapping = await this.prisma.availabilitySlot.findFirst({
      where: {
        doctorId: doctor.id,
        OR: [
          {
            startTime: { lte: start },
            endTime: { gte: start },
          },
          {
            startTime: { lte: end },
            endTime: { gte: end },
          },
        ],
      },
    });

    if (overlapping) {
      throw new BadRequestException(
        'This slot overlaps with an existing availability slot',
      );
    }

    const slot = await this.prisma.availabilitySlot.create({
      data: {
        doctorId: doctor.id,
        startTime: start,
        endTime: end,
        status: SlotStatus.AVAILABLE,
      },
    });

    return slot;
  }

  async getAvailableSlots(doctorId?: string) {
    const whereClause: any = {
      status: SlotStatus.AVAILABLE,
      startTime: {
        gte: new Date(),
      },
    };

    if (doctorId) {
      whereClause.doctorId = doctorId;
    }

    return this.prisma.availabilitySlot.findMany({
      where: whereClause,
      orderBy: {
        startTime: 'asc',
      },
      include: {
        doctor: {
          include: {
            user: {
              select: {
                email: true,
                profile: {
                  select: {
                    fullName: true,
                  },
                },
              },
            },
          },
        },
      },
    });
  }
}
