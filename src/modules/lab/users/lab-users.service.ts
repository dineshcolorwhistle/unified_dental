import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { AuthService } from '../../../core/auth/auth.service';
import { MailService } from '../../../core/mail/mail.service';
import { NotificationsService } from '../../../core/notifications/notifications.service';
import { NotificationsGateway } from '../../../core/notifications/notifications.gateway';
import { CreateLabAdminDto } from './dto/create-lab-admin.dto';
import { UpdateLabAdminDto } from './dto/update-lab-admin.dto';
import { CreateLabTechnicianDto } from './dto/create-lab-technician.dto';
import { UpdateLabTechnicianDto } from './dto/update-lab-technician.dto';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import { ProcessStatus, UserStatus, WorkOrderStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class LabUsersService {
  private readonly logger = new Logger(LabUsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly mailService: MailService,
    private readonly notificationsService: NotificationsService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  /**
   * Verify whether an authenticated actor has Tenant Administrator privileges
   * within the target tenant organization.
   */
  async assertTenantAdmin(actor: AuthenticatedUser, tenantId: string): Promise<void> {
    if (actor.isSuperAdmin) {
      return;
    }

    // Check in-memory actor roles / memberships if available
    const isOwnerMem = (actor as any).memberships?.some(
      (m: any) => m.tenantId === tenantId && m.isOwner,
    );
    const hasAdminRole = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase();
      return (
        lower === 'tenant-admin' ||
        lower.includes('tenant administrator') ||
        lower.includes('tenant admin')
      );
    });

    if (isOwnerMem || hasAdminRole) {
      return;
    }

    // Fallback: Direct DB verification
    const membership = await this.prisma.tenantMembership.findUnique({
      where: {
        userId_tenantId: {
          userId: actor.id,
          tenantId,
        },
      },
    });

    if (membership?.isOwner) {
      return;
    }

    const userAdminRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: {
          slug: { in: ['tenant-admin', 'admin', 'administrator'] },
        },
      },
    });

    if (!userAdminRole) {
      throw new ForbiddenException(
        'Only Tenant Administrators can create or manage Lab Administrators and Branches.',
      );
    }
  }

  /**
   * Find or auto-provision the system-level 'lab-admin' role
   */
  async ensureLabAdminRole() {
    let role = await this.prisma.role.findFirst({
      where: {
        slug: 'lab-admin',
      },
    });

    if (!role) {
      this.logger.log('🌱 Auto-provisioning system role "lab-admin"...');
      role = await this.prisma.role.create({
        data: {
          name: 'Lab Admin',
          slug: 'lab-admin',
          description: 'Administrator for Dental Lab module operations and branch processes',
          moduleKey: 'LAB',
          isSystem: true,
          tenantId: null,
        },
      });
    }

    return role;
  }

  /**
   * Find or auto-provision the system-level 'lab-technician' role
   */
  async ensureLabTechnicianRole() {
    let role = await this.prisma.role.findFirst({
      where: {
        slug: 'lab-technician',
      },
    });

    if (!role) {
      this.logger.log('🌱 Auto-provisioning system role "lab-technician"...');
      role = await this.prisma.role.create({
        data: {
          name: 'Lab Technician',
          slug: 'lab-technician',
          description: 'Technician for Dental Lab process execution and work orders',
          moduleKey: 'LAB',
          isSystem: true,
          tenantId: null,
        },
      });
    }

    return role;
  }

  /**
   * Check whether an authenticated actor is a Tenant Administrator
   */
  async isTenantAdminUser(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    if (actor.isSuperAdmin) return true;
    const isOwnerMem = (actor as any).memberships?.some(
      (m: any) => m.tenantId === tenantId && m.isOwner,
    );
    if (isOwnerMem) return true;
    const hasAdminRole = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase();
      return lower === 'tenant-admin' || lower.includes('tenant administrator') || lower.includes('tenant admin');
    });
    if (hasAdminRole) return true;
    const membership = await this.prisma.tenantMembership.findUnique({
      where: { userId_tenantId: { userId: actor.id, tenantId } },
    });
    if (membership?.isOwner) return true;
    const userAdminRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: { in: ['tenant-admin', 'admin', 'administrator'] } },
      },
    });
    return Boolean(userAdminRole);
  }

  /**
   * Verify whether an actor is a Lab Administrator and return their assigned branch ID.
   * Enforces: Lab Admin only (Tenant Admin cannot create technicians directly).
   */
  async assertLabAdmin(actor: AuthenticatedUser, tenantId: string): Promise<string> {
    // 1. Check if actor has 'lab-admin' role in this tenant
    const labAdminRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: {
          slug: 'lab-admin',
        },
      },
      include: {
        branch: true,
      },
    });

    if (labAdminRole?.branchId) {
      return labAdminRole.branchId;
    }

    // Check userBranches fallback
    const userBranch = await this.prisma.userBranch.findFirst({
      where: {
        userId: actor.id,
        branch: { tenantId, moduleKey: 'LAB' },
      },
    });

    if (labAdminRole && userBranch) {
      return userBranch.branchId;
    }

    // For Super Admin in tenant context
    if (actor.isSuperAdmin) {
      if (actor.activeBranchId && actor.activeBranchId !== 'all') {
        return actor.activeBranchId;
      }
      const firstBranch = await this.prisma.branch.findFirst({
        where: { tenantId, moduleKey: 'LAB', status: 'ACTIVE' },
      });
      if (firstBranch) return firstBranch.id;
      const anyBranch = await this.prisma.branch.findFirst({
        where: { tenantId, status: 'ACTIVE' },
      });
      if (anyBranch) return anyBranch.id;
      throw new BadRequestException('No active branch found in this organization to assign technician.');
    }

    throw new ForbiddenException(
      'Only Lab Administrators can create or update lab technicians for their laboratory branch.',
    );
  }

  /**
   * Create a new Lab Admin assigned to a branch within the tenant.
   * Enforces:
   * 1. Tenant Admin authorization
   * 2. Branch prerequisite (tenant must have at least one branch)
   * 3. LAB module enablement
   * 4. Automatic welcome email with single-use password reset link
   */
  async createLabAdmin(
    dto: CreateLabAdminDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required to create a Lab Admin');
    }

    // 1. Enforce Tenant Admin authorization
    await this.assertTenantAdmin(actor, tenantId);

    // 2. Enforce Branch Prerequisite
    const branchCount = await this.prisma.branch.count({
      where: { tenantId, moduleKey: 'LAB' },
    });

    if (branchCount === 0) {
      throw new BadRequestException(
        'Cannot create a Lab Admin without an active Lab branch. Please create at least one Lab branch in your organization first.',
      );
    }

    if (!dto.branchId) {
      throw new BadRequestException('Branch selection is mandatory for Lab Admin creation.');
    }

    const branch = await this.prisma.branch.findFirst({
      where: { id: dto.branchId, tenantId, moduleKey: 'LAB' },
    });

    if (!branch) {
      throw new BadRequestException(
        'The selected branch was not found or is not a Lab branch.',
      );
    }

    // 3. Enforce LAB Module Enablement
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: {
        plan: true,
        modules: {
          where: { isEnabled: true },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant organization '${tenantId}' not found`);
    }

    const hasLabModule = tenant.modules.some(
      (m) => m.moduleKey.toUpperCase() === 'LAB',
    );
    if (!hasLabModule) {
      throw new BadRequestException(
        'The Dental Lab module is not enabled for this organization. Please activate it in organization settings first.',
      );
    }

    // 4. Check Member Limit
    const currentMemberCount = await this.prisma.tenantMembership.count({
      where: { tenantId },
    });

    const effectiveMaxMembers =
      tenant.maxMembers !== null && tenant.maxMembers !== undefined
        ? Number(tenant.maxMembers)
        : tenant.plan?.memberCount !== null && tenant.plan?.memberCount !== undefined
        ? Number(tenant.plan.memberCount)
        : 10;

    if (currentMemberCount >= effectiveMaxMembers) {
      throw new BadRequestException(
        `Organization has reached the maximum allowed limit of ${effectiveMaxMembers} team member(s). Please upgrade your subscription plan or contact support.`,
      );
    }

    // 5. Check if user already exists
    const email = dto.email.toLowerCase().trim();
    const fullName = `${dto.firstName.trim()} ${dto.lastName?.trim() || ''}`.trim();

    let formattedPhone: string | null = null;
    if (dto.phoneNumber?.trim()) {
      const code = dto.phoneCountryCode?.trim() || '+52';
      formattedPhone = `${code} ${dto.phoneNumber.trim()}`;
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { tenantId },
        },
      },
    });

    if (existingUser && existingUser.memberships.length > 0) {
      throw new ConflictException(
        `User ${email} is already a member of this organization.`,
      );
    }

    // 5b. Enforce 1 Lab Admin : 1 Branch rule — same email cannot be a Lab Admin in another branch
    if (existingUser) {
      const existingLabAdminRole = await this.prisma.userRole.findFirst({
        where: {
          userId: existingUser.id,
          tenantId,
          role: {
            slug: 'lab-admin',
          },
        },
        include: {
          branch: true,
        },
      });

      if (existingLabAdminRole) {
        const branchName = existingLabAdminRole.branch?.name || 'another branch';
        throw new ConflictException(
          `This email (${email}) is already assigned as a Lab Admin in branch "${branchName}". A Lab Admin can only be assigned to one branch.`,
        );
      }
    }

    // 6. Ensure Role
    const labAdminRole = await this.ensureLabAdminRole();

    // 7. Temporary password hash (user will set their own password via email link)
    const temporaryPassword = `Temp@${uuidv4().substring(0, 8)}!2026`;
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);

    // Every branch must have a default admin. If no default admin exists for this branch, this admin becomes default.
    const existingDefaultCount = await this.prisma.userBranch.count({
      where: {
        branchId: dto.branchId,
        isDefault: true,
        user: {
          userRoles: {
            some: {
              tenantId,
              role: { slug: 'lab-admin' },
            },
          },
        },
      },
    });

    const isDefaultAdmin = existingDefaultCount === 0 ? true : Boolean(dto.isDefaultAdmin);

    // 8. Create user and all associations in a transaction
    const createdUser = await this.prisma.$transaction(async (tx) => {
      let user = existingUser;

      if (!user) {
        user = await tx.user.create({
          data: {
            email,
            passwordHash,
            name: fullName,
            phone: formattedPhone,
            status: UserStatus.ACTIVE,
            locale: actor.locale || 'en',
          },
          include: { memberships: true },
        });
      } else {
        // Update name and phone if provided
        user = await tx.user.update({
          where: { id: user.id },
          data: {
            name: fullName,
            phone: formattedPhone || user.phone,
          },
          include: { memberships: true },
        });
      }

      // Create membership
      await tx.tenantMembership.create({
        data: {
          userId: user.id,
          tenantId,
          status: UserStatus.ACTIVE,
          isOwner: false,
        },
      });

      // Assign branch
      if (isDefaultAdmin) {
        // If this admin is set as default for this branch, unset previous defaults
        await tx.userBranch.updateMany({
          where: {
            branchId: dto.branchId,
            isDefault: true,
          },
          data: {
            isDefault: false,
          },
        });
      }

      await tx.userBranch.create({
        data: {
          userId: user.id,
          branchId: dto.branchId,
          isDefault: isDefaultAdmin,
        },
      });

      // Assign Module Access (LAB)
      await tx.userModuleAccess.upsert({
        where: {
          userId_tenantId_moduleKey: {
            userId: user.id,
            tenantId,
            moduleKey: 'LAB',
          },
        },
        update: { isActive: true },
        create: {
          userId: user.id,
          tenantId,
          moduleKey: 'LAB',
          isActive: true,
        },
      });

      // Assign Lab Admin Role
      await tx.userRole.create({
        data: {
          userId: user.id,
          tenantId,
          branchId: dto.branchId,
          roleId: labAdminRole.id,
        },
      });

      // If marked as default admin, record in branch settings as reference
      if (isDefaultAdmin) {
        const currentSettings = (branch.settings as Record<string, any>) || {};
        await tx.branch.update({
          where: { id: branch.id },
          data: {
            settings: {
              ...currentSettings,
              defaultLabAdminId: user.id,
              defaultLabAdminName: fullName,
            },
          },
        });
      }

      // Audit Log
      await tx.auditLog.create({
        data: {
          tenantId,
          branchId: dto.branchId,
          userId: actor.id,
          action: 'CREATE_LAB_ADMIN',
          resourceType: 'USER',
          resourceId: user.id,
          moduleKey: 'LAB',
          newValues: {
            email,
            name: fullName,
            phone: formattedPhone,
            branchId: dto.branchId,
            branchName: branch.name,
            isDefaultAdmin,
            role: 'Lab Admin',
          },
        },
      });

      return user;
    });

    // 9. Generate Single-Use 24h Password Reset Token
    let resetToken: string | undefined;
    try {
      resetToken = await this.authService.generatePasswordResetToken(createdUser.id);
    } catch (tokenErr) {
      this.logger.error(`Failed to generate password reset token: ${tokenErr.message}`);
    }

    // 10. Send Welcome / Password Reset Email
    try {
      const isSpanish = (createdUser.locale || actor.locale || 'en').toLowerCase().startsWith('es');
      const roleDisplayName = isSpanish ? 'Administrador de Laboratorio' : 'Lab Administrator';

      await this.mailService.sendWelcomeInvite(
        createdUser.email,
        createdUser.name,
        tenant.name,
        resetToken,
        createdUser.locale || actor.locale || 'en',
        tenant.slug,
        roleDisplayName,
      );
      this.logger.log(`📧 Welcome invite email dispatched to Lab Admin: ${createdUser.email}`);
    } catch (mailErr) {
      this.logger.warn(`⚠️ Failed to send welcome invite email to ${createdUser.email}: ${mailErr.message}`);
    }

    return {
      id: createdUser.id,
      email: createdUser.email,
      name: createdUser.name,
      phone: createdUser.phone,
      status: createdUser.status,
      branch: {
        id: branch.id,
        name: branch.name,
        code: branch.code,
      },
      isDefaultAdmin,
      role: 'Lab Admin',
      moduleKey: 'LAB',
      message: 'Lab Admin created successfully. Welcome email with password reset instructions has been sent.',
    };
  }

  /**
   * List all Lab Admins in the active tenant organization.
   */
  async findAllLabAdmins(
    tenantId: string,
    branchId?: string,
    search?: string,
  ) {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required');
    }

    const whereClause: any = {
      memberships: {
        some: { tenantId },
      },
      moduleAccess: {
        some: { tenantId, moduleKey: 'LAB', isActive: true },
      },
      userRoles: {
        some: {
          tenantId,
          role: { slug: 'lab-admin' },
        },
      },
    };

    if (branchId && branchId !== 'all') {
      whereClause.userBranches = {
        some: { branchId },
      };
    }

    if (search?.trim()) {
      const q = search.trim();
      whereClause.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
      ];
    }

    const users = await this.prisma.user.findMany({
      where: whereClause,
      include: {
        userBranches: {
          where: { branch: { tenantId, moduleKey: 'LAB' } },
          include: { branch: true },
        },
        userRoles: {
          where: { tenantId },
          include: { role: true },
        },
        memberships: {
          where: { tenantId },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return users.map((u) => {
      const primaryUserBranch = u.userBranches[0];
      const isDefault = primaryUserBranch?.isDefault || false;

      return {
        id: u.id,
        email: u.email,
        name: u.name,
        phone: u.phone,
        status: u.status,
        avatarUrl: u.avatarUrl,
        locale: u.locale,
        createdAt: u.createdAt,
        branch: primaryUserBranch?.branch
          ? {
              id: primaryUserBranch.branch.id,
              name: primaryUserBranch.branch.name,
              code: primaryUserBranch.branch.code,
            }
          : null,
        isDefaultAdmin: isDefault,
        roles: u.userRoles.map((ur) => ur.role.name),
      };
    });
  }

  /**
   * Resend welcome / password setup email to an existing Lab Admin
   */
  async resendInvite(
    adminId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertTenantAdmin(actor, tenantId);

    const user = await this.prisma.user.findFirst({
      where: {
        id: adminId,
        memberships: { some: { tenantId } },
      },
    });

    if (!user) {
      throw new NotFoundException(`Lab Admin with ID '${adminId}' not found in this organization`);
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant organization '${tenantId}' not found`);
    }

    const resetToken = await this.authService.generatePasswordResetToken(user.id);
    const isSpanish = (user.locale || actor.locale || 'en').toLowerCase().startsWith('es');
    const roleDisplayName = isSpanish ? 'Administrador de Laboratorio' : 'Lab Administrator';

    await this.mailService.sendWelcomeInvite(
      user.email,
      user.name,
      tenant.name,
      resetToken,
      user.locale || actor.locale || 'en',
      tenant.slug,
      roleDisplayName,
    );

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: actor.id,
        action: 'RESEND_LAB_ADMIN_INVITE',
        resourceType: 'USER',
        resourceId: user.id,
        moduleKey: 'LAB',
        newValues: { email: user.email },
      },
    });

    return {
      success: true,
      message: `Password reset email resent successfully to ${user.email}`,
    };
  }

  /**
   * Update Lab Admin profile, branch assignment, or default status
   */
  async updateLabAdmin(
    adminId: string,
    dto: UpdateLabAdminDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertTenantAdmin(actor, tenantId);

    const user = await this.prisma.user.findFirst({
      where: {
        id: adminId,
        memberships: { some: { tenantId } },
      },
    });

    if (!user) {
      throw new NotFoundException(`Lab Admin with ID '${adminId}' not found in this organization`);
    }

    let fullName: string | undefined = undefined;
    if (dto.firstName !== undefined) {
      fullName = `${dto.firstName.trim()} ${dto.lastName?.trim() || ''}`.trim();
    }

    let formattedPhone: string | undefined = undefined;
    if (dto.phoneNumber !== undefined) {
      if (dto.phoneNumber.trim()) {
        const code = dto.phoneCountryCode?.trim() || '+52';
        formattedPhone = `${code} ${dto.phoneNumber.trim()}`;
      } else {
        formattedPhone = null as any;
      }
    }

    await this.prisma.$transaction(async (tx) => {
      // 1. Update basic user details
      await tx.user.update({
        where: { id: adminId },
        data: {
          name: fullName !== undefined ? fullName : undefined,
          phone: formattedPhone !== undefined ? formattedPhone : undefined,
          status: dto.status !== undefined ? dto.status : undefined,
        },
      });

      // 2. Update branch assignment if provided
      if (dto.branchId) {
        const branch = await tx.branch.findFirst({
          where: { id: dto.branchId, tenantId, moduleKey: 'LAB' },
        });
        if (!branch) {
          throw new BadRequestException('Selected branch does not belong to this organization or is not a Lab branch');
        }

        // Delete existing branch links for this user in this tenant for LAB
        const existingBranches = await tx.branch.findMany({
          where: { tenantId, moduleKey: 'LAB' },
          select: { id: true },
        });
        const branchIds = existingBranches.map((b) => b.id);

        await tx.userBranch.deleteMany({
          where: {
            userId: adminId,
            branchId: { in: branchIds },
          },
        });

        // If default admin, unset other defaults
        if (dto.isDefaultAdmin) {
          await tx.userBranch.updateMany({
            where: { branchId: dto.branchId, isDefault: true },
            data: { isDefault: false },
          });
        }

        await tx.userBranch.create({
          data: {
            userId: adminId,
            branchId: dto.branchId,
            isDefault: Boolean(dto.isDefaultAdmin),
          },
        });

        // Also update UserRole branchId
        await tx.userRole.updateMany({
          where: {
            userId: adminId,
            tenantId,
            role: { slug: 'lab-admin' },
          },
          data: {
            branchId: dto.branchId,
          },
        });
      } else if (dto.isDefaultAdmin !== undefined) {
        // Only toggling default flag on existing branch
        const currentUb = await tx.userBranch.findFirst({
          where: {
            userId: adminId,
            branch: { tenantId },
          },
        });

        if (currentUb) {
          if (dto.isDefaultAdmin) {
            await tx.userBranch.updateMany({
              where: { branchId: currentUb.branchId, isDefault: true },
              data: { isDefault: false },
            });
            await tx.userBranch.update({
              where: { id: currentUb.id },
              data: { isDefault: true },
            });
          } else if (dto.isDefaultAdmin === false) {
            // Check if there is another admin in this branch
            const otherAdminUb = await tx.userBranch.findFirst({
              where: {
                branchId: currentUb.branchId,
                userId: { not: adminId },
                user: {
                  status: UserStatus.ACTIVE,
                  userRoles: { some: { tenantId, role: { slug: 'lab-admin' } } },
                },
              },
            });
            if (!otherAdminUb) {
              throw new BadRequestException('Every branch must have a default admin. This is the only administrator for this branch.');
            }
            // Auto-promote the other admin so the branch always has a default admin
            await tx.userBranch.update({
              where: { id: otherAdminUb.id },
              data: { isDefault: true },
            });
            await tx.userBranch.update({
              where: { id: currentUb.id },
              data: { isDefault: false },
            });
          }
        }
      }

      // Audit Log
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: actor.id,
          action: 'UPDATE_LAB_ADMIN',
          resourceType: 'USER',
          resourceId: adminId,
          moduleKey: 'LAB',
          newValues: dto as any,
        },
      });
    });

    return { success: true, message: 'Lab Admin updated successfully' };
  }

  /**
   * Delete / Remove Lab Admin from the organization
   */
  async deleteLabAdmin(
    adminId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertTenantAdmin(actor, tenantId);

    const user = await this.prisma.user.findFirst({
      where: {
        id: adminId,
        memberships: { some: { tenantId } },
      },
    });

    if (!user) {
      throw new NotFoundException(`Lab Admin with ID '${adminId}' not found in this organization`);
    }

    await this.prisma.$transaction(async (tx) => {
      // Check which branches this admin was default for
      const tenantBranches = await tx.branch.findMany({
        where: { tenantId, moduleKey: 'LAB' },
        select: { id: true },
      });
      const branchIds = tenantBranches.map((b) => b.id);

      const defaultUserBranches = await tx.userBranch.findMany({
        where: { userId: adminId, branchId: { in: branchIds }, isDefault: true },
      });

      // Remove roles in this tenant for lab-admin
      await tx.userRole.deleteMany({
        where: { userId: adminId, tenantId, role: { slug: 'lab-admin' } },
      });

      // Remove branch links in this tenant for LAB
      await tx.userBranch.deleteMany({
        where: { userId: adminId, branchId: { in: branchIds } },
      });

      // Remove LAB module access
      await tx.userModuleAccess.deleteMany({
        where: { userId: adminId, tenantId, moduleKey: 'LAB' },
      });

      // For each branch where this admin was default, auto-promote the next available active lab admin
      for (const dub of defaultUserBranches) {
        const nextAdminUb = await tx.userBranch.findFirst({
          where: {
            branchId: dub.branchId,
            userId: { not: adminId },
            user: {
              status: UserStatus.ACTIVE,
              userRoles: { some: { tenantId, role: { slug: 'lab-admin' } } },
            },
          },
          orderBy: { id: 'asc' },
        });

        if (nextAdminUb) {
          await tx.userBranch.update({
            where: { id: nextAdminUb.id },
            data: { isDefault: true },
          });
        }
      }

      // Remove module access for this tenant
      await tx.userModuleAccess.deleteMany({
        where: { userId: adminId, tenantId },
      });

      // If user has no other roles or owner status in this tenant, remove tenant membership
      const remainingRoles = await tx.userRole.count({
        where: { userId: adminId, tenantId },
      });
      const membership = await tx.tenantMembership.findUnique({
        where: { userId_tenantId: { userId: adminId, tenantId } },
      });
      if (remainingRoles === 0 && !membership?.isOwner) {
        await tx.tenantMembership.deleteMany({
          where: { userId: adminId, tenantId },
        });
      }

      // Audit Log
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: actor.id,
          action: 'DELETE_LAB_ADMIN',
          resourceType: 'USER',
          resourceId: adminId,
          moduleKey: 'LAB',
          oldValues: { email: user.email, name: user.name },
        },
      });
    });

    return { success: true, message: `Lab Admin '${user.name}' removed from organization` };
  }

  /**
   * Create a new Lab Technician assigned automatically to the Lab Admin's branch.
   * Enforces:
   * 1. Lab Admin only (Tenant Admin cannot create technicians directly)
   * 2. Automatic branch assignment to Lab Admin's branch
   * 3. LAB module enablement
   * 4. Member limit check
   * 5. Welcome email with single-use password reset link
   */
  async createLabTechnician(
    dto: CreateLabTechnicianDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required to create a Lab Technician');
    }

    // 1. Enforce Lab Admin authorization & derive Lab Admin's branch
    const branchId = await this.assertLabAdmin(actor, tenantId);

    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, tenantId, moduleKey: 'LAB' },
    });

    if (!branch) {
      throw new BadRequestException('The branch assigned to the Lab Admin was not found or is not a Lab branch.');
    }

    // 2. Enforce LAB Module Enablement
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: {
        plan: true,
        modules: {
          where: { isEnabled: true },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant organization '${tenantId}' not found`);
    }

    const hasLabModule = tenant.modules.some(
      (m) => m.moduleKey.toUpperCase() === 'LAB',
    );
    if (!hasLabModule) {
      throw new BadRequestException(
        'The Dental Lab module is not enabled for this organization.',
      );
    }

    // 3. Check Member Limit
    const currentMemberCount = await this.prisma.tenantMembership.count({
      where: { tenantId },
    });

    const effectiveMaxMembers =
      tenant.maxMembers !== null && tenant.maxMembers !== undefined
        ? Number(tenant.maxMembers)
        : tenant.plan?.memberCount !== null && tenant.plan?.memberCount !== undefined
        ? Number(tenant.plan.memberCount)
        : 10;

    if (currentMemberCount >= effectiveMaxMembers) {
      throw new BadRequestException(
        `Organization has reached the maximum allowed limit of ${effectiveMaxMembers} team member(s). Please upgrade your subscription plan or contact support.`,
      );
    }

    // 4. Check if user already exists
    const email = dto.email.toLowerCase().trim();
    const fullName = `${dto.firstName.trim()} ${dto.lastName.trim()}`.trim();

    let formattedPhone: string | null = null;
    if (dto.phoneNumber?.trim()) {
      const code = dto.phoneCountryCode?.trim() || '+52';
      formattedPhone = `${code} ${dto.phoneNumber.trim()}`;
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { tenantId },
        },
      },
    });

    if (existingUser && existingUser.memberships.length > 0) {
      throw new ConflictException(
        `User ${email} is already a member of this organization.`,
      );
    }

    // 5. Ensure System Role
    const labTechRole = await this.ensureLabTechnicianRole();

    // 6. Temporary password hash
    const temporaryPassword = `Temp@${uuidv4().substring(0, 8)}!2026`;
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);

    // 7. Transaction: User + Membership + Branch + Module Access + Role + Audit
    const createdUser = await this.prisma.$transaction(async (tx) => {
      let user = existingUser;

      if (!user) {
        user = await tx.user.create({
          data: {
            email,
            passwordHash,
            name: fullName,
            phone: formattedPhone,
            status: UserStatus.ACTIVE,
            locale: actor.locale || 'en',
          },
          include: { memberships: true },
        });
      } else {
        user = await tx.user.update({
          where: { id: user.id },
          data: {
            name: fullName,
            phone: formattedPhone || user.phone,
            status: user.status === UserStatus.INACTIVE ? UserStatus.ACTIVE : user.status,
          },
          include: { memberships: true },
        });
      }

      // Create membership
      await tx.tenantMembership.create({
        data: {
          userId: user.id,
          tenantId,
          status: UserStatus.ACTIVE,
          isOwner: false,
        },
      });

      // Assign branch (auto-assigned to Lab Admin's branch)
      await tx.userBranch.create({
        data: {
          userId: user.id,
          branchId,
          isDefault: true,
        },
      });

      // Assign Module Access (LAB)
      await tx.userModuleAccess.upsert({
        where: {
          userId_tenantId_moduleKey: {
            userId: user.id,
            tenantId,
            moduleKey: 'LAB',
          },
        },
        update: { isActive: true },
        create: {
          userId: user.id,
          tenantId,
          moduleKey: 'LAB',
          isActive: true,
        },
      });

      // Assign Lab Technician Role
      await tx.userRole.create({
        data: {
          userId: user.id,
          tenantId,
          branchId,
          roleId: labTechRole.id,
        },
      });

      // Determine whether this technician becomes the branch default technician
      const branchRecord = await tx.branch.findUnique({
        where: { id: branchId },
        select: { id: true, name: true, defaultTechnicianId: true },
      });

      let hasValidActiveDefault = false;
      if (branchRecord?.defaultTechnicianId) {
        const activeDefaultRole = await tx.userRole.findFirst({
          where: {
            tenantId,
            branchId,
            userId: branchRecord.defaultTechnicianId,
            role: { slug: 'lab-technician' },
            user: {
              status: UserStatus.ACTIVE,
              memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
            },
          },
        });
        hasValidActiveDefault = Boolean(activeDefaultRole);
      }

      const shouldBecomeDefault = !hasValidActiveDefault || Boolean(dto.isDefaultTechnician);
      if (shouldBecomeDefault) {
        await tx.branch.update({
          where: { id: branchId },
          data: { defaultTechnicianId: user.id },
        });
      }

      // Audit Log
      await tx.auditLog.create({
        data: {
          tenantId,
          branchId,
          userId: actor.id,
          action: 'CREATE_LAB_TECHNICIAN',
          resourceType: 'USER',
          resourceId: user.id,
          moduleKey: 'LAB',
          newValues: {
            email,
            name: fullName,
            phone: formattedPhone,
            branchId,
            branchName: branch.name,
            role: 'Lab Technician',
            isDefaultTechnician: shouldBecomeDefault,
          },
        },
      });

      return { user, isDefaultTechnician: shouldBecomeDefault };
    });

    const createdUserEntity = createdUser.user;

    // 8. Generate Single-Use 24h Password Reset Token
    let resetToken: string | undefined;
    try {
      resetToken = await this.authService.generatePasswordResetToken(createdUserEntity.id);
    } catch (tokenErr) {
      this.logger.error(`Failed to generate password reset token for technician: ${tokenErr.message}`);
    }

    // 9. Send Welcome / Password Reset Email
    try {
      const isSpanish = (createdUserEntity.locale || actor.locale || 'en').toLowerCase().startsWith('es');
      const roleDisplayName = isSpanish ? 'Técnico de Laboratorio' : 'Lab Technician';

      await this.mailService.sendWelcomeInvite(
        createdUserEntity.email,
        createdUserEntity.name,
        tenant.name,
        resetToken,
        createdUserEntity.locale || actor.locale || 'en',
        tenant.slug,
        roleDisplayName,
      );
      this.logger.log(`📧 Welcome invite email dispatched to Lab Technician: ${createdUserEntity.email}`);
    } catch (mailErr) {
      this.logger.warn(`⚠️ Failed to send welcome invite email to ${createdUserEntity.email}: ${mailErr.message}`);
    }

    return {
      id: createdUserEntity.id,
      email: createdUserEntity.email,
      name: createdUserEntity.name,
      phone: createdUserEntity.phone,
      status: createdUserEntity.status,
      isDefaultTechnician: createdUser.isDefaultTechnician,
      branch: {
        id: branch.id,
        name: branch.name,
        code: branch.code,
      },
      role: 'Lab Technician',
      moduleKey: 'LAB',
      message: 'Lab Technician created successfully. Welcome email with password reset instructions has been sent.',
    };
  }

  /**
   * Ensure a LAB branch has a valid ACTIVE default technician whenever active technicians exist.
   * Returns the branch default technician ID (or null if the branch has no active technicians).
   */
  async ensureBranchDefaultTechnician(
    txOrPrisma: any,
    tenantId: string,
    branchId: string,
  ): Promise<string | null> {
    const branch = await txOrPrisma.branch.findFirst({
      where: { id: branchId, tenantId },
      select: { id: true, defaultTechnicianId: true },
    });
    if (!branch) {
      return null;
    }

    if (branch.defaultTechnicianId) {
      const currentDefaultRole = await txOrPrisma.userRole.findFirst({
        where: {
          tenantId,
          branchId,
          userId: branch.defaultTechnicianId,
          role: { slug: 'lab-technician' },
          user: {
            status: UserStatus.ACTIVE,
            memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
          },
        },
        select: { userId: true },
      });

      if (currentDefaultRole) {
        return currentDefaultRole.userId;
      }
    }

    // Fallback to the earliest active technician in this branch
    const firstActiveTechRole = await txOrPrisma.userRole.findFirst({
      where: {
        tenantId,
        branchId,
        role: { slug: 'lab-technician' },
        user: {
          status: UserStatus.ACTIVE,
          memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
        },
      },
      orderBy: {
        user: { createdAt: 'asc' },
      },
      select: { userId: true },
    });

    const nextDefaultId = firstActiveTechRole?.userId || null;
    if (branch.defaultTechnicianId !== nextDefaultId) {
      await txOrPrisma.branch.update({
        where: { id: branchId },
        data: { defaultTechnicianId: nextDefaultId },
      });
    }

    return nextDefaultId;
  }

  /**
   * Resolve a technician in the tenant and verify caller authorization (Tenant Admin or same-branch Lab Admin).
   */
  private async resolveAuthorizedTechnician(
    technicianId: string,
    tenantId: string,
    actor: AuthenticatedUser,
    txOrPrisma: any = this.prisma,
  ) {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required');
    }

    const isTenantAdmin = await this.isTenantAdminUser(actor, tenantId);
    let labBranchId: string | undefined;

    if (!isTenantAdmin) {
      labBranchId = await this.assertLabAdmin(actor, tenantId);
    }

    const technician = await txOrPrisma.user.findFirst({
      where: {
        id: technicianId,
        memberships: { some: { tenantId } },
      },
      include: {
        memberships: {
          where: { tenantId },
        },
        userRoles: {
          where: { tenantId, role: { slug: 'lab-technician' } },
          include: {
            branch: {
              include: {
                defaultTechnician: {
                  select: { id: true, name: true, email: true, status: true },
                },
              },
            },
          },
        },
      },
    });

    if (!technician || technician.userRoles.length === 0) {
      throw new NotFoundException('Lab Technician not found in this organization');
    }

    if (labBranchId) {
      const isSameBranch = technician.userRoles.some((ur: any) => ur.branchId === labBranchId);
      if (!isSameBranch) {
        throw new ForbiddenException('You can only manage technicians in your assigned laboratory branch.');
      }
    }

    const scopedRole =
      (labBranchId
        ? technician.userRoles.find((ur: any) => ur.branchId === labBranchId)
        : technician.userRoles.find((ur: any) => ur.branchId)) || technician.userRoles[0];

    return {
      technician,
      branch: scopedRole?.branch || null,
      branchId: scopedRole?.branchId || null,
      membership: technician.memberships[0] || null,
    };
  }

  /**
   * Find all Lab Technicians in current tenant.
   * - Defaults to ACTIVE technicians only unless includeInactive = true.
   * - If Lab Admin: Scoped strictly to Lab Admin's branch.
   * - If Tenant Admin: Can view all branches or filter by branchId.
   */
  async findAllLabTechnicians(
    tenantId: string,
    actor: AuthenticatedUser,
    branchId?: string,
    search?: string,
    includeInactive = false,
    statusFilter?: string,
  ) {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required to fetch technicians');
    }

    const isTenantAdmin = await this.isTenantAdminUser(actor, tenantId);

    let targetBranchId: string | undefined = branchId;
    if (!isTenantAdmin) {
      // Lab Admin: locked to their own branch
      targetBranchId = await this.assertLabAdmin(actor, tenantId);
    }

    const normalizedStatus = statusFilter?.trim().toUpperCase();
    const whereClause: any = {
      tenantId,
      role: {
        slug: 'lab-technician',
      },
    };

    if (!includeInactive) {
      whereClause.user = {
        status: UserStatus.ACTIVE,
        memberships: {
          some: { tenantId, status: UserStatus.ACTIVE },
        },
      };
    } else if (normalizedStatus === UserStatus.ACTIVE) {
      whereClause.user = {
        status: UserStatus.ACTIVE,
        memberships: {
          some: { tenantId, status: UserStatus.ACTIVE },
        },
      };
    } else if (normalizedStatus === UserStatus.INACTIVE) {
      whereClause.OR = [
        { user: { status: UserStatus.INACTIVE } },
        { user: { memberships: { some: { tenantId, status: UserStatus.INACTIVE } } } },
      ];
    }

    if (targetBranchId && targetBranchId !== 'all') {
      whereClause.branchId = targetBranchId;
    }

    const technicianRoles = await this.prisma.userRole.findMany({
      where: whereClause,
      include: {
        user: {
          include: {
            memberships: {
              where: { tenantId },
              select: { status: true },
            },
          },
        },
        branch: {
          select: {
            id: true,
            name: true,
            code: true,
            defaultTechnicianId: true,
          },
        },
        role: true,
      },
      orderBy: {
        user: { createdAt: 'desc' },
      },
    });

    // Self-heal any branch that has active technicians but no defaultTechnicianId yet
    const branchDefaultMap = new Map<string, string | null>();
    for (const ur of technicianRoles) {
      if (ur.branch && !branchDefaultMap.has(ur.branch.id)) {
        if (ur.branch.defaultTechnicianId) {
          branchDefaultMap.set(ur.branch.id, ur.branch.defaultTechnicianId);
        } else {
          const ensuredId = await this.ensureBranchDefaultTechnician(this.prisma, tenantId, ur.branch.id);
          branchDefaultMap.set(ur.branch.id, ensuredId);
        }
      }
    }

    let results = technicianRoles.map((ur) => {
      const parts = (ur.user.name || '').trim().split(' ');
      const firstName = parts[0] || '';
      const lastName = parts.slice(1).join(' ') || '';
      const tenantMembershipStatus = ur.user.memberships?.[0]?.status;
      const effectiveStatus =
        tenantMembershipStatus === UserStatus.INACTIVE
          ? UserStatus.INACTIVE
          : ur.user.status;
      const branchDefaultId = ur.branch ? branchDefaultMap.get(ur.branch.id) ?? ur.branch.defaultTechnicianId : null;

      return {
        id: ur.user.id,
        email: ur.user.email,
        name: ur.user.name,
        firstName,
        lastName,
        phone: ur.user.phone,
        status: effectiveStatus,
        isDefaultTechnician: Boolean(
          branchDefaultId &&
            branchDefaultId === ur.user.id &&
            effectiveStatus === UserStatus.ACTIVE,
        ),
        avatarUrl: ur.user.avatarUrl,
        createdAt: ur.user.createdAt,
        branch: ur.branch
          ? {
              id: ur.branch.id,
              name: ur.branch.name,
              code: ur.branch.code,
              defaultTechnicianId: branchDefaultId,
            }
          : null,
        roles: [ur.role.name],
      };
    });

    if (search) {
      const q = search.toLowerCase().trim();
      results = results.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.email.toLowerCase().includes(q) ||
          (t.phone && t.phone.toLowerCase().includes(q)) ||
          (t.branch?.name && t.branch.name.toLowerCase().includes(q)),
      );
    }

    return results;
  }

  /**
   * Set an ACTIVE technician as the default technician for their assigned LAB branch.
   */
  async setDefaultTechnician(
    technicianId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const { technician, branch, branchId, membership } = await this.resolveAuthorizedTechnician(
      technicianId,
      tenantId,
      actor,
    );

    if (!branchId || !branch) {
      throw new BadRequestException('Technician is not assigned to any laboratory branch.');
    }

    const effectiveStatus =
      membership?.status === UserStatus.INACTIVE ? UserStatus.INACTIVE : technician.status;

    if (effectiveStatus !== UserStatus.ACTIVE) {
      throw new BadRequestException(
        'Only active technicians can be assigned as the branch default technician.',
      );
    }

    if (branch.defaultTechnicianId === technicianId) {
      return {
        id: technician.id,
        name: technician.name,
        branchId,
        branchName: branch.name,
        isDefaultTechnician: true,
        message: 'Technician is already the branch default technician.',
      };
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.branch.update({
        where: { id: branchId },
        data: { defaultTechnicianId: technicianId },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          branchId,
          userId: actor.id,
          action: 'SET_DEFAULT_LAB_TECHNICIAN',
          resourceType: 'BRANCH',
          resourceId: branchId,
          moduleKey: 'LAB',
          oldValues: {
            defaultTechnicianId: branch.defaultTechnicianId || null,
          },
          newValues: {
            defaultTechnicianId: technicianId,
            defaultTechnicianName: technician.name,
          },
        },
      });
    });

    return {
      id: technician.id,
      name: technician.name,
      branchId,
      branchName: branch.name,
      isDefaultTechnician: true,
      message: `${technician.name} assigned as default technician for ${branch.name}.`,
    };
  }

  /**
   * Pre-flight validation before deactivating a technician:
   * Checks default-technician lock, IN_PROGRESS / PAUSED Work Order processes,
   * and summarizes pending NOT_STARTED steps & process templates that would transfer.
   */
  async checkTechnicianDeactivation(
    technicianId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const { technician, branch, branchId, membership } = await this.resolveAuthorizedTechnician(
      technicianId,
      tenantId,
      actor,
    );

    const effectiveStatus =
      membership?.status === UserStatus.INACTIVE ? UserStatus.INACTIVE : technician.status;

    let resolvedDefaultId = branch?.defaultTechnicianId || null;
    if (branchId && !resolvedDefaultId) {
      resolvedDefaultId = await this.ensureBranchDefaultTechnician(this.prisma, tenantId, branchId);
    }

    const isDefaultTechnician = Boolean(resolvedDefaultId && resolvedDefaultId === technicianId);

    const blockingProcesses = await this.prisma.workOrderProcess.findMany({
      where: {
        technicianId,
        status: { in: [ProcessStatus.IN_PROGRESS, ProcessStatus.PAUSED] },
        workOrder: {
          tenantId,
          status: {
            notIn: [
              WorkOrderStatus.COMPLETED,
              WorkOrderStatus.CANCELLED,
              WorkOrderStatus.FAILED,
            ],
          },
        },
      },
      include: {
        workOrder: {
          select: {
            id: true,
            folioNumber: true,
            patient: true,
            status: true,
          },
        },
      },
      orderBy: [{ workOrder: { createdAt: 'desc' } }, { sequence: 'asc' }],
    });

    const groupedByWorkOrder = new Map<
      string,
      {
        id: string;
        folioNumber: string;
        patient: string | null;
        workOrderStatus: WorkOrderStatus;
        processes: Array<{
          id: string;
          processName: string;
          status: ProcessStatus;
          sequence: number;
        }>;
      }
    >();

    for (const proc of blockingProcesses) {
      const existing = groupedByWorkOrder.get(proc.workOrderId);
      const stepSummary = {
        id: proc.id,
        processName: proc.processName,
        status: proc.status,
        sequence: proc.sequence,
      };
      if (existing) {
        existing.processes.push(stepSummary);
      } else {
        groupedByWorkOrder.set(proc.workOrderId, {
          id: proc.workOrder.id,
          folioNumber: proc.workOrder.folioNumber,
          patient: proc.workOrder.patient,
          workOrderStatus: proc.workOrder.status,
          processes: [stepSummary],
        });
      }
    }

    const [reassignedStepCount, reassignedTemplateCount] = await Promise.all([
      this.prisma.workOrderProcess.count({
        where: {
          technicianId,
          status: ProcessStatus.NOT_STARTED,
          workOrder: {
            tenantId,
            status: {
              notIn: [
                WorkOrderStatus.COMPLETED,
                WorkOrderStatus.CANCELLED,
                WorkOrderStatus.FAILED,
              ],
            },
          },
        },
      }),
      branchId
        ? this.prisma.process.count({
            where: {
              tenantId,
              branchId,
              defaultTechnicianId: technicianId,
            },
          })
        : Promise.resolve(0),
    ]);

    let replacementTechnician: { id: string; name: string; email: string } | null = null;
    if (resolvedDefaultId && resolvedDefaultId !== technicianId) {
      const defaultTechUser = await this.prisma.user.findFirst({
        where: {
          id: resolvedDefaultId,
          status: UserStatus.ACTIVE,
          memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
        },
        select: { id: true, name: true, email: true },
      });
      if (defaultTechUser) {
        replacementTechnician = defaultTechUser;
      }
    }

    const blockingWorkOrders = Array.from(groupedByWorkOrder.values());
    const blockingProcessCount = blockingProcesses.length;
    const missingDefaultReplacement =
      !isDefaultTechnician && !replacementTechnician && (reassignedStepCount > 0 || reassignedTemplateCount > 0);
    const canDeactivate =
      !isDefaultTechnician && blockingProcessCount === 0 && !missingDefaultReplacement;

    return {
      technicianId,
      technicianName: technician.name,
      currentStatus: effectiveStatus,
      branchId,
      branchName: branch?.name || null,
      isDefaultTechnician,
      canDeactivate,
      missingDefaultReplacement,
      blockingProcessCount,
      blockingWorkOrders,
      reassignedStepCount,
      reassignedTemplateCount,
      replacementTechnician,
    };
  }

  /**
   * Update Lab Technician profile, default status, or ACTIVE/INACTIVE status.
   * When deactivating, validates default-technician protection and IN_PROGRESS/PAUSED WOs,
   * then atomically transfers process templates and NOT_STARTED WO steps to the branch default technician.
   */
  async updateLabTechnician(
    technicianId: string,
    dto: UpdateLabTechnicianDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required');
    }

    if (dto.status === UserStatus.INVITED) {
      throw new BadRequestException('Cannot set technician status to INVITED manually.');
    }

    if (dto.status === UserStatus.INACTIVE && dto.isDefaultTechnician === true) {
      throw new BadRequestException('Cannot set an inactive technician as the branch default technician.');
    }

    const preAuth = await this.resolveAuthorizedTechnician(technicianId, tenantId, actor);
    const { technician, branch, branchId, membership } = preAuth;
    const currentEffectiveStatus =
      membership?.status === UserStatus.INACTIVE ? UserStatus.INACTIVE : technician.status;

    const dataToUpdate: any = {};
    if (dto.firstName !== undefined || dto.lastName !== undefined) {
      const currentParts = (technician.name || '').trim().split(' ');
      const newFirst = dto.firstName !== undefined ? dto.firstName.trim() : currentParts[0] || '';
      const newLast = dto.lastName !== undefined ? dto.lastName.trim() : currentParts.slice(1).join(' ') || '';
      dataToUpdate.name = `${newFirst} ${newLast}`.trim();
    }

    if (dto.phoneNumber !== undefined) {
      if (dto.phoneNumber.trim()) {
        const code = dto.phoneCountryCode?.trim() || '+52';
        dataToUpdate.phone = `${code} ${dto.phoneNumber.trim()}`;
      } else {
        dataToUpdate.phone = null;
      }
    }

    if (dto.status) {
      dataToUpdate.status = dto.status;
    }

    // Prevent leaving branch without a default technician via unchecking default
    if (
      dto.isDefaultTechnician === false &&
      branch?.defaultTechnicianId === technicianId
    ) {
      throw new BadRequestException(
        'Every branch must have one default technician. Assign another active technician as default instead.',
      );
    }

    const isDeactivating =
      dto.status === UserStatus.INACTIVE && currentEffectiveStatus !== UserStatus.INACTIVE;
    const isActivating =
      dto.status === UserStatus.ACTIVE && currentEffectiveStatus !== UserStatus.ACTIVE;

    if (isDeactivating) {
      if (!branchId) {
        throw new BadRequestException('Technician is not assigned to a laboratory branch.');
      }

      const deactivationResult = await this.prisma.$transaction(async (tx) => {
        // Ensure branch default is accurate under transaction lock
        const resolvedDefaultId = await this.ensureBranchDefaultTechnician(tx, tenantId, branchId);

        if (resolvedDefaultId === technicianId) {
          throw new BadRequestException({
            code: 'TECHNICIAN_IS_DEFAULT',
            message:
              'The branch default technician cannot be marked as inactive. Please assign another active technician as the branch default first.',
          });
        }

        // Check for blocking IN_PROGRESS or PAUSED Work Order processes
        const blockingProcesses = await tx.workOrderProcess.findMany({
          where: {
            technicianId,
            status: { in: [ProcessStatus.IN_PROGRESS, ProcessStatus.PAUSED] },
            workOrder: {
              tenantId,
              status: {
                notIn: [
                  WorkOrderStatus.COMPLETED,
                  WorkOrderStatus.CANCELLED,
                  WorkOrderStatus.FAILED,
                ],
              },
            },
          },
          include: {
            workOrder: {
              select: {
                id: true,
                folioNumber: true,
                patient: true,
                status: true,
              },
            },
          },
          orderBy: [{ workOrder: { createdAt: 'desc' } }, { sequence: 'asc' }],
        });

        if (blockingProcesses.length > 0) {
          const grouped = new Map<
            string,
            {
              id: string;
              folioNumber: string;
              patient: string | null;
              workOrderStatus: WorkOrderStatus;
              processes: Array<{ id: string; processName: string; status: ProcessStatus; sequence: number }>;
            }
          >();
          for (const proc of blockingProcesses) {
            const entry = grouped.get(proc.workOrderId);
            const procSummary = {
              id: proc.id,
              processName: proc.processName,
              status: proc.status,
              sequence: proc.sequence,
            };
            if (entry) {
              entry.processes.push(procSummary);
            } else {
              grouped.set(proc.workOrderId, {
                id: proc.workOrder.id,
                folioNumber: proc.workOrder.folioNumber,
                patient: proc.workOrder.patient,
                workOrderStatus: proc.workOrder.status,
                processes: [procSummary],
              });
            }
          }
          const blockingWorkOrders = Array.from(grouped.values());
          const foliosText = blockingWorkOrders
            .slice(0, 5)
            .map((wo) => `${wo.folioNumber} (${wo.processes.map((p) => `${p.processName}: ${p.status}`).join(', ')})`)
            .join('; ');
          const extraCount = blockingWorkOrders.length > 5 ? ` (+${blockingWorkOrders.length - 5} more)` : '';

          throw new BadRequestException({
            code: 'TECHNICIAN_HAS_ACTIVE_WORK_ORDERS',
            message: `Cannot deactivate technician '${technician.name}' because they have ${blockingProcesses.length} In Progress or Paused process step(s) across ${blockingWorkOrders.length} active Work Order(s): ${foliosText}${extraCount}.`,
            blockingWorkOrders,
            blockingProcessCount: blockingProcesses.length,
          });
        }

        // Resolve active replacement default technician
        let replacementTech: { id: string; name: string; email: string } | null = null;
        if (resolvedDefaultId && resolvedDefaultId !== technicianId) {
          replacementTech = await tx.user.findFirst({
            where: {
              id: resolvedDefaultId,
              status: UserStatus.ACTIVE,
              memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
            },
            select: { id: true, name: true, email: true },
          });
        }

        const [templatesToReassign, stepsToReassign] = await Promise.all([
          tx.process.findMany({
            where: {
              tenantId,
              branchId,
              defaultTechnicianId: technicianId,
            },
            select: { id: true, name: true },
          }),
          tx.workOrderProcess.findMany({
            where: {
              technicianId,
              status: ProcessStatus.NOT_STARTED,
              workOrder: {
                tenantId,
                status: {
                  notIn: [
                    WorkOrderStatus.COMPLETED,
                    WorkOrderStatus.CANCELLED,
                    WorkOrderStatus.FAILED,
                  ],
                },
              },
            },
            include: {
              workOrder: {
                select: {
                  id: true,
                  folioNumber: true,
                  patient: true,
                  status: true,
                },
              },
            },
            orderBy: [{ workOrderId: 'asc' }, { sequence: 'asc' }],
          }),
        ]);

        if (!replacementTech && (templatesToReassign.length > 0 || stepsToReassign.length > 0)) {
          throw new BadRequestException(
            'Cannot deactivate technician because there is no active branch default technician to take over assigned processes.',
          );
        }

        // Deactivate User, TenantMembership, and revoke active RefreshTokens
        const updatedUser = await tx.user.update({
          where: { id: technicianId },
          data: {
            ...dataToUpdate,
            status: UserStatus.INACTIVE,
          },
        });

        await tx.tenantMembership.updateMany({
          where: { userId: technicianId, tenantId },
          data: { status: UserStatus.INACTIVE },
        });

        await tx.refreshToken.updateMany({
          where: { userId: technicianId, revoked: false },
          data: { revoked: true },
        });

        // Clean up unread notifications for the deactivated technician in LAB
        await tx.notification.deleteMany({
          where: {
            userId: technicianId,
            tenantId,
            moduleKey: 'LAB',
            readAt: null,
          },
        });

        // Reassign process templates to branch default technician
        if (templatesToReassign.length > 0 && replacementTech) {
          await tx.process.updateMany({
            where: {
              id: { in: templatesToReassign.map((t) => t.id) },
            },
            data: { defaultTechnicianId: replacementTech.id },
          });
        }

        // Reassign all NOT_STARTED WorkOrderProcess steps (preserving COMPLETED / FAILED / CANCELLED history)
        let readyReassignedFolios: string[] = [];
        if (stepsToReassign.length > 0 && replacementTech) {
          await tx.workOrderProcess.updateMany({
            where: {
              id: { in: stepsToReassign.map((s) => s.id) },
            },
            data: { technicianId: replacementTech.id },
          });

          await tx.processActivityLog.createMany({
            data: stepsToReassign.map((step) => ({
              workOrderProcessId: step.id,
              userId: actor.id,
              action: 'TECHNICIAN_REASSIGNED',
              notes: `Technician reassigned from ${technician.name} to ${replacementTech!.name} due to technician deactivation.`,
            })),
          });

          // Identify affected Work Orders where one of the transferred steps is immediately ready to execute
          const affectedWoIds = Array.from(new Set(stepsToReassign.map((s) => s.workOrderId)));
          const allStepsForAffectedWos = await tx.workOrderProcess.findMany({
            where: { workOrderId: { in: affectedWoIds } },
            select: { id: true, workOrderId: true, sequence: true, status: true, technicianId: true, reworkActive: true },
            orderBy: { sequence: 'asc' },
          });

          const readyWoSet = new Set<string>();
          for (const step of stepsToReassign) {
            const siblingSteps = allStepsForAffectedWos.filter((s) => s.workOrderId === step.workOrderId);
            const blockingPrior = siblingSteps.some(
              (s) => s.sequence < step.sequence && s.status !== ProcessStatus.COMPLETED,
            );
            if (!blockingPrior || step.reworkActive) {
              readyWoSet.add(step.workOrder.folioNumber);
            }
          }
          readyReassignedFolios = Array.from(readyWoSet);
        }

        const uniqueFolios = Array.from(new Set(stepsToReassign.map((s) => s.workOrder.folioNumber)));

        await tx.auditLog.create({
          data: {
            tenantId,
            branchId,
            userId: actor.id,
            action: 'DEACTIVATE_LAB_TECHNICIAN',
            resourceType: 'USER',
            resourceId: technicianId,
            moduleKey: 'LAB',
            oldValues: {
              name: technician.name,
              phone: technician.phone,
              status: currentEffectiveStatus,
            },
            newValues: {
              name: updatedUser.name,
              phone: updatedUser.phone,
              status: UserStatus.INACTIVE,
              replacementTechnicianId: replacementTech?.id || null,
              replacementTechnicianName: replacementTech?.name || null,
              reassignedTemplateCount: templatesToReassign.length,
              reassignedStepCount: stepsToReassign.length,
              reassignedWorkOrderFolios: uniqueFolios,
            },
          },
        });

        return {
          updatedUser,
          replacementTech,
          reassignedTemplateCount: templatesToReassign.length,
          reassignedStepCount: stepsToReassign.length,
          reassignedFolios: uniqueFolios,
          readyReassignedFolios,
        };
      });

      // Notify replacement default technician & tenant listeners after transaction commits
      if (
        deactivationResult.replacementTech &&
        (deactivationResult.reassignedStepCount > 0 || deactivationResult.reassignedTemplateCount > 0)
      ) {
        try {
          const foliosPreview =
            deactivationResult.readyReassignedFolios.length > 0
              ? deactivationResult.readyReassignedFolios.slice(0, 4).join(', ')
              : deactivationResult.reassignedFolios.slice(0, 4).join(', ');
          const extraSuffix =
            deactivationResult.reassignedFolios.length > 4
              ? ` (+${deactivationResult.reassignedFolios.length - 4})`
              : '';

          await this.notificationsService.create({
            tenantId,
            userId: deactivationResult.replacementTech.id,
            moduleKey: 'LAB',
            type: 'WORK_ORDER',
            title: 'Work Order Steps Reassigned to Branch Default',
            body:
              deactivationResult.reassignedStepCount > 0
                ? `${deactivationResult.reassignedStepCount} process step(s) from deactivated technician ${technician.name} (${foliosPreview}${extraSuffix}) and ${deactivationResult.reassignedTemplateCount} process template(s) have been assigned to you as the branch default technician.`
                : `${deactivationResult.reassignedTemplateCount} process template(s) from deactivated technician ${technician.name} have been assigned to you as the branch default technician.`,
            data: {
              deactivatedTechnicianId: technicianId,
              deactivatedTechnicianName: technician.name,
              reassignedStepCount: deactivationResult.reassignedStepCount,
              reassignedTemplateCount: deactivationResult.reassignedTemplateCount,
              folios: deactivationResult.reassignedFolios,
            },
          });
        } catch (notifErr) {
          this.logger.warn(`Failed to dispatch deactivation reassignment notification: ${notifErr.message}`);
        }
      }

      try {
        this.notificationsGateway.sendToTenant(tenantId, 'lab:technician-deactivated', {
          technicianId,
          branchId,
          replacementTechnicianId: deactivationResult.replacementTech?.id || null,
        });
      } catch {
        // Non-fatal socket dispatch error
      }

      return {
        id: deactivationResult.updatedUser.id,
        email: deactivationResult.updatedUser.email,
        name: deactivationResult.updatedUser.name,
        phone: deactivationResult.updatedUser.phone,
        status: deactivationResult.updatedUser.status,
        isDefaultTechnician: false,
        reassignedStepCount: deactivationResult.reassignedStepCount,
        reassignedTemplateCount: deactivationResult.reassignedTemplateCount,
        replacementTechnician: deactivationResult.replacementTech,
        message: 'Lab Technician deactivated and pending assignments transferred successfully',
      };
    }

    // Standard profile update, reactivation, and/or default-technician switch
    const updateTxResult = await this.prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: technicianId },
        data: dataToUpdate,
      });

      if (isActivating) {
        await tx.tenantMembership.updateMany({
          where: { userId: technicianId, tenantId },
          data: { status: UserStatus.ACTIVE },
        });
      }

      let resolvedDefaultId = branch?.defaultTechnicianId || null;
      if (branchId) {
        if (dto.isDefaultTechnician === true) {
          if ((updatedUser.status as UserStatus) !== UserStatus.ACTIVE) {
            throw new BadRequestException(
              'Only active technicians can be assigned as the branch default technician.',
            );
          }
          await tx.branch.update({
            where: { id: branchId },
            data: { defaultTechnicianId: technicianId },
          });
          resolvedDefaultId = technicianId;
        } else if (isActivating) {
          resolvedDefaultId = await this.ensureBranchDefaultTechnician(tx, tenantId, branchId);
        }
      }

      await tx.auditLog.create({
        data: {
          tenantId,
          branchId,
          userId: actor.id,
          action: isActivating ? 'ACTIVATE_LAB_TECHNICIAN' : 'UPDATE_LAB_TECHNICIAN',
          resourceType: 'USER',
          resourceId: technicianId,
          moduleKey: 'LAB',
          oldValues: {
            name: technician.name,
            phone: technician.phone,
            status: currentEffectiveStatus,
            isDefaultTechnician: branch?.defaultTechnicianId === technicianId,
          },
          newValues: {
            ...dataToUpdate,
            isDefaultTechnician: Boolean(resolvedDefaultId && resolvedDefaultId === technicianId),
          },
        },
      });

      return {
        updatedUser,
        isDefaultTechnician: Boolean(resolvedDefaultId && resolvedDefaultId === technicianId),
      };
    });

    return {
      id: updateTxResult.updatedUser.id,
      email: updateTxResult.updatedUser.email,
      name: updateTxResult.updatedUser.name,
      phone: updateTxResult.updatedUser.phone,
      status: updateTxResult.updatedUser.status,
      isDefaultTechnician: updateTxResult.isDefaultTechnician,
      message: 'Lab Technician updated successfully',
    };
  }

  /**
   * Delete / remove a Lab Technician from tenant organization.
   * Enforces: Tenant Admin only, blocks removal if active IN_PROGRESS/PAUSED WOs exist
   * or if technician is the branch default while other active technicians exist.
   */
  async deleteLabTechnician(
    technicianId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required');
    }

    // Enforce Tenant Admin authorization
    await this.assertTenantAdmin(actor, tenantId);

    const user = await this.prisma.user.findFirst({
      where: {
        id: technicianId,
        memberships: { some: { tenantId } },
      },
    });

    if (!user) {
      throw new NotFoundException('Lab Technician not found in this organization');
    }

    await this.prisma.$transaction(async (tx) => {
      // 1. Check active IN_PROGRESS / PAUSED Work Order processes
      const blockingProcess = await tx.workOrderProcess.findFirst({
        where: {
          technicianId,
          status: { in: [ProcessStatus.IN_PROGRESS, ProcessStatus.PAUSED] },
          workOrder: {
            tenantId,
            status: {
              notIn: [
                WorkOrderStatus.COMPLETED,
                WorkOrderStatus.CANCELLED,
                WorkOrderStatus.FAILED,
              ],
            },
          },
        },
        include: {
          workOrder: { select: { folioNumber: true } },
        },
      });

      if (blockingProcess) {
        throw new BadRequestException(
          `Cannot delete technician '${user.name}' because they have an active/paused process on Work Order ${blockingProcess.workOrder.folioNumber}.`,
        );
      }

      // 2. Check branch default technician lock
      const defaultBranches = await tx.branch.findMany({
        where: { tenantId, moduleKey: 'LAB', defaultTechnicianId: technicianId },
        select: { id: true, name: true },
      });

      for (const b of defaultBranches) {
        const otherActiveTech = await tx.userRole.findFirst({
          where: {
            tenantId,
            branchId: b.id,
            userId: { not: technicianId },
            role: { slug: 'lab-technician' },
            user: {
              status: UserStatus.ACTIVE,
              memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
            },
          },
        });

        if (otherActiveTech) {
          throw new BadRequestException(
            `Cannot remove '${user.name}' because they are the default technician for branch '${b.name}'. Please assign another active technician as default first.`,
          );
        }

        // Clear defaultTechnicianId only when no other active technician exists in that branch
        await tx.branch.update({
          where: { id: b.id },
          data: { defaultTechnicianId: null },
        });
      }

      // 3. Reassign any pending NOT_STARTED steps & Process templates to the branch default if available
      const tenantBranches = await tx.branch.findMany({
        where: { tenantId, moduleKey: 'LAB' },
        select: { id: true, defaultTechnicianId: true },
      });
      const branchIds = tenantBranches.map((b) => b.id);

      for (const b of tenantBranches) {
        const replacementId =
          b.defaultTechnicianId && b.defaultTechnicianId !== technicianId
            ? b.defaultTechnicianId
            : null;
        await tx.process.updateMany({
          where: { tenantId, branchId: b.id, defaultTechnicianId: technicianId },
          data: { defaultTechnicianId: replacementId },
        });
        await tx.workOrderProcess.updateMany({
          where: {
            technicianId,
            status: ProcessStatus.NOT_STARTED,
            workOrder: {
              tenantId,
              branchId: b.id,
              status: {
                notIn: [
                  WorkOrderStatus.COMPLETED,
                  WorkOrderStatus.CANCELLED,
                  WorkOrderStatus.FAILED,
                ],
              },
            },
          },
          data: { technicianId: replacementId },
        });
      }

      // Revoke active refresh tokens
      await tx.refreshToken.updateMany({
        where: { userId: technicianId, revoked: false },
        data: { revoked: true },
      });

      // Remove membership in this tenant
      await tx.tenantMembership.deleteMany({
        where: { userId: technicianId, tenantId },
      });

      // Remove roles in this tenant
      await tx.userRole.deleteMany({
        where: { userId: technicianId, tenantId },
      });

      // Remove branch links in this tenant for LAB
      await tx.userBranch.deleteMany({
        where: { userId: technicianId, branchId: { in: branchIds } },
      });

      // Remove module access for this tenant for LAB
      await tx.userModuleAccess.deleteMany({
        where: { userId: technicianId, tenantId, moduleKey: 'LAB' },
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: actor.id,
          action: 'DELETE_LAB_TECHNICIAN',
          resourceType: 'USER',
          resourceId: technicianId,
          moduleKey: 'LAB',
          oldValues: { email: user.email, name: user.name },
        },
      });
    });

    return { success: true, message: `Lab Technician '${user.name}' removed from organization` };
  }

  /**
   * Resend welcome / password setup email to Lab Technician
   */
  async resendTechnicianInvite(
    technicianId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required');
    }

    const user = await this.prisma.user.findFirst({
      where: {
        id: technicianId,
        memberships: { some: { tenantId } },
      },
    });

    if (!user) {
      throw new NotFoundException('Lab Technician not found');
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant organization not found');
    }

    const resetToken = await this.authService.generatePasswordResetToken(technicianId);
    const isSpanish = (user.locale || actor.locale || 'en').toLowerCase().startsWith('es');
    const roleDisplayName = isSpanish ? 'Técnico de Laboratorio' : 'Lab Technician';

    await this.mailService.sendWelcomeInvite(
      user.email,
      user.name,
      tenant.name,
      resetToken,
      user.locale || actor.locale || 'en',
      tenant.slug,
      roleDisplayName,
    );

    return {
      success: true,
      message: `Welcome invitation email resent successfully to ${user.email}`,
    };
  }
}
