import { Module } from '@nestjs/common';
import { PrismaModule } from '../../shared/prisma/prisma.module';
import { AuthModule } from '../../core/auth/auth.module';
import { MailModule } from '../../core/mail/mail.module';
import { BranchesModule } from '../../core/branches/branches.module';
import { ModulesModule } from '../../core/modules/modules.module';
import { ConnectionsModule } from '../../core/connections/connections.module';
import { ClinicUsersService } from './users/clinic-users.service';
import { ClinicAdminController } from './users/clinic-admin.controller';
import { ClinicStaffController } from './users/clinic-staff.controller';
import { ClinicDoctorsController } from './users/clinic-doctors.controller';
import { ClinicTypesModule } from './types/clinic-types.module';
import { PatientsModule } from './patients/patients.module';
import { AppointmentsModule } from './appointments/appointments.module';
import { IncomeModule } from './income/income.module';
import { ClinicDashboardModule } from './dashboard/clinic-dashboard.module';
import { MedicinesModule } from './medicines/medicines.module';
import { PrescriptionsModule } from './prescriptions/prescriptions.module';
import { ClinicPaymentMethodsController } from './payment-methods/clinic-payment-methods.controller';
import { ClinicPaymentMethodsService } from './payment-methods/clinic-payment-methods.service';
import { SpecializationsController } from './specializations/specializations.controller';
import { SpecializationsService } from './specializations/specializations.service';
import { ClinicServicesController } from './services/clinic-services.controller';
import { ClinicServicesService } from './services/clinic-services.service';
import { ClinicWhatsappTemplatesController } from './whatsapp-templates/clinic-whatsapp-templates.controller';
import { ClinicWhatsappTemplatesService } from './whatsapp-templates/clinic-whatsapp-templates.service';
import { ClinicOdontogramController } from './odontogram/clinic-odontogram.controller';
import { ClinicOdontogramService } from './odontogram/clinic-odontogram.service';
import { ClinicLabsController } from './labs/clinic-labs.controller';
import { ClinicLabsService } from './labs/clinic-labs.service';
import { ClinicWorkOrdersController } from './work-orders/clinic-work-orders.controller';
import { ClinicWorkOrdersService } from './work-orders/clinic-work-orders.service';
import { WorkOrdersModule } from '../lab/work-orders/work-orders.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    MailModule,
    BranchesModule,
    ModulesModule,
    ConnectionsModule,
    ClinicTypesModule,
    PatientsModule,
    AppointmentsModule,
    IncomeModule,
    ClinicDashboardModule,
    MedicinesModule,
    PrescriptionsModule,
    WorkOrdersModule,
  ],
  controllers: [
    ClinicAdminController,
    ClinicStaffController,
    ClinicDoctorsController,
    ClinicPaymentMethodsController,
    SpecializationsController,
    ClinicServicesController,
    ClinicWhatsappTemplatesController,
    ClinicOdontogramController,
    ClinicLabsController,
    ClinicWorkOrdersController,
  ],
  providers: [
    ClinicUsersService,
    ClinicPaymentMethodsService,
    SpecializationsService,
    ClinicServicesService,
    ClinicWhatsappTemplatesService,
    ClinicOdontogramService,
    ClinicLabsService,
    ClinicWorkOrdersService,
  ],
  exports: [
    ClinicUsersService,
    ClinicPaymentMethodsService,
    SpecializationsService,
    ClinicServicesService,
    ClinicWhatsappTemplatesService,
    ClinicOdontogramService,
    ClinicLabsService,
    ClinicWorkOrdersService,
    ClinicTypesModule,
    PatientsModule,
    AppointmentsModule,
    IncomeModule,
    ClinicDashboardModule,
    MedicinesModule,
    PrescriptionsModule,
  ],
})
export class ClinicModule {}
