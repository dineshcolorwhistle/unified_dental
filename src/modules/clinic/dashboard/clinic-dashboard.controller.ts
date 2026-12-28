import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../../shared/common/decorators/current-user.decorator';
import { ClinicDashboardService } from './clinic-dashboard.service';
import { QueryClinicDashboardDto } from './dto/query-clinic-dashboard.dto';

@ApiTags('Dental Clinic — Dashboard')
@ApiBearerAuth()
@Controller('clinic/dashboard')
export class ClinicDashboardController {
  constructor(private readonly clinicDashboardService: ClinicDashboardService) {}

  @Get()
  @ApiOperation({
    summary:
      'Get Clinic Admin dashboard metrics: patient stats, appointments progress, today financial overview, doctor summary, and today schedule queue',
  })
  getDashboard(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryClinicDashboardDto,
  ) {
    return this.clinicDashboardService.getDashboard(user.activeTenantId, user, query);
  }

  @Get('doctor')
  @ApiOperation({
    summary:
      'Get Clinic Doctor dashboard metrics scoped strictly to the logged-in doctor: today appointments, upcoming appointments, and appointment-related income',
  })
  getDoctorDashboard(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryClinicDashboardDto,
  ) {
    return this.clinicDashboardService.getDoctorDashboard(user.activeTenantId, user, query);
  }
}
