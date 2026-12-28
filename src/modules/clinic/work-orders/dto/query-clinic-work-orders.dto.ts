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
    enum: ['ALL', 'CREATED_FROM_CLINIC', 'ASSIGNED_FROM_LAB'],
    description: 'Filter by WO origin (Created from Clinic vs Assigned from Lab)',
  })
  @IsString()
  @IsOptional()
  source?: string;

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
