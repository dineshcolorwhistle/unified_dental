import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RemindersService } from './reminders.service';
import { CreateReminderDto } from './dto/create-reminder.dto';
import { UpdateReminderDto } from './dto/update-reminder.dto';
import { QueryRemindersDto } from './dto/query-reminders.dto';
import { UpdateReminderStatusDto } from './dto/update-reminder-status.dto';
import { CurrentUser, AuthenticatedUser } from '../../shared/common/decorators/current-user.decorator';

@ApiTags('Reminders — Management & Follow-ups')
@ApiBearerAuth()
@Controller('reminders')
export class RemindersController {
  constructor(private readonly remindersService: RemindersService) {}

  @Get('assignees')
  @ApiOperation({ summary: 'Get all eligible candidate assignees (Admins, Staff, Technicians, Doctors)' })
  getCandidateAssignees(
    @CurrentUser() user: AuthenticatedUser,
    @Query('moduleKey') moduleKey?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.remindersService.getCandidateAssignees(user.activeTenantId, user, moduleKey, branchId);
  }

  @Get('my-summary')
  @ApiOperation({ summary: 'Get summary counts and urgent items for reminders assigned to the current user' })
  getMySummary(
    @CurrentUser() user: AuthenticatedUser,
    @Query('moduleKey') moduleKey?: string,
  ) {
    return this.remindersService.getMySummary(user.activeTenantId, user, moduleKey);
  }

  @Get()
  @ApiOperation({ summary: 'List Reminders with role-scoped visibility, filters, search, and pagination' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: QueryRemindersDto,
  ) {
    return this.remindersService.findAll(query, user.activeTenantId, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get single Reminder details by ID' })
  findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.remindersService.findOne(id, user.activeTenantId, user);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new Reminder (Lab Admin or Clinic Admin)' })
  create(
    @Body() dto: CreateReminderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.remindersService.create(dto, user.activeTenantId, user);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update reminder execution status (Start, Complete, Reopen, or Admin Proxy Complete)' })
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateReminderStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.remindersService.updateStatus(id, dto, user.activeTenantId, user);
  }

  @Patch(':id/cancel')
  @ApiOperation({ summary: 'Cancel an active Reminder (Module Admin)' })
  cancel(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.remindersService.cancel(id, user.activeTenantId, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an existing Reminder (Module Admin)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateReminderDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.remindersService.update(id, dto, user.activeTenantId, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a Reminder (Tenant Admin ONLY)' })
  remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.remindersService.remove(id, user.activeTenantId, user);
  }
}
