import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export class QueryPublicLinkDoctorsDto {
  @ApiProperty({ required: false, description: 'Search doctors by name, clinic, email, or specialization' })
  @IsString()
  @IsOptional()
  @MaxLength(120)
  search?: string;
}

export class CreateWorkOrderPublicLinkDto {
  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000', description: 'Selected branch Doctor ID' })
  @IsUUID()
  @IsNotEmpty()
  doctorId: string;
}

export class SubmitPublicWorkOrderDto {
  @ApiProperty({ example: 'John Doe', required: false })
  @IsString()
  @IsOptional()
  @MaxLength(160)
  patient?: string;

  @ApiProperty({ example: 'FILE-101', required: false })
  @IsString()
  @IsOptional()
  @MaxLength(80)
  fileNumber?: string;

  @ApiProperty({ example: 'BOX-42', required: false })
  @IsString()
  @IsOptional()
  @MaxLength(80)
  boxNumber?: string;

  @ApiProperty({ example: '2026-12-28', required: false })
  @IsString()
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'deliveryDate must be formatted as YYYY-MM-DD',
  })
  deliveryDate?: string;

  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000', description: 'Prosthesis Type ID' })
  @IsUUID()
  @IsNotEmpty()
  prosthesisTypeId: string;

  @ApiProperty({ example: 'Upper arch zirconia crown, natural margin', description: 'Clinical specifications' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  specification: string;

  @ApiProperty({ example: 'A2', description: 'Shade / color' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  color: string;

  @ApiProperty({ example: 'Urgent morning delivery requested', required: false })
  @IsString()
  @IsOptional()
  @MaxLength(4000)
  notes?: string;
}
