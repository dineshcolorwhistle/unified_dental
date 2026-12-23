import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import {
  AssignOwnerRoleDto,
  AssignUserModulesDto,
  AssignUserRolesDto,
  CreateUserDto,
  UpdateUserDto,
} from './dto/users.dto';
import * as bcrypt from 'bcrypt';
import { BranchStatus, Prisma, UserStatus } from '@prisma/client';
import { AuthenticatedUser } from '../../shared/common/decorators/current-user.decorator';
import { resolveActorTenantAdmin } from '../../shared/common/utils/actor-scope.util';
import {
  assertTenantMemberQuotaAvailable,
  OWNER_ASSIGNABLE_ROLE_SLUGS,
  OwnerAssignableRoleSlug,
} from '../../shared/common/utils/tenant-member-usage.util';

const OWNER_DOCTOR_COLOR_PALETTE = [
  '#0EA5E9',
  '#10B981',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#F59E0B',
  '#14B8A6',
  '#F97316',
  '#06B6D4',
  '#84CC16',
  '#3B82F6',
  '#D946EF',
  '#E11D48',
  '#059669',
  '#7C3AED',
  '#D97706',
];

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllForTenant(tenantId: string, search?: string) {
    return this.prisma.user.findMany({
      where: {
        memberships: {
          some: { tenantId },
        },
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        memberships: {
          where: { tenantId },
        },
        userBranches: {
          where: { branch: { tenantId } },
          include: { branch: true },
        },
        moduleAccess: {
          where: { tenantId },
        },
        userRoles: {
          where: { tenantId },
          include: {
            role: true,
            branch: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findById(userId: string, tenantId?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        memberships: {
          where: tenantId ? { tenantId } : undefined,
          include: { tenant: true },
        },
        userBranches: {
          where: tenantId ? { branch: { tenantId } } : undefined,
          include: { branch: true },
        },
        moduleAccess: {
          where: tenantId ? { tenantId } : undefined,
        },
        userRoles: {
          where: tenantId ? { tenantId } : undefined,
          include: {
            role: true,
            branch: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    return user;
  }

  async create(dto: CreateUserDto, currentTenantId?: string, creatorUserId?: string) {
    const targetTenantId = dto.tenantId || currentTenantId;
    if (!targetTenantId) {
      throw new BadRequestException('Tenant ID is required to create a user');
    }

    const email = dto.email.toLowerCase().trim();
    const existing = await this.prisma.user.findUnique({ where: { email } });

    const passwordHash = await bcrypt.hash(dto.password || 'Welcome@123456', 10);

    return this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.findUnique({
        where: { id: targetTenantId },
        include: { plan: true },
      });

      if (!tenant) {
        throw new NotFoundException(`Tenant with ID ${targetTenantId} not found`);
      }

      await assertTenantMemberQuotaAvailable(
        tx,
        targetTenantId,
        1,
        `Organization has reached the maximum allowed limit of ${
          tenant.maxMembers !== null && tenant.maxMembers !== undefined
            ? Number(tenant.maxMembers)
            : tenant.plan?.memberCount !== null && tenant.plan?.memberCount !== undefined
            ? Number(tenant.plan.memberCount)
            : 10
        } team member(s) (including tenant admin). Please upgrade your subscription plan or contact administrator for a limit override.`,
      );

      let user = existing;
      if (!user) {
        user = await tx.user.create({
          data: {
            email,
            passwordHash,
            name: dto.name,
            phone: dto.phone,
            status: UserStatus.ACTIVE,
          },
        });
      }

      // Check if membership already exists in this tenant
      const existingMembership = await tx.tenantMembership.findUnique({
        where: {
          userId_tenantId: {
            userId: user.id,
            tenantId: targetTenantId,
          },
        },
      });

      if (existingMembership) {
        throw new ConflictException(`User ${email} is already a member of this organization`);
      }

      // Create membership
      await tx.tenantMembership.create({
        data: {
          userId: user.id,
          tenantId: targetTenantId,
          status: UserStatus.ACTIVE,
        },
      });

      // Assign Branch if provided or pick default
      let branchId = dto.branchId;
      if (!branchId) {
        const defaultBranch = await tx.branch.findFirst({
          where: { tenantId: targetTenantId, isDefault: true },
        });
        branchId = defaultBranch?.id;
      }

      if (branchId) {
        await tx.userBranch.create({
          data: {
            userId: user.id,
            branchId,
            isDefault: true,
          },
        });
      }

      // Assign Module Access
      let moduleKeys = dto.moduleKeys;
      if (!moduleKeys || moduleKeys.length === 0) {
        const tenantMods = await tx.tenantModule.findMany({
          where: { tenantId: targetTenantId, isEnabled: true },
          select: { moduleKey: true },
        });
        moduleKeys = tenantMods.map((tm) => tm.moduleKey);
      }

      for (const mod of moduleKeys) {
        await tx.userModuleAccess.create({
          data: {
            userId: user.id,
            tenantId: targetTenantId,
            moduleKey: mod,
            isActive: true,
          },
        });
      }

      // Assign Role if provided or default staff
      if (dto.roleId) {
        await tx.userRole.create({
          data: {
            userId: user.id,
            tenantId: targetTenantId,
            branchId: branchId || null,
            roleId: dto.roleId,
          },
        });
      } else {
        const staffRole = await tx.role.findFirst({ where: { slug: 'staff' } });
        if (staffRole) {
          await tx.userRole.create({
            data: {
              userId: user.id,
              tenantId: targetTenantId,
              branchId: branchId || null,
              roleId: staffRole.id,
            },
          });
        }
      }

      // Audit Log
      await tx.auditLog.create({
        data: {
          tenantId: targetTenantId,
          branchId,
          userId: creatorUserId,
          action: 'CREATE_USER',
          resourceType: 'USER',
          resourceId: user.id,
          newValues: { email, name: dto.name, roleId: dto.roleId },
        },
      });

      return user;
    });
  }

  async update(userId: string, dto: UpdateUserDto, currentTenantId?: string, actorId?: string) {
    if (dto.status === UserStatus.INACTIVE) {
      const labTechRole = await this.prisma.userRole.findFirst({
        where: {
          userId,
          ...(currentTenantId ? { tenantId: currentTenantId } : {}),
          role: { slug: 'lab-technician' },
        },
      });
      if (labTechRole) {
        throw new BadRequestException(
          'Lab technicians cannot be deactivated here. Please use the Lab Technicians page so default-technician protection, active Work Order validation, and assignment transfers are enforced.',
        );
      }
    }

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        name: dto.name,
        phone: dto.phone,
        status: dto.status,
        locale: dto.locale,
      },
    });

    if (currentTenantId) {
      await this.prisma.auditLog.create({
        data: {
          tenantId: currentTenantId,
          userId: actorId,
          action: 'UPDATE_USER',
          resourceType: 'USER',
          resourceId: userId,
          newValues: dto as any,
        },
      });
    }

    return user;
  }

  async assignRoles(dto: AssignUserRolesDto, actorId?: string) {
    const { userId, tenantId, branchId, roleIds } = dto;

    return this.prisma.$transaction(async (tx) => {
      // Remove existing roles for this tenant/branch
      await tx.userRole.deleteMany({
        where: {
          userId,
          tenantId,
          branchId: branchId || null,
        },
      });

      // Insert new roles
      for (const roleId of roleIds) {
        await tx.userRole.create({
          data: {
            userId,
            tenantId,
            branchId: branchId || null,
            roleId,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          tenantId,
          branchId,
          userId: actorId,
          action: 'ASSIGN_ROLES',
          resourceType: 'USER',
          resourceId: userId,
          newValues: { roleIds },
        },
      });

      return { success: true, count: roleIds.length };
    });
  }

  async assignModules(dto: AssignUserModulesDto, actorId?: string) {
    const { userId, tenantId, modules } = dto;

    for (const item of modules) {
      await this.prisma.userModuleAccess.upsert({
        where: {
          userId_tenantId_moduleKey: {
            userId,
            tenantId,
            moduleKey: item.moduleKey,
          },
        },
        update: { isActive: item.isActive },
        create: {
          userId,
          tenantId,
          moduleKey: item.moduleKey,
          isActive: item.isActive,
        },
      });
    }

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: actorId,
        action: 'UPDATE_USER_MODULE_ACCESS',
        resourceType: 'USER',
        resourceId: userId,
        newValues: { modules },
      },
    });

    return { success: true };
  }

  /**
   * Verify that the actor is a Tenant Administrator or Platform Super Admin
   */
  async assertTenantAdmin(actor: AuthenticatedUser, tenantId: string): Promise<void> {
    if (!actor) {
      throw new ForbiddenException('Authentication required');
    }

    const isAdmin = await resolveActorTenantAdmin(this.prisma, actor, tenantId);
    if (!isAdmin) {
      throw new ForbiddenException('Only Tenant Administrators can remove users from the organization.');
    }
  }

  /**
   * Enforce strict unscoped Tenant Owner / Tenant Admin eligibility for self-role management.
   * Rejects non-owners, platform super admins, and Owners currently inside a scoped role session.
   */
  private async assertStrictOwnerUnscoped(actor: AuthenticatedUser, tenantId?: string): Promise<string> {
    if (!actor || !tenantId) {
      throw new ForbiddenException('Active organization context is required.');
    }

    if (actor.isSuperAdmin || actor.isRoleScopedSession) {
      throw new ForbiddenException(
        'Multi-role assignment is only available when signed in directly as the Organization Owner.',
      );
    }

    const membership = await this.prisma.tenantMembership.findUnique({
      where: { userId_tenantId: { userId: actor.id, tenantId } },
      select: { isOwner: true, status: true },
    });

    if (!membership || membership.status === UserStatus.INACTIVE) {
      throw new ForbiddenException('Active organization membership is required.');
    }

    if (membership.isOwner) {
      return tenantId;
    }

    const tenantAdminRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: { in: ['tenant-admin', 'admin', 'administrator'] } },
      },
      select: { id: true },
    });

    if (!tenantAdminRole) {
      throw new ForbiddenException(
        'Only the Tenant Admin / Organization Owner role can manage multi-role assignments.',
      );
    }

    return tenantId;
  }

  private async ensureOwnerAssignableRole(
    tx: Prisma.TransactionClient,
    roleSlug: OwnerAssignableRoleSlug,
  ) {
    let role = await tx.role.findFirst({
      where: { slug: roleSlug },
    });

    if (!role) {
      if (roleSlug === 'clinic-admin') {
        role = await tx.role.create({
          data: {
            name: 'Clinic Admin',
            slug: 'clinic-admin',
            description: 'Administrator for Clinic operations, branch personnel, and clinical workflows',
            moduleKey: 'CLINIC',
            isSystem: true,
            tenantId: null,
          },
        });
      } else if (roleSlug === 'clinic-doctor') {
        role = await tx.role.create({
          data: {
            name: 'Clinic Doctor',
            slug: 'clinic-doctor',
            description: 'Attending dentist, surgeon, or specialist practitioner',
            moduleKey: 'CLINIC',
            isSystem: true,
            tenantId: null,
          },
        });
      } else {
        role = await tx.role.create({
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
    }

    return role;
  }

  private async resolveOwnerDoctorColorCode(
    tx: Prisma.TransactionClient,
    tenantId: string,
    existingUserColor?: string | null,
  ): Promise<string> {
    if (existingUserColor?.trim()) {
      return existingUserColor.trim().toUpperCase();
    }

    const existingUsers = await tx.user.findMany({
      where: {
        colorCode: { not: null },
        userBranches: { some: { branch: { tenantId, moduleKey: 'CLINIC' } } },
      },
      select: { colorCode: true },
    });

    const usedColors = new Set(
      existingUsers
        .map((u) => u.colorCode?.trim().toUpperCase())
        .filter((c): c is string => Boolean(c)),
    );

    return (
      OWNER_DOCTOR_COLOR_PALETTE.find((hex) => !usedColors.has(hex)) ||
      OWNER_DOCTOR_COLOR_PALETTE[0]
    );
  }

  /**
   * Retrieve Owner's assignable modules, active branches, available branch roles,
   * and current extra branch role assignments.
   */
  async getOwnerRoleAssignments(actor: AuthenticatedUser, tenantId?: string) {
    const validTenantId = await this.assertStrictOwnerUnscoped(actor, tenantId);

    const [enabledModules, branches, userRoles] = await Promise.all([
      this.prisma.tenantModule.findMany({
        where: { tenantId: validTenantId, isEnabled: true },
        select: { moduleKey: true },
      }),
      this.prisma.branch.findMany({
        where: { tenantId: validTenantId, status: BranchStatus.ACTIVE },
        select: {
          id: true,
          name: true,
          code: true,
          moduleKey: true,
          isDefault: true,
        },
        orderBy: [{ moduleKey: 'asc' }, { isDefault: 'desc' }, { name: 'asc' }],
      }),
      this.prisma.userRole.findMany({
        where: {
          userId: actor.id,
          tenantId: validTenantId,
          branchId: { not: null },
          role: { slug: { in: [...OWNER_ASSIGNABLE_ROLE_SLUGS] } },
        },
        include: {
          role: { select: { id: true, name: true, slug: true, moduleKey: true } },
          branch: { select: { id: true, name: true, code: true, moduleKey: true, status: true } },
        },
        orderBy: { id: 'asc' },
      }),
    ]);

    const enabledModuleKeys = enabledModules
      .map((m) => m.moduleKey.toUpperCase())
      .filter((k): k is 'CLINIC' | 'LAB' => k === 'CLINIC' || k === 'LAB');

    const availableRolesByModule: Record<'CLINIC' | 'LAB', Array<{ slug: string; name: string }>> = {
      CLINIC: enabledModuleKeys.includes('CLINIC')
        ? [
            { slug: 'clinic-admin', name: 'Clinic Admin' },
            { slug: 'clinic-doctor', name: 'Clinic Doctor' },
          ]
        : [],
      LAB: enabledModuleKeys.includes('LAB')
        ? [{ slug: 'lab-admin', name: 'Lab Admin' }]
        : [],
    };

    const assignments = userRoles
      .filter((ur) => ur.branch && ur.branch.status === BranchStatus.ACTIVE)
      .map((ur) => {
        const modKey = ((ur.branch as any).moduleKey || ur.role.moduleKey || 'CLINIC').toUpperCase() as
          | 'CLINIC'
          | 'LAB';
        const moduleLabel = modKey === 'CLINIC' ? 'Clinic' : 'Lab';
        return {
          id: ur.id,
          moduleKey: modKey,
          moduleLabel,
          branchId: ur.branch!.id,
          branchName: ur.branch!.name,
          branchCode: ur.branch!.code,
          roleId: ur.role.id,
          roleSlug: ur.role.slug,
          roleName: ur.role.name,
          displayLabel: `${moduleLabel} – ${ur.branch!.name} – ${ur.role.name}`,
        };
      });

    return {
      baseRole: {
        contextKey: 'OWNER',
        moduleLabel: 'Tenant',
        roleName: 'Owner',
        branchName: null,
        displayLabel: 'Tenant – Owner',
      },
      enabledModules: enabledModuleKeys,
      branches: branches.map((b) => ({
        id: b.id,
        name: b.name,
        code: b.code,
        moduleKey: ((b as any).moduleKey || 'CLINIC').toUpperCase() as 'CLINIC' | 'LAB',
        isDefault: b.isDefault,
      })),
      availableRolesByModule,
      assignments,
    };
  }

  /**
   * Assign an additional module/branch role to the authenticated Tenant Owner.
   * Preserves existing TenantMembership, passwordHash, and branch default admins.
   */
  async assignOwnerRole(
    actor: AuthenticatedUser,
    tenantId: string | undefined,
    dto: AssignOwnerRoleDto,
  ) {
    const validTenantId = await this.assertStrictOwnerUnscoped(actor, tenantId);
    const expectedModule = dto.roleSlug === 'lab-admin' ? 'LAB' : 'CLINIC';

    if (dto.moduleKey !== expectedModule) {
      throw new BadRequestException(
        `Role '${dto.roleSlug}' is not valid for the ${dto.moduleKey} module.`,
      );
    }

    const enabledModule = await this.prisma.tenantModule.findFirst({
      where: {
        tenantId: validTenantId,
        moduleKey: dto.moduleKey,
        isEnabled: true,
      },
    });
    if (!enabledModule) {
      throw new BadRequestException(
        `The ${dto.moduleKey} module is not enabled for this organization.`,
      );
    }

    const branch = await this.prisma.branch.findFirst({
      where: {
        id: dto.branchId,
        tenantId: validTenantId,
        moduleKey: dto.moduleKey,
        status: BranchStatus.ACTIVE,
      },
    });

    if (!branch) {
      throw new BadRequestException(
        `Selected branch was not found or is not an active ${dto.moduleKey} branch.`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const role = await this.ensureOwnerAssignableRole(tx, dto.roleSlug);

      const existingAssignment = await tx.userRole.findFirst({
        where: {
          userId: actor.id,
          tenantId: validTenantId,
          branchId: branch.id,
          roleId: role.id,
        },
      });

      if (existingAssignment) {
        throw new ConflictException(
          `You already hold the ${role.name} role for branch "${branch.name}".`,
        );
      }

      await assertTenantMemberQuotaAvailable(tx, validTenantId, 1);

      await tx.userModuleAccess.upsert({
        where: {
          userId_tenantId_moduleKey: {
            userId: actor.id,
            tenantId: validTenantId,
            moduleKey: dto.moduleKey,
          },
        },
        update: { isActive: true },
        create: {
          userId: actor.id,
          tenantId: validTenantId,
          moduleKey: dto.moduleKey,
          isActive: true,
        },
      });

      const existingUserBranch = await tx.userBranch.findUnique({
        where: {
          userId_branchId: {
            userId: actor.id,
            branchId: branch.id,
          },
        },
      });

      if (!existingUserBranch) {
        let isDefaultBranchRole = false;
        if (dto.roleSlug === 'clinic-admin' || dto.roleSlug === 'lab-admin') {
          const existingDefaultAdminCount = await tx.userBranch.count({
            where: {
              branchId: branch.id,
              isDefault: true,
              user: {
                userRoles: {
                  some: {
                    tenantId: validTenantId,
                    branchId: branch.id,
                    role: { slug: dto.roleSlug },
                  },
                },
              },
            },
          });
          isDefaultBranchRole = existingDefaultAdminCount === 0;
        }

        await tx.userBranch.create({
          data: {
            userId: actor.id,
            branchId: branch.id,
            isDefault: isDefaultBranchRole,
          },
        });
      }

      if (dto.roleSlug === 'clinic-doctor') {
        const ownerUser = await tx.user.findUnique({
          where: { id: actor.id },
          select: { id: true, name: true, email: true, phone: true, colorCode: true },
        });
        if (ownerUser) {
          const resolvedColor = await this.resolveOwnerDoctorColorCode(
            tx,
            validTenantId,
            ownerUser.colorCode,
          );
          if (!ownerUser.colorCode) {
            await tx.user.update({
              where: { id: ownerUser.id },
              data: { colorCode: resolvedColor },
            });
          }

          const existingDoctor = await tx.doctor.findFirst({
            where: {
              tenantId: validTenantId,
              moduleKey: 'CLINIC',
              email: { equals: ownerUser.email, mode: 'insensitive' },
            },
          });

          if (existingDoctor) {
            await tx.doctor.update({
              where: { id: existingDoctor.id },
              data: {
                branchId: branch.id,
                clinicName: branch.name,
                name: ownerUser.name,
                phone: ownerUser.phone,
                colorCode: existingDoctor.colorCode || resolvedColor,
                isActive: true,
              },
            });
          } else {
            await tx.doctor.create({
              data: {
                tenantId: validTenantId,
                branchId: branch.id,
                moduleKey: 'CLINIC',
                name: ownerUser.name,
                clinicName: branch.name,
                email: ownerUser.email.toLowerCase().trim(),
                phone: ownerUser.phone,
                colorCode: resolvedColor,
                type: 'LOCAL',
                isActive: true,
              },
            });
          }
        }
      }

      const createdUserRole = await tx.userRole.create({
        data: {
          userId: actor.id,
          tenantId: validTenantId,
          branchId: branch.id,
          roleId: role.id,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: validTenantId,
          branchId: branch.id,
          moduleKey: dto.moduleKey,
          userId: actor.id,
          action: 'ASSIGN_OWNER_ROLE',
          resourceType: 'USER_ROLE',
          resourceId: createdUserRole.id,
          newValues: {
            moduleKey: dto.moduleKey,
            branchId: branch.id,
            branchName: branch.name,
            roleSlug: dto.roleSlug,
            roleName: role.name,
          },
        },
      });

      const moduleLabel = dto.moduleKey === 'CLINIC' ? 'Clinic' : 'Lab';
      return {
        id: createdUserRole.id,
        moduleKey: dto.moduleKey,
        moduleLabel,
        branchId: branch.id,
        branchName: branch.name,
        branchCode: branch.code,
        roleId: role.id,
        roleSlug: role.slug,
        roleName: role.name,
        displayLabel: `${moduleLabel} – ${branch.name} – ${role.name}`,
      };
    });
  }

  /**
   * Remove an extra branch role assignment from the authenticated Tenant Owner.
   * Preserves TenantMembership.isOwner and the base Tenant Admin role.
   */
  async removeOwnerRole(
    actor: AuthenticatedUser,
    tenantId: string | undefined,
    userRoleId: string,
  ) {
    const validTenantId = await this.assertStrictOwnerUnscoped(actor, tenantId);

    const existing = await this.prisma.userRole.findFirst({
      where: {
        id: userRoleId,
        userId: actor.id,
        tenantId: validTenantId,
        branchId: { not: null },
        role: { slug: { in: [...OWNER_ASSIGNABLE_ROLE_SLUGS] } },
      },
      include: {
        role: true,
        branch: true,
        user: { select: { email: true } },
      },
    });

    if (!existing || !existing.branchId) {
      throw new NotFoundException('Owner role assignment not found.');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.userRole.delete({
        where: { id: existing.id },
      });

      const remainingBranchRoles = await tx.userRole.count({
        where: {
          userId: actor.id,
          tenantId: validTenantId,
          branchId: existing.branchId,
        },
      });

      if (remainingBranchRoles === 0) {
        await tx.userBranch.deleteMany({
          where: {
            userId: actor.id,
            branchId: existing.branchId,
          },
        });
      }

      if (existing.role.slug === 'clinic-doctor' && existing.user?.email) {
        const remainingDoctorRoles = await tx.userRole.count({
          where: {
            userId: actor.id,
            tenantId: validTenantId,
            role: { slug: 'clinic-doctor' },
          },
        });
        if (remainingDoctorRoles === 0) {
          await tx.doctor.updateMany({
            where: {
              tenantId: validTenantId,
              moduleKey: 'CLINIC',
              email: { equals: existing.user.email, mode: 'insensitive' },
            },
            data: { isActive: false },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          tenantId: validTenantId,
          branchId: existing.branchId,
          moduleKey: existing.branch?.moduleKey || existing.role.moduleKey,
          userId: actor.id,
          action: 'REMOVE_OWNER_ROLE',
          resourceType: 'USER_ROLE',
          resourceId: existing.id,
          oldValues: {
            branchId: existing.branchId,
            branchName: existing.branch?.name,
            roleSlug: existing.role.slug,
            roleName: existing.role.name,
          },
        },
      });

      return { success: true };
    });
  }

  /**
   * Remove a member from the active tenant organization.
   * Enforced strictly for Tenant Admin / Super Admin only.
   * Cannot remove the organization owner or yourself.
   */
  async removeMemberFromTenant(userId: string, tenantId: string, actor: AuthenticatedUser) {
    if (!tenantId) {
      throw new BadRequestException('Organization context (tenant ID) is required.');
    }

    await this.assertTenantAdmin(actor, tenantId);

    if (userId === actor.id) {
      throw new BadRequestException('You cannot remove yourself from the organization.');
    }

    const membership = await this.prisma.tenantMembership.findUnique({
      where: { userId_tenantId: { userId, tenantId } },
      include: { user: true },
    });

    if (!membership) {
      throw new NotFoundException(`User with ID '${userId}' is not a member of this organization.`);
    }

    if (membership.isOwner) {
      throw new BadRequestException('The organization owner / primary tenant administrator cannot be removed.');
    }

    const userRoles = await this.prisma.userRole.findMany({
      where: { userId, tenantId },
      include: { role: { select: { slug: true, name: true } } },
    });

    const protectedRoleSlugs = new Set([
      'lab-admin',
      'lab-technician',
      'clinic-admin',
      'clinic-staff',
    ]);
    const hasProtectedRole = userRoles.some(
      (ur) => ur.role?.slug && protectedRoleSlugs.has(ur.role.slug.toLowerCase()),
    );
    if (hasProtectedRole) {
      throw new ForbiddenException(
        'Users with Lab Admin, Lab Technician, Clinic Admin, or Clinic Staff roles cannot be deleted through the application.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // 1. Remove all roles in this tenant
      await tx.userRole.deleteMany({
        where: { userId, tenantId },
      });

      // 2. Remove branch links for branches belonging to this tenant
      const tenantBranches = await tx.branch.findMany({
        where: { tenantId },
        select: { id: true },
      });
      const branchIds = tenantBranches.map((b) => b.id);
      if (branchIds.length > 0) {
        await tx.userBranch.deleteMany({
          where: { userId, branchId: { in: branchIds } },
        });
      }

      // 3. Remove personal module accesses for this tenant
      await tx.userModuleAccess.deleteMany({
        where: { userId, tenantId },
      });

      // 4. Remove the TenantMembership record
      await tx.tenantMembership.delete({
        where: { userId_tenantId: { userId, tenantId } },
      });

      // 5. Audit Log
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: actor.id,
          action: 'REMOVE_MEMBER',
          resourceType: 'USER',
          resourceId: userId,
          oldValues: {
            email: membership.user?.email,
            name: membership.user?.name,
          },
        },
      });

      return {
        success: true,
        message: `User '${membership.user?.name || membership.user?.email}' has been removed from the organization.`,
      };
    });
  }
}
