import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class VerifyPartnerTargetDto {
  @ApiProperty({ enum: ['SAME_TENANT', 'CROSS_TENANT'] })
  @IsIn(['SAME_TENANT', 'CROSS_TENANT'])
  connectionScope: 'SAME_TENANT' | 'CROSS_TENANT';

  @ApiPropertyOptional({ description: 'Opposite branch ID when connectionScope is SAME_TENANT' })
  @ValidateIf((o) => o.connectionScope === 'SAME_TENANT')
  @IsUUID()
  @IsNotEmpty()
  targetBranchId?: string;

  @ApiPropertyOptional({ description: 'Target organization website/portal URL when CROSS_TENANT' })
  @ValidateIf((o) => o.connectionScope === 'CROSS_TENANT')
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  websiteUrl?: string;

  @ApiPropertyOptional({ description: 'Target branch Partner Code when CROSS_TENANT' })
  @ValidateIf((o) => o.connectionScope === 'CROSS_TENANT')
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  partnerCode?: string;
}

export class ConnectPartnerDto extends VerifyPartnerTargetDto {
  @ApiPropertyOptional({ description: 'Optional display name override' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ description: 'Optional address override' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @ApiPropertyOptional({ description: 'Optional contact phone override' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @ApiPropertyOptional({ description: 'Optional notes' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class RejectConnectionRequestDto {
  @ApiPropertyOptional({ description: 'Optional reason for rejecting the connection request' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class QueryIncomingRequestsDto {
  @ApiPropertyOptional({ description: 'Search incoming requests by partner name, code, or requester' })
  @IsOptional()
  @IsString()
  search?: string;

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
