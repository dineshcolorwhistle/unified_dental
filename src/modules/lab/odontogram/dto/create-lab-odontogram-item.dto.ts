import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateLabOdontogramItemDto {
  @ApiProperty({
    description: 'Name of the odontogram catalog entry',
    example: 'Composite Restoration',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({
    description: 'Optional description or notes',
    example: 'Tooth-colored composite resin restoration',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({
    description: 'Hex color code for odontogram visualization',
    example: '#3B82F6',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/, {
    message: 'Color must be a valid hex color code (e.g., #3B82F6)',
  })
  color: string;

  @ApiProperty({
    description: 'Whether this entry applies to the whole tooth instead of individual surfaces',
    example: false,
  })
  @IsBoolean()
  appliesToWholeTooth: boolean;

  @ApiPropertyOptional({
    description: 'Selected Lab branch ID',
  })
  @IsOptional()
  @IsUUID()
  branchId?: string;
}

export class UpdateLabOdontogramItemDto {
  @ApiPropertyOptional({
    description: 'Updated name of the odontogram catalog entry',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({
    description: 'Updated description or notes',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    description: 'Updated hex color code',
  })
  @IsOptional()
  @IsString()
  @Matches(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/, {
    message: 'Color must be a valid hex color code (e.g., #3B82F6)',
  })
  color?: string;

  @ApiPropertyOptional({
    description: 'Whether this entry applies to the whole tooth instead of individual surfaces',
  })
  @IsOptional()
  @IsBoolean()
  appliesToWholeTooth?: boolean;
}
