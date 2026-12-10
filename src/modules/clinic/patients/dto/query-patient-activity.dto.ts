import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class QueryPatientActivityDto {
  @ApiPropertyOptional({ description: 'Page number', default: 1 })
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

  @ApiPropertyOptional({ description: 'Search keyword' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Status or mode filter' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({ description: 'Income type filter: ALL, APPOINTMENT, INVENTORY' })
  @IsOptional()
  @IsIn(['ALL', 'APPOINTMENT', 'INVENTORY'])
  incomeType?: 'ALL' | 'APPOINTMENT' | 'INVENTORY';

  @ApiPropertyOptional({ description: 'Payment view mode: transactions or invoices' })
  @IsOptional()
  @IsIn(['transactions', 'invoices'])
  view?: 'transactions' | 'invoices';

  @ApiPropertyOptional({ description: 'Sort order: asc or desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';
}
