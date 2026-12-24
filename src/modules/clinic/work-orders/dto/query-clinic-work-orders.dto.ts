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
