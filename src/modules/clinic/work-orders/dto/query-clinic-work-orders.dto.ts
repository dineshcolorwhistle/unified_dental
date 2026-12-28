import { IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class QueryClinicWorkOrdersDto {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  status?: string;

  @ApiPropertyOptional({
    enum: ['ALL', 'LOCAL', 'INTEGRATED', 'CREATED_FROM_CLINIC', 'ASSIGNED_FROM_LAB'],
    description: 'Filter by WO type/origin (Local vs Integrated)',
  })
  @IsString()
  @IsOptional()
  source?: string;

  @ApiPropertyOptional({
    enum: ['ALL', 'LOCAL', 'INTEGRATED'],
    description: 'Filter by Clinic WO type (Local vs Integrated)',
  })
  @IsString()
  @IsOptional()
  woType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  pendingVerificationOnly?: boolean | string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  page?: string | number;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  limit?: string | number;
}
