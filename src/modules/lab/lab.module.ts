import { Module } from '@nestjs/common';
import { PrismaModule } from '../../shared/prisma/prisma.module';
import { AuthModule } from '../../core/auth/auth.module';
import { MailModule } from '../../core/mail/mail.module';
import { BranchesModule } from '../../core/branches/branches.module';
import { ModulesModule } from '../../core/modules/modules.module';
import { ConnectionsModule } from '../../core/connections/connections.module';
import { LabUsersController } from './users/lab-users.controller';
import { LabTechniciansController } from './users/lab-technicians.controller';
import { ProcessAreasController } from './process-areas/process-areas.controller';
import { ProcessesController } from './processes/processes.controller';
import { ProsthesisTypesController } from './prosthesis-types/prosthesis-types.controller';
import { LabUsersService } from './users/lab-users.service';
import { ProcessAreasService } from './process-areas/process-areas.service';
import { ProcessesService } from './processes/processes.service';
import { ProsthesisTypesService } from './prosthesis-types/prosthesis-types.service';

import { DoctorsController } from './doctors/doctors.controller';
import { DoctorsService } from './doctors/doctors.service';
import { LabClinicsController } from './clinics/lab-clinics.controller';
import { LabClinicsService } from './clinics/lab-clinics.service';
import { LabOdontogramController } from './odontogram/lab-odontogram.controller';
import { LabOdontogramService } from './odontogram/lab-odontogram.service';
import { PaymentMethodsController } from './payment-methods/payment-methods.controller';
import { PaymentMethodsService } from './payment-methods/payment-methods.service';
import { WhatsappTemplatesController } from './whatsapp-templates/whatsapp-templates.controller';
import { WhatsappTemplatesService } from './whatsapp-templates/whatsapp-templates.service';
import { WorkOrdersModule } from './work-orders/work-orders.module';
import { BulkUploadModule } from './bulk-upload/bulk-upload.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    MailModule,
    BranchesModule,
    ModulesModule,
    ConnectionsModule,
    WorkOrdersModule,
    BulkUploadModule,
  ],
  controllers: [
    LabUsersController,
    LabTechniciansController,
    ProcessAreasController,
    ProcessesController,
    ProsthesisTypesController,
    LabClinicsController,
    LabOdontogramController,
    DoctorsController,
    PaymentMethodsController,
    WhatsappTemplatesController,
  ],
  providers: [
    LabUsersService,
    ProcessAreasService,
    ProcessesService,
    ProsthesisTypesService,
    LabClinicsService,
    LabOdontogramService,
    DoctorsService,
    PaymentMethodsService,
    WhatsappTemplatesService,
  ],
  exports: [
    LabUsersService,
    ProcessAreasService,
    ProcessesService,
    ProsthesisTypesService,
    LabClinicsService,
    LabOdontogramService,
    DoctorsService,
    PaymentMethodsService,
    WhatsappTemplatesService,
    WorkOrdersModule,
    BulkUploadModule,
  ],
})
export class LabModule {}
