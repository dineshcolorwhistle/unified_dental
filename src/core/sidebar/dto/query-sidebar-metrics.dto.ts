import { IsIn, IsOptional } from 'class-validator';

export class QuerySidebarMetricsDto {
  @IsOptional()
  @IsIn(['LAB', 'CLINIC'])
  moduleKey?: 'LAB' | 'CLINIC';
}
