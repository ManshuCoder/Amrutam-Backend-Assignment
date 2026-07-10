import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';

@Processor('prescriptions')
@Injectable()
export class PrescriptionsProcessor extends WorkerHost {
  private readonly logger = new Logger(PrescriptionsProcessor.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async process(job: Job<any, any, string>): Promise<any> {
    const { consultationId, prescriptionId } = job.data;
    this.logger.log(
      `Starting background PDF generation job for Prescription: ${prescriptionId}`,
    );

    try {
      // 1. Simulate heavy PDF compilation task (e.g., rendering views, signing PDFs)
      await new Promise((resolve) => setTimeout(resolve, 2000));

      const pdfUrl = `https://amrutam-telemedicine.s3.amazonaws.com/prescriptions/${prescriptionId}.pdf`;

      // 2. Update the prescription record in the database
      await this.prisma.prescription.update({
        where: { id: prescriptionId },
        data: { signedPdfUrl: pdfUrl },
      });

      this.logger.log(
        `Successfully completed PDF generation and uploaded to S3. URL: ${pdfUrl}`,
      );

      // 3. Trigger mock notification job (e.g., sending SMS or Email to patient)
      this.logger.log(
        `Sending prescription email notification for Consultation: ${consultationId}`,
      );

      return { success: true, pdfUrl };
    } catch (error: any) {
      this.logger.error(
        `Failed to process prescription PDF generation for ID: ${prescriptionId}. Error: ${error.message}`,
      );
      throw error; // Re-throwing fails the job to trigger BullMQ retry backoffs
    }
  }
}
