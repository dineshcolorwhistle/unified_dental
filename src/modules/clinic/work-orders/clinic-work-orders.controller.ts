import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ClinicWorkOrdersService } from './clinic-work-orders.service';
import {
  CompleteExternalVerificationDto,
  CreateClinicWorkOrderDto,
  QueryClinicWorkOrdersDto,
} from './dto';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../../shared/common/decorators/current-user.decorator';
import { RequireModule } from '../../../core/modules/decorators/require-module.decorator';
import { ModuleGuard } from '../../../core/modules/guards/module.guard';

@ApiTags('Dental Clinic — Lab Work Orders')
@ApiBearerAuth()
@RequireModule('CLINIC')
@UseGuards(ModuleGuard)
@Controller('clinic/work-orders')
export class ClinicWorkOrdersController {
  constructor(private readonly clinicWorkOrdersService: ClinicWorkOrdersService) {}

  @Get('create-init')
  @ApiOperation({
    summary:
      'Get connected dental labs, clinic patients, and clinic doctors to initialize the Create Work Order popup (Clinic Admin only)',
  })
  getCreateInit(@CurrentUser() user: AuthenticatedUser) {
    return this.clinicWorkOrdersService.getCreateInit(user.activeTenantId, user);
  }

  @Get('labs/:clinicLabId/context')
  @ApiOperation({
    summary:
      'Get pre-filled context for creating a Lab Work Order from a connected lab (folio, assigned prosthesis types & prices, patients, doctors)',
  })
  getCreateContext(
    @Param('clinicLabId') clinicLabId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicWorkOrdersService.getCreateContext(
      clinicLabId,
      user.activeTenantId,
      user,
    );
  }

  @Post()
  @ApiOperation({
    summary:
      'Create a Work Order under a connected Dental Lab (validates/auto-creates Integrated doctor in the Lab)',
  })
  create(
    @Body() dto: CreateClinicWorkOrderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicWorkOrdersService.createWorkOrder(dto, user.activeTenantId, user);
  }

  @Get()
  @ApiOperation({
    summary:
      'List Lab Work Orders for the Clinic Admin branch or assigned to the authenticated Clinic Doctor',
  })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryClinicWorkOrdersDto,
  ) {
    return this.clinicWorkOrdersService.findAll(user.activeTenantId, user, query);
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Get Lab Work Order details (payment fields are strictly excluded for Clinic Doctors)',
  })
  findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicWorkOrdersService.findOne(id, user.activeTenantId, user);
  }

  @Post(':id/processes/:processId/external-verification/start')
  @ApiOperation({
    summary: 'Start External Verification process as the assigned Integrated Clinic Doctor',
  })
  startExternalVerification(
    @Param('id') workOrderId: string,
    @Param('processId') processId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicWorkOrdersService.startExternalVerification(
      workOrderId,
      processId,
      user.activeTenantId,
      user,
    );
  }

  @Post(':id/processes/:processId/external-verification/complete')
  @ApiOperation({
    summary:
      'Complete External Verification as the assigned Integrated Clinic Doctor (Success or Failure with mandatory notes on Failure)',
  })
  completeExternalVerification(
    @Param('id') workOrderId: string,
    @Param('processId') processId: string,
    @Body() dto: CompleteExternalVerificationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicWorkOrdersService.completeExternalVerification(
      workOrderId,
      processId,
      dto,
      user.activeTenantId,
      user,
    );
  }
}
