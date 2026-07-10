import {
  Controller,
  Post,
  Get,
  Body,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { SlotsService } from './slots.service.js';
import { CreateSlotDto } from './dto/create-slot.dto.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { Role } from '../../common/types.js';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';

@ApiTags('Doctor Slots')
@Controller('slots')
export class SlotsController {
  constructor(private readonly slotsService: SlotsService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.DOCTOR)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create availability slot (Doctor only)' })
  @ApiResponse({ status: 201, description: 'Slot created successfully' })
  @ApiResponse({
    status: 400,
    description: 'Overlapping or invalid slot parameters',
  })
  async createSlot(@Req() req: any, @Body() dto: CreateSlotDto) {
    return this.slotsService.createSlot(req.user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Get all available future slots' })
  @ApiQuery({
    name: 'doctorId',
    required: false,
    description: 'Filter slots by Doctor ID',
  })
  @ApiResponse({ status: 200, description: 'List of available slots' })
  async getAvailableSlots(@Query('doctorId') doctorId?: string) {
    return this.slotsService.getAvailableSlots(doctorId);
  }
}
