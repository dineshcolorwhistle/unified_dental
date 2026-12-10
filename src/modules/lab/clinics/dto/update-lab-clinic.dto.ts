import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateLabClinicDto {
  @ApiPropertyOptional({
    example: 'Smile Dental Clinic',
    description: 'Name of the clinic',
  })
  @IsString()
  @IsOptional()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({
    example: 'https://smile-clinic.app.example.com',
    description: 'Website URL of the clinic',
  })
  @IsString()
  @IsOptional()
  @MaxLength(255)
  @IsUrl({ require_protocol: false, require_tld: false })
  websiteUrl?: string;

  @ApiPropertyOptional({
    example: '123 Main St, Suite 400',
    description: 'Physical address of the clinic',
  })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  address?: string;

  @ApiPropertyOptional({
    example: '+52 55 1234 5678',
    description: 'Contact phone number of the clinic',
  })
  @IsString()
  @IsOptional()
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional({
    example: 'CLN-7M2P8W',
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
    description: 'Active status of the clinic',
  })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
