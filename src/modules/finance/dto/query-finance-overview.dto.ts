import { IsIn, IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class QueryFinanceOverviewDto {
  @ApiPropertyOptional({ description: 'Branch ID or "all" for all branches' })
  @IsOptional()
  @IsString()
  branchId?: string;

  @ApiPropertyOptional({ description: 'Module key (e.g. LAB, CLINIC)' })
  @IsOptional()
  @IsString()
  moduleKey?: string;

  @ApiPropertyOptional({ description: 'Start date (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'End date (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiPropertyOptional({
    description: 'Monthly trend window range ("3M" | "6M" | "1Y")',
    default: '6M',
  })
  @IsOptional()
  @IsIn(['3M', '6M', '1Y'])
  trendRange?: '3M' | '6M' | '1Y';
}
