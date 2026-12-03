import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { AdvanceAllocationItemDto } from './add-payment.dto';

export class CreateInventoryIncomeItemDto {
  @IsNotEmpty()
  @IsString()
  inventoryItemId: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice?: number;
}

export class InventoryIncomePaymentDto {
  @IsOptional()
  @IsString()
  paymentMethodId?: string;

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
  notes?: string;
}

export class CreateInventoryIncomeDto {
  @IsNotEmpty()
  @IsString()
  patientId: string;

  @IsNotEmpty()
  @IsString()
  doctorId: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsNotEmpty()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'incomeDate must be in YYYY-MM-DD format',
  })
  incomeDate: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateInventoryIncomeItemDto)
  items: CreateInventoryIncomeItemDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => InventoryIncomePaymentDto)
  payment?: InventoryIncomePaymentDto;
}
