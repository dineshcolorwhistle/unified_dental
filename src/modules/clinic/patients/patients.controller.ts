import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PatientsService } from './patients.service';
import { CreatePatientDto } from './dto/create-patient.dto';
import { UpdatePatientDto } from './dto/update-patient.dto';
import { QueryPatientDto } from './dto/query-patient.dto';
import { CreatePatientNoteDto } from './dto/create-patient-note.dto';
import { QueryPatientNoteDto } from './dto/query-patient-note.dto';
import { CreatePatientAdvancePaymentDto } from './dto/create-patient-advance-payment.dto';
import { QueryPatientAdvancePaymentDto } from './dto/query-patient-advance-payment.dto';
import { QueryPatientActivityDto } from './dto/query-patient-activity.dto';
import { CurrentUser, AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';

@ApiTags('Dental Clinic — Patients')
@ApiBearerAuth()
@Controller('clinic/patients')
export class PatientsController {
  constructor(private readonly patientsService: PatientsService) {}

  @Get('stats')
  @ApiOperation({ summary: 'Get KPI statistics for Clinic Patients' })
  getStats(
    @CurrentUser() user: AuthenticatedUser,
    @Query('branchId') branchId?: string,
  ) {
    return this.patientsService.getStats(user.activeTenantId, branchId, user);
  }

  @Get()
  @ApiOperation({ summary: 'List Clinic Patients with search and pagination' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryPatientDto,
  ) {
    return this.patientsService.findAll(user.activeTenantId, query, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get Clinic Patient details by ID' })
  findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.patientsService.findOne(id, user.activeTenantId, user);
  }

  @Get(':id/profile-overview')
  @ApiOperation({ summary: 'Get Patient Profile Dashboard overview and KPI metrics' })
  getProfileOverview(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.patientsService.getProfileOverview(user.activeTenantId, id, user);
  }

  @Get(':id/appointments')
  @ApiOperation({ summary: 'Get paginated appointment history for a patient' })
  findPatientAppointments(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryPatientActivityDto,
  ) {
    return this.patientsService.findPatientAppointments(user.activeTenantId, id, query, user);
  }

  @Get(':id/products')
  @ApiOperation({ summary: 'Get paginated product purchase history for a patient' })
  findPatientProducts(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryPatientActivityDto,
  ) {
    return this.patientsService.findPatientProducts(user.activeTenantId, id, query, user);
  }

  @Get(':id/services')
  @ApiOperation({ summary: 'Get paginated services history for a patient' })
  findPatientServices(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryPatientActivityDto,
  ) {
    return this.patientsService.findPatientServices(user.activeTenantId, id, query, user);
  }

  @Get(':id/payments')
  @ApiOperation({ summary: 'Get paginated payment transactions or invoices for a patient' })
  findPatientPayments(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryPatientActivityDto,
  ) {
    return this.patientsService.findPatientPayments(user.activeTenantId, id, query, user);
  }

  @Get(':id/clinical-history')
  @ApiOperation({ summary: 'Get read-only odontogram diagnostics, treatments, and plans for a patient' })
  findPatientClinicalHistory(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.patientsService.findPatientClinicalHistory(user.activeTenantId, id, user);
  }

  @Post()
  @ApiOperation({ summary: 'Register a new Clinic Patient' })
  create(
    @Body() dto: CreatePatientDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.patientsService.create(dto, user.activeTenantId, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update Clinic Patient record' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdatePatientDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.patientsService.update(id, dto, user.activeTenantId, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete Clinic Patient record' })
  remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.patientsService.remove(id, user.activeTenantId, user);
  }

  @Post('notes')
  @ApiOperation({ summary: 'Add a new clinical note with patientId in body' })
  createNote(
    @Body() dto: CreatePatientNoteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.patientsService.createNote(user.activeTenantId, user, dto);
  }

  @Post(':id/notes')
  @ApiOperation({ summary: 'Add a new clinical note for a specific patient' })
  createNoteForPatient(
    @Param('id') id: string,
    @Body() dto: CreatePatientNoteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.patientsService.createNote(user.activeTenantId, user, dto, id);
  }

  @Get(':id/notes')
  @ApiOperation({ summary: 'Get clinical history notes for a patient' })
  findPatientNotes(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryPatientNoteDto,
  ) {
    return this.patientsService.findPatientNotes(user.activeTenantId, id, query, user);
  }

  @Delete(':patientId/notes/:noteId')
  @ApiOperation({ summary: 'Delete a clinical note (Author or Tenant Admin)' })
  deletePatientNote(
    @Param('patientId') patientId: string,
    @Param('noteId') noteId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.patientsService.deletePatientNote(user.activeTenantId, patientId, noteId, user);
  }

  @Get(':id/advance-payments/context')
  @ApiOperation({ summary: 'Get treatment plan doctor context for patient advance payment' })
  getAdvancePaymentContext(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.patientsService.getTreatmentPlanDoctorContext(user.activeTenantId, id);
  }

  @Post(':id/advance-payments')
  @ApiOperation({ summary: 'Record an advance payment for a specific patient' })
  createAdvancePaymentForPatient(
    @Param('id') id: string,
    @Body() dto: CreatePatientAdvancePaymentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string) || undefined;
    const userAgent = req.headers['user-agent'] || undefined;
    return this.patientsService.createAdvancePayment(user.activeTenantId, user, dto, id, { ip, userAgent });
  }

  @Post('advance-payments')
  @ApiOperation({ summary: 'Record an advance payment with patientId in body' })
  createAdvancePayment(
    @Body() dto: CreatePatientAdvancePaymentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const ip = req.ip || (req.headers['x-forwarded-for'] as string) || undefined;
    const userAgent = req.headers['user-agent'] || undefined;
    return this.patientsService.createAdvancePayment(user.activeTenantId, user, dto, undefined, { ip, userAgent });
  }

  @Get(':id/advance-payments')
  @ApiOperation({ summary: 'List advance payments for a patient with pagination and search' })
  findPatientAdvancePayments(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryPatientAdvancePaymentDto,
  ) {
    return this.patientsService.findPatientAdvancePayments(user.activeTenantId, id, query, user);
  }
}
