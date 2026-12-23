import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { MedicineStatus } from '@prisma/client';

export class UpdateMedicineDto {
  @ApiPropertyOptional({ example: 'Amoxicillin' })
  @IsString()
  @IsOptional()
  @MaxLength(150)
  name?: string;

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
  defaultFrequency?: string;

  @ApiPropertyOptional({ example: '7 days' })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  defaultDuration?: string;

  @ApiPropertyOptional({ example: 'Take after meals with a full glass of water.' })
  @IsString()
  @IsOptional()
  instructions?: string;

  @ApiPropertyOptional({ example: 'Broad-spectrum penicillin antibiotic.' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ enum: MedicineStatus, example: MedicineStatus.ACTIVE })
  @IsEnum(MedicineStatus)
  @IsOptional()
  status?: MedicineStatus;
}
