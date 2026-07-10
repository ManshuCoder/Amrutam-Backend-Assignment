import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { BullModule } from '@nestjs/bullmq';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { SlotsModule } from './modules/slots/slots.module.js';
import { BookingModule } from './modules/booking/booking.module.js';
import { ConsultationsModule } from './modules/consultations/consultations.module.js';
import { DoctorsModule } from './modules/doctors/doctors.module.js';
import { AnalyticsModule } from './modules/analytics/analytics.module.js';

const mockRedis = process.env.MOCK_REDIS === 'true';

@Module({
  imports: [
    // Global Config Module
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    // Structured logging using Pino
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => ({
        pinoHttp: {
          level:
            configService.get<string>('NODE_ENV') === 'production'
              ? 'info'
              : 'debug',
          transport:
            configService.get<string>('NODE_ENV') !== 'production'
              ? { target: 'pino-pretty', options: { colorize: true } }
              : undefined,
          redact: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.body.password',
          ],
        },
      }),
    }),

    // Background job queues using Redis & BullMQ (skipped in local mock mode)
    ...(mockRedis
      ? []
      : [
          BullModule.forRootAsync({
            imports: [ConfigModule],
            inject: [ConfigService],
            useFactory: async (configService: ConfigService) => ({
              connection: {
                host: configService.get<string>('REDIS_HOST') || 'localhost',
                port: configService.get<number>('REDIS_PORT') || 6379,
              },
            }),
          }),
        ]),

    // Application Domain Modules
    AuthModule,
    SlotsModule,
    BookingModule,
    ConsultationsModule,
    DoctorsModule,
    AnalyticsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
