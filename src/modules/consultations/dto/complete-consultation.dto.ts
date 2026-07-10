import { IsString, IsNotEmpty, IsOptional, IsObject } from 'class-validator';

export class CompleteConsultationDto {
  @IsObject({ message: 'Medicine details must be a valid JSON object' })
  @IsNotEmpty({ message: 'Medicine details are required' })
  medicineDetails!: Record<string, any>;

  @IsString()
  @IsNotEmpty({ message: 'Dosage instructions are required' })
  dosageInstructions!: string;

  @IsString()
  @IsOptional()
  notes?: string;
}
