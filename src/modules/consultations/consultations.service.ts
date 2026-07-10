import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { EncryptionService } from '../../common/encryption.service.js';
import { CompleteConsultationDto } from './dto/complete-consultation.dto.js';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import {
  ConsultationStatus,
  SlotStatus,
  PaymentStatus,
} from '../../common/types.js';

@Injectable()
export class ConsultationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryptionService: EncryptionService,
    @InjectQueue('prescriptions') private readonly prescriptionQueue: Queue,
  ) {}

  async completeConsultation(
    doctorId: string,
    consultationId: string,
    dto: CompleteConsultationDto,
  ) {
    const doctorProfile = await this.prisma.doctor.findUnique({
      where: { userId: doctorId },
    });
    if (!doctorProfile) {
      throw new ForbiddenException(
        'Only registered doctors can complete consultations',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const consultation = await tx.consultation.findUnique({
        where: { id: consultationId },
        include: { slot: true },
      });

      if (!consultation) {
        throw new NotFoundException('Consultation not found');
      }

      if (consultation.doctorId !== doctorProfile.id) {
        throw new ForbiddenException(
          'You are not assigned to this consultation',
        );
      }

      if (consultation.status !== ConsultationStatus.SCHEDULED) {
        throw new BadRequestException('Consultation is not in SCHEDULED state');
      }

      // Encrypt PHI parameters
      const encryptedMedicine = this.encryptionService.encrypt(
        JSON.stringify(dto.medicineDetails),
      );
      const encryptedDosage = this.encryptionService.encrypt(
        dto.dosageInstructions,
      );
      const encryptedNotes = dto.notes
        ? this.encryptionService.encrypt(dto.notes)
        : null;

      // Create prescription record
      const prescription = await tx.prescription.create({
        data: {
          consultationId: consultation.id,
          medicineDetails: encryptedMedicine,
          dosageInstructions: encryptedDosage,
          notes: encryptedNotes,
        },
      });

      // Update consultation status to COMPLETED
      await tx.consultation.update({
        where: { id: consultationId },
        data: { status: ConsultationStatus.COMPLETED },
      });

      // Offload PDF generation to background workers
      await this.prescriptionQueue.add('generate-pdf', {
        consultationId: consultation.id,
        prescriptionId: prescription.id,
      });

      // Compliance log
      await tx.auditLog.create({
        data: {
          userId: doctorProfile.userId,
          action: 'CONSULTATION_COMPLETED',
          details: `Doctor completed consultation ${consultation.id} and issued prescription. PDF generation enqueued.`,
        },
      });

      return {
        message: 'Consultation completed successfully',
        consultationId: consultation.id,
        status: ConsultationStatus.COMPLETED,
      };
    });
  }

  async cancelConsultation(
    userId: string,
    userRole: string,
    consultationId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const consultation = await tx.consultation.findUnique({
        where: { id: consultationId },
        include: { slot: true, doctor: true },
      });

      if (!consultation) {
        throw new NotFoundException('Consultation not found');
      }

      // Check access permission: patient, assigned doctor, or admin
      if (userRole === 'PATIENT' && consultation.patientId !== userId) {
        throw new ForbiddenException(
          'You are not authorized to cancel this consultation',
        );
      }

      if (userRole === 'DOCTOR' && consultation.doctor.userId !== userId) {
        throw new ForbiddenException(
          'You are not authorized to cancel this consultation',
        );
      }

      if (consultation.status !== ConsultationStatus.SCHEDULED) {
        throw new BadRequestException(
          'Consultation cannot be cancelled in its current state',
        );
      }

      // Cancel consultation
      await tx.consultation.update({
        where: { id: consultationId },
        data: { status: ConsultationStatus.CANCELLED },
      });

      // Free up availability slot
      await tx.availabilitySlot.update({
        where: { id: consultation.slotId },
        data: { status: SlotStatus.AVAILABLE },
      });

      // Refund payment log status
      await tx.payment.update({
        where: { consultationId: consultation.id },
        data: { status: PaymentStatus.FAILED }, // Or REFUNDED if added to enum, we use FAILED to mark cancelled transactions
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          userId,
          action: 'CONSULTATION_CANCELLED',
          details: `Consultation ${consultationId} cancelled. Slot ${consultation.slotId} is now AVAILABLE.`,
        },
      });

      return {
        message: 'Consultation cancelled successfully',
        consultationId,
        status: ConsultationStatus.CANCELLED,
      };
    });
  }

  async getConsultations(userId: string, role: string) {
    const whereClause: any = {};
    if (role === 'PATIENT') {
      whereClause.patientId = userId;
    } else if (role === 'DOCTOR') {
      const doctor = await this.prisma.doctor.findUnique({
        where: { userId },
      });
      if (!doctor) {
        throw new NotFoundException('Doctor profile not found');
      }
      whereClause.doctorId = doctor.id;
    }

    return this.prisma.consultation.findMany({
      where: whereClause,
      include: {
        slot: true,
        prescription: true,
        payment: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }
}
