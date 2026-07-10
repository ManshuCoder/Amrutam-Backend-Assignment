import { IsDateString, IsNotEmpty } from 'class-validator';

export class CreateSlotDto {
  @IsDateString({}, { message: 'Invalid start time format' })
  @IsNotEmpty({ message: 'Start time is required' })
  startTime!: string;

  @IsDateString({}, { message: 'Invalid end time format' })
  @IsNotEmpty({ message: 'End time is required' })
  endTime!: string;
}
