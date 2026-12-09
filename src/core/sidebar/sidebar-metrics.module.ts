import { Module } from '@nestjs/common';
import { PrismaModule } from '../../shared/prisma/prisma.module';
import { RemindersModule } from '../../modules/reminders/reminders.module';
import { SidebarMetricsController } from './sidebar-metrics.controller';
import { SidebarMetricsService } from './sidebar-metrics.service';

@Module({
  imports: [PrismaModule, RemindersModule],
  controllers: [SidebarMetricsController],
  providers: [SidebarMetricsService],
  exports: [SidebarMetricsService],
})
export class SidebarMetricsModule {}
