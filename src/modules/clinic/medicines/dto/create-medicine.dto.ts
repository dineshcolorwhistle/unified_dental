import { IsOptional, IsString, IsUUID, MaxLength, IsNotEmpty } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateMedicineDto {
  @ApiProperty({ example: 'Amoxicillin', description: 'Primary name of the medicine' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({ example: 'Antibiotic', description: 'Therapeutic category' })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({ example: 'Capsule', description: 'Dosage form (Tablet, Capsule, Syrup, Gel, Mouthwash, etc.)' })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  dosageForm?: string;

  @ApiPropertyOptional({ example: '500 mg', description: 'Strength or dosage amount' })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  dosage?: string;

  @ApiPropertyOptional({ example: 'Every 8 hours', description: 'Default administration frequency' })
  @IsString()
  @IsOptional()
  @MaxLength(150)
  defaultFrequency?: string;

  @ApiPropertyOptional({ example: '7 days', description: 'Default treatment duration' })
  @IsString()
  @IsOptional()
  @MaxLength(100)
  defaultDuration?: string;

  @ApiPropertyOptional({ example: 'Take after meals with a full glass of water.', description: 'Usage instructions' })
  @IsString()
  @IsOptional()
  instructions?: string;

  @ApiPropertyOptional({ example: 'Broad-spectrum penicillin antibiotic for dental infections.', description: 'General clinical notes or description' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ description: 'Optional clinic branch UUID' })
  @IsUUID()
  @IsOptional()
  branchId?: string;
}
