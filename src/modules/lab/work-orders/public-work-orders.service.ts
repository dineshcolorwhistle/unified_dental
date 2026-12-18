import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import {
  BranchStatus,
  Prisma,
  TenantStatus,
  UserStatus,
  WorkOrderPublicLinkStatus,
  WorkOrderStatus,
} from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { AuditService } from '../../../core/audit/audit.service';
import { NotificationsService } from '../../../core/notifications/notifications.service';
import { NotificationsGateway } from '../../../core/notifications/notifications.gateway';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import { DEFAULT_TIMEZONE, parseCalendarDate } from '../../../shared/common/utils/timezone.util';
import { WorkOrdersService } from './work-orders.service';
import { generateFolioNumber } from './utils/folio.util';
import { syncWorkOrderFinancials } from './utils/work-order-financials.util';
import {
  CreateWorkOrderPublicLinkDto,
  QueryPublicLinkDoctorsDto,
  SubmitPublicWorkOrderDto,
} from './dto';

const PUBLIC_LINK_TTL_MINUTES = 30;
const PUBLIC_LINK_TTL_MS = PUBLIC_LINK_TTL_MINUTES * 60 * 1000;

@Injectable()
export class PublicWorkOrdersService {
  private readonly logger = new Logger(PublicWorkOrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly workOrdersService: WorkOrdersService,
  ) {}

  private generateOpaqueToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }

  /**
   * Ensure the tenant exists, is ACTIVE, and has the LAB module enabled.
   */
  private async assertLabModuleActive(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        modules: {
          where: { isEnabled: true },
          select: { moduleKey: true },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException(`Organization "${tenantId}" not found.`);
    }

    if (tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException('This organization portal is not currently active.');
    }

    const labEnabled = tenant.modules.some((m) => m.moduleKey.toUpperCase() === 'LAB');
    if (!labEnabled) {
      throw new ForbiddenException('The Dental Lab module is not enabled for this organization.');
    }

    return tenant;
  }

  /**
   * Strictly authorize ONLY the Lab Admin role and resolve their active LAB branch.
   * Tenant Admins, Super Admins, Lab Technicians, and Clinic roles are rejected.
   */
  private async resolveLabAdminBranchOnly(tenantId: string, actor: AuthenticatedUser) {
    if (!tenantId) {
      throw new ForbiddenException('Active organization context is required.');
    }

    const isTenantAdmin = await this.workOrdersService.isTenantAdminUser(actor, tenantId);
    if (isTenantAdmin) {
      throw new ForbiddenException(
        'Only Lab Administrators assigned to a Dental Lab branch can generate Public Work Order links.',
      );
    }

    const isLabAdmin = await this.workOrdersService.isLabAdminUser(actor, tenantId);
    if (!isLabAdmin) {
      throw new ForbiddenException(
        'Only Lab Administrators can access Public Work Order link tools.',
      );
    }

    const labAdminRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: 'lab-admin' },
        branch: {
          tenantId,
          moduleKey: 'LAB',
          status: BranchStatus.ACTIVE,
        },
      },
      include: {
        branch: {
          select: { id: true, name: true, code: true, moduleKey: true, status: true },
        },
      },
    });

    if (labAdminRole?.branch) {
      return labAdminRole.branch;
    }

    const defaultLabBranch = await this.prisma.userBranch.findFirst({
      where: {
        userId: actor.id,
        branch: {
          tenantId,
          moduleKey: 'LAB',
          status: BranchStatus.ACTIVE,
        },
      },
      orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
      include: {
        branch: {
          select: { id: true, name: true, code: true, moduleKey: true, status: true },
        },
      },
    });

    if (defaultLabBranch?.branch) {
      return defaultLabBranch.branch;
    }

    throw new ForbiddenException(
      'Your Lab Administrator account is not assigned to an active Dental Lab branch.',
    );
  }

  /**
   * List all active LAB doctors associated strictly with the Lab Admin's assigned branch.
   */
  async listBranchDoctorsForPublicLink(
    tenantId: string,
    actor: AuthenticatedUser,
    query: QueryPublicLinkDoctorsDto,
  ) {
    await this.assertLabModuleActive(tenantId);
    const branch = await this.resolveLabAdminBranchOnly(tenantId, actor);

    const search = query.search?.trim();

    const doctors = await this.prisma.doctor.findMany({
      where: {
        tenantId,
        branchId: branch.id,
        moduleKey: 'LAB',
        isActive: true,
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { clinicName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { specialization: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        name: true,
        clinicName: true,
        email: true,
        phone: true,
        specialization: true,
        type: true,
        isActive: true,
      },
      orderBy: { name: 'asc' },
    });

    return {
      branch: {
        id: branch.id,
        name: branch.name,
        code: branch.code,
      },
      doctors,
    };
  }

  /**
   * Generate a unique, single-use, 30-minute time-limited public WO link for a branch doctor.
   * Strictly restricted to Lab Administrators.
   */
  async createPublicLink(
    tenantId: string,
    actor: AuthenticatedUser,
    dto: CreateWorkOrderPublicLinkDto,
  ) {
    const tenant = await this.assertLabModuleActive(tenantId);
    const branch = await this.resolveLabAdminBranchOnly(tenantId, actor);

    const doctor = await this.prisma.doctor.findFirst({
      where: {
        id: dto.doctorId,
        tenantId,
        branchId: branch.id,
        moduleKey: 'LAB',
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        clinicName: true,
        specialization: true,
        type: true,
      },
    });

    if (!doctor) {
      throw new NotFoundException(
        'Selected doctor was not found or is not active in your Dental Lab branch.',
      );
    }

    const token = this.generateOpaqueToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + PUBLIC_LINK_TTL_MS);

    const link = await this.prisma.$transaction(async (tx) => {
      const created = await tx.workOrderPublicLink.create({
        data: {
          tenantId,
          branchId: branch.id,
          moduleKey: 'LAB',
          doctorId: doctor.id,
          token,
          status: WorkOrderPublicLinkStatus.ACTIVE,
          expiresAt,
          createdById: actor.id,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          branchId: branch.id,
          moduleKey: 'LAB',
          userId: actor.id,
          action: 'CREATE_PUBLIC_WORK_ORDER_LINK',
          resourceType: 'WORK_ORDER_PUBLIC_LINK',
          resourceId: created.id,
          newValues: {
            doctorId: doctor.id,
            doctorName: doctor.name,
            branchId: branch.id,
            branchName: branch.name,
            expiresAt: expiresAt.toISOString(),
          },
        },
      });

      return created;
    });

    this.logger.log(
      `Public WO link ${link.id} generated by Lab Admin ${actor.id} for doctor ${doctor.id} in branch ${branch.id}`,
    );

    return {
      id: link.id,
      token: link.token,
      status: link.status,
      ttlMinutes: PUBLIC_LINK_TTL_MINUTES,
      expiresAt: link.expiresAt,
      createdAt: link.createdAt,
      publicPath: `/public/work-order/${link.token}`,
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
      },
      branch: {
        id: branch.id,
        name: branch.name,
        code: branch.code,
      },
      doctor,
    };
  }

  /**
   * Validate a public WO token with strict Tenant, Branch, LAB Module, Single-Use, and 30-min Expiry checks.
   */
  private async validatePublicLinkAccess(token: string, requestTenantId?: string) {
    const trimmedToken = token?.trim();
    if (!trimmedToken) {
      throw new BadRequestException({
        message: 'Public work order token is required.',
        error: 'PUBLIC_WO_LINK_INVALID',
      });
    }

    const link = await this.prisma.workOrderPublicLink.findUnique({
      where: { token: trimmedToken },
      include: {
        tenant: {
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            settings: true,
            modules: {
              where: { isEnabled: true },
              select: { moduleKey: true },
            },
          },
        },
        branch: {
          select: {
            id: true,
            tenantId: true,
            name: true,
            code: true,
            moduleKey: true,
            status: true,
          },
        },
        doctor: {
          select: {
            id: true,
            tenantId: true,
            branchId: true,
            moduleKey: true,
            name: true,
            clinicName: true,
            isActive: true,
          },
        },
      },
    });

    if (!link) {
      throw new NotFoundException({
        message: 'This public work order link is invalid or does not exist.',
        error: 'PUBLIC_WO_LINK_INVALID',
      });
    }

    // Strict tenant isolation when accessed via tenant subdomain
    if (requestTenantId && requestTenantId !== link.tenantId) {
      throw new NotFoundException({
        message: 'This public work order link does not belong to this organization portal.',
        error: 'PUBLIC_WO_LINK_INVALID',
      });
    }

    if (
      link.moduleKey !== 'LAB' ||
      !link.tenant ||
      link.tenant.status !== TenantStatus.ACTIVE ||
      !link.tenant.modules.some((m) => m.moduleKey.toUpperCase() === 'LAB')
    ) {
      throw new GoneException({
        message: 'The Dental Lab portal for this link is currently unavailable.',
        error: 'PUBLIC_WO_LINK_INVALID',
      });
    }

    if (
      !link.branch ||
      link.branch.tenantId !== link.tenantId ||
      link.branch.moduleKey !== 'LAB' ||
      link.branch.status !== BranchStatus.ACTIVE
    ) {
      throw new GoneException({
        message: 'The Dental Lab branch for this link is no longer active.',
        error: 'PUBLIC_WO_LINK_INVALID',
      });
    }

    if (
      !link.doctor ||
      link.doctor.tenantId !== link.tenantId ||
      link.doctor.branchId !== link.branchId ||
      link.doctor.moduleKey !== 'LAB' ||
      !link.doctor.isActive
    ) {
      throw new GoneException({
        message: 'The selected doctor for this link is no longer active in this branch.',
        error: 'PUBLIC_WO_LINK_INVALID',
      });
    }

    if (
      link.status === WorkOrderPublicLinkStatus.USED ||
      link.usedAt !== null ||
      link.workOrderId !== null
    ) {
      throw new ConflictException({
        message:
          'A work order has already been submitted using this link. Each public link can only be used once.',
        error: 'PUBLIC_WO_LINK_ALREADY_USED',
      });
    }

    if (link.status === WorkOrderPublicLinkStatus.REVOKED) {
      throw new GoneException({
        message: 'This public work order link is no longer valid.',
        error: 'PUBLIC_WO_LINK_INVALID',
      });
    }

    if (
      link.status === WorkOrderPublicLinkStatus.EXPIRED ||
      link.expiresAt.getTime() <= Date.now()
    ) {
      if (link.status === WorkOrderPublicLinkStatus.ACTIVE) {
        await this.prisma.workOrderPublicLink
          .updateMany({
            where: {
              id: link.id,
              status: WorkOrderPublicLinkStatus.ACTIVE,
            },
            data: { status: WorkOrderPublicLinkStatus.EXPIRED },
          })
          .catch(() => {});
      }

      throw new GoneException({
        message:
          'This public work order link has expired. Links are valid for 30 minutes only.',
        error: 'PUBLIC_WO_LINK_EXPIRED',
      });
    }

    return link;
  }

  /**
   * Public metadata endpoint for rendering the WO Order Details form (no auth required).
   * Strictly omits pricing, payments, process assignments, and cross-branch data.
   */
  async getPublicContext(token: string, requestTenantId?: string) {
    const link = await this.validatePublicLinkAccess(token, requestTenantId);

    const [folioPreview, prosthesisTypes] = await Promise.all([
      generateFolioNumber(this.prisma, link.tenantId, link.branchId),
      this.prisma.prosthesisType.findMany({
        where: {
          tenantId: link.tenantId,
          branchId: link.branchId,
          moduleKey: 'LAB',
        },
        select: {
          id: true,
          name: true,
          description: true,
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    const settings = (link.tenant.settings as Record<string, any> | null) || {};

    return {
      valid: true,
      expiresAt: link.expiresAt,
      ttlMinutes: PUBLIC_LINK_TTL_MINUTES,
      folioPreview,
      tenant: {
        name: link.tenant.name,
        slug: link.tenant.slug,
        logoUrl: settings.logoUrl || null,
        timezone: settings.timezone || DEFAULT_TIMEZONE,
      },
      branch: {
        id: link.branch.id,
        name: link.branch.name,
        code: link.branch.code,
      },
      doctor: {
        id: link.doctor.id,
        name: link.doctor.name,
        clinicName: link.doctor.clinicName,
      },
      prosthesisTypes,
    };
  }

  /**
   * Public Work Order submission endpoint (no auth required).
   * Atomically claims the single-use link, creates the WO under the branch,
   * and attributes the selected doctor as the creator.
   */
  async submitPublicWorkOrder(
    token: string,
    dto: SubmitPublicWorkOrderDto,
    requestTenantId?: string,
    ipAddress?: string,
  ) {
    const link = await this.validatePublicLinkAccess(token, requestTenantId);
    const trimmedToken = token.trim();

    const cleanSpecification = dto.specification?.trim();
    const cleanColor = dto.color?.trim();
    if (!cleanSpecification) {
      throw new BadRequestException('Specification is required.');
    }
    if (!cleanColor) {
      throw new BadRequestException('Color / shade is required.');
    }

    const prosthesisType = await this.prisma.prosthesisType.findFirst({
      where: {
        id: dto.prosthesisTypeId,
        tenantId: link.tenantId,
        branchId: link.branchId,
        moduleKey: 'LAB',
      },
      select: {
        id: true,
        name: true,
        price: true,
      },
    });

    if (!prosthesisType) {
      throw new BadRequestException(
        'Selected prosthesis type is invalid or does not belong to this laboratory branch.',
      );
    }

    let deliveryDate: Date | null = null;
    if (dto.deliveryDate?.trim()) {
      deliveryDate = parseCalendarDate(dto.deliveryDate.trim());
      if (isNaN(deliveryDate.getTime())) {
        throw new BadRequestException('Delivery date is invalid.');
      }
    }

    const cleanPatient = dto.patient?.trim() || null;
    const cleanFileNumber = dto.fileNumber?.trim() || null;
    const cleanBoxNumber = dto.boxNumber?.trim() || null;
    const cleanNotes = dto.notes?.trim() || null;
    const defaultPtPrice = Number(prosthesisType.price || 0);

    const createdWorkOrder = await this.prisma.$transaction(async (tx) => {
      const now = new Date();

      // Atomic conditional claim guarantees max 1 Work Order per link even under concurrent requests
      const claimResult = await tx.workOrderPublicLink.updateMany({
        where: {
          id: link.id,
          token: trimmedToken,
          tenantId: link.tenantId,
          branchId: link.branchId,
          moduleKey: 'LAB',
          status: WorkOrderPublicLinkStatus.ACTIVE,
          usedAt: null,
          workOrderId: null,
          expiresAt: { gt: now },
        },
        data: {
          status: WorkOrderPublicLinkStatus.USED,
          usedAt: now,
          submittedIp: ipAddress || null,
        },
      });

      if (claimResult.count !== 1) {
        const latest = await tx.workOrderPublicLink.findUnique({
          where: { id: link.id },
          select: { status: true, usedAt: true, workOrderId: true, expiresAt: true },
        });
        if (
          latest &&
          (latest.status === WorkOrderPublicLinkStatus.USED ||
            latest.usedAt !== null ||
            latest.workOrderId !== null)
        ) {
          throw new ConflictException({
            message:
              'A work order has already been submitted using this link. Each public link can only be used once.',
            error: 'PUBLIC_WO_LINK_ALREADY_USED',
          });
        }
        throw new GoneException({
          message:
            'This public work order link has expired or is no longer active.',
          error: 'PUBLIC_WO_LINK_EXPIRED',
        });
      }

      // Collision-safe WorkOrder creation
      let wo: any = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const folioNumber = await generateFolioNumber(
          tx as unknown as PrismaService,
          link.tenantId,
          link.branchId,
        );

        try {
          wo = await tx.workOrder.create({
            data: {
              tenantId: link.tenantId,
              branchId: link.branchId,
              moduleKey: 'LAB',
              folioNumber,
              fileNumber: cleanFileNumber,
              boxNumber: cleanBoxNumber,
              patient: cleanPatient,
              doctorId: link.doctorId,
              prosthesisTypeId: prosthesisType.id,
              specification: cleanSpecification,
              color: cleanColor,
              notes: cleanNotes,
              deliveryDate,
              totalQuote: defaultPtPrice,
              initialPayment: 0,
              paymentReferenceNumbers: [],
              status: WorkOrderStatus.CREATED,
              createdById: null,
              createdByDoctorId: link.doctorId,
            },
          });
          break;
        } catch (err) {
          const isFolioUniqueConflict =
            err instanceof Prisma.PrismaClientKnownRequestError &&
            err.code === 'P2002';
          if (isFolioUniqueConflict && attempt < 2) {
            continue;
          }
          throw err;
        }
      }

      if (cleanNotes) {
        await tx.workOrderNote.create({
          data: {
            workOrderId: wo.id,
            userId: null,
            doctorId: link.doctorId,
            note: cleanNotes,
          },
        });
      }

      await this.workOrdersService.populateDefaultProcessesFromRecipe(
        tx,
        link.tenantId,
        link.branchId,
        wo.id,
        prosthesisType.id,
        link.doctorId,
      );

      await syncWorkOrderFinancials(tx, wo.id);

      await tx.workOrderPublicLink.update({
        where: { id: link.id },
        data: { workOrderId: wo.id },
      });

      await tx.auditLog.create({
        data: {
          tenantId: link.tenantId,
          branchId: link.branchId,
          moduleKey: 'LAB',
          userId: null,
          action: 'CREATE_PUBLIC_DOCTOR_WORK_ORDER',
          resourceType: 'WORK_ORDER',
          resourceId: wo.id,
          ipAddress: ipAddress || null,
          newValues: {
            folioNumber: wo.folioNumber,
            patient: wo.patient,
            doctorId: link.doctorId,
            doctorName: link.doctor.name,
            prosthesisTypeId: prosthesisType.id,
            publicLinkId: link.id,
            status: wo.status,
          },
        },
      });

      return wo;
    });

    // Notify active Lab Administrators assigned to this specific LAB branch
    try {
      const branchLabAdmins = await this.prisma.userRole.findMany({
        where: {
          tenantId: link.tenantId,
          role: { slug: 'lab-admin' },
          user: {
            status: UserStatus.ACTIVE,
            memberships: { some: { tenantId: link.tenantId, status: UserStatus.ACTIVE } },
          },
          OR: [
            { branchId: link.branchId },
            {
              branchId: null,
              user: {
                userBranches: {
                  some: { branchId: link.branchId },
                },
              },
            },
          ],
        },
        select: { userId: true },
      });

      const recipientIds = new Set(branchLabAdmins.map((a) => a.userId));
      if (recipientIds.size === 0) {
        const defaultAdmin = await this.workOrdersService.findBranchDefaultAdmin(
          link.tenantId,
          link.branchId,
        );
        if (defaultAdmin?.id) {
          recipientIds.add(defaultAdmin.id);
        }
      }

      for (const adminUserId of recipientIds) {
        await this.notificationsService.create({
          tenantId: link.tenantId,
          userId: adminUserId,
          moduleKey: 'LAB',
          type: 'WORK_ORDER',
          title: 'New Work Order from Doctor',
          body: `${link.doctor.name} submitted Work Order "${createdWorkOrder.folioNumber}" via public link.`,
          data: {
            templateKey: 'NEW_PUBLIC_DOCTOR_WORK_ORDER',
            workOrderId: createdWorkOrder.id,
            folioNumber: createdWorkOrder.folioNumber,
            doctorName: link.doctor.name,
            branchId: link.branchId,
          },
        });
      }
    } catch (err) {
      this.logger.warn(
        `Failed to dispatch public WO notification: ${(err as any)?.message || err}`,
      );
    }

    // Real-time socket broadcast so open branch WO views refresh immediately
    try {
      this.notificationsGateway.sendToTenant(link.tenantId, 'work_order:created', {
        workOrderId: createdWorkOrder.id,
        folioNumber: createdWorkOrder.folioNumber,
        branchId: link.branchId,
        status: createdWorkOrder.status,
      });
    } catch (err) {
      this.logger.warn(
        `Failed to broadcast public work_order:created: ${(err as any)?.message || err}`,
      );
    }

    this.logger.log(
      `Public Work Order ${createdWorkOrder.folioNumber} created by Doctor ${link.doctorId} (${link.doctor.name}) in branch ${link.branchId}`,
    );

    return {
      id: createdWorkOrder.id,
      folioNumber: createdWorkOrder.folioNumber,
      status: createdWorkOrder.status,
      patient: createdWorkOrder.patient,
      fileNumber: createdWorkOrder.fileNumber,
      boxNumber: createdWorkOrder.boxNumber,
      deliveryDate: createdWorkOrder.deliveryDate,
      specification: createdWorkOrder.specification,
      color: createdWorkOrder.color,
      notes: createdWorkOrder.notes,
      createdAt: createdWorkOrder.createdAt,
      doctor: {
        id: link.doctor.id,
        name: link.doctor.name,
        clinicName: link.doctor.clinicName,
      },
      prosthesisType: {
        id: prosthesisType.id,
        name: prosthesisType.name,
      },
      branch: {
        id: link.branch.id,
        name: link.branch.name,
        code: link.branch.code,
      },
      tenant: {
        name: link.tenant.name,
        slug: link.tenant.slug,
      },
    };
  }
}
