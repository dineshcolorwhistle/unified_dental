import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';
import { Transform, Type } from 'class-transformer';

export class QueryPatientAdvancePaymentDto {
  @ApiPropertyOptional({ description: 'Search term for receipt number, doctor name, or notes' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by doctor ID' })
  @IsOptional()
  @IsString()
  doctorId?: string;

  @ApiPropertyOptional({ description: 'Eligibility scope: ALL, APPOINTMENT (requires doctorId), or INVENTORY (general advances only)' })
  @IsOptional()
  @IsIn(['ALL', 'APPOINTMENT', 'INVENTORY'])
  scope?: 'ALL' | 'APPOINTMENT' | 'INVENTORY';

  @ApiPropertyOptional({ description: 'When true, returns only AVAILABLE or PARTIALLY_USED advances with balanceRemaining > 0' })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  usableOnly?: boolean;

  @ApiPropertyOptional({ description: 'Sort direction by paymentDate (asc or desc)' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';

  @ApiPropertyOptional({ description: 'Filter by advance payment status (AVAILABLE, PARTIALLY_USED, CONSUMED, etc.)' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ description: 'Items per page', default: 10 })
  @IsOptional()
  @Type(() => Number)
  limit?: number;
}
