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
import { ClinicLabsService } from './clinic-labs.service';
import { CreateClinicLabDto, QueryClinicLabsDto, UpdateClinicLabDto } from './dto';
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

@ApiTags('Dental Clinic — Labs')
@ApiBearerAuth()
@RequireModule('CLINIC')
@UseGuards(ModuleGuard)
@Controller('clinic/labs')
export class ClinicLabsController {
  constructor(private readonly clinicLabsService: ClinicLabsService) {}

  @Get()
  @ApiOperation({ summary: 'List Clinic labs with filtering, KPI summary, partner info, and pagination (Clinic Admin only)' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryClinicLabsDto,
  ) {
    return this.clinicLabsService.findAll(user.activeTenantId, user, query);
  }

  @Get('incoming-requests')
  @ApiOperation({ summary: 'List incoming pending connection requests from Labs (Clinic Admin only)' })
  getIncomingRequests(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryIncomingRequestsDto,
  ) {
    return this.clinicLabsService.getIncomingRequests(user.activeTenantId, user, query);
  }

  @Get('same-tenant-branches')
  @ApiOperation({ summary: 'List active Lab branches inside the same organization (Clinic Admin only)' })
  getSameTenantBranches(@CurrentUser() user: AuthenticatedUser) {
    return this.clinicLabsService.getSameTenantBranches(user.activeTenantId, user);
  }

  @Post('verify-target')
  @ApiOperation({ summary: 'Verify target Lab branch by Same-Organization branch or Website URL + Partner Code' })
  verifyTarget(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: VerifyPartnerTargetDto,
  ) {
    return this.clinicLabsService.verifyTarget(user.activeTenantId, user, dto);
  }

  @Post('requests/:connectionId/accept')
  @ApiOperation({ summary: 'Accept an incoming Lab connection request (Clinic Admin only)' })
  acceptRequest(
    @Param('connectionId') connectionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicLabsService.acceptRequest(connectionId, user.activeTenantId, user);
  }

  @Post('requests/:connectionId/reject')
  @ApiOperation({ summary: 'Reject an incoming Lab connection request (Clinic Admin only)' })
  rejectRequest(
    @Param('connectionId') connectionId: string,
    @Body() dto: RejectConnectionRequestDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicLabsService.rejectRequest(connectionId, user.activeTenantId, user, dto.reason);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get single Clinic lab details (Clinic Admin only)' })
  findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicLabsService.findOne(user.activeTenantId, id, user);
  }

  @Post()
  @ApiOperation({ summary: 'Add a lab (Connect Now or Save for Later) inside the Clinic module (Clinic Admin only)' })
  create(
    @Body() dto: CreateClinicLabDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicLabsService.create(dto, user.activeTenantId, user);
  }

  @Post(':id/connect')
  @ApiOperation({ summary: 'Initiate a connection request for a saved/disconnected Clinic lab (Clinic Admin only)' })
  connect(
    @Param('id') id: string,
    @Body() dto: ConnectPartnerDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicLabsService.connectExisting(id, dto, user.activeTenantId, user);
  }

  @Post(':id/cancel-request')
  @ApiOperation({ summary: 'Cancel an outgoing pending connection request (Clinic Admin only)' })
  cancelRequest(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicLabsService.cancelRequest(id, user.activeTenantId, user);
  }

  @Post(':id/disconnect')
  @ApiOperation({ summary: 'Disconnect an active connected dental lab (Clinic Admin only)' })
  disconnect(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicLabsService.disconnect(id, user.activeTenantId, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update basic metadata for a Clinic lab (Clinic Admin only)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateClinicLabDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicLabsService.update(id, dto, user.activeTenantId, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a non-connected Clinic lab (Clinic Admin only)' })
  delete(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.clinicLabsService.delete(id, user.activeTenantId, user);
  }
}
