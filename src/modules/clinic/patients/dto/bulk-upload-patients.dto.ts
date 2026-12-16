import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export type PatientBulkRowErrorCode =
  | 'REQUIRED_FIELD'
  | 'MAX_LENGTH'
  | 'INVALID_DATE'
  | 'FUTURE_DATE'
  | 'DATE_TOO_OLD'
  | 'INVALID_PHONE'
  | 'INVALID_COUNTRY_CODE'
  | 'INVALID_EMAIL'
  | 'INVALID_NUMBER'
  | 'INVALID_ENUM'
  | 'DUPLICATE_IN_DB'
  | 'DUPLICATE_IN_FILE';

export type PatientBulkStructureErrorCode =
  | 'INVALID_FILE_TYPE'
  | 'FILE_PARSE_ERROR'
  | 'SHEET_MISSING'
  | 'HEADER_MISMATCH'
  | 'EMPTY_FILE'
  | 'TOO_MANY_ROWS';

export interface BulkPatientFieldErrorDto {
  column: string;
  field: string;
  code: PatientBulkRowErrorCode;
  value?: string;
  params?: Record<string, string | number>;
  message: string;
}

export interface BulkPatientRowFailureDto {
  row: number;
  patientName: string;
  phoneNumber?: string;
  email?: string;
  category: 'VALIDATION' | 'DUPLICATE';
  reasons: BulkPatientFieldErrorDto[];
  summaryMessage: string;
}

export interface BulkPatientCreatedSummaryDto {
  id: string;
  recordNumber: string;
  fullName: string;
  phoneNumber: string;
}

export class BulkPatientValidationResponseDto {
  @ApiProperty({ description: 'Whether the file matched the fixed template structure' })
  structureValid: boolean;

  @ApiPropertyOptional({ description: 'Structural error code if structureValid is false' })
  structureErrorCode?: PatientBulkStructureErrorCode;

  @ApiPropertyOptional({ description: 'Human-readable structural error reason' })
  structureError?: string;

  @ApiProperty({ type: [String], description: 'Fixed expected template column headers' })
  expectedHeaders: string[];

  @ApiPropertyOptional({ type: [String], description: 'Detected column headers in uploaded file' })
  foundHeaders?: string[];

  @ApiProperty({ description: 'True only when structure is valid, rows > 0, and failedCount === 0' })
  valid: boolean;

  @ApiProperty({ description: 'Resolved Clinic branch ID from logged-in user context' })
  branchId: string;

  @ApiProperty({ description: 'Resolved Clinic branch name' })
  branchName: string;

  @ApiProperty({ description: 'Total non-empty patient data rows detected' })
  totalRows: number;

  @ApiProperty({ description: 'Count of valid, non-duplicate rows ready to import' })
  validCount: number;

  @ApiProperty({ description: 'Total failed/skipped rows (invalid + duplicate)' })
  failedCount: number;

  @ApiProperty({ description: 'Count of rows failing field validation' })
  invalidCount: number;

  @ApiProperty({ description: 'Count of rows flagged as duplicates' })
  duplicateCount: number;

  @ApiProperty({ type: 'array', description: 'Detailed per-row failure breakdown' })
  failures: BulkPatientRowFailureDto[];
}

export class BulkPatientImportResponseDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty({ example: 'Bulk patient upload completed.' })
  message: string;

  @ApiProperty({ description: 'Resolved Clinic branch ID' })
  branchId: string;

  @ApiProperty({ description: 'Resolved Clinic branch name' })
  branchName: string;

  @ApiProperty({ description: 'Total non-empty data rows processed' })
  totalRows: number;

  @ApiProperty({ description: 'Number of patients successfully created' })
  successCount: number;

  @ApiProperty({ description: 'Number of rows that failed validation or were duplicates' })
  failedCount: number;

  @ApiProperty({ description: 'Number of rows that failed field validation' })
  invalidCount: number;

  @ApiProperty({ description: 'Number of duplicate rows skipped' })
  duplicateCount: number;

  @ApiProperty({ type: 'array', description: 'Summary list of created patients with generated record numbers' })
  createdPatients: BulkPatientCreatedSummaryDto[];

  @ApiProperty({ type: 'array', description: 'Detailed list of failed rows and reasons' })
  failures: BulkPatientRowFailureDto[];
}
