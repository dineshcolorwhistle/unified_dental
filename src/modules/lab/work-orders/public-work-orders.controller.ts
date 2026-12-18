import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { Public } from '../../../shared/common/decorators/public.decorator';
import { CurrentTenant } from '../../../shared/common/decorators/current-tenant.decorator';
import { PublicWorkOrdersService } from './public-work-orders.service';
import { SubmitPublicWorkOrderDto } from './dto';

@ApiTags('Dental Lab — Public Work Orders')
@Controller('public/work-orders')
export class PublicWorkOrdersController {
  constructor(private readonly publicWorkOrdersService: PublicWorkOrdersService) {}

  @Public()
  @Get(':token')
  @ApiOperation({ summary: 'Resolve public work order link metadata and branch options (No auth required)' })
  getPublicContext(
    @Param('token') token: string,
    @CurrentTenant() tenant: any,
  ) {
    return this.publicWorkOrdersService.getPublicContext(token, tenant?.id);
  }

  @Public()
  @Post(':token')
  @ApiOperation({ summary: 'Submit a single-use public work order on behalf of the assigned doctor (No auth required)' })
  submitPublicWorkOrder(
    @Param('token') token: string,
    @Body() dto: SubmitPublicWorkOrderDto,
    @CurrentTenant() tenant: any,
    @Req() req: Request,
  ) {
    const forwardedFor = req.headers['x-forwarded-for'];
    const clientIp =
      (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor?.split(',')[0])?.trim() ||
      req.ip;

    return this.publicWorkOrdersService.submitPublicWorkOrder(
      token,
      dto,
      tenant?.id,
      clientIp,
    );
  }
}
