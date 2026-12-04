import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../shared/prisma/prisma.module';
import { ClinicDashboardController } from './clinic-dashboard.controller';
import { ClinicDashboardService } from './clinic-dashboard.service';

@Module({
  imports: [PrismaModule],
  controllers: [ClinicDashboardController],
  providers: [ClinicDashboardService],
  exports: [ClinicDashboardService],
})
export class ClinicDashboardModule {}
