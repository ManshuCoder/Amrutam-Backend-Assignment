import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  UseGuards,
  Req,
} from '@nestjs/common';
import { ConsultationsService } from './consultations.service.js';
import { CompleteConsultationDto } from './dto/complete-consultation.dto.js';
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

@ApiTags('Consultation Lifecycle')
@Controller('consultations')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class ConsultationsController {
  constructor(private readonly consultationsService: ConsultationsService) {}

  @Get()
  @Roles(Role.PATIENT, Role.DOCTOR, Role.ADMIN)
  @ApiOperation({ summary: 'List consultations for authenticated user' })
  @ApiResponse({ status: 200, description: 'List of consultations' })
  async getConsultations(@Req() req: any) {
    return this.consultationsService.getConsultations(
      req.user.id,
      req.user.role,
    );
  }

  @Post(':id/complete')
  @Roles(Role.DOCTOR)
  @ApiOperation({
    summary: 'Complete consultation and issue prescription (Doctor only)',
  })
  @ApiResponse({ status: 200, description: 'Consultation completed' })
  @ApiResponse({
    status: 400,
    description: 'Validation failed or invalid state',
  })
  @ApiResponse({ status: 403, description: 'Forbidden access' })
  async completeConsultation(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: CompleteConsultationDto,
  ) {
    return this.consultationsService.completeConsultation(req.user.id, id, dto);
  }

  @Post(':id/cancel')
  @Roles(Role.PATIENT, Role.DOCTOR, Role.ADMIN)
  @ApiOperation({ summary: 'Cancel active scheduled consultation' })
  @ApiResponse({
    status: 200,
    description: 'Consultation successfully cancelled',
  })
  @ApiResponse({ status: 400, description: 'Invalid state' })
  @ApiResponse({ status: 403, description: 'Forbidden access' })
  async cancelConsultation(@Req() req: any, @Param('id') id: string) {
    return this.consultationsService.cancelConsultation(
      req.user.id,
      req.user.role,
      id,
    );
  }
}
