import { Controller, Get, Query } from '@nestjs/common';
import { DoctorsService } from './doctors.service.js';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery } from '@nestjs/swagger';

@ApiTags('Doctor Listings')
@Controller('doctors')
export class DoctorsController {
  constructor(private readonly doctorsService: DoctorsService) {}

  @Get()
  @ApiOperation({ summary: 'Search and filter doctor directories' })
  @ApiQuery({
    name: 'specialty',
    required: false,
    description: 'Doctor specialty (e.g., Cardiology)',
  })
  @ApiQuery({
    name: 'minRating',
    required: false,
    description: 'Minimum rating filter',
  })
  @ApiQuery({
    name: 'name',
    required: false,
    description: 'Doctor full name lookup',
  })
  @ApiResponse({ status: 200, description: 'List of matching doctors' })
  async searchDoctors(
    @Query('specialty') specialty?: string,
    @Query('minRating') minRating?: string,
    @Query('name') name?: string,
  ) {
    const minRatingNum = minRating ? parseFloat(minRating) : undefined;
    return this.doctorsService.searchDoctors(specialty, minRatingNum, name);
  }
}
