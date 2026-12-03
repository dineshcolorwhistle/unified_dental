import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateLabClinicDto {
  @ApiProperty({
    example: 'Smile Dental Clinic',
    description: 'Name of the clinic',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ApiProperty({
    example: 'https://clinic.example.com',
    description: 'Website URL of the clinic',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @IsUrl({ require_protocol: false, require_tld: true })
  websiteUrl: string;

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
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Optional Lab branch ID (Tenant Admin only; Lab Admin uses assigned branch)',
    required: false,
  })
  @IsUUID()
  @IsOptional()
  branchId?: string;
}
