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
import { LabClinicsService } from './lab-clinics.service';
import { CreateLabClinicDto, QueryLabClinicsDto, UpdateLabClinicDto } from './dto';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../../shared/common/decorators/current-user.decorator';
import { RequireModule } from '../../../core/modules/decorators/require-module.decorator';
import { ModuleGuard } from '../../../core/modules/guards/module.guard';

@ApiTags('Dental Lab — Clinics')
@ApiBearerAuth()
@RequireModule('LAB')
@UseGuards(ModuleGuard)
@Controller('lab/clinics')
export class LabClinicsController {
  constructor(private readonly labClinicsService: LabClinicsService) {}

  @Get()
  @ApiOperation({ summary: 'List Lab clinics with filtering, KPI summary, and pagination' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryLabClinicsDto,
  ) {
    return this.labClinicsService.findAll(user.activeTenantId, user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get single Lab clinic details with doctors and activity' })
  findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.findOne(user.activeTenantId, id, user);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new Non-Connected Clinic inside the Lab module' })
  create(
    @Body() dto: CreateLabClinicDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.create(dto, user.activeTenantId, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update basic metadata for a Lab clinic' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateLabClinicDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.update(id, dto, user.activeTenantId, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a Lab clinic (Tenant Admin only)' })
  delete(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.delete(id, user.activeTenantId, user);
  }
}
