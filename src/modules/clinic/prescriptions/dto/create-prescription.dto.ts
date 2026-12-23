import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class CreatePrescriptionItemDto {
  @ApiPropertyOptional({ description: 'Optional linked Medicine catalog UUID' })
  @IsUUID()
  @IsOptional()
  medicineId?: string;

  @ApiProperty({ example: 'Amoxicillin', description: 'Medicine name' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  medicineName: string;

  @ApiPropertyOptional({ example: 'Antibiotic' })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({ example: 'Capsule' })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  dosageForm?: string;

  @ApiPropertyOptional({ example: '500 mg' })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  dosage?: string;

  @ApiPropertyOptional({ example: 'Every 8 hours' })
  @IsString()
  @IsOptional()
  @MaxLength(150)
  frequency?: string;

  @ApiPropertyOptional({ example: '7 days' })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  duration?: string;

  @ApiPropertyOptional({ example: '21 capsules' })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  quantity?: string;

  @ApiPropertyOptional({ example: 'Take after meals with water.' })
  @IsString()
  @IsOptional()
  instructions?: string;

  @ApiPropertyOptional({ example: 'Broad-spectrum penicillin antibiotic.' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ default: 0 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @IsOptional()
  sortOrder?: number;
}

export class CreatePrescriptionDto {
  @ApiPropertyOptional({ description: 'Patient UUID (optional when provided in URL param)' })
  @IsUUID()
  @IsOptional()
  patientId?: string;

  @ApiProperty({ example: '2026-12-23', description: 'Prescription date (YYYY-MM-DD or ISO)' })
  @IsString()
  @IsNotEmpty()
  prescriptionDate: string;

  @ApiPropertyOptional({ description: 'Optional attending clinic doctor UUID' })
  @IsUUID()
  @IsOptional()
  doctorId?: string;

  @ApiPropertyOptional({ example: 'Post-extraction prophylaxis', maxLength: 255 })
  @IsString()
  @IsOptional()
  @MaxLength(255)
  diagnosis?: string;

  @ApiPropertyOptional({ example: 'Return in 7 days for suture removal.' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ type: [CreatePrescriptionItemDto], description: 'List of prescribed medicines' })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreatePrescriptionItemDto)
  items: CreatePrescriptionItemDto[];
}
