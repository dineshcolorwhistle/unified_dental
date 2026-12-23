import {
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { CreatePrescriptionItemDto } from './create-prescription.dto';

export class UpdatePrescriptionDto {
  @ApiPropertyOptional({ example: '2026-12-23', description: 'Prescription date (YYYY-MM-DD or ISO)' })
  @IsString()
  @IsOptional()
  prescriptionDate?: string;

  @ApiPropertyOptional({ description: 'Attending clinic doctor UUID (pass null or empty string to clear)' })
  @IsOptional()
  @IsString()
  doctorId?: string | null;

  @ApiPropertyOptional({ example: 'Updated diagnosis', maxLength: 255 })
  @IsString()
  @IsOptional()
  @MaxLength(255)
  diagnosis?: string;

  @ApiPropertyOptional({ example: 'Updated clinical instructions.' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ type: [CreatePrescriptionItemDto], description: 'Updated list of prescribed medicines' })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreatePrescriptionItemDto)
  @IsOptional()
  items?: CreatePrescriptionItemDto[];
}
