import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../shared/prisma/prisma.module';
import { PatientsController } from './patients.controller';
import { PatientBulkUploadController } from './patients-bulk-upload.controller';
import { PatientsService } from './patients.service';
import { PatientBulkUploadService } from './patients-bulk-upload.service';

@Module({
  imports: [PrismaModule],
  controllers: [PatientBulkUploadController, PatientsController],
  providers: [PatientsService, PatientBulkUploadService],
  exports: [PatientsService, PatientBulkUploadService],
})
export class PatientsModule {}
