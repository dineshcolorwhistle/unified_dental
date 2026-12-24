import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LabClinicsService } from './lab-clinics.service';
import {
  CreateLabClinicDto,
  QueryLabClinicsDto,
  UpdateClinicProsthesisSettingsDto,
  UpdateLabClinicDto,
} from './dto';
import {
  ConnectPartnerDto,
  QueryIncomingRequestsDto,
  RejectConnectionRequestDto,
  VerifyPartnerTargetDto,
} from '../../../core/connections/dto/connection.dto';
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
  @ApiOperation({ summary: 'List Lab clinics with filtering, KPI summary, partner info, and pagination (Lab Admin only)' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryLabClinicsDto,
  ) {
    return this.labClinicsService.findAll(user.activeTenantId, user, query);
  }

  @Get('incoming-requests')
  @ApiOperation({ summary: 'List incoming pending connection requests from Clinics (Lab Admin only)' })
  getIncomingRequests(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryIncomingRequestsDto,
  ) {
    return this.labClinicsService.getIncomingRequests(user.activeTenantId, user, query);
  }

  @Get('same-tenant-branches')
  @ApiOperation({ summary: 'List active Clinic branches inside the same organization (Lab Admin only)' })
  getSameTenantBranches(@CurrentUser() user: AuthenticatedUser) {
    return this.labClinicsService.getSameTenantBranches(user.activeTenantId, user);
  }

  @Post('verify-target')
  @ApiOperation({ summary: 'Verify target Clinic branch by Same-Organization branch or Website URL + Partner Code' })
  verifyTarget(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: VerifyPartnerTargetDto,
  ) {
    return this.labClinicsService.verifyTarget(user.activeTenantId, user, dto);
  }

  @Post('requests/:connectionId/accept')
  @ApiOperation({ summary: 'Accept an incoming Clinic connection request (Lab Admin only)' })
  acceptRequest(
    @Param('connectionId') connectionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.acceptRequest(connectionId, user.activeTenantId, user);
  }

  @Post('requests/:connectionId/reject')
  @ApiOperation({ summary: 'Reject an incoming Clinic connection request (Lab Admin only)' })
  rejectRequest(
    @Param('connectionId') connectionId: string,
    @Body() dto: RejectConnectionRequestDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.rejectRequest(connectionId, user.activeTenantId, user, dto.reason);
  }

  @Get(':id/prosthesis-settings')
  @ApiOperation({ summary: 'List all available prosthesis types and assigned clinic-specific prices for a connected clinic (Lab Admin only)' })
  getProsthesisSettings(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.getProsthesisSettings(id, user.activeTenantId, user);
  }

  @Put(':id/prosthesis-settings')
  @ApiOperation({ summary: 'Save assigned prosthesis types and clinic-specific prices for a connected clinic (Lab Admin only)' })
  updateProsthesisSettings(
    @Param('id') id: string,
    @Body() dto: UpdateClinicProsthesisSettingsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.updateProsthesisSettings(id, dto, user.activeTenantId, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get single Lab clinic details with doctors and activity (Lab Admin only)' })
  findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.findOne(user.activeTenantId, id, user);
  }

  @Post()
  @ApiOperation({ summary: 'Add a clinic (Connect Now or Save for Later) inside the Lab module (Lab Admin only)' })
  create(
    @Body() dto: CreateLabClinicDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.create(dto, user.activeTenantId, user);
  }

  @Post(':id/connect')
  @ApiOperation({ summary: 'Initiate a connection request for a saved/disconnected Lab clinic (Lab Admin only)' })
  connect(
    @Param('id') id: string,
    @Body() dto: ConnectPartnerDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.connectExisting(id, dto, user.activeTenantId, user);
  }

  @Post(':id/cancel-request')
  @ApiOperation({ summary: 'Cancel an outgoing pending connection request (Lab Admin only)' })
  cancelRequest(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.cancelRequest(id, user.activeTenantId, user);
  }

  @Post(':id/disconnect')
  @ApiOperation({ summary: 'Disconnect an active connected clinic (Lab Admin only)' })
  disconnect(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.disconnect(id, user.activeTenantId, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update basic metadata for a Lab clinic (Lab Admin only)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateLabClinicDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.update(id, dto, user.activeTenantId, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a non-connected Lab clinic (Lab Admin only)' })
  delete(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labClinicsService.delete(id, user.activeTenantId, user);
  }
}
