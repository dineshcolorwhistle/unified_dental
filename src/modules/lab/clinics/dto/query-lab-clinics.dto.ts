import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class QueryLabClinicsDto {
  @ApiPropertyOptional({ description: 'Filter by branch ID or "all"' })
  @IsOptional()
  @IsString()
  branchId?: string;

  @ApiPropertyOptional({ description: 'Search clinics by name, website URL, address, phone, or branch' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter by connection status',
    enum: ['ALL', 'CONNECTED', 'NOT_CONNECTED'],
  })
  @IsOptional()
  @IsIn(['ALL', 'CONNECTED', 'NOT_CONNECTED'])
  status?: 'ALL' | 'CONNECTED' | 'NOT_CONNECTED';

  @ApiPropertyOptional({ description: 'Page number (1-indexed)', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ description: 'Items per page', default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;
}
