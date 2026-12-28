import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { ProcessStatus, ProcessType } from '@prisma/client';

export class WorkOrderProcessItemDto {
  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000', required: false })
  @IsUUID()
  @IsOptional()
  id?: string;

  @ApiProperty({ example: 'Vaciado de modelos', description: 'Name of the process step' })
  @IsString()
  @IsNotEmpty()
  processName: string;

  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000', required: false })
  @IsUUID()
  @IsOptional()
  processId?: string;

  @ApiProperty({ enum: ProcessType, default: ProcessType.PRODUCTION, required: false })
  @IsEnum(ProcessType)
  @IsOptional()
  processType?: ProcessType;

  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000', required: false })
  @IsUUID()
  @IsOptional()
  technicianId?: string;

  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000', required: false })
  @IsUUID()
  @IsOptional()
  doctorId?: string;

  @ApiProperty({ example: 0, description: 'Order sequence of the step' })
  @IsNumber()
  @Min(0)
  sequence: number;

  @ApiProperty({ example: false, required: false })
  @IsBoolean()
  @IsOptional()
  isVerification?: boolean;

  @ApiProperty({ enum: ProcessStatus, default: ProcessStatus.NOT_STARTED, required: false })
  @IsEnum(ProcessStatus)
  @IsOptional()
  status?: ProcessStatus;
}

export class CreateWorkOrderPaymentItemDto {
  @ApiProperty({ example: 100.5, description: 'Amount received in this payment transaction' })
  @IsNumber()
  @Min(0.01)
  amount: number;

  @ApiProperty({ example: 'Payment via bank transfer', required: false })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ example: 'TX-984214', required: false })
  @IsString()
  @IsOptional()
  reference?: string;

  @ApiProperty({ example: 'Cash', required: false })
  @IsString()
  @IsOptional()
  paymentMethod?: string;
}

export class CreateWorkOrderDto {
  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000', description: 'Doctor ID' })
  @IsUUID()
  @IsNotEmpty()
  doctorId: string;

  @ApiProperty({ example: 'John Doe', required: false })
  @IsString()
  @IsOptional()
  patient?: string;

  @ApiProperty({ example: 'FILE-101', required: false })
  @IsString()
  @IsOptional()
  fileNumber?: string;

  @ApiProperty({ example: 'BOX-42', required: false })
  @IsString()
  @IsOptional()
  boxNumber?: string;

  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000', description: 'Prosthesis Type ID' })
  @IsUUID()
  @IsNotEmpty()
  prosthesisTypeId: string;

  @ApiProperty({ example: 'Color A2, 3 units zirconia crown', description: 'Clinical specifications' })
  @IsString()
  @IsNotEmpty()
  specification: string;

  @ApiProperty({ example: 'A1', description: 'Shade / color' })
  @IsString()
  @IsNotEmpty()
  color: string;

  @ApiProperty({ example: 'Urgent delivery needed by morning', required: false })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ example: '2026-09-15', required: false })
  @IsString()
  @IsOptional()
  deliveryDate?: string;

  @ApiProperty({ example: 2500, required: false, default: 0 })
  @IsNumber()
  @IsOptional()
  @Min(0)
  totalQuote?: number;

  @ApiProperty({ example: 500, required: false, default: 0 })
  @IsNumber()
  @IsOptional()
  @Min(0)
  initialPayment?: number;

  @ApiProperty({ example: ['REF-98765'], required: false })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  paymentReferenceNumbers?: string[];

  @ApiProperty({ type: [CreateWorkOrderPaymentItemDto], required: false })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateWorkOrderPaymentItemDto)
  @IsOptional()
  payments?: CreateWorkOrderPaymentItemDto[];

  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000', required: false })
  @IsUUID()
  @IsOptional()
  branchId?: string;

  @ApiProperty({ enum: ['create', 'createAndAssign'], example: 'create' })
  @IsString()
  @IsNotEmpty()
  action: 'create' | 'createAndAssign';

  @ApiProperty({ type: [WorkOrderProcessItemDto], required: false })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkOrderProcessItemDto)
  @IsOptional()
  processes?: WorkOrderProcessItemDto[];
}

export class AddWorkOrderNoteDto {
  @ApiProperty({ example: 'Wax setup checked and passed.', description: 'Note content' })
  @IsString()
  @IsNotEmpty()
  note: string;
}

export class QueryWorkOrdersDto {
  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  search?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  branchId?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  status?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  doctorId?: string;

  @ApiProperty({
    required: false,
    enum: ['ALL', 'LOCAL', 'INTEGRATED'],
    description: 'Filter work orders by origin type (Local vs Integrated)',
  })
  @IsString()
  @IsOptional()
  woType?: string;

  @ApiProperty({ required: false, default: 1 })
  @IsOptional()
  page?: string | number;

  @ApiProperty({ required: false, default: 10 })
  @IsOptional()
  limit?: string | number;

  @ApiProperty({ required: false, description: 'Filter only orders requested by current user' })
  @IsOptional()
  myRequestedOnly?: boolean | string;

  @ApiProperty({ required: false, description: 'Filter only orders with unread chat messages for current user' })
  @IsOptional()
  hasUnreadChat?: boolean | string;
}

export class UpdateWorkOrderDto {
  @ApiProperty({ example: 'John Doe', required: false })
  @IsString()
  @IsOptional()
  patient?: string;

  @ApiProperty({ example: 'FILE-101', required: false })
  @IsString()
  @IsOptional()
  fileNumber?: string;

  @ApiProperty({ example: 'BOX-42', required: false })
  @IsString()
  @IsOptional()
  boxNumber?: string;

  @ApiProperty({ example: 'Color A2, 3 units zirconia crown', required: false })
  @IsString()
  @IsOptional()
  specification?: string;

  @ApiProperty({ example: 'A1', required: false })
  @IsString()
  @IsOptional()
  color?: string;

  @ApiProperty({ example: '2026-09-15', required: false })
  @IsString()
  @IsOptional()
  deliveryDate?: string;

  @ApiProperty({ example: 2500, required: false })
  @IsNumber()
  @IsOptional()
  @Min(0)
  totalQuote?: number;

  @ApiProperty({ example: 500, required: false })
  @IsNumber()
  @IsOptional()
  @Min(0)
  initialPayment?: number;

  @ApiProperty({ example: ['REF-98765'], required: false })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  paymentReferenceNumbers?: string[];

  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000', required: false })
  @IsUUID()
  @IsOptional()
  doctorId?: string;

  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000', required: false })
  @IsUUID()
  @IsOptional()
  prosthesisTypeId?: string;

  @ApiProperty({ enum: ['save', 'saveAndAssign'], example: 'save', required: false })
  @IsString()
  @IsOptional()
  action?: 'save' | 'saveAndAssign';

  @ApiProperty({ example: 'Urgent delivery needed by morning', required: false })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ type: [WorkOrderProcessItemDto], required: false })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WorkOrderProcessItemDto)
  @IsOptional()
  processes?: WorkOrderProcessItemDto[];
}

export class VerificationEvaluateDto {
  @ApiProperty({
    enum: ['SUCCESS', 'REWORK', 'REPETITION'],
    example: 'SUCCESS',
    description: 'Verification evaluation outcome',
  })
  @IsString()
  @IsNotEmpty()
  @IsEnum(['SUCCESS', 'REWORK', 'REPETITION'] as const)
  outcome: 'SUCCESS' | 'REWORK' | 'REPETITION';

  @ApiProperty({ example: 'Quality check passed', required: false })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({
    enum: ['WORK_ORDER', 'TECHNICIAN_STEP'],
    example: 'WORK_ORDER',
    required: false,
    description: 'Repetition scope when outcome is REPETITION',
  })
  @IsEnum(['WORK_ORDER', 'TECHNICIAN_STEP'] as const)
  @IsOptional()
  repetitionScope?: 'WORK_ORDER' | 'TECHNICIAN_STEP';

  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    required: false,
    description: 'Responsible technician ID for repetition tracking',
  })
  @IsUUID()
  @IsOptional()
  responsibleTechnicianId?: string;

  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    required: false,
    description: 'Starting process ID when repetitionScope is TECHNICIAN_STEP',
  })
  @IsUUID()
  @IsOptional()
  startFromProcessId?: string;
}

export class InitiateRepetitionDto {
  @ApiProperty({
    enum: ['WORK_ORDER', 'TECHNICIAN_STEP'],
    example: 'WORK_ORDER',
    required: false,
    description: 'Full work order restart from Step 1 or targeted from a specific technician/step',
  })
  @IsEnum(['WORK_ORDER', 'TECHNICIAN_STEP'] as const)
  @IsOptional()
  scope?: 'WORK_ORDER' | 'TECHNICIAN_STEP';

  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    required: false,
    description: 'Identified responsible technician user ID',
  })
  @IsUUID()
  @IsOptional()
  responsibleTechnicianId?: string;

  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    required: false,
    description: 'Specific process step ID to restart from when scope is TECHNICIAN_STEP',
  })
  @IsUUID()
  @IsOptional()
  startFromProcessId?: string;

  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    required: false,
    description: 'Optional verification step ID that triggered this repetition',
  })
  @IsUUID()
  @IsOptional()
  verificationProcessId?: string;

  @ApiProperty({ example: 'Margin discrepancy found on final check', required: false })
  @IsString()
  @IsOptional()
  notes?: string;
}

export class InitiateReworkDto {
  @ApiProperty({
    example: ['uuid-1', 'uuid-2'],
    description: 'IDs of completed production process steps to rework',
  })
  @IsArray()
  @IsUUID('4', { each: true })
  @IsNotEmpty()
  processIds: string[];

  @ApiProperty({ example: 'Surface finishing needs improvement', required: false })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({
    example: 'uuid-verification-step',
    required: false,
    description: 'ID of the verification process step triggering this rework',
  })
  @IsUUID('4')
  @IsOptional()
  verificationProcessId?: string;
}

export class RecordWorkOrderPaymentDto {
  @ApiProperty({ example: 100.5, description: 'Amount received in this payment transaction' })
  @IsNumber()
  @Min(0.01)
  amount: number;

  @ApiProperty({ example: 'Payment via bank transfer', required: false })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ example: 'TX-984214', required: false })
  @IsString()
  @IsOptional()
  reference?: string;

  @ApiProperty({ example: 'Cash', required: false })
  @IsString()
  @IsOptional()
  paymentMethod?: string;

  @ApiProperty({ example: '2026-07-15T06:00:00.000Z', required: false })
  @IsString()
  @IsOptional()
  paymentDate?: string;
}

export * from './work-order-chat.dto';
export * from './public-work-order.dto';
