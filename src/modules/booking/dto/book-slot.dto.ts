import { IsString, IsUUID, IsNumber, Min } from 'class-validator';

export class BookSlotDto {
  @IsUUID('4', { message: 'Invalid slot ID format' })
  slotId!: string;

  @IsNumber()
  @Min(0.01, { message: 'Booking amount must be greater than zero' })
  amount!: number;

  @IsString()
  transactionId!: string;
}
