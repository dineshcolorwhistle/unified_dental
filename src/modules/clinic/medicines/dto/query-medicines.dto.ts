import { IsNumber, IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class QueryMedicinesDto {
  @ApiPropertyOptional({ description: 'Search by name, category, dosage, dosage form, instructions, or description' })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by status (ACTIVE, INACTIVE, ALL)' })
  @IsString()
  @IsOptional()
  status?: string;

  @ApiPropertyOptional({ description: 'Filter by therapeutic category' })
  @IsString()
  @IsOptional()
  category?: string;

  @ApiPropertyOptional({ description: 'Filter by dosage form' })
  @IsString()
  @IsOptional()
  dosageForm?: string;

  @ApiPropertyOptional({ description: 'Filter by branch ID (Tenant Admin only)' })
  @IsString()
  @IsOptional()
  branchId?: string;

  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsNumber()
  @IsOptional()
  page?: number = 1;

  @ApiPropertyOptional({ default: 10 })
  @Type(() => Number)
  @IsNumber()
  @IsOptional()
  limit?: number = 10;
}
