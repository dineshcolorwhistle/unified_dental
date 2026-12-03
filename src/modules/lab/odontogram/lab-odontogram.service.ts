import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { TeethModel, WorkOrderStatus } from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import { NotificationsGateway } from '../../../core/notifications/notifications.gateway';
import {
  CreateLabOdontogramItemDto,
  SaveWorkOrderOdontogramDto,
  UpdateLabOdontogramConfigDto,
  UpdateLabOdontogramItemDto,
} from './dto';

export type LabOdontogramCatalogKind = 'treatment' | 'diagnostic';

@Injectable()
export class LabOdontogramService {
  private readonly logger = new Logger(LabOdontogramService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  /**
   * Verify whether the authenticated actor has Tenant Administrator or Super Admin privileges.
   */
  async isTenantAdminUser(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    if (actor.isSuperAdmin) return true;

    const isOwnerMem = (actor as any).memberships?.some(
      (m: any) => m.tenantId === tenantId && m.isOwner,
    );
    if (isOwnerMem) return true;

    const hasAdminRole = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase();
      return (
        lower === 'tenant-admin' ||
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
   * Verify whether the authenticated actor has Lab Administrator privileges.
   */
  async isLabAdminUser(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    const hasLabAdminRole = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase();
      return (
        lower === 'lab admin' ||
        lower === 'lab-admin' ||
        lower.includes('lab administrator')
      );
    });
    if (hasLabAdminRole) return true;

    const userRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: 'lab-admin' },
      },
    });

    return Boolean(userRole);
  }

  /**
   * Restrict Lab Odontogram Settings strictly to Tenant Admin and Lab Admin roles.
   */
  private async assertCanAccessLabOdontogram(
    actor: AuthenticatedUser,
    tenantId: string,
  ): Promise<{ isTenantAdmin: boolean; isLabAdmin: boolean }> {
    const isTenantAdmin = await this.isTenantAdminUser(actor, tenantId);
    if (isTenantAdmin) {
      return { isTenantAdmin: true, isLabAdmin: false };
    }

    const isLabAdmin = await this.isLabAdminUser(actor, tenantId);
    if (isLabAdmin) {
      return { isTenantAdmin: false, isLabAdmin: true };
    }

    throw new ForbiddenException(
      'Only Tenant Administrators and Lab Administrators can access Lab Odontogram Settings.',
    );
  }

  /**
   * Resolve the active Dental Lab branch for the current operation.
   * Ensures every config, treatment, and diagnostic stays strictly within a valid LAB branch.
   */
  private async resolveScopedLabBranch(
    actor: AuthenticatedUser,
    tenantId: string,
    isTenantAdmin: boolean,
    requestedBranchId?: string,
    headerBranchId?: string,
  ): Promise<string> {
    if (!isTenantAdmin) {
      const labAdminRole = await this.prisma.userRole.findFirst({
        where: {
          userId: actor.id,
          tenantId,
          role: { slug: 'lab-admin' },
        },
      });

      let assignedBranchId = labAdminRole?.branchId || null;

      if (!assignedBranchId) {
        const userBranch = await this.prisma.userBranch.findFirst({
          where: {
            userId: actor.id,
            branch: { tenantId, moduleKey: 'LAB', status: 'ACTIVE' },
          },
        });
        assignedBranchId = userBranch?.branchId || null;
      }

      if (!assignedBranchId) {
        throw new BadRequestException(
          'Your Lab Administrator account is not assigned to an active Dental Lab branch.',
        );
      }

      const cleanRequested =
        requestedBranchId && requestedBranchId !== 'ALL' && requestedBranchId !== 'all'
          ? requestedBranchId
          : undefined;

      if (cleanRequested && cleanRequested !== assignedBranchId) {
        throw new ForbiddenException(
          'You do not have permission to access Lab Odontogram Settings outside your assigned branch.',
        );
      }

      return assignedBranchId;
    }

    const cleanRequested =
      requestedBranchId && requestedBranchId !== 'ALL' && requestedBranchId !== 'all'
        ? requestedBranchId
        : undefined;

    if (cleanRequested) {
      const explicitBranch = await this.prisma.branch.findFirst({
        where: { id: cleanRequested, tenantId, moduleKey: 'LAB', status: 'ACTIVE' },
      });
      if (!explicitBranch) {
        throw new BadRequestException(
          'Specified branch is invalid, inactive, or does not belong to the Dental Lab module.',
        );
      }
      return explicitBranch.id;
    }

    const cleanHeader =
      headerBranchId && headerBranchId !== 'ALL' && headerBranchId !== 'all'
        ? headerBranchId
        : undefined;

    if (cleanHeader) {
      const headerBranch = await this.prisma.branch.findFirst({
        where: { id: cleanHeader, tenantId, moduleKey: 'LAB', status: 'ACTIVE' },
      });
      if (headerBranch) {
        return headerBranch.id;
      }
    }

    const defaultLabBranch = await this.prisma.branch.findFirst({
      where: { tenantId, moduleKey: 'LAB', status: 'ACTIVE' },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });

    if (!defaultLabBranch) {
      throw new BadRequestException('No active Dental Lab branch found in this organization.');
    }

    return defaultLabBranch.id;
  }

  private getCatalogModel(kind: LabOdontogramCatalogKind): any {
    return kind === 'treatment'
      ? this.prisma.labOdontogramTreatment
      : this.prisma.labOdontogramDiagnostic;
  }

  private getResourceType(kind: LabOdontogramCatalogKind): string {
    return kind === 'treatment' ? 'LAB_ODONTOGRAM_TREATMENT' : 'LAB_ODONTOGRAM_DIAGNOSTIC';
  }

  private getItemLabel(kind: LabOdontogramCatalogKind): string {
    return kind === 'treatment' ? 'Treatment' : 'Diagnostic';
  }

  // ─── Config / Default Teeth Model (Selected Lab Branch) ──

  async getConfig(
    tenantId: string,
    actor: AuthenticatedUser,
    branchIdQuery?: string,
    headerBranchId?: string,
  ) {
    const { isTenantAdmin } = await this.assertCanAccessLabOdontogram(actor, tenantId);
    const branchId = await this.resolveScopedLabBranch(
      actor,
      tenantId,
      isTenantAdmin,
      branchIdQuery,
      headerBranchId,
    );

    const existing = await this.prisma.labOdontogramConfig.findUnique({
      where: {
        tenantId_branchId: { tenantId, branchId },
      },
      include: {
        branch: {
          select: { id: true, name: true, code: true },
        },
      },
    });

    if (existing) {
      return existing;
    }

    return {
      tenantId,
      branchId,
      moduleKey: 'LAB',
      defaultTeethModel: TeethModel.ADULT,
    };
  }

  async updateConfig(
    tenantId: string,
    actor: AuthenticatedUser,
    dto: UpdateLabOdontogramConfigDto,
    headerBranchId?: string,
  ) {
    const { isTenantAdmin } = await this.assertCanAccessLabOdontogram(actor, tenantId);
    const branchId = await this.resolveScopedLabBranch(
      actor,
      tenantId,
      isTenantAdmin,
      dto.branchId,
      headerBranchId,
    );

    const existing = await this.prisma.labOdontogramConfig.findUnique({
      where: {
        tenantId_branchId: { tenantId, branchId },
      },
    });

    const saved = existing
      ? await this.prisma.labOdontogramConfig.update({
          where: { id: existing.id },
          data: { defaultTeethModel: dto.defaultTeethModel },
          include: {
            branch: {
              select: { id: true, name: true, code: true },
            },
          },
        })
      : await this.prisma.labOdontogramConfig.create({
          data: {
            tenantId,
            branchId,
            moduleKey: 'LAB',
            defaultTeethModel: dto.defaultTeethModel,
          },
          include: {
            branch: {
              select: { id: true, name: true, code: true },
            },
          },
        });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        branchId,
        moduleKey: 'LAB',
        userId: actor.id,
        action: existing ? 'UPDATE' : 'CREATE',
        resourceType: 'LAB_ODONTOGRAM_CONFIG',
        resourceId: saved.id,
        ...(existing && { oldValues: { defaultTeethModel: existing.defaultTeethModel } }),
        newValues: { defaultTeethModel: saved.defaultTeethModel, branchId },
      },
    });

    this.logger.log(
      `Lab odontogram default teeth model set to ${saved.defaultTeethModel} for branch "${branchId}" in tenant "${tenantId}"`,
    );

    return saved;
  }

  // ─── Treatments & Diagnostics Catalog (Selected Lab Branch) ─

  async listCatalogItems(
    kind: LabOdontogramCatalogKind,
    tenantId: string,
    actor: AuthenticatedUser,
    branchIdQuery?: string,
    headerBranchId?: string,
  ) {
    const { isTenantAdmin } = await this.assertCanAccessLabOdontogram(actor, tenantId);
    const branchId = await this.resolveScopedLabBranch(
      actor,
      tenantId,
      isTenantAdmin,
      branchIdQuery,
      headerBranchId,
    );

    const model = this.getCatalogModel(kind);
    return model.findMany({
      where: {
        tenantId,
        branchId,
        moduleKey: 'LAB',
      },
      include: {
        branch: {
          select: { id: true, name: true, code: true },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async createCatalogItem(
    kind: LabOdontogramCatalogKind,
    tenantId: string,
    actor: AuthenticatedUser,
    dto: CreateLabOdontogramItemDto,
    headerBranchId?: string,
  ) {
    const { isTenantAdmin } = await this.assertCanAccessLabOdontogram(actor, tenantId);
    const branchId = await this.resolveScopedLabBranch(
      actor,
      tenantId,
      isTenantAdmin,
      dto.branchId,
      headerBranchId,
    );

    const model = this.getCatalogModel(kind);
    const label = this.getItemLabel(kind);
    const trimmedName = dto.name.trim();

    const duplicate = await model.findFirst({
      where: {
        tenantId,
        branchId,
        name: { equals: trimmedName, mode: 'insensitive' },
      },
    });

    if (duplicate) {
      throw new ConflictException(
        `A ${label.toLowerCase()} named "${trimmedName}" already exists for this Lab branch.`,
      );
    }

    const created = await model.create({
      data: {
        tenantId,
        branchId,
        moduleKey: 'LAB',
        name: trimmedName,
        description: dto.description?.trim() || null,
        color: dto.color.trim().toUpperCase(),
        appliesToWholeTooth: dto.appliesToWholeTooth ?? false,
      },
      include: {
        branch: {
          select: { id: true, name: true, code: true },
        },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        branchId,
        moduleKey: 'LAB',
        userId: actor.id,
        action: 'CREATE',
        resourceType: this.getResourceType(kind),
        resourceId: created.id,
        newValues: {
          name: created.name,
          color: created.color,
          appliesToWholeTooth: created.appliesToWholeTooth,
        },
      },
    });

    this.logger.log(
      `Lab odontogram ${label.toLowerCase()} created: "${created.name}" in branch "${branchId}"`,
    );

    return created;
  }

  async updateCatalogItem(
    kind: LabOdontogramCatalogKind,
    id: string,
    tenantId: string,
    actor: AuthenticatedUser,
    dto: UpdateLabOdontogramItemDto,
  ) {
    const { isTenantAdmin } = await this.assertCanAccessLabOdontogram(actor, tenantId);
    const model = this.getCatalogModel(kind);
    const label = this.getItemLabel(kind);

    const existing = await model.findFirst({
      where: { id, tenantId, moduleKey: 'LAB' },
    });

    if (!existing) {
      throw new NotFoundException(`${label} with ID "${id}" was not found.`);
    }

    if (!isTenantAdmin) {
      const assignedBranchId = await this.resolveScopedLabBranch(actor, tenantId, false);
      if (existing.branchId !== assignedBranchId) {
        throw new ForbiddenException(
          `You do not have permission to modify ${label.toLowerCase()}s outside your assigned branch.`,
        );
      }
    }

    const nextName = dto.name !== undefined ? dto.name.trim() : undefined;
    if (nextName && nextName.toLowerCase() !== existing.name.toLowerCase()) {
      const duplicate = await model.findFirst({
        where: {
          tenantId,
          branchId: existing.branchId,
          id: { not: id },
          name: { equals: nextName, mode: 'insensitive' },
        },
      });
      if (duplicate) {
        throw new ConflictException(
          `A ${label.toLowerCase()} named "${nextName}" already exists for this Lab branch.`,
        );
      }
    }

    const updated = await model.update({
      where: { id },
      data: {
        ...(nextName !== undefined && { name: nextName }),
        ...(dto.description !== undefined && { description: dto.description?.trim() || null }),
        ...(dto.color !== undefined && { color: dto.color.trim().toUpperCase() }),
        ...(dto.appliesToWholeTooth !== undefined && {
          appliesToWholeTooth: dto.appliesToWholeTooth,
        }),
      },
      include: {
        branch: {
          select: { id: true, name: true, code: true },
        },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        branchId: existing.branchId,
        moduleKey: 'LAB',
        userId: actor.id,
        action: 'UPDATE',
        resourceType: this.getResourceType(kind),
        resourceId: updated.id,
        oldValues: {
          name: existing.name,
          color: existing.color,
          appliesToWholeTooth: existing.appliesToWholeTooth,
        },
        newValues: {
          name: updated.name,
          color: updated.color,
          appliesToWholeTooth: updated.appliesToWholeTooth,
        },
      },
    });

    return updated;
  }

  async removeCatalogItem(
    kind: LabOdontogramCatalogKind,
    id: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const isTenantAdmin = await this.isTenantAdminUser(actor, tenantId);
    const label = this.getItemLabel(kind);

    if (!isTenantAdmin) {
      throw new ForbiddenException(
        `Only Tenant Administrators can delete Lab odontogram ${label.toLowerCase()}s.`,
      );
    }

    const model = this.getCatalogModel(kind);
    const existing = await model.findFirst({
      where: { id, tenantId, moduleKey: 'LAB' },
    });

    if (!existing) {
      throw new NotFoundException(`${label} with ID "${id}" was not found.`);
    }

    await model.delete({ where: { id } });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        branchId: existing.branchId,
        moduleKey: 'LAB',
        userId: actor.id,
        action: 'DELETE',
        resourceType: this.getResourceType(kind),
        resourceId: id,
        oldValues: {
          name: existing.name,
          color: existing.color,
          appliesToWholeTooth: existing.appliesToWholeTooth,
        },
      },
    });

    this.logger.log(`Lab odontogram ${label.toLowerCase()} deleted: "${existing.name}" (${id})`);

    return {
      success: true,
      message: `${label} deleted successfully.`,
    };
  }

  // ─── Work Order Odontogram Endpoints ─────────────────────

  /**
   * Verify whether the authenticated actor is a Lab Technician (not Tenant/Lab Admin).
   */
  private async isLabTechnicianUser(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    const hasTechRole = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase();
      return (
        lower === 'lab technician' ||
        lower === 'technician' ||
        lower === 'lab-technician' ||
        lower.includes('technician')
      );
    });
    if (hasTechRole) return true;

    const userRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: 'lab-technician' },
      },
    });

    return Boolean(userRole);
  }

  /**
   * Resolve a LAB Work Order and verify the actor's tenant, branch, and role access.
   */
  private async resolveAccessibleWorkOrder(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderId: string,
  ) {
    const isTenantAdmin = await this.isTenantAdminUser(actor, tenantId);
    const isLabAdmin = isTenantAdmin ? false : await this.isLabAdminUser(actor, tenantId);
    const isLabTechnician =
      !isTenantAdmin && !isLabAdmin ? await this.isLabTechnicianUser(actor, tenantId) : false;

    if (!isTenantAdmin && !isLabAdmin && !isLabTechnician) {
      throw new ForbiddenException(
        'You do not have permission to access Dental Lab Work Order odontograms.',
      );
    }

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId, moduleKey: 'LAB' },
      select: {
        id: true,
        tenantId: true,
        branchId: true,
        moduleKey: true,
        folioNumber: true,
        patient: true,
        status: true,
        createdById: true,
        doctor: {
          select: { id: true, name: true, clinicName: true },
        },
        prosthesisType: {
          select: { id: true, name: true },
        },
        branch: {
          select: { id: true, name: true, code: true },
        },
        processes: {
          select: { technicianId: true },
        },
      },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" was not found.`);
    }

    if (isLabAdmin) {
      const assignedBranchId = await this.resolveScopedLabBranch(actor, tenantId, false);
      if (workOrder.branchId !== assignedBranchId) {
        throw new ForbiddenException(
          'You do not have permission to access Work Order odontograms outside your assigned branch.',
        );
      }
    } else if (isLabTechnician) {
      const techRole = await this.prisma.userRole.findFirst({
        where: {
          userId: actor.id,
          tenantId,
          role: { slug: 'lab-technician' },
        },
        select: { branchId: true },
      });

      let techBranchId = techRole?.branchId || null;
      if (!techBranchId) {
        const userBranch = await this.prisma.userBranch.findFirst({
          where: {
            userId: actor.id,
            branch: { tenantId, moduleKey: 'LAB', status: 'ACTIVE' },
          },
          select: { branchId: true },
        });
        techBranchId = userBranch?.branchId || null;
      }

      if (techBranchId && workOrder.branchId !== techBranchId) {
        throw new ForbiddenException(
          'You do not have permission to access Work Order odontograms outside your assigned branch.',
        );
      }

      const isCreator = workOrder.createdById === actor.id;
      const isAssignedTech = workOrder.processes.some((p) => p.technicianId === actor.id);
      if (!isCreator && !isAssignedTech) {
        throw new ForbiddenException(
          'You do not have permission to view this Work Order odontogram.',
        );
      }
    }

    const { processes: _processes, ...workOrderSummary } = workOrder;

    return {
      workOrder: workOrderSummary,
      isTenantAdmin,
      isLabAdmin,
      isLabTechnician,
    };
  }

  /**
   * Fetch Lab branch config (preload default model), catalogs, and WO-scoped odontogram state.
   */
  async getWorkOrderOdontogram(
    tenantId: string,
    workOrderId: string,
    actor: AuthenticatedUser,
  ) {
    const { workOrder, isTenantAdmin, isLabAdmin } = await this.resolveAccessibleWorkOrder(
      tenantId,
      actor,
      workOrderId,
    );

    const [savedConfig, catalogDiagnostics, catalogTreatments, odontogram] = await Promise.all([
      this.prisma.labOdontogramConfig.findUnique({
        where: {
          tenantId_branchId: { tenantId, branchId: workOrder.branchId },
        },
        include: {
          branch: { select: { id: true, name: true, code: true } },
        },
      }),
      this.prisma.labOdontogramDiagnostic.findMany({
        where: {
          tenantId,
          branchId: workOrder.branchId,
          moduleKey: 'LAB',
        },
        include: {
          branch: { select: { id: true, name: true, code: true } },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.labOdontogramTreatment.findMany({
        where: {
          tenantId,
          branchId: workOrder.branchId,
          moduleKey: 'LAB',
        },
        include: {
          branch: { select: { id: true, name: true, code: true } },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.workOrderOdontogram.findUnique({
        where: { workOrderId: workOrder.id },
        include: {
          createdBy: { select: { id: true, name: true, email: true } },
          updatedBy: { select: { id: true, name: true, email: true } },
          diagnostics: {
            include: {
              diagnostic: true,
              diagnosedBy: { select: { id: true, name: true, email: true } },
            },
            orderBy: { createdAt: 'asc' },
          },
          treatments: {
            include: {
              treatment: true,
              createdBy: { select: { id: true, name: true, email: true } },
            },
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
    ]);

    const config = savedConfig || {
      tenantId,
      branchId: workOrder.branchId,
      moduleKey: 'LAB',
      defaultTeethModel: TeethModel.ADULT,
      branch: workOrder.branch || null,
    };

    const isEditableStatus =
      workOrder.status !== WorkOrderStatus.COMPLETED &&
      workOrder.status !== WorkOrderStatus.CANCELLED;
    const canModify = (isTenantAdmin || isLabAdmin) && isEditableStatus;

    return {
      workOrder,
      odontogram: odontogram || null,
      diagnostics: odontogram?.diagnostics || [],
      treatments: odontogram?.treatments || [],
      config,
      catalogDiagnostics,
      catalogTreatments,
      canModify,
    };
  }

  /**
   * Atomically persist Work Order odontogram (teethModel, notes, diagnostics, and treatment plan).
   */
  async saveWorkOrderOdontogram(
    tenantId: string,
    workOrderId: string,
    actor: AuthenticatedUser,
    dto: SaveWorkOrderOdontogramDto,
  ) {
    const { workOrder, isTenantAdmin, isLabAdmin } = await this.resolveAccessibleWorkOrder(
      tenantId,
      actor,
      workOrderId,
    );

    if (!isTenantAdmin && !isLabAdmin) {
      throw new ForbiddenException(
        'Only Tenant Administrators and Lab Administrators can save Work Order odontograms.',
      );
    }

    if (
      workOrder.status === WorkOrderStatus.COMPLETED ||
      workOrder.status === WorkOrderStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Completed or cancelled Work Orders are view-only and their odontogram cannot be modified.',
      );
    }

    const [savedConfig, branchDiagnostics, branchTreatments] = await Promise.all([
      this.prisma.labOdontogramConfig.findUnique({
        where: { tenantId_branchId: { tenantId, branchId: workOrder.branchId } },
        select: { defaultTeethModel: true },
      }),
      this.prisma.labOdontogramDiagnostic.findMany({
        where: { tenantId, branchId: workOrder.branchId, moduleKey: 'LAB' },
        select: { id: true, name: true, color: true },
      }),
      this.prisma.labOdontogramTreatment.findMany({
        where: { tenantId, branchId: workOrder.branchId, moduleKey: 'LAB' },
        select: { id: true, name: true, color: true },
      }),
    ]);

    const diagMap = new Map(branchDiagnostics.map((d) => [d.id, d]));
    const treatMap = new Map(branchTreatments.map((t) => [t.id, t]));

    for (const d of dto.diagnostics || []) {
      if (d.diagnosticId && !diagMap.has(d.diagnosticId)) {
        throw new BadRequestException(
          `Diagnostic reference "${d.diagnosticId}" does not belong to this Lab branch.`,
        );
      }
    }
    for (const tr of dto.treatments || []) {
      if (tr.treatmentId && !treatMap.has(tr.treatmentId)) {
        throw new BadRequestException(
          `Treatment reference "${tr.treatmentId}" does not belong to this Lab branch.`,
        );
      }
    }

    const defaultTeethModel = savedConfig?.defaultTeethModel || TeethModel.ADULT;
    const normalizedNotes =
      dto.notes !== undefined ? (dto.notes.trim().length > 0 ? dto.notes.trim() : null) : undefined;

    const { savedOdontogram, isCreate } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.workOrderOdontogram.findUnique({
        where: { workOrderId: workOrder.id },
      });

      const header = existing
        ? await tx.workOrderOdontogram.update({
            where: { id: existing.id },
            data: {
              ...(dto.teethModel && { teethModel: dto.teethModel }),
              ...(normalizedNotes !== undefined && { notes: normalizedNotes }),
              updatedById: actor.id,
            },
          })
        : await tx.workOrderOdontogram.create({
            data: {
              tenantId,
              workOrderId: workOrder.id,
              branchId: workOrder.branchId,
              moduleKey: 'LAB',
              teethModel: dto.teethModel || defaultTeethModel,
              notes: normalizedNotes ?? null,
              createdById: actor.id,
              updatedById: actor.id,
            },
          });

      if (dto.diagnostics !== undefined) {
        await tx.workOrderOdontogramDiagnostic.deleteMany({
          where: { odontogramId: header.id, tenantId },
        });

        if (dto.diagnostics.length > 0) {
          await tx.workOrderOdontogramDiagnostic.createMany({
            data: dto.diagnostics.map((d) => {
              const catalogItem = d.diagnosticId ? diagMap.get(d.diagnosticId) : undefined;
              return {
                tenantId,
                odontogramId: header.id,
                workOrderId: workOrder.id,
                branchId: workOrder.branchId,
                toothNumber: d.toothNumber,
                surface: d.surface.trim().toUpperCase() || 'WHOLE',
                diagnosticId: d.diagnosticId || null,
                diagnosticName: d.diagnosticName.trim() || catalogItem?.name || '',
                color: (d.color || catalogItem?.color || '#EF4444').trim().toUpperCase(),
                notes: d.notes?.trim() || null,
                diagnosedById: actor.id,
              };
            }),
          });
        }
      }

      if (dto.treatments !== undefined) {
        await tx.workOrderOdontogramTreatment.deleteMany({
          where: { odontogramId: header.id, tenantId },
        });

        if (dto.treatments.length > 0) {
          await tx.workOrderOdontogramTreatment.createMany({
            data: dto.treatments.map((tr) => {
              const catalogItem = tr.treatmentId ? treatMap.get(tr.treatmentId) : undefined;
              return {
                tenantId,
                odontogramId: header.id,
                workOrderId: workOrder.id,
                branchId: workOrder.branchId,
                toothNumber: tr.toothNumber,
                surface: tr.surface.trim().toUpperCase() || 'WHOLE',
                treatmentId: tr.treatmentId || null,
                treatmentName: tr.treatmentName.trim() || catalogItem?.name || '',
                color: (tr.color || catalogItem?.color || '#3B82F6').trim().toUpperCase(),
                notes: tr.notes?.trim() || null,
                createdById: actor.id,
              };
            }),
          });
        }
      }

      return { savedOdontogram: header, isCreate: !existing };
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        branchId: workOrder.branchId,
        moduleKey: 'LAB',
        userId: actor.id,
        action: isCreate ? 'CREATE' : 'UPDATE',
        resourceType: 'WORK_ORDER_ODONTOGRAM',
        resourceId: savedOdontogram.id,
        newValues: {
          workOrderId: workOrder.id,
          folioNumber: workOrder.folioNumber,
          teethModel: savedOdontogram.teethModel,
          diagnosticsCount: dto.diagnostics?.length ?? undefined,
          treatmentsCount: dto.treatments?.length ?? undefined,
        },
      },
    });

    this.notificationsGateway.sendToTenant(tenantId, 'work_order:odontogram_updated', {
      workOrderId: workOrder.id,
    });

    this.logger.log(
      `Work Order ${workOrder.folioNumber} (${workOrder.id}) odontogram ${isCreate ? 'created' : 'updated'} by user ${actor.id}`,
    );

    return this.getWorkOrderOdontogram(tenantId, workOrderId, actor);
  }
}
