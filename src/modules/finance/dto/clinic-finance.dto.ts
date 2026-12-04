import { IsIn, IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class QueryClinicFinanceOverviewDto {
  @ApiPropertyOptional({ description: 'Clinic Branch ID or "all" (Tenant Admin only)' })
  @IsOptional()
  @IsString()
  branchId?: string;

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

export class QueryClinicPendingPaymentsDto {
  @ApiPropertyOptional({ description: 'Clinic Branch ID or "all"' })
  @IsOptional()
  @IsString()
  branchId?: string;

  @ApiPropertyOptional({ description: 'Start date (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'End date (YYYY-MM-DD)' })
  @IsOptional()
  @IsString()
  endDate?: string;

  @ApiPropertyOptional({
    description: 'Pending payment state filter ("ALL" | "UNPAID" | "PARTIAL")',
    default: 'ALL',
  })
  @IsOptional()
  @IsIn(['ALL', 'UNPAID', 'PARTIAL'])
  paymentState?: 'ALL' | 'UNPAID' | 'PARTIAL';

  @ApiPropertyOptional({ description: 'Doctor user ID filter' })
  @IsOptional()
  @IsString()
  doctorId?: string;

  @ApiPropertyOptional({ description: 'Search by appointment number, patient name, record number, or doctor name' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Page number', default: '1' })
  @IsOptional()
  @IsString()
  page?: string;

  @ApiPropertyOptional({ description: 'Items per page', default: '10' })
  @IsOptional()
  @IsString()
  pageSize?: string;
}
