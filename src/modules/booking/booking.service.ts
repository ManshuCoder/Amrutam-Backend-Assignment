import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { BookSlotDto } from './dto/book-slot.dto.js';
import { SlotStatus } from '../../common/types.js';

@Injectable()
export class BookingService {
  constructor(private readonly prisma: PrismaService) {}

  async bookSlot(patientId: string, dto: BookSlotDto, idempotencyKey?: string) {
    // Start ACID transaction
    return this.prisma.$transaction(async (tx) => {
      // 1. Check if the payment transaction is already used (double payments verification)
      const existingPayment = await tx.payment.findUnique({
        where: { transactionId: dto.transactionId },
      });
      if (existingPayment) {
        throw new ConflictException(
          'Payment transaction ID has already been processed',
        );
      }

      // 2. Lock the availability slot row using raw SELECT FOR UPDATE for concurrency safety
      const slots: any[] = await tx.$queryRaw`
        SELECT * FROM availability_slots WHERE id = ${dto.slotId} FOR UPDATE
      `;

      if (!slots || slots.length === 0) {
        throw new NotFoundException('Availability slot not found');
      }

      const slot = slots[0];

      // 3. Verify slot availability status
      if (slot.status !== SlotStatus.AVAILABLE) {
        throw new ConflictException(
          'This slot has already been booked by another user',
        );
      }

      if (new Date(slot.startTime) <= new Date()) {
        throw new BadRequestException('Cannot book a slot in the past');
      }

      // 4. Update the slot status to BOOKED and increment version
      await tx.availabilitySlot.update({
        where: { id: slot.id },
        data: {
          status: SlotStatus.BOOKED,
          version: { increment: 1 },
        },
      });

      // 5. Create the Consultation record
      const consultation = await tx.consultation.create({
        data: {
          patientId,
          doctorId: slot.doctorId,
          slotId: slot.id,
          status: 'SCHEDULED',
        },
      });

      // 6. Record payment details with reference transaction ID and idempotency key
      await tx.payment.create({
        data: {
          consultationId: consultation.id,
          userId: patientId,
          amount: dto.amount,
          status: 'SUCCESSFUL',
          transactionId: dto.transactionId,
          idempotencyKey: idempotencyKey || null,
        },
      });

      // 7. Write to compliance Audit Logs
      await tx.auditLog.create({
        data: {
          userId: patientId,
          action: 'SLOT_BOOKED',
          details: `Patient booked slot ${slot.id} with Doctor ${slot.doctorId}. Consultation ID: ${consultation.id}`,
        },
      });

      return {
        message: 'Booking successful',
        consultationId: consultation.id,
        doctorId: slot.doctorId,
        slotId: slot.id,
        status: consultation.status,
      };
    });
  }
}
