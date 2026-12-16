import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { RegistrationTargetRole } from '@prisma/client';

export class QueryRegistrationRequestsDto {
  @IsEnum(RegistrationTargetRole)
  targetRole: RegistrationTargetRole;

  @IsOptional()
  @IsIn(['ALL', 'PENDING', 'APPROVED', 'REJECTED'])
  status?: 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED' = 'PENDING';

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;
}
