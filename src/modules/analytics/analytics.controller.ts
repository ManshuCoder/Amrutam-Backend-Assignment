import { Controller, Get, UseGuards } from '@nestjs/common';
import { AnalyticsService } from './analytics.service.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { Role } from '../../common/types.js';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';

@ApiTags('Admin Operations & Telemetry')
@Controller('admin/analytics')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get()
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary:
      'Retrieve system telemetry, aggregate revenues, and doctor loads (Admin only)',
  })
  @ApiResponse({
    status: 200,
    description: 'Aggregated analytics and system state returned',
  })
  @ApiResponse({ status: 403, description: 'Forbidden access' })
  async getSystemStats() {
    return this.analyticsService.getAggregatedStats();
  }
}
