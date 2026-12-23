import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrescriptionsService } from './prescriptions.service';
import {
  CreatePrescriptionDto,
  QueryPrescriptionsDto,
  UpdatePrescriptionDto,
} from './dto';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../../shared/common/decorators/current-user.decorator';
import { RequireModule } from '../../../core/modules/decorators/require-module.decorator';
import { ModuleGuard } from '../../../core/modules/guards/module.guard';

@ApiTags('Dental Clinic — Prescriptions')
@ApiBearerAuth()
@RequireModule('CLINIC')
@UseGuards(ModuleGuard)
@Controller('clinic')
export class PrescriptionsController {
  constructor(private readonly prescriptionsService: PrescriptionsService) {}

  @Get('patients/:patientId/prescriptions')
  @ApiOperation({ summary: 'List patient prescriptions with search and pagination (Clinic Admin & Tenant Admin)' })
  findPatientPrescriptions(
    @Param('patientId') patientId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryPrescriptionsDto,
  ) {
    return this.prescriptionsService.findPatientPrescriptions(
      user.activeTenantId,
      patientId,
      query,
      user,
    );
  }

  @Get('patients/:patientId/prescriptions/:prescriptionId')
  @ApiOperation({ summary: 'Get single prescription detail with clinic and doctor info (Clinic Admin & Tenant Admin)' })
  findOne(
    @Param('patientId') patientId: string,
    @Param('prescriptionId') prescriptionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prescriptionsService.findOne(
      user.activeTenantId,
      patientId,
      prescriptionId,
      user,
    );
  }

  @Post('prescriptions')
  @ApiOperation({ summary: 'Create a new patient prescription with patientId in body (Clinic Admin only)' })
  createWithBodyPatient(
    @Body() dto: CreatePrescriptionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prescriptionsService.create(user.activeTenantId, user, dto);
  }

  @Post('patients/:patientId/prescriptions')
  @ApiOperation({ summary: 'Create a new prescription for a specific patient (Clinic Admin only)' })
  createForPatient(
    @Param('patientId') patientId: string,
    @Body() dto: CreatePrescriptionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prescriptionsService.create(user.activeTenantId, user, dto, patientId);
  }

  @Patch('patients/:patientId/prescriptions/:prescriptionId')
  @ApiOperation({ summary: 'Update a patient prescription (Clinic Admin only)' })
  update(
    @Param('patientId') patientId: string,
    @Param('prescriptionId') prescriptionId: string,
    @Body() dto: UpdatePrescriptionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prescriptionsService.update(
      user.activeTenantId,
      patientId,
      prescriptionId,
      dto,
      user,
    );
  }

  @Delete('patients/:patientId/prescriptions/:prescriptionId')
  @ApiOperation({ summary: 'Delete a patient prescription (Tenant Admin only)' })
  remove(
    @Param('patientId') patientId: string,
    @Param('prescriptionId') prescriptionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.prescriptionsService.remove(
      user.activeTenantId,
      patientId,
      prescriptionId,
      user,
    );
  }
}
