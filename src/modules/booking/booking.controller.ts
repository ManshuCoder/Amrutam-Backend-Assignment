import {
  Controller,
  Post,
  Body,
  UseGuards,
  UseInterceptors,
  Headers,
  Req,
} from '@nestjs/common';
import { BookingService } from './booking.service.js';
import { BookSlotDto } from './dto/book-slot.dto.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { Role } from '../../common/types.js';
import { IdempotencyInterceptor } from '../../common/idempotency.interceptor.js';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiHeader,
  ApiBearerAuth,
} from '@nestjs/swagger';

@ApiTags('Consultation Booking')
@Controller('bookings')
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.PATIENT)
  @UseInterceptors(IdempotencyInterceptor)
  @ApiBearerAuth()
  @ApiHeader({
    name: 'x-idempotency-key',
    description:
      'Unique key to identify mutating requests and prevent double transactions',
    required: true,
  })
  @ApiOperation({ summary: 'Book doctor availability slot (Patient only)' })
  @ApiResponse({ status: 201, description: 'Slot successfully booked' })
  @ApiResponse({ status: 400, description: 'Invalid date or parameters' })
  @ApiResponse({
    status: 409,
    description: 'Slot already booked / Idempotency conflict',
  })
  async bookSlot(
    @Req() req: any,
    @Body() dto: BookSlotDto,
    @Headers('x-idempotency-key') idempotencyKey: string,
  ) {
    return this.bookingService.bookSlot(req.user.id, dto, idempotencyKey);
  }
}
