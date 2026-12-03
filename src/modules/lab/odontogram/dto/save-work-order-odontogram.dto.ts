import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { TeethModel } from '@prisma/client';

const HEX_COLOR_REGEX = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;

export class SaveWorkOrderDiagnosticItemDto {
  @IsInt()
  @Min(11)
  @Max(85)
  toothNumber: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  surface: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  diagnosticName: string;

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_REGEX, {
    message: 'Color must be a valid hex color code (e.g., #EF4444)',
  })
  color?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsUUID()
  diagnosticId?: string;
}

export class SaveWorkOrderTreatmentItemDto {
  @IsInt()
  @Min(11)
  @Max(85)
  toothNumber: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  surface: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  treatmentName: string;

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_REGEX, {
    message: 'Color must be a valid hex color code (e.g., #3B82F6)',
  })
  color?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsUUID()
  treatmentId?: string;
}

export class SaveWorkOrderOdontogramDto {
  @ApiPropertyOptional({
    description: 'Selected teeth model for this Work Order: ADULT, CHILD, or COMPLETE',
    enum: TeethModel,
  })
  @IsOptional()
  @IsEnum(TeethModel)
  teethModel?: TeethModel;

  @ApiPropertyOptional({
    description: 'Odontogram / clinical notes for this Work Order',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;

  @ApiPropertyOptional({
    description: 'Complete list of active diagnostics on teeth and surfaces for this Work Order',
    type: [SaveWorkOrderDiagnosticItemDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveWorkOrderDiagnosticItemDto)
  diagnostics?: SaveWorkOrderDiagnosticItemDto[];

  @ApiPropertyOptional({
    description: 'Complete list of treatment plan entries on teeth and surfaces for this Work Order',
    type: [SaveWorkOrderTreatmentItemDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveWorkOrderTreatmentItemDto)
  treatments?: SaveWorkOrderTreatmentItemDto[];
}
