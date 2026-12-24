import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  ConnectionSide,
  LabClinicConnectionStatus,
  WorkOrderStatus,
} from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import { ConnectionsService } from '../../../core/connections/connections.service';
import { NotificationsGateway } from '../../../core/notifications/notifications.gateway';
import {
  ConnectPartnerDto,
  QueryIncomingRequestsDto,
  VerifyPartnerTargetDto,
} from '../../../core/connections/dto/connection.dto';
import { normalizeWebsiteUrl } from '../../../core/connections/partner-code.util';
import {
  computeWorkOrderFinancials,
  roundCurrency2,
} from '../work-orders/utils/work-order-financials.util';
import {
  CreateLabClinicDto,
  QueryLabClinicsDto,
  UpdateClinicProsthesisSettingsDto,
  UpdateLabClinicDto,
} from './dto';
import { Decimal } from '@prisma/client/runtime/library';

@Injectable()
export class LabClinicsService {
  private readonly logger = new Logger(LabClinicsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly connectionsService: ConnectionsService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  private readonly clinicInclude = {
    branch: {
      select: { id: true, name: true, code: true },
    },
    clinicProstheses: {
      where: { isActive: true },
      select: {
        id: true,
        prosthesisTypeId: true,
        price: true,
      },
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
   * Enforce strict Lab Admin access and resolve the Lab Admin's assigned LAB branch.
   */
  private async resolveLabAdminBranch(actor: AuthenticatedUser, tenantId: string): Promise<string> {
    return this.connectionsService.assertStrictBranchAdmin(actor, tenantId, ConnectionSide.LAB);
  }

  /**
   * Format a LabClinic record with derived doctors, order metrics, and connection metadata.
   */
  private formatClinicRecord(clinic: any, connMeta?: { remoteTenantName?: string; remoteBranchName?: string }) {
    const doctorsList = Array.isArray(clinic.doctors) ? clinic.doctors : [];
    const assignedProstheses = Array.isArray(clinic.clinicProstheses)
      ? clinic.clinicProstheses
      : [];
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
      partnerCode: clinic.partnerCode || null,
      notes: clinic.notes || null,
      connectionStatus: clinic.connectionStatus,
      connectionId: clinic.connectionId || null,
      remoteTenantId: clinic.remoteTenantId || null,
      remoteBranchId: clinic.remoteBranchId || null,
      remoteTenantName: connMeta?.remoteTenantName || null,
      remoteBranchName: connMeta?.remoteBranchName || null,
      isSameTenant: Boolean(clinic.isSameTenant),
      integrationDate: clinic.integrationDate,
      requestedAt: clinic.requestedAt || null,
      rejectedReason: clinic.rejectedReason || null,
      disconnectedAt: clinic.disconnectedAt || null,
      isActive: clinic.isActive,
      createdAt: clinic.createdAt,
      updatedAt: clinic.updatedAt,
      branch: clinic.branch || null,
      prosthesisTypesCount:
        clinic.connectionStatus === LabClinicConnectionStatus.CONNECTED ||
        assignedProstheses.length > 0
          ? assignedProstheses.length
          : prosthesisIds.size,
      doctorsCount: doctors.length,
      totalOrders,
      pendingPayment: roundCurrency2(totalPending),
      doctors,
    };
  }

  /**
   * Enrich directory rows with partner tenant/branch names for linked records.
   */
  private async enrichRemoteMetadata(clinics: any[]) {
    const connIds = clinics.map((c) => c.connectionId).filter(Boolean) as string[];
    const metaMap = new Map<string, { remoteTenantName?: string; remoteBranchName?: string }>();

    if (connIds.length > 0) {
      const conns = await this.prisma.labClinicConnection.findMany({
        where: { id: { in: connIds } },
        select: {
          id: true,
          clinicTenant: { select: { name: true } },
          clinicBranch: { select: { name: true } },
        },
      });
      for (const conn of conns) {
        metaMap.set(conn.id, {
          remoteTenantName: conn.clinicTenant?.name,
          remoteBranchName: conn.clinicBranch?.name,
        });
      }
    }

    return clinics.map((c) =>
      this.formatClinicRecord(c, c.connectionId ? metaMap.get(c.connectionId) : undefined),
    );
  }

  /**
   * List Lab clinics scoped to the Lab Admin's branch with KPI stats, filters, and pagination.
   */
  async findAll(tenantId: string, actor: AuthenticatedUser, query: QueryLabClinicsDto) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);

    const scopeWhere: any = {
      tenantId,
      moduleKey: 'LAB',
      branchId: labBranchId,
    };

    const [
      totalClinics,
      connectedCount,
      pendingCount,
      notConnectedCount,
      rejectedCount,
      disconnectedCount,
      incomingRequestsCount,
      scopedClinics,
      branchPartnerInfo,
    ] = await Promise.all([
      this.prisma.labClinic.count({ where: scopeWhere }),
      this.prisma.labClinic.count({
        where: { ...scopeWhere, connectionStatus: LabClinicConnectionStatus.CONNECTED },
      }),
      this.prisma.labClinic.count({
        where: { ...scopeWhere, connectionStatus: LabClinicConnectionStatus.PENDING },
      }),
      this.prisma.labClinic.count({
        where: { ...scopeWhere, connectionStatus: LabClinicConnectionStatus.NOT_CONNECTED },
      }),
      this.prisma.labClinic.count({
        where: { ...scopeWhere, connectionStatus: LabClinicConnectionStatus.REJECTED },
      }),
      this.prisma.labClinic.count({
        where: { ...scopeWhere, connectionStatus: LabClinicConnectionStatus.DISCONNECTED },
      }),
      this.prisma.labClinicConnection.count({
        where: {
          labTenantId: tenantId,
          labBranchId,
          status: LabClinicConnectionStatus.PENDING,
          initiatedBySide: ConnectionSide.CLINIC,
        },
      }),
      this.prisma.labClinic.findMany({
        where: scopeWhere,
        select: { id: true },
      }),
      this.connectionsService.getBranchPartnerInfo(tenantId, labBranchId),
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
        { partnerCode: { contains: q, mode: 'insensitive' } },
        { address: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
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

    const items = await this.enrichRemoteMetadata(rawClinics);

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      stats: {
        totalClinics,
        connectedCount,
        pendingCount,
        notConnectedCount,
        rejectedCount,
        disconnectedCount,
        incomingRequestsCount,
        totalOrders,
      },
      branchPartnerInfo,
    };
  }

  /**
   * Get incoming PENDING connection requests targeting the Lab Admin's branch.
   */
  async getIncomingRequests(
    tenantId: string,
    actor: AuthenticatedUser,
    query: QueryIncomingRequestsDto,
  ) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);
    return this.connectionsService.getIncomingRequests(
      ConnectionSide.LAB,
      tenantId,
      labBranchId,
      query,
    );
  }

  /**
   * List active CLINIC branches within the same organization for Same-Tenant connections.
   */
  async getSameTenantBranches(tenantId: string, actor: AuthenticatedUser) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);
    return this.connectionsService.getSameTenantOppositeBranches(
      tenantId,
      labBranchId,
      ConnectionSide.LAB,
    );
  }

  /**
   * Verify a target Clinic branch (Same-Tenant picker OR Cross-Tenant Website URL + Partner Code).
   */
  async verifyTarget(
    tenantId: string,
    actor: AuthenticatedUser,
    dto: VerifyPartnerTargetDto,
  ) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);
    return this.connectionsService.resolveTargetBranch({
      sourceSide: ConnectionSide.LAB,
      sourceTenantId: tenantId,
      sourceBranchId: labBranchId,
      connectionScope: dto.connectionScope,
      targetBranchId: dto.targetBranchId,
      websiteUrl: dto.websiteUrl,
      partnerCode: dto.partnerCode,
    });
  }

  /**
   * Get single Lab clinic with doctors and activity details.
   */
  async findOne(tenantId: string, id: string, actor: AuthenticatedUser) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);

    const clinic = await this.prisma.labClinic.findFirst({
      where: { id, tenantId, moduleKey: 'LAB', branchId: labBranchId },
      include: this.clinicInclude,
    });

    if (!clinic) {
      throw new NotFoundException(`Clinic with ID "${id}" was not found.`);
    }

    const [enriched] = await this.enrichRemoteMetadata([clinic]);
    return enriched;
  }

  /**
   * Get all available Lab branch prosthesis types along with clinic-specific assignments & custom prices.
   */
  async getProsthesisSettings(id: string, tenantId: string, actor: AuthenticatedUser) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);

    const clinic = await this.prisma.labClinic.findFirst({
      where: { id, tenantId, moduleKey: 'LAB', branchId: labBranchId },
      select: {
        id: true,
        name: true,
        connectionStatus: true,
        connectionId: true,
        remoteTenantId: true,
        remoteBranchId: true,
      },
    });

    if (!clinic) {
      throw new NotFoundException(`Clinic with ID "${id}" was not found.`);
    }

    if (clinic.connectionStatus !== LabClinicConnectionStatus.CONNECTED) {
      throw new BadRequestException(
        'Prosthesis settings can only be configured for connected clinics.',
      );
    }

    const [allProsthesisTypes, existingAssignments] = await Promise.all([
      this.prisma.prosthesisType.findMany({
        where: {
          tenantId,
          branchId: labBranchId,
          moduleKey: 'LAB',
        },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          description: true,
          price: true,
        },
      }),
      this.prisma.labClinicProsthesis.findMany({
        where: {
          labClinicId: clinic.id,
          isActive: true,
        },
        select: {
          prosthesisTypeId: true,
          price: true,
        },
      }),
    ]);

    const assignmentMap = new Map(
      existingAssignments.map((a) => [a.prosthesisTypeId, Number(a.price)]),
    );

    return {
      clinic: {
        id: clinic.id,
        name: clinic.name,
        connectionStatus: clinic.connectionStatus,
      },
      items: allProsthesisTypes.map((pt) => {
        const defaultPrice = roundCurrency2(Number(pt.price || 0));
        const assigned = assignmentMap.has(pt.id);
        return {
          prosthesisTypeId: pt.id,
          name: pt.name,
          description: pt.description || null,
          defaultPrice,
          assigned,
          customPrice: assigned
            ? roundCurrency2(assignmentMap.get(pt.id) ?? defaultPrice)
            : defaultPrice,
        };
      }),
    };
  }

  /**
   * Persist assigned prosthesis types and clinic-specific amounts for a connected clinic.
   */
  async updateProsthesisSettings(
    id: string,
    dto: UpdateClinicProsthesisSettingsDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);

    const clinic = await this.prisma.labClinic.findFirst({
      where: { id, tenantId, moduleKey: 'LAB', branchId: labBranchId },
      select: {
        id: true,
        name: true,
        connectionStatus: true,
        connectionId: true,
        remoteTenantId: true,
        remoteBranchId: true,
      },
    });

    if (!clinic) {
      throw new NotFoundException(`Clinic with ID "${id}" was not found.`);
    }

    if (clinic.connectionStatus !== LabClinicConnectionStatus.CONNECTED) {
      throw new BadRequestException(
        'Prosthesis settings can only be configured for connected clinics.',
      );
    }

    const dedupedMap = new Map<string, number>();
    for (const item of dto.assignments || []) {
      dedupedMap.set(item.prosthesisTypeId, roundCurrency2(Number(item.price || 0)));
    }
    const selectedIds = Array.from(dedupedMap.keys());

    if (selectedIds.length > 0) {
      const validTypes = await this.prisma.prosthesisType.findMany({
        where: {
          id: { in: selectedIds },
          tenantId,
          branchId: labBranchId,
          moduleKey: 'LAB',
        },
        select: { id: true },
      });
      const validSet = new Set(validTypes.map((pt) => pt.id));
      const invalidIds = selectedIds.filter((pid) => !validSet.has(pid));
      if (invalidIds.length > 0) {
        throw new BadRequestException(
          'One or more selected prosthesis types do not belong to your Dental Lab branch.',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (selectedIds.length === 0) {
        await tx.labClinicProsthesis.deleteMany({
          where: { labClinicId: clinic.id },
        });
      } else {
        await tx.labClinicProsthesis.deleteMany({
          where: {
            labClinicId: clinic.id,
            prosthesisTypeId: { notIn: selectedIds },
          },
        });

        for (const [prosthesisTypeId, customPrice] of dedupedMap.entries()) {
          await tx.labClinicProsthesis.upsert({
            where: {
              labClinicId_prosthesisTypeId: {
                labClinicId: clinic.id,
                prosthesisTypeId,
              },
            },
            update: {
              tenantId,
              branchId: labBranchId,
              price: new Decimal(customPrice),
              isActive: true,
            },
            create: {
              tenantId,
              branchId: labBranchId,
              labClinicId: clinic.id,
              prosthesisTypeId,
              price: new Decimal(customPrice),
              isActive: true,
              createdById: actor.id,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          tenantId,
          branchId: labBranchId,
          moduleKey: 'LAB',
          userId: actor.id,
          action: 'UPDATE_CLINIC_PROSTHESIS_SETTINGS',
          resourceType: 'LAB_CLINIC',
          resourceId: clinic.id,
          newValues: {
            assignedCount: selectedIds.length,
            assignments: Array.from(dedupedMap.entries()).map(([prosthesisTypeId, price]) => ({
              prosthesisTypeId,
              price,
            })),
          },
        },
      });
    });

    try {
      this.notificationsGateway.sendToTenant(tenantId, 'lab_clinic:prosthesis_updated', {
        labClinicId: clinic.id,
      });
      if (clinic.remoteTenantId) {
        this.notificationsGateway.sendToTenant(
          clinic.remoteTenantId,
          'clinic_lab:prosthesis_updated',
          {
            labBranchId,
            clinicBranchId: clinic.remoteBranchId,
            connectionId: clinic.connectionId,
          },
        );
      }
    } catch (err) {
      this.logger.warn(
        `Failed to broadcast prosthesis settings update: ${(err as any)?.message || err}`,
      );
    }

    return this.getProsthesisSettings(id, tenantId, actor);
  }

  /**
   * Create a Clinic entry inside the Lab module — either SAVE_FOR_LATER (NOT_CONNECTED)
   * or CONNECT_NOW (immediately initiates PENDING approval request).
   */
  async create(dto: CreateLabClinicDto, tenantId: string, actor: AuthenticatedUser) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);
    const actionMode = dto.actionMode || 'SAVE_FOR_LATER';

    if (actionMode === 'CONNECT_NOW') {
      if (!dto.connectionScope) {
        throw new BadRequestException('Connection scope is required when connecting now.');
      }

      const target = await this.connectionsService.resolveTargetBranch({
        sourceSide: ConnectionSide.LAB,
        sourceTenantId: tenantId,
        sourceBranchId: labBranchId,
        connectionScope: dto.connectionScope,
        targetBranchId: dto.targetBranchId,
        websiteUrl: dto.websiteUrl,
        partnerCode: dto.partnerCode,
      });

      const { localRecord } = await this.connectionsService.initiateRequest({
        sourceSide: ConnectionSide.LAB,
        sourceTenantId: tenantId,
        sourceBranchId: labBranchId,
        actor,
        target,
        localMeta: {
          name: dto.name?.trim() || target.branchName,
          websiteUrl: dto.websiteUrl?.trim() || target.websiteUrl,
          address: dto.address !== undefined ? dto.address : target.address,
          phone: dto.phone !== undefined ? dto.phone : target.phone,
          notes: dto.notes,
        },
      });

      return this.findOne(tenantId, localRecord.id, actor);
    }

    // SAVE_FOR_LATER: Store local NOT_CONNECTED clinic record
    const normalizedName = dto.name?.trim();
    if (!normalizedName || normalizedName.length < 2) {
      throw new BadRequestException('Clinic name must be at least 2 characters.');
    }
    if (!dto.websiteUrl?.trim()) {
      throw new BadRequestException('Clinic Website URL is required.');
    }
    const normalizedWebsiteUrl = normalizeWebsiteUrl(dto.websiteUrl);
    const normalizedPartnerCode = dto.partnerCode?.trim()
      ? dto.partnerCode.trim().toUpperCase()
      : null;

    const duplicate = await this.prisma.labClinic.findFirst({
      where: {
        tenantId,
        branchId: labBranchId,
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
        branchId: labBranchId,
        moduleKey: 'LAB',
        name: normalizedName,
        websiteUrl: normalizedWebsiteUrl,
        address: dto.address?.trim() || null,
        phone: dto.phone?.trim() || null,
        partnerCode: normalizedPartnerCode,
        notes: dto.notes?.trim() || null,
        connectionStatus: LabClinicConnectionStatus.NOT_CONNECTED,
        integrationDate: null,
        createdById: actor.id,
        isActive: true,
      },
      include: this.clinicInclude,
    });

    this.logger.log(
      `Lab clinic created (NOT_CONNECTED): "${created.name}" in branch "${labBranchId}" for tenant "${tenantId}"`,
    );

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        branchId: labBranchId,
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
   * Initiate or re-initiate a PENDING connection request from an existing LabClinic record.
   */
  async connectExisting(
    id: string,
    dto: ConnectPartnerDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);

    const existing = await this.prisma.labClinic.findFirst({
      where: { id, tenantId, moduleKey: 'LAB', branchId: labBranchId },
    });

    if (!existing) {
      throw new NotFoundException(`Clinic with ID "${id}" was not found.`);
    }

    if (existing.connectionStatus === LabClinicConnectionStatus.CONNECTED) {
      throw new ConflictException(`Clinic "${existing.name}" is already connected.`);
    }
    if (existing.connectionStatus === LabClinicConnectionStatus.PENDING) {
      throw new ConflictException(`A connection request for "${existing.name}" is already pending.`);
    }

    const target = await this.connectionsService.resolveTargetBranch({
      sourceSide: ConnectionSide.LAB,
      sourceTenantId: tenantId,
      sourceBranchId: labBranchId,
      connectionScope: dto.connectionScope,
      targetBranchId: dto.targetBranchId,
      websiteUrl: dto.websiteUrl || existing.websiteUrl,
      partnerCode: dto.partnerCode || existing.partnerCode || undefined,
    });

    await this.connectionsService.initiateRequest({
      sourceSide: ConnectionSide.LAB,
      sourceTenantId: tenantId,
      sourceBranchId: labBranchId,
      actor,
      target,
      localMeta: {
        localRecordId: existing.id,
        name: dto.name?.trim() || existing.name,
        websiteUrl: dto.websiteUrl?.trim() || existing.websiteUrl,
        address: dto.address !== undefined ? dto.address : existing.address,
        phone: dto.phone !== undefined ? dto.phone : existing.phone,
        notes: dto.notes !== undefined ? dto.notes : existing.notes,
      },
    });

    return this.findOne(tenantId, existing.id, actor);
  }

  /**
   * Accept an incoming PENDING request from a Clinic branch.
   */
  async acceptRequest(connectionId: string, tenantId: string, actor: AuthenticatedUser) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);
    const result = await this.connectionsService.acceptRequest({
      connectionId,
      receiverSide: ConnectionSide.LAB,
      receiverTenantId: tenantId,
      receiverBranchId: labBranchId,
      actor,
    });
    return this.findOne(tenantId, result.receiverRecord.id, actor);
  }

  /**
   * Reject an incoming PENDING request from a Clinic branch.
   */
  async rejectRequest(
    connectionId: string,
    tenantId: string,
    actor: AuthenticatedUser,
    reason?: string,
  ) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);
    return this.connectionsService.rejectRequest({
      connectionId,
      receiverSide: ConnectionSide.LAB,
      receiverTenantId: tenantId,
      receiverBranchId: labBranchId,
      actor,
      reason,
    });
  }

  /**
   * Cancel an outgoing PENDING connection request.
   */
  async cancelRequest(id: string, tenantId: string, actor: AuthenticatedUser) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);
    const existing = await this.prisma.labClinic.findFirst({
      where: { id, tenantId, moduleKey: 'LAB', branchId: labBranchId },
    });

    if (!existing) {
      throw new NotFoundException(`Clinic with ID "${id}" was not found.`);
    }
    if (!existing.connectionId || existing.connectionStatus !== LabClinicConnectionStatus.PENDING) {
      throw new BadRequestException('No pending outgoing connection request exists for this clinic.');
    }

    await this.connectionsService.cancelRequest({
      connectionId: existing.connectionId,
      initiatorSide: ConnectionSide.LAB,
      initiatorTenantId: tenantId,
      initiatorBranchId: labBranchId,
      actor,
    });

    return this.findOne(tenantId, existing.id, actor);
  }

  /**
   * Disconnect an active CONNECTED clinic.
   */
  async disconnect(id: string, tenantId: string, actor: AuthenticatedUser) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);
    const existing = await this.prisma.labClinic.findFirst({
      where: { id, tenantId, moduleKey: 'LAB', branchId: labBranchId },
    });

    if (!existing) {
      throw new NotFoundException(`Clinic with ID "${id}" was not found.`);
    }
    if (!existing.connectionId || existing.connectionStatus !== LabClinicConnectionStatus.CONNECTED) {
      throw new BadRequestException('This clinic is not currently connected.');
    }

    await this.connectionsService.disconnectConnection({
      connectionId: existing.connectionId,
      actorSide: ConnectionSide.LAB,
      actorTenantId: tenantId,
      actorBranchId: labBranchId,
      actor,
    });

    return this.findOne(tenantId, existing.id, actor);
  }

  /**
   * Update basic clinic metadata (Lab Admin only).
   */
  async update(
    id: string,
    dto: UpdateLabClinicDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);

    const existing = await this.prisma.labClinic.findFirst({
      where: { id, tenantId, moduleKey: 'LAB', branchId: labBranchId },
    });

    if (!existing) {
      throw new NotFoundException(`Clinic with ID "${id}" was not found.`);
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
      dto.websiteUrl !== undefined ? normalizeWebsiteUrl(dto.websiteUrl) : undefined;
    const normalizedPartnerCode =
      dto.partnerCode !== undefined
        ? dto.partnerCode?.trim()
          ? dto.partnerCode.trim().toUpperCase()
          : null
        : undefined;

    const updated = await this.prisma.labClinic.update({
      where: { id },
      data: {
        ...(normalizedName !== undefined && { name: normalizedName }),
        ...(normalizedUrl !== undefined && { websiteUrl: normalizedUrl }),
        ...(dto.address !== undefined && { address: dto.address?.trim() || null }),
        ...(dto.phone !== undefined && { phone: dto.phone?.trim() || null }),
        ...(normalizedPartnerCode !== undefined && { partnerCode: normalizedPartnerCode }),
        ...(dto.notes !== undefined && { notes: dto.notes?.trim() || null }),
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

    const [enriched] = await this.enrichRemoteMetadata([updated]);
    return enriched;
  }

  /**
   * Delete Lab Clinic — strictly restricted to Lab Admin on non-connected records with 0 doctors/work orders.
   * Also cleans up any non-CONNECTED connection/counterparty records and notifies the associated clinic module.
   */
  async delete(id: string, tenantId: string, actor: AuthenticatedUser) {
    const labBranchId = await this.resolveLabAdminBranch(actor, tenantId);

    const existing = await this.prisma.labClinic.findFirst({
      where: { id, tenantId, moduleKey: 'LAB', branchId: labBranchId },
      include: {
        _count: {
          select: { doctors: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException(`Clinic with ID "${id}" was not found.`);
    }

    if (existing.connectionStatus === LabClinicConnectionStatus.CONNECTED) {
      throw new ConflictException(
        'Please disconnect this clinic before deleting the entry.',
      );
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

    await this.connectionsService.handlePartnerDeleted({
      side: ConnectionSide.LAB,
      tenantId,
      branchId: labBranchId,
      actor,
      deletedRecord: existing,
    });

    this.logger.log(`Lab clinic deleted: "${existing.name}" (${id}) for tenant "${tenantId}"`);

    return { success: true, message: 'Clinic deleted successfully.' };
  }
}
