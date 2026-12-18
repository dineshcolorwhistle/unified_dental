import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { WorkOrdersService } from './work-orders.service';
import { PublicWorkOrdersService } from './public-work-orders.service';
import {
  AddWorkOrderNoteDto,
  CreateWorkOrderDto,
  CreateWorkOrderPublicLinkDto,
  InitiateRepetitionDto,
  InitiateReworkDto,
  QueryPublicLinkDoctorsDto,
  QueryWorkOrdersDto,
  RecordWorkOrderPaymentDto,
  SendWorkOrderChatMessageDto,
  UpdateWorkOrderDto,
  VerificationEvaluateDto,
} from './dto';
import { CurrentUser, AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import { RequireModule } from '../../../core/modules/decorators/require-module.decorator';
import { ModuleGuard } from '../../../core/modules/guards/module.guard';

@ApiTags('Dental Lab — Work Orders')
@ApiBearerAuth()
@RequireModule('LAB')
@UseGuards(ModuleGuard)
@Controller('lab/work-orders')
export class WorkOrdersController {
  constructor(
    private readonly workOrdersService: WorkOrdersService,
    private readonly publicWorkOrdersService: PublicWorkOrdersService,
  ) {}

  @Get('public-links/doctors')
  @ApiOperation({ summary: 'List active doctors for the current Lab Admin branch to generate public WO links (Lab Admin only)' })
  getPublicLinkDoctors(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryPublicLinkDoctorsDto,
  ) {
    return this.publicWorkOrdersService.listBranchDoctorsForPublicLink(user.activeTenantId, user, query);
  }

  @Post('public-links')
  @ApiOperation({ summary: 'Generate a single-use, 30-minute public WO link for a branch doctor (Lab Admin only)' })
  createPublicLink(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateWorkOrderPublicLinkDto,
  ) {
    return this.publicWorkOrdersService.createPublicLink(user.activeTenantId, user, dto);
  }

  @Get('next-folio')
  @ApiOperation({ summary: 'Preview next sequential folio number for branch' })
  getNextFolio(
    @CurrentUser() user: AuthenticatedUser,
    @Query('branchId') branchId?: string,
  ) {
    return this.workOrdersService.getNextFolioPreview(user.activeTenantId, user, branchId);
  }

  @Get()
  @ApiOperation({ summary: 'List all work orders with filtering, search, and pagination' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryWorkOrdersDto,
  ) {
    return this.workOrdersService.findAll(user.activeTenantId, user, query);
  }

  @Get('technician/dashboard')
  @ApiOperation({ summary: 'Get technician dashboard stats and active queue' })
  getTechnicianDashboard(@CurrentUser() user: AuthenticatedUser) {
    return this.workOrdersService.getTechnicianDashboard(user.activeTenantId, user);
  }

  @Get('admin/dashboard')
  @ApiOperation({ summary: 'Get Lab Admin dashboard: KPIs, priority tasks, technician activity, and repetition WOs' })
  getLabAdminDashboard(@CurrentUser() user: AuthenticatedUser) {
    return this.workOrdersService.getLabAdminDashboard(user.activeTenantId, user);
  }

  @Get('admin/technician/:technicianId/activity')
  @ApiOperation({ summary: 'Get detailed technician activity, reworks, repetitions, and assigned work orders' })
  getTechnicianActivityDetail(
    @Param('technicianId') technicianId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.getTechnicianActivityDetail(user.activeTenantId, user, technicianId);
  }

  @Get('technician/my-orders')
  @ApiOperation({ summary: 'Get work orders assigned to authenticated technician' })
  findTechnicianWorkOrders(
    @CurrentUser() user: AuthenticatedUser,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('hasUnreadChat') hasUnreadChat?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.workOrdersService.findTechnicianWorkOrders(user.activeTenantId, user, {
      search,
      status,
      hasUnreadChat,
      page,
      limit,
    });
  }

  @Get('chat/unread-counts')
  @ApiOperation({ summary: 'Get unread chat message counts for work orders' })
  getUnreadChatCounts(
    @CurrentUser() user: AuthenticatedUser,
    @Query('workOrderIds') workOrderIds?: string,
  ) {
    const ids = workOrderIds ? workOrderIds.split(',').map((id) => id.trim()).filter(Boolean) : undefined;
    return this.workOrdersService.getUnreadChatCounts(user.activeTenantId, user, ids);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get details of a specific work order including processes and notes' })
  findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.findOne(user.activeTenantId, user, id);
  }

  @Post(':id/processes/:processId/start')
  @ApiOperation({ summary: 'Start a work order process step (Technician assigned or Admin)' })
  startProcess(
    @Param('id') workOrderId: string,
    @Param('processId') processId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.startProcess(user.activeTenantId, user, workOrderId, processId);
  }

  @Post(':id/processes/:processId/pause')
  @ApiOperation({ summary: 'Pause an in-progress process step' })
  pauseProcess(
    @Param('id') workOrderId: string,
    @Param('processId') processId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.pauseProcess(user.activeTenantId, user, workOrderId, processId);
  }

  @Post(':id/processes/:processId/resume')
  @ApiOperation({ summary: 'Resume a paused process step' })
  resumeProcess(
    @Param('id') workOrderId: string,
    @Param('processId') processId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.resumeProcess(user.activeTenantId, user, workOrderId, processId);
  }

  @Post(':id/processes/:processId/complete')
  @ApiOperation({ summary: 'Complete a process step and notify next technician' })
  completeProcess(
    @Param('id') workOrderId: string,
    @Param('processId') processId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.completeProcess(user.activeTenantId, user, workOrderId, processId);
  }

  @Post(':id/processes/:processId/verification-evaluate')
  @ApiOperation({ summary: 'Evaluate a verification step outcome (Approve / Rework / Repetition)' })
  evaluateVerification(
    @Param('id') workOrderId: string,
    @Param('processId') processId: string,
    @Body() dto: VerificationEvaluateDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.evaluateVerification(user.activeTenantId, user, workOrderId, processId, dto);
  }

  @Post(':id/rework')
  @ApiOperation({ summary: 'Initiate rework on selected completed process steps' })
  initiateRework(
    @Param('id') workOrderId: string,
    @Body() dto: InitiateReworkDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.initiateRework(user.activeTenantId, user, workOrderId, dto);
  }

  @Post(':id/repetition')
  @ApiOperation({ summary: 'Initiate repetition on a work order (full WO or technician/step-targeted)' })
  initiateRepetition(
    @Param('id') workOrderId: string,
    @Body() dto: InitiateRepetitionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.initiateRepetition(user.activeTenantId, user, workOrderId, dto);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new work order (Restricted to Lab Administrators)' })
  create(
    @Body() dto: CreateWorkOrderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.create(user.activeTenantId, user, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a work order (Restricted to Lab Administrators)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateWorkOrderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.update(user.activeTenantId, user, id, dto);
  }

  @Post(':id/notes')
  @ApiOperation({ summary: 'Add a new note to work order history' })
  addNote(
    @Param('id') id: string,
    @Body() dto: AddWorkOrderNoteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.addNote(user.activeTenantId, user, id, dto.note);
  }

  @Patch(':id/notes/:noteId')
  @ApiOperation({ summary: 'Update a work order note (Admins, or author technician)' })
  updateNote(
    @Param('id') id: string,
    @Param('noteId') noteId: string,
    @Body() dto: AddWorkOrderNoteDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.updateNote(user.activeTenantId, user, id, noteId, dto.note);
  }

  @Delete(':id/notes/:noteId')
  @ApiOperation({ summary: 'Delete a work order note (Admins, or author technician)' })
  deleteNote(
    @Param('id') id: string,
    @Param('noteId') noteId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.deleteNote(user.activeTenantId, user, id, noteId);
  }

  @Post(':id/payments')
  @ApiOperation({ summary: 'Record a payment transaction for a work order (Restricted to Lab Administrators)' })
  recordPayment(
    @Param('id') id: string,
    @Body() dto: RecordWorkOrderPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.recordPayment(user.activeTenantId, user, id, dto);
  }

  @Get(':id/chat')
  @ApiOperation({ summary: 'Get work order chat messages, participants, and mark as read' })
  getChat(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.getWorkOrderChat(user.activeTenantId, user, id);
  }

  @Post(':id/chat')
  @ApiOperation({ summary: 'Send a message in the work order chat' })
  sendMessage(
    @Param('id') id: string,
    @Body() dto: SendWorkOrderChatMessageDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.sendWorkOrderChatMessage(user.activeTenantId, user, id, dto);
  }

  @Post(':id/chat/upload')
  @UseInterceptors(FilesInterceptor('images', 10))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload images to work order chat (Admin and Technician)' })
  uploadChatImages(
    @Param('id') id: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Body('message') message: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.uploadWorkOrderChatImages(
      user.activeTenantId,
      user,
      id,
      files,
      message,
    );
  }

  @Get(':id/chat/storage-usage')
  @ApiOperation({ summary: 'Get current tenant storage usage status for work order chat' })
  getChatStorageUsage(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.getWorkOrderChatStorageUsage(user.activeTenantId);
  }

  @Post(':id/chat/read')
  @ApiOperation({ summary: 'Mark work order chat as read' })
  markChatRead(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.markWorkOrderChatRead(user.activeTenantId, user, id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a work order (Restricted to Platform and Tenant Administrators)' })
  remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.workOrdersService.remove(user.activeTenantId, user, id);
  }
}
