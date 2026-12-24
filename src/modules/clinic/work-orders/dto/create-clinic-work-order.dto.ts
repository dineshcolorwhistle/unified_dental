import { IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateClinicWorkOrderDto {
  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'Connected ClinicLab record ID',
  })
  @IsUUID()
  @IsNotEmpty()
  clinicLabId: string;

  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'Prosthesis Type ID assigned by the connected Lab',
  })
  @IsUUID()
  @IsNotEmpty()
  prosthesisTypeId: string;

  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'Clinic Patient ID',
  })
  @IsUUID()
  @IsNotEmpty()
  patientId: string;

  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    description: 'Clinic Doctor User ID',
  })
  @IsUUID()
  @IsNotEmpty()
  doctorId: string;

  @ApiProperty({ example: 'A2', description: 'Tooth shade / colour' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  color: string;

  @ApiProperty({
    example: 'Zirconia crown upper right molar #16',
    description: 'Work order specification details',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  specification: string;

  @ApiPropertyOptional({
    example: 'Please verify occlusal clearance',
    description: 'Optional clinical notes',
  })
  @IsString()
  @IsOptional()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({
    example: '2026-12-30',
    description: 'Requested delivery date (YYYY-MM-DD)',
  })
  @IsString()
  @IsOptional()
  deliveryDate?: string;
}
