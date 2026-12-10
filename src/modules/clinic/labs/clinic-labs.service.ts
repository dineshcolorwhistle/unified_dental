import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConnectionSide, LabClinicConnectionStatus } from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import { ConnectionsService } from '../../../core/connections/connections.service';
import {
  ConnectPartnerDto,
  QueryIncomingRequestsDto,
  VerifyPartnerTargetDto,
} from '../../../core/connections/dto/connection.dto';
import { normalizeWebsiteUrl } from '../../../core/connections/partner-code.util';
import { CreateClinicLabDto, QueryClinicLabsDto, UpdateClinicLabDto } from './dto';

@Injectable()
export class ClinicLabsService {
  private readonly logger = new Logger(ClinicLabsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly connectionsService: ConnectionsService,
  ) {}

  private readonly labInclude = {
    branch: {
      select: { id: true, name: true, code: true },
    },
  };

  /**
   * Enforce strict Clinic Admin access and resolve the Clinic Admin's assigned CLINIC branch.
   */
  private async resolveClinicAdminBranch(
    actor: AuthenticatedUser,
    tenantId: string,
  ): Promise<string> {
    return this.connectionsService.assertStrictBranchAdmin(
      actor,
      tenantId,
      ConnectionSide.CLINIC,
    );
  }

  /**
   * Format a ClinicLab entry with remote tenant/branch metadata.
   */
  private formatLabRecord(
    lab: any,
    connMeta?: { remoteTenantName?: string; remoteBranchName?: string },
  ) {
    return {
      id: lab.id,
      tenantId: lab.tenantId,
      branchId: lab.branchId,
      moduleKey: lab.moduleKey,
      name: lab.name,
      websiteUrl: lab.websiteUrl,
      address: lab.address,
      phone: lab.phone,
      partnerCode: lab.partnerCode || null,
      notes: lab.notes || null,
      connectionStatus: lab.connectionStatus,
      connectionId: lab.connectionId || null,
      remoteTenantId: lab.remoteTenantId || null,
      remoteBranchId: lab.remoteBranchId || null,
      remoteTenantName: connMeta?.remoteTenantName || null,
      remoteBranchName: connMeta?.remoteBranchName || null,
      isSameTenant: Boolean(lab.isSameTenant),
      integrationDate: lab.integrationDate,
      requestedAt: lab.requestedAt || null,
      rejectedReason: lab.rejectedReason || null,
      disconnectedAt: lab.disconnectedAt || null,
      isActive: lab.isActive,
      createdAt: lab.createdAt,
      updatedAt: lab.updatedAt,
      branch: lab.branch || null,
    };
  }

  private async enrichRemoteMetadata(labs: any[]) {
    const connIds = labs.map((l) => l.connectionId).filter(Boolean) as string[];
    const metaMap = new Map<string, { remoteTenantName?: string; remoteBranchName?: string }>();

    if (connIds.length > 0) {
      const conns = await this.prisma.labClinicConnection.findMany({
        where: { id: { in: connIds } },
        select: {
          id: true,
          labTenant: { select: { name: true } },
          labBranch: { select: { name: true } },
        },
      });
      for (const conn of conns) {
        metaMap.set(conn.id, {
          remoteTenantName: conn.labTenant?.name,
          remoteBranchName: conn.labBranch?.name,
        });
      }
    }

    return labs.map((l) =>
      this.formatLabRecord(l, l.connectionId ? metaMap.get(l.connectionId) : undefined),
    );
  }

  /**
   * List Clinic Labs scoped to the Clinic Admin's branch with KPI stats, filters, and pagination.
   */
  async findAll(tenantId: string, actor: AuthenticatedUser, query: QueryClinicLabsDto) {
    const clinicBranchId = await this.resolveClinicAdminBranch(actor, tenantId);

    const scopeWhere: any = {
      tenantId,
      moduleKey: 'CLINIC',
      branchId: clinicBranchId,
    };

    const [
      totalLabs,
      connectedCount,
      pendingCount,
      notConnectedCount,
      rejectedCount,
      disconnectedCount,
      incomingRequestsCount,
      branchPartnerInfo,
    ] = await Promise.all([
      this.prisma.clinicLab.count({ where: scopeWhere }),
      this.prisma.clinicLab.count({
        where: { ...scopeWhere, connectionStatus: LabClinicConnectionStatus.CONNECTED },
      }),
      this.prisma.clinicLab.count({
        where: { ...scopeWhere, connectionStatus: LabClinicConnectionStatus.PENDING },
      }),
      this.prisma.clinicLab.count({
        where: { ...scopeWhere, connectionStatus: LabClinicConnectionStatus.NOT_CONNECTED },
      }),
      this.prisma.clinicLab.count({
        where: { ...scopeWhere, connectionStatus: LabClinicConnectionStatus.REJECTED },
      }),
      this.prisma.clinicLab.count({
        where: { ...scopeWhere, connectionStatus: LabClinicConnectionStatus.DISCONNECTED },
      }),
      this.prisma.labClinicConnection.count({
        where: {
          clinicTenantId: tenantId,
          clinicBranchId,
          status: LabClinicConnectionStatus.PENDING,
          initiatedBySide: ConnectionSide.LAB,
        },
      }),
      this.connectionsService.getBranchPartnerInfo(tenantId, clinicBranchId),
    ]);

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

    const [total, rawLabs] = await Promise.all([
      this.prisma.clinicLab.count({ where: filteredWhere }),
      this.prisma.clinicLab.findMany({
        where: filteredWhere,
        include: this.labInclude,
        orderBy: [{ createdAt: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    const items = await this.enrichRemoteMetadata(rawLabs);

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      stats: {
        totalLabs,
        connectedCount,
        pendingCount,
        notConnectedCount,
        rejectedCount,
        disconnectedCount,
        incomingRequestsCount,
      },
      branchPartnerInfo,
    };
  }

  /**
   * Get incoming PENDING connection requests targeting the Clinic Admin's branch.
   */
  async getIncomingRequests(
    tenantId: string,
    actor: AuthenticatedUser,
    query: QueryIncomingRequestsDto,
  ) {
    const clinicBranchId = await this.resolveClinicAdminBranch(actor, tenantId);
    return this.connectionsService.getIncomingRequests(
      ConnectionSide.CLINIC,
      tenantId,
      clinicBranchId,
      query,
    );
  }

  /**
   * List active LAB branches within the same organization for Same-Tenant connections.
   */
  async getSameTenantBranches(tenantId: string, actor: AuthenticatedUser) {
    const clinicBranchId = await this.resolveClinicAdminBranch(actor, tenantId);
    return this.connectionsService.getSameTenantOppositeBranches(
      tenantId,
      clinicBranchId,
      ConnectionSide.CLINIC,
    );
  }

  /**
   * Verify a target Lab branch (Same-Tenant picker OR Cross-Tenant Website URL + Partner Code).
   */
  async verifyTarget(
    tenantId: string,
    actor: AuthenticatedUser,
    dto: VerifyPartnerTargetDto,
  ) {
    const clinicBranchId = await this.resolveClinicAdminBranch(actor, tenantId);
    return this.connectionsService.resolveTargetBranch({
      sourceSide: ConnectionSide.CLINIC,
      sourceTenantId: tenantId,
      sourceBranchId: clinicBranchId,
      connectionScope: dto.connectionScope,
      targetBranchId: dto.targetBranchId,
      websiteUrl: dto.websiteUrl,
      partnerCode: dto.partnerCode,
    });
  }

  /**
   * Get single ClinicLab entry by ID.
   */
  async findOne(tenantId: string, id: string, actor: AuthenticatedUser) {
    const clinicBranchId = await this.resolveClinicAdminBranch(actor, tenantId);

    const lab = await this.prisma.clinicLab.findFirst({
      where: { id, tenantId, moduleKey: 'CLINIC', branchId: clinicBranchId },
      include: this.labInclude,
    });

    if (!lab) {
      throw new NotFoundException(`Dental lab with ID "${id}" was not found.`);
    }

    const [enriched] = await this.enrichRemoteMetadata([lab]);
    return enriched;
  }

  /**
   * Create a Lab entry inside the Clinic module — either SAVE_FOR_LATER (NOT_CONNECTED)
   * or CONNECT_NOW (immediately initiates PENDING approval request).
   */
  async create(dto: CreateClinicLabDto, tenantId: string, actor: AuthenticatedUser) {
    const clinicBranchId = await this.resolveClinicAdminBranch(actor, tenantId);
    const actionMode = dto.actionMode || 'SAVE_FOR_LATER';

    if (actionMode === 'CONNECT_NOW') {
      if (!dto.connectionScope) {
        throw new BadRequestException('Connection scope is required when connecting now.');
      }

      const target = await this.connectionsService.resolveTargetBranch({
        sourceSide: ConnectionSide.CLINIC,
        sourceTenantId: tenantId,
        sourceBranchId: clinicBranchId,
        connectionScope: dto.connectionScope,
        targetBranchId: dto.targetBranchId,
        websiteUrl: dto.websiteUrl,
        partnerCode: dto.partnerCode,
      });

      const { localRecord } = await this.connectionsService.initiateRequest({
        sourceSide: ConnectionSide.CLINIC,
        sourceTenantId: tenantId,
        sourceBranchId: clinicBranchId,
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

    // SAVE_FOR_LATER: Save local NOT_CONNECTED lab record
    const normalizedName = dto.name?.trim();
    if (!normalizedName || normalizedName.length < 2) {
      throw new BadRequestException('Lab name must be at least 2 characters.');
    }
    if (!dto.websiteUrl?.trim()) {
      throw new BadRequestException('Lab Website URL is required.');
    }
    const normalizedWebsiteUrl = normalizeWebsiteUrl(dto.websiteUrl);
    const normalizedPartnerCode = dto.partnerCode?.trim()
      ? dto.partnerCode.trim().toUpperCase()
      : null;

    const duplicate = await this.prisma.clinicLab.findFirst({
      where: {
        tenantId,
        branchId: clinicBranchId,
        name: { equals: normalizedName, mode: 'insensitive' },
      },
    });

    if (duplicate) {
      throw new ConflictException(
        `A dental lab named "${normalizedName}" already exists in this clinic branch.`,
      );
    }

    const created = await this.prisma.clinicLab.create({
      data: {
        tenantId,
        branchId: clinicBranchId,
        moduleKey: 'CLINIC',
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
      include: this.labInclude,
    });

    this.logger.log(
      `Clinic lab created (NOT_CONNECTED): "${created.name}" in branch "${clinicBranchId}" for tenant "${tenantId}"`,
    );

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        branchId: clinicBranchId,
        moduleKey: 'CLINIC',
        userId: actor.id,
        action: 'CREATE',
        resourceType: 'CLINIC_LAB',
        resourceId: created.id,
        newValues: {
          name: created.name,
          websiteUrl: created.websiteUrl,
          connectionStatus: created.connectionStatus,
        },
      },
    });

    return this.formatLabRecord(created);
  }

  /**
   * Initiate or re-initiate a PENDING connection request from an existing ClinicLab record.
   */
  async connectExisting(
    id: string,
    dto: ConnectPartnerDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const clinicBranchId = await this.resolveClinicAdminBranch(actor, tenantId);

    const existing = await this.prisma.clinicLab.findFirst({
      where: { id, tenantId, moduleKey: 'CLINIC', branchId: clinicBranchId },
    });

    if (!existing) {
      throw new NotFoundException(`Dental lab with ID "${id}" was not found.`);
    }

    if (existing.connectionStatus === LabClinicConnectionStatus.CONNECTED) {
      throw new ConflictException(`Dental lab "${existing.name}" is already connected.`);
    }
    if (existing.connectionStatus === LabClinicConnectionStatus.PENDING) {
      throw new ConflictException(`A connection request for "${existing.name}" is already pending.`);
    }

    const target = await this.connectionsService.resolveTargetBranch({
      sourceSide: ConnectionSide.CLINIC,
      sourceTenantId: tenantId,
      sourceBranchId: clinicBranchId,
      connectionScope: dto.connectionScope,
      targetBranchId: dto.targetBranchId,
      websiteUrl: dto.websiteUrl || existing.websiteUrl,
      partnerCode: dto.partnerCode || existing.partnerCode || undefined,
    });

    await this.connectionsService.initiateRequest({
      sourceSide: ConnectionSide.CLINIC,
      sourceTenantId: tenantId,
      sourceBranchId: clinicBranchId,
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
   * Accept an incoming PENDING request from a Lab branch.
   */
  async acceptRequest(connectionId: string, tenantId: string, actor: AuthenticatedUser) {
    const clinicBranchId = await this.resolveClinicAdminBranch(actor, tenantId);
    const result = await this.connectionsService.acceptRequest({
      connectionId,
      receiverSide: ConnectionSide.CLINIC,
      receiverTenantId: tenantId,
      receiverBranchId: clinicBranchId,
      actor,
    });
    return this.findOne(tenantId, result.receiverRecord.id, actor);
  }

  /**
   * Reject an incoming PENDING request from a Lab branch.
   */
  async rejectRequest(
    connectionId: string,
    tenantId: string,
    actor: AuthenticatedUser,
    reason?: string,
  ) {
    const clinicBranchId = await this.resolveClinicAdminBranch(actor, tenantId);
    return this.connectionsService.rejectRequest({
      connectionId,
      receiverSide: ConnectionSide.CLINIC,
      receiverTenantId: tenantId,
      receiverBranchId: clinicBranchId,
      actor,
      reason,
    });
  }

  /**
   * Cancel an outgoing PENDING connection request.
   */
  async cancelRequest(id: string, tenantId: string, actor: AuthenticatedUser) {
    const clinicBranchId = await this.resolveClinicAdminBranch(actor, tenantId);
    const existing = await this.prisma.clinicLab.findFirst({
      where: { id, tenantId, moduleKey: 'CLINIC', branchId: clinicBranchId },
    });

    if (!existing) {
      throw new NotFoundException(`Dental lab with ID "${id}" was not found.`);
    }
    if (!existing.connectionId || existing.connectionStatus !== LabClinicConnectionStatus.PENDING) {
      throw new BadRequestException('No pending outgoing connection request exists for this lab.');
    }

    await this.connectionsService.cancelRequest({
      connectionId: existing.connectionId,
      initiatorSide: ConnectionSide.CLINIC,
      initiatorTenantId: tenantId,
      initiatorBranchId: clinicBranchId,
      actor,
    });

    return this.findOne(tenantId, existing.id, actor);
  }

  /**
   * Disconnect an active CONNECTED dental lab.
   */
  async disconnect(id: string, tenantId: string, actor: AuthenticatedUser) {
    const clinicBranchId = await this.resolveClinicAdminBranch(actor, tenantId);
    const existing = await this.prisma.clinicLab.findFirst({
      where: { id, tenantId, moduleKey: 'CLINIC', branchId: clinicBranchId },
    });

    if (!existing) {
      throw new NotFoundException(`Dental lab with ID "${id}" was not found.`);
    }
    if (!existing.connectionId || existing.connectionStatus !== LabClinicConnectionStatus.CONNECTED) {
      throw new BadRequestException('This dental lab is not currently connected.');
    }

    await this.connectionsService.disconnectConnection({
      connectionId: existing.connectionId,
      actorSide: ConnectionSide.CLINIC,
      actorTenantId: tenantId,
      actorBranchId: clinicBranchId,
      actor,
    });

    return this.findOne(tenantId, existing.id, actor);
  }

  /**
   * Update basic lab metadata (Clinic Admin only).
   */
  async update(
    id: string,
    dto: UpdateClinicLabDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const clinicBranchId = await this.resolveClinicAdminBranch(actor, tenantId);

    const existing = await this.prisma.clinicLab.findFirst({
      where: { id, tenantId, moduleKey: 'CLINIC', branchId: clinicBranchId },
    });

    if (!existing) {
      throw new NotFoundException(`Dental lab with ID "${id}" was not found.`);
    }

    const normalizedName = dto.name !== undefined ? dto.name.trim() : undefined;
    if (normalizedName && normalizedName.toLowerCase() !== existing.name.toLowerCase()) {
      const duplicate = await this.prisma.clinicLab.findFirst({
        where: {
          tenantId,
          branchId: existing.branchId,
          id: { not: id },
          name: { equals: normalizedName, mode: 'insensitive' },
        },
      });
      if (duplicate) {
        throw new ConflictException(
          `A dental lab named "${normalizedName}" already exists in this clinic branch.`,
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

    const updated = await this.prisma.clinicLab.update({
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
      include: this.labInclude,
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        branchId: existing.branchId,
        moduleKey: 'CLINIC',
        userId: actor.id,
        action: 'UPDATE',
        resourceType: 'CLINIC_LAB',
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
   * Delete non-connected ClinicLab entry (Clinic Admin only).
   * Also cleans up any non-CONNECTED connection/counterparty records and notifies the associated lab module.
   */
  async delete(id: string, tenantId: string, actor: AuthenticatedUser) {
    const clinicBranchId = await this.resolveClinicAdminBranch(actor, tenantId);

    const existing = await this.prisma.clinicLab.findFirst({
      where: { id, tenantId, moduleKey: 'CLINIC', branchId: clinicBranchId },
    });

    if (!existing) {
      throw new NotFoundException(`Dental lab with ID "${id}" was not found.`);
    }

    if (existing.connectionStatus === LabClinicConnectionStatus.CONNECTED) {
      throw new ConflictException(
        'Please disconnect this lab before deleting the entry.',
      );
    }

    await this.connectionsService.handlePartnerDeleted({
      side: ConnectionSide.CLINIC,
      tenantId,
      branchId: clinicBranchId,
      actor,
      deletedRecord: existing,
    });

    this.logger.log(`Clinic lab deleted: "${existing.name}" (${id}) for tenant "${tenantId}"`);

    return { success: true, message: 'Dental lab deleted successfully.' };
  }
}
