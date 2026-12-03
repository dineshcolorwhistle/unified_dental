import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateLabClinicDto {
  @ApiProperty({
    example: 'Smile Dental Clinic',
    description: 'Name of the clinic',
    required: false,
  })
  @IsString()
  @IsOptional()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiProperty({
    example: 'https://clinic.example.com',
    description: 'Website URL of the clinic',
    required: false,
  })
  @IsString()
  @IsOptional()
  @MaxLength(255)
  @IsUrl({ require_protocol: false, require_tld: true })
  websiteUrl?: string;

  @ApiProperty({
    example: '123 Main St, Suite 400',
    description: 'Physical address of the clinic',
    required: false,
  })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  address?: string;

  @ApiProperty({
    example: '+52 55 1234 5678',
    description: 'Contact phone number of the clinic',
    required: false,
  })
  @IsString()
  @IsOptional()
  @MaxLength(40)
  phone?: string;

  @ApiProperty({
    example: true,
    description: 'Active status of the clinic',
    required: false,
  })
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
