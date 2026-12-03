import {
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class AdvanceAllocationItemDto {
  @IsNotEmpty()
  @IsString()
  advancePaymentId: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amountUsed: number;
}

export class AddIncomePaymentDto {
  @IsOptional()
  @IsString()
  paymentMethodId?: string;

  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  amount: number;

  @IsOptional()
  @IsString()
  paymentDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  advanceUsed?: number = 0;

  @IsOptional()
  @IsString()
  advancePaymentId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdvanceAllocationItemDto)
  advanceAllocations?: AdvanceAllocationItemDto[];

  @IsOptional()
  @IsString()
  allocation?: 'SERVICES' | 'PRODUCTS' | 'BOTH' = 'BOTH';

  @IsOptional()
  @IsString()
  notes?: string;
}
