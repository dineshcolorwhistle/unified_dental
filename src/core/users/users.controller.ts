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
import { UsersService } from './users.service';
import {
  AssignOwnerRoleDto,
  AssignUserModulesDto,
  AssignUserRolesDto,
  CreateUserDto,
  UpdateUserDto,
} from './dto/users.dto';
import { CurrentUser, AuthenticatedUser } from '../../shared/common/decorators/current-user.decorator';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Get all users in active tenant organization' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('search') search?: string,
  ) {
    const tenantId = user.activeTenantId;
    return this.usersService.findAllForTenant(tenantId, search);
  }

  @Get('owner-roles')
  @ApiOperation({ summary: 'Get Owner multi-role and branch assignment overview (Tenant Owner only)' })
  getOwnerRoles(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getOwnerRoleAssignments(user, user.activeTenantId);
  }

  @Post('owner-roles')
  @ApiOperation({ summary: 'Assign an extra module/branch role to the authenticated Tenant Owner' })
  assignOwnerRole(
    @Body() dto: AssignOwnerRoleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.assignOwnerRole(user, user.activeTenantId, dto);
  }

  @Delete('owner-roles/:userRoleId')
  @ApiOperation({ summary: 'Remove an extra branch role assignment from the authenticated Tenant Owner' })
  removeOwnerRole(
    @Param('userRoleId') userRoleId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.removeOwnerRole(user, user.activeTenantId, userRoleId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get user details by ID' })
  findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.findById(id, user.activeTenantId);
  }

  @Post()
  @ApiOperation({ summary: 'Create/Invite a new user into tenant organization' })
  create(
    @Body() dto: CreateUserDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.create(dto, user.activeTenantId, user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update user profile' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.update(id, dto, user.activeTenantId, user.id);
  }

  @Post('roles')
  @ApiOperation({ summary: 'Assign roles to a user in tenant' })
  assignRoles(
    @Body() dto: AssignUserRolesDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.assignRoles(dto, user.id);
  }

  @Post('modules')
  @ApiOperation({ summary: 'Assign personal module access to a user' })
  assignModules(
    @Body() dto: AssignUserModulesDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.assignModules(dto, user.id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Remove a user from active tenant organization (Tenant Admin only)' })
  remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usersService.removeMemberFromTenant(id, user.activeTenantId, user);
  }
}
