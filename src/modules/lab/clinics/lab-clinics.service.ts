import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { LabClinicConnectionStatus, WorkOrderStatus } from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import {
  computeWorkOrderFinancials,
  roundCurrency2,
} from '../work-orders/utils/work-order-financials.util';
import { CreateLabClinicDto, QueryLabClinicsDto, UpdateLabClinicDto } from './dto';

@Injectable()
export class LabClinicsService {
  private readonly logger = new Logger(LabClinicsService.name);

  constructor(private readonly prisma: PrismaService) {}

  private readonly clinicInclude = {
    branch: {
      select: { id: true, name: true, code: true },
    },
    doctors: {
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        specialization: true,
        type: true,
        isActive: true,
        workOrders: {
          where: { status: { not: WorkOrderStatus.CANCELLED } },
          select: {
            id: true,
            prosthesisTypeId: true,
            totalQuote: true,
            initialPayment: true,
            status: true,
            payments: {
              select: { amount: true, status: true },
            },
          },
        },
      },
      orderBy: { name: 'asc' as const },
    },
  };

  /**
   * Check whether an authenticated actor is a Tenant Administrator or Platform Super Admin.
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
   * Check whether an authenticated actor is a Lab Administrator.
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
   * Restrict Lab Clinics endpoints strictly to Tenant Admin and Lab Admin roles.
   */
  private async assertCanAccessLabClinics(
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
      'Only Tenant Administrators and Lab Administrators can access Lab Clinics.',
    );
  }

  /**
   * Resolve branch ID for Lab Admin, or validate/resolve Lab branch for Tenant Admin.
   */
  private async resolveLabBranch(
    actor: AuthenticatedUser,
    tenantId: string,
    isTenantAdmin: boolean,
    requestedBranchId?: string,
  ): Promise<string> {
    if (isTenantAdmin) {
      if (requestedBranchId && requestedBranchId !== 'all') {
        const branch = await this.prisma.branch.findFirst({
          where: { id: requestedBranchId, tenantId, moduleKey: 'LAB' },
        });
        if (!branch) {
          throw new BadRequestException(
            'Specified branch is invalid or does not belong to the Dental Lab module.',
          );
        }
        return branch.id;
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

    const labAdminRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: 'lab-admin' },
      },
    });

    if (labAdminRole?.branchId) {
      return labAdminRole.branchId;
    }

    const userBranch = await this.prisma.userBranch.findFirst({
      where: {
        userId: actor.id,
        branch: { tenantId, moduleKey: 'LAB', status: 'ACTIVE' },
      },
    });

    if (userBranch?.branchId) {
      return userBranch.branchId;
    }

    throw new BadRequestException(
      'Your Lab Administrator account is not assigned to an active Dental Lab branch.',
    );
  }

  /**
   * Normalize clinic website URL so bare domains and full https/http URLs validate and render uniformly.
   */
  private normalizeWebsiteUrl(rawUrl: string): string {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      throw new BadRequestException('Clinic Website URL is required.');
    }

    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

    let parsed: URL;
    try {
      parsed = new URL(withProtocol);
    } catch {
      throw new BadRequestException('Please provide a valid clinic website URL.');
    }

    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      !parsed.hostname.includes('.')
    ) {
      throw new BadRequestException('Please provide a valid clinic website URL.');
    }

    if (parsed.pathname === '/' && !parsed.search && !parsed.hash) {
      return parsed.origin;
    }

    return parsed.toString().replace(/\/$/, '');
  }

  /**
   * Format a clinic entity with derived doctors, prosthesis types, orders, and pending payment metrics.
   */
  private formatClinicRecord(clinic: any) {
    const doctorsList = Array.isArray(clinic.doctors) ? clinic.doctors : [];
    const prosthesisIds = new Set<string>();
    let totalOrders = 0;
    let totalPending = 0;

    const doctors = doctorsList.map((doc: any) => {
      const workOrders = Array.isArray(doc.workOrders) ? doc.workOrders : [];
      let docPending = 0;

      for (const wo of workOrders) {
        if (wo.prosthesisTypeId) {
          prosthesisIds.add(wo.prosthesisTypeId);
        }
        const financials = computeWorkOrderFinancials(wo);
        docPending += financials.outstanding;
      }

      const roundedDocPending = roundCurrency2(docPending);
      totalOrders += workOrders.length;
      totalPending += roundedDocPending;

      return {
        id: doc.id,
        name: doc.name,
        email: doc.email,
        phone: doc.phone,
        specialization: doc.specialization,
        type: doc.type,
        isActive: doc.isActive,
        ordersCount: workOrders.length,
        pendingPayment: roundedDocPending,
      };
    });

    return {
      id: clinic.id,
      tenantId: clinic.tenantId,
      branchId: clinic.branchId,
      moduleKey: clinic.moduleKey,
      name: clinic.name,
      websiteUrl: clinic.websiteUrl,
      address: clinic.address,
      phone: clinic.phone,
      connectionStatus: clinic.connectionStatus,
      integrationDate: clinic.integrationDate,
      isActive: clinic.isActive,
      createdAt: clinic.createdAt,
      updatedAt: clinic.updatedAt,
      branch: clinic.branch || null,
      prosthesisTypesCount: prosthesisIds.size,
      doctorsCount: doctors.length,
      totalOrders,
      pendingPayment: roundCurrency2(totalPending),
      doctors,
    };
  }

  /**
   * List Lab clinics with branch scoping, search, status filtering, KPI stats, and pagination.
   */
  async findAll(tenantId: string, actor: AuthenticatedUser, query: QueryLabClinicsDto) {
    const { isTenantAdmin } = await this.assertCanAccessLabClinics(actor, tenantId);

    let effectiveBranchId: string | undefined;
    if (!isTenantAdmin) {
      effectiveBranchId = await this.resolveLabBranch(actor, tenantId, false);
    } else if (query.branchId && query.branchId !== 'all') {
      effectiveBranchId = query.branchId;
    }

    const scopeWhere: any = {
      tenantId,
      moduleKey: 'LAB',
      ...(effectiveBranchId && { branchId: effectiveBranchId }),
    };

    const [totalClinics, connectedCount, notConnectedCount, scopedClinics] = await Promise.all([
      this.prisma.labClinic.count({ where: scopeWhere }),
      this.prisma.labClinic.count({
        where: { ...scopeWhere, connectionStatus: LabClinicConnectionStatus.CONNECTED },
      }),
      this.prisma.labClinic.count({
        where: { ...scopeWhere, connectionStatus: LabClinicConnectionStatus.NOT_CONNECTED },
      }),
      this.prisma.labClinic.findMany({
        where: scopeWhere,
        select: { id: true },
      }),
    ]);

    const scopedClinicIds = scopedClinics.map((c) => c.id);
    const totalOrders =
      scopedClinicIds.length > 0
        ? await this.prisma.workOrder.count({
            where: {
              tenantId,
              moduleKey: 'LAB',
              status: { not: WorkOrderStatus.CANCELLED },
              doctor: { clinicId: { in: scopedClinicIds } },
            },
          })
        : 0;

    const filteredWhere: any = { ...scopeWhere };

    if (query.status && query.status !== 'ALL') {
      filteredWhere.connectionStatus = query.status as LabClinicConnectionStatus;
    }

    if (query.search && query.search.trim()) {
      const q = query.search.trim();
      filteredWhere.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { websiteUrl: { contains: q, mode: 'insensitive' } },
        { address: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
        { branch: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const [total, rawClinics] = await Promise.all([
      this.prisma.labClinic.count({ where: filteredWhere }),
      this.prisma.labClinic.findMany({
        where: filteredWhere,
        include: this.clinicInclude,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    return {
      items: rawClinics.map((c) => this.formatClinicRecord(c)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      stats: {
        totalClinics,
        connectedCount,
        notConnectedCount,
        totalOrders,
      },
    };
  }

  /**
   * Get single Lab clinic with doctors and activity details.
   */
  async findOne(tenantId: string, id: string, actor: AuthenticatedUser) {
    const { isTenantAdmin } = await this.assertCanAccessLabClinics(actor, tenantId);

    const clinic = await this.prisma.labClinic.findFirst({
      where: { id, tenantId, moduleKey: 'LAB' },
      include: this.clinicInclude,
    });

    if (!clinic) {
      throw new NotFoundException(`Clinic with ID "${id}" was not found.`);
    }

    if (!isTenantAdmin) {
      const labBranchId = await this.resolveLabBranch(actor, tenantId, false);
      if (clinic.branchId && clinic.branchId !== labBranchId) {
        throw new ForbiddenException('You do not have permission to view clinics outside your branch.');
      }
    }

    return this.formatClinicRecord(clinic);
  }

  /**
   * Create a new Non-Connected Clinic directly inside the Lab module.
   */
  async create(dto: CreateLabClinicDto, tenantId: string, actor: AuthenticatedUser) {
    const { isTenantAdmin } = await this.assertCanAccessLabClinics(actor, tenantId);
    const branchId = await this.resolveLabBranch(actor, tenantId, isTenantAdmin, dto.branchId);
    const normalizedName = dto.name.trim();
    const normalizedWebsiteUrl = this.normalizeWebsiteUrl(dto.websiteUrl);

    const duplicate = await this.prisma.labClinic.findFirst({
      where: {
        tenantId,
        branchId,
        name: { equals: normalizedName, mode: 'insensitive' },
      },
    });

    if (duplicate) {
      throw new ConflictException(
        `A clinic named "${normalizedName}" already exists in this lab branch.`,
      );
    }

    const created = await this.prisma.labClinic.create({
      data: {
        tenantId,
        branchId,
        moduleKey: 'LAB',
        name: normalizedName,
        websiteUrl: normalizedWebsiteUrl,
        address: dto.address?.trim() || null,
        phone: dto.phone?.trim() || null,
        connectionStatus: LabClinicConnectionStatus.NOT_CONNECTED,
        integrationDate: null,
        createdById: actor.id,
        isActive: true,
      },
      include: this.clinicInclude,
    });

    this.logger.log(
      `Lab clinic created (NOT_CONNECTED): "${created.name}" in branch "${branchId}" for tenant "${tenantId}"`,
    );

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        branchId,
        moduleKey: 'LAB',
        userId: actor.id,
        action: 'CREATE',
        resourceType: 'LAB_CLINIC',
        resourceId: created.id,
        newValues: {
          name: created.name,
          websiteUrl: created.websiteUrl,
          connectionStatus: created.connectionStatus,
        },
      },
    });

    return this.formatClinicRecord(created);
  }

  /**
   * Update basic clinic metadata (non-connection fields).
   */
  async update(
    id: string,
    dto: UpdateLabClinicDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const { isTenantAdmin } = await this.assertCanAccessLabClinics(actor, tenantId);

    const existing = await this.prisma.labClinic.findFirst({
      where: { id, tenantId, moduleKey: 'LAB' },
    });

    if (!existing) {
      throw new NotFoundException(`Clinic with ID "${id}" was not found.`);
    }

    if (!isTenantAdmin) {
      const labBranchId = await this.resolveLabBranch(actor, tenantId, false);
      if (existing.branchId && existing.branchId !== labBranchId) {
        throw new ForbiddenException('You cannot modify clinics belonging to another branch.');
      }
    }

    const normalizedName = dto.name !== undefined ? dto.name.trim() : undefined;
    if (normalizedName && normalizedName.toLowerCase() !== existing.name.toLowerCase()) {
      const duplicate = await this.prisma.labClinic.findFirst({
        where: {
          tenantId,
          branchId: existing.branchId,
          id: { not: id },
          name: { equals: normalizedName, mode: 'insensitive' },
        },
      });
      if (duplicate) {
        throw new ConflictException(
          `A clinic named "${normalizedName}" already exists in this lab branch.`,
        );
      }
    }

    const normalizedUrl =
      dto.websiteUrl !== undefined ? this.normalizeWebsiteUrl(dto.websiteUrl) : undefined;

    const updated = await this.prisma.labClinic.update({
      where: { id },
      data: {
        ...(normalizedName !== undefined && { name: normalizedName }),
        ...(normalizedUrl !== undefined && { websiteUrl: normalizedUrl }),
        ...(dto.address !== undefined && { address: dto.address?.trim() || null }),
        ...(dto.phone !== undefined && { phone: dto.phone?.trim() || null }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
      include: this.clinicInclude,
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        branchId: existing.branchId,
        moduleKey: 'LAB',
        userId: actor.id,
        action: 'UPDATE',
        resourceType: 'LAB_CLINIC',
        resourceId: updated.id,
        oldValues: {
          name: existing.name,
          websiteUrl: existing.websiteUrl,
          isActive: existing.isActive,
        },
        newValues: {
          name: updated.name,
          websiteUrl: updated.websiteUrl,
          isActive: updated.isActive,
        },
      },
    });

    return this.formatClinicRecord(updated);
  }

  /**
   * Delete Lab Clinic — strictly restricted to Tenant Admin (or Super Admin in tenant context).
   */
  async delete(id: string, tenantId: string, actor: AuthenticatedUser) {
    const isTenantAdmin = await this.isTenantAdminUser(actor, tenantId);
    if (!isTenantAdmin) {
      throw new ForbiddenException('Only Tenant Administrators can delete clinics.');
    }

    const existing = await this.prisma.labClinic.findFirst({
      where: { id, tenantId, moduleKey: 'LAB' },
      include: {
        _count: {
          select: { doctors: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException(`Clinic with ID "${id}" was not found.`);
    }

    const workOrdersCount = await this.prisma.workOrder.count({
      where: {
        tenantId,
        moduleKey: 'LAB',
        status: { not: WorkOrderStatus.CANCELLED },
        doctor: { clinicId: id },
      },
    });

    if (existing._count.doctors > 0 || workOrdersCount > 0) {
      throw new ConflictException(
        `Cannot delete clinic "${existing.name}" because it has ${existing._count.doctors} registered doctor(s) and ${workOrdersCount} associated work order(s).`,
      );
    }

    await this.prisma.labClinic.delete({
      where: { id },
    });

    this.logger.log(`Lab clinic deleted: "${existing.name}" (${id}) for tenant "${tenantId}"`);

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        branchId: existing.branchId,
        moduleKey: 'LAB',
        userId: actor.id,
        action: 'DELETE',
        resourceType: 'LAB_CLINIC',
        resourceId: id,
        oldValues: {
          name: existing.name,
          websiteUrl: existing.websiteUrl,
          connectionStatus: existing.connectionStatus,
        },
      },
    });

    return { success: true, message: 'Clinic deleted successfully.' };
  }
}
