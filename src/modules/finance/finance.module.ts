import { Module } from '@nestjs/common';
import { PrismaModule } from '../../shared/prisma/prisma.module';
import { AuthModule } from '../../core/auth/auth.module';
import { NotificationsModule } from '../../core/notifications/notifications.module';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { ClinicFinanceService } from './clinic-finance.service';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    NotificationsModule,
  ],
  controllers: [FinanceController],
  providers: [FinanceService, ClinicFinanceService],
  exports: [FinanceService, ClinicFinanceService],
})
export class FinanceModule {}
