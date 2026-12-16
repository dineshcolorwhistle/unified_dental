import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  BranchStatus,
  Prisma,
  RegistrationRequestStatus,
  RegistrationTargetRole,
  TenantStatus,
  UserStatus,
} from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthenticatedUser } from '../../shared/common/decorators/current-user.decorator';
import { LabUsersService } from '../../modules/lab/users/lab-users.service';
import { ClinicUsersService } from '../../modules/clinic/users/clinic-users.service';
import { SubmitPublicRegistrationDto } from './dto/submit-public-registration.dto';
import { QueryRegistrationRequestsDto } from './dto/query-registration-requests.dto';
import { ApproveRegistrationRequestDto } from './dto/approve-registration-request.dto';
import { RejectRegistrationRequestDto } from './dto/reject-registration-request.dto';

interface RoleMetadata {
  moduleKey: 'LAB' | 'CLINIC';
  scopeType: 'TENANT' | 'BRANCH';
  roleSlug: string;
  approverRoleSlug?: string;
  displayNameEn: string;
  displayNameEs: string;
}

const ROLE_METADATA: Record<RegistrationTargetRole, RoleMetadata> = {
  [RegistrationTargetRole.LAB_ADMIN]: {
    moduleKey: 'LAB',
    scopeType: 'TENANT',
    roleSlug: 'lab-admin',
    displayNameEn: 'Lab Administrator',
    displayNameEs: 'Administrador de Laboratorio',
  },
  [RegistrationTargetRole.CLINIC_ADMIN]: {
    moduleKey: 'CLINIC',
    scopeType: 'TENANT',
    roleSlug: 'clinic-admin',
    displayNameEn: 'Clinic Administrator',
    displayNameEs: 'Administrador de Clínica',
  },
  [RegistrationTargetRole.LAB_TECHNICIAN]: {
    moduleKey: 'LAB',
    scopeType: 'BRANCH',
    roleSlug: 'lab-technician',
    approverRoleSlug: 'lab-admin',
    displayNameEn: 'Lab Technician',
    displayNameEs: 'Técnico de Laboratorio',
  },
  [RegistrationTargetRole.CLINIC_STAFF]: {
    moduleKey: 'CLINIC',
    scopeType: 'BRANCH',
    roleSlug: 'clinic-staff',
    approverRoleSlug: 'clinic-admin',
    displayNameEn: 'Clinic Staff',
    displayNameEs: 'Personal de Clínica',
  },
};

interface ActorAuthContext {
  tenantId: string;
  branchId: string | null;
  canManage: boolean;
  isTenantAdmin: boolean;
  meta: RoleMetadata;
}

@Injectable()
export class UserRegistrationService {
  private readonly logger = new Logger(UserRegistrationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly labUsersService: LabUsersService,
    private readonly clinicUsersService: ClinicUsersService,
  ) {}

  private generateOpaqueToken(): string {
    return crypto.randomBytes(24).toString('base64url');
  }

  private buildScopeKey(
    tenantId: string,
    branchId: string | null,
    targetRole: RegistrationTargetRole,
  ): string {
    return `${tenantId}:${branchId ?? 'TENANT'}:${targetRole}`;
  }

  private async assertModuleEnabled(tenantId: string, moduleKey: 'LAB' | 'CLINIC') {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: {
        modules: {
          where: { isEnabled: true },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant organization '${tenantId}' not found`);
    }

    const enabled = tenant.modules.some(
      (m) => m.moduleKey.toUpperCase() === moduleKey,
    );
    if (!enabled) {
      throw new BadRequestException(
        `The ${moduleKey === 'LAB' ? 'Dental Lab' : 'Dental Clinic'} module is not enabled for this organization.`,
      );
    }

    return tenant;
  }

  /**
   * Enforce role-specific authorization aligned with existing direct user creation rules.
   */
  private async resolveActorAuthorization(
    actor: AuthenticatedUser,
    tenantId: string | undefined,
    targetRole: RegistrationTargetRole,
    mode: 'READ' | 'WRITE',
  ): Promise<ActorAuthContext> {
    if (!tenantId) {
      throw new BadRequestException('Active organization context is required');
    }

    const meta = ROLE_METADATA[targetRole];
    if (!meta) {
      throw new BadRequestException('Unsupported registration role');
    }

    await this.assertModuleEnabled(tenantId, meta.moduleKey);

    const isTenantAdmin = await this.labUsersService.isTenantAdminUser(actor, tenantId);

    if (meta.scopeType === 'TENANT') {
      if (meta.moduleKey === 'LAB') {
        await this.labUsersService.assertTenantAdmin(actor, tenantId);
      } else {
        await this.clinicUsersService.assertTenantAdmin(actor, tenantId);
      }
      return {
        tenantId,
        branchId: null,
        canManage: true,
        isTenantAdmin: true,
        meta,
      };
    }

    // Branch-scoped roles: LAB_TECHNICIAN (Lab Admin) & CLINIC_STAFF (Clinic Admin)
    if (mode === 'READ' && isTenantAdmin) {
      return {
        tenantId,
        branchId: null,
        canManage: false,
        isTenantAdmin: true,
        meta,
      };
    }

    if (targetRole === RegistrationTargetRole.LAB_TECHNICIAN) {
      const branchId = await this.labUsersService.assertLabAdmin(actor, tenantId);
      return {
        tenantId,
        branchId,
        canManage: true,
        isTenantAdmin,
        meta,
      };
    }

    // CLINIC_STAFF
    await this.clinicUsersService.rejectTenantAdminFromStaffAndDoctor(actor, tenantId);
    const branchId = await this.clinicUsersService.assertClinicAdmin(actor, tenantId);
    return {
      tenantId,
      branchId,
      canManage: true,
      isTenantAdmin,
      meta,
    };
  }

  /**
   * Retrieve or auto-provision the active registration QR record for the authorized role/scope.
   */
  async getOrCreateQr(actor: AuthenticatedUser, targetRole: RegistrationTargetRole) {
    const auth = await this.resolveActorAuthorization(
      actor,
      actor.activeTenantId,
      targetRole,
      'WRITE',
    );
    const scopeKey = this.buildScopeKey(auth.tenantId, auth.branchId, targetRole);

    let qr = await this.prisma.userRegistrationQr.findUnique({
      where: { scopeKey },
      include: {
        tenant: { select: { id: true, name: true, slug: true } },
        branch: { select: { id: true, name: true, code: true } },
      },
    });

    if (!qr) {
      qr = await this.prisma.userRegistrationQr.create({
        data: {
          tenantId: auth.tenantId,
          branchId: auth.branchId,
          moduleKey: auth.meta.moduleKey,
          targetRole,
          scopeKey,
          token: this.generateOpaqueToken(),
          isActive: true,
          createdById: actor.id,
        },
        include: {
          tenant: { select: { id: true, name: true, slug: true } },
          branch: { select: { id: true, name: true, code: true } },
        },
      });
    } else if (!qr.isActive) {
      qr = await this.prisma.userRegistrationQr.update({
        where: { id: qr.id },
        data: { isActive: true },
        include: {
          tenant: { select: { id: true, name: true, slug: true } },
          branch: { select: { id: true, name: true, code: true } },
        },
      });
    }

    const activeBranchCount = await this.prisma.branch.count({
      where: {
        tenantId: auth.tenantId,
        moduleKey: auth.meta.moduleKey,
        status: BranchStatus.ACTIVE,
      },
    });

    return {
      id: qr.id,
      token: qr.token,
      targetRole: qr.targetRole,
      moduleKey: qr.moduleKey,
      isActive: qr.isActive,
      regeneratedAt: qr.regeneratedAt,
      createdAt: qr.createdAt,
      tenant: qr.tenant,
      branch: qr.branch,
      branchCount: activeBranchCount,
      registrationPath: `/register/qr/${qr.token}`,
    };
  }

  /**
   * Rotate the registration QR token for the authorized role/scope, invalidating prior QR links.
   */
  async regenerateQr(actor: AuthenticatedUser, targetRole: RegistrationTargetRole) {
    const auth = await this.resolveActorAuthorization(
      actor,
      actor.activeTenantId,
      targetRole,
      'WRITE',
    );
    const scopeKey = this.buildScopeKey(auth.tenantId, auth.branchId, targetRole);
    const newToken = this.generateOpaqueToken();

    const qr = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.userRegistrationQr.findUnique({ where: { scopeKey } });
      const record = existing
        ? await tx.userRegistrationQr.update({
            where: { id: existing.id },
            data: {
              token: newToken,
              isActive: true,
              regeneratedAt: new Date(),
              createdById: actor.id,
            },
            include: {
              tenant: { select: { id: true, name: true, slug: true } },
              branch: { select: { id: true, name: true, code: true } },
            },
          })
        : await tx.userRegistrationQr.create({
            data: {
              tenantId: auth.tenantId,
              branchId: auth.branchId,
              moduleKey: auth.meta.moduleKey,
              targetRole,
              scopeKey,
              token: newToken,
              isActive: true,
              regeneratedAt: new Date(),
              createdById: actor.id,
            },
            include: {
              tenant: { select: { id: true, name: true, slug: true } },
              branch: { select: { id: true, name: true, code: true } },
            },
          });

      await tx.auditLog.create({
        data: {
          tenantId: auth.tenantId,
          branchId: auth.branchId,
          userId: actor.id,
          action: 'REGENERATE_REGISTRATION_QR',
          resourceType: 'USER_REGISTRATION_QR',
          resourceId: record.id,
          moduleKey: auth.meta.moduleKey,
          newValues: {
            targetRole,
            branchId: auth.branchId,
            regeneratedAt: record.regeneratedAt,
          },
        },
      });

      return record;
    });

    const activeBranchCount = await this.prisma.branch.count({
      where: {
        tenantId: auth.tenantId,
        moduleKey: auth.meta.moduleKey,
        status: BranchStatus.ACTIVE,
      },
    });

    return {
      id: qr.id,
      token: qr.token,
      targetRole: qr.targetRole,
      moduleKey: qr.moduleKey,
      isActive: qr.isActive,
      regeneratedAt: qr.regeneratedAt,
      createdAt: qr.createdAt,
      tenant: qr.tenant,
      branch: qr.branch,
      branchCount: activeBranchCount,
      registrationPath: `/register/qr/${qr.token}`,
    };
  }

  /**
   * Resolve and validate a public registration QR token with strict tenant/module/branch guards.
   */
  private async resolveValidatedPublicQr(qrToken: string, requestTenantId?: string) {
    const trimmed = qrToken?.trim();
    if (!trimmed) {
      throw new BadRequestException('Registration QR token is required');
    }

    const qr = await this.prisma.userRegistrationQr.findUnique({
      where: { token: trimmed },
      include: {
        tenant: {
          include: {
            plan: true,
            modules: { where: { isEnabled: true } },
          },
        },
        branch: {
          select: {
            id: true,
            name: true,
            code: true,
            status: true,
            moduleKey: true,
          },
        },
      },
    });

    if (!qr || !qr.isActive) {
      throw new NotFoundException('This registration QR link is invalid or has been replaced.');
    }

    if (requestTenantId && requestTenantId !== qr.tenantId) {
      throw new NotFoundException('This registration QR link does not belong to this organization portal.');
    }

    if (!qr.tenant || qr.tenant.status !== TenantStatus.ACTIVE) {
      throw new BadRequestException('This organization portal is not currently active.');
    }

    const meta = ROLE_METADATA[qr.targetRole];
    const moduleEnabled = qr.tenant.modules.some(
      (m) => m.moduleKey.toUpperCase() === meta.moduleKey,
    );
    if (!moduleEnabled) {
      throw new BadRequestException('This registration module is currently unavailable for the organization.');
    }

    if (meta.scopeType === 'BRANCH') {
      if (!qr.branch || qr.branch.status !== BranchStatus.ACTIVE) {
        throw new BadRequestException('The target branch for this registration QR code is no longer active.');
      }
    }

    return { qr, meta };
  }

  /**
   * Public metadata endpoint for QR registration page (unauthenticated).
   */
  async getPublicRegistrationContext(qrToken: string, requestTenantId?: string) {
    const { qr, meta } = await this.resolveValidatedPublicQr(qrToken, requestTenantId);

    const activeBranches =
      meta.scopeType === 'TENANT'
        ? await this.prisma.branch.findMany({
            where: {
              tenantId: qr.tenantId,
              moduleKey: meta.moduleKey,
              status: BranchStatus.ACTIVE,
            },
            select: {
              id: true,
              name: true,
              code: true,
              isDefault: true,
            },
            orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
          })
        : [];

    const logoUrl = (qr.tenant.settings as Record<string, any> | null)?.logoUrl || null;

    return {
      valid: true,
      targetRole: qr.targetRole,
      moduleKey: meta.moduleKey,
      scopeType: meta.scopeType,
      tenant: {
        name: qr.tenant.name,
        slug: qr.tenant.slug,
        logoUrl,
      },
      branch: qr.branch
        ? {
            id: qr.branch.id,
            name: qr.branch.name,
            code: qr.branch.code,
          }
        : null,
      branches: activeBranches,
    };
  }

  /**
   * Public submission endpoint (unauthenticated).
   * Stores a PENDING UserRegistrationRequest without creating a User or sending password-reset email.
   */
  async submitPublicRegistration(
    qrToken: string,
    dto: SubmitPublicRegistrationDto,
    requestTenantId?: string,
    ipAddress?: string,
  ) {
    const { qr, meta } = await this.resolveValidatedPublicQr(qrToken, requestTenantId);

    const firstName = dto.firstName.trim();
    const lastName = dto.lastName?.trim() || null;
    const email = dto.email.toLowerCase().trim();
    const phoneCountryCode = dto.phoneCountryCode?.trim() || '+52';
    const phoneNumber = dto.phoneNumber?.trim() || null;
    const roleTitle =
      qr.targetRole === RegistrationTargetRole.CLINIC_STAFF
        ? dto.roleTitle?.trim() || null
        : null;
    const preferredLocale = dto.preferredLocale === 'es' ? 'es' : 'en';

    if (meta.scopeType === 'BRANCH' && !lastName) {
      throw new BadRequestException('Last name is required for this registration role.');
    }

    // Resolve target branch
    let targetBranchId: string;
    let targetBranchSummary: { id: string; name: string; code: string | null };

    if (meta.scopeType === 'TENANT') {
      if (!dto.branchId?.trim()) {
        throw new BadRequestException('Please select a branch to register for.');
      }
      const branch = await this.prisma.branch.findFirst({
        where: {
          id: dto.branchId.trim(),
          tenantId: qr.tenantId,
          moduleKey: meta.moduleKey,
          status: BranchStatus.ACTIVE,
        },
        select: { id: true, name: true, code: true },
      });
      if (!branch) {
        throw new BadRequestException('The selected branch is invalid or no longer active.');
      }
      targetBranchId = branch.id;
      targetBranchSummary = branch;
    } else {
      targetBranchId = qr.branchId!;
      targetBranchSummary = {
        id: qr.branch!.id,
        name: qr.branch!.name,
        code: qr.branch!.code,
      };
    }

    // Check organization member capacity without exposing internal plan limits
    const currentMemberCount = await this.prisma.tenantMembership.count({
      where: { tenantId: qr.tenantId },
    });
    const effectiveMaxMembers =
      qr.tenant.maxMembers !== null && qr.tenant.maxMembers !== undefined
        ? Number(qr.tenant.maxMembers)
        : qr.tenant.plan?.memberCount !== null && qr.tenant.plan?.memberCount !== undefined
        ? Number(qr.tenant.plan.memberCount)
        : 10;

    if (currentMemberCount >= effectiveMaxMembers) {
      throw new BadRequestException(
        'Registration is currently unavailable for this organization. Please contact your organization administrator.',
      );
    }

    // Check existing tenant membership
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { tenantId: qr.tenantId },
        },
      },
    });

    if (existingUser && existingUser.memberships.length > 0) {
      throw new ConflictException(
        'An account with this email address is already registered in this organization.',
      );
    }

    // Check duplicate pending request for same tenant + email + targetRole
    const existingPending = await this.prisma.userRegistrationRequest.findFirst({
      where: {
        tenantId: qr.tenantId,
        email,
        targetRole: qr.targetRole,
        status: RegistrationRequestStatus.PENDING,
      },
    });

    if (existingPending) {
      throw new ConflictException(
        'A pending registration request with this email address has already been submitted and is awaiting administrator review.',
      );
    }

    const createdRequest = await this.prisma.$transaction(async (tx) => {
      const reqRecord = await tx.userRegistrationRequest.create({
        data: {
          tenantId: qr.tenantId,
          branchId: targetBranchId,
          qrId: qr.id,
          moduleKey: meta.moduleKey,
          targetRole: qr.targetRole,
          firstName,
          lastName,
          email,
          phoneCountryCode,
          phoneNumber,
          roleTitle,
          preferredLocale,
          status: RegistrationRequestStatus.PENDING,
          submittedIp: ipAddress || null,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId: qr.tenantId,
          branchId: targetBranchId,
          action: 'SUBMIT_QR_USER_REGISTRATION',
          resourceType: 'USER_REGISTRATION_REQUEST',
          resourceId: reqRecord.id,
          moduleKey: meta.moduleKey,
          ipAddress: ipAddress || null,
          newValues: {
            email,
            firstName,
            lastName,
            targetRole: qr.targetRole,
            branchId: targetBranchId,
            branchName: targetBranchSummary.name,
            roleTitle,
          },
        },
      });

      return reqRecord;
    });

    const fullName = `${firstName} ${lastName || ''}`.trim();

    // Dispatch non-blocking real-time notifications to authorized approvers
    try {
      await this.notifyApproversOfNewRequest({
        tenantId: qr.tenantId,
        branchId: targetBranchId,
        branchName: targetBranchSummary.name,
        targetRole: qr.targetRole,
        moduleKey: meta.moduleKey,
        requestId: createdRequest.id,
        applicantName: fullName,
        applicantEmail: email,
      });
    } catch (notifyErr: any) {
      this.logger.warn(`Failed to notify approvers for QR registration ${createdRequest.id}: ${notifyErr?.message}`);
    }

    return {
      id: createdRequest.id,
      status: createdRequest.status,
      targetRole: createdRequest.targetRole,
      moduleKey: createdRequest.moduleKey,
      firstName: createdRequest.firstName,
      lastName: createdRequest.lastName,
      fullName,
      email: createdRequest.email,
      branch: targetBranchSummary,
      tenant: {
        name: qr.tenant.name,
        slug: qr.tenant.slug,
      },
      createdAt: createdRequest.createdAt,
    };
  }

  private async notifyApproversOfNewRequest(params: {
    tenantId: string;
    branchId: string;
    branchName: string;
    targetRole: RegistrationTargetRole;
    moduleKey: 'LAB' | 'CLINIC';
    requestId: string;
    applicantName: string;
    applicantEmail: string;
  }) {
    const meta = ROLE_METADATA[params.targetRole];
    const recipientIds = new Set<string>();

    if (meta.scopeType === 'TENANT') {
      const [owners, adminRoles] = await Promise.all([
        this.prisma.tenantMembership.findMany({
          where: {
            tenantId: params.tenantId,
            isOwner: true,
            status: UserStatus.ACTIVE,
            user: { status: UserStatus.ACTIVE },
          },
          select: { userId: true },
        }),
        this.prisma.userRole.findMany({
          where: {
            tenantId: params.tenantId,
            role: { slug: { in: ['tenant-admin', 'admin', 'administrator'] } },
            user: {
              status: UserStatus.ACTIVE,
              memberships: { some: { tenantId: params.tenantId, status: UserStatus.ACTIVE } },
            },
          },
          select: { userId: true },
        }),
      ]);
      owners.forEach((o) => recipientIds.add(o.userId));
      adminRoles.forEach((r) => recipientIds.add(r.userId));
    } else if (meta.approverRoleSlug) {
      const branchAdminRoles = await this.prisma.userRole.findMany({
        where: {
          tenantId: params.tenantId,
          role: { slug: meta.approverRoleSlug },
          user: {
            status: UserStatus.ACTIVE,
            memberships: { some: { tenantId: params.tenantId, status: UserStatus.ACTIVE } },
            OR: [
              { userRoles: { some: { tenantId: params.tenantId, branchId: params.branchId } } },
              { userBranches: { some: { branchId: params.branchId } } },
            ],
          },
        },
        select: { userId: true },
      });
      branchAdminRoles.forEach((r) => recipientIds.add(r.userId));
    }

    const title = `New ${meta.displayNameEn} Registration Request`;
    const body = `${params.applicantName} (${params.applicantEmail}) submitted a registration request for ${params.branchName}.`;

    await Promise.all(
      Array.from(recipientIds).map((userId) =>
        this.notificationsService.create({
          tenantId: params.tenantId,
          userId,
          moduleKey: params.moduleKey,
          type: 'USER_REGISTRATION_REQUEST',
          title,
          body,
          data: {
            templateKey: 'USER_REGISTRATION_REQUEST',
            targetRole: params.targetRole,
            moduleKey: params.moduleKey,
            requestId: params.requestId,
            branchId: params.branchId,
            branchName: params.branchName,
            applicantName: params.applicantName,
            applicantEmail: params.applicantEmail,
          },
        }),
      ),
    );
  }

  /**
   * List incoming registration requests with pagination, search, status filter, and status counts.
   */
  async listRequests(actor: AuthenticatedUser, query: QueryRegistrationRequestsDto) {
    const auth = await this.resolveActorAuthorization(
      actor,
      actor.activeTenantId,
      query.targetRole,
      'READ',
    );

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const baseWhere: Prisma.UserRegistrationRequestWhereInput = {
      tenantId: auth.tenantId,
      targetRole: query.targetRole,
    };

    if (auth.branchId) {
      baseWhere.branchId = auth.branchId;
    } else if (query.branchId && query.branchId !== 'all') {
      baseWhere.branchId = query.branchId;
    }

    // Status counts for stage pills
    const groupedCounts = await this.prisma.userRegistrationRequest.groupBy({
      by: ['status'],
      where: baseWhere,
      _count: { _all: true },
    });

    const countMap: Record<RegistrationRequestStatus, number> = {
      PENDING: 0,
      APPROVED: 0,
      REJECTED: 0,
    };
    for (const row of groupedCounts) {
      countMap[row.status] = row._count._all;
    }
    const allCount = countMap.PENDING + countMap.APPROVED + countMap.REJECTED;

    const listWhere: Prisma.UserRegistrationRequestWhereInput = { ...baseWhere };
    const statusFilter = query.status || 'PENDING';
    if (statusFilter !== 'ALL') {
      listWhere.status = statusFilter as RegistrationRequestStatus;
    }

    if (query.search?.trim()) {
      const q = query.search.trim();
      listWhere.OR = [
        { firstName: { contains: q, mode: 'insensitive' } },
        { lastName: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { phoneNumber: { contains: q, mode: 'insensitive' } },
        { roleTitle: { contains: q, mode: 'insensitive' } },
        { branch: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.userRegistrationRequest.count({ where: listWhere }),
      this.prisma.userRegistrationRequest.findMany({
        where: listWhere,
        include: {
          branch: { select: { id: true, name: true, code: true } },
          reviewedBy: { select: { id: true, name: true, email: true } },
          createdUser: { select: { id: true, name: true, email: true, status: true } },
        },
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    return {
      items: items.map((item) => ({
        id: item.id,
        targetRole: item.targetRole,
        moduleKey: item.moduleKey,
        firstName: item.firstName,
        lastName: item.lastName,
        fullName: `${item.firstName} ${item.lastName || ''}`.trim(),
        email: item.email,
        phoneCountryCode: item.phoneCountryCode,
        phoneNumber: item.phoneNumber,
        phone: item.phoneNumber
          ? `${item.phoneCountryCode || '+52'} ${item.phoneNumber}`
          : null,
        roleTitle: item.roleTitle,
        preferredLocale: item.preferredLocale,
        status: item.status,
        rejectionReason: item.rejectionReason,
        reviewedAt: item.reviewedAt,
        reviewedBy: item.reviewedBy,
        createdUser: item.createdUser,
        branch: item.branch,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      counts: {
        all: allCount,
        pending: countMap.PENDING,
        approved: countMap.APPROVED,
        rejected: countMap.REJECTED,
      },
      canManage: auth.canManage,
    };
  }

  /**
   * Approve a PENDING QR registration request:
   * Atomically creates the role user via existing business rules and dispatches password-setup email.
   */
  async approveRequest(
    actor: AuthenticatedUser,
    requestId: string,
    dto: ApproveRegistrationRequestDto,
  ) {
    const tenantId = actor.activeTenantId;
    if (!tenantId) {
      throw new BadRequestException('Active organization context is required');
    }

    const request = await this.prisma.userRegistrationRequest.findFirst({
      where: { id: requestId, tenantId },
    });

    if (!request) {
      throw new NotFoundException('Registration request not found in this organization.');
    }

    const auth = await this.resolveActorAuthorization(
      actor,
      tenantId,
      request.targetRole,
      'WRITE',
    );

    if (auth.branchId && request.branchId !== auth.branchId) {
      throw new ForbiddenException('You can only approve registration requests for your assigned branch.');
    }

    if (request.status !== RegistrationRequestStatus.PENDING) {
      throw new BadRequestException('This registration request has already been processed.');
    }

    const effectiveAdminBranchId = dto.branchId?.trim() || request.branchId || '';
    const effectiveRoleTitle =
      dto.roleTitle !== undefined
        ? dto.roleTitle.trim() || undefined
        : request.roleTitle || undefined;

    const txResult = await this.prisma.$transaction(async (tx) => {
      // Atomic claim to prevent concurrent double-approval race conditions
      const claim = await tx.userRegistrationRequest.updateMany({
        where: {
          id: requestId,
          tenantId,
          status: RegistrationRequestStatus.PENDING,
          ...(auth.branchId ? { branchId: auth.branchId } : {}),
        },
        data: {
          status: RegistrationRequestStatus.APPROVED,
          reviewedById: actor.id,
          reviewedAt: new Date(),
        },
      });

      if (claim.count === 0) {
        throw new BadRequestException('This registration request has already been processed.');
      }

      const provisioningOptions = {
        preferredLocale: request.preferredLocale || actor.locale || 'en',
        source: 'QR_REGISTRATION' as const,
        registrationRequestId: request.id,
      };

      let provisionedUser: any;
      let provisionedTenant: any;
      let provisionedBranch: any;

      switch (request.targetRole) {
        case RegistrationTargetRole.LAB_ADMIN: {
          const res = await this.labUsersService.provisionLabAdminInTx(
            tx,
            {
              firstName: request.firstName,
              lastName: request.lastName || undefined,
              email: request.email,
              phoneCountryCode: request.phoneCountryCode || '+52',
              phoneNumber: request.phoneNumber || undefined,
              branchId: effectiveAdminBranchId,
              isDefaultAdmin: dto.isDefaultAdmin,
            },
            tenantId,
            actor,
            provisioningOptions,
          );
          provisionedUser = res.user;
          provisionedTenant = res.tenant;
          provisionedBranch = res.branch;
          break;
        }
        case RegistrationTargetRole.CLINIC_ADMIN: {
          const res = await this.clinicUsersService.provisionClinicAdminInTx(
            tx,
            {
              firstName: request.firstName,
              lastName: request.lastName || undefined,
              email: request.email,
              phoneCountryCode: request.phoneCountryCode || '+52',
              phoneNumber: request.phoneNumber || undefined,
              branchId: effectiveAdminBranchId,
              isDefaultAdmin: dto.isDefaultAdmin,
            },
            tenantId,
            actor,
            provisioningOptions,
          );
          provisionedUser = res.user;
          provisionedTenant = res.tenant;
          provisionedBranch = res.branch;
          break;
        }
        case RegistrationTargetRole.LAB_TECHNICIAN: {
          if (!request.lastName?.trim()) {
            throw new BadRequestException('Last name is required to approve a Lab Technician.');
          }
          const res = await this.labUsersService.provisionLabTechnicianInTx(
            tx,
            {
              firstName: request.firstName,
              lastName: request.lastName,
              email: request.email,
              phoneCountryCode: request.phoneCountryCode || '+52',
              phoneNumber: request.phoneNumber || undefined,
              isDefaultTechnician: dto.isDefaultTechnician,
            },
            tenantId,
            auth.branchId!,
            actor,
            provisioningOptions,
          );
          provisionedUser = res.user;
          provisionedTenant = res.tenant;
          provisionedBranch = res.branch;
          break;
        }
        case RegistrationTargetRole.CLINIC_STAFF: {
          if (!request.lastName?.trim()) {
            throw new BadRequestException('Last name is required to approve Clinic Staff.');
          }
          const res = await this.clinicUsersService.provisionClinicStaffInTx(
            tx,
            {
              firstName: request.firstName,
              lastName: request.lastName,
              email: request.email,
              phoneCountryCode: request.phoneCountryCode || '+52',
              phoneNumber: request.phoneNumber || undefined,
              roleTitle: effectiveRoleTitle,
            },
            tenantId,
            auth.branchId!,
            actor,
            provisioningOptions,
          );
          provisionedUser = res.user;
          provisionedTenant = res.tenant;
          provisionedBranch = res.branch;
          break;
        }
      }

      const updatedRequest = await tx.userRegistrationRequest.update({
        where: { id: request.id },
        data: {
          createdUserId: provisionedUser.id,
          branchId: provisionedBranch.id,
          ...(request.targetRole === RegistrationTargetRole.CLINIC_STAFF
            ? { roleTitle: effectiveRoleTitle || null }
            : {}),
        },
        include: {
          branch: { select: { id: true, name: true, code: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          branchId: provisionedBranch.id,
          userId: actor.id,
          action: 'APPROVE_USER_REGISTRATION_REQUEST',
          resourceType: 'USER_REGISTRATION_REQUEST',
          resourceId: request.id,
          moduleKey: auth.meta.moduleKey,
          newValues: {
            targetRole: request.targetRole,
            email: provisionedUser.email,
            createdUserId: provisionedUser.id,
            branchId: provisionedBranch.id,
            branchName: provisionedBranch.name,
          },
        },
      });

      return {
        updatedRequest,
        user: provisionedUser,
        tenant: provisionedTenant,
        branch: provisionedBranch,
      };
    });

    // Dispatch welcome / password reset email strictly AFTER transaction commits
    const emailPayload = {
      userId: txResult.user.id,
      email: txResult.user.email,
      name: txResult.user.name,
      tenantName: txResult.tenant.name,
      tenantSlug: txResult.tenant.slug,
      locale: request.preferredLocale || txResult.user.locale || actor.locale || 'en',
      roleDisplayNameEn: auth.meta.displayNameEn,
      roleDisplayNameEs: auth.meta.displayNameEs,
    };

    if (auth.meta.moduleKey === 'LAB') {
      await this.labUsersService.dispatchWelcomeInviteEmail(emailPayload);
    } else {
      await this.clinicUsersService.dispatchWelcomeInviteEmail(emailPayload);
    }

    return {
      success: true,
      requestId: txResult.updatedRequest.id,
      status: txResult.updatedRequest.status,
      user: {
        id: txResult.user.id,
        email: txResult.user.email,
        name: txResult.user.name,
        status: txResult.user.status,
        branch: txResult.updatedRequest.branch,
      },
      message: `${auth.meta.displayNameEn} approved and created. Password setup email has been dispatched.`,
    };
  }

  /**
   * Reject a PENDING QR registration request without creating a user or sending email.
   */
  async rejectRequest(
    actor: AuthenticatedUser,
    requestId: string,
    dto: RejectRegistrationRequestDto,
  ) {
    const tenantId = actor.activeTenantId;
    if (!tenantId) {
      throw new BadRequestException('Active organization context is required');
    }

    const request = await this.prisma.userRegistrationRequest.findFirst({
      where: { id: requestId, tenantId },
    });

    if (!request) {
      throw new NotFoundException('Registration request not found in this organization.');
    }

    const auth = await this.resolveActorAuthorization(
      actor,
      tenantId,
      request.targetRole,
      'WRITE',
    );

    if (auth.branchId && request.branchId !== auth.branchId) {
      throw new ForbiddenException('You can only reject registration requests for your assigned branch.');
    }

    if (request.status !== RegistrationRequestStatus.PENDING) {
      throw new BadRequestException('This registration request has already been processed.');
    }

    const rejectionReason = dto.reason?.trim() || null;

    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.userRegistrationRequest.updateMany({
        where: {
          id: requestId,
          tenantId,
          status: RegistrationRequestStatus.PENDING,
          ...(auth.branchId ? { branchId: auth.branchId } : {}),
        },
        data: {
          status: RegistrationRequestStatus.REJECTED,
          rejectionReason,
          reviewedById: actor.id,
          reviewedAt: new Date(),
        },
      });

      if (updated.count === 0) {
        throw new BadRequestException('This registration request has already been processed.');
      }

      await tx.auditLog.create({
        data: {
          tenantId,
          branchId: request.branchId,
          userId: actor.id,
          action: 'REJECT_USER_REGISTRATION_REQUEST',
          resourceType: 'USER_REGISTRATION_REQUEST',
          resourceId: request.id,
          moduleKey: auth.meta.moduleKey,
          newValues: {
            targetRole: request.targetRole,
            email: request.email,
            rejectionReason,
          },
        },
      });
    });

    return {
      success: true,
      requestId: request.id,
      status: RegistrationRequestStatus.REJECTED,
      message: 'Registration request rejected.',
    };
  }
}
