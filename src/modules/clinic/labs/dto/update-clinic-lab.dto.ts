import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateClinicLabDto {
  @ApiPropertyOptional({
    example: 'Precision Dental Lab',
    description: 'Name of the dental lab',
  })
  @IsString()
  @IsOptional()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({
    example: 'https://precision-lab.app.example.com',
    description: 'Website URL of the dental lab',
  })
  @IsString()
  @IsOptional()
  @MaxLength(255)
  @IsUrl({ require_protocol: false, require_tld: false })
  websiteUrl?: string;

  @ApiPropertyOptional({
    example: '450 Lab Park Ave, Suite 200',
    description: 'Physical address of the dental lab',
  })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  address?: string;

  @ApiPropertyOptional({
    example: '+52 55 9876 5432',
    description: 'Contact phone number of the dental lab',
  })
  @IsString()
  @IsOptional()
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional({
    example: 'LAB-7K9P2M',
    description: 'Optional Partner Branch Code',
  })
  @IsString()
  @IsOptional()
  @MaxLength(40)
  partnerCode?: string;

  @ApiPropertyOptional({
    description: 'Optional notes',
  })
  @IsString()
  @IsOptional()
  @MaxLength(1000)
  notes?: string;

  @ApiPropertyOptional({
    example: true,
    description: 'Active status of the lab entry',
  })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
