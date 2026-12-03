import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LabOdontogramService } from './lab-odontogram.service';
import {
  CreateLabOdontogramItemDto,
  SaveWorkOrderOdontogramDto,
  UpdateLabOdontogramConfigDto,
  UpdateLabOdontogramItemDto,
} from './dto';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../../shared/common/decorators/current-user.decorator';
import { RequireModule } from '../../../core/modules/decorators/require-module.decorator';
import { ModuleGuard } from '../../../core/modules/guards/module.guard';

@ApiTags('Dental Lab — Odontogram Settings')
@ApiBearerAuth()
@RequireModule('LAB')
@UseGuards(ModuleGuard)
@Controller('lab/odontogram')
export class LabOdontogramController {
  constructor(private readonly labOdontogramService: LabOdontogramService) {}

  // ─── Config Endpoints (Selected Lab Branch) ──────────────

  @Get('config')
  @ApiOperation({ summary: 'Get Lab odontogram default configuration for the selected branch' })
  getConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Query('branchId') branchId?: string,
    @Headers('x-branch-id') headerBranchId?: string,
  ) {
    return this.labOdontogramService.getConfig(
      user.activeTenantId,
      user,
      branchId,
      headerBranchId,
    );
  }

  @Put('config')
  @ApiOperation({ summary: 'Update Lab odontogram default teeth model for the selected branch' })
  updateConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateLabOdontogramConfigDto,
    @Headers('x-branch-id') headerBranchId?: string,
  ) {
    return this.labOdontogramService.updateConfig(
      user.activeTenantId,
      user,
      dto,
      headerBranchId,
    );
  }

  // ─── Treatments Endpoints (Selected Lab Branch) ──────────

  @Get('treatments')
  @ApiOperation({ summary: 'List Lab odontogram treatments for the selected branch' })
  findAllTreatments(
    @CurrentUser() user: AuthenticatedUser,
    @Query('branchId') branchId?: string,
    @Headers('x-branch-id') headerBranchId?: string,
  ) {
    return this.labOdontogramService.listCatalogItems(
      'treatment',
      user.activeTenantId,
      user,
      branchId,
      headerBranchId,
    );
  }

  @Post('treatments')
  @ApiOperation({ summary: 'Create a Lab odontogram treatment for the selected branch' })
  createTreatment(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateLabOdontogramItemDto,
    @Headers('x-branch-id') headerBranchId?: string,
  ) {
    return this.labOdontogramService.createCatalogItem(
      'treatment',
      user.activeTenantId,
      user,
      dto,
      headerBranchId,
    );
  }

  @Patch('treatments/:id')
  @ApiOperation({ summary: 'Update a Lab odontogram treatment' })
  updateTreatment(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateLabOdontogramItemDto,
  ) {
    return this.labOdontogramService.updateCatalogItem(
      'treatment',
      id,
      user.activeTenantId,
      user,
      dto,
    );
  }

  @Delete('treatments/:id')
  @ApiOperation({ summary: 'Delete a Lab odontogram treatment (Tenant Admin only)' })
  removeTreatment(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labOdontogramService.removeCatalogItem(
      'treatment',
      id,
      user.activeTenantId,
      user,
    );
  }

  // ─── Diagnostics Endpoints (Selected Lab Branch) ─────────

  @Get('diagnostics')
  @ApiOperation({ summary: 'List Lab odontogram diagnostics for the selected branch' })
  findAllDiagnostics(
    @CurrentUser() user: AuthenticatedUser,
    @Query('branchId') branchId?: string,
    @Headers('x-branch-id') headerBranchId?: string,
  ) {
    return this.labOdontogramService.listCatalogItems(
      'diagnostic',
      user.activeTenantId,
      user,
      branchId,
      headerBranchId,
    );
  }

  @Post('diagnostics')
  @ApiOperation({ summary: 'Create a Lab odontogram diagnostic for the selected branch' })
  createDiagnostic(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateLabOdontogramItemDto,
    @Headers('x-branch-id') headerBranchId?: string,
  ) {
    return this.labOdontogramService.createCatalogItem(
      'diagnostic',
      user.activeTenantId,
      user,
      dto,
      headerBranchId,
    );
  }

  @Patch('diagnostics/:id')
  @ApiOperation({ summary: 'Update a Lab odontogram diagnostic' })
  updateDiagnostic(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateLabOdontogramItemDto,
  ) {
    return this.labOdontogramService.updateCatalogItem(
      'diagnostic',
      id,
      user.activeTenantId,
      user,
      dto,
    );
  }

  @Delete('diagnostics/:id')
  @ApiOperation({ summary: 'Delete a Lab odontogram diagnostic (Tenant Admin only)' })
  removeDiagnostic(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labOdontogramService.removeCatalogItem(
      'diagnostic',
      id,
      user.activeTenantId,
      user,
    );
  }

  // ─── Work Order Odontogram Endpoints ─────────────────────

  @Get('work-orders/:workOrderId')
  @ApiOperation({
    summary: 'Get Work Order odontogram state, branch default teeth model preload, and branch catalogs',
  })
  getWorkOrderOdontogram(
    @Param('workOrderId') workOrderId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labOdontogramService.getWorkOrderOdontogram(
      user.activeTenantId,
      workOrderId,
      user,
    );
  }

  @Post('work-orders/:workOrderId/save')
  @ApiOperation({
    summary: 'Save Work Order odontogram teeth model, diagnostics, treatment plan, and clinical notes atomically',
  })
  saveWorkOrderOdontogram(
    @Param('workOrderId') workOrderId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SaveWorkOrderOdontogramDto,
  ) {
    return this.labOdontogramService.saveWorkOrderOdontogram(
      user.activeTenantId,
      workOrderId,
      user,
      dto,
    );
  }
}
