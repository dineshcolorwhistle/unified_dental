import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { PatientStatus } from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import { NotificationsGateway } from '../../../core/notifications/notifications.gateway';
import { PatientsService } from './patients.service';
import {
  DEFAULT_DIALING_CODE,
  FIXED_PATIENT_TEMPLATE_HEADERS,
  MAX_BULK_PATIENT_ROWS,
  PATIENT_BULK_COLUMNS,
  PATIENT_BULK_INSTRUCTIONS_SHEET,
  PATIENT_BULK_TEMPLATE_SHEET,
  SUPPORTED_DIALING_CODES,
  SUPPORTED_GENDER_VALUES,
  SUPPORTED_REFERRAL_SOURCES,
  SUPPORTED_STATUS_VALUES,
} from './constants/patient-bulk-template.constant';
import {
  BulkPatientCreatedSummaryDto,
  BulkPatientFieldErrorDto,
  BulkPatientImportResponseDto,
  BulkPatientRowFailureDto,
  BulkPatientValidationResponseDto,
  PatientBulkStructureErrorCode,
} from './dto/bulk-upload-patients.dto';

interface ParsedValidPatientRow {
  rowNum: number;
  firstName: string;
  fatherLastName: string | null;
  motherLastName: string | null;
  fullName: string;
  dateOfBirth: Date;
  dobKey: string;
  gender: string | null;
  phoneCountryCode: string;
  phoneNumber: string;
  email: string | null;
  address: string | null;
  height: number | null;
  weight: number | null;
  status: PatientStatus;
  emergencyContactName: string | null;
  emergencyContactRelation: string | null;
  emergencyContactCountryCode: string;
  emergencyContactPhone: string | null;
  medications: string | null;
  allergies: string | null;
  referralSource: string | null;
  notes: string | null;
}

interface DuplicateIndexEntry {
  source: 'DB' | 'FILE';
  label: string; // e.g. PAT-2026-0001 or row number
}

interface DuplicateLookupIndex {
  byNameDob: Map<string, DuplicateIndexEntry>;
  byNamePhone: Map<string, DuplicateIndexEntry>;
  byNameEmail: Map<string, DuplicateIndexEntry>;
}

interface ParsedBatchResult {
  validation: BulkPatientValidationResponseDto;
  validRows: ParsedValidPatientRow[];
}

const COLUMN_LIMITS = {
  firstName: 100,
  fatherLastName: 100,
  motherLastName: 100,
  address: 500,
  emergencyContactName: 150,
  emergencyContactRelation: 100,
  medications: 1000,
  allergies: 1000,
  notes: 2000,
} as const;

@Injectable()
export class PatientBulkUploadService {
  private readonly logger = new Logger(PatientBulkUploadService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly patientsService: PatientsService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  /**
   * Enforce strict Clinic Administrator access and resolve their assigned active Clinic branch.
   * Tenant Admins, Clinic Staff, Clinic Doctors, and Super Admins are strictly denied.
   */
  async assertBulkUploadAccessAndBranch(
    actor: AuthenticatedUser,
    tenantId?: string,
  ): Promise<{ tenantId: string; branchId: string; branchName: string }> {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required');
    }

    if (actor.isSuperAdmin) {
      throw new ForbiddenException(
        'Only Clinic Administrators can bulk upload patients.',
      );
    }

    const isTenantAdminUser = await this.patientsService.isTenantAdmin(actor, tenantId);
    if (isTenantAdminUser) {
      throw new ForbiddenException(
        'Only Clinic Administrators can bulk upload patients. Tenant Administrators and other roles do not have access.',
      );
    }

    const clinicAdminRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: 'clinic-admin' },
      },
      include: {
        branch: {
          select: {
            id: true,
            name: true,
            tenantId: true,
            moduleKey: true,
            status: true,
          },
        },
      },
    });

    if (!clinicAdminRole) {
      throw new ForbiddenException(
        'Only Clinic Administrators can bulk upload patients.',
      );
    }

    let resolvedBranch: { id: string; name: string } | null = null;
    if (
      clinicAdminRole.branch &&
      clinicAdminRole.branch.tenantId === tenantId &&
      clinicAdminRole.branch.moduleKey === 'CLINIC' &&
      clinicAdminRole.branch.status === 'ACTIVE'
    ) {
      resolvedBranch = {
        id: clinicAdminRole.branch.id,
        name: clinicAdminRole.branch.name,
      };
    } else {
      const fallbackBranchId = await this.patientsService.resolveClinicBranchId(
        actor,
        tenantId,
      );
      if (fallbackBranchId) {
        resolvedBranch = await this.prisma.branch.findFirst({
          where: {
            id: fallbackBranchId,
            tenantId,
            moduleKey: 'CLINIC',
            status: 'ACTIVE',
          },
          select: { id: true, name: true },
        });
      }
    }

    if (!resolvedBranch) {
      throw new BadRequestException(
        'An active Clinic branch assignment is required for Clinic Administrator bulk upload.',
      );
    }

    return {
      tenantId,
      branchId: resolvedBranch.id,
      branchName: resolvedBranch.name,
    };
  }

  /**
   * Generate downloadable fixed-header Excel (.xlsx) or CSV (.csv) template.
   */
  async generateTemplate(
    tenantId: string | undefined,
    actor: AuthenticatedUser,
    format: 'xlsx' | 'csv' = 'xlsx',
  ): Promise<{ buffer: Buffer; fileName: string; contentType: string }> {
    const { branchName } = await this.assertBulkUploadAccessAndBranch(
      actor,
      tenantId,
    );

    const safeBranchName = (branchName || 'Clinic')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .substring(0, 30);

    if (format === 'csv') {
      const headerLine = FIXED_PATIENT_TEMPLATE_HEADERS.map((h) => this.escapeCsvCell(h)).join(',');
      const csvContent = `\uFEFF${headerLine}\r\n`;
      return {
        buffer: Buffer.from(csvContent, 'utf8'),
        fileName: `Clinic_Patients_Upload_Template_${safeBranchName}.csv`,
        contentType: 'text/csv; charset=utf-8',
      };
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Unified Dental Platform';
    workbook.lastModifiedBy = actor.email;
    workbook.created = new Date();
    workbook.modified = new Date();

    // Sheet 1: Fixed-Header Patient Data Sheet
    const ws = workbook.addWorksheet(PATIENT_BULK_TEMPLATE_SHEET, {
      properties: { tabColor: { argb: 'FF0284C7' } },
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    ws.columns = PATIENT_BULK_COLUMNS.map((col) => ({
      header: col.header,
      key: col.key,
      width: col.width,
      style: col.isDateFormat
        ? { numFmt: 'yyyy-mm-dd' }
        : col.isTextFormat
          ? { numFmt: '@' }
          : undefined,
    }));

    const headerRow = ws.getRow(1);
    headerRow.height = 28;
    headerRow.eachCell((cell, colNumber) => {
      const colDef = PATIENT_BULK_COLUMNS[colNumber - 1];
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: colDef?.required ? 'FF0369A1' : 'FF1E40AF' },
      };
      cell.font = {
        name: 'Calibri',
        size: 11,
        bold: true,
        color: { argb: 'FFFFFFFF' },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: 'center',
        wrapText: true,
      };
      cell.border = {
        bottom: { style: 'medium', color: { argb: 'FF0C4A6E' } },
      };
    });

    // Helpful header notes without altering header cell text
    ws.getCell('D1').note =
      'Calendar date cell: double-click (Google Sheets) or enter date in YYYY-MM-DD format (e.g. 1992-05-14).';
    ws.getCell('F1').note = 'Dialing code only (e.g. +52). Defaults to +52 if left blank.';
    ws.getCell('O1').note = 'Dialing code only (e.g. +52). Defaults to +52 if left blank.';

    // Pre-format date & text columns and add Excel/Sheets data validations across data entry rows
    const maxTemplateRows = MAX_BULK_PATIENT_ROWS + 1;
    ws.getColumn('D').numFmt = 'yyyy-mm-dd';
    ws.getCell('D1').numFmt = 'General';

    const textColLetters = ['F', 'G', 'O', 'P'];
    for (const colLetter of textColLetters) {
      ws.getColumn(colLetter).numFmt = '@';
    }

    // Date data validation enables native Calendar picker in Google Sheets & enforces calendar dates in Excel
    (ws as any).dataValidations.add(`D2:D${maxTemplateRows}`, {
      type: 'date',
      operator: 'between',
      allowBlank: false,
      formulae: [new Date(Date.UTC(1900, 0, 1)), new Date(Date.UTC(2099, 11, 31))],
      showInputMessage: true,
      promptTitle: 'Date of Birth *',
      prompt: 'Pick a date from the calendar or enter YYYY-MM-DD (e.g. 1992-05-14).',
      showErrorMessage: true,
      errorStyle: 'stop',
      errorTitle: 'Invalid Date of Birth',
      error: 'Please enter a valid calendar date between 1900-01-01 and today (YYYY-MM-DD).',
    });

    (ws as any).dataValidations.add(`E2:E${maxTemplateRows}`, {
      type: 'list',
      allowBlank: true,
      formulae: [`"${SUPPORTED_GENDER_VALUES.join(',')}"`],
      showErrorMessage: true,
      errorTitle: 'Invalid Gender',
      error: `Allowed values: ${SUPPORTED_GENDER_VALUES.join(', ')}`,
    });

    const dialingFormula = `"${SUPPORTED_DIALING_CODES.join(',')}"`;
    (ws as any).dataValidations.add(`F2:F${maxTemplateRows}`, {
      type: 'list',
      allowBlank: true,
      formulae: [dialingFormula],
      showErrorMessage: false,
    });

    (ws as any).dataValidations.add(`L2:L${maxTemplateRows}`, {
      type: 'list',
      allowBlank: true,
      formulae: [`"${SUPPORTED_STATUS_VALUES.join(',')}"`],
      showErrorMessage: true,
      errorTitle: 'Invalid Status',
      error: 'Allowed values: ACTIVE, INACTIVE',
    });

    (ws as any).dataValidations.add(`O2:O${maxTemplateRows}`, {
      type: 'list',
      allowBlank: true,
      formulae: [dialingFormula],
      showErrorMessage: false,
    });

    (ws as any).dataValidations.add(`S2:S${maxTemplateRows}`, {
      type: 'list',
      allowBlank: true,
      formulae: [`"${SUPPORTED_REFERRAL_SOURCES.join(',')}"`],
      showErrorMessage: true,
      errorTitle: 'Invalid Referral Source',
      error: `Allowed values: ${SUPPORTED_REFERRAL_SOURCES.join(', ')}`,
    });

    // Sheet 2: Field Reference & Guidelines
    const wsInfo = workbook.addWorksheet(PATIENT_BULK_INSTRUCTIONS_SHEET, {
      properties: { tabColor: { argb: 'FF475569' } },
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    wsInfo.columns = [
      { header: 'Column Header (Fixed)', key: 'header', width: 32 },
      { header: 'Required', key: 'required', width: 12 },
      { header: 'Allowed Values / Format', key: 'allowed', width: 42 },
      { header: 'Example', key: 'example', width: 30 },
      { header: 'Description', key: 'description', width: 52 },
    ];

    const infoHeaderRow = wsInfo.getRow(1);
    infoHeaderRow.height = 26;
    infoHeaderRow.eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF334155' },
      };
      cell.font = {
        name: 'Calibri',
        size: 11,
        bold: true,
        color: { argb: 'FFFFFFFF' },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    });

    PATIENT_BULK_COLUMNS.forEach((col) => {
      wsInfo.addRow({
        header: col.header,
        required: col.required ? 'Yes' : 'No',
        allowed:
          col.allowedValues ||
          (col.key === 'dateOfBirth' ? 'Calendar Date (YYYY-MM-DD or DD/MM/YYYY)' : 'Text / Number'),
        example: col.example,
        description: col.description,
      });
    });

    const rawBuffer = await workbook.xlsx.writeBuffer();
    const buffer = Buffer.isBuffer(rawBuffer)
      ? rawBuffer
      : Buffer.from(rawBuffer as ArrayBuffer);

    return {
      buffer,
      fileName: `Clinic_Patients_Upload_Template_${safeBranchName}.xlsx`,
      contentType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  /**
   * Dry-run parse and validate an uploaded Excel or CSV patient template.
   */
  async validateUpload(
    file: Express.Multer.File,
    tenantId: string | undefined,
    actor: AuthenticatedUser,
  ): Promise<BulkPatientValidationResponseDto> {
    const context = await this.assertBulkUploadAccessAndBranch(
      actor,
      tenantId,
    );

    const parsed = await this.parseAndValidateFile(
      file,
      context.tenantId,
      context.branchId,
      context.branchName,
    );

    return parsed.validation;
  }

  /**
   * Validate and execute resilient batch import (creates valid non-duplicate rows, reports failures).
   */
  async executeImport(
    file: Express.Multer.File,
    tenantId: string | undefined,
    actor: AuthenticatedUser,
  ): Promise<BulkPatientImportResponseDto> {
    const context = await this.assertBulkUploadAccessAndBranch(
      actor,
      tenantId,
    );

    const parsed = await this.parseAndValidateFile(
      file,
      context.tenantId,
      context.branchId,
      context.branchName,
    );

    if (!parsed.validation.structureValid) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        message:
          parsed.validation.structureError ||
          'Uploaded file does not match the required patient template structure.',
        details: parsed.validation,
      });
    }

    const failures: BulkPatientRowFailureDto[] = [...parsed.validation.failures];
    let duplicateCount = parsed.validation.duplicateCount;
    const invalidCount = parsed.validation.invalidCount;
    const createdPatients: BulkPatientCreatedSummaryDto[] = [];

    if (parsed.validRows.length > 0) {
      const txResult = await this.prisma.$transaction(
        async (tx) => {
          const existingPatients = await tx.patient.findMany({
            where: {
              tenantId: context.tenantId,
              branchId: context.branchId,
            },
            select: {
              id: true,
              recordNumber: true,
              firstName: true,
              fatherLastName: true,
              motherLastName: true,
              dateOfBirth: true,
              phoneCountryCode: true,
              phoneNumber: true,
              email: true,
            },
          });

          const dbIndex = this.buildDbDuplicateIndex(existingPatients);
          const currentYear = new Date().getFullYear();
          let nextSeq = await this.patientsService.getNextRecordSequence(
            tx,
            context.tenantId,
            currentYear,
          );

          const newlyCreated: BulkPatientCreatedSummaryDto[] = [];
          const txDuplicates: BulkPatientRowFailureDto[] = [];

          for (const row of parsed.validRows) {
            const dupMatch = this.findDuplicateMatch(row, dbIndex);
            if (dupMatch) {
              txDuplicates.push(
                this.buildDuplicateFailure(row, dupMatch),
              );
              continue;
            }

            const recordNumber = this.patientsService.formatRecordNumber(
              currentYear,
              nextSeq++,
            );

            const created = await tx.patient.create({
              data: {
                tenantId: context.tenantId,
                branchId: context.branchId,
                recordNumber,
                firstName: row.firstName,
                fatherLastName: row.fatherLastName,
                motherLastName: row.motherLastName,
                gender: row.gender,
                dateOfBirth: row.dateOfBirth,
                height: row.height,
                weight: row.weight,
                email: row.email,
                phoneCountryCode: row.phoneCountryCode,
                phoneNumber: row.phoneNumber,
                address: row.address,
                emergencyContactName: row.emergencyContactName,
                emergencyContactRelation: row.emergencyContactRelation,
                emergencyContactCountryCode: row.emergencyContactCountryCode,
                emergencyContactPhone: row.emergencyContactPhone,
                medications: row.medications,
                allergies: row.allergies,
                referralSource: row.referralSource,
                status: row.status,
                notes: row.notes,
                createdById: actor.id,
              },
              select: {
                id: true,
                recordNumber: true,
                firstName: true,
                fatherLastName: true,
                motherLastName: true,
                phoneCountryCode: true,
                phoneNumber: true,
              },
            });

            this.registerRowInIndex(row, dbIndex, {
              source: 'DB',
              label: created.recordNumber,
            });

            newlyCreated.push({
              id: created.id,
              recordNumber: created.recordNumber,
              fullName: [created.firstName, created.fatherLastName, created.motherLastName]
                .filter(Boolean)
                .join(' '),
              phoneNumber: `${created.phoneCountryCode || DEFAULT_DIALING_CODE} ${created.phoneNumber || ''}`.trim(),
            });
          }

          await tx.auditLog.create({
            data: {
              tenantId: context.tenantId,
              branchId: context.branchId,
              moduleKey: 'CLINIC',
              userId: actor.id,
              action: 'PATIENT_BULK_UPLOAD',
              resourceType: 'PATIENT',
              resourceId: context.branchId,
              newValues: {
                branchId: context.branchId,
                branchName: context.branchName,
                totalRows: parsed.validation.totalRows,
                successCount: newlyCreated.length,
                failedCount: invalidCount + duplicateCount + txDuplicates.length,
                invalidCount,
                duplicateCount: duplicateCount + txDuplicates.length,
              },
            },
          });

          return { newlyCreated, txDuplicates };
        },
        { maxWait: 10000, timeout: 60000 },
      );

      createdPatients.push(...txResult.newlyCreated);
      if (txResult.txDuplicates.length > 0) {
        failures.push(...txResult.txDuplicates);
        duplicateCount += txResult.txDuplicates.length;
      }
    }

    failures.sort((a, b) => a.row - b.row);

    if (createdPatients.length > 0) {
      this.notificationsGateway.sendToTenant(
        context.tenantId,
        'clinic:dashboard_updated',
        {
          type: 'patients_bulk_created',
          count: createdPatients.length,
          branchId: context.branchId,
        },
      );
    }

    const totalRows = parsed.validation.totalRows;
    const successCount = createdPatients.length;
    const failedCount = failures.length;

    let message = `Successfully imported ${successCount} of ${totalRows} patient(s) into "${context.branchName}".`;
    if (successCount === 0) {
      message = `No patients were imported. All ${failedCount} row(s) failed validation or were duplicates.`;
    } else if (failedCount > 0) {
      message = `Imported ${successCount} patient(s) into "${context.branchName}"; ${failedCount} row(s) were skipped.`;
    }

    return {
      success: true,
      message,
      branchId: context.branchId,
      branchName: context.branchName,
      totalRows,
      successCount,
      failedCount,
      invalidCount,
      duplicateCount,
      createdPatients,
      failures,
    };
  }

  /**
   * Parse workbook/CSV, enforce strict fixed headers, validate every row, and detect duplicates.
   */
  private async parseAndValidateFile(
    file: Express.Multer.File,
    tenantId: string,
    branchId: string,
    branchName: string,
  ): Promise<ParsedBatchResult> {
    const buildStructureFailure = (
      code: PatientBulkStructureErrorCode,
      message: string,
      foundHeaders?: string[],
    ): ParsedBatchResult => ({
      validation: {
        structureValid: false,
        structureErrorCode: code,
        structureError: message,
        expectedHeaders: [...FIXED_PATIENT_TEMPLATE_HEADERS],
        foundHeaders,
        valid: false,
        branchId,
        branchName,
        totalRows: 0,
        validCount: 0,
        failedCount: 0,
        invalidCount: 0,
        duplicateCount: 0,
        failures: [],
      },
      validRows: [],
    });

    const originalName = (file?.originalname || '').toLowerCase();
    const isCsv = originalName.endsWith('.csv');
    const isExcel = originalName.endsWith('.xlsx') || originalName.endsWith('.xls');

    if (!isCsv && !isExcel) {
      return buildStructureFailure(
        'INVALID_FILE_TYPE',
        'Only Excel (.xlsx, .xls) and CSV (.csv) files are accepted.',
      );
    }

    let workbook: XLSX.WorkBook;
    try {
      if (isCsv) {
        const csvText = file.buffer.toString('utf8').replace(/^\uFEFF/, '');
        workbook = XLSX.read(csvText, { type: 'string', raw: true });
      } else {
        workbook = XLSX.read(file.buffer, { type: 'buffer', cellDates: false });
      }
    } catch (err: any) {
      return buildStructureFailure(
        'FILE_PARSE_ERROR',
        `Unable to read uploaded file: ${err?.message || 'Corrupted or unsupported file'}`,
      );
    }

    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      return buildStructureFailure(
        'SHEET_MISSING',
        'No worksheet was found in the uploaded file.',
      );
    }

    let targetSheetName: string | undefined;
    if (isCsv) {
      targetSheetName = workbook.SheetNames[0];
    } else {
      targetSheetName = workbook.SheetNames.find(
        (name) => name.trim().toLowerCase() === PATIENT_BULK_TEMPLATE_SHEET.toLowerCase(),
      );
      if (!targetSheetName && workbook.SheetNames.length === 1) {
        targetSheetName = workbook.SheetNames[0];
      }
      if (!targetSheetName) {
        return buildStructureFailure(
          'SHEET_MISSING',
          `Required worksheet "${PATIENT_BULK_TEMPLATE_SHEET}" was not found. Please use the unmodified downloaded template.`,
        );
      }
    }

    const sheet = workbook.Sheets[targetSheetName];
    const rows: any[][] = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: '',
      blankrows: true,
    });

    if (!rows || rows.length === 0) {
      return buildStructureFailure(
        'HEADER_MISMATCH',
        'The uploaded file is empty and missing the required header row.',
        [],
      );
    }

    const rawHeaderRow = rows[0] || [];
    // Trim trailing completely empty columns Excel may include due to styling
    let lastNonEmptyHeaderIdx = rawHeaderRow.length - 1;
    while (
      lastNonEmptyHeaderIdx >= 0 &&
      String(rawHeaderRow[lastNonEmptyHeaderIdx] ?? '').trim() === ''
    ) {
      lastNonEmptyHeaderIdx--;
    }

    const foundHeaders = rawHeaderRow
      .slice(0, Math.max(lastNonEmptyHeaderIdx + 1, 0))
      .map((cell) => String(cell ?? '').trim());

    const headersMatch =
      foundHeaders.length === FIXED_PATIENT_TEMPLATE_HEADERS.length &&
      FIXED_PATIENT_TEMPLATE_HEADERS.every(
        (expected, idx) => foundHeaders[idx] === expected,
      );

    if (!headersMatch) {
      return buildStructureFailure(
        'HEADER_MISMATCH',
        'Template headers or column order do not match the fixed patient upload template. Please download the official template and do not modify header names or column order.',
        foundHeaders,
      );
    }

    // Collect non-empty data rows preserving exact 1-based sheet row numbers
    const nonEmptyRows: Array<{ rowNum: number; cells: any[] }> = [];
    for (let i = 1; i < rows.length; i++) {
      const cells = rows[i] || [];
      const hasAnyValue = cells
        .slice(0, FIXED_PATIENT_TEMPLATE_HEADERS.length)
        .some((val) => String(val ?? '').trim() !== '');
      if (hasAnyValue) {
        nonEmptyRows.push({ rowNum: i + 1, cells });
      }
    }

    if (nonEmptyRows.length === 0) {
      return buildStructureFailure(
        'EMPTY_FILE',
        'The uploaded file contains no patient data rows.',
        foundHeaders,
      );
    }

    if (nonEmptyRows.length > MAX_BULK_PATIENT_ROWS) {
      return buildStructureFailure(
        'TOO_MANY_ROWS',
        `Upload exceeds the maximum limit of ${MAX_BULK_PATIENT_ROWS} patient rows per batch (found ${nonEmptyRows.length}).`,
        foundHeaders,
      );
    }

    // Load existing branch patients once for duplicate checking
    const existingPatients = await this.prisma.patient.findMany({
      where: { tenantId, branchId },
      select: {
        id: true,
        recordNumber: true,
        firstName: true,
        fatherLastName: true,
        motherLastName: true,
        dateOfBirth: true,
        phoneCountryCode: true,
        phoneNumber: true,
        email: true,
      },
    });

    const dbIndex = this.buildDbDuplicateIndex(existingPatients);
    const fileIndex: DuplicateLookupIndex = {
      byNameDob: new Map(),
      byNamePhone: new Map(),
      byNameEmail: new Map(),
    };

    const validRows: ParsedValidPatientRow[] = [];
    const failures: BulkPatientRowFailureDto[] = [];
    let invalidCount = 0;
    let duplicateCount = 0;

    for (const entry of nonEmptyRows) {
      const { parsed, fieldErrors, displayMeta } = this.validateAndParseRow(
        entry.rowNum,
        entry.cells,
      );

      if (fieldErrors.length > 0 || !parsed) {
        invalidCount++;
        failures.push({
          row: entry.rowNum,
          patientName: displayMeta.patientName,
          phoneNumber: displayMeta.phoneNumber,
          email: displayMeta.email,
          category: 'VALIDATION',
          reasons: fieldErrors,
          summaryMessage: fieldErrors.map((e) => e.message).join(' | '),
        });
        continue;
      }

      const dupInDb = this.findDuplicateMatch(parsed, dbIndex);
      if (dupInDb) {
        duplicateCount++;
        failures.push(this.buildDuplicateFailure(parsed, dupInDb));
        continue;
      }

      const dupInFile = this.findDuplicateMatch(parsed, fileIndex);
      if (dupInFile) {
        duplicateCount++;
        failures.push(this.buildDuplicateFailure(parsed, dupInFile));
        continue;
      }

      this.registerRowInIndex(parsed, fileIndex, {
        source: 'FILE',
        label: String(entry.rowNum),
      });
      validRows.push(parsed);
    }

    const totalRows = nonEmptyRows.length;
    const validCount = validRows.length;
    const failedCount = failures.length;

    return {
      validation: {
        structureValid: true,
        expectedHeaders: [...FIXED_PATIENT_TEMPLATE_HEADERS],
        foundHeaders,
        valid: failedCount === 0 && validCount > 0,
        branchId,
        branchName,
        totalRows,
        validCount,
        failedCount,
        invalidCount,
        duplicateCount,
        failures,
      },
      validRows,
    };
  }

  /**
   * Validate and normalize a single spreadsheet row (Columns A–T).
   */
  private validateAndParseRow(
    rowNum: number,
    cells: any[],
  ): {
    parsed: ParsedValidPatientRow | null;
    fieldErrors: BulkPatientFieldErrorDto[];
    displayMeta: { patientName: string; phoneNumber?: string; email?: string };
  } {
    const fieldErrors: BulkPatientFieldErrorDto[] = [];

    const strAt = (idx: number): string => {
      const val = cells[idx];
      if (val === null || val === undefined) return '';
      return String(val).trim();
    };

    const firstName = strAt(0);
    const fatherLastName = strAt(1) || null;
    const motherLastName = strAt(2) || null;
    const rawDob = cells[3];
    const rawGender = strAt(4);
    const rawPhoneCode = strAt(5);
    const rawPhone = strAt(6);
    const rawEmail = strAt(7);
    const address = strAt(8) || null;
    const rawHeight = strAt(9);
    const rawWeight = strAt(10);
    const rawStatus = strAt(11);
    const emergencyContactName = strAt(12) || null;
    const emergencyContactRelation = strAt(13) || null;
    const rawEmergencyCode = strAt(14);
    const rawEmergencyPhone = strAt(15);
    const medications = strAt(16) || null;
    const allergies = strAt(17) || null;
    const rawReferralSource = strAt(18);
    const notes = strAt(19) || null;

    const fullName = [firstName, fatherLastName, motherLastName]
      .filter(Boolean)
      .join(' ');
    const displayMeta = {
      patientName: fullName || `Row #${rowNum}`,
      phoneNumber: rawPhone || undefined,
      email: rawEmail || undefined,
    };

    // 1. First Name *
    if (!firstName) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[0].header,
        field: 'firstName',
        code: 'REQUIRED_FIELD',
        params: { field: PATIENT_BULK_COLUMNS[0].header },
        message: 'First Name is required.',
      });
    } else if (firstName.length > COLUMN_LIMITS.firstName) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[0].header,
        field: 'firstName',
        code: 'MAX_LENGTH',
        value: firstName,
        params: { field: PATIENT_BULK_COLUMNS[0].header, max: COLUMN_LIMITS.firstName },
        message: `First Name cannot exceed ${COLUMN_LIMITS.firstName} characters.`,
      });
    }

    if (fatherLastName && fatherLastName.length > COLUMN_LIMITS.fatherLastName) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[1].header,
        field: 'fatherLastName',
        code: 'MAX_LENGTH',
        value: fatherLastName,
        params: { field: PATIENT_BULK_COLUMNS[1].header, max: COLUMN_LIMITS.fatherLastName },
        message: `Father Last Name cannot exceed ${COLUMN_LIMITS.fatherLastName} characters.`,
      });
    }

    if (motherLastName && motherLastName.length > COLUMN_LIMITS.motherLastName) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[2].header,
        field: 'motherLastName',
        code: 'MAX_LENGTH',
        value: motherLastName,
        params: { field: PATIENT_BULK_COLUMNS[2].header, max: COLUMN_LIMITS.motherLastName },
        message: `Mother Last Name cannot exceed ${COLUMN_LIMITS.motherLastName} characters.`,
      });
    }

    // 2. Date of Birth *
    const dobResult = this.parseDateOfBirth(rawDob);
    if (!dobResult.ok) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[3].header,
        field: 'dateOfBirth',
        code: dobResult.code || 'INVALID_DATE',
        value: dobResult.rawDisplay,
        params: { field: PATIENT_BULK_COLUMNS[3].header },
        message: dobResult.message || 'Invalid Date of Birth.',
      });
    }

    // 3. Gender (Optional)
    let gender: string | null = null;
    if (rawGender) {
      const normalizedGender = rawGender.toUpperCase().replace(/\s+/g, '_');
      if ((SUPPORTED_GENDER_VALUES as readonly string[]).includes(normalizedGender)) {
        gender = normalizedGender;
      } else {
        fieldErrors.push({
          column: PATIENT_BULK_COLUMNS[4].header,
          field: 'gender',
          code: 'INVALID_ENUM',
          value: rawGender,
          params: {
            field: PATIENT_BULK_COLUMNS[4].header,
            allowed: SUPPORTED_GENDER_VALUES.join(', '),
          },
          message: `Gender must be one of: ${SUPPORTED_GENDER_VALUES.join(', ')}.`,
        });
      }
    }

    // 4. Phone Country Code (Defaults to +52 per Rule 6)
    const phoneCodeResult = this.normalizeDialingCode(rawPhoneCode);
    if (!phoneCodeResult.ok) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[5].header,
        field: 'phoneCountryCode',
        code: 'INVALID_COUNTRY_CODE',
        value: rawPhoneCode,
        params: { field: PATIENT_BULK_COLUMNS[5].header },
        message: 'Phone Country Code must be a dialing code like +52 or +1 (no country names).',
      });
    }

    // 5. Phone Number *
    if (!rawPhone) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[6].header,
        field: 'phoneNumber',
        code: 'REQUIRED_FIELD',
        params: { field: PATIENT_BULK_COLUMNS[6].header },
        message: 'Phone Number is required.',
      });
    } else if (!this.isValidPhoneString(rawPhone)) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[6].header,
        field: 'phoneNumber',
        code: 'INVALID_PHONE',
        value: rawPhone,
        params: { field: PATIENT_BULK_COLUMNS[6].header },
        message: 'Phone Number must contain 7 to 20 digits (digits, spaces, hyphens, or parentheses only).',
      });
    }

    // 6. Email (Optional)
    let email: string | null = null;
    if (rawEmail) {
      const lowerEmail = rawEmail.toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(lowerEmail)) {
        fieldErrors.push({
          column: PATIENT_BULK_COLUMNS[7].header,
          field: 'email',
          code: 'INVALID_EMAIL',
          value: rawEmail,
          params: { field: PATIENT_BULK_COLUMNS[7].header },
          message: 'Invalid email address format.',
        });
      } else {
        email = lowerEmail;
      }
    }

    // 7. Address
    if (address && address.length > COLUMN_LIMITS.address) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[8].header,
        field: 'address',
        code: 'MAX_LENGTH',
        params: { field: PATIENT_BULK_COLUMNS[8].header, max: COLUMN_LIMITS.address },
        message: `Address cannot exceed ${COLUMN_LIMITS.address} characters.`,
      });
    }

    // 8. Height (cm) & Weight (kg)
    let height: number | null = null;
    if (rawHeight) {
      const num = Number(rawHeight);
      if (!Number.isFinite(num) || num <= 0 || num > 300) {
        fieldErrors.push({
          column: PATIENT_BULK_COLUMNS[9].header,
          field: 'height',
          code: 'INVALID_NUMBER',
          value: rawHeight,
          params: { field: PATIENT_BULK_COLUMNS[9].header, min: 1, max: 300 },
          message: 'Height (cm) must be a valid number between 1 and 300.',
        });
      } else {
        height = num;
      }
    }

    let weight: number | null = null;
    if (rawWeight) {
      const num = Number(rawWeight);
      if (!Number.isFinite(num) || num <= 0 || num > 500) {
        fieldErrors.push({
          column: PATIENT_BULK_COLUMNS[10].header,
          field: 'weight',
          code: 'INVALID_NUMBER',
          value: rawWeight,
          params: { field: PATIENT_BULK_COLUMNS[10].header, min: 1, max: 500 },
          message: 'Weight (kg) must be a valid number between 1 and 500.',
        });
      } else {
        weight = num;
      }
    }

    // 9. Status (Defaults to ACTIVE)
    let status: PatientStatus = PatientStatus.ACTIVE;
    if (rawStatus) {
      const upperStatus = rawStatus.toUpperCase();
      if (upperStatus === PatientStatus.ACTIVE || upperStatus === PatientStatus.INACTIVE) {
        status = upperStatus as PatientStatus;
      } else {
        fieldErrors.push({
          column: PATIENT_BULK_COLUMNS[11].header,
          field: 'status',
          code: 'INVALID_ENUM',
          value: rawStatus,
          params: {
            field: PATIENT_BULK_COLUMNS[11].header,
            allowed: SUPPORTED_STATUS_VALUES.join(', '),
          },
          message: 'Status must be ACTIVE or INACTIVE.',
        });
      }
    }

    // 10. Emergency Contact fields
    if (
      emergencyContactName &&
      emergencyContactName.length > COLUMN_LIMITS.emergencyContactName
    ) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[12].header,
        field: 'emergencyContactName',
        code: 'MAX_LENGTH',
        params: {
          field: PATIENT_BULK_COLUMNS[12].header,
          max: COLUMN_LIMITS.emergencyContactName,
        },
        message: `Emergency Contact Name cannot exceed ${COLUMN_LIMITS.emergencyContactName} characters.`,
      });
    }

    if (
      emergencyContactRelation &&
      emergencyContactRelation.length > COLUMN_LIMITS.emergencyContactRelation
    ) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[13].header,
        field: 'emergencyContactRelation',
        code: 'MAX_LENGTH',
        params: {
          field: PATIENT_BULK_COLUMNS[13].header,
          max: COLUMN_LIMITS.emergencyContactRelation,
        },
        message: `Emergency Contact Relation cannot exceed ${COLUMN_LIMITS.emergencyContactRelation} characters.`,
      });
    }

    const emergencyCodeResult = this.normalizeDialingCode(rawEmergencyCode);
    if (!emergencyCodeResult.ok) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[14].header,
        field: 'emergencyContactCountryCode',
        code: 'INVALID_COUNTRY_CODE',
        value: rawEmergencyCode,
        params: { field: PATIENT_BULK_COLUMNS[14].header },
        message:
          'Emergency Contact Country Code must be a dialing code like +52 or +1 (no country names).',
      });
    }

    if (rawEmergencyPhone && !this.isValidPhoneString(rawEmergencyPhone)) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[15].header,
        field: 'emergencyContactPhone',
        code: 'INVALID_PHONE',
        value: rawEmergencyPhone,
        params: { field: PATIENT_BULK_COLUMNS[15].header },
        message:
          'Emergency Contact Phone must contain 7 to 20 digits (digits, spaces, hyphens, or parentheses only).',
      });
    }

    // 11. Medical & Notes fields
    if (medications && medications.length > COLUMN_LIMITS.medications) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[16].header,
        field: 'medications',
        code: 'MAX_LENGTH',
        params: { field: PATIENT_BULK_COLUMNS[16].header, max: COLUMN_LIMITS.medications },
        message: `Medications cannot exceed ${COLUMN_LIMITS.medications} characters.`,
      });
    }

    if (allergies && allergies.length > COLUMN_LIMITS.allergies) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[17].header,
        field: 'allergies',
        code: 'MAX_LENGTH',
        params: { field: PATIENT_BULK_COLUMNS[17].header, max: COLUMN_LIMITS.allergies },
        message: `Allergies cannot exceed ${COLUMN_LIMITS.allergies} characters.`,
      });
    }

    let referralSource: string | null = null;
    if (rawReferralSource) {
      const normalizedReferral = rawReferralSource.toUpperCase().replace(/\s+/g, '_');
      if (
        (SUPPORTED_REFERRAL_SOURCES as readonly string[]).includes(normalizedReferral)
      ) {
        referralSource = normalizedReferral;
      } else {
        fieldErrors.push({
          column: PATIENT_BULK_COLUMNS[18].header,
          field: 'referralSource',
          code: 'INVALID_ENUM',
          value: rawReferralSource,
          params: {
            field: PATIENT_BULK_COLUMNS[18].header,
            allowed: SUPPORTED_REFERRAL_SOURCES.join(', '),
          },
          message: `Referral Source must be one of: ${SUPPORTED_REFERRAL_SOURCES.join(', ')}.`,
        });
      }
    }

    if (notes && notes.length > COLUMN_LIMITS.notes) {
      fieldErrors.push({
        column: PATIENT_BULK_COLUMNS[19].header,
        field: 'notes',
        code: 'MAX_LENGTH',
        params: { field: PATIENT_BULK_COLUMNS[19].header, max: COLUMN_LIMITS.notes },
        message: `Notes cannot exceed ${COLUMN_LIMITS.notes} characters.`,
      });
    }

    if (fieldErrors.length > 0 || !dobResult.ok || !dobResult.date || !dobResult.isoDate) {
      return { parsed: null, fieldErrors, displayMeta };
    }

    return {
      parsed: {
        rowNum,
        firstName,
        fatherLastName,
        motherLastName,
        fullName,
        dateOfBirth: dobResult.date,
        dobKey: dobResult.isoDate,
        gender,
        phoneCountryCode: phoneCodeResult.code,
        phoneNumber: rawPhone,
        email,
        address,
        height,
        weight,
        status,
        emergencyContactName,
        emergencyContactRelation,
        emergencyContactCountryCode: emergencyCodeResult.code,
        emergencyContactPhone: rawEmergencyPhone || null,
        medications,
        allergies,
        referralSource,
        notes,
      },
      fieldErrors: [],
      displayMeta,
    };
  }

  private parseDateOfBirth(rawVal: any): {
    ok: boolean;
    date?: Date;
    isoDate?: string;
    code?: 'REQUIRED_FIELD' | 'INVALID_DATE' | 'FUTURE_DATE' | 'DATE_TOO_OLD';
    rawDisplay?: string;
    message?: string;
  } {
    if (rawVal === null || rawVal === undefined || String(rawVal).trim() === '') {
      return {
        ok: false,
        code: 'REQUIRED_FIELD',
        message: 'Date of Birth is required.',
      };
    }

    let year: number | null = null;
    let month: number | null = null;
    let day: number | null = null;
    const rawDisplay = String(rawVal).trim();

    if (rawVal instanceof Date && !isNaN(rawVal.getTime())) {
      year = rawVal.getUTCFullYear();
      month = rawVal.getUTCMonth() + 1;
      day = rawVal.getUTCDate();
    } else if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
      const parsedSerial = XLSX.SSF.parse_date_code(rawVal);
      if (parsedSerial && parsedSerial.y && parsedSerial.m && parsedSerial.d) {
        year = parsedSerial.y;
        month = parsedSerial.m;
        day = parsedSerial.d;
      }
    } else if (/^\d{4,5}(?:\.\d+)?$/.test(rawDisplay) && Number(rawDisplay) > 59 && Number(rawDisplay) < 2958466) {
      // Handle Excel serial numbers stored as strings
      const parsedSerial = XLSX.SSF.parse_date_code(Number(rawDisplay));
      if (parsedSerial && parsedSerial.y && parsedSerial.m && parsedSerial.d) {
        year = parsedSerial.y;
        month = parsedSerial.m;
        day = parsedSerial.d;
      }
    } else {
      // 1. ISO / Year-first: YYYY-MM-DD or YYYY/MM/DD (with optional time suffix)
      const ymdMatch = rawDisplay.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
      if (ymdMatch) {
        year = parseInt(ymdMatch[1], 10);
        month = parseInt(ymdMatch[2], 10);
        day = parseInt(ymdMatch[3], 10);
      } else {
        // 2. Day/Month-first: DD/MM/YYYY, DD-MM-YYYY, or MM/DD/YYYY (when 2nd segment > 12)
        const dmyMatch = rawDisplay.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[T\s].*)?$/);
        if (dmyMatch) {
          const p1 = parseInt(dmyMatch[1], 10);
          const p2 = parseInt(dmyMatch[2], 10);
          year = parseInt(dmyMatch[3], 10);
          if (p1 <= 12 && p2 > 12) {
            month = p1;
            day = p2;
          } else {
            day = p1;
            month = p2;
          }
        } else {
          // 3. Named month formats: "14-May-1992", "14 May 1992", "May 14, 1992"
          const monthMap: Record<string, number> = {
            jan: 1, ene: 1, january: 1, enero: 1,
            feb: 2, february: 2, febrero: 2,
            mar: 3, march: 3, marzo: 3,
            apr: 4, abr: 4, april: 4, abril: 4,
            may: 5, mayo: 5,
            jun: 6, june: 6, junio: 6,
            jul: 7, july: 7, julio: 7,
            aug: 8, ago: 8, august: 8, agosto: 8,
            sep: 9, sept: 9, september: 9, septiembre: 9,
            oct: 10, october: 10, octubre: 10,
            nov: 11, november: 11, noviembre: 11,
            dec: 12, dic: 12, december: 12, diciembre: 12,
          };
          const dMonY = rawDisplay.match(/^(\d{1,2})[-\s]+([A-Za-z]+)[-\s,]+(\d{4})$/);
          const monDY = rawDisplay.match(/^([A-Za-z]+)[-\s]+(\d{1,2})[-\s,]+(\d{4})$/);
          if (dMonY && monthMap[dMonY[2].toLowerCase()]) {
            day = parseInt(dMonY[1], 10);
            month = monthMap[dMonY[2].toLowerCase()];
            year = parseInt(dMonY[3], 10);
          } else if (monDY && monthMap[monDY[1].toLowerCase()]) {
            month = monthMap[monDY[1].toLowerCase()];
            day = parseInt(monDY[2], 10);
            year = parseInt(monDY[3], 10);
          }
        }
      }
    }

    if (year === null || month === null || day === null) {
      return {
        ok: false,
        code: 'INVALID_DATE',
        rawDisplay,
        message: 'Invalid Date of Birth. Select a calendar date or use YYYY-MM-DD / DD/MM/YYYY format.',
      };
    }

    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return {
        ok: false,
        code: 'INVALID_DATE',
        rawDisplay,
        message: 'Invalid Date of Birth calendar date.',
      };
    }

    const utcDate = new Date(Date.UTC(year, month - 1, day));
    if (
      utcDate.getUTCFullYear() !== year ||
      utcDate.getUTCMonth() !== month - 1 ||
      utcDate.getUTCDate() !== day
    ) {
      return {
        ok: false,
        code: 'INVALID_DATE',
        rawDisplay,
        message: 'Invalid Date of Birth calendar date.',
      };
    }

    if (year < 1900) {
      return {
        ok: false,
        code: 'DATE_TOO_OLD',
        rawDisplay,
        message: 'Date of Birth year must be 1900 or later.',
      };
    }

    const now = new Date();
    const todayUtc = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      23,
      59,
      59,
      999,
    );
    if (utcDate.getTime() > todayUtc) {
      return {
        ok: false,
        code: 'FUTURE_DATE',
        rawDisplay,
        message: 'Date of Birth cannot be in the future.',
      };
    }

    const isoDate = `${year.toString().padStart(4, '0')}-${month
      .toString()
      .padStart(2, '0')}-${day.toString().padStart(2, '0')}`;

    return { ok: true, date: utcDate, isoDate };
  }

  private normalizeDialingCode(raw: string): { ok: true; code: string } | { ok: false; code: string } {
    const trimmed = (raw || '').trim();
    if (!trimmed) {
      return { ok: true, code: DEFAULT_DIALING_CODE };
    }
    const candidate = /^\d{1,4}$/.test(trimmed) ? `+${trimmed}` : trimmed;
    if (/^\+\d{1,4}$/.test(candidate)) {
      return { ok: true, code: candidate };
    }
    return { ok: false, code: trimmed };
  }

  private isValidPhoneString(raw: string): boolean {
    if (!/^[0-9\s\-().+]+$/.test(raw)) {
      return false;
    }
    const digits = raw.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 20;
  }

  private normalizeNameTuple(
    firstName: string,
    fatherLastName?: string | null,
    motherLastName?: string | null,
  ): string {
    return [firstName, fatherLastName || '', motherLastName || '']
      .map((part) => part.trim().toLowerCase().replace(/\s+/g, ' '))
      .join('|');
  }

  private normalizePhoneKey(countryCode: string | null | undefined, phone: string | null | undefined): string {
    const codeDigits = (countryCode || DEFAULT_DIALING_CODE).replace(/\D/g, '');
    const phoneDigits = (phone || '').replace(/\D/g, '');
    return `${codeDigits}:${phoneDigits}`;
  }

  private buildDbDuplicateIndex(
    patients: Array<{
      recordNumber: string;
      firstName: string;
      fatherLastName: string | null;
      motherLastName: string | null;
      dateOfBirth: Date | null;
      phoneCountryCode: string | null;
      phoneNumber: string | null;
      email: string | null;
    }>,
  ): DuplicateLookupIndex {
    const index: DuplicateLookupIndex = {
      byNameDob: new Map(),
      byNamePhone: new Map(),
      byNameEmail: new Map(),
    };

    for (const p of patients) {
      const entry: DuplicateIndexEntry = {
        source: 'DB',
        label: p.recordNumber,
      };
      const nameKey = this.normalizeNameTuple(
        p.firstName,
        p.fatherLastName,
        p.motherLastName,
      );

      if (p.dateOfBirth) {
        const d = p.dateOfBirth;
        const dobKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(
          2,
          '0',
        )}-${String(d.getUTCDate()).padStart(2, '0')}`;
        const key = `${nameKey}::${dobKey}`;
        if (!index.byNameDob.has(key)) index.byNameDob.set(key, entry);
      }

      if (p.phoneNumber) {
        const phoneKey = this.normalizePhoneKey(p.phoneCountryCode, p.phoneNumber);
        const key = `${nameKey}::${phoneKey}`;
        if (!index.byNamePhone.has(key)) index.byNamePhone.set(key, entry);
      }

      if (p.email) {
        const key = `${nameKey}::${p.email.trim().toLowerCase()}`;
        if (!index.byNameEmail.has(key)) index.byNameEmail.set(key, entry);
      }
    }

    return index;
  }

  private findDuplicateMatch(
    row: ParsedValidPatientRow,
    index: DuplicateLookupIndex,
  ): DuplicateIndexEntry | null {
    const nameKey = this.normalizeNameTuple(
      row.firstName,
      row.fatherLastName,
      row.motherLastName,
    );

    const dobMatch = index.byNameDob.get(`${nameKey}::${row.dobKey}`);
    if (dobMatch) return dobMatch;

    const phoneKey = this.normalizePhoneKey(row.phoneCountryCode, row.phoneNumber);
    const phoneMatch = index.byNamePhone.get(`${nameKey}::${phoneKey}`);
    if (phoneMatch) return phoneMatch;

    if (row.email) {
      const emailMatch = index.byNameEmail.get(`${nameKey}::${row.email}`);
      if (emailMatch) return emailMatch;
    }

    return null;
  }

  private registerRowInIndex(
    row: ParsedValidPatientRow,
    index: DuplicateLookupIndex,
    entry: DuplicateIndexEntry,
  ): void {
    const nameKey = this.normalizeNameTuple(
      row.firstName,
      row.fatherLastName,
      row.motherLastName,
    );

    const dobLookup = `${nameKey}::${row.dobKey}`;
    if (!index.byNameDob.has(dobLookup)) {
      index.byNameDob.set(dobLookup, entry);
    }

    const phoneLookup = `${nameKey}::${this.normalizePhoneKey(
      row.phoneCountryCode,
      row.phoneNumber,
    )}`;
    if (!index.byNamePhone.has(phoneLookup)) {
      index.byNamePhone.set(phoneLookup, entry);
    }

    if (row.email) {
      const emailLookup = `${nameKey}::${row.email}`;
      if (!index.byNameEmail.has(emailLookup)) {
        index.byNameEmail.set(emailLookup, entry);
      }
    }
  }

  private buildDuplicateFailure(
    row: ParsedValidPatientRow,
    match: DuplicateIndexEntry,
  ): BulkPatientRowFailureDto {
    const isDb = match.source === 'DB';
    const message = isDb
      ? `Duplicate patient record: already exists in this branch (${match.label}).`
      : `Duplicate patient row in uploaded file: matches row #${match.label}.`;

    return {
      row: row.rowNum,
      patientName: row.fullName,
      phoneNumber: row.phoneNumber,
      email: row.email || undefined,
      category: 'DUPLICATE',
      reasons: [
        {
          column: PATIENT_BULK_COLUMNS[0].header,
          field: 'duplicate',
          code: isDb ? 'DUPLICATE_IN_DB' : 'DUPLICATE_IN_FILE',
          value: match.label,
          params: isDb ? { recordNumber: match.label } : { row: match.label },
          message,
        },
      ],
      summaryMessage: message,
    };
  }

  private escapeCsvCell(value: string): string {
    if (
      value.includes('"') ||
      value.includes(',') ||
      value.includes('\n') ||
      value.includes('\r')
    ) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }
}
