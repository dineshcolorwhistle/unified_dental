import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export type LabClinicStatusFilter =
  | 'ALL'
  | 'CONNECTED'
  | 'PENDING'
  | 'NOT_CONNECTED'
  | 'REJECTED'
  | 'DISCONNECTED';

export class QueryLabClinicsDto {
  @ApiPropertyOptional({ description: 'Search clinics by name, website URL, partner code, address, or phone' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter by connection status',
    enum: ['ALL', 'CONNECTED', 'PENDING', 'NOT_CONNECTED', 'REJECTED', 'DISCONNECTED'],
  })
  @IsOptional()
  @IsIn(['ALL', 'CONNECTED', 'PENDING', 'NOT_CONNECTED', 'REJECTED', 'DISCONNECTED'])
  status?: LabClinicStatusFilter;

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
