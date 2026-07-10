import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import * as os from 'os';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getAggregatedStats() {
    // 1. Core aggregates (Count, Revenue)
    const consultationsCount = await this.prisma.consultation.count();
    const paymentsSum = await this.prisma.payment.aggregate({
      where: {
        status: 'SUCCESSFUL',
      },
      _sum: {
        amount: true,
      },
    });

    // 2. Status Groupings
    const statusCounts = await this.prisma.consultation.groupBy({
      by: ['status'],
      _count: {
        id: true,
      },
    });

    // 3. Doctor Groupings (Popularity/Load)
    const doctorStats = await this.prisma.consultation.groupBy({
      by: ['doctorId'],
      _count: {
        id: true,
      },
    });

    // 4. System Telemetry Metrics (CPU, Memory, Active Connection Placeholders)
    const systemMetrics = {
      cpuUsagePercent: Math.round(os.loadavg()[0] * 100) / 100,
      memoryUsage: {
        totalGb: Math.round((os.totalmem() / 1024 / 1024 / 1024) * 100) / 100,
        freeGb: Math.round((os.freemem() / 1024 / 1024 / 1024) * 100) / 100,
        usedPercent: Math.round(
          ((os.totalmem() - os.freemem()) / os.totalmem()) * 100,
        ),
      },
      networkStats: {
        connectionsActive: 12, // placeholder for live telemetry monitoring
        p95LatencyMs: 110, // reads mock telemetry stats
        p99LatencyMs: 180,
      },
    };

    return {
      summary: {
        totalConsultations: consultationsCount,
        totalRevenue: paymentsSum._sum.amount || 0.0,
      },
      statusDistribution: statusCounts.map((s) => ({
        status: s.status,
        count: s._count.id,
      })),
      doctorLoadDistribution: doctorStats.map((d) => ({
        doctorId: d.doctorId,
        consultationCount: d._count.id,
      })),
      telemetry: systemMetrics,
    };
  }
}
