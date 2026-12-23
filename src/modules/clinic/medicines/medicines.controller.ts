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
import { MedicinesService } from './medicines.service';
import { CreateMedicineDto, QueryMedicinesDto, UpdateMedicineDto } from './dto';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../../shared/common/decorators/current-user.decorator';
import { RequireModule } from '../../../core/modules/decorators/require-module.decorator';
import { ModuleGuard } from '../../../core/modules/guards/module.guard';

@ApiTags('Dental Clinic — Medicines')
@ApiBearerAuth()
@RequireModule('CLINIC')
@UseGuards(ModuleGuard)
@Controller('clinic/medicines')
export class MedicinesController {
  constructor(private readonly medicinesService: MedicinesService) {}

  @Get('stats')
  @ApiOperation({ summary: 'Get KPI statistics for Clinic Medicines (Clinic Admin & Tenant Admin)' })
  getStats(
    @CurrentUser() user: AuthenticatedUser,
    @Query('branchId') branchId?: string,
  ) {
    return this.medicinesService.getStats(user.activeTenantId, user, branchId);
  }

  @Get()
  @ApiOperation({ summary: 'List Clinic Medicines with search, filtering, and pagination' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryMedicinesDto,
  ) {
    return this.medicinesService.findAll(user.activeTenantId, user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get single Clinic Medicine by ID' })
  findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.medicinesService.findOne(user.activeTenantId, id, user);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new Clinic Medicine (Clinic Admin only)' })
  create(
    @Body() dto: CreateMedicineDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.medicinesService.create(dto, user.activeTenantId, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a Clinic Medicine (Clinic Admin only)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateMedicineDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.medicinesService.update(id, dto, user.activeTenantId, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a Clinic Medicine (Tenant Admin only)' })
  remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.medicinesService.remove(id, user.activeTenantId, user);
  }
}
