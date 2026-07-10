import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConsultationsService } from './consultations.service.js';
import { ConsultationsController } from './consultations.controller.js';
import { PrescriptionsProcessor } from './prescriptions.processor.js';
import { PrismaService } from '../../common/prisma.service.js';
import { AuthModule } from '../auth/auth.module.js';

const mockRedis = process.env.MOCK_REDIS === 'true';

@Module({
  imports: [
    AuthModule,
    // Register the BullMQ background queue for prescriptions (skipped in mock mode)
    ...(mockRedis
      ? []
      : [
          BullModule.registerQueue({
            name: 'prescriptions',
          }),
        ]),
  ],
  controllers: [ConsultationsController],
  providers: [
    ConsultationsService,
    PrismaService,
    // Register the real processor or the mock queue provider
    ...(mockRedis
      ? [
          {
            provide: 'BullQueue_prescriptions',
            useValue: {
              add: async (name: string, data: any) => {
                console.log(`[MockQueue] Enqueued job: ${name}`, data);

                // Simulate in-process execution of PDF generation
                setTimeout(async () => {
                  try {
                    const prisma = new PrismaService();
                    const pdfUrl = `https://amrutam-telemedicine.s3.amazonaws.com/prescriptions/${data.prescriptionId}.pdf`;
                    await prisma.prescription.update({
                      where: { id: data.prescriptionId },
                      data: { signedPdfUrl: pdfUrl },
                    });
                    console.log(
                      `[MockQueue] Generated PDF for prescription: ${data.prescriptionId}`,
                    );
                  } catch (err) {
                    console.error('[MockQueue] Error running mock job:', err);
                  }
                }, 1000);

                return { id: 'mock-job-id' };
              },
            },
          },
        ]
      : [PrescriptionsProcessor]),
  ],
  exports: [ConsultationsService],
})
export class ConsultationsModule {}
