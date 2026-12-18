import { Module } from '@nestjs/common';
import { WorkOrdersController } from './work-orders.controller';
import { WorkOrdersService } from './work-orders.service';
import { PublicWorkOrdersController } from './public-work-orders.controller';
import { PublicWorkOrdersService } from './public-work-orders.service';
import { QrTrackingController } from './qr-tracking.controller';
import { QrTrackingService } from './qr-tracking.service';
import { FilesModule } from '../../../core/files/files.module';

@Module({
  imports: [FilesModule],
  controllers: [WorkOrdersController, PublicWorkOrdersController, QrTrackingController],
  providers: [WorkOrdersService, PublicWorkOrdersService, QrTrackingService],
  exports: [WorkOrdersService, PublicWorkOrdersService, QrTrackingService],
})
export class WorkOrdersModule {}

