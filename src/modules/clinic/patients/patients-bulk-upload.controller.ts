import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Response } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../../shared/common/decorators/current-user.decorator';
import { MAX_BULK_FILE_BYTES } from './constants/patient-bulk-template.constant';
import { PatientBulkUploadService } from './patients-bulk-upload.service';

@ApiTags('Dental Clinic — Patients Bulk Upload')
@ApiBearerAuth()
@Controller('clinic/patients/bulk-upload')
export class PatientBulkUploadController {
  constructor(private readonly bulkUploadService: PatientBulkUploadService) {}

  @Get('template')
  @ApiOperation({
    summary:
      'Download fixed-header Excel (.xlsx) or CSV (.csv) patient upload template (Clinic Admin only)',
  })
  @ApiQuery({ name: 'format', required: false, enum: ['xlsx', 'csv'] })
  async downloadTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
    @Query('format') format?: string,
  ) {
    const resolvedFormat = format?.toLowerCase() === 'csv' ? 'csv' : 'xlsx';
    const { buffer, fileName, contentType } =
      await this.bulkUploadService.generateTemplate(
        user.activeTenantId,
        user,
        resolvedFormat,
      );

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.send(buffer);
  }

  @Post('validate')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_BULK_FILE_BYTES },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Dry-run validate an uploaded patient Excel/CSV template (Clinic Admin only)',
  })
  async validateUpload(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!file) {
      throw new BadRequestException('Patient upload file (.xlsx, .xls, or .csv) is required.');
    }

    return this.bulkUploadService.validateUpload(
      file,
      user.activeTenantId,
      user,
    );
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_BULK_FILE_BYTES },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary:
      'Upload and import patients from a completed Excel/CSV template (Clinic Admin only)',
  })
  async importPatients(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (!file) {
      throw new BadRequestException('Patient upload file (.xlsx, .xls, or .csv) is required.');
    }

    return this.bulkUploadService.executeImport(
      file,
      user.activeTenantId,
      user,
    );
  }
}
