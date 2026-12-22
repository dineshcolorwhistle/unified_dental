import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { BranchStatus, UserStatus } from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { ActiveRoleSessionContext } from '../../../shared/common/decorators/current-user.decorator';

export interface JwtPayload {
  sub: string;
  email: string;
  isSuperAdmin: boolean;
  tenantId?: string;
  branchId?: string;
  activeContext?: ActiveRoleSessionContext;
  purpose?: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET') || 'unified-dental-secure-jwt-secret-key-2026',
    });
  }

  async validate(payload: JwtPayload) {
    if (payload.purpose === 'ROLE_SELECT') {
      throw new UnauthorizedException('Role selection token cannot be used as a session token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        memberships: {
          include: {
            tenant: {
              include: {
                modules: { where: { isEnabled: true } },
              },
            },
          },
        },
        userBranches: {
          include: { branch: true },
        },
        userRoles: {
          include: {
            branch: true,
            role: {
              include: {
                rolePermissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
      },
    });

    if (!user || user.status === 'INACTIVE') {
      throw new UnauthorizedException('User account not found or inactive');
    }

    const tenantId = payload.tenantId;
    const branchId = payload.branchId;
    const activeContext = payload.activeContext;

    const activeMembership = tenantId
      ? user.memberships.find((m) => m.tenantId === tenantId)
      : undefined;

    const isTenantAdminMember = Boolean(
      activeMembership?.isOwner ||
        user.userRoles.some(
          (ur) =>
            ur.tenantId === tenantId &&
            ['tenant-admin', 'admin', 'administrator'].includes(ur.role.slug.toLowerCase()),
        ),
    );

    // Handle role- and branch-scoped Owner session
    if (activeContext?.mode === 'SCOPED_ROLE' && activeContext.userRoleId && tenantId) {
      if (user.isSuperAdmin || !activeMembership || activeMembership.status !== UserStatus.ACTIVE || !isTenantAdminMember) {
        throw new UnauthorizedException('Scoped role session is no longer authorized');
      }

      const selectedUserRole = user.userRoles.find(
        (ur) =>
          ur.id === activeContext.userRoleId &&
          ur.tenantId === tenantId &&
          ur.branchId &&
          ur.branch &&
          ur.branch.status === BranchStatus.ACTIVE,
      );

      if (!selectedUserRole || !selectedUserRole.branch) {
        throw new UnauthorizedException('Selected role or branch assignment is no longer active');
      }

      const resolvedModuleKey = ((selectedUserRole.branch as any).moduleKey ||
        selectedUserRole.role.moduleKey ||
        activeContext.moduleKey ||
        'CLINIC') as 'CLINIC' | 'LAB';

      const moduleEnabled = activeMembership.tenant.modules.some(
        (m) => m.moduleKey.toUpperCase() === resolvedModuleKey.toUpperCase() && m.isEnabled,
      );

      if (!moduleEnabled) {
        throw new UnauthorizedException(`Module ${resolvedModuleKey} is no longer enabled`);
      }

      const scopedPermissions = new Set<string>();
      for (const rp of selectedUserRole.role.rolePermissions) {
        scopedPermissions.add(rp.permission.key);
      }

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        isSuperAdmin: false,
        isActualOwner: true,
        isRoleScopedSession: true,
        activeUserRoleId: selectedUserRole.id,
        activeRoleSlug: selectedUserRole.role.slug,
        activeModuleKey: resolvedModuleKey,
        activeContext: {
          mode: 'SCOPED_ROLE' as const,
          userRoleId: selectedUserRole.id,
          roleSlug: selectedUserRole.role.slug,
          moduleKey: resolvedModuleKey,
          branchId: selectedUserRole.branch.id,
        },
        locale: user.locale,
        activeTenantId: tenantId,
        activeBranchId: selectedUserRole.branch.id,
        roles: [selectedUserRole.role.name],
        permissions: Array.from(scopedPermissions),
        memberships: user.memberships.map((m) => ({
          tenantId: m.tenantId,
          tenantName: m.tenant.name,
          tenantSlug: m.tenant.slug,
          // Mask isOwner during a scoped role session so legacy inline membership checks stay branch-scoped
          isOwner: m.tenantId === tenantId ? false : m.isOwner,
          status: m.status,
        })),
        branches: [
          {
            branchId: selectedUserRole.branch.id,
            branchName: selectedUserRole.branch.name,
            isDefault: true,
          },
        ],
      };
    }

    // Standard authentication & Owner unscoped path (100% unchanged RBAC behavior)
    const filteredRoles = user.userRoles.filter((ur) => {
      if (user.isSuperAdmin) return true;
      if (!tenantId) return true;
      if (ur.tenantId !== tenantId) return false;
      if (ur.branchId && branchId && ur.branchId !== branchId) return false;
      return true;
    });

    const permissionKeys = new Set<string>();
    const roleNames: string[] = [];

    if (user.isSuperAdmin) {
      permissionKeys.add('*');
    }

    for (const ur of filteredRoles) {
      roleNames.push(ur.role.name);
      for (const rp of ur.role.rolePermissions) {
        permissionKeys.add(rp.permission.key);
      }
    }

    const isOwner = user.memberships.some((m) => m.tenantId === tenantId && m.isOwner);
    if ((isOwner || user.isSuperAdmin) && !roleNames.some((r) => r.toLowerCase().includes('admin'))) {
      roleNames.unshift(user.isSuperAdmin && !tenantId ? 'Super Admin' : 'Tenant Admin');
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      isSuperAdmin: user.isSuperAdmin,
      isActualOwner: isOwner || isTenantAdminMember,
      isRoleScopedSession: false,
      activeContext: activeContext || (isTenantAdminMember ? { mode: 'OWNER' as const } : undefined),
      locale: user.locale,
      activeTenantId: tenantId,
      activeBranchId: branchId,
      roles: roleNames,
      permissions: Array.from(permissionKeys),
      memberships: user.memberships.map((m) => ({
        tenantId: m.tenantId,
        tenantName: m.tenant.name,
        tenantSlug: m.tenant.slug,
        isOwner: m.isOwner,
        status: m.status,
      })),
      branches: user.userBranches.map((ub) => ({
        branchId: ub.branchId,
        branchName: ub.branch.name,
        isDefault: ub.isDefault,
      })),
    };
  }
}
