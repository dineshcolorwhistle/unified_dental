import { Module } from '@nestjs/common';
import { PrismaModule } from '../../shared/prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../mail/mail.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { LabModule } from '../../modules/lab/lab.module';
import { ClinicModule } from '../../modules/clinic/clinic.module';
import { UserRegistrationService } from './user-registration.service';
import { UserRegistrationController } from './user-registration.controller';
import { PublicUserRegistrationController } from './public-user-registration.controller';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    MailModule,
    NotificationsModule,
    LabModule,
    ClinicModule,
  ],
  controllers: [
    UserRegistrationController,
    PublicUserRegistrationController,
  ],
  providers: [UserRegistrationService],
  exports: [UserRegistrationService],
})
export class UserRegistrationModule {}
