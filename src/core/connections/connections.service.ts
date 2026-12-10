import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BranchStatus,
  ConnectionSide,
  LabClinicConnectionStatus,
  TenantStatus,
  UserStatus,
  WorkOrderStatus,
} from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthenticatedUser } from '../../shared/common/decorators/current-user.decorator';
import {
  buildTenantWebsiteUrl,
  extractTenantSlugFromUrl,
  generateUniquePartnerCode,
  normalizeWebsiteUrl,
} from './partner-code.util';

export type ConnectionScopeType = 'SAME_TENANT' | 'CROSS_TENANT';

export interface VerifiedTargetBranch {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  websiteUrl: string;
  branchId: string;
  branchName: string;
  branchCode: string | null;
  partnerCode: string;
  address: string | null;
  phone: string | null;
  isSameTenant: boolean;
  existingConnectionId: string | null;
  existingConnectionStatus: LabClinicConnectionStatus | null;
  opposingPending: boolean;
}

export interface PartnerLocalMetadata {
  localRecordId?: string;
  name?: string;
  websiteUrl?: string;
  address?: string | null;
  phone?: string | null;
  notes?: string | null;
}

@Injectable()
export class ConnectionsService implements OnModuleInit {
  private readonly logger = new Logger(ConnectionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /**
   * Idempotently backfill partnerCode on existing LAB and CLINIC branches.
   */
  async onModuleInit() {
    try {
      const branchesWithoutCode = await this.prisma.branch.findMany({
        where: {
          partnerCode: null,
          moduleKey: { in: ['LAB', 'CLINIC'] },
        },
        select: { id: true, moduleKey: true },
      });

      for (const branch of branchesWithoutCode) {
        const partnerCode = await generateUniquePartnerCode(this.prisma, branch.moduleKey);
        await this.prisma.branch.update({
          where: { id: branch.id },
          data: { partnerCode },
        });
      }

      if (branchesWithoutCode.length > 0) {
        this.logger.log(
          `Assigned unique partner codes to ${branchesWithoutCode.length} existing Lab/Clinic branch(es).`,
        );
      }
    } catch (err: any) {
      this.logger.warn(
        `Skipped partnerCode backfill on startup (ensure Prisma migration has run): ${err?.message || err}`,
      );
    }
  }

  private getBaseDomain(): string | undefined {
    return this.configService.get<string>('BASE_DOMAIN') || process.env.BASE_DOMAIN;
  }

  private getAppUrl(): string | undefined {
    return (
      this.configService.get<string>('FRONTEND_URL') ||
      this.configService.get<string>('APP_URL') ||
      process.env.FRONTEND_URL ||
      process.env.APP_URL
    );
  }

  /**
   * Parameterize module-local directory access without cross-module coupling.
   */
  private getDirectoryDescriptor(tx: any, side: ConnectionSide) {
    if (side === ConnectionSide.LAB) {
      return {
        delegate: tx.labClinic,
        modelName: 'labClinic' as const,
        moduleKey: 'LAB' as const,
        externalField: 'externalClinicId' as const,
        entityNoun: 'clinic',
      };
    }
    return {
      delegate: tx.clinicLab,
      modelName: 'clinicLab' as const,
      moduleKey: 'CLINIC' as const,
      externalField: 'externalLabId' as const,
      entityNoun: 'lab',
    };
  }

  /**
   * Check whether an actor holds Tenant Admin / Platform Super Admin privileges.
   */
  async isTenantAdminUser(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    if (actor.isSuperAdmin) return true;

    const isOwnerMem = (actor as any).memberships?.some(
      (m: any) => m.tenantId === tenantId && m.isOwner,
    );
    if (isOwnerMem) return true;

    const hasAdminRole = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase().replace(/_/g, '-');
      return (
        lower === 'tenant-admin' ||
        lower === 'admin' ||
        lower === 'administrator' ||
        lower.includes('tenant-admin') ||
        lower.includes('tenant administrator') ||
        lower.includes('tenant admin')
      );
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
   * Strictly restrict access to ONLY Lab Admin (for LAB) or ONLY Clinic Admin (for CLINIC).
   * Tenant Admins, Super Admins, Technicians, Clinic Doctors, and Clinic Staff are blocked.
   */
  async assertStrictBranchAdmin(
    actor: AuthenticatedUser,
    tenantId: string,
    side: ConnectionSide,
  ): Promise<string> {
    if (!tenantId) {
      throw new ForbiddenException('Active organization context is required.');
    }

    const isTenantAdmin = await this.isTenantAdminUser(actor, tenantId);
    if (isTenantAdmin) {
      throw new ForbiddenException(
        side === ConnectionSide.LAB
          ? 'Only Lab Administrators can manage Lab Clinics and connections.'
          : 'Only Clinic Administrators can manage Clinic Labs and connections.',
      );
    }

    const targetSlug = side === ConnectionSide.LAB ? 'lab-admin' : 'clinic-admin';
    const roleMatch = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: targetSlug },
      },
      include: { branch: true },
    });

    if (!roleMatch) {
      throw new ForbiddenException(
        side === ConnectionSide.LAB
          ? 'Only Lab Administrators can access Lab Clinics.'
          : 'Only Clinic Administrators can access Clinic Labs.',
      );
    }

    let resolvedBranchId = roleMatch.branchId || null;

    if (!resolvedBranchId) {
      const userBranch = await this.prisma.userBranch.findFirst({
        where: {
          userId: actor.id,
          branch: {
            tenantId,
            moduleKey: side,
            status: BranchStatus.ACTIVE,
          },
        },
        orderBy: [{ isDefault: 'desc' }],
        select: { branchId: true },
      });
      resolvedBranchId = userBranch?.branchId || null;
    }

    if (!resolvedBranchId) {
      throw new BadRequestException(
        side === ConnectionSide.LAB
          ? 'Your Lab Administrator account is not assigned to an active Dental Lab branch.'
          : 'Your Clinic Administrator account is not assigned to an active Dental Clinic branch.',
      );
    }

    const branch = await this.prisma.branch.findFirst({
      where: {
        id: resolvedBranchId,
        tenantId,
        moduleKey: side,
        status: BranchStatus.ACTIVE,
      },
      select: { id: true },
    });

    if (!branch) {
      throw new BadRequestException(
        side === ConnectionSide.LAB
          ? 'Your assigned Dental Lab branch is inactive or invalid.'
          : 'Your assigned Dental Clinic branch is inactive or invalid.',
      );
    }

    return branch.id;
  }

  /**
   * Find all active branch administrators (lab-admin or clinic-admin) for a target branch.
   */
  async findActiveBranchAdmins(
    tenantId: string,
    branchId: string,
    side: ConnectionSide,
  ): Promise<Array<{ id: string; name: string; email: string }>> {
    const roleSlug = side === ConnectionSide.LAB ? 'lab-admin' : 'clinic-admin';

    const roleHolders = await this.prisma.userRole.findMany({
      where: {
        tenantId,
        role: { slug: roleSlug },
        user: {
          status: UserStatus.ACTIVE,
          memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
        },
        OR: [
          { branchId },
          {
            branchId: null,
            user: {
              userBranches: {
                some: { branchId },
              },
            },
          },
        ],
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
    });

    const uniqueMap = new Map<string, { id: string; name: string; email: string }>();
    for (const ur of roleHolders) {
      if (ur.user && !uniqueMap.has(ur.user.id)) {
        uniqueMap.set(ur.user.id, ur.user);
      }
    }

    if (uniqueMap.size === 0) {
      const userBranchHolders = await this.prisma.userBranch.findMany({
        where: {
          branchId,
          user: {
            status: UserStatus.ACTIVE,
            memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
            userRoles: {
              some: {
                tenantId,
                role: { slug: roleSlug },
              },
            },
          },
        },
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      });
      for (const ub of userBranchHolders) {
        if (ub.user && !uniqueMap.has(ub.user.id)) {
          uniqueMap.set(ub.user.id, ub.user);
        }
      }
    }

    return Array.from(uniqueMap.values());
  }

  /**
   * Return the current branch's shareable partner code and subdomain URL.
   */
  async getBranchPartnerInfo(tenantId: string, branchId: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, tenantId },
      include: {
        tenant: { select: { id: true, name: true, slug: true } },
      },
    });

    if (!branch) {
      throw new NotFoundException('Active branch not found.');
    }

    let partnerCode = branch.partnerCode;
    if (!partnerCode) {
      partnerCode = await generateUniquePartnerCode(this.prisma, branch.moduleKey);
      await this.prisma.branch.update({
        where: { id: branch.id },
        data: { partnerCode },
      });
    }

    return {
      branchId: branch.id,
      branchName: branch.name,
      branchCode: branch.code,
      moduleKey: branch.moduleKey,
      partnerCode,
      tenantId: branch.tenant.id,
      tenantName: branch.tenant.name,
      tenantSlug: branch.tenant.slug,
      websiteUrl: buildTenantWebsiteUrl(branch.tenant.slug, this.getBaseDomain(), this.getAppUrl()),
    };
  }

  /**
   * List active opposite-module branches inside the same organization for Same-Tenant connections.
   */
  async getSameTenantOppositeBranches(
    tenantId: string,
    sourceBranchId: string,
    sourceSide: ConnectionSide,
  ) {
    const oppositeSide =
      sourceSide === ConnectionSide.LAB ? ConnectionSide.CLINIC : ConnectionSide.LAB;

    const enabledModules = await this.prisma.tenantModule.findMany({
      where: { tenantId, isEnabled: true, moduleKey: { in: ['LAB', 'CLINIC'] } },
      select: { moduleKey: true },
    });

    const isCombinedTenant =
      enabledModules.some((m) => m.moduleKey === 'LAB') &&
      enabledModules.some((m) => m.moduleKey === 'CLINIC');

    if (!isCombinedTenant) {
      return { isCombinedTenant: false, branches: [] };
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, name: true, slug: true },
    });

    const candidateBranches = await this.prisma.branch.findMany({
      where: {
        tenantId,
        moduleKey: oppositeSide,
        status: BranchStatus.ACTIVE,
        id: { not: sourceBranchId },
      },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });

    const existingConnections = await this.prisma.labClinicConnection.findMany({
      where:
        sourceSide === ConnectionSide.LAB
          ? { labBranchId: sourceBranchId }
          : { clinicBranchId: sourceBranchId },
      select: {
        id: true,
        labBranchId: true,
        clinicBranchId: true,
        status: true,
        initiatedBySide: true,
      },
    });

    const connByOppositeBranchId = new Map<string, (typeof existingConnections)[number]>();
    for (const c of existingConnections) {
      const oppId = sourceSide === ConnectionSide.LAB ? c.clinicBranchId : c.labBranchId;
      connByOppositeBranchId.set(oppId, c);
    }

    const websiteUrl = tenant
      ? buildTenantWebsiteUrl(tenant.slug, this.getBaseDomain(), this.getAppUrl())
      : '';

    const results = [];
    for (const b of candidateBranches) {
      let partnerCode = b.partnerCode;
      if (!partnerCode) {
        partnerCode = await generateUniquePartnerCode(this.prisma, b.moduleKey);
        await this.prisma.branch.update({
          where: { id: b.id },
          data: { partnerCode },
        });
      }
      const admins = await this.findActiveBranchAdmins(tenantId, b.id, oppositeSide);
      const existingConn = connByOppositeBranchId.get(b.id);

      results.push({
        branchId: b.id,
        name: b.name,
        code: b.code,
        partnerCode,
        address: b.address,
        phone: b.phone,
        websiteUrl,
        hasActiveAdmin: admins.length > 0,
        existingConnectionId: existingConn?.id || null,
        existingConnectionStatus: existingConn?.status || null,
        opposingPending: Boolean(
          existingConn &&
            existingConn.status === LabClinicConnectionStatus.PENDING &&
            existingConn.initiatedBySide !== sourceSide,
        ),
      });
    }

    return { isCombinedTenant: true, branches: results };
  }

  /**
   * Resolve and validate a target branch (Same-Tenant picker OR Cross-Tenant Website URL + Partner Branch Code).
   * Strictly enforces LAB <-> CLINIC only and requires at least one active target branch admin.
   */
  async resolveTargetBranch(params: {
    sourceSide: ConnectionSide;
    sourceTenantId: string;
    sourceBranchId: string;
    connectionScope: ConnectionScopeType;
    targetBranchId?: string;
    websiteUrl?: string;
    partnerCode?: string;
  }): Promise<VerifiedTargetBranch> {
    const oppositeSide =
      params.sourceSide === ConnectionSide.LAB ? ConnectionSide.CLINIC : ConnectionSide.LAB;

    let targetBranch: any = null;
    let targetTenant: any = null;

    if (params.connectionScope === 'SAME_TENANT') {
      if (!params.targetBranchId) {
        throw new BadRequestException('Please select a branch from your organization.');
      }

      const enabledMods = await this.prisma.tenantModule.findMany({
        where: {
          tenantId: params.sourceTenantId,
          isEnabled: true,
          moduleKey: { in: ['LAB', 'CLINIC'] },
        },
      });
      if (enabledMods.length < 2) {
        throw new BadRequestException(
          'Your organization must have both Clinic and Dental Lab modules enabled for internal connections.',
        );
      }

      targetBranch = await this.prisma.branch.findFirst({
        where: {
          id: params.targetBranchId,
          tenantId: params.sourceTenantId,
          status: BranchStatus.ACTIVE,
        },
        include: { tenant: true },
      });

      if (!targetBranch) {
        throw new NotFoundException('Selected organization branch was not found or is inactive.');
      }

      if (targetBranch.id === params.sourceBranchId) {
        throw new BadRequestException('A branch cannot connect with itself.');
      }

      if (targetBranch.moduleKey !== oppositeSide) {
        throw new BadRequestException(
          'Lab-to-Lab and Clinic-to-Clinic connections are prohibited. You can only connect a Dental Lab with a Dental Clinic.',
        );
      }

      targetTenant = targetBranch.tenant;
    } else {
      if (!params.websiteUrl?.trim()) {
        throw new BadRequestException('Partner website / portal URL is required to connect.');
      }
      if (!params.partnerCode?.trim()) {
        throw new BadRequestException('Partner Branch Code is required to connect.');
      }

      const normalizedUrl = normalizeWebsiteUrl(params.websiteUrl);
      const slug = extractTenantSlugFromUrl(normalizedUrl, this.getBaseDomain());
      if (!slug) {
        throw new BadRequestException(
          'Could not identify a valid organization subdomain from the provided Website URL.',
        );
      }

      const normalizedCode = params.partnerCode.trim().toUpperCase();

      targetTenant = await this.prisma.tenant.findUnique({
        where: { slug },
        include: {
          modules: { where: { isEnabled: true } },
        },
      });

      if (!targetTenant || targetTenant.status !== TenantStatus.ACTIVE) {
        throw new NotFoundException(
          `No active organization matching portal URL "${normalizedUrl}" was found.`,
        );
      }

      targetBranch = await this.prisma.branch.findUnique({
        where: { partnerCode: normalizedCode },
      });

      if (!targetBranch || targetBranch.status !== BranchStatus.ACTIVE) {
        throw new NotFoundException(
          `No active branch matching Partner Code "${normalizedCode}" was found.`,
        );
      }

      if (targetBranch.tenantId !== targetTenant.id) {
        throw new BadRequestException(
          'The provided Partner Branch Code does not belong to the organization at this Website URL.',
        );
      }

      if (targetBranch.id === params.sourceBranchId) {
        throw new BadRequestException('A branch cannot connect with itself.');
      }

      if (targetBranch.moduleKey !== oppositeSide) {
        throw new BadRequestException(
          'Lab-to-Lab and Clinic-to-Clinic connections are prohibited. You can only connect a Dental Lab with a Dental Clinic.',
        );
      }

      const targetHasModule = targetTenant.modules.some((m: any) => m.moduleKey === oppositeSide);
      if (!targetHasModule) {
        throw new BadRequestException(
          oppositeSide === ConnectionSide.CLINIC
            ? 'The target organization does not have the Dental Clinic module enabled.'
            : 'The target organization does not have the Dental Lab module enabled.',
        );
      }
    }

    const targetAdmins = await this.findActiveBranchAdmins(
      targetTenant.id,
      targetBranch.id,
      oppositeSide,
    );
    if (targetAdmins.length === 0) {
      throw new BadRequestException(
        oppositeSide === ConnectionSide.CLINIC
          ? `Clinic branch "${targetBranch.name}" does not have an active Clinic Administrator assigned to review connection requests.`
          : `Lab branch "${targetBranch.name}" does not have an active Lab Administrator assigned to review connection requests.`,
      );
    }

    let partnerCode = targetBranch.partnerCode;
    if (!partnerCode) {
      partnerCode = await generateUniquePartnerCode(this.prisma, targetBranch.moduleKey);
      await this.prisma.branch.update({
        where: { id: targetBranch.id },
        data: { partnerCode },
      });
    }

    const labBranchId =
      params.sourceSide === ConnectionSide.LAB ? params.sourceBranchId : targetBranch.id;
    const clinicBranchId =
      params.sourceSide === ConnectionSide.CLINIC ? params.sourceBranchId : targetBranch.id;

    const existingConnection = await this.prisma.labClinicConnection.findUnique({
      where: { labBranchId_clinicBranchId: { labBranchId, clinicBranchId } },
      select: { id: true, status: true, initiatedBySide: true },
    });

    return {
      tenantId: targetTenant.id,
      tenantName: targetTenant.name,
      tenantSlug: targetTenant.slug,
      websiteUrl: buildTenantWebsiteUrl(targetTenant.slug, this.getBaseDomain(), this.getAppUrl()),
      branchId: targetBranch.id,
      branchName: targetBranch.name,
      branchCode: targetBranch.code,
      partnerCode,
      address: targetBranch.address || null,
      phone: targetBranch.phone || null,
      isSameTenant: targetTenant.id === params.sourceTenantId,
      existingConnectionId: existingConnection?.id || null,
      existingConnectionStatus: existingConnection?.status || null,
      opposingPending: Boolean(
        existingConnection &&
          existingConnection.status === LabClinicConnectionStatus.PENDING &&
          existingConnection.initiatedBySide !== params.sourceSide,
      ),
    };
  }

  /**
   * List incoming PENDING connection requests targeting the actor's branch.
   */
  async getIncomingRequests(
    side: ConnectionSide,
    tenantId: string,
    branchId: string,
    query: { search?: string; page?: number; limit?: number },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const baseWhere: any = {
      status: LabClinicConnectionStatus.PENDING,
      initiatedBySide: side === ConnectionSide.LAB ? ConnectionSide.CLINIC : ConnectionSide.LAB,
      ...(side === ConnectionSide.LAB
        ? { labTenantId: tenantId, labBranchId: branchId }
        : { clinicTenantId: tenantId, clinicBranchId: branchId }),
    };

    if (query.search && query.search.trim()) {
      const q = query.search.trim();
      const partnerPrefix = side === ConnectionSide.LAB ? 'clinic' : 'lab';
      baseWhere.OR = [
        { [`${partnerPrefix}Tenant`]: { name: { contains: q, mode: 'insensitive' } } },
        { [`${partnerPrefix}Branch`]: { name: { contains: q, mode: 'insensitive' } } },
        { [`${partnerPrefix}Branch`]: { partnerCode: { contains: q, mode: 'insensitive' } } },
        { initiatedBy: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [total, rows] = await Promise.all([
      this.prisma.labClinicConnection.count({ where: baseWhere }),
      this.prisma.labClinicConnection.findMany({
        where: baseWhere,
        include: {
          labTenant: { select: { id: true, name: true, slug: true } },
          labBranch: {
            select: {
              id: true,
              name: true,
              code: true,
              partnerCode: true,
              address: true,
              phone: true,
            },
          },
          clinicTenant: { select: { id: true, name: true, slug: true } },
          clinicBranch: {
            select: {
              id: true,
              name: true,
              code: true,
              partnerCode: true,
              address: true,
              phone: true,
            },
          },
          initiatedBy: { select: { id: true, name: true } },
        },
        orderBy: { requestedAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    const items = rows.map((conn) => {
      const partnerTenant = side === ConnectionSide.LAB ? conn.clinicTenant : conn.labTenant;
      const partnerBranch = side === ConnectionSide.LAB ? conn.clinicBranch : conn.labBranch;
      return {
        connectionId: conn.id,
        status: conn.status,
        initiatedBySide: conn.initiatedBySide,
        isSameTenant: conn.isSameTenant,
        requestedAt: conn.requestedAt,
        initiatedByName: conn.initiatedBy?.name || 'Admin',
        partnerTenantId: partnerTenant.id,
        partnerTenantName: partnerTenant.name,
        partnerTenantSlug: partnerTenant.slug,
        partnerBranchId: partnerBranch.id,
        partnerBranchName: partnerBranch.name,
        partnerBranchCode: partnerBranch.code,
        partnerCode: partnerBranch.partnerCode,
        websiteUrl: buildTenantWebsiteUrl(
          partnerTenant.slug,
          this.getBaseDomain(),
          this.getAppUrl(),
        ),
        address: partnerBranch.address,
        phone: partnerBranch.phone,
      };
    });

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  /**
   * Initiate a connection request (Connect Now OR Connect Later from a saved record).
   * Always sets status to PENDING — never auto-connects.
   */
  async initiateRequest(params: {
    sourceSide: ConnectionSide;
    sourceTenantId: string;
    sourceBranchId: string;
    actor: AuthenticatedUser;
    target: VerifiedTargetBranch;
    localMeta?: PartnerLocalMetadata;
  }) {
    const { sourceSide, sourceTenantId, sourceBranchId, actor, target, localMeta } = params;
    const targetSide =
      sourceSide === ConnectionSide.LAB ? ConnectionSide.CLINIC : ConnectionSide.LAB;

    const labTenantId = sourceSide === ConnectionSide.LAB ? sourceTenantId : target.tenantId;
    const labBranchId = sourceSide === ConnectionSide.LAB ? sourceBranchId : target.branchId;
    const clinicTenantId = sourceSide === ConnectionSide.CLINIC ? sourceTenantId : target.tenantId;
    const clinicBranchId = sourceSide === ConnectionSide.CLINIC ? sourceBranchId : target.branchId;

    const sourceBranch = await this.prisma.branch.findUnique({
      where: { id: sourceBranchId },
      include: { tenant: { select: { id: true, name: true, slug: true } } },
    });

    if (!sourceBranch) {
      throw new NotFoundException('Active source branch not found.');
    }

    const now = new Date();

    const txResult = await this.prisma.$transaction(async (tx) => {
      const existingConn = await tx.labClinicConnection.findUnique({
        where: { labBranchId_clinicBranchId: { labBranchId, clinicBranchId } },
      });

      if (existingConn) {
        if (existingConn.status === LabClinicConnectionStatus.CONNECTED) {
          throw new ConflictException(`You are already connected with "${target.branchName}".`);
        }
        if (existingConn.status === LabClinicConnectionStatus.PENDING) {
          if (existingConn.initiatedBySide === sourceSide) {
            throw new ConflictException(
              `A connection request to "${target.branchName}" is already pending approval.`,
            );
          }
          throw new ConflictException({
            code: 'OPPOSING_REQUEST_EXISTS',
            connectionId: existingConn.id,
            message: `"${target.branchName}" has already sent you a pending connection request. Please accept or reject it from Incoming Requests.`,
          });
        }
      }

      const connection = existingConn
        ? await tx.labClinicConnection.update({
            where: { id: existingConn.id },
            data: {
              status: LabClinicConnectionStatus.PENDING,
              initiatedBySide: sourceSide,
              initiatedByUserId: actor.id,
              respondedByUserId: null,
              respondedAt: null,
              rejectionReason: null,
              requestedAt: now,
              isSameTenant: target.isSameTenant,
            },
          })
        : await tx.labClinicConnection.create({
            data: {
              labTenantId,
              labBranchId,
              clinicTenantId,
              clinicBranchId,
              status: LabClinicConnectionStatus.PENDING,
              initiatedBySide: sourceSide,
              initiatedByUserId: actor.id,
              isSameTenant: target.isSameTenant,
              requestedAt: now,
            },
          });

      const localRecord = await this.upsertDirectoryOnInitiate(tx, {
        sourceSide,
        sourceTenantId,
        sourceBranchId,
        actorId: actor.id,
        connectionId: connection.id,
        target,
        localMeta,
        now,
      });

      return { connection, localRecord };
    });

    // Notify all active admins of the receiving branch in real time
    const targetAdmins = await this.findActiveBranchAdmins(
      target.tenantId,
      target.branchId,
      targetSide,
    );
    const sourceLabel = `${sourceBranch.name} (${sourceBranch.tenant.name})`;

    await Promise.all(
      targetAdmins.map((adminUser) =>
        this.notificationsService.create({
          tenantId: target.tenantId,
          userId: adminUser.id,
          moduleKey: targetSide,
          type: 'CONNECTION_REQUEST',
          title: 'New Connection Request',
          body: `${sourceLabel} sent a connection request to ${target.branchName}.`,
          data: {
            templateKey: 'LAB_CLINIC_CONNECTION_REQUEST',
            connectionId: txResult.connection.id,
            targetModule: targetSide,
            partnerName: sourceBranch.name,
            partnerTenantName: sourceBranch.tenant.name,
            branchName: target.branchName,
            isSameTenant: target.isSameTenant,
          },
        }),
      ),
    );

    await Promise.all([
      this.auditService.log({
        tenantId: sourceTenantId,
        branchId: sourceBranchId,
        moduleKey: sourceSide,
        userId: actor.id,
        action: 'CONNECTION_REQUEST_SENT',
        resourceType: 'LAB_CLINIC_CONNECTION',
        resourceId: txResult.connection.id,
        newValues: {
          status: LabClinicConnectionStatus.PENDING,
          targetTenantId: target.tenantId,
          targetBranchId: target.branchId,
          targetBranchName: target.branchName,
          isSameTenant: target.isSameTenant,
        },
      }),
      this.auditService.log({
        tenantId: target.tenantId,
        branchId: target.branchId,
        moduleKey: targetSide,
        userId: actor.id,
        action: 'CONNECTION_REQUEST_RECEIVED',
        resourceType: 'LAB_CLINIC_CONNECTION',
        resourceId: txResult.connection.id,
        newValues: {
          status: LabClinicConnectionStatus.PENDING,
          sourceTenantId,
          sourceBranchId,
          sourceBranchName: sourceBranch.name,
          isSameTenant: target.isSameTenant,
        },
      }),
    ]);

    return txResult;
  }

  /**
   * Accept an incoming PENDING connection request. Transitions both sides to CONNECTED.
   */
  async acceptRequest(params: {
    connectionId: string;
    receiverSide: ConnectionSide;
    receiverTenantId: string;
    receiverBranchId: string;
    actor: AuthenticatedUser;
  }) {
    const { connectionId, receiverSide, receiverTenantId, receiverBranchId, actor } = params;
    const initiatorSide =
      receiverSide === ConnectionSide.LAB ? ConnectionSide.CLINIC : ConnectionSide.LAB;
    const now = new Date();

    const txResult = await this.prisma.$transaction(async (tx) => {
      const connection = await tx.labClinicConnection.findUnique({
        where: { id: connectionId },
        include: {
          labTenant: { select: { id: true, name: true, slug: true } },
          labBranch: true,
          clinicTenant: { select: { id: true, name: true, slug: true } },
          clinicBranch: true,
        },
      });

      if (!connection) {
        throw new NotFoundException('Connection request not found.');
      }

      const belongsToReceiver =
        receiverSide === ConnectionSide.LAB
          ? connection.labTenantId === receiverTenantId && connection.labBranchId === receiverBranchId
          : connection.clinicTenantId === receiverTenantId &&
            connection.clinicBranchId === receiverBranchId;

      if (!belongsToReceiver) {
        throw new ForbiddenException(
          'You do not have permission to respond to this connection request.',
        );
      }

      if (connection.status !== LabClinicConnectionStatus.PENDING) {
        throw new BadRequestException(
          `Only pending connection requests can be accepted (current status: ${connection.status}).`,
        );
      }

      if (connection.initiatedBySide === receiverSide) {
        throw new ForbiddenException(
          'You cannot accept a connection request that your branch initiated.',
        );
      }

      const updatedConn = await tx.labClinicConnection.update({
        where: { id: connection.id },
        data: {
          status: LabClinicConnectionStatus.CONNECTED,
          respondedByUserId: actor.id,
          respondedAt: now,
          connectedAt: now,
          rejectionReason: null,
          disconnectedAt: null,
          disconnectedBySide: null,
          disconnectedByUserId: null,
        },
      });

      const initiatorTenant =
        initiatorSide === ConnectionSide.LAB ? connection.labTenant : connection.clinicTenant;
      const initiatorBranch =
        initiatorSide === ConnectionSide.LAB ? connection.labBranch : connection.clinicBranch;
      const receiverTenant =
        receiverSide === ConnectionSide.LAB ? connection.labTenant : connection.clinicTenant;
      const receiverBranch =
        receiverSide === ConnectionSide.LAB ? connection.labBranch : connection.clinicBranch;

      // Update initiator's directory record to CONNECTED
      const initDesc = this.getDirectoryDescriptor(tx, initiatorSide);
      await initDesc.delegate.updateMany({
        where: { connectionId: connection.id },
        data: {
          connectionStatus: LabClinicConnectionStatus.CONNECTED,
          integrationDate: now,
          rejectedReason: null,
          disconnectedAt: null,
        },
      });

      // Bind existing or create new local directory record on receiver's side
      const receiverRecord = await this.bindOrCreateDirectoryOnAccept(tx, {
        receiverSide,
        receiverTenantId,
        receiverBranchId,
        actorId: actor.id,
        connection: updatedConn,
        initiatorTenant,
        initiatorBranch,
        now,
      });

      return {
        connection: updatedConn,
        receiverRecord,
        initiatorTenant,
        initiatorBranch,
        receiverBranch,
        receiverTenant,
      };
    });

    const initiatorAdmins = await this.findActiveBranchAdmins(
      txResult.initiatorTenant.id,
      txResult.initiatorBranch.id,
      initiatorSide,
    );
    const receiverLabel = `${txResult.receiverBranch.name} (${txResult.receiverTenant.name})`;

    await Promise.all(
      initiatorAdmins.map((adminUser) =>
        this.notificationsService.create({
          tenantId: txResult.initiatorTenant.id,
          userId: adminUser.id,
          moduleKey: initiatorSide,
          type: 'CONNECTION_ACCEPTED',
          title: 'Connection Request Accepted',
          body: `${receiverLabel} accepted your connection request. You are now connected.`,
          data: {
            templateKey: 'LAB_CLINIC_CONNECTION_ACCEPTED',
            connectionId: txResult.connection.id,
            targetModule: initiatorSide,
            partnerName: txResult.receiverBranch.name,
            partnerTenantName: txResult.receiverTenant.name,
            branchName: txResult.initiatorBranch.name,
          },
        }),
      ),
    );

    await Promise.all([
      this.auditService.log({
        tenantId: receiverTenantId,
        branchId: receiverBranchId,
        moduleKey: receiverSide,
        userId: actor.id,
        action: 'CONNECTION_ACCEPTED',
        resourceType: 'LAB_CLINIC_CONNECTION',
        resourceId: txResult.connection.id,
        newValues: {
          status: LabClinicConnectionStatus.CONNECTED,
          partnerTenantId: txResult.initiatorTenant.id,
          partnerBranchId: txResult.initiatorBranch.id,
        },
      }),
      this.auditService.log({
        tenantId: txResult.initiatorTenant.id,
        branchId: txResult.initiatorBranch.id,
        moduleKey: initiatorSide,
        userId: actor.id,
        action: 'CONNECTION_ACCEPTED',
        resourceType: 'LAB_CLINIC_CONNECTION',
        resourceId: txResult.connection.id,
        newValues: {
          status: LabClinicConnectionStatus.CONNECTED,
          acceptedByBranchId: receiverBranchId,
        },
      }),
    ]);

    return txResult;
  }

  /**
   * Reject an incoming PENDING connection request.
   */
  async rejectRequest(params: {
    connectionId: string;
    receiverSide: ConnectionSide;
    receiverTenantId: string;
    receiverBranchId: string;
    actor: AuthenticatedUser;
    reason?: string;
  }) {
    const { connectionId, receiverSide, receiverTenantId, receiverBranchId, actor, reason } = params;
    const initiatorSide =
      receiverSide === ConnectionSide.LAB ? ConnectionSide.CLINIC : ConnectionSide.LAB;
    const now = new Date();
    const cleanedReason = reason?.trim() || null;

    const txResult = await this.prisma.$transaction(async (tx) => {
      const connection = await tx.labClinicConnection.findUnique({
        where: { id: connectionId },
        include: {
          labTenant: { select: { id: true, name: true, slug: true } },
          labBranch: { select: { id: true, name: true } },
          clinicTenant: { select: { id: true, name: true, slug: true } },
          clinicBranch: { select: { id: true, name: true } },
        },
      });

      if (!connection) {
        throw new NotFoundException('Connection request not found.');
      }

      const belongsToReceiver =
        receiverSide === ConnectionSide.LAB
          ? connection.labTenantId === receiverTenantId && connection.labBranchId === receiverBranchId
          : connection.clinicTenantId === receiverTenantId &&
            connection.clinicBranchId === receiverBranchId;

      if (!belongsToReceiver) {
        throw new ForbiddenException('You do not have permission to reject this connection request.');
      }

      if (connection.status !== LabClinicConnectionStatus.PENDING) {
        throw new BadRequestException(
          `Only pending connection requests can be rejected (current status: ${connection.status}).`,
        );
      }

      if (connection.initiatedBySide === receiverSide) {
        throw new ForbiddenException('You cannot reject a connection request that your branch initiated.');
      }

      const updatedConn = await tx.labClinicConnection.update({
        where: { id: connection.id },
        data: {
          status: LabClinicConnectionStatus.REJECTED,
          respondedByUserId: actor.id,
          respondedAt: now,
          rejectionReason: cleanedReason,
        },
      });

      const initDesc = this.getDirectoryDescriptor(tx, initiatorSide);
      await initDesc.delegate.updateMany({
        where: { connectionId: connection.id },
        data: {
          connectionStatus: LabClinicConnectionStatus.REJECTED,
          rejectedReason: cleanedReason,
        },
      });

      return {
        connection: updatedConn,
        initiatorTenant:
          initiatorSide === ConnectionSide.LAB ? connection.labTenant : connection.clinicTenant,
        initiatorBranch:
          initiatorSide === ConnectionSide.LAB ? connection.labBranch : connection.clinicBranch,
        receiverTenant:
          receiverSide === ConnectionSide.LAB ? connection.labTenant : connection.clinicTenant,
        receiverBranch:
          receiverSide === ConnectionSide.LAB ? connection.labBranch : connection.clinicBranch,
      };
    });

    const initiatorAdmins = await this.findActiveBranchAdmins(
      txResult.initiatorTenant.id,
      txResult.initiatorBranch.id,
      initiatorSide,
    );
    const receiverLabel = `${txResult.receiverBranch.name} (${txResult.receiverTenant.name})`;

    await Promise.all(
      initiatorAdmins.map((adminUser) =>
        this.notificationsService.create({
          tenantId: txResult.initiatorTenant.id,
          userId: adminUser.id,
          moduleKey: initiatorSide,
          type: 'CONNECTION_REJECTED',
          title: 'Connection Request Rejected',
          body: cleanedReason
            ? `${receiverLabel} rejected your connection request: ${cleanedReason}`
            : `${receiverLabel} rejected your connection request.`,
          data: {
            templateKey: 'LAB_CLINIC_CONNECTION_REJECTED',
            connectionId: txResult.connection.id,
            targetModule: initiatorSide,
            partnerName: txResult.receiverBranch.name,
            partnerTenantName: txResult.receiverTenant.name,
            reason: cleanedReason || '',
          },
        }),
      ),
    );

    await Promise.all([
      this.auditService.log({
        tenantId: receiverTenantId,
        branchId: receiverBranchId,
        moduleKey: receiverSide,
        userId: actor.id,
        action: 'CONNECTION_REJECTED',
        resourceType: 'LAB_CLINIC_CONNECTION',
        resourceId: txResult.connection.id,
        newValues: { status: LabClinicConnectionStatus.REJECTED, reason: cleanedReason },
      }),
      this.auditService.log({
        tenantId: txResult.initiatorTenant.id,
        branchId: txResult.initiatorBranch.id,
        moduleKey: initiatorSide,
        userId: actor.id,
        action: 'CONNECTION_REJECTED',
        resourceType: 'LAB_CLINIC_CONNECTION',
        resourceId: txResult.connection.id,
        newValues: { status: LabClinicConnectionStatus.REJECTED, reason: cleanedReason },
      }),
    ]);

    return txResult.connection;
  }

  /**
   * Cancel an outgoing PENDING connection request.
   * Preserves immutable LabClinicConnection row (reverting to DISCONNECTED) if previously connected.
   */
  async cancelRequest(params: {
    connectionId: string;
    initiatorSide: ConnectionSide;
    initiatorTenantId: string;
    initiatorBranchId: string;
    actor: AuthenticatedUser;
  }) {
    const { connectionId, initiatorSide, initiatorTenantId, initiatorBranchId, actor } = params;

    await this.prisma.$transaction(async (tx) => {
      const connection = await tx.labClinicConnection.findUnique({
        where: { id: connectionId },
      });

      if (!connection) {
        throw new NotFoundException('Connection request not found.');
      }

      const belongsToInitiator =
        initiatorSide === ConnectionSide.LAB
          ? connection.labTenantId === initiatorTenantId && connection.labBranchId === initiatorBranchId
          : connection.clinicTenantId === initiatorTenantId &&
            connection.clinicBranchId === initiatorBranchId;

      if (!belongsToInitiator) {
        throw new ForbiddenException('You do not have permission to cancel this connection request.');
      }

      if (connection.status !== LabClinicConnectionStatus.PENDING) {
        throw new BadRequestException('Only pending connection requests can be cancelled.');
      }

      if (connection.initiatedBySide !== initiatorSide) {
        throw new ForbiddenException('Only the initiating branch can cancel a pending request.');
      }

      if (connection.connectedAt) {
        await tx.labClinicConnection.update({
          where: { id: connection.id },
          data: { status: LabClinicConnectionStatus.DISCONNECTED },
        });

        await Promise.all([
          tx.labClinic.updateMany({
            where: { connectionId: connection.id },
            data: { connectionStatus: LabClinicConnectionStatus.DISCONNECTED, rejectedReason: null },
          }),
          tx.clinicLab.updateMany({
            where: { connectionId: connection.id },
            data: { connectionStatus: LabClinicConnectionStatus.DISCONNECTED, rejectedReason: null },
          }),
        ]);
      } else {
        const initDesc = this.getDirectoryDescriptor(tx, initiatorSide);
        await initDesc.delegate.updateMany({
          where: { connectionId: connection.id },
          data: {
            connectionStatus: LabClinicConnectionStatus.NOT_CONNECTED,
            connectionId: null,
            requestedAt: null,
            rejectedReason: null,
          },
        });

        await tx.labClinicConnection.delete({ where: { id: connection.id } });
      }
    });

    await this.auditService.log({
      tenantId: initiatorTenantId,
      branchId: initiatorBranchId,
      moduleKey: initiatorSide,
      userId: actor.id,
      action: 'CONNECTION_REQUEST_CANCELLED',
      resourceType: 'LAB_CLINIC_CONNECTION',
      resourceId: connectionId,
    });

    return { success: true };
  }

  /**
   * Disconnect an active CONNECTED partnership from either Lab or Clinic side.
   */
  async disconnectConnection(params: {
    connectionId: string;
    actorSide: ConnectionSide;
    actorTenantId: string;
    actorBranchId: string;
    actor: AuthenticatedUser;
  }) {
    const { connectionId, actorSide, actorTenantId, actorBranchId, actor } = params;
    const otherSide =
      actorSide === ConnectionSide.LAB ? ConnectionSide.CLINIC : ConnectionSide.LAB;
    const now = new Date();

    const txResult = await this.prisma.$transaction(async (tx) => {
      const connection = await tx.labClinicConnection.findUnique({
        where: { id: connectionId },
        include: {
          labTenant: { select: { id: true, name: true } },
          labBranch: { select: { id: true, name: true } },
          clinicTenant: { select: { id: true, name: true } },
          clinicBranch: { select: { id: true, name: true } },
        },
      });

      if (!connection) {
        throw new NotFoundException('Connection not found.');
      }

      const belongsToActor =
        actorSide === ConnectionSide.LAB
          ? connection.labTenantId === actorTenantId && connection.labBranchId === actorBranchId
          : connection.clinicTenantId === actorTenantId &&
            connection.clinicBranchId === actorBranchId;

      if (!belongsToActor) {
        throw new ForbiddenException('You do not have permission to disconnect this partnership.');
      }

      if (connection.status !== LabClinicConnectionStatus.CONNECTED) {
        throw new BadRequestException('Only active connected partnerships can be disconnected.');
      }

      const updatedConn = await tx.labClinicConnection.update({
        where: { id: connection.id },
        data: {
          status: LabClinicConnectionStatus.DISCONNECTED,
          disconnectedAt: now,
          disconnectedByUserId: actor.id,
          disconnectedBySide: actorSide,
        },
      });

      await Promise.all([
        tx.labClinic.updateMany({
          where: { connectionId: connection.id },
          data: {
            connectionStatus: LabClinicConnectionStatus.DISCONNECTED,
            disconnectedAt: now,
          },
        }),
        tx.clinicLab.updateMany({
          where: { connectionId: connection.id },
          data: {
            connectionStatus: LabClinicConnectionStatus.DISCONNECTED,
            disconnectedAt: now,
          },
        }),
      ]);

      return {
        connection: updatedConn,
        actorTenant: actorSide === ConnectionSide.LAB ? connection.labTenant : connection.clinicTenant,
        actorBranch: actorSide === ConnectionSide.LAB ? connection.labBranch : connection.clinicBranch,
        otherTenant: otherSide === ConnectionSide.LAB ? connection.labTenant : connection.clinicTenant,
        otherBranch: otherSide === ConnectionSide.LAB ? connection.labBranch : connection.clinicBranch,
      };
    });

    const otherAdmins = await this.findActiveBranchAdmins(
      txResult.otherTenant.id,
      txResult.otherBranch.id,
      otherSide,
    );
    const actorLabel = `${txResult.actorBranch.name} (${txResult.actorTenant.name})`;

    await Promise.all(
      otherAdmins.map((adminUser) =>
        this.notificationsService.create({
          tenantId: txResult.otherTenant.id,
          userId: adminUser.id,
          moduleKey: otherSide,
          type: 'CONNECTION_DISCONNECTED',
          title: 'Partner Disconnected',
          body: `${actorLabel} has disconnected the partnership with ${txResult.otherBranch.name}.`,
          data: {
            templateKey: 'LAB_CLINIC_DISCONNECTED',
            connectionId: txResult.connection.id,
            targetModule: otherSide,
            partnerName: txResult.actorBranch.name,
            partnerTenantName: txResult.actorTenant.name,
            branchName: txResult.otherBranch.name,
          },
        }),
      ),
    );

    await Promise.all([
      this.auditService.log({
        tenantId: actorTenantId,
        branchId: actorBranchId,
        moduleKey: actorSide,
        userId: actor.id,
        action: 'CONNECTION_DISCONNECTED',
        resourceType: 'LAB_CLINIC_CONNECTION',
        resourceId: txResult.connection.id,
        newValues: { status: LabClinicConnectionStatus.DISCONNECTED },
      }),
      this.auditService.log({
        tenantId: txResult.otherTenant.id,
        branchId: txResult.otherBranch.id,
        moduleKey: otherSide,
        userId: actor.id,
        action: 'CONNECTION_DISCONNECTED',
        resourceType: 'LAB_CLINIC_CONNECTION',
        resourceId: txResult.connection.id,
        newValues: {
          status: LabClinicConnectionStatus.DISCONNECTED,
          disconnectedBySide: actorSide,
        },
      }),
    ]);

    return txResult.connection;
  }

  /**
   * Shared helper to upsert/link the initiator's module-local directory row during initiateRequest.
   */
  private async upsertDirectoryOnInitiate(
    tx: any,
    params: {
      sourceSide: ConnectionSide;
      sourceTenantId: string;
      sourceBranchId: string;
      actorId: string;
      connectionId: string;
      target: VerifiedTargetBranch;
      localMeta?: PartnerLocalMetadata;
      now: Date;
    },
  ) {
    const {
      sourceSide,
      sourceTenantId,
      sourceBranchId,
      actorId,
      connectionId,
      target,
      localMeta,
      now,
    } = params;
    const desc = this.getDirectoryDescriptor(tx, sourceSide);

    const displayName = (localMeta?.name || target.branchName).trim();
    const displayWebsiteUrl = localMeta?.websiteUrl
      ? normalizeWebsiteUrl(localMeta.websiteUrl)
      : target.websiteUrl;
    const displayAddress =
      localMeta?.address !== undefined ? localMeta.address?.trim() || null : target.address;
    const displayPhone =
      localMeta?.phone !== undefined ? localMeta.phone?.trim() || null : target.phone;
    const displayNotes =
      localMeta?.notes !== undefined ? localMeta.notes?.trim() || null : undefined;

    let existingLocal = localMeta?.localRecordId
      ? await desc.delegate.findFirst({
          where: { id: localMeta.localRecordId, tenantId: sourceTenantId, branchId: sourceBranchId },
        })
      : null;

    if (!existingLocal) {
      existingLocal = await desc.delegate.findFirst({
        where: {
          tenantId: sourceTenantId,
          branchId: sourceBranchId,
          OR: [{ connectionId }, { remoteBranchId: target.branchId }],
        },
      });
    }

    if (existingLocal) {
      const conflictingOther = await desc.delegate.findFirst({
        where: {
          tenantId: sourceTenantId,
          branchId: sourceBranchId,
          remoteBranchId: target.branchId,
          id: { not: existingLocal.id },
        },
      });
      if (conflictingOther) {
        throw new ConflictException(
          `Another ${desc.entityNoun} record ("${conflictingOther.name}") is already linked to "${target.branchName}".`,
        );
      }

      if (displayName.toLowerCase() !== existingLocal.name.toLowerCase()) {
        const nameDup = await desc.delegate.findFirst({
          where: {
            tenantId: sourceTenantId,
            branchId: sourceBranchId,
            id: { not: existingLocal.id },
            name: { equals: displayName, mode: 'insensitive' },
          },
        });
        if (nameDup) {
          throw new ConflictException(
            `A ${desc.entityNoun} named "${displayName}" already exists in this branch.`,
          );
        }
      }

      return desc.delegate.update({
        where: { id: existingLocal.id },
        data: {
          name: displayName,
          websiteUrl: displayWebsiteUrl,
          address: displayAddress,
          phone: displayPhone,
          ...(displayNotes !== undefined && { notes: displayNotes }),
          partnerCode: target.partnerCode,
          connectionStatus: LabClinicConnectionStatus.PENDING,
          connectionId,
          remoteTenantId: target.tenantId,
          remoteBranchId: target.branchId,
          [desc.externalField]: target.branchId,
          isSameTenant: target.isSameTenant,
          requestedAt: now,
          rejectedReason: null,
          disconnectedAt: null,
        },
      });
    }

    const safeName = await this.resolveUniqueDirectoryName(
      tx,
      desc.modelName,
      sourceTenantId,
      sourceBranchId,
      displayName,
      target.tenantName,
    );

    return desc.delegate.create({
      data: {
        tenantId: sourceTenantId,
        branchId: sourceBranchId,
        moduleKey: desc.moduleKey,
        name: safeName,
        websiteUrl: displayWebsiteUrl,
        address: displayAddress,
        phone: displayPhone,
        notes: displayNotes ?? null,
        partnerCode: target.partnerCode,
        connectionStatus: LabClinicConnectionStatus.PENDING,
        connectionId,
        remoteTenantId: target.tenantId,
        remoteBranchId: target.branchId,
        [desc.externalField]: target.branchId,
        isSameTenant: target.isSameTenant,
        requestedAt: now,
        createdById: actorId,
        isActive: true,
      },
    });
  }

  /**
   * Shared helper to bind an existing draft or auto-create a directory row on receiver side during acceptRequest.
   */
  private async bindOrCreateDirectoryOnAccept(
    tx: any,
    params: {
      receiverSide: ConnectionSide;
      receiverTenantId: string;
      receiverBranchId: string;
      actorId: string;
      connection: any;
      initiatorTenant: { id: string; name: string; slug: string };
      initiatorBranch: any;
      now: Date;
    },
  ) {
    const {
      receiverSide,
      receiverTenantId,
      receiverBranchId,
      actorId,
      connection,
      initiatorTenant,
      initiatorBranch,
      now,
    } = params;
    const desc = this.getDirectoryDescriptor(tx, receiverSide);

    const existingLocal = await desc.delegate.findFirst({
      where: {
        tenantId: receiverTenantId,
        branchId: receiverBranchId,
        OR: [
          { connectionId: connection.id },
          { remoteBranchId: initiatorBranch.id },
          ...(initiatorBranch.partnerCode
            ? [{ partnerCode: initiatorBranch.partnerCode, connectionId: null }]
            : []),
        ],
      },
    });

    if (existingLocal) {
      return desc.delegate.update({
        where: { id: existingLocal.id },
        data: {
          connectionStatus: LabClinicConnectionStatus.CONNECTED,
          connectionId: connection.id,
          remoteTenantId: initiatorTenant.id,
          remoteBranchId: initiatorBranch.id,
          [desc.externalField]: initiatorBranch.id,
          partnerCode: initiatorBranch.partnerCode,
          isSameTenant: connection.isSameTenant,
          integrationDate: now,
          rejectedReason: null,
          disconnectedAt: null,
        },
      });
    }

    const initiatorWebsiteUrl = buildTenantWebsiteUrl(
      initiatorTenant.slug,
      this.getBaseDomain(),
      this.getAppUrl(),
    );

    const safeName = await this.resolveUniqueDirectoryName(
      tx,
      desc.modelName,
      receiverTenantId,
      receiverBranchId,
      initiatorBranch.name,
      initiatorTenant.name,
    );

    return desc.delegate.create({
      data: {
        tenantId: receiverTenantId,
        branchId: receiverBranchId,
        moduleKey: desc.moduleKey,
        name: safeName,
        websiteUrl: initiatorWebsiteUrl,
        address: initiatorBranch.address || null,
        phone: initiatorBranch.phone || null,
        partnerCode: initiatorBranch.partnerCode,
        connectionStatus: LabClinicConnectionStatus.CONNECTED,
        connectionId: connection.id,
        remoteTenantId: initiatorTenant.id,
        remoteBranchId: initiatorBranch.id,
        [desc.externalField]: initiatorBranch.id,
        isSameTenant: connection.isSameTenant,
        integrationDate: now,
        requestedAt: connection.requestedAt,
        createdById: actorId,
        isActive: true,
      },
    });
  }

  /**
   * Ensure unique display name within (tenantId, branchId) when auto-creating a directory row.
   */
  private async resolveUniqueDirectoryName(
    tx: any,
    model: 'labClinic' | 'clinicLab',
    tenantId: string,
    branchId: string,
    preferredName: string,
    tenantName: string,
  ): Promise<string> {
    const existing = await tx[model].findFirst({
      where: {
        tenantId,
        branchId,
        name: { equals: preferredName, mode: 'insensitive' },
      },
      select: { id: true },
    });

    if (!existing) {
      return preferredName;
    }

    const withTenant = `${preferredName} (${tenantName})`;
    const existingWithTenant = await tx[model].findFirst({
      where: {
        tenantId,
        branchId,
        name: { equals: withTenant, mode: 'insensitive' },
      },
      select: { id: true },
    });

    if (!existingWithTenant) {
      return withTenant;
    }

    return `${preferredName} (${Date.now().toString().slice(-4)})`;
  }

  /**
   * Handle deletion of a non-CONNECTED directory entry (LabClinic or ClinicLab):
   * - Strictly prevents deletion of CONNECTED partnerships.
   * - Removes any non-CONNECTED LabClinicConnection row and removes (or unlinks if historical doctors/workOrders exist) matching counterparty directory entries.
   * - Sends a real-time in-app notification to active branch administrators of the associated partner module.
   */
  async handlePartnerDeleted(params: {
    side: ConnectionSide;
    tenantId: string;
    branchId: string;
    actor: AuthenticatedUser;
    deletedRecord: {
      id: string;
      name: string;
      websiteUrl: string;
      partnerCode?: string | null;
      connectionId?: string | null;
      remoteTenantId?: string | null;
      remoteBranchId?: string | null;
      connectionStatus: LabClinicConnectionStatus;
    };
  }): Promise<void> {
    const { side, tenantId, branchId, actor, deletedRecord } = params;

    if (deletedRecord.connectionStatus === LabClinicConnectionStatus.CONNECTED) {
      throw new ConflictException(
        'Cannot delete an active connected partnership. Please disconnect it first.',
      );
    }

    const otherSide =
      side === ConnectionSide.LAB ? ConnectionSide.CLINIC : ConnectionSide.LAB;

    const sourceBranch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      include: {
        tenant: { select: { id: true, name: true, slug: true } },
      },
    });

    const target = await this.resolveCounterpartyForDelete({
      otherSide,
      sourceBranchId: branchId,
      sourcePartnerCode: sourceBranch?.partnerCode || null,
      deletedRecord,
    });

    const sourceWebsiteUrl = sourceBranch?.tenant?.slug
      ? buildTenantWebsiteUrl(
          sourceBranch.tenant.slug,
          this.getBaseDomain(),
          this.getAppUrl(),
        )
      : null;

    let sameSideBranchCount = 1;
    if (target) {
      sameSideBranchCount = await this.prisma.branch.count({
        where: {
          tenantId,
          moduleKey: side,
          status: BranchStatus.ACTIVE,
        },
      });
    }

    const txOutcome = await this.prisma.$transaction(async (tx) => {
      const selfDesc = this.getDirectoryDescriptor(tx, side);
      await selfDesc.delegate.delete({
        where: { id: deletedRecord.id },
      });

      let cleanedConnectionId: string | null = null;
      let removedCounterpartyRows = 0;

      if (target) {
        const labBranchId = side === ConnectionSide.LAB ? branchId : target.branchId;
        const clinicBranchId = side === ConnectionSide.CLINIC ? branchId : target.branchId;

        const existingConn = await tx.labClinicConnection.findFirst({
          where: deletedRecord.connectionId
            ? {
                OR: [
                  { id: deletedRecord.connectionId },
                  { labBranchId, clinicBranchId },
                ],
              }
            : { labBranchId, clinicBranchId },
        });

        if (existingConn?.status === LabClinicConnectionStatus.CONNECTED) {
          throw new ConflictException(
            'Cannot delete an active connected partnership. Please disconnect it first.',
          );
        }

        const otherDesc = this.getDirectoryDescriptor(tx, otherSide);
        const orMatchers: any[] = [
          { remoteBranchId: branchId },
          ...(existingConn ? [{ connectionId: existingConn.id }] : []),
          ...(deletedRecord.connectionId && deletedRecord.connectionId !== existingConn?.id
            ? [{ connectionId: deletedRecord.connectionId }]
            : []),
          ...(sourceBranch?.partnerCode
            ? [{ partnerCode: sourceBranch.partnerCode.toUpperCase() }]
            : []),
        ];

        if (sourceWebsiteUrl && sameSideBranchCount === 1) {
          orMatchers.push({
            websiteUrl: sourceWebsiteUrl,
            remoteBranchId: null,
          });
        }

        const counterpartyRows = await otherDesc.delegate.findMany({
          where: {
            tenantId: target.tenantId,
            branchId: target.branchId,
            OR: orMatchers,
          },
          select: {
            id: true,
            connectionStatus: true,
            connectionId: true,
          },
        });

        for (const otherRow of counterpartyRows) {
          if (otherRow.connectionStatus === LabClinicConnectionStatus.CONNECTED) {
            throw new ConflictException(
              'Cannot delete an active connected partnership. Please disconnect it first.',
            );
          }

          if (otherSide === ConnectionSide.LAB) {
            const [doctorsCount, workOrdersCount] = await Promise.all([
              tx.doctor.count({ where: { clinicId: otherRow.id } }),
              tx.workOrder.count({
                where: {
                  tenantId: target.tenantId,
                  moduleKey: 'LAB',
                  status: { not: WorkOrderStatus.CANCELLED },
                  doctor: { clinicId: otherRow.id },
                },
              }),
            ]);

            if (doctorsCount > 0 || workOrdersCount > 0) {
              await tx.labClinic.update({
                where: { id: otherRow.id },
                data: {
                  connectionStatus: LabClinicConnectionStatus.NOT_CONNECTED,
                  connectionId: null,
                  remoteTenantId: null,
                  remoteBranchId: null,
                  connectedClinicId: null,
                  rejectedReason: null,
                  requestedAt: null,
                  integrationDate: null,
                  disconnectedAt: null,
                },
              });
              continue;
            }
          }

          await otherDesc.delegate.delete({ where: { id: otherRow.id } });
          removedCounterpartyRows += 1;
        }

        if (existingConn) {
          await this.deleteNonConnectedLink(tx, existingConn.id);
          cleanedConnectionId = existingConn.id;
        }
      } else if (deletedRecord.connectionId) {
        const orphanConn = await tx.labClinicConnection.findUnique({
          where: { id: deletedRecord.connectionId },
        });
        if (orphanConn && orphanConn.status !== LabClinicConnectionStatus.CONNECTED) {
          await this.deleteNonConnectedLink(tx, orphanConn.id);
          cleanedConnectionId = orphanConn.id;
        }
      }

      return { cleanedConnectionId, removedCounterpartyRows };
    });

    if (target && sourceBranch) {
      const targetAdmins = await this.findActiveBranchAdmins(
        target.tenantId,
        target.branchId,
        otherSide,
      );
      const sourceLabel = `${sourceBranch.name} (${sourceBranch.tenant.name})`;

      await Promise.all(
        targetAdmins.map((adminUser) =>
          this.notificationsService.create({
            tenantId: target.tenantId,
            userId: adminUser.id,
            moduleKey: otherSide,
            type: 'CONNECTION_REMOVED',
            title: 'Partner Removed',
            body: `${sourceLabel} removed this partner entry and any inactive connection details.`,
            data: {
              templateKey: 'LAB_CLINIC_PARTNER_REMOVED',
              connectionId: txOutcome.cleanedConnectionId || deletedRecord.connectionId || null,
              targetModule: otherSide,
              partnerName: sourceBranch.name,
              partnerTenantName: sourceBranch.tenant.name,
              branchName: target.branchName,
            },
          }),
        ),
      );
    }

    const auditTasks: Promise<any>[] = [
      this.auditService.log({
        tenantId,
        branchId,
        moduleKey: side,
        userId: actor.id,
        action: 'DELETE',
        resourceType: side === ConnectionSide.LAB ? 'LAB_CLINIC' : 'CLINIC_LAB',
        resourceId: deletedRecord.id,
        oldValues: {
          name: deletedRecord.name,
          websiteUrl: deletedRecord.websiteUrl,
          connectionStatus: deletedRecord.connectionStatus,
          partnerCode: deletedRecord.partnerCode || null,
          connectionId: deletedRecord.connectionId || null,
        },
      }),
    ];

    if (target && sourceBranch) {
      auditTasks.push(
        this.auditService.log({
          tenantId: target.tenantId,
          branchId: target.branchId,
          moduleKey: otherSide,
          userId: actor.id,
          action: 'PARTNER_REMOVED_BY_COUNTERPARTY',
          resourceType: 'LAB_CLINIC_CONNECTION',
          resourceId: txOutcome.cleanedConnectionId || deletedRecord.id,
          oldValues: {
            partnerName: sourceBranch.name,
            partnerTenantName: sourceBranch.tenant.name,
            removedCounterpartyRows: txOutcome.removedCounterpartyRows,
          },
        }),
      );
    }

    await Promise.all(auditTasks);
  }

  /**
   * Detach remaining non-connected directory references before deleting a LabClinicConnection row.
   */
  private async deleteNonConnectedLink(tx: any, connectionId: string): Promise<void> {
    await Promise.all([
      tx.labClinic.updateMany({
        where: { connectionId },
        data: {
          connectionStatus: LabClinicConnectionStatus.NOT_CONNECTED,
          connectionId: null,
          remoteTenantId: null,
          remoteBranchId: null,
          connectedClinicId: null,
          rejectedReason: null,
          requestedAt: null,
          integrationDate: null,
          disconnectedAt: null,
        },
      }),
      tx.clinicLab.updateMany({
        where: { connectionId },
        data: {
          connectionStatus: LabClinicConnectionStatus.NOT_CONNECTED,
          connectionId: null,
          remoteTenantId: null,
          remoteBranchId: null,
          externalLabId: null,
          rejectedReason: null,
          requestedAt: null,
          integrationDate: null,
          disconnectedAt: null,
        },
      }),
    ]);
    await tx.labClinicConnection.delete({ where: { id: connectionId } });
  }

  /**
   * Resolve the associated counterparty branch (if one exists) when deleting a non-CONNECTED local partner entry.
   */
  private async resolveCounterpartyForDelete(params: {
    otherSide: ConnectionSide;
    sourceBranchId: string;
    sourcePartnerCode: string | null;
    deletedRecord: {
      name: string;
      websiteUrl: string;
      partnerCode?: string | null;
      connectionId?: string | null;
      remoteTenantId?: string | null;
      remoteBranchId?: string | null;
    };
  }): Promise<{ tenantId: string; branchId: string; branchName: string } | null> {
    const { otherSide, sourceBranchId, sourcePartnerCode, deletedRecord } = params;

    if (deletedRecord.connectionId) {
      const conn = await this.prisma.labClinicConnection.findUnique({
        where: { id: deletedRecord.connectionId },
        include: {
          labBranch: { select: { id: true, name: true, tenantId: true } },
          clinicBranch: { select: { id: true, name: true, tenantId: true } },
        },
      });
      if (conn) {
        const partnerBranch =
          otherSide === ConnectionSide.LAB ? conn.labBranch : conn.clinicBranch;
        if (partnerBranch) {
          return {
            tenantId: partnerBranch.tenantId,
            branchId: partnerBranch.id,
            branchName: partnerBranch.name,
          };
        }
      }
    }

    if (deletedRecord.remoteBranchId) {
      const branch = await this.prisma.branch.findFirst({
        where: {
          id: deletedRecord.remoteBranchId,
          ...(deletedRecord.remoteTenantId ? { tenantId: deletedRecord.remoteTenantId } : {}),
          moduleKey: otherSide,
        },
        select: { id: true, tenantId: true, name: true },
      });
      if (branch) {
        return { tenantId: branch.tenantId, branchId: branch.id, branchName: branch.name };
      }
    }

    if (deletedRecord.partnerCode?.trim()) {
      const code = deletedRecord.partnerCode.trim().toUpperCase();
      const branch = await this.prisma.branch.findFirst({
        where: {
          partnerCode: code,
          moduleKey: otherSide,
          status: BranchStatus.ACTIVE,
        },
        select: { id: true, tenantId: true, name: true },
      });
      if (branch) {
        return { tenantId: branch.tenantId, branchId: branch.id, branchName: branch.name };
      }
    }

    if (deletedRecord.websiteUrl?.trim()) {
      const slug = extractTenantSlugFromUrl(deletedRecord.websiteUrl, this.getBaseDomain());
      if (slug) {
        const tenant = await this.prisma.tenant.findFirst({
          where: { slug, status: TenantStatus.ACTIVE },
          select: { id: true },
        });
        if (tenant) {
          const otherModel = otherSide === ConnectionSide.LAB ? 'labClinic' : 'clinicLab';
          const linkedCounterpartyRow = await (this.prisma as any)[otherModel].findFirst({
            where: {
              tenantId: tenant.id,
              connectionStatus: { not: LabClinicConnectionStatus.CONNECTED },
              OR: [
                { remoteBranchId: sourceBranchId },
                ...(sourcePartnerCode ? [{ partnerCode: sourcePartnerCode }] : []),
              ],
            },
            select: { branchId: true },
          });

          if (linkedCounterpartyRow?.branchId) {
            const matchedBranch = await this.prisma.branch.findUnique({
              where: { id: linkedCounterpartyRow.branchId },
              select: { id: true, tenantId: true, name: true },
            });
            if (matchedBranch) {
              return {
                tenantId: matchedBranch.tenantId,
                branchId: matchedBranch.id,
                branchName: matchedBranch.name,
              };
            }
          }

          const candidateBranches = await this.prisma.branch.findMany({
            where: {
              tenantId: tenant.id,
              moduleKey: otherSide,
              status: BranchStatus.ACTIVE,
            },
            select: { id: true, tenantId: true, name: true },
          });

          const byName = candidateBranches.find(
            (b) => b.name.toLowerCase() === deletedRecord.name.trim().toLowerCase(),
          );
          if (byName) {
            return { tenantId: byName.tenantId, branchId: byName.id, branchName: byName.name };
          }
          if (candidateBranches.length === 1) {
            const single = candidateBranches[0];
            return { tenantId: single.tenantId, branchId: single.id, branchName: single.name };
          }
        }
      }
    }

    return null;
  }
}
