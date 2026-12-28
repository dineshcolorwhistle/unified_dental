import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { AuditService } from '../../../core/audit/audit.service';
import { NotificationsService } from '../../../core/notifications/notifications.service';
import { NotificationsGateway } from '../../../core/notifications/notifications.gateway';
import { FilesService } from '../../../core/files/files.service';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import {
  resolveActorAssignedBranchId,
  resolveActorRoleMatch,
  resolveActorTenantAdmin,
} from '../../../shared/common/utils/actor-scope.util';
import { CreateWorkOrderDto, InitiateRepetitionDto, InitiateReworkDto, QueryWorkOrdersDto, RecordWorkOrderPaymentDto, SendWorkOrderChatMessageDto, UpdateWorkOrderDto, VerificationEvaluateDto } from './dto';
import { generateFolioNumber } from './utils/folio.util';
import { syncWorkOrderFinancials } from './utils/work-order-financials.util';
import { parseCalendarDate, startOfDayInTz, endOfDayInTz, DEFAULT_TIMEZONE } from '../../../shared/common/utils/timezone.util';
import { DoctorType, Prisma, ProcessStatus, ProcessType, UserStatus, WorkOrderStatus } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class WorkOrdersService {
  private readonly logger = new Logger(WorkOrdersService.name);
  private readonly uploadBaseDir = process.env.UPLOAD_DIR || './uploads';

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly filesService: FilesService,
  ) {}

  /**
   * Ensure all provided assignee IDs represent ACTIVE users with an ACTIVE membership in the tenant.
   */
  private async assertActiveAssignees(
    tenantId: string,
    technicianIds: Array<string | null | undefined>,
    txOrPrisma: any = this.prisma,
  ): Promise<void> {
    const uniqueIds = Array.from(
      new Set(technicianIds.filter((id): id is string => Boolean(id && id.trim()))),
    );
    if (uniqueIds.length === 0) return;

    const activeUsers = await txOrPrisma.user.findMany({
      where: {
        id: { in: uniqueIds },
        status: UserStatus.ACTIVE,
        memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
      },
      select: { id: true },
    });

    const activeIdSet = new Set(activeUsers.map((u: { id: string }) => u.id));
    const invalidIds = uniqueIds.filter((id) => !activeIdSet.has(id));
    if (invalidIds.length > 0) {
      const inactiveUser = await txOrPrisma.user.findFirst({
        where: { id: { in: invalidIds } },
        select: { name: true },
      });
      throw new BadRequestException(
        inactiveUser?.name
          ? `Cannot assign Work Order step to inactive technician or user "${inactiveUser.name}".`
          : 'Cannot assign Work Order step to an inactive or non-existent technician.',
      );
    }
  }

  /**
   * Verify whether preferredUserId is currently ACTIVE in this tenant; otherwise fall back
   * to the active branch default technician (or active Lab Admin for internal verification).
   */
  private async resolveActiveFallbackAssignee(
    txOrPrisma: any,
    tenantId: string,
    branchId: string,
    processType: ProcessType,
    preferredUserId: string | null | undefined,
    fallbackAdminId?: string | null,
  ): Promise<string | null> {
    if (preferredUserId) {
      const activePreferred = await txOrPrisma.user.findFirst({
        where: {
          id: preferredUserId,
          status: UserStatus.ACTIVE,
          memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
        },
        select: { id: true },
      });
      if (activePreferred) {
        return activePreferred.id;
      }
    }

    if (processType === ProcessType.INTERNAL_VERIFICATION) {
      return fallbackAdminId || null;
    }

    if (processType === ProcessType.EXTERNAL_VERIFICATION) {
      return null;
    }

    const branch = await txOrPrisma.branch.findUnique({
      where: { id: branchId },
      select: { defaultTechnicianId: true },
    });

    if (branch?.defaultTechnicianId) {
      const activeDefault = await txOrPrisma.user.findFirst({
        where: {
          id: branch.defaultTechnicianId,
          status: UserStatus.ACTIVE,
          memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
        },
        select: { id: true },
      });
      if (activeDefault) {
        return activeDefault.id;
      }
    }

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
      orderBy: { user: { createdAt: 'asc' } },
      select: { userId: true },
    });

    return firstActiveTechRole?.userId || null;
  }

  /**
   * Check whether an authenticated actor is a Platform Super Admin or Tenant Admin
   */
  async isTenantAdminUser(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    return resolveActorTenantAdmin(this.prisma, actor, tenantId);
  }

  /**
   * Check whether an authenticated actor is a Lab Administrator
   */
  async isLabAdminUser(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    return resolveActorRoleMatch(
      this.prisma,
      actor,
      tenantId,
      ['lab-admin', 'lab_admin'],
      ['lab admin', 'lab administrator'],
    );
  }

  /**
   * Check whether an authenticated actor is a Lab Technician
   */
  async isLabTechnicianUser(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    const isTenantAdmin = await this.isTenantAdminUser(actor, tenantId);
    if (isTenantAdmin) return false;
    const isLabAdmin = await this.isLabAdminUser(actor, tenantId);
    if (isLabAdmin) return false;

    return resolveActorRoleMatch(
      this.prisma,
      actor,
      tenantId,
      ['lab-technician', 'lab_technician', 'technician'],
      ['lab technician', 'technician'],
    );
  }

  /**
   * Resolve active branch ID for Lab Admin
   */
  async resolveLabAdminBranch(actor: AuthenticatedUser, tenantId: string): Promise<string> {
    const resolvedBranchId = await resolveActorAssignedBranchId(
      this.prisma,
      actor,
      tenantId,
      'LAB',
      ['lab-admin'],
    );
    if (resolvedBranchId) {
      return resolvedBranchId;
    }

    const firstBranch = await this.prisma.branch.findFirst({
      where: { tenantId, moduleKey: 'LAB', status: 'ACTIVE' },
      select: { id: true },
    });

    if (!firstBranch) {
      const anyBranch = await this.prisma.branch.findFirst({
        where: { tenantId, status: 'ACTIVE' },
        select: { id: true },
      });
      if (!anyBranch) {
        throw new BadRequestException('No active branch found in this organization.');
      }
      return anyBranch.id;
    }

    return firstBranch.id;
  }

  /**
   * Resolve active branch ID for Lab Technician
   */
  async resolveLabTechnicianBranch(actor: AuthenticatedUser, tenantId: string): Promise<string> {
    const resolvedBranchId = await resolveActorAssignedBranchId(
      this.prisma,
      actor,
      tenantId,
      'LAB',
      ['lab-technician'],
    );
    if (resolvedBranchId) {
      return resolvedBranchId;
    }

    const firstBranch = await this.prisma.branch.findFirst({
      where: { tenantId, status: 'ACTIVE' },
      select: { id: true },
    });

    if (!firstBranch) {
      throw new BadRequestException('No active branch found in this organization.');
    }

    return firstBranch.id;
  }

  /**
   * Find the default Lab Admin for a branch.
   * Every branch must have a default admin.
   * If no admin is currently marked isDefault: true, self-heals by promoting the earliest active lab-admin of that branch.
   */
  async findBranchDefaultAdmin(tenantId: string, branchId: string) {
    // 1. Check for explicit isDefault: true lab-admin in this branch
    const defaultUserBranch = await this.prisma.userBranch.findFirst({
      where: {
        branchId,
        isDefault: true,
        user: {
          status: UserStatus.ACTIVE,
          memberships: { some: { tenantId } },
          userRoles: {
            some: {
              tenantId,
              role: { slug: 'lab-admin' },
            },
          },
        },
      },
      include: { user: true },
    });

    if (defaultUserBranch?.user) {
      return defaultUserBranch.user;
    }

    // 2. Self-Healing Fallback: If no admin is marked default yet, find the earliest active lab-admin in this branch
    const earliestBranchAdmin = await this.prisma.userBranch.findFirst({
      where: {
        branchId,
        user: {
          status: UserStatus.ACTIVE,
          memberships: { some: { tenantId } },
          userRoles: {
            some: {
              tenantId,
              role: { slug: 'lab-admin' },
            },
          },
        },
      },
      orderBy: { id: 'asc' },
      include: { user: true },
    });

    if (earliestBranchAdmin?.user) {
      // Auto-set isDefault so future lookups are instantaneous
      try {
        await this.prisma.userBranch.update({
          where: { id: earliestBranchAdmin.id },
          data: { isDefault: true },
        });
      } catch (err) {
        this.logger.warn(`Failed to auto-set isDefault on userBranch ${earliestBranchAdmin.id}: ${(err as any).message}`);
      }
      return earliestBranchAdmin.user;
    }

    // 3. Fallback to any active tenant administrator
    const tenantAdmin = await this.prisma.user.findFirst({
      where: {
        status: UserStatus.ACTIVE,
        memberships: { some: { tenantId } },
        userRoles: {
          some: {
            tenantId,
            role: { slug: { in: ['tenant-admin', 'admin'] } },
          },
        },
      },
    });

    return tenantAdmin || null;
  }

  /**
   * Check if an actor is the default Lab Admin for a specific branch (or tenant owner/super admin)
   */
  async isBranchDefaultAdmin(actor: AuthenticatedUser, tenantId: string, branchId: string): Promise<boolean> {
    if (actor.isSuperAdmin) return true;

    // Tenant owner has organization-wide authority
    const membership = await this.prisma.tenantMembership.findFirst({
      where: { userId: actor.id, tenantId, isOwner: true },
    });
    if (membership) return true;

    // Resolve the default admin for this branch
    const defaultAdmin = await this.findBranchDefaultAdmin(tenantId, branchId);
    if (!defaultAdmin) {
      return this.isTenantAdminUser(actor, tenantId);
    }

    return defaultAdmin.id === actor.id;
  }

  /**
   * Populate default WorkOrderProcess rows from a ProsthesisType's workflow recipe.
   * Shared across authenticated creation and public doctor Work Order submissions.
   */
  async populateDefaultProcessesFromRecipe(
    tx: any,
    tenantId: string,
    branchId: string,
    workOrderId: string,
    prosthesisTypeId: string,
    doctorId: string,
    fallbackAdminUserId?: string,
  ): Promise<void> {
    const ptProcesses = await tx.prosthesisTypeProcess.findMany({
      where: { prosthesisTypeId },
      include: { process: true },
      orderBy: { sequence: 'asc' },
    });

    const defaultLabAdmin = await this.findBranchDefaultAdmin(tenantId, branchId);
    const defaultAdminId = defaultLabAdmin?.id || fallbackAdminUserId || null;

    for (let i = 0; i < ptProcesses.length; i++) {
      const ptp = ptProcesses[i];
      const proc = ptp.process;
      const isExt =
        proc.type === ProcessType.EXTERNAL_VERIFICATION ||
        proc.name?.toLowerCase().includes('external') ||
        proc.name?.toLowerCase().includes('doctor');
      const isInt =
        proc.type === ProcessType.INTERNAL_VERIFICATION ||
        proc.name?.toLowerCase().includes('internal');
      const isVer = isExt || isInt || proc.name?.toLowerCase().includes('verif');

      let stepTechId: string | null = null;
      let stepDocId: string | null = null;
      let stepProcessType = proc.type || ProcessType.PRODUCTION;

      if (isExt) {
        stepProcessType = ProcessType.EXTERNAL_VERIFICATION;
        stepDocId = doctorId;
        stepTechId = null;
      } else if (isInt) {
        stepProcessType = ProcessType.INTERNAL_VERIFICATION;
        stepTechId = await this.resolveActiveFallbackAssignee(
          tx,
          tenantId,
          branchId,
          ProcessType.INTERNAL_VERIFICATION,
          proc.defaultTechnicianId,
          defaultAdminId,
        );
        stepDocId = null;
      } else {
        stepTechId = await this.resolveActiveFallbackAssignee(
          tx,
          tenantId,
          branchId,
          ProcessType.PRODUCTION,
          proc.defaultTechnicianId,
        );
        stepDocId = null;
      }

      await tx.workOrderProcess.create({
        data: {
          workOrderId,
          processId: proc.id,
          processName: proc.name.trim(),
          processType: stepProcessType,
          technicianId: stepTechId,
          doctorId: stepDocId,
          sequence: i,
          isVerification: Boolean(isVer),
          status: ProcessStatus.NOT_STARTED,
        },
      });
    }
  }

  /**
   * Ensure Work Orders created by a doctor via a public link expose the doctor's name
   * through the unified createdBy field as well as createdByDoctor.
   */
  private formatWorkOrderWithDoctorCreator<T extends Record<string, any>>(wo: T): T {
    if (!wo) return wo;
    const woType: 'LOCAL' | 'INTEGRATED' =
      wo.sourceClinicTenantId || wo.sourceConnectionId ? 'INTEGRATED' : 'LOCAL';
    const base: Record<string, any> = {
      ...wo,
      woType,
    };
    if (!wo.createdBy && wo.createdByDoctor) {
      base.createdBy = {
        id: wo.createdByDoctor.id,
        name: wo.createdByDoctor.name,
        email: '',
        isDoctor: true,
      };
    }
    return base as T;
  }

  /**
   * Preview next sequential folio number for branch
   */
  async getNextFolioPreview(
    tenantId: string,
    actor: AuthenticatedUser,
    branchId?: string,
  ): Promise<{ folioNumber: string; branchId: string }> {
    const isLabAdmin = await this.isLabAdminUser(actor, tenantId);
    let targetBranchId = branchId;

    if (isLabAdmin) {
      targetBranchId = await this.resolveLabAdminBranch(actor, tenantId);
    } else {
      if (!targetBranchId) {
        const firstBranch = await this.prisma.branch.findFirst({
          where: { tenantId, status: 'ACTIVE' },
          select: { id: true },
        });
        if (!firstBranch) {
          throw new BadRequestException('No active branch found.');
        }
        targetBranchId = firstBranch.id;
      }
    }

    const candidate = await generateFolioNumber(this.prisma, tenantId, targetBranchId);
    return { folioNumber: candidate, branchId: targetBranchId };
  }

  /**
   * Create Work Order (Lab Administrators, or Lab Technicians submitting requests)
   */
  async create(tenantId: string, actor: AuthenticatedUser, dto: CreateWorkOrderDto) {
    const isLabAdmin = await this.isLabAdminUser(actor, tenantId);
    const isTechnician = await this.isLabTechnicianUser(actor, tenantId);
    if (!isLabAdmin && !isTechnician) {
      throw new ForbiddenException(
        'Permission denied: Only Lab Administrators and Technicians can create Work Orders.',
      );
    }

    const branchId = isLabAdmin
      ? await this.resolveLabAdminBranch(actor, tenantId)
      : await this.resolveLabTechnicianBranch(actor, tenantId);

    // Verify Doctor belongs to tenant
    const doctor = await this.prisma.doctor.findFirst({
      where: { id: dto.doctorId, tenantId },
    });
    if (!doctor) {
      throw new NotFoundException(`Doctor with ID "${dto.doctorId}" not found.`);
    }

    // Verify ProsthesisType belongs to tenant
    const prosthesisType = await this.prisma.prosthesisType.findFirst({
      where: { id: dto.prosthesisTypeId, tenantId },
    });
    if (!prosthesisType) {
      throw new NotFoundException(`Prosthesis Type with ID "${dto.prosthesisTypeId}" not found.`);
    }

    // Generate unique folio number
    const folioNumber = await generateFolioNumber(this.prisma, tenantId, branchId);

    // Parse delivery date
    let deliveryDate: Date | null = null;
    if (dto.deliveryDate) {
      deliveryDate = parseCalendarDate(dto.deliveryDate);
    }

    // Prevent assigning any inactive technician in explicit process list
    if (isLabAdmin && Array.isArray(dto.processes) && dto.processes.length > 0) {
      const candidateTechIds = dto.processes
        .filter((p) => p.processType !== ProcessType.EXTERNAL_VERIFICATION)
        .map((p) => p.technicianId);
      await this.assertActiveAssignees(tenantId, candidateTechIds);
    }

    // Validate assignment prerequisites
    if (dto.action === 'createAndAssign') {
      if (!Array.isArray(dto.processes) || dto.processes.length === 0) {
        throw new BadRequestException('Cannot assign Work Order: At least one process step is required.');
      }
      for (const p of dto.processes) {
        const isExt =
          p.processType === ProcessType.EXTERNAL_VERIFICATION ||
          p.processName?.toLowerCase().includes('external') ||
          p.processName?.toLowerCase().includes('doctor');
        if (isExt) {
          if (!p.doctorId && !dto.doctorId) {
            throw new BadRequestException(
              `Cannot assign Work Order: External verification step "${p.processName}" requires an assigned doctor.`,
            );
          }
        } else {
          if (!p.technicianId) {
            throw new BadRequestException(
              `Cannot assign Work Order: Process step "${p.processName}" requires an assigned technician or administrator.`,
            );
          }
        }
      }
    }

    // Technician created orders always start with CREATED status and zero payments
    const initialStatus =
      !isLabAdmin
        ? WorkOrderStatus.CREATED
        : dto.action === 'createAndAssign'
        ? WorkOrderStatus.ASSIGNED
        : WorkOrderStatus.CREATED;

    const defaultPtPrice = Number(prosthesisType.price || 0);
    const totalQuote = !isLabAdmin
      ? defaultPtPrice
      : (dto.totalQuote !== undefined && dto.totalQuote !== null && !isNaN(Number(dto.totalQuote))
          ? Number(dto.totalQuote)
          : defaultPtPrice);
    const totalPaymentsFromList = Array.isArray(dto.payments) && dto.payments.length > 0
      ? dto.payments.reduce((sum, p) => sum + Number(p.amount || 0), 0)
      : 0;
    const initialPayment = !isLabAdmin
      ? 0
      : (totalPaymentsFromList > 0
          ? totalPaymentsFromList
          : (dto.initialPayment !== undefined ? Number(dto.initialPayment) : 0));
    const paymentReferenceNumbers = !isLabAdmin ? [] : (dto.paymentReferenceNumbers || []);

    // Database transaction: WorkOrder + initial Note + Processes
    const workOrder = await this.prisma.$transaction(async (tx) => {
      const wo = await tx.workOrder.create({
        data: {
          tenantId,
          branchId,
          moduleKey: 'LAB',
          folioNumber,
          fileNumber: dto.fileNumber?.trim() || null,
          boxNumber: dto.boxNumber?.trim() || null,
          patient: dto.patient?.trim() || null,
          doctorId: dto.doctorId,
          prosthesisTypeId: dto.prosthesisTypeId,
          specification: dto.specification.trim(),
          color: dto.color.trim(),
          notes: dto.notes?.trim() || null,
          deliveryDate,
          totalQuote,
          initialPayment,
          paymentReferenceNumbers,
          status: initialStatus,
          createdById: actor.id,
        },
      });

      // Record initial note in WorkOrderNote history if provided
      if (dto.notes && dto.notes.trim().length > 0) {
        await tx.workOrderNote.create({
          data: {
            workOrderId: wo.id,
            userId: actor.id,
            note: dto.notes.trim(),
          },
        });
      }

      // Record payments in WorkOrderPayment history if provided (Admins only)
      if (isLabAdmin) {
        if (Array.isArray(dto.payments) && dto.payments.length > 0) {
          for (const pay of dto.payments) {
            if (Number(pay.amount) > 0) {
              await tx.workOrderPayment.create({
                data: {
                  workOrderId: wo.id,
                  amount: Number(pay.amount),
                  paymentMethod: pay.paymentMethod?.trim() || null,
                  notes: pay.notes?.trim() || 'Payment recorded at order creation',
                  status: 'SETTLED',
                  recordedById: actor.id,
                  reference: pay.reference?.trim() || null,
                },
              });
            }
          }
        } else if (initialPayment && Number(initialPayment) > 0) {
          await tx.workOrderPayment.create({
            data: {
              workOrderId: wo.id,
              amount: Number(initialPayment),
              notes: 'Initial payment registered at order creation',
              status: 'SETTLED',
              recordedById: actor.id,
              reference: paymentReferenceNumbers.length > 0 ? paymentReferenceNumbers[0] : null,
            },
          });
        }
      }

      // Create process items
      if (Array.isArray(dto.processes) && dto.processes.length > 0 && isLabAdmin) {
        const sortedProcesses = [...dto.processes].sort((a, b) => a.sequence - b.sequence);
        for (let i = 0; i < sortedProcesses.length; i++) {
          const p = sortedProcesses[i];
          const isExt = p.processType === ProcessType.EXTERNAL_VERIFICATION;
          await tx.workOrderProcess.create({
            data: {
              workOrderId: wo.id,
              processId: p.processId || null,
              processName: p.processName.trim(),
              processType: p.processType || ProcessType.PRODUCTION,
              technicianId: isExt ? null : (p.technicianId || null),
              doctorId: isExt ? (p.doctorId || dto.doctorId) : null,
              sequence: i,
              isVerification: Boolean(p.isVerification || isExt || p.processType === ProcessType.INTERNAL_VERIFICATION),
              status: ProcessStatus.NOT_STARTED,
            },
          });
        }
      } else {
        // Auto-populate default process steps from ProsthesisType recipe
        await this.populateDefaultProcessesFromRecipe(
          tx,
          tenantId,
          branchId,
          wo.id,
          dto.prosthesisTypeId,
          dto.doctorId,
          actor.id,
        );
      }

      await syncWorkOrderFinancials(tx, wo.id);

      return wo;
    });

    // Collect all assigned technician IDs across processes
    const assignedTechIds = new Set<string>();
    if (isLabAdmin && Array.isArray(dto.processes)) {
      for (const p of dto.processes) {
        if (p.technicianId) {
          assignedTechIds.add(p.technicianId);
        }
      }
    }

    // If Lab Admin and 'createAndAssign' or any step assigned, dispatch in-app notification to Step 1 tech
    if (isLabAdmin && Array.isArray(dto.processes) && dto.processes.length > 0) {
      const sortedProcesses = [...dto.processes].sort((a, b) => a.sequence - b.sequence);
      const firstProcess = sortedProcesses[0];
      if (firstProcess.technicianId && (dto.action === 'createAndAssign' || workOrder.status === WorkOrderStatus.ASSIGNED)) {
        try {
          await this.notificationsService.create({
            tenantId,
            userId: firstProcess.technicianId,
            moduleKey: 'LAB',
            type: 'WORK_ORDER',
            title: 'Work Order Assigned',
            body: `You have been assigned to process "${firstProcess.processName}" on Work Order "${folioNumber}".`,
            data: {
              templateKey: 'WORK_ORDER_ASSIGNED',
              workOrderId: workOrder.id,
              folioNumber,
              processName: firstProcess.processName,
            },
          });
        } catch (err) {
          this.logger.warn(`Failed to dispatch assignment notification: ${(err as any).message}`);
        }
      }
    }

    // If technician requested this work order, notify Lab Administrators for review
    if (!isLabAdmin) {
      try {
        const adminRoles = await this.prisma.userRole.findMany({
          where: {
            tenantId,
            role: { slug: 'lab-admin' },
            OR: [{ branchId }, { branchId: null }],
          },
          select: { userId: true },
        });
        for (const admin of adminRoles) {
          await this.notificationsService.create({
            tenantId,
            userId: admin.userId,
            moduleKey: 'LAB',
            type: 'WORK_ORDER',
            title: 'New Work Order Request',
            body: `Technician ${actor.name || 'Staff'} submitted a new Work Order request "${folioNumber}".`,
            data: {
              templateKey: 'NEW_WORK_ORDER_REQUEST',
              workOrderId: workOrder.id,
              folioNumber,
              actorName: actor.name || 'Staff',
            },
          });
        }
      } catch (err) {
        this.logger.warn(`Failed to dispatch technician request notification: ${(err as any).message}`);
      }
    }

    // Real-time socket broadcast to tenant room
    try {
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:created', {
        workOrderId: workOrder.id,
        folioNumber: workOrder.folioNumber,
        status: workOrder.status,
      });
    } catch (err) {
      this.logger.warn(`Failed to broadcast work_order:created: ${(err as any).message}`);
    }

    // Real-time socket broadcast to each assigned technician
    for (const techId of assignedTechIds) {
      try {
        this.notificationsGateway.sendToUser(techId, 'work_order:assigned', {
          workOrderId: workOrder.id,
          folioNumber: workOrder.folioNumber,
          status: workOrder.status,
        });
      } catch (err) {
        this.logger.warn(`Failed to send work_order:assigned to tech ${techId}: ${(err as any).message}`);
      }
    }

    // Audit log
    await this.auditService.log({
      tenantId,
      branchId,
      moduleKey: 'LAB',
      userId: actor.id,
      action: dto.action === 'createAndAssign' ? 'CREATE_AND_ASSIGN' : 'CREATE',
      resourceType: 'WORK_ORDER',
      resourceId: workOrder.id,
      newValues: {
        folioNumber: workOrder.folioNumber,
        patient: workOrder.patient,
        doctorId: workOrder.doctorId,
        prosthesisTypeId: workOrder.prosthesisTypeId,
        status: workOrder.status,
      },
    });

    this.logger.log(
      `Work Order ${workOrder.folioNumber} created by ${isLabAdmin ? 'Lab Admin' : 'Technician'} ${actor.id} for branch ${branchId}`,
    );

    return this.findOne(tenantId, actor, workOrder.id);
  }

  /**
   * List all Work Orders (scoped by role/branch, paginated, searchable)
   */
  async findAll(tenantId: string, actor: AuthenticatedUser, query: QueryWorkOrdersDto) {
    const isLabAdmin = await this.isLabAdminUser(actor, tenantId);
    const isTenantAdmin = await this.isTenantAdminUser(actor, tenantId);
    const isTechnician = await this.isLabTechnicianUser(actor, tenantId);

    const myRequestedOnly =
      query.myRequestedOnly === true ||
      query.myRequestedOnly === 'true' ||
      (isTechnician && !isLabAdmin && !isTenantAdmin);

    let branchFilter: string | undefined = query.branchId;
    if (isLabAdmin) {
      branchFilter = await this.resolveLabAdminBranch(actor, tenantId);
    } else if (isTechnician) {
      branchFilter = await this.resolveLabTechnicianBranch(actor, tenantId);
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const where: Prisma.WorkOrderWhereInput = {
      tenantId,
      ...(branchFilter && { branchId: branchFilter }),
      ...(query.status && query.status !== 'ALL' && { status: query.status as WorkOrderStatus }),
      ...(query.doctorId && { doctorId: query.doctorId }),
      ...(myRequestedOnly && { createdById: actor.id, createdByDoctorId: null }),
    };

    const andConditions: Prisma.WorkOrderWhereInput[] = [];

    if (query.woType === 'INTEGRATED') {
      andConditions.push({
        OR: [
          { sourceClinicTenantId: { not: null } },
          { sourceConnectionId: { not: null } },
        ],
      });
    } else if (query.woType === 'LOCAL') {
      andConditions.push({
        sourceClinicTenantId: null,
        sourceConnectionId: null,
      });
    }

    if (query.hasUnreadChat === true || query.hasUnreadChat === 'true') {
      const unreadMap = await this.getUnreadChatCounts(tenantId, actor);
      const unreadWoIds = Object.keys(unreadMap).filter((id) => unreadMap[id] > 0);
      where.id = { in: unreadWoIds };
    }

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      andConditions.push({
        OR: [
          { folioNumber: { contains: q, mode: 'insensitive' } },
          { patient: { contains: q, mode: 'insensitive' } },
          { fileNumber: { contains: q, mode: 'insensitive' } },
          { boxNumber: { contains: q, mode: 'insensitive' } },
          { doctor: { name: { contains: q, mode: 'insensitive' } } },
        ],
      });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const [total, data] = await Promise.all([
      this.prisma.workOrder.count({ where }),
      this.prisma.workOrder.findMany({
        where,
        include: {
          doctor: { select: { id: true, name: true, clinicName: true, type: true } },
          prosthesisType: { select: { id: true, name: true, price: true } },
          branch: { select: { id: true, name: true, code: true } },
          createdBy: { select: { id: true, name: true, email: true } },
          createdByDoctor: { select: { id: true, name: true, clinicName: true, type: true } },
          processes: {
            orderBy: { sequence: 'asc' },
            select: {
              id: true,
              processName: true,
              processType: true,
              technicianId: true,
              doctorId: true,
              sequence: true,
              isVerification: true,
              status: true,
              startedAt: true,
              endedAt: true,
              reworkCount: true,
              reworkActive: true,
              externalResult: true,
              externalNotes: true,
              externalCompletedAt: true,
              externalCompletedById: true,
              technician: { select: { id: true, name: true } },
              doctor: { select: { id: true, name: true, clinicName: true, type: true } },
              externalCompletedBy: { select: { id: true, name: true } },
            },
          },
          payments: {
            select: { id: true, amount: true, status: true },
          },
          odontogram: {
            select: {
              id: true,
              teethModel: true,
              updatedAt: true,
              _count: { select: { diagnostics: true, treatments: true } },
            },
          },
          _count: { select: { notesHistory: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    return {
      data: data.map((wo) => this.formatWorkOrderWithDoctorCreator(wo)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Find single Work Order details with processes and note history
   */
  async findOne(tenantId: string, actor: AuthenticatedUser, id: string) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id, tenantId },
      include: {
        doctor: { select: { id: true, name: true, clinicName: true, email: true, phone: true, type: true } },
        prosthesisType: { select: { id: true, name: true, price: true } },
        branch: { select: { id: true, name: true, code: true } },
        createdBy: { select: { id: true, name: true, email: true } },
        createdByDoctor: { select: { id: true, name: true, clinicName: true, type: true } },
        processes: {
          orderBy: { sequence: 'asc' },
          include: {
            technician: { select: { id: true, name: true, email: true } },
            doctor: { select: { id: true, name: true, clinicName: true, type: true } },
            externalCompletedBy: { select: { id: true, name: true, email: true } },
            activityLogs: {
              orderBy: { timestamp: 'desc' },
              include: {
                user: { select: { id: true, name: true, email: true } },
              },
            },
          },
        },
        repetitions: {
          orderBy: { cycleNumber: 'asc' },
          include: {
            initiatedBy: { select: { id: true, name: true, email: true } },
            step1Technician: { select: { id: true, name: true, email: true } },
            responsibleTechnician: { select: { id: true, name: true, email: true } },
          },
        },
        notesHistory: {
          orderBy: { createdAt: 'desc' },
          include: {
            user: { select: { id: true, name: true, email: true } },
            doctor: { select: { id: true, name: true } },
          },
        },
        payments: {
          orderBy: { createdAt: 'desc' },
          include: {
            recordedBy: { select: { id: true, name: true, email: true } },
          },
        },
        odontogram: {
          select: {
            id: true,
            teethModel: true,
            updatedAt: true,
            _count: { select: { diagnostics: true, treatments: true } },
          },
        },
      },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${id}" not found.`);
    }

    // Payment redaction for Technicians
    const isTech = await this.isLabTechnicianUser(actor, tenantId);
    if (isTech) {
      workOrder.totalQuote = 0 as any;
      workOrder.initialPayment = 0 as any;
      (workOrder as any).paidAmount = 0;
      (workOrder as any).outstandingBalance = 0;
      (workOrder as any).completedWoOutstanding = 0;
      workOrder.paymentReferenceNumbers = [];
      (workOrder as any).payments = [];
      if (workOrder.prosthesisType) {
        workOrder.prosthesisType.price = 0 as any;
      }
    } else {
      // Fallback synthesis if legacy work order has initialPayment > 0 and no payment rows yet
      if ((!workOrder.payments || workOrder.payments.length === 0) && Number(workOrder.initialPayment) > 0) {
        (workOrder as any).payments = [
          {
            id: 'initial-' + workOrder.id,
            workOrderId: workOrder.id,
            amount: Number(workOrder.initialPayment),
            notes: 'Initial payment registered at order creation',
            reference: workOrder.paymentReferenceNumbers?.[0] || null,
            status: 'SETTLED',
            recordedById: workOrder.createdById || null,
            recordedBy: workOrder.createdBy,
            createdAt: workOrder.createdAt,
          },
        ];
      }
    }

    (workOrder as any).reworkCycles = this.computeReworkCycles(workOrder);
    (workOrder as any).repetitionCycles = this.computeRepetitionCycles(workOrder);
    const completedTimeSummary = this.computeCompletedWorkTimeSummary(workOrder.processes);
    (workOrder as any).totalCompletedWorkTimeSeconds =
      completedTimeSummary.totalCompletedWorkTimeSeconds;
    (workOrder as any).totalCompletedStepsCount =
      completedTimeSummary.totalCompletedStepsCount;

    return this.formatWorkOrderWithDoctorCreator(workOrder);
  }

  /**
   * Parse active duration seconds from a COMPLETE activity log note (e.g. "Process completed. Active time: 4 minutes 11s.")
   */
  private parseDurationSecondsFromAuditNote(notes?: string | null): number {
    if (!notes) return 0;
    const match = notes.match(/Active time:\s*(.+?)\.?$/i);
    if (!match) return 0;
    const durationText = match[1].trim();
    let seconds = 0;
    const hMatch = durationText.match(/(\d+)\s*(?:hours?|hrs?|h)\b/i);
    const mMatch = durationText.match(/(\d+)\s*(?:minutes?|mins?|m)\b/i);
    const sMatch = durationText.match(/(\d+)\s*(?:seconds?|secs?|s)\b/i);
    if (hMatch) seconds += parseInt(hMatch[1], 10) * 3600;
    if (mMatch) seconds += parseInt(mMatch[1], 10) * 60;
    if (sMatch) seconds += parseInt(sMatch[1], 10);
    return seconds;
  }

  /**
   * Determine whether an activity log entry marks a repetition or rework reset boundary
   */
  private isResetBoundaryLog(log: { action?: string | null; notes?: string | null }): boolean {
    const action = (log.action || '').toUpperCase();
    const notes = log.notes || '';
    return (
      action === 'REPETITION_RESET' ||
      action === 'REWORK_ASSIGNED' ||
      action === 'VERIFICATION_RESET' ||
      /repetition(?:\s+cycle\s+#\d+)?\s+initiated/i.test(notes) ||
      /rework cycle/i.test(notes) ||
      /rework initiated/i.test(notes)
    );
  }

  /**
   * Compute cumulative completed duration and count for a single process across prior repetition/rework cycles
   * (with legacy fallback reconstruction from ProcessActivityLog when priorActiveDuration/priorCompletedCount are 0)
   */
  private getEffectiveProcessCompletedStats(proc: any): {
    priorSeconds: number;
    priorCount: number;
    totalSeconds: number;
    totalCount: number;
  } {
    let priorSeconds = proc?.priorActiveDuration || 0;
    let priorCount = proc?.priorCompletedCount || 0;

    if (
      priorCount === 0 &&
      priorSeconds === 0 &&
      Array.isArray(proc?.activityLogs) &&
      proc.activityLogs.length > 0
    ) {
      const sortedLogs = [...proc.activityLogs].sort(
        (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
      );
      let latestResetMs: number | null = null;
      for (const log of sortedLogs) {
        if (this.isResetBoundaryLog(log)) {
          const ts = new Date(log.timestamp).getTime();
          if (latestResetMs === null || ts > latestResetMs) {
            latestResetMs = ts;
          }
        }
      }
      if (latestResetMs !== null) {
        for (const log of sortedLogs) {
          const ts = new Date(log.timestamp).getTime();
          if (ts > latestResetMs) continue;
          const action = (log.action || '').toUpperCase();
          if (action === 'COMPLETE' || action === 'VERIFICATION_APPROVED') {
            priorSeconds += this.parseDurationSecondsFromAuditNote(log.notes);
            priorCount += 1;
          }
        }
      }
    }

    const isCurrentlyCompleted = proc?.status === ProcessStatus.COMPLETED;
    const currentSeconds = isCurrentlyCompleted ? proc?.totalActiveDuration || 0 : 0;
    const currentCount = isCurrentlyCompleted ? 1 : 0;

    return {
      priorSeconds,
      priorCount,
      totalSeconds: priorSeconds + currentSeconds,
      totalCount: priorCount + currentCount,
    };
  }

  /**
   * Compute total completed work time (seconds) and total completed step executions across all processes
   */
  private computeCompletedWorkTimeSummary(processes: any[] = []): {
    totalCompletedWorkTimeSeconds: number;
    totalCompletedStepsCount: number;
  } {
    let totalCompletedWorkTimeSeconds = 0;
    let totalCompletedStepsCount = 0;

    for (const proc of processes) {
      const stats = this.getEffectiveProcessCompletedStats(proc);
      totalCompletedWorkTimeSeconds += stats.totalSeconds;
      totalCompletedStepsCount += stats.totalCount;
    }

    return {
      totalCompletedWorkTimeSeconds,
      totalCompletedStepsCount,
    };
  }

  /**
   * Synchronize the open WorkOrderRepetition record as processes progress or complete.
   */
  private async syncActiveRepetitionProgress(
    tx: any,
    workOrderId: string,
    event: 'STEP_ACTIVE' | 'ALL_STEPS_COMPLETED' | 'VERIFICATION_APPROVED',
    now: Date,
    options?: {
      verificationProcessId?: string;
      verificationSequence?: number;
      sortedProcesses?: Array<{ id: string; sequence: number; status: ProcessStatus; endedAt: Date | null }>;
      allCompleted?: boolean;
    },
  ) {
    const openRep = await tx.workOrderRepetition.findFirst({
      where: {
        workOrderId,
        status: { in: ['Not Started', 'In Progress'] },
      },
      orderBy: { cycleNumber: 'desc' },
    });

    if (!openRep) {
      if (event === 'ALL_STEPS_COMPLETED') {
        await tx.workOrder.updateMany({
          where: { id: workOrderId, repetitionActive: true },
          data: { repetitionActive: false },
        });
        await tx.workOrderProcess.updateMany({
          where: { workOrderId, repetitionActive: true },
          data: { repetitionActive: false },
        });
      }
      return;
    }

    if (event === 'STEP_ACTIVE') {
      if (openRep.status === 'Not Started') {
        await tx.workOrderRepetition.update({
          where: { id: openRep.id },
          data: { status: 'In Progress' },
        });
      }
      return;
    }

    if (event === 'ALL_STEPS_COMPLETED') {
      await tx.workOrderRepetition.update({
        where: { id: openRep.id },
        data: {
          status: 'Completed',
          completedAt: openRep.completedAt || now,
        },
      });
      await tx.workOrder.updateMany({
        where: { id: workOrderId, repetitionActive: true },
        data: { repetitionActive: false },
      });
      await tx.workOrderProcess.updateMany({
        where: { workOrderId, repetitionActive: true },
        data: { repetitionActive: false },
      });
      return;
    }

    if (event === 'VERIFICATION_APPROVED') {
      const sortedProcs = options?.sortedProcesses || [];
      const triggerProc = openRep.triggeringProcessId
        ? sortedProcs.find((p) => p.id === openRep.triggeringProcessId)
        : undefined;
      const triggerSeq = triggerProc ? triggerProc.sequence : null;
      const verSeq = options?.verificationSequence ?? 0;

      const resetProcIds: string[] = Array.isArray(openRep.resetProcessIds)
        ? openRep.resetProcessIds
        : [];
      const maxResetSeq = resetProcIds.length > 0
        ? Math.max(
            ...sortedProcs
              .filter((p) => resetProcIds.includes(p.id))
              .map((p) => p.sequence),
            0,
          )
        : null;

      const reachedTriggerStage =
        Boolean(options?.allCompleted) ||
        Boolean(openRep.triggeringProcessId && options?.verificationProcessId === openRep.triggeringProcessId) ||
        (triggerSeq !== null && verSeq >= triggerSeq) ||
        (triggerSeq === null && maxResetSeq !== null && verSeq >= maxResetSeq);

      if (reachedTriggerStage) {
        const lastCompletedBeforeVerif = [...sortedProcs]
          .filter((p) => p.sequence < verSeq && p.status === ProcessStatus.COMPLETED && p.endedAt)
          .sort((a, b) => new Date(b.endedAt!).getTime() - new Date(a.endedAt!).getTime())[0];

        await tx.workOrderRepetition.update({
          where: { id: openRep.id },
          data: {
            status: 'Completed',
            completedAt: openRep.completedAt || lastCompletedBeforeVerif?.endedAt || now,
            approvedAt: openRep.approvedAt || now,
          },
        });

        await tx.workOrder.updateMany({
          where: { id: workOrderId, repetitionActive: true },
          data: { repetitionActive: false },
        });
        await tx.workOrderProcess.updateMany({
          where: { workOrderId, repetitionActive: true },
          data: { repetitionActive: false },
        });
      }
    }
  }

  /**
   * Compute structured rework cycle audit trail entries for a work order
   */
  computeReworkCycles(workOrder: any) {
    if (!workOrder || !Array.isArray(workOrder.processes)) return [];

    const cycles: any[] = [];
    const sortedProcs = [...workOrder.processes].sort((a, b) => a.sequence - b.sequence);

    for (const proc of sortedProcs) {
      const logs = Array.isArray(proc.activityLogs)
        ? [...proc.activityLogs].sort(
            (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
          )
        : [];

      for (let i = 0; i < logs.length; i++) {
        const log = logs[i];
        const isReworkAction =
          log.action === 'REWORK_ASSIGNED' ||
          /rework cycle/i.test(log.notes || '') ||
          /rework initiated/i.test(log.notes || '');

        if (!isReworkAction) continue;

        // Parse rework count
        const countMatch = (log.notes || '').match(/rework cycle #?(\d+)/i);
        const reworkCount = countMatch ? parseInt(countMatch[1], 10) : proc.reworkCount || 1;

        // Parse initiator
        const initMatch = (log.notes || '').match(/initiated by (.*?) in stage:/i);
        const initiatedBy = log.user?.name || (initMatch ? initMatch[1].trim() : 'Admin');

        // Parse triggering stage
        const stageMatch = (log.notes || '').match(/in stage:\s*([^\.]+)/i);
        const triggeringStage = stageMatch ? stageMatch[1].trim() : 'External Verification';

        // Find any interrupting boundary (subsequent rework or full repetition) after this rework log
        const logTime = new Date(log.timestamp).getTime();
        const nextBoundaryLog = logs.slice(i + 1).find((l) => {
          const lTime = new Date(l.timestamp).getTime();
          return (
            lTime >= logTime &&
            (l.action === 'REWORK_ASSIGNED' ||
              l.action === 'REPETITION_RESET' ||
              /rework cycle/i.test(l.notes || '') ||
              /rework initiated/i.test(l.notes || '') ||
              /repetition (?:cycle #\d+ )?initiated/i.test(l.notes || ''))
          );
        });
        const boundaryTime = nextBoundaryLog ? new Date(nextBoundaryLog.timestamp).getTime() : null;

        // Find the next COMPLETE log on this process after this rework log (before any boundary)
        const nextCompleteLog = logs.slice(i + 1).find((l) => {
          const lTime = new Date(l.timestamp).getTime();
          return lTime >= logTime && l.action === 'COMPLETE' && (!boundaryTime || lTime <= boundaryTime);
        });

        const isSupersededWithoutComplete = !nextCompleteLog && Boolean(nextBoundaryLog);

        const completionDateTime = nextCompleteLog
          ? nextCompleteLog.timestamp
          : !isSupersededWithoutComplete && proc.status === ProcessStatus.COMPLETED && !proc.reworkActive && proc.endedAt
          ? proc.endedAt
          : null;

        // Check for subsequent approval in verification steps (before any interrupting boundary)
        let approvalDateTime: any = null;
        if (completionDateTime) {
          const compTime = new Date(completionDateTime).getTime();
          for (const vProc of sortedProcs) {
            if (
              (vProc.isVerification ||
                vProc.processType === ProcessType.INTERNAL_VERIFICATION ||
                vProc.processType === ProcessType.EXTERNAL_VERIFICATION) &&
              vProc.sequence > proc.sequence
            ) {
              const vLogs = Array.isArray(vProc.activityLogs) ? vProc.activityLogs : [];
              const approvedLog = vLogs.find((vl: any) => {
                const vTime = new Date(vl.timestamp).getTime();
                return (
                  vl.action === 'VERIFICATION_APPROVED' &&
                  vTime >= compTime &&
                  (!boundaryTime || vTime <= boundaryTime)
                );
              });
              if (approvedLog) {
                approvalDateTime = approvedLog.timestamp;
                break;
              }
            }
          }
        }

        // Determine status
        let status = 'Not Started';
        if (isSupersededWithoutComplete) {
          status = 'Superseded';
        } else if (approvalDateTime || completionDateTime) {
          status = 'Completed';
        } else if (proc.status === ProcessStatus.IN_PROGRESS || proc.status === ProcessStatus.PAUSED) {
          status = 'In Progress';
        } else {
          status = 'Not Started';
        }

        cycles.push({
          processId: proc.id,
          processName: proc.processName,
          reworkCount,
          initiatedBy,
          initiatedById: log.userId || log.user?.id,
          initiationDateTime: log.timestamp,
          triggeringStage,
          assignedTechnician: proc.technician?.name || '—',
          assignedTechnicianId: proc.technicianId,
          completionDateTime: completionDateTime ? new Date(completionDateTime).toISOString() : null,
          approvalDateTime: approvalDateTime ? new Date(approvalDateTime).toISOString() : null,
          status,
        });
      }
    }

    // Fallback: If no activity logs matched but processes have rework flags
    if (cycles.length === 0) {
      for (const proc of sortedProcs) {
        if ((proc.reworkCount && proc.reworkCount > 0) || proc.reworkActive) {
          cycles.push({
            processId: proc.id,
            processName: proc.processName,
            reworkCount: proc.reworkCount || 1,
            initiatedBy: 'Admin',
            initiatedById: null,
            initiationDateTime: proc.updatedAt ? new Date(proc.updatedAt).toISOString() : new Date().toISOString(),
            triggeringStage: 'Verification',
            assignedTechnician: proc.technician?.name || '—',
            assignedTechnicianId: proc.technicianId,
            completionDateTime: proc.status === ProcessStatus.COMPLETED && proc.endedAt ? new Date(proc.endedAt).toISOString() : null,
            approvalDateTime: null,
            status:
              proc.status === ProcessStatus.COMPLETED
                ? 'Completed'
                : proc.status === ProcessStatus.IN_PROGRESS || proc.status === ProcessStatus.PAUSED
                ? 'In Progress'
                : 'Not Started',
          });
        }
      }
    }

    cycles.sort(
      (a, b) =>
        new Date(a.initiationDateTime).getTime() - new Date(b.initiationDateTime).getTime(),
    );

    return cycles;
  }

  /**
   * Compute structured repetition cycle audit trail entries for a work order
   * (reads persisted WorkOrderRepetition rows with legacy fallback reconstruction from ProcessActivityLog)
   */
  computeRepetitionCycles(workOrder: any) {
    if (!workOrder) return [];

    const sortedProcs = Array.isArray(workOrder.processes)
      ? [...workOrder.processes].sort((a, b) => a.sequence - b.sequence)
      : [];
    const step1 = sortedProcs[0];
    const anyStepActiveOrDone = sortedProcs.some(
      (p) =>
        p.status === ProcessStatus.IN_PROGRESS ||
        p.status === ProcessStatus.PAUSED ||
        p.status === ProcessStatus.COMPLETED,
    );

    if (Array.isArray(workOrder.repetitions) && workOrder.repetitions.length > 0) {
      return [...workOrder.repetitions]
        .sort((a, b) => (a.cycleNumber || 0) - (b.cycleNumber || 0))
        .map((rep) => {
          let effectiveStatus = rep.status || 'Not Started';
          if (effectiveStatus === 'Not Started' && anyStepActiveOrDone) {
            effectiveStatus = 'In Progress';
          }
          const rawResetSteps = Array.isArray(rep.resetSteps) ? rep.resetSteps : [];
          return {
            id: rep.id,
            cycleNumber: rep.cycleNumber,
            initiatedBy: rep.initiatedBy?.name || 'Admin',
            initiatedById: rep.initiatedById || rep.initiatedBy?.id || null,
            initiationDateTime: rep.initiatedAt
              ? new Date(rep.initiatedAt).toISOString()
              : new Date().toISOString(),
            triggeringStage: rep.triggeringStage || 'Verification',
            triggeringProcessId: rep.triggeringProcessId || null,
            step1ProcessName: rep.step1ProcessName || step1?.processName || null,
            step1Technician: rep.step1Technician?.name || step1?.technician?.name || '—',
            step1TechnicianId: rep.step1TechnicianId || step1?.technicianId || null,
            responsibleTechnician:
              rep.responsibleTechnician?.name ||
              rep.step1Technician?.name ||
              step1?.technician?.name ||
              '—',
            responsibleTechnicianId:
              rep.responsibleTechnicianId || rep.step1TechnicianId || step1?.technicianId || null,
            affectedTechnicianIds: Array.isArray(rep.affectedTechnicianIds)
              ? rep.affectedTechnicianIds
              : [],
            resetProcessIds: Array.isArray(rep.resetProcessIds) ? rep.resetProcessIds : [],
            resetSteps: rawResetSteps,
            repetitionScope: rep.repetitionScope || 'WORK_ORDER',
            notes: rep.notes || null,
            completionDateTime: rep.completedAt ? new Date(rep.completedAt).toISOString() : null,
            approvalDateTime: rep.approvedAt ? new Date(rep.approvedAt).toISOString() : null,
            status: effectiveStatus,
          };
        });
    }

    // Legacy fallback: Reconstruct from REPETITION_RESET activity logs (deduplicated per repetition event)
    const eventMap = new Map<string, any>();
    for (const proc of sortedProcs) {
      const logs = Array.isArray(proc.activityLogs) ? proc.activityLogs : [];
      for (const log of logs) {
        const rawNotes = (log.notes || '').trim();
        const isRepAction =
          log.action === 'REPETITION_RESET' ||
          /repetition(?:\s+cycle\s+#\d+)?\s+initiated/i.test(rawNotes);
        if (!isRepAction) continue;

        const match = rawNotes.match(
          /^Repetition(?:\s+cycle\s+#(\d+))?\s+initiated by (.*?) from verification stage:\s*([^\.]+)\.?(?:\s*Note:\s*(.*))?$/i,
        );
        const parsedCycle = match && match[1] ? parseInt(match[1], 10) : null;
        const initiatedBy = log.user?.name || (match ? match[2].trim() : 'Admin');
        const triggeringStage = match ? match[3].trim() : 'Verification';
        const noteExtra = match && match[4] ? match[4].trim() : null;

        const tsBucket = Math.floor(new Date(log.timestamp).getTime() / 1000);
        const dedupeKey = `${tsBucket}|${triggeringStage}`;

        if (!eventMap.has(dedupeKey)) {
          eventMap.set(dedupeKey, {
            parsedCycle,
            initiatedBy,
            initiatedById: log.userId || log.user?.id || null,
            initiationDateTime: new Date(log.timestamp).toISOString(),
            triggeringStage,
            notes: noteExtra,
            timestampMs: new Date(log.timestamp).getTime(),
          });
        }
      }
    }

    const events = Array.from(eventMap.values()).sort((a, b) => a.timestampMs - b.timestampMs);

    if (events.length === 0) {
      if ((workOrder.repetitionCount && workOrder.repetitionCount > 0) || workOrder.repetitionActive) {
        return [
          {
            cycleNumber: workOrder.repetitionCount || 1,
            initiatedBy: 'Admin',
            initiatedById: null,
            initiationDateTime: workOrder.updatedAt
              ? new Date(workOrder.updatedAt).toISOString()
              : new Date().toISOString(),
            triggeringStage: 'Verification',
            triggeringProcessId: null,
            step1ProcessName: step1?.processName || null,
            step1Technician: step1?.technician?.name || '—',
            step1TechnicianId: step1?.technicianId || null,
            notes: null,
            completionDateTime:
              workOrder.status === WorkOrderStatus.COMPLETED && workOrder.updatedAt
                ? new Date(workOrder.updatedAt).toISOString()
                : null,
            approvalDateTime: null,
            status:
              workOrder.status === WorkOrderStatus.COMPLETED
                ? 'Completed'
                : anyStepActiveOrDone
                ? 'In Progress'
                : 'Not Started',
          },
        ];
      }
      return [];
    }

    return events.map((ev, idx) => {
      const nextEvTime = events[idx + 1] ? events[idx + 1].timestampMs : null;

      // Find triggering verification step and subsequent VERIFICATION_APPROVED within window
      let approvalDateTime: string | null = null;
      const matchingVerifProcs = sortedProcs.filter(
        (p) =>
          (p.isVerification ||
            p.processType === ProcessType.INTERNAL_VERIFICATION ||
            p.processType === ProcessType.EXTERNAL_VERIFICATION) &&
          p.processName === ev.triggeringStage,
      );

      for (const vProc of matchingVerifProcs) {
        const vLogs = Array.isArray(vProc.activityLogs)
          ? [...vProc.activityLogs].sort(
              (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
            )
          : [];
        const approved = vLogs.find((vl) => {
          const t = new Date(vl.timestamp).getTime();
          return vl.action === 'VERIFICATION_APPROVED' && t >= ev.timestampMs && (!nextEvTime || t <= nextEvTime);
        });
        if (approved) {
          approvalDateTime = new Date(approved.timestamp).toISOString();
          break;
        }
      }

      // Find latest COMPLETE log in window (up to approval or next repetition)
      const upperBound = approvalDateTime
        ? new Date(approvalDateTime).getTime()
        : nextEvTime;
      let latestCompleteMs: number | null = null;
      for (const proc of sortedProcs) {
        if (
          proc.isVerification ||
          proc.processType === ProcessType.INTERNAL_VERIFICATION ||
          proc.processType === ProcessType.EXTERNAL_VERIFICATION
        ) {
          continue;
        }
        const logs = Array.isArray(proc.activityLogs) ? proc.activityLogs : [];
        for (const l of logs) {
          const t = new Date(l.timestamp).getTime();
          if (l.action === 'COMPLETE' && t >= ev.timestampMs && (!upperBound || t <= upperBound)) {
            if (!latestCompleteMs || t > latestCompleteMs) {
              latestCompleteMs = t;
            }
          }
        }
      }

      let status: 'Completed' | 'In Progress' | 'Not Started' | 'Superseded' = 'Not Started';
      if (approvalDateTime) {
        status = 'Completed';
      } else if (nextEvTime) {
        status = 'Superseded';
      } else if (workOrder.status === WorkOrderStatus.COMPLETED) {
        status = 'Completed';
      } else if (anyStepActiveOrDone) {
        status = 'In Progress';
      }

      return {
        cycleNumber: ev.parsedCycle || idx + 1,
        initiatedBy: ev.initiatedBy,
        initiatedById: ev.initiatedById,
        initiationDateTime: ev.initiationDateTime,
        triggeringStage: ev.triggeringStage,
        triggeringProcessId: matchingVerifProcs[0]?.id || null,
        step1ProcessName: step1?.processName || null,
        step1Technician: step1?.technician?.name || '—',
        step1TechnicianId: step1?.technicianId || null,
        notes: ev.notes,
        completionDateTime: latestCompleteMs ? new Date(latestCompleteMs).toISOString() : null,
        approvalDateTime,
        status,
      };
    });
  }

  /**
   * Add a note to Work Order history (Admins and Technicians)
   */
  async addNote(tenantId: string, actor: AuthenticatedUser, workOrderId: string, noteText: string) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      select: { id: true, folioNumber: true },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    const noteRecord = await this.prisma.workOrderNote.create({
      data: {
        workOrderId,
        userId: actor.id,
        note: noteText.trim(),
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
    });

    await this.auditService.log({
      tenantId,
      userId: actor.id,
      moduleKey: 'LAB',
      action: 'ADD_NOTE',
      resourceType: 'WORK_ORDER',
      resourceId: workOrderId,
      newValues: { noteId: noteRecord.id },
    });

    return noteRecord;
  }

  /**
   * Update a note in Work Order history
   * - Admin can edit any note
   * - Technician can only edit notes they created
   */
  async updateNote(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderId: string,
    noteId: string,
    noteText: string,
  ) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      select: { id: true },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    const noteRecord = await this.prisma.workOrderNote.findFirst({
      where: { id: noteId, workOrderId },
    });

    if (!noteRecord) {
      throw new NotFoundException(`Note with ID "${noteId}" not found.`);
    }

    // Role check: Admins can edit any note; technicians can only edit their own
    const isAdmin =
      (await this.isTenantAdminUser(actor, tenantId)) ||
      (await this.isLabAdminUser(actor, tenantId));

    if (!isAdmin && noteRecord.userId !== actor.id) {
      throw new ForbiddenException('You can only edit notes created by yourself.');
    }

    const updated = await this.prisma.workOrderNote.update({
      where: { id: noteId },
      data: { note: noteText.trim() },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
    });

    await this.auditService.log({
      tenantId,
      userId: actor.id,
      moduleKey: 'LAB',
      action: 'UPDATE_NOTE',
      resourceType: 'WORK_ORDER',
      resourceId: workOrderId,
      oldValues: { note: noteRecord.note },
      newValues: { note: updated.note },
    });

    return updated;
  }

  /**
   * Delete a note from Work Order history
   * - Admin can delete any note
   * - Technician can only delete notes they created
   */
  async deleteNote(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderId: string,
    noteId: string,
  ) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      select: { id: true },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    const noteRecord = await this.prisma.workOrderNote.findFirst({
      where: { id: noteId, workOrderId },
    });

    if (!noteRecord) {
      throw new NotFoundException(`Note with ID "${noteId}" not found.`);
    }

    // Role check: Admins can delete any note; technicians can only delete their own
    const isAdmin =
      (await this.isTenantAdminUser(actor, tenantId)) ||
      (await this.isLabAdminUser(actor, tenantId));

    if (!isAdmin && noteRecord.userId !== actor.id) {
      throw new ForbiddenException('You can only delete notes created by yourself.');
    }

    await this.prisma.workOrderNote.delete({
      where: { id: noteId },
    });

    await this.auditService.log({
      tenantId,
      userId: actor.id,
      moduleKey: 'LAB',
      action: 'DELETE_NOTE',
      resourceType: 'WORK_ORDER',
      resourceId: workOrderId,
      oldValues: { noteId, note: noteRecord.note },
    });

    return { success: true };
  }

  /**
   * Delete Work Order (Restricted strictly to Platform Super Admin and Tenant Admin)
   */
  async remove(tenantId: string, actor: AuthenticatedUser, id: string) {
    const isTenantAdmin = await this.isTenantAdminUser(actor, tenantId);
    if (!isTenantAdmin) {
      throw new ForbiddenException(
        'Permission denied: Only Platform Administrators and Tenant Administrators can delete Work Orders.',
      );
    }

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id, tenantId },
      select: { id: true, folioNumber: true, branchId: true },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${id}" not found.`);
    }

    await this.prisma.workOrder.delete({
      where: { id },
    });

    await this.auditService.log({
      tenantId,
      branchId: workOrder.branchId,
      moduleKey: 'LAB',
      userId: actor.id,
      action: 'DELETE',
      resourceType: 'WORK_ORDER',
      resourceId: id,
      oldValues: { folioNumber: workOrder.folioNumber },
    });

    this.notificationsGateway.sendToTenant(tenantId, 'work_order:updated', {
      workOrderId: id,
      folioNumber: workOrder.folioNumber,
      deleted: true,
    });

    this.logger.log(`Work Order ${workOrder.folioNumber} deleted by Admin ${actor.id}`);
    return { success: true, message: `Work Order ${workOrder.folioNumber} has been deleted.` };
  }

  /**
   * Update Work Order (Restricted to Lab Administrators)
   */
  async update(tenantId: string, actor: AuthenticatedUser, id: string, dto: UpdateWorkOrderDto) {
    const isLabAdmin = await this.isLabAdminUser(actor, tenantId);
    if (!isLabAdmin) {
      throw new ForbiddenException('Only Lab Administrators can update Work Orders.');
    }

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id, tenantId },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${id}" not found.`);
    }

    if (workOrder.status === WorkOrderStatus.COMPLETED) {
      throw new BadRequestException('Completed Work Orders cannot be modified. They are view-only.');
    }

    const updateData: any = {};
    if (dto.patient !== undefined) updateData.patient = dto.patient?.trim() || null;
    if (dto.fileNumber !== undefined) updateData.fileNumber = dto.fileNumber;
    if (dto.boxNumber !== undefined) updateData.boxNumber = dto.boxNumber;
    if (dto.specification !== undefined) updateData.specification = dto.specification;
    if (dto.color !== undefined) updateData.color = dto.color;
    if (dto.deliveryDate !== undefined) {
      updateData.deliveryDate = dto.deliveryDate ? parseCalendarDate(dto.deliveryDate) : null;
    }
    if (dto.totalQuote !== undefined) updateData.totalQuote = dto.totalQuote;
    if (dto.initialPayment !== undefined) updateData.initialPayment = dto.initialPayment;
    if (dto.paymentReferenceNumbers !== undefined) {
      updateData.paymentReferenceNumbers = dto.paymentReferenceNumbers;
    }
    if (dto.doctorId !== undefined) updateData.doctorId = dto.doctorId;
    if (dto.prosthesisTypeId !== undefined) updateData.prosthesisTypeId = dto.prosthesisTypeId;

    const isSaveAndAssign = dto.action === 'saveAndAssign';
    if (isSaveAndAssign) {
      const targetProcesses = Array.isArray(dto.processes)
        ? dto.processes
        : await this.prisma.workOrderProcess.findMany({ where: { workOrderId: id } });

      if (!targetProcesses || targetProcesses.length === 0) {
        throw new BadRequestException('Cannot assign Work Order: At least one process step is required.');
      }

      for (const p of targetProcesses) {
        const isExt =
          p.processType === ProcessType.EXTERNAL_VERIFICATION ||
          p.processName?.toLowerCase().includes('external') ||
          p.processName?.toLowerCase().includes('doctor');
        if (isExt) {
          const effectiveDocId = p.doctorId || dto.doctorId || workOrder.doctorId;
          if (!effectiveDocId) {
            throw new BadRequestException(
              `Cannot assign Work Order: External verification step "${p.processName}" requires an assigned doctor.`,
            );
          }
        } else {
          if (!p.technicianId) {
            throw new BadRequestException(
              `Cannot assign Work Order: Process step "${p.processName}" requires an assigned technician or administrator.`,
            );
          }
        }
      }

      if (workOrder.status === WorkOrderStatus.CREATED) {
        updateData.status = WorkOrderStatus.ASSIGNED;
      }
    }

    const isWOCreated = workOrder.status === WorkOrderStatus.CREATED;
    const completedStepsForNotification: Array<{
      processName: string;
      nextTechnicianId: string;
      nextProcessName: string;
      nextProcessId: string;
      isNextVerification: boolean;
    }> = [];
    const reassignedStepsForNotification: Array<{
      processName: string;
      nextTechnicianId: string;
      nextProcessName: string;
      nextProcessId: string;
      isNextVerification: boolean;
    }> = [];
    const unassignedTechnicians: Array<{
      technicianId: string;
      processId: string;
    }> = [];
    let externalVerifToNotify: {
      processId: string;
      processName: string;
      doctorId: string | null;
    } | null = null;

    await this.prisma.$transaction(async (tx) => {
      // Record new note if provided
      if (dto.notes && dto.notes.trim().length > 0) {
        await tx.workOrderNote.create({
          data: {
            workOrderId: id,
            userId: actor.id,
            note: dto.notes.trim(),
          },
        });
      }

      // Handle processes updates and lifecycle enforcement
      if (Array.isArray(dto.processes)) {
        const existingProcs = await tx.workOrderProcess.findMany({
          where: { workOrderId: id },
          orderBy: { sequence: 'asc' },
        });

        const existingMap = new Map(existingProcs.map((p) => [p.id, p]));
        const incomingIds = new Set(
          dto.processes.map((p) => p.id).filter(Boolean) as string[],
        );

        // Enforce active assignee check only on newly added steps or changed technician assignments
        // (existing untouched COMPLETED/historic steps retain their original deactivated technician)
        const assigneesToValidate: string[] = [];
        for (const p of dto.processes) {
          const isExt = p.processType === ProcessType.EXTERNAL_VERIFICATION;
          if (isExt || !p.technicianId) continue;
          const existing = p.id ? existingMap.get(p.id) : undefined;
          if (!existing || existing.technicianId !== p.technicianId) {
            assigneesToValidate.push(p.technicianId);
          }
        }
        await this.assertActiveAssignees(tenantId, assigneesToValidate, tx);

        // 1. Deletion check: Any existing process removed in the payload
        for (const existing of existingProcs) {
          if (!incomingIds.has(existing.id)) {
            if (existing.status !== ProcessStatus.NOT_STARTED) {
              throw new BadRequestException(
                `Cannot delete process step "${existing.processName}" because it has already started (status: ${existing.status}).`,
              );
            }
            await tx.workOrderProcess.delete({ where: { id: existing.id } });
          }
        }

        const now = new Date();
        let allCompleted = dto.processes.length > 0;
        let anyInProgress = false;

        // 2. Update existing & create newly added processes
        for (let i = 0; i < dto.processes.length; i++) {
          const p = dto.processes[i];
          const isExt = p.processType === ProcessType.EXTERNAL_VERIFICATION;
          const targetTechId = isExt ? null : p.technicianId || null;
          const targetDocId = isExt ? p.doctorId || dto.doctorId || workOrder.doctorId : null;

          if (p.id && existingMap.has(p.id)) {
            const existing = existingMap.get(p.id)!;
            const targetStatus = p.status || existing.status;
            const isStatusChanged = targetStatus !== existing.status;
            const isTechChanged = existing.technicianId !== targetTechId;
            const prevTechId = existing.technicianId;

            // Track previous technician for unassignment cleanup and real-time sync
            if (isTechChanged && prevTechId && prevTechId !== targetTechId) {
              unassignedTechnicians.push({
                technicianId: prevTechId,
                processId: p.id,
              });
            }

            // Check if step is reassigned to a new technician AND is ready to start
            if (isTechChanged && targetTechId && targetStatus === ProcessStatus.NOT_STARTED) {
              let isStepReady = false;
              if (i === 0) {
                isStepReady = !isWOCreated || isSaveAndAssign;
              } else {
                let allPriorCompleted = true;
                for (let k = 0; k < i; k++) {
                  const priorStep = dto.processes[k];
                  const priorExisting = priorStep.id ? existingMap.get(priorStep.id) : null;
                  const priorStatus = priorStep.status || priorExisting?.status || ProcessStatus.NOT_STARTED;
                  if (priorStatus !== ProcessStatus.COMPLETED) {
                    allPriorCompleted = false;
                    break;
                  }
                }
                isStepReady = allPriorCompleted;
              }

              if (isStepReady) {
                const prevProcessName = i > 0 ? dto.processes[i - 1].processName : p.processName;
                reassignedStepsForNotification.push({
                  processName: prevProcessName,
                  nextTechnicianId: targetTechId,
                  nextProcessName: p.processName,
                  nextProcessId: p.id,
                  isNextVerification: Boolean(
                    p.isVerification ||
                    p.processType === ProcessType.INTERNAL_VERIFICATION ||
                    p.processType === ProcessType.EXTERNAL_VERIFICATION,
                  ),
                });
              }
            }

            // Condition 1: If WO status is CREATED, admin cannot change any process status, but CAN change technician
            if (isWOCreated && isStatusChanged) {
              throw new BadRequestException(
                `Cannot change process status for "${existing.processName}" because the Work Order is in Created status.`,
              );
            }

            // Technician locking rule: only locked once started when WO is NOT in CREATED status
            if (!isWOCreated && existing.status !== ProcessStatus.NOT_STARTED && !isStatusChanged) {
              if (existing.technicianId !== targetTechId) {
                throw new BadRequestException(
                  `Cannot change assigned technician for process "${existing.processName}" because it has already started.`,
                );
              }
            }

            // Condition 2 & 4: For subsequent processes (i > 0), cannot change status until previous process is COMPLETED or FAILED
            if (!isWOCreated && isStatusChanged && i > 0) {
              const prevStep = dto.processes[i - 1];
              const prevExisting = prevStep.id ? existingMap.get(prevStep.id) : null;
              const prevEffectiveStatus = prevStep.status || prevExisting?.status || ProcessStatus.NOT_STARTED;

              if (
                prevEffectiveStatus === ProcessStatus.NOT_STARTED ||
                prevEffectiveStatus === ProcessStatus.IN_PROGRESS ||
                prevEffectiveStatus === ProcessStatus.PAUSED
              ) {
                throw new BadRequestException(
                  `Cannot change status of step "${p.processName}" until previous step "${prevStep.processName}" is marked as Completed or Failed.`,
                );
              }
            }

            if (targetStatus !== ProcessStatus.COMPLETED) {
              allCompleted = false;
            }
            if (targetStatus === ProcessStatus.IN_PROGRESS) {
              anyInProgress = true;
            }

            const procUpdateData: any = {
              sequence: i,
              technicianId: targetTechId,
              doctorId: targetDocId,
              processName: p.processName.trim(),
              status: targetStatus,
            };

            // Status transition metadata & activity logging
            if (isStatusChanged) {
              if (targetStatus === ProcessStatus.IN_PROGRESS) {
                procUpdateData.startedAt = existing.startedAt || now;
                procUpdateData.lastPausedAt = null;
                await tx.processActivityLog.create({
                  data: {
                    workOrderProcessId: p.id,
                    userId: actor.id,
                    action: 'START',
                    notes: 'Process status changed to IN_PROGRESS by Admin',
                    timestamp: now,
                  },
                });
              } else if (targetStatus === ProcessStatus.PAUSED) {
                procUpdateData.lastPausedAt = now;
                procUpdateData.pauseCount = existing.pauseCount + 1;
                await tx.processActivityLog.create({
                  data: {
                    workOrderProcessId: p.id,
                    userId: actor.id,
                    action: 'PAUSE',
                    notes: 'Process status changed to PAUSED by Admin',
                    timestamp: now,
                  },
                });
              } else if (targetStatus === ProcessStatus.COMPLETED) {
                procUpdateData.endedAt = now;
                procUpdateData.lastPausedAt = null;
                procUpdateData.reworkActive = false;
                await tx.processActivityLog.create({
                  data: {
                    workOrderProcessId: p.id,
                    userId: actor.id,
                    action: 'COMPLETE',
                    notes: 'Process status marked as COMPLETED by Admin',
                    timestamp: now,
                  },
                });

                // Condition 3: When previous process is completed, a notification should be sent to the assigned technician for the next process.
                if (i + 1 < dto.processes.length) {
                  const nextStep = dto.processes[i + 1];
                  if (nextStep.processType === ProcessType.EXTERNAL_VERIFICATION) {
                    const allPriorCompletedForExt = dto.processes
                      .slice(0, i + 1)
                      .every((step) => {
                        const stepExisting = step.id ? existingMap.get(step.id) : null;
                        const stepStatus =
                          step.status || stepExisting?.status || ProcessStatus.NOT_STARTED;
                        return stepStatus === ProcessStatus.COMPLETED;
                      });
                    if (allPriorCompletedForExt) {
                      externalVerifToNotify = {
                        processId: nextStep.id || '',
                        processName: nextStep.processName,
                        doctorId: nextStep.doctorId || dto.doctorId || workOrder.doctorId || null,
                      };
                    }
                  }
                  const nextTechId = nextStep.processType === ProcessType.EXTERNAL_VERIFICATION ? null : nextStep.technicianId || null;
                  if (nextTechId) {
                    completedStepsForNotification.push({
                      processName: p.processName,
                      nextTechnicianId: nextTechId,
                      nextProcessName: nextStep.processName,
                      nextProcessId: nextStep.id || '',
                      isNextVerification: Boolean(
                        nextStep.isVerification ||
                        nextStep.processType === ProcessType.INTERNAL_VERIFICATION ||
                        nextStep.processType === ProcessType.EXTERNAL_VERIFICATION,
                      ),
                    });
                  }
                }
              } else if (targetStatus === ProcessStatus.FAILED) {
                procUpdateData.endedAt = now;
                await tx.processActivityLog.create({
                  data: {
                    workOrderProcessId: p.id,
                    userId: actor.id,
                    action: 'FAIL',
                    notes: 'Process status marked as FAILED by Admin',
                    timestamp: now,
                  },
                });
              }
            }

            await tx.workOrderProcess.update({
              where: { id: p.id },
              data: procUpdateData,
            });
          } else {
            // New process step added
            if (p.status !== ProcessStatus.COMPLETED) {
              allCompleted = false;
            }
            await tx.workOrderProcess.create({
              data: {
                workOrderId: id,
                processId: p.processId || null,
                processName: p.processName.trim(),
                processType: p.processType || ProcessType.PRODUCTION,
                technicianId: targetTechId,
                doctorId: targetDocId,
                sequence: i,
                isVerification: Boolean(
                  p.isVerification ||
                    isExt ||
                    p.processType === ProcessType.INTERNAL_VERIFICATION,
                ),
                status: p.status || ProcessStatus.NOT_STARTED,
              },
            });
          }
        }

        // Clean up obsolete unread notifications for any unassigned technicians
        for (const unassigned of unassignedTechnicians) {
          try {
            const unreadNotifs = await tx.notification.findMany({
              where: {
                userId: unassigned.technicianId,
                type: 'WORK_ORDER',
                readAt: null,
              },
            });
            const matchingIds = unreadNotifs
              .filter((n) => {
                const d = n.data as any;
                return d && d.workOrderId === id && (!unassigned.processId || d.processId === unassigned.processId);
              })
              .map((n) => n.id);

            if (matchingIds.length > 0) {
              await tx.notification.updateMany({
                where: { id: { in: matchingIds } },
                data: { readAt: now },
              });
            }
          } catch (err) {
            this.logger.warn(`Failed to clean up obsolete notification for user ${unassigned.technicianId}: ${(err as any).message}`);
          }
        }

        // Automatic Work Order Status progression
        if (allCompleted && workOrder.status !== WorkOrderStatus.COMPLETED) {
          updateData.status = WorkOrderStatus.COMPLETED;
        } else if (externalVerifToNotify && !allCompleted) {
          updateData.status = WorkOrderStatus.EXTERNAL_VERIFICATION;
        } else if (anyInProgress && (workOrder.status === WorkOrderStatus.ASSIGNED || workOrder.status === WorkOrderStatus.CREATED)) {
          updateData.status = WorkOrderStatus.IN_PROGRESS;
        }

        if (allCompleted) {
          updateData.repetitionActive = false;
          await this.syncActiveRepetitionProgress(tx, id, 'ALL_STEPS_COMPLETED', now);
        } else if (anyInProgress) {
          await this.syncActiveRepetitionProgress(tx, id, 'STEP_ACTIVE', now);
        }
      }

      // Update work order fields
      await tx.workOrder.update({
        where: { id },
        data: updateData,
      });

      await syncWorkOrderFinancials(tx, id, {
        completedAt: updateData.status === WorkOrderStatus.COMPLETED ? new Date() : undefined,
      });
    });

    // If 'saveAndAssign', dispatch assignment notification to step 1 technician
    if (isSaveAndAssign) {
      const procs = await this.prisma.workOrderProcess.findMany({
        where: { workOrderId: id },
        orderBy: { sequence: 'asc' },
      });
      if (procs.length > 0 && procs[0].technicianId) {
        try {
          await this.notificationsService.create({
            tenantId,
            userId: procs[0].technicianId,
            moduleKey: 'LAB',
            type: 'WORK_ORDER',
            title: 'Work Order Assigned',
            body: `You have been assigned to process "${procs[0].processName}" on Work Order "${workOrder.folioNumber}".`,
            data: {
              templateKey: 'WORK_ORDER_ASSIGNED',
              workOrderId: workOrder.id,
              folioNumber: workOrder.folioNumber,
              processName: procs[0].processName,
            },
          });
          this.notificationsGateway.sendToUser(procs[0].technicianId, 'work_order:assigned', {
            workOrderId: id,
            folioNumber: workOrder.folioNumber,
          });
        } catch (err) {
          this.logger.warn(`Failed to dispatch assignment notification: ${(err as any).message}`);
        }
      }
    }

    // Merge and deduplicate notifications from completed steps and reassigned steps
    const allStepsToNotify = [...completedStepsForNotification, ...reassignedStepsForNotification];
    const seenNotifKeys = new Set<string>();
    const deduplicatedStepsToNotify = allStepsToNotify.filter((item) => {
      const key = `${item.nextTechnicianId}:${item.nextProcessId}`;
      if (seenNotifKeys.has(key)) return false;
      seenNotifKeys.add(key);
      return true;
    });

    // Condition 3: Dispatch notifications to next technician when a previous process was completed or reassigned when ready
    for (const notif of deduplicatedStepsToNotify) {
      try {
        await this.notificationsService.create({
          tenantId,
          userId: notif.nextTechnicianId,
          moduleKey: 'LAB',
          type: 'WORK_ORDER',
          title: notif.isNextVerification ? 'Verification Ready' : 'Process Ready to Start',
          body: `Previous process "${notif.processName}" has completed on Work Order "${workOrder.folioNumber}". Step "${notif.nextProcessName}" is now ready to begin.`,
          data: {
            templateKey: notif.isNextVerification ? 'VERIFICATION_READY' : 'PROCESS_READY',
            workOrderId: id,
            folioNumber: workOrder.folioNumber,
            processId: notif.nextProcessId,
            prevProcess: notif.processName,
            nextProcess: notif.nextProcessName,
          },
        });
        this.notificationsGateway.sendToUser(notif.nextTechnicianId, 'work_order:assigned', {
          workOrderId: id,
          folioNumber: workOrder.folioNumber,
        });
      } catch (err) {
        this.logger.warn(`Failed to dispatch next process notification: ${(err as any).message}`);
      }
    }

    // Real-time synchronization events for unassigned technicians
    for (const unassigned of unassignedTechnicians) {
      try {
        this.notificationsGateway.sendToUser(unassigned.technicianId, 'work_order:unassigned', {
          workOrderId: id,
          folioNumber: workOrder.folioNumber,
          processId: unassigned.processId,
        });
        this.notificationsGateway.sendToUser(unassigned.technicianId, 'work_order:updated', {
          workOrderId: id,
          folioNumber: workOrder.folioNumber,
        });
        this.notificationsGateway.sendToUser(unassigned.technicianId, 'notification:refresh', {});
      } catch (err) {
        this.logger.warn(`Failed to send unassigned socket event to tech ${unassigned.technicianId}: ${(err as any).message}`);
      }
    }

    if (externalVerifToNotify && updateData.status === WorkOrderStatus.EXTERNAL_VERIFICATION) {
      const targetDocId = externalVerifToNotify.doctorId || workOrder.doctorId;
      const extDoctor = targetDocId
        ? await this.prisma.doctor.findFirst({ where: { id: targetDocId, tenantId } })
        : null;
      if (extDoctor?.type === DoctorType.INTEGRATED) {
        let resolvedProcessId = externalVerifToNotify.processId;
        if (!resolvedProcessId) {
          const matchedStep = await this.prisma.workOrderProcess.findFirst({
            where: {
              workOrderId: id,
              processType: ProcessType.EXTERNAL_VERIFICATION,
              status: { not: ProcessStatus.COMPLETED },
            },
            orderBy: { sequence: 'asc' },
          });
          resolvedProcessId = matchedStep?.id || '';
        }
        if (resolvedProcessId) {
          await this.notifyIntegratedDoctorForExternalVerification(
            workOrder,
            {
              id: resolvedProcessId,
              processName: externalVerifToNotify.processName,
              doctorId: extDoctor.id,
            },
            extDoctor,
          );
        }
      }
    }

    // Real-time socket broadcast to tenant room
    try {
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:updated', {
        workOrderId: id,
        folioNumber: workOrder.folioNumber,
        status: updateData.status || workOrder.status,
      });
    } catch (err) {
      this.logger.warn(`Failed to broadcast work_order:updated: ${(err as any).message}`);
    }

    // Audit log
    await this.auditService.log({
      tenantId,
      branchId: workOrder.branchId,
      moduleKey: 'LAB',
      userId: actor.id,
      action: isSaveAndAssign ? 'UPDATE_AND_ASSIGN' : 'UPDATE',
      resourceType: 'WORK_ORDER',
      resourceId: id,
      newValues: {
        ...updateData,
        processCount: dto.processes ? dto.processes.length : undefined,
      },
      oldValues: {
        patient: workOrder.patient,
        color: workOrder.color,
        totalQuote: workOrder.totalQuote,
        status: workOrder.status,
      },
    });

    return this.findOne(tenantId, actor, id);
  }

  /**
   * Technician Dashboard Stats & Active Queue
   */
  async getTechnicianDashboard(tenantId: string, actor: AuthenticatedUser) {
    const assignedProcesses = await this.prisma.workOrderProcess.findMany({
      where: {
        technicianId: actor.id,
        workOrder: {
          tenantId,
          status: {
            notIn: [WorkOrderStatus.COMPLETED, WorkOrderStatus.CANCELLED],
          },
        },
      },
      include: {
        workOrder: {
          select: {
            id: true,
            folioNumber: true,
            boxNumber: true,
            patient: true,
            specification: true,
            color: true,
            notes: true,
            status: true,
            deliveryDate: true,
            repetitionCount: true,
            repetitionActive: true,
            createdAt: true,
            prosthesisType: { select: { id: true, name: true } },
            doctor: { select: { id: true, name: true, clinicName: true } },
            processes: {
              orderBy: { sequence: 'asc' },
              select: {
                id: true,
                sequence: true,
                processName: true,
                status: true,
                startedAt: true,
                endedAt: true,
                technicianId: true,
                totalActiveDuration: true,
                reworkActive: true,
                reworkCount: true,
                repetitionActive: true,
                repetitionCount: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);

    const pendingSteps = assignedProcesses.filter(
      (p) => p.status === ProcessStatus.NOT_STARTED,
    ).length;
    const activeSteps = assignedProcesses.filter(
      (p) => p.status === ProcessStatus.IN_PROGRESS,
    ).length;
    const pausedSteps = assignedProcesses.filter(
      (p) => p.status === ProcessStatus.PAUSED,
    ).length;
    const completedToday = assignedProcesses.filter(
      (p) =>
        p.status === ProcessStatus.COMPLETED &&
        p.endedAt &&
        new Date(p.endedAt) >= todayStart,
    ).length;

    // Queue of active work orders (NOT_STARTED, IN_PROGRESS, PAUSED)
    const workOrderMap = new Map<string, any>();
    const sortedActiveProcesses = [...assignedProcesses].sort((a, b) => a.sequence - b.sequence);

    for (const ap of sortedActiveProcesses) {
      if (ap.status === ProcessStatus.COMPLETED) continue;
      if (!workOrderMap.has(ap.workOrderId)) {
        const wo = ap.workOrder;
        // Check readiness: is this step ready to start?
        const priorIncomplete = wo.processes.find(
          (p) => p.sequence < ap.sequence && p.status !== ProcessStatus.COMPLETED,
        );
        const isReadyToStart = !priorIncomplete;

        workOrderMap.set(ap.workOrderId, {
          workOrderId: wo.id,
          folioNumber: wo.folioNumber,
          patient: wo.patient,
          prosthesisTypeName: wo.prosthesisType?.name || '',
          boxNumber: wo.boxNumber,
          specification: wo.specification,
          color: wo.color,
          notes: wo.notes,
          workOrderStatus: wo.status,
          deliveryDate: wo.deliveryDate,
          currentProcessId: ap.id,
          currentStepSequence: ap.sequence + 1,
          totalSteps: wo.processes.length,
          currentStepName: ap.processName,
          currentStepStatus: ap.status,
          startedAt: ap.startedAt,
          lastPausedAt: ap.lastPausedAt,
          totalActiveDuration: ap.totalActiveDuration || 0,
          isReadyToStart,
          reworkActive: Boolean(ap.reworkActive),
          reworkCount: ap.reworkCount || 0,
          repetitionActive: Boolean(ap.repetitionActive || wo.repetitionActive),
          repetitionCount: Math.max(ap.repetitionCount || 0, wo.repetitionCount || 0),
          doctorName: wo.doctor?.name,
          clinicName: wo.doctor?.clinicName,
          createdAt: wo.createdAt,
        });
      }
    }

    return {
      stats: {
        pendingSteps,
        activeSteps,
        pausedSteps,
        completedToday,
      },
      queue: Array.from(workOrderMap.values()),
    };
  }

  /**
   * Find Work Orders assigned to authenticated technician
   */
  async findTechnicianWorkOrders(
    tenantId: string,
    actor: AuthenticatedUser,
    query: { search?: string; status?: string; page?: number | string; limit?: number | string; hasUnreadChat?: boolean | string },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const skip = (page - 1) * limit;

    const where: any = {
      tenantId,
      processes: {
        some: {
          technicianId: actor.id,
          ...(query.status === 'NOT_STARTED' && { status: ProcessStatus.NOT_STARTED }),
          ...(query.status === 'IN_PROGRESS_PAUSED' && {
            status: { in: [ProcessStatus.IN_PROGRESS, ProcessStatus.PAUSED] },
          }),
          ...(query.status === 'COMPLETED' && { status: ProcessStatus.COMPLETED }),
        },
      },
    };

    if (query.hasUnreadChat === true || query.hasUnreadChat === 'true') {
      const unreadMap = await this.getUnreadChatCounts(tenantId, actor);
      const unreadWoIds = Object.keys(unreadMap).filter((id) => unreadMap[id] > 0);
      where.id = { in: unreadWoIds };
    }

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      where.OR = [
        { folioNumber: { contains: q, mode: 'insensitive' } },
        { patient: { contains: q, mode: 'insensitive' } },
        { boxNumber: { contains: q, mode: 'insensitive' } },
        { doctor: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [total, orders] = await Promise.all([
      this.prisma.workOrder.count({ where }),
      this.prisma.workOrder.findMany({
        where,
        select: {
          id: true,
          tenantId: true,
          branchId: true,
          moduleKey: true,
          folioNumber: true,
          fileNumber: true,
          boxNumber: true,
          patient: true,
          specification: true,
          color: true,
          notes: true,
          deliveryDate: true,
          status: true,
          qrToken: true,
          repetitionCount: true,
          repetitionActive: true,
          sourceConnectionId: true,
          sourceClinicTenantId: true,
          sourceClinicBranchId: true,
          createdAt: true,
          updatedAt: true,
          doctor: { select: { id: true, name: true, clinicName: true, email: true, phone: true } },
          prosthesisType: { select: { id: true, name: true } }, // Strict payment redaction
          processes: {
            orderBy: { sequence: 'asc' },
            select: {
              id: true,
              processName: true,
              processType: true,
              technicianId: true,
              doctorId: true,
              sequence: true,
              isVerification: true,
              status: true,
              startedAt: true,
              endedAt: true,
              lastPausedAt: true,
              totalActiveDuration: true,
              reworkActive: true,
              reworkCount: true,
              repetitionActive: true,
              repetitionCount: true,
              technician: { select: { id: true, name: true } },
              doctor: { select: { id: true, name: true, clinicName: true } },
            },
          },
          odontogram: {
            select: {
              id: true,
              teethModel: true,
              updatedAt: true,
              _count: { select: { diagnostics: true, treatments: true } },
            },
          },
          _count: { select: { notesHistory: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    const data = orders.map((wo) => {
      const myProcesses = wo.processes.filter((p) => p.technicianId === actor.id);
      let myProcess = myProcesses[0] || null;

      if (myProcesses.length > 1) {
        if (query.status === 'COMPLETED') {
          myProcess =
            [...myProcesses].reverse().find((p) => p.status === ProcessStatus.COMPLETED) ||
            myProcess;
        } else if (query.status === 'IN_PROGRESS_PAUSED') {
          myProcess =
            myProcesses.find(
              (p) =>
                p.status === ProcessStatus.IN_PROGRESS ||
                p.status === ProcessStatus.PAUSED,
            ) || myProcess;
        } else if (query.status === 'NOT_STARTED') {
          myProcess =
            myProcesses.find((p) => p.status === ProcessStatus.NOT_STARTED) ||
            myProcess;
        } else {
          myProcess =
            myProcesses.find(
              (p) =>
                p.status === ProcessStatus.IN_PROGRESS ||
                p.status === ProcessStatus.PAUSED,
            ) ||
            myProcesses.find((p) => p.status === ProcessStatus.NOT_STARTED) ||
            [...myProcesses].reverse().find((p) => p.status === ProcessStatus.COMPLETED) ||
            myProcess;
        }
      }

      return {
        ...wo,
        totalQuote: 0,
        initialPayment: 0,
        paymentReferenceNumbers: [],
        myProcess,
      };
    });

    return {
      data: data.map((wo) => this.formatWorkOrderWithDoctorCreator(wo)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Start a work order process step
   */
  async startProcess(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderId: string,
    processId: string,
  ) {
    const isAdmin =
      (await this.isTenantAdminUser(actor, tenantId)) ||
      (await this.isLabAdminUser(actor, tenantId));

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      include: {
        processes: { orderBy: { sequence: 'asc' } },
      },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    const currentProcess = workOrder.processes.find((p) => p.id === processId);
    if (!currentProcess) {
      throw new NotFoundException(`Process with ID "${processId}" not found in this Work Order.`);
    }

    if (!isAdmin && currentProcess.technicianId !== actor.id) {
      throw new ForbiddenException('You are not assigned to this process step.');
    }

    if (currentProcess.status === ProcessStatus.IN_PROGRESS) {
      return this.findOne(tenantId, actor, workOrderId);
    }

    if (currentProcess.status === ProcessStatus.COMPLETED) {
      throw new BadRequestException('This process step has already been completed.');
    }

    // Sequential rule: all prior processes must be COMPLETED
    const priorIncomplete = workOrder.processes.find(
      (p) => p.sequence < currentProcess.sequence && p.status !== ProcessStatus.COMPLETED,
    );
    if (priorIncomplete) {
      throw new BadRequestException(
        `Cannot start this step. Prior step "${priorIncomplete.processName}" must be completed first.`,
      );
    }

    if (currentProcess.processType === ProcessType.EXTERNAL_VERIFICATION) {
      const assignedDocId = currentProcess.doctorId || workOrder.doctorId;
      const doctorRecord = assignedDocId
        ? await this.prisma.doctor.findFirst({ where: { id: assignedDocId, tenantId } })
        : null;
      if (doctorRecord?.type === DoctorType.INTEGRATED) {
        throw new ForbiddenException(
          'External verification for an integrated doctor must be started by the assigned doctor in the Clinic module.',
        );
      }
    }

    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.workOrderProcess.update({
        where: { id: processId },
        data: {
          status: ProcessStatus.IN_PROGRESS,
          startedAt: currentProcess.startedAt || now,
          lastPausedAt: null,
        },
      });

      // Determine correct Work Order status based on process type
      const isVerificationStep =
        currentProcess.isVerification ||
        currentProcess.processType === ProcessType.INTERNAL_VERIFICATION ||
        currentProcess.processType === ProcessType.EXTERNAL_VERIFICATION;

      if (isVerificationStep) {
        // Verification step: set WO status to INTERNAL_VERIFICATION or EXTERNAL_VERIFICATION
        const verificationStatus =
          currentProcess.processType === ProcessType.EXTERNAL_VERIFICATION
            ? WorkOrderStatus.EXTERNAL_VERIFICATION
            : WorkOrderStatus.INTERNAL_VERIFICATION;
        await tx.workOrder.update({
          where: { id: workOrderId },
          data: { status: verificationStatus },
        });
      } else if (
        workOrder.status === WorkOrderStatus.CREATED ||
        workOrder.status === WorkOrderStatus.ASSIGNED
      ) {
        await tx.workOrder.update({
          where: { id: workOrderId },
          data: { status: WorkOrderStatus.IN_PROGRESS },
        });
      }

      await tx.processActivityLog.create({
        data: {
          workOrderProcessId: processId,
          userId: actor.id,
          action: 'START',
          notes: isVerificationStep
            ? 'Verification started by admin'
            : isAdmin
            ? 'Process started by admin'
            : 'Process started by technician',
          timestamp: now,
        },
      });

      await this.syncActiveRepetitionProgress(tx, workOrderId, 'STEP_ACTIVE', now);
    });

    await this.auditService.log({
      tenantId,
      branchId: workOrder.branchId,
      moduleKey: 'LAB',
      userId: actor.id,
      action: 'PROCESS_START',
      resourceType: 'WORK_ORDER_PROCESS',
      resourceId: processId,
      newValues: {
        workOrderId,
        processName: currentProcess.processName,
        status: ProcessStatus.IN_PROGRESS,
      },
    });

    const updatedWo = await this.prisma.workOrder.findUnique({
      where: { id: workOrderId },
      select: { status: true },
    });

    try {
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        status: updatedWo?.status || workOrder.status,
        processId,
        processStatus: ProcessStatus.IN_PROGRESS,
        updatedAt: now.toISOString(),
      });
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:process_updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        processId,
        processName: currentProcess.processName,
        processStatus: ProcessStatus.IN_PROGRESS,
        workOrderStatus: updatedWo?.status || workOrder.status,
        actorId: actor.id,
        actorName: actor.name,
      });
    } catch (err) {
      this.logger.warn(`Failed to broadcast startProcess updates: ${(err as any).message}`);
    }

    return this.findOne(tenantId, actor, workOrderId);
  }

  /**
   * Compute active seconds elapsed since the latest START/RESUME segment.
   */
  private async getCurrentSegmentElapsedSeconds(
    processId: string,
    startedAt: Date | null,
    now: Date,
  ): Promise<number> {
    const lastRunLog = await this.prisma.processActivityLog.findFirst({
      where: {
        workOrderProcessId: processId,
        action: { in: ['START', 'RESUME'] },
      },
      orderBy: { timestamp: 'desc' },
      select: { timestamp: true },
    });
    const segmentStart = lastRunLog?.timestamp || startedAt || now;
    return Math.max(
      0,
      Math.floor((now.getTime() - new Date(segmentStart).getTime()) / 1000),
    );
  }

  /**
   * Pause an in-progress process step
   */
  async pauseProcess(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderId: string,
    processId: string,
  ) {
    const isAdmin =
      (await this.isTenantAdminUser(actor, tenantId)) ||
      (await this.isLabAdminUser(actor, tenantId));

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      include: {
        processes: { orderBy: { sequence: 'asc' } },
      },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    const currentProcess = workOrder.processes.find((p) => p.id === processId);
    if (!currentProcess) {
      throw new NotFoundException(`Process with ID "${processId}" not found.`);
    }

    if (!isAdmin && currentProcess.technicianId !== actor.id) {
      throw new ForbiddenException('You are not assigned to this process step.');
    }

    if (currentProcess.processType === ProcessType.EXTERNAL_VERIFICATION) {
      const assignedDocId = currentProcess.doctorId || workOrder.doctorId;
      const doctorRecord = assignedDocId
        ? await this.prisma.doctor.findFirst({ where: { id: assignedDocId, tenantId } })
        : null;
      if (doctorRecord?.type === DoctorType.INTEGRATED) {
        throw new ForbiddenException(
          'External verification for an integrated doctor is managed by the assigned doctor in the Clinic module.',
        );
      }
      if (doctorRecord?.type === DoctorType.LOCAL || !doctorRecord?.type) {
        const isDefaultAdmin = await this.isBranchDefaultAdmin(actor, tenantId, workOrder.branchId);
        if (!isDefaultAdmin) {
          throw new ForbiddenException(
            'Only the default administrator of this branch can pause external verification for local doctors.',
          );
        }
      }
    }

    if (currentProcess.status !== ProcessStatus.IN_PROGRESS) {
      throw new BadRequestException('Process is not currently in progress.');
    }

    const now = new Date();
    const elapsedSeconds = await this.getCurrentSegmentElapsedSeconds(
      processId,
      currentProcess.startedAt,
      now,
    );
    const newTotalActive = currentProcess.totalActiveDuration + elapsedSeconds;

    await this.prisma.$transaction(async (tx) => {
      await tx.workOrderProcess.update({
        where: { id: processId },
        data: {
          status: ProcessStatus.PAUSED,
          lastPausedAt: now,
          pauseCount: currentProcess.pauseCount + 1,
          totalActiveDuration: newTotalActive,
        },
      });

      await tx.processActivityLog.create({
        data: {
          workOrderProcessId: processId,
          userId: actor.id,
          action: 'PAUSE',
          notes: 'Process paused',
          timestamp: now,
        },
      });
    });

    await this.auditService.log({
      tenantId,
      branchId: workOrder.branchId,
      moduleKey: 'LAB',
      userId: actor.id,
      action: 'PROCESS_PAUSE',
      resourceType: 'WORK_ORDER_PROCESS',
      resourceId: processId,
      newValues: {
        workOrderId,
        status: ProcessStatus.PAUSED,
        totalActiveDuration: newTotalActive,
      },
    });

    try {
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        status: workOrder.status,
        processId,
        processStatus: ProcessStatus.PAUSED,
        updatedAt: now.toISOString(),
      });
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:process_updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        processId,
        processName: currentProcess.processName,
        processStatus: ProcessStatus.PAUSED,
        workOrderStatus: workOrder.status,
        actorId: actor.id,
        actorName: actor.name,
      });
    } catch (err) {
      this.logger.warn(`Failed to broadcast pauseProcess updates: ${(err as any).message}`);
    }

    return this.findOne(tenantId, actor, workOrderId);
  }

  /**
   * Resume a paused process step
   */
  async resumeProcess(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderId: string,
    processId: string,
  ) {
    const isAdmin =
      (await this.isTenantAdminUser(actor, tenantId)) ||
      (await this.isLabAdminUser(actor, tenantId));

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      include: {
        processes: { orderBy: { sequence: 'asc' } },
      },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    const currentProcess = workOrder.processes.find((p) => p.id === processId);
    if (!currentProcess) {
      throw new NotFoundException(`Process with ID "${processId}" not found.`);
    }

    if (!isAdmin && currentProcess.technicianId !== actor.id) {
      throw new ForbiddenException('You are not assigned to this process step.');
    }

    if (currentProcess.processType === ProcessType.EXTERNAL_VERIFICATION) {
      const assignedDocId = currentProcess.doctorId || workOrder.doctorId;
      const doctorRecord = assignedDocId
        ? await this.prisma.doctor.findFirst({ where: { id: assignedDocId, tenantId } })
        : null;
      if (doctorRecord?.type === DoctorType.INTEGRATED) {
        throw new ForbiddenException(
          'External verification for an integrated doctor is managed by the assigned doctor in the Clinic module.',
        );
      }
      if (doctorRecord?.type === DoctorType.LOCAL || !doctorRecord?.type) {
        const isDefaultAdmin = await this.isBranchDefaultAdmin(actor, tenantId, workOrder.branchId);
        if (!isDefaultAdmin) {
          throw new ForbiddenException(
            'Only the default administrator of this branch can resume external verification for local doctors.',
          );
        }
      }
    }

    if (currentProcess.status !== ProcessStatus.PAUSED) {
      throw new BadRequestException('Process is not currently paused.');
    }

    const now = new Date();
    const pausedAt = currentProcess.lastPausedAt || currentProcess.updatedAt || now;
    const pauseDurationSeconds = Math.max(
      0,
      Math.floor((now.getTime() - new Date(pausedAt).getTime()) / 1000),
    );
    const newTotalPause = currentProcess.totalPauseDuration + pauseDurationSeconds;

    await this.prisma.$transaction(async (tx) => {
      await tx.workOrderProcess.update({
        where: { id: processId },
        data: {
          status: ProcessStatus.IN_PROGRESS,
          lastPausedAt: null,
          totalPauseDuration: newTotalPause,
        },
      });

      await tx.processActivityLog.create({
        data: {
          workOrderProcessId: processId,
          userId: actor.id,
          action: 'RESUME',
          notes: 'Process resumed by technician',
          timestamp: now,
        },
      });

      await this.syncActiveRepetitionProgress(tx, workOrderId, 'STEP_ACTIVE', now);
    });

    await this.auditService.log({
      tenantId,
      branchId: workOrder.branchId,
      moduleKey: 'LAB',
      userId: actor.id,
      action: 'PROCESS_RESUME',
      resourceType: 'WORK_ORDER_PROCESS',
      resourceId: processId,
      newValues: {
        workOrderId,
        status: ProcessStatus.IN_PROGRESS,
        totalPauseDuration: newTotalPause,
      },
    });

    try {
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        status: workOrder.status,
        processId,
        processStatus: ProcessStatus.IN_PROGRESS,
        updatedAt: now.toISOString(),
      });
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:process_updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        processId,
        processName: currentProcess.processName,
        processStatus: ProcessStatus.IN_PROGRESS,
        workOrderStatus: workOrder.status,
        actorId: actor.id,
        actorName: actor.name,
      });
    } catch (err) {
      this.logger.warn(`Failed to broadcast resumeProcess updates: ${(err as any).message}`);
    }

    return this.findOne(tenantId, actor, workOrderId);
  }

  /**
   * Complete a process step and notify subsequent technician
   */
  async completeProcess(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderId: string,
    processId: string,
  ) {
    const isAdmin =
      (await this.isTenantAdminUser(actor, tenantId)) ||
      (await this.isLabAdminUser(actor, tenantId));

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      include: {
        processes: { orderBy: { sequence: 'asc' } },
      },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    const currentProcess = workOrder.processes.find((p) => p.id === processId);
    if (!currentProcess) {
      throw new NotFoundException(`Process with ID "${processId}" not found.`);
    }

    if (!isAdmin && currentProcess.technicianId !== actor.id) {
      throw new ForbiddenException('You are not assigned to this process step.');
    }

    if (currentProcess.status === ProcessStatus.COMPLETED) {
      return this.findOne(tenantId, actor, workOrderId);
    }

    const now = new Date();
    let finalActiveDuration = currentProcess.totalActiveDuration;

    if (currentProcess.status === ProcessStatus.IN_PROGRESS) {
      const elapsedSeconds = await this.getCurrentSegmentElapsedSeconds(
        processId,
        currentProcess.startedAt,
        now,
      );
      finalActiveDuration += elapsedSeconds;
    }

    const mins = Math.floor(finalActiveDuration / 60);
    const secs = finalActiveDuration % 60;
    const durationStr =
      mins > 0
        ? `${mins} minute${mins > 1 ? 's' : ''}${secs > 0 ? ` ${secs}s` : ''}`
        : `${secs}s`;

    const wasRework = Boolean(currentProcess.reworkActive || currentProcess.reworkCount > 0);

    let autoStartedExtVerif: {
      processId: string;
      processName: string;
      doctorName: string;
    } | null = null;

    let integratedExtVerifToNotify: {
      processId: string;
      processName: string;
      doctorRecord: {
        id: string;
        name: string;
        email: string | null;
        type: DoctorType;
        externalId: string | null;
        clinicId: string | null;
      };
    } | null = null;

    await this.prisma.$transaction(async (tx) => {
      await tx.workOrderProcess.update({
        where: { id: processId },
        data: {
          status: ProcessStatus.COMPLETED,
          endedAt: now,
          lastPausedAt: null,
          totalActiveDuration: finalActiveDuration,
          reworkActive: false,
          repetitionActive: false,
        },
      });

      await tx.processActivityLog.create({
        data: {
          workOrderProcessId: processId,
          userId: actor.id,
          action: 'COMPLETE',
          notes: `Process completed. Active time: ${durationStr}.`,
          timestamp: now,
        },
      });

      const remainingIncomplete = workOrder.processes.filter(
        (p) => p.id !== processId && p.status !== ProcessStatus.COMPLETED,
      );

      if (remainingIncomplete.length === 0) {
        await tx.workOrder.update({
          where: { id: workOrderId },
          data: { status: WorkOrderStatus.COMPLETED, repetitionActive: false },
        });
        await syncWorkOrderFinancials(tx, workOrderId, { completedAt: now });
        await this.syncActiveRepetitionProgress(tx, workOrderId, 'ALL_STEPS_COMPLETED', now);
      } else {
        await this.syncActiveRepetitionProgress(tx, workOrderId, 'STEP_ACTIVE', now);
        // Find the next incomplete step in sequence
        const sortedProcs = [...workOrder.processes].sort((a, b) => a.sequence - b.sequence);
        const nextIncomplete = sortedProcs.find(
          (p) => p.sequence > currentProcess.sequence && p.id !== processId && p.status !== ProcessStatus.COMPLETED,
        );

        if (nextIncomplete) {
          const isNextVerification =
            nextIncomplete.isVerification ||
            nextIncomplete.processType === ProcessType.INTERNAL_VERIFICATION ||
            nextIncomplete.processType === ProcessType.EXTERNAL_VERIFICATION;

          if (isNextVerification) {
            // Set WO status to verification status (Work Order status remains EXTERNAL_VERIFICATION or INTERNAL_VERIFICATION)
            const verificationStatus =
              nextIncomplete.processType === ProcessType.EXTERNAL_VERIFICATION
                ? WorkOrderStatus.EXTERNAL_VERIFICATION
                : WorkOrderStatus.INTERNAL_VERIFICATION;
            await tx.workOrder.update({
              where: { id: workOrderId },
              data: { status: verificationStatus },
            });

            // Special handling for EXTERNAL_VERIFICATION: Local Doctor auto-start vs Integrated Doctor
            if (nextIncomplete.processType === ProcessType.EXTERNAL_VERIFICATION) {
              const assignedDocId = nextIncomplete.doctorId || workOrder.doctorId;
              const doctorRecord = assignedDocId
                ? await tx.doctor.findFirst({ where: { id: assignedDocId, tenantId } })
                : null;

              if (doctorRecord?.type === DoctorType.LOCAL || !doctorRecord?.type) {
                // Local Doctor: Process step status changes to IN_PROGRESS automatically; time audit recorded
                await tx.workOrderProcess.update({
                  where: { id: nextIncomplete.id },
                  data: {
                    status: ProcessStatus.IN_PROGRESS,
                    startedAt: now,
                    lastPausedAt: null,
                    totalActiveDuration: 0,
                  },
                });

                await tx.processActivityLog.create({
                  data: {
                    workOrderProcessId: nextIncomplete.id,
                    userId: actor.id,
                    action: 'START',
                    notes: `External verification auto-started for local doctor: ${doctorRecord?.name || 'Assigned Doctor'}.`,
                    timestamp: now,
                  },
                });

                autoStartedExtVerif = {
                  processId: nextIncomplete.id,
                  processName: nextIncomplete.processName,
                  doctorName: doctorRecord?.name || 'Assigned Doctor',
                };
              } else if (doctorRecord?.type === DoctorType.INTEGRATED) {
                integratedExtVerifToNotify = {
                  processId: nextIncomplete.id,
                  processName: nextIncomplete.processName,
                  doctorRecord: {
                    id: doctorRecord.id,
                    name: doctorRecord.name,
                    email: doctorRecord.email,
                    type: doctorRecord.type,
                    externalId: doctorRecord.externalId,
                    clinicId: doctorRecord.clinicId,
                  },
                };
                this.logger.log(
                  `External verification step ${nextIncomplete.id} on WO ${workOrder.folioNumber} assigned to integrated doctor ${doctorRecord.name} (${doctorRecord.id}). Dispatching clinic notification.`,
                );
              }
            }
          } else if (
            workOrder.status !== WorkOrderStatus.IN_PROGRESS
          ) {
            await tx.workOrder.update({
              where: { id: workOrderId },
              data: { status: WorkOrderStatus.IN_PROGRESS },
            });
          }
        }
      }
    });

    // Notify External Integrated Doctor when External Verification stage is reached
    if (integratedExtVerifToNotify) {
      await this.notifyIntegratedDoctorForExternalVerification(
        workOrder,
        {
          id: integratedExtVerifToNotify.processId,
          processName: integratedExtVerifToNotify.processName,
          doctorId: integratedExtVerifToNotify.doctorRecord.id,
        },
        integratedExtVerifToNotify.doctorRecord,
      );
    }

    // Auto-start audit and notification for local doctor external verification
    if (autoStartedExtVerif) {
      await this.auditService.log({
        tenantId,
        branchId: workOrder.branchId,
        moduleKey: 'LAB',
        userId: actor.id,
        action: 'PROCESS_AUTO_START',
        resourceType: 'WORK_ORDER_PROCESS',
        resourceId: autoStartedExtVerif.processId,
        newValues: {
          workOrderId,
          status: ProcessStatus.IN_PROGRESS,
          doctorName: autoStartedExtVerif.doctorName,
          doctorType: 'LOCAL',
        },
      });

      const defaultAdmin = await this.findBranchDefaultAdmin(tenantId, workOrder.branchId);
      if (defaultAdmin) {
        try {
          await this.notificationsService.create({
            tenantId,
            userId: defaultAdmin.id,
            moduleKey: 'LAB',
            type: 'WORK_ORDER',
            title: 'External Verification Auto-Started',
            body: `Work Order "${workOrder.folioNumber}" has automatically started external verification for local Dr. "${autoStartedExtVerif.doctorName}". Timer is running.`,
            data: {
              workOrderId: workOrder.id,
              folioNumber: workOrder.folioNumber,
              processId: autoStartedExtVerif.processId,
            },
          });
        } catch (err) {
          this.logger.warn(`Failed to dispatch auto-start notification to default admin: ${(err as any).message}`);
        }
      }
    }

    // Notify subsequent technician/evaluator if exists
    const sortedProcs = [...workOrder.processes].sort((a, b) => a.sequence - b.sequence);
    const remainingIncomplete = sortedProcs.filter(
      (p) => p.id !== processId && p.status !== ProcessStatus.COMPLETED,
    );
    const nextProcess = sortedProcs.find(
      (p) => p.sequence > currentProcess.sequence && p.id !== processId && p.status !== ProcessStatus.COMPLETED,
    );

    if (nextProcess && nextProcess.technicianId) {
      const isNextVerification =
        nextProcess.isVerification ||
        nextProcess.processType === ProcessType.INTERNAL_VERIFICATION ||
        nextProcess.processType === ProcessType.EXTERNAL_VERIFICATION;

      try {
        await this.notificationsService.create({
          tenantId,
          userId: nextProcess.technicianId,
          moduleKey: 'LAB',
          type: 'WORK_ORDER',
          title: isNextVerification
            ? (wasRework ? 'Rework Completed - Verification Ready' : 'Verification Ready')
            : 'Process Ready to Start',
          body: isNextVerification
            ? (wasRework
                ? `Rework for step "${currentProcess.processName}" completed on Work Order "${workOrder.folioNumber}". Verification "${nextProcess.processName}" is now ready to restart.`
                : `Previous step "${currentProcess.processName}" completed. Verification "${nextProcess.processName}" is now ready on Work Order "${workOrder.folioNumber}".`)
            : `Previous step "${currentProcess.processName}" completed. You can now start "${nextProcess.processName}" on Work Order "${workOrder.folioNumber}".`,
          data: {
            templateKey: isNextVerification
              ? (wasRework ? 'REWORK_COMPLETED_VERIFICATION_READY' : 'VERIFICATION_READY')
              : 'PROCESS_READY',
            workOrderId: workOrder.id,
            folioNumber: workOrder.folioNumber,
            processId: nextProcess.id,
            prevProcess: currentProcess.processName,
            nextProcess: nextProcess.processName,
          },
        });
        this.notificationsGateway.sendToUser(nextProcess.technicianId, 'work_order:assigned', {
          workOrderId: workOrder.id,
          folioNumber: workOrder.folioNumber,
        });
      } catch (err) {
        this.logger.warn(
          `Failed to dispatch next process notification to technician ${nextProcess.technicianId}: ${(err as any).message}`,
        );
      }
    }

    // Notify Lab Administrators if next step is verification (except External Verification waiting for an Integrated Doctor first)
    const nextIncompleteProcess = sortedProcs.find(
      (p) => p.sequence > currentProcess.sequence && p.id !== processId && p.status !== ProcessStatus.COMPLETED,
    );
    if (
      nextIncompleteProcess &&
      !integratedExtVerifToNotify &&
      (nextIncompleteProcess.isVerification ||
        nextIncompleteProcess.processType === ProcessType.INTERNAL_VERIFICATION ||
        nextIncompleteProcess.processType === ProcessType.EXTERNAL_VERIFICATION)
    ) {
      try {
        const adminRoles = await this.prisma.userRole.findMany({
          where: {
            tenantId,
            role: { slug: 'lab-admin' },
            OR: [{ branchId: workOrder.branchId }, { branchId: null }],
          },
          select: { userId: true },
        });
        for (const admin of adminRoles) {
          await this.notificationsService.create({
            tenantId,
            userId: admin.userId,
            moduleKey: 'LAB',
            type: 'WORK_ORDER',
            title: wasRework ? 'Rework Completed - Verification Ready' : 'Verification Ready',
            body: wasRework
              ? `Technician ${actor.name || 'Staff'} completed rework on step "${currentProcess.processName}". Verification step "${nextIncompleteProcess.processName}" on Work Order "${workOrder.folioNumber}" is now ready to restart.`
              : `Technician ${actor.name || 'Staff'} completed step "${currentProcess.processName}". Verification step "${nextIncompleteProcess.processName}" on Work Order "${workOrder.folioNumber}" is now ready for review.`,
            data: {
              templateKey: wasRework ? 'REWORK_COMPLETED_VERIFICATION_READY' : 'VERIFICATION_READY',
              workOrderId: workOrder.id,
              folioNumber: workOrder.folioNumber,
              processName: currentProcess.processName,
              nextProcessName: nextIncompleteProcess.processName,
              actorName: actor.name || 'Staff',
            },
          });
        }
      } catch (err) {
        this.logger.warn(`Failed to dispatch verification ready notification to admins: ${(err as any).message}`);
      }
    }

    // Notify Lab Admins if all steps are completed
    if (remainingIncomplete.length === 0) {
      try {
        const adminRoles = await this.prisma.userRole.findMany({
          where: {
            tenantId,
            role: { slug: 'lab-admin' },
            OR: [{ branchId: workOrder.branchId }, { branchId: null }],
          },
          select: { userId: true },
        });
        for (const admin of adminRoles) {
          await this.notificationsService.create({
            tenantId,
            userId: admin.userId,
            moduleKey: 'LAB',
            type: 'WORK_ORDER',
            title: 'Work Order Completed',
            body: `All process steps on Work Order "${workOrder.folioNumber}" have been completed by technician ${actor.name || 'Staff'}.`,
            data: {
              templateKey: 'WORK_ORDER_COMPLETED',
              workOrderId: workOrder.id,
              folioNumber: workOrder.folioNumber,
              actorName: actor.name || 'Staff',
            },
          });
        }
      } catch (err) {
        this.logger.warn(`Failed to dispatch work order completion notification to admins: ${(err as any).message}`);
      }
    }

    await this.auditService.log({
      tenantId,
      branchId: workOrder.branchId,
      moduleKey: 'LAB',
      userId: actor.id,
      action: 'PROCESS_COMPLETE',
      resourceType: 'WORK_ORDER_PROCESS',
      resourceId: processId,
      newValues: {
        workOrderId,
        status: ProcessStatus.COMPLETED,
        totalActiveDuration: finalActiveDuration,
      },
    });

    const finalWo = await this.prisma.workOrder.findUnique({
      where: { id: workOrderId },
      select: { status: true },
    });

    try {
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        status: finalWo?.status || workOrder.status,
        processId,
        processStatus: ProcessStatus.COMPLETED,
        updatedAt: now.toISOString(),
      });
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:process_updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        processId,
        processName: currentProcess.processName,
        processStatus: ProcessStatus.COMPLETED,
        workOrderStatus: finalWo?.status || workOrder.status,
        actorId: actor.id,
        actorName: actor.name,
      });
    } catch (err) {
      this.logger.warn(`Failed to broadcast completeProcess updates: ${(err as any).message}`);
    }

    return this.findOne(tenantId, actor, workOrderId);
  }

  // ─── Lab Admin Dashboard ───────────────────────────────────

  /**
   * Get Lab Admin Dashboard: KPIs, Priority Tasks (Production & Verification Alerts),
   * Technician Activity & Involvement, and Repetition Work Orders (WO)
   */
  async getLabAdminDashboard(tenantId: string, actor: AuthenticatedUser) {
    const isAdmin =
      (await this.isTenantAdminUser(actor, tenantId)) ||
      (await this.isLabAdminUser(actor, tenantId));

    if (!isAdmin) {
      throw new ForbiddenException('Only Lab Administrators can access this dashboard.');
    }

    const branchId = await this.resolveLabAdminBranch(actor, tenantId).catch(() => undefined);
    const isDefaultAdmin = branchId ? await this.isBranchDefaultAdmin(actor, tenantId, branchId) : true;

    const branchInfo = branchId
      ? await this.prisma.branch.findUnique({
          where: { id: branchId },
          select: { id: true, name: true, code: true },
        })
      : await this.prisma.branch.findFirst({
          where: { tenantId, moduleKey: 'LAB', status: 'ACTIVE' },
          select: { id: true, name: true, code: true },
        });

    const baseWhere: any = {
      tenantId,
      status: { notIn: [WorkOrderStatus.COMPLETED, WorkOrderStatus.CANCELLED] },
    };
    if (branchId) baseWhere.branchId = branchId;

    // Fetch all active work orders with processes & doctor phone
    const activeOrders = await this.prisma.workOrder.findMany({
      where: baseWhere,
      include: {
        doctor: { select: { id: true, name: true, type: true, clinicName: true, phone: true } },
        prosthesisType: { select: { id: true, name: true } },
        processes: {
          orderBy: { sequence: 'asc' },
          include: {
            technician: { select: { id: true, name: true } },
            doctor: { select: { id: true, name: true, type: true } },
            externalCompletedBy: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Completed today & all-time completed (tenant timezone)
    const todayStart = startOfDayInTz(new Date(), DEFAULT_TIMEZONE);
    const todayEnd = endOfDayInTz(new Date(), DEFAULT_TIMEZONE);

    const [completedToday, allTimeCompleted, techStepsCompletedToday] = await Promise.all([
      this.prisma.workOrder.count({
        where: {
          tenantId,
          ...(branchId ? { branchId } : {}),
          status: WorkOrderStatus.COMPLETED,
          updatedAt: { gte: todayStart, lte: todayEnd },
        },
      }),
      this.prisma.workOrder.count({
        where: {
          tenantId,
          ...(branchId ? { branchId } : {}),
          status: WorkOrderStatus.COMPLETED,
        },
      }),
      this.prisma.processActivityLog.count({
        where: {
          action: 'COMPLETE',
          timestamp: { gte: todayStart, lte: todayEnd },
          workOrderProcess: {
            processType: ProcessType.PRODUCTION,
            isVerification: false,
            workOrder: {
              tenantId,
              ...(branchId ? { branchId } : {}),
              status: { not: WorkOrderStatus.CANCELLED },
            },
          },
        },
      }),
    ]);

    // Categorize KPI breakdowns, Production Tasks, and Verification Alerts
    const pendingVerificationAlerts: any[] = [];
    const myProductionTasks: any[] = [];

    let inProductionOrdersCount = 0;
    let assignedOrdersCount = 0;
    let createdOrdersCount = 0;

    let pendingVerificationsCount = 0;
    let pendingInternalVerifications = 0;
    let pendingExternalVerifications = 0;

    let pendingTechSteps = 0;
    let pendingTechStepsAssigned = 0;
    let pendingTechStepsUnassigned = 0;

    for (const wo of activeOrders) {
      if (wo.status === WorkOrderStatus.IN_PROGRESS) inProductionOrdersCount++;
      else if (wo.status === WorkOrderStatus.ASSIGNED) assignedOrdersCount++;
      else if (wo.status === WorkOrderStatus.CREATED) createdOrdersCount++;

      const sortedProcs = [...wo.processes].sort((a, b) => a.sequence - b.sequence);

      // Check for production steps assigned to the logged-in admin
      for (const p of sortedProcs) {
        if (
          p.processType === ProcessType.PRODUCTION &&
          !p.isVerification &&
          p.technicianId === actor.id &&
          p.status !== ProcessStatus.COMPLETED &&
          p.status !== ProcessStatus.CANCELLED
        ) {
          const isReadyToStart = sortedProcs
            .filter((prev) => prev.sequence < p.sequence)
            .every((prev) => prev.status === ProcessStatus.COMPLETED);

          myProductionTasks.push({
            workOrderId: wo.id,
            folioNumber: wo.folioNumber,
            boxNumber: wo.boxNumber || null,
            patient: wo.patient || null,
            doctorName: wo.doctor?.name || null,
            doctorPhone: wo.doctor?.phone || null,
            clinicName: wo.doctor?.clinicName || null,
            prosthesisName: wo.prosthesisType?.name || null,
            qrToken: wo.qrToken || null,
            processId: p.id,
            processName: p.processName,
            sequence: p.sequence + 1,
            totalSteps: sortedProcs.length,
            status: p.status,
            isReadyToStart,
            reworkActive: Boolean(p.reworkActive),
            reworkCount: p.reworkCount || 0,
            repetitionActive: Boolean(p.repetitionActive || wo.repetitionActive),
            repetitionCount: Math.max(p.repetitionCount || 0, wo.repetitionCount || 0),
            startedAt: p.startedAt,
            totalActiveDuration: p.totalActiveDuration,
            deliveryDate: wo.deliveryDate,
            color: wo.color,
            createdAt: wo.createdAt,
            updatedAt: p.updatedAt || wo.updatedAt,
          });
        }
      }

      // Count pending tech steps (production NOT_STARTED)
      for (const p of sortedProcs) {
        if (
          p.status === ProcessStatus.NOT_STARTED &&
          p.processType === ProcessType.PRODUCTION &&
          !p.isVerification
        ) {
          pendingTechSteps++;
          if (p.technicianId) pendingTechStepsAssigned++;
          else pendingTechStepsUnassigned++;
        }
      }

      // Find the current active/ready step (first non-COMPLETED)
      const currentStep = sortedProcs.find((p) => p.status !== ProcessStatus.COMPLETED);
      if (!currentStep) continue;

      const isCurrentVerification =
        currentStep.isVerification ||
        currentStep.processType === ProcessType.INTERNAL_VERIFICATION ||
        currentStep.processType === ProcessType.EXTERNAL_VERIFICATION;

      const priorAllCompleted = sortedProcs
        .filter((p) => p.sequence < currentStep.sequence)
        .every((p) => p.status === ProcessStatus.COMPLETED);

      if (isCurrentVerification && priorAllCompleted) {
        pendingVerificationsCount++;

        const isExtVerif = currentStep.processType === ProcessType.EXTERNAL_VERIFICATION;
        if (isExtVerif) pendingExternalVerifications++;
        else pendingInternalVerifications++;

        const assignedDoc = currentStep.doctor || wo.doctor;
        const docType = assignedDoc?.type || 'LOCAL';
        const hasDoctorCompleted = Boolean(currentStep.externalCompletedAt);

        // Keep NOT_STARTED, IN_PROGRESS, PAUSED, and doctor-submitted FAILED integrated external verifications visible
        // so starting, pausing, or submitting failure never removes them from Priority Tasks & Alerts.
        if (
          currentStep.status === ProcessStatus.NOT_STARTED ||
          currentStep.status === ProcessStatus.IN_PROGRESS ||
          currentStep.status === ProcessStatus.PAUSED ||
          (isExtVerif && docType === 'INTEGRATED' && currentStep.status === ProcessStatus.FAILED && hasDoctorCompleted)
        ) {
          pendingVerificationAlerts.push({
            workOrderId: wo.id,
            folioNumber: wo.folioNumber,
            boxNumber: wo.boxNumber || null,
            patient: wo.patient,
            processId: currentStep.id,
            processName: currentStep.processName,
            processType: currentStep.processType,
            isVerification: currentStep.isVerification,
            sequence: currentStep.sequence + 1,
            totalSteps: sortedProcs.length,
            evaluatorId: isExtVerif ? (assignedDoc?.id || null) : currentStep.technicianId,
            evaluatorName: isExtVerif
              ? (assignedDoc?.name || 'Assigned Doctor')
              : (currentStep.technician?.name || null),
            doctorName: wo.doctor?.name || null,
            doctorPhone: wo.doctor?.phone || null,
            doctorType: docType,
            clinicName: wo.doctor?.clinicName || null,
            prosthesisName: wo.prosthesisType?.name || null,
            qrToken: wo.qrToken || null,
            status: currentStep.status,
            repetitionActive: Boolean(wo.repetitionActive),
            repetitionCount: wo.repetitionCount || 0,
            startedAt: currentStep.startedAt,
            totalActiveDuration: currentStep.totalActiveDuration,
            externalResult: currentStep.externalResult || null,
            externalNotes: currentStep.externalNotes || null,
            externalCompletedAt: currentStep.externalCompletedAt || null,
            externalCompletedByName: (currentStep as any).externalCompletedBy?.name || null,
            awaitingExternalDoctor: isExtVerif && docType === 'INTEGRATED' && !hasDoctorCompleted,
            deliveryDate: wo.deliveryDate,
            createdAt: wo.createdAt,
            updatedAt: currentStep.updatedAt || wo.updatedAt,
          });
        }
      }
    }

    // Sort production tasks: IN_PROGRESS -> PAUSED -> NOT_STARTED & ready -> waiting; newest updated first within tier
    myProductionTasks.sort((a, b) => {
      const getPriority = (status: string, ready: boolean) => {
        if (status === ProcessStatus.IN_PROGRESS) return 1;
        if (status === ProcessStatus.PAUSED) return 2;
        if (status === ProcessStatus.NOT_STARTED && ready) return 3;
        return 4;
      };
      const pDiff = getPriority(a.status, a.isReadyToStart) - getPriority(b.status, b.isReadyToStart);
      if (pDiff !== 0) return pDiff;
      return new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime();
    });

    // Sort verification alerts: External Doctor completions waiting admin approval -> IN_PROGRESS -> PAUSED -> NOT_STARTED
    pendingVerificationAlerts.sort((a, b) => {
      const getPriority = (item: any) => {
        if (item.externalCompletedAt) return 0;
        if (item.status === ProcessStatus.IN_PROGRESS) return 1;
        if (item.status === ProcessStatus.PAUSED) return 2;
        return 3;
      };
      const pDiff = getPriority(a) - getPriority(b);
      if (pDiff !== 0) return pDiff;
      return new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime();
    });

    // ─── Technician Activity & Involvement ───
    const [branchTechRoles, todayCompleteLogs, branchProdProcesses, branchRepetitions] =
      await Promise.all([
        this.prisma.userRole.findMany({
          where: {
            tenantId,
            role: { slug: 'lab-technician' },
            ...(branchId
              ? {
                  OR: [
                    { branchId },
                    { branchId: null, user: { userBranches: { some: { branchId } } } },
                  ],
                }
              : {}),
            user: {
              status: UserStatus.ACTIVE,
              memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
            },
          },
          include: {
            user: { select: { id: true, name: true, email: true } },
          },
        }),
        this.prisma.processActivityLog.findMany({
          where: {
            action: 'COMPLETE',
            timestamp: { gte: todayStart, lte: todayEnd },
            workOrderProcess: {
              processType: ProcessType.PRODUCTION,
              isVerification: false,
              workOrder: {
                tenantId,
                ...(branchId ? { branchId } : {}),
                status: { not: WorkOrderStatus.CANCELLED },
              },
            },
          },
          select: {
            userId: true,
            workOrderProcess: { select: { technicianId: true } },
          },
        }),
        this.prisma.workOrderProcess.findMany({
          where: {
            processType: ProcessType.PRODUCTION,
            isVerification: false,
            technicianId: { not: null },
            workOrder: {
              tenantId,
              ...(branchId ? { branchId } : {}),
              status: { not: WorkOrderStatus.CANCELLED },
            },
          },
          select: {
            technicianId: true,
            status: true,
            reworkCount: true,
            priorCompletedCount: true,
            workOrder: { select: { status: true } },
          },
        }),
        this.prisma.workOrderRepetition.findMany({
          where: {
            status: { not: 'Superseded' },
            workOrder: {
              tenantId,
              ...(branchId ? { branchId } : {}),
              status: { not: WorkOrderStatus.CANCELLED },
            },
          },
          select: {
            id: true,
            workOrderId: true,
            responsibleTechnicianId: true,
            step1TechnicianId: true,
            affectedTechnicianIds: true,
          },
        }),
      ]);

    const techMap = new Map<
      string,
      {
        technicianId: string;
        name: string;
        email: string;
        completedToday: number;
        allTimeCompleted: number;
        reworksCount: number;
        repetitionsCount: number;
        activeAssignedCount: number;
      }
    >();

    for (const tr of branchTechRoles) {
      if (tr.user && !techMap.has(tr.user.id)) {
        techMap.set(tr.user.id, {
          technicianId: tr.user.id,
          name: tr.user.name,
          email: tr.user.email,
          completedToday: 0,
          allTimeCompleted: 0,
          reworksCount: 0,
          repetitionsCount: 0,
          activeAssignedCount: 0,
        });
      }
    }

    for (const log of todayCompleteLogs) {
      const targetTechId = log.workOrderProcess?.technicianId || log.userId;
      if (targetTechId && techMap.has(targetTechId)) {
        techMap.get(targetTechId)!.completedToday += 1;
      }
    }

    for (const proc of branchProdProcesses) {
      if (!proc.technicianId || !techMap.has(proc.technicianId)) continue;
      const entry = techMap.get(proc.technicianId)!;
      entry.allTimeCompleted +=
        (proc.priorCompletedCount || 0) + (proc.status === ProcessStatus.COMPLETED ? 1 : 0);
      entry.reworksCount += proc.reworkCount || 0;
      if (
        proc.status !== ProcessStatus.COMPLETED &&
        proc.status !== ProcessStatus.CANCELLED &&
        proc.workOrder?.status !== WorkOrderStatus.COMPLETED &&
        proc.workOrder?.status !== WorkOrderStatus.CANCELLED
      ) {
        entry.activeAssignedCount += 1;
      }
    }

    const repWorkOrderIdsWithRows = new Set<string>();
    for (const rep of branchRepetitions) {
      repWorkOrderIdsWithRows.add(rep.workOrderId);
      const creditedTechId = rep.responsibleTechnicianId || rep.step1TechnicianId;
      if (creditedTechId && techMap.has(creditedTechId)) {
        techMap.get(creditedTechId)!.repetitionsCount += 1;
      } else if (Array.isArray(rep.affectedTechnicianIds) && rep.affectedTechnicianIds.length > 0) {
        const firstMatching = rep.affectedTechnicianIds.find((id) => techMap.has(id));
        if (firstMatching) {
          techMap.get(firstMatching)!.repetitionsCount += 1;
        }
      }
    }

    // Legacy fallback: work orders with repetitionCount > 0 without WorkOrderRepetition rows
    for (const wo of activeOrders) {
      if ((wo.repetitionCount || 0) > 0 && !repWorkOrderIdsWithRows.has(wo.id)) {
        const sortedProcs = [...wo.processes].sort((a, b) => a.sequence - b.sequence);
        const step1TechId = sortedProcs[0]?.technicianId;
        if (step1TechId && techMap.has(step1TechId)) {
          techMap.get(step1TechId)!.repetitionsCount += wo.repetitionCount || 1;
        }
      }
    }

    const technicianActivity = Array.from(techMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );

    // ─── Repetition Work Orders (WO) ───
    const openRepetitions = await this.prisma.workOrderRepetition.findMany({
      where: {
        status: { in: ['Not Started', 'In Progress'] },
        workOrder: {
          tenantId,
          ...(branchId ? { branchId } : {}),
          repetitionActive: true,
          status: { not: WorkOrderStatus.CANCELLED },
        },
      },
      include: {
        initiatedBy: { select: { id: true, name: true } },
        step1Technician: { select: { id: true, name: true } },
        responsibleTechnician: { select: { id: true, name: true } },
        workOrder: {
          select: {
            id: true,
            folioNumber: true,
            patient: true,
            repetitionCount: true,
            processes: {
              orderBy: { sequence: 'asc' },
              select: {
                id: true,
                processName: true,
                processType: true,
                sequence: true,
                technicianId: true,
                technician: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
      orderBy: { initiatedAt: 'desc' },
    });

    const openRepWoIdSet = new Set<string>();
    const repetitionWorkOrders: any[] = openRepetitions.map((rep) => {
      openRepWoIdSet.add(rep.workOrderId);
      const storedSteps = Array.isArray(rep.resetSteps) ? (rep.resetSteps as any[]) : [];
      let resetSteps = storedSteps;
      if (resetSteps.length === 0 && Array.isArray(rep.workOrder?.processes)) {
        const procs = rep.workOrder.processes;
        const trigProc = rep.triggeringProcessId
          ? procs.find((p) => p.id === rep.triggeringProcessId)
          : undefined;
        const filtered = trigProc
          ? procs.filter((p) => p.sequence <= trigProc.sequence)
          : procs;
        resetSteps = filtered.map((p) => ({
          processId: p.id,
          processName: p.processName,
          sequence: p.sequence + 1,
          technicianId: p.technicianId,
          technicianName: p.technician?.name || null,
          processType: p.processType,
        }));
      }

      return {
        id: rep.id,
        workOrderId: rep.workOrderId,
        folioNumber: rep.workOrder?.folioNumber || '',
        patient: rep.workOrder?.patient || null,
        cycleNumber: rep.cycleNumber,
        status: rep.status,
        repetitionScope: rep.repetitionScope || 'WORK_ORDER',
        triggeredById: rep.initiatedById || null,
        triggeredByName: rep.initiatedBy?.name || 'Admin',
        triggeredAt: rep.initiatedAt ? new Date(rep.initiatedAt).toISOString() : new Date().toISOString(),
        triggeringStage: rep.triggeringStage,
        responsibleTechnicianId: rep.responsibleTechnicianId || rep.step1TechnicianId || null,
        responsibleTechnicianName:
          rep.responsibleTechnician?.name || rep.step1Technician?.name || null,
        step1ProcessName: rep.step1ProcessName || resetSteps[0]?.processName || null,
        step1TechnicianId: rep.step1TechnicianId || null,
        step1TechnicianName: rep.step1Technician?.name || null,
        resetSteps,
        notes: rep.notes || null,
      };
    });

    // Legacy fallback if any active order has repetitionActive = true without an open WorkOrderRepetition row
    for (const wo of activeOrders) {
      if (wo.repetitionActive && !openRepWoIdSet.has(wo.id)) {
        const sortedProcs = [...wo.processes].sort((a, b) => a.sequence - b.sequence);
        repetitionWorkOrders.push({
          id: `legacy-${wo.id}`,
          workOrderId: wo.id,
          folioNumber: wo.folioNumber,
          patient: wo.patient || null,
          cycleNumber: wo.repetitionCount || 1,
          status: 'In Progress',
          repetitionScope: 'WORK_ORDER',
          triggeredById: null,
          triggeredByName: 'Admin',
          triggeredAt: wo.updatedAt ? new Date(wo.updatedAt).toISOString() : new Date().toISOString(),
          triggeringStage: 'Verification',
          responsibleTechnicianId: sortedProcs[0]?.technicianId || null,
          responsibleTechnicianName: sortedProcs[0]?.technician?.name || null,
          step1ProcessName: sortedProcs[0]?.processName || null,
          step1TechnicianId: sortedProcs[0]?.technicianId || null,
          step1TechnicianName: sortedProcs[0]?.technician?.name || null,
          resetSteps: sortedProcs.map((p) => ({
            processId: p.id,
            processName: p.processName,
            sequence: p.sequence + 1,
            technicianId: p.technicianId,
            technicianName: p.technician?.name || null,
            processType: p.processType,
          })),
          notes: null,
        });
      }
    }

    return {
      branch: branchInfo || null,
      stats: {
        activeOrders: activeOrders.length,
        activeOrdersBreakdown: {
          inProduction: inProductionOrdersCount,
          assigned: assignedOrdersCount,
          created: createdOrdersCount,
        },
        pendingVerifications: pendingVerificationsCount,
        pendingVerificationsBreakdown: {
          internal: pendingInternalVerifications,
          external: pendingExternalVerifications,
        },
        pendingTechSteps,
        pendingTechStepsBreakdown: {
          assigned: pendingTechStepsAssigned,
          unassigned: pendingTechStepsUnassigned,
        },
        completedToday,
        completedTodayBreakdown: {
          allTimeCompleted,
          techStepsCompletedToday,
        },
        myProductionTasksCount: myProductionTasks.length,
      },
      isDefaultAdmin,
      pendingVerificationAlerts,
      myProductionTasks,
      technicianActivity,
      repetitionWorkOrders,
    };
  }

  /**
   * Get detailed technician activity, assigned orders, rework history, and repetition history
   */
  async getTechnicianActivityDetail(
    tenantId: string,
    actor: AuthenticatedUser,
    technicianId: string,
  ) {
    const isAdmin =
      (await this.isTenantAdminUser(actor, tenantId)) ||
      (await this.isLabAdminUser(actor, tenantId));

    if (!isAdmin) {
      throw new ForbiddenException('Only Lab Administrators can view technician activity details.');
    }

    const branchId = await this.resolveLabAdminBranch(actor, tenantId).catch(() => undefined);

    const technician = await this.prisma.user.findFirst({
      where: {
        id: technicianId,
        memberships: { some: { tenantId } },
      },
      select: { id: true, name: true, email: true, phone: true, status: true },
    });

    if (!technician) {
      throw new NotFoundException(`Technician with ID "${technicianId}" not found.`);
    }

    const assignedProcesses = await this.prisma.workOrderProcess.findMany({
      where: {
        technicianId,
        processType: ProcessType.PRODUCTION,
        isVerification: false,
        workOrder: {
          tenantId,
          ...(branchId ? { branchId } : {}),
          status: { not: WorkOrderStatus.CANCELLED },
        },
      },
      include: {
        workOrder: {
          select: {
            id: true,
            folioNumber: true,
            patient: true,
            status: true,
            repetitionActive: true,
            repetitionCount: true,
            createdAt: true,
            updatedAt: true,
            doctor: { select: { id: true, name: true } },
            prosthesisType: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const repetitions = await this.prisma.workOrderRepetition.findMany({
      where: {
        status: { not: 'Superseded' },
        OR: [
          { responsibleTechnicianId: technicianId },
          { step1TechnicianId: technicianId },
          { affectedTechnicianIds: { has: technicianId } },
        ],
        workOrder: {
          tenantId,
          ...(branchId ? { branchId } : {}),
          status: { not: WorkOrderStatus.CANCELLED },
        },
      },
      include: {
        initiatedBy: { select: { id: true, name: true } },
        responsibleTechnician: { select: { id: true, name: true } },
        workOrder: {
          select: { id: true, folioNumber: true, patient: true, status: true },
        },
      },
      orderBy: { initiatedAt: 'desc' },
      take: 30,
    });

    // Group distinct eligible work orders assigned to this technician (for initiating repetition)
    const workOrdersMap = new Map<string, any>();
    let totalReworks = 0;
    let allTimeCompleted = 0;

    for (const p of assignedProcesses) {
      totalReworks += p.reworkCount || 0;
      allTimeCompleted +=
        (p.priorCompletedCount || 0) + (p.status === ProcessStatus.COMPLETED ? 1 : 0);

      const wo = p.workOrder;
      if (!wo) continue;
      if (!workOrdersMap.has(wo.id)) {
        workOrdersMap.set(wo.id, {
          workOrderId: wo.id,
          folioNumber: wo.folioNumber,
          patient: wo.patient,
          workOrderStatus: wo.status,
          doctorName: wo.doctor?.name || null,
          prosthesisName: wo.prosthesisType?.name || null,
          repetitionActive: Boolean(wo.repetitionActive),
          repetitionCount: wo.repetitionCount || 0,
          steps: [],
        });
      }
      workOrdersMap.get(wo.id).steps.push({
        processId: p.id,
        processName: p.processName,
        sequence: p.sequence + 1,
        status: p.status,
        reworkCount: p.reworkCount || 0,
        reworkActive: Boolean(p.reworkActive),
        repetitionCount: p.repetitionCount || 0,
        repetitionActive: Boolean(p.repetitionActive),
      });
    }

    const creditedRepetitionsCount = repetitions.filter(
      (r) =>
        r.responsibleTechnicianId === technicianId ||
        (!r.responsibleTechnicianId && r.step1TechnicianId === technicianId),
    ).length;

    return {
      technician,
      summary: {
        allTimeCompleted,
        totalReworks,
        totalRepetitions: creditedRepetitionsCount,
        assignedWorkOrdersCount: workOrdersMap.size,
      },
      workOrders: Array.from(workOrdersMap.values()),
      repetitions: repetitions.map((r) => ({
        id: r.id,
        workOrderId: r.workOrderId,
        folioNumber: r.workOrder?.folioNumber || '',
        patient: r.workOrder?.patient || null,
        cycleNumber: r.cycleNumber,
        triggeringStage: r.triggeringStage,
        step1ProcessName: r.step1ProcessName,
        responsibleTechnicianName: r.responsibleTechnician?.name || technician.name,
        initiatedByName: r.initiatedBy?.name || 'Admin',
        initiatedAt: r.initiatedAt ? new Date(r.initiatedAt).toISOString() : null,
        status: r.status,
        repetitionScope: r.repetitionScope || 'WORK_ORDER',
        notes: r.notes || null,
      })),
    };
  }

  /**
   * Core Repetition Execution Helper (shared by evaluateVerification & initiateRepetition)
   * Preserves existing process history, durations, and assignments; tracks both WO and Technician attribution;
   * and triggers actions & notifications for the assigned restart and affected technicians.
   */
  private async executeRepetitionCycle(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrder: any,
    options: {
      scope?: 'WORK_ORDER' | 'TECHNICIAN_STEP';
      responsibleTechnicianId?: string;
      startFromProcessId?: string;
      triggeringVerificationProcess?: any;
      notes?: string;
    },
  ) {
    if (workOrder.status === WorkOrderStatus.CANCELLED) {
      throw new BadRequestException('Cannot initiate repetition on a cancelled work order.');
    }

    const now = new Date();
    const sortedProcs = [...workOrder.processes].sort((a, b) => a.sequence - b.sequence);
    if (sortedProcs.length === 0) {
      throw new BadRequestException('Cannot initiate repetition: work order has no process steps.');
    }

    const scope: 'WORK_ORDER' | 'TECHNICIAN_STEP' =
      options.scope === 'TECHNICIAN_STEP' ? 'TECHNICIAN_STEP' : 'WORK_ORDER';
    const trigVerif = options.triggeringVerificationProcess || null;

    if (trigVerif) {
      if (trigVerif.status === ProcessStatus.COMPLETED) {
        throw new BadRequestException('This verification step has already been completed.');
      }
      const priorIncomplete = sortedProcs.find(
        (p) => p.sequence < trigVerif.sequence && p.status !== ProcessStatus.COMPLETED,
      );
      if (priorIncomplete) {
        throw new BadRequestException(
          `Cannot initiate repetition from "${trigVerif.processName}" while prior step "${priorIncomplete.processName}" is not completed.`,
        );
      }
    }

    // Determine end boundary sequence for reset
    let resetEndSeq: number;
    if (trigVerif) {
      resetEndSeq = trigVerif.sequence;
    } else if (workOrder.status === WorkOrderStatus.COMPLETED) {
      resetEndSeq = sortedProcs[sortedProcs.length - 1].sequence;
    } else {
      const activeOrDoneProcs = sortedProcs.filter(
        (p) => p.status !== ProcessStatus.NOT_STARTED,
      );
      if (activeOrDoneProcs.length === 0) {
        throw new BadRequestException(
          'Cannot initiate repetition before any process step has started or completed.',
        );
      }
      resetEndSeq = activeOrDoneProcs[activeOrDoneProcs.length - 1].sequence;
    }

    // Determine start boundary sequence for reset
    let startProc = sortedProcs[0];
    if (scope === 'TECHNICIAN_STEP') {
      if (options.startFromProcessId) {
        const explicitStart = sortedProcs.find((p) => p.id === options.startFromProcessId);
        if (!explicitStart) {
          throw new NotFoundException(
            `Start process step "${options.startFromProcessId}" not found in this Work Order.`,
          );
        }
        if (explicitStart.sequence > resetEndSeq) {
          throw new BadRequestException(
            `Cannot restart from "${explicitStart.processName}" because it occurs after the active/triggering stage.`,
          );
        }
        if (explicitStart.processType === ProcessType.EXTERNAL_VERIFICATION) {
          throw new BadRequestException(
            'Cannot target an External Verification step as the repetition restart step.',
          );
        }
        startProc = explicitStart;
      } else if (options.responsibleTechnicianId) {
        const techStep =
          sortedProcs.find(
            (p) =>
              p.sequence <= resetEndSeq &&
              p.processType === ProcessType.PRODUCTION &&
              !p.isVerification &&
              p.technicianId === options.responsibleTechnicianId &&
              p.status !== ProcessStatus.NOT_STARTED,
          ) ||
          sortedProcs.find(
            (p) =>
              p.sequence <= resetEndSeq &&
              p.processType === ProcessType.PRODUCTION &&
              !p.isVerification &&
              p.technicianId === options.responsibleTechnicianId,
          );
        if (!techStep) {
          throw new BadRequestException(
            'Selected technician has no eligible production step in this Work Order up to the current stage.',
          );
        }
        startProc = techStep;
      } else {
        throw new BadRequestException(
          'Please select a technician or starting step for technician-scoped repetition.',
        );
      }
    }

    const stepsToReset = sortedProcs.filter(
      (p) => p.sequence >= startProc.sequence && p.sequence <= resetEndSeq,
    );
    if (stepsToReset.length === 0) {
      throw new BadRequestException('No eligible process steps found to reset for repetition.');
    }

    const defaultAdmin = await this.findBranchDefaultAdmin(tenantId, workOrder.branchId);
    const resetAssigneeByProcessId = new Map<string, string | null>();
    const newRepetitionCount = (workOrder.repetitionCount || 0) + 1;
    const repNote = options.notes?.trim() || '';
    const triggeringStageName = trigVerif
      ? trigVerif.processName
      : workOrder.status === WorkOrderStatus.COMPLETED
      ? 'Completed Order Review'
      : 'Admin Direct Review';

    // Resolve responsible technician (explicit -> start step tech -> last reset production tech)
    const lastResetProdStep = [...stepsToReset]
      .reverse()
      .find((p) => p.processType === ProcessType.PRODUCTION && !p.isVerification);
    let candidateResponsibleTechId: string | null =
      options.responsibleTechnicianId ||
      (scope === 'TECHNICIAN_STEP'
        ? startProc.technicianId
        : lastResetProdStep?.technicianId || startProc.technicianId) ||
      null;

    if (candidateResponsibleTechId) {
      const resolvedResp = await this.resolveActiveFallbackAssignee(
        this.prisma,
        tenantId,
        workOrder.branchId,
        ProcessType.PRODUCTION,
        candidateResponsibleTechId,
        defaultAdmin?.id || actor.id,
      );
      candidateResponsibleTechId = resolvedResp;
    }

    let responsibleTechName: string | null = null;
    if (candidateResponsibleTechId) {
      const respUser = await this.prisma.user.findUnique({
        where: { id: candidateResponsibleTechId },
        select: { name: true },
      });
      responsibleTechName = respUser?.name || null;
    }

    const affectedTechnicianIdsSet = new Set<string>();
    const resetStepsSnapshot: Array<{
      processId: string;
      processName: string;
      sequence: number;
      technicianId: string | null;
      technicianName: string | null;
      processType: ProcessType;
    }> = [];

    await this.prisma.$transaction(async (tx) => {
      await tx.workOrderRepetition.updateMany({
        where: {
          workOrderId: workOrder.id,
          status: { in: ['Not Started', 'In Progress'] },
        },
        data: { status: 'Superseded' },
      });

      // Clear any previous active step flags so only current cycle steps are marked active
      await tx.workOrderProcess.updateMany({
        where: { workOrderId: workOrder.id, repetitionActive: true },
        data: { repetitionActive: false },
      });

      const hasMatchingResponsibleStep = Boolean(
        candidateResponsibleTechId &&
          stepsToReset.some(
            (p) =>
              p.processType === ProcessType.PRODUCTION &&
              !p.isVerification &&
              p.technicianId === candidateResponsibleTechId,
          ),
      );
      const firstResetProdStep = stepsToReset.find(
        (p) => p.processType === ProcessType.PRODUCTION && !p.isVerification,
      );

      for (const proc of stepsToReset) {
        const activeTechId = await this.resolveActiveFallbackAssignee(
          tx,
          tenantId,
          workOrder.branchId,
          proc.processType,
          proc.technicianId,
          defaultAdmin?.id || actor.id,
        );
        resetAssigneeByProcessId.set(proc.id, activeTechId);

        if (
          activeTechId &&
          proc.processType === ProcessType.PRODUCTION &&
          !proc.isVerification
        ) {
          affectedTechnicianIdsSet.add(activeTechId);
        }

        // Preserve any active elapsed seconds if the step was currently running
        let processCompletedStats = this.getEffectiveProcessCompletedStats(proc);
        if (proc.status === ProcessStatus.IN_PROGRESS) {
          const runningElapsed = await this.getCurrentSegmentElapsedSeconds(
            proc.id,
            proc.startedAt,
            now,
          );
          processCompletedStats = {
            ...processCompletedStats,
            totalSeconds:
              processCompletedStats.priorSeconds +
              (proc.totalActiveDuration || 0) +
              runningElapsed,
          };
        } else if (proc.status === ProcessStatus.PAUSED) {
          processCompletedStats = {
            ...processCompletedStats,
            totalSeconds:
              processCompletedStats.priorSeconds + (proc.totalActiveDuration || 0),
          };
        }

        const isProdStep =
          proc.processType === ProcessType.PRODUCTION && !proc.isVerification;
        const shouldMarkProcRepetition =
          isProdStep &&
          (hasMatchingResponsibleStep
            ? activeTechId === candidateResponsibleTechId ||
              proc.technicianId === candidateResponsibleTechId
            : firstResetProdStep?.id === proc.id);

        await tx.workOrderProcess.update({
          where: { id: proc.id },
          data: {
            status: ProcessStatus.NOT_STARTED,
            technicianId:
              proc.processType === ProcessType.EXTERNAL_VERIFICATION
                ? null
                : activeTechId,
            startedAt: null,
            endedAt: null,
            lastPausedAt: null,
            priorActiveDuration: processCompletedStats.totalSeconds,
            priorCompletedCount: processCompletedStats.totalCount,
            totalActiveDuration: 0,
            totalPauseDuration: 0,
            pauseCount: 0,
            reworkActive: false,
            externalResult: null,
            externalNotes: null,
            externalCompletedAt: null,
            externalCompletedById: null,
            ...(shouldMarkProcRepetition
              ? {
                  repetitionActive: true,
                  repetitionCount: (proc.repetitionCount || 0) + 1,
                }
              : { repetitionActive: false }),
          },
        });

        let assignedTechName = proc.technician?.name || null;
        if (activeTechId && activeTechId !== proc.technicianId) {
          const fallbackUser = await tx.user.findUnique({
            where: { id: activeTechId },
            select: { name: true },
          });
          assignedTechName = fallbackUser?.name || assignedTechName;
        }

        resetStepsSnapshot.push({
          processId: proc.id,
          processName: proc.processName,
          sequence: proc.sequence + 1,
          technicianId:
            proc.processType === ProcessType.EXTERNAL_VERIFICATION
              ? null
              : activeTechId,
          technicianName:
            proc.processType === ProcessType.EXTERNAL_VERIFICATION
              ? null
              : assignedTechName,
          processType: proc.processType,
        });

        const techAttributionSuffix = responsibleTechName
          ? ` Responsible Technician: ${responsibleTechName}.`
          : '';
        await tx.processActivityLog.create({
          data: {
            workOrderProcessId: proc.id,
            userId: actor.id,
            action: 'REPETITION_RESET',
            notes: `Repetition cycle #${newRepetitionCount} initiated by ${actor.name || 'Admin'} from verification stage: ${triggeringStageName}.${techAttributionSuffix}${repNote ? ' Note: ' + repNote : ''}`,
            timestamp: now,
          },
        });
      }

      const restartStepTechId =
        resetAssigneeByProcessId.get(startProc.id) ?? startProc.technicianId ?? null;
      const finalResponsibleTechId =
        candidateResponsibleTechId || restartStepTechId || null;

      await tx.workOrderRepetition.create({
        data: {
          workOrderId: workOrder.id,
          cycleNumber: newRepetitionCount,
          triggeringProcessId: trigVerif?.id || null,
          triggeringStage: triggeringStageName,
          initiatedById: actor.id,
          step1ProcessName: startProc.processName,
          step1TechnicianId: restartStepTechId,
          responsibleTechnicianId: finalResponsibleTechId,
          affectedTechnicianIds: Array.from(affectedTechnicianIdsSet),
          resetProcessIds: stepsToReset.map((p) => p.id),
          resetSteps: resetStepsSnapshot,
          repetitionScope: scope,
          notes: repNote || null,
          status: 'Not Started',
          initiatedAt: now,
        },
      });

      await tx.workOrder.update({
        where: { id: workOrder.id },
        data: {
          status: WorkOrderStatus.IN_PROGRESS,
          repetitionCount: newRepetitionCount,
          repetitionActive: true,
        },
      });
      await syncWorkOrderFinancials(tx, workOrder.id);
    });

    // Dispatch notifications to the restart step technician & all other affected technicians
    const restartAssigneeId =
      resetAssigneeByProcessId.get(startProc.id) ?? startProc.technicianId ?? null;

    if (restartAssigneeId) {
      try {
        await this.notificationsService.create({
          tenantId,
          userId: restartAssigneeId,
          moduleKey: 'LAB',
          type: 'WORK_ORDER',
          title: 'Work Order Restarted (Repetition)',
          body: `Work Order "${workOrder.folioNumber}" has been flagged for repetition by ${actor.name || 'Admin'}. Please restart from Step ${startProc.sequence + 1}: "${startProc.processName}".`,
          data: {
            templateKey: 'REPETITION_INITIATED',
            workOrderId: workOrder.id,
            folioNumber: workOrder.folioNumber,
            processId: startProc.id,
            step1: startProc.processName,
            actorName: actor.name || 'Admin',
            responsibleTechnicianName: responsibleTechName,
            cycleNumber: newRepetitionCount,
          },
        });
        this.notificationsGateway.sendToUser(restartAssigneeId, 'work_order:assigned', {
          workOrderId: workOrder.id,
          folioNumber: workOrder.folioNumber,
        });
      } catch (err) {
        this.logger.warn(`Failed to dispatch restart repetition notification: ${(err as any).message}`);
      }
    }

    // Notify other affected production technicians whose steps were reset (and responsible tech if different)
    const secondaryRecipients = new Set<string>(Array.from(affectedTechnicianIdsSet));
    if (candidateResponsibleTechId) secondaryRecipients.add(candidateResponsibleTechId);
    if (restartAssigneeId) secondaryRecipients.delete(restartAssigneeId);

    for (const techId of secondaryRecipients) {
      const techStepNames = resetStepsSnapshot
        .filter((s) => s.technicianId === techId && s.processType === ProcessType.PRODUCTION)
        .map((s) => s.processName);
      const stepLabel = techStepNames.join(', ') || startProc.processName;
      try {
        await this.notificationsService.create({
          tenantId,
          userId: techId,
          moduleKey: 'LAB',
          type: 'WORK_ORDER',
          title: 'Repetition Assigned (Step Reset)',
          body: `Work Order "${workOrder.folioNumber}" entered Repetition Cycle #${newRepetitionCount} (initiated by ${actor.name || 'Admin'}). Your assigned step(s) (${stepLabel}) have been reset.`,
          data: {
            templateKey: 'REPETITION_STEP_RESET',
            workOrderId: workOrder.id,
            folioNumber: workOrder.folioNumber,
            processName: stepLabel,
            actorName: actor.name || 'Admin',
            cycleNumber: newRepetitionCount,
          },
        });
        this.notificationsGateway.sendToUser(techId, 'work_order:assigned', {
          workOrderId: workOrder.id,
          folioNumber: workOrder.folioNumber,
        });
      } catch (err) {
        this.logger.warn(
          `Failed to dispatch secondary repetition notification to ${techId}: ${(err as any).message}`,
        );
      }
    }

    return {
      cycleNumber: newRepetitionCount,
      scope,
      responsibleTechnicianId: candidateResponsibleTechId || restartAssigneeId || null,
      affectedTechnicianIds: Array.from(affectedTechnicianIdsSet),
      resetProcessIds: stepsToReset.map((p) => p.id),
      triggeringStage: triggeringStageName,
      now,
    };
  }

  /**
   * Initiate Repetition directly on a Work Order (supporting both WO-wide and Technician/Step-targeted repetition)
   */
  async initiateRepetition(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderId: string,
    dto: InitiateRepetitionDto,
  ) {
    const isAdmin =
      (await this.isTenantAdminUser(actor, tenantId)) ||
      (await this.isLabAdminUser(actor, tenantId));

    if (!isAdmin) {
      throw new ForbiddenException('Only Lab Administrators can initiate repetition.');
    }

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      include: {
        processes: {
          orderBy: { sequence: 'asc' },
          include: {
            technician: { select: { id: true, name: true } },
            activityLogs: { orderBy: { timestamp: 'asc' } },
          },
        },
      },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    let triggeringVerifProc: any = undefined;
    if (dto.verificationProcessId) {
      triggeringVerifProc = workOrder.processes.find(
        (p) => p.id === dto.verificationProcessId,
      );
      if (!triggeringVerifProc) {
        throw new NotFoundException(
          `Verification process "${dto.verificationProcessId}" not found in this Work Order.`,
        );
      }
    }

    const repResult = await this.executeRepetitionCycle(tenantId, actor, workOrder, {
      scope: dto.scope || 'WORK_ORDER',
      responsibleTechnicianId: dto.responsibleTechnicianId,
      startFromProcessId: dto.startFromProcessId,
      triggeringVerificationProcess: triggeringVerifProc,
      notes: dto.notes,
    });

    await this.auditService.log({
      tenantId,
      branchId: workOrder.branchId,
      moduleKey: 'LAB',
      userId: actor.id,
      action: 'REPETITION_INITIATED',
      resourceType: 'WORK_ORDER',
      resourceId: workOrderId,
      newValues: {
        cycleNumber: repResult.cycleNumber,
        scope: repResult.scope,
        responsibleTechnicianId: repResult.responsibleTechnicianId,
        affectedTechnicianIds: repResult.affectedTechnicianIds,
        resetProcessIds: repResult.resetProcessIds,
        triggeringStage: repResult.triggeringStage,
        notes: dto.notes,
      },
    });

    try {
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        status: WorkOrderStatus.IN_PROGRESS,
        repetitionCycle: repResult.cycleNumber,
        updatedAt: repResult.now.toISOString(),
      });
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:process_updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        outcome: 'REPETITION',
        workOrderStatus: WorkOrderStatus.IN_PROGRESS,
        actorId: actor.id,
        actorName: actor.name,
      });
    } catch (err) {
      this.logger.warn(`Failed to broadcast initiateRepetition updates: ${(err as any).message}`);
    }

    return this.findOne(tenantId, actor, workOrderId);
  }

  /**
   * Evaluate a verification process step: SUCCESS, REPETITION, or REWORK
   */
  async evaluateVerification(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderId: string,
    processId: string,
    dto: VerificationEvaluateDto,
  ) {
    const isAdmin =
      (await this.isTenantAdminUser(actor, tenantId)) ||
      (await this.isLabAdminUser(actor, tenantId));

    if (!isAdmin) {
      throw new ForbiddenException('Only Lab Administrators can evaluate verifications.');
    }

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      include: {
        processes: {
          orderBy: { sequence: 'asc' },
          include: {
            technician: { select: { id: true, name: true } },
            activityLogs: { orderBy: { timestamp: 'asc' } },
          },
        },
      },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    const verificationProcess = workOrder.processes.find((p) => p.id === processId);
    if (!verificationProcess) {
      throw new NotFoundException(`Process with ID "${processId}" not found.`);
    }

    const isVerificationStep =
      verificationProcess.isVerification ||
      verificationProcess.processType === ProcessType.INTERNAL_VERIFICATION ||
      verificationProcess.processType === ProcessType.EXTERNAL_VERIFICATION;

    if (!isVerificationStep) {
      throw new BadRequestException('This process step is not a verification step.');
    }

    // For EXTERNAL_VERIFICATION with LOCAL doctor, only the branch default administrator can conclude it
    if (verificationProcess.processType === ProcessType.EXTERNAL_VERIFICATION) {
      const assignedDocId = verificationProcess.doctorId || workOrder.doctorId;
      const doctorRecord = assignedDocId
        ? await this.prisma.doctor.findFirst({ where: { id: assignedDocId, tenantId } })
        : null;

      if (doctorRecord?.type === DoctorType.LOCAL || !doctorRecord?.type) {
        const isDefaultAdmin = await this.isBranchDefaultAdmin(actor, tenantId, workOrder.branchId);
        if (!isDefaultAdmin) {
          throw new ForbiddenException(
            'Only the default administrator of this branch can end external verification for local doctors.',
          );
        }
      } else if (
        doctorRecord?.type === DoctorType.INTEGRATED &&
        dto.outcome === 'SUCCESS' &&
        !verificationProcess.externalCompletedAt
      ) {
        throw new BadRequestException(
          'External verification must be completed by the assigned integrated doctor in the Clinic module before approval.',
        );
      }
    }

    const now = new Date();
    const sortedProcs = [...workOrder.processes].sort((a, b) => a.sequence - b.sequence);
    let repetitionResult: { cycleNumber: number; responsibleTechnicianId: string | null } | null = null;

    if (dto.outcome === 'SUCCESS') {
      // Calculate accurate active & pause duration across pause/resume cycles.
      // If externalCompletedAt is already set, preserve the duration recorded by the external doctor.
      let finalActiveDuration = verificationProcess.totalActiveDuration;
      let finalPauseDuration = verificationProcess.totalPauseDuration;

      if (!verificationProcess.externalCompletedAt) {
        if (verificationProcess.status === ProcessStatus.IN_PROGRESS) {
          const elapsedSeconds = await this.getCurrentSegmentElapsedSeconds(
            processId,
            verificationProcess.startedAt,
            now,
          );
          finalActiveDuration += elapsedSeconds;
        } else if (verificationProcess.status === ProcessStatus.PAUSED && verificationProcess.lastPausedAt) {
          const extraPause = Math.max(
            0,
            Math.floor((now.getTime() - new Date(verificationProcess.lastPausedAt).getTime()) / 1000),
          );
          finalPauseDuration += extraPause;
        }
      }

      await this.prisma.$transaction(async (tx) => {
        // Mark verification as completed
        await tx.workOrderProcess.update({
          where: { id: processId },
          data: {
            status: ProcessStatus.COMPLETED,
            endedAt: now,
            lastPausedAt: null,
            totalActiveDuration: finalActiveDuration,
            totalPauseDuration: finalPauseDuration,
          },
        });

        await tx.processActivityLog.create({
          data: {
            workOrderProcessId: processId,
            userId: actor.id,
            action: 'VERIFICATION_APPROVED',
            notes: dto.notes || `Verification approved by ${actor.name || 'Admin'}.`,
            timestamp: now,
          },
        });

        // Find next incomplete step
        const nextIncomplete = sortedProcs.find(
          (p) => p.sequence > verificationProcess.sequence && p.status !== ProcessStatus.COMPLETED,
        );

        if (!nextIncomplete) {
          // Check if ALL steps are now completed
          const stillIncomplete = workOrder.processes.filter(
            (p) => p.id !== processId && p.status !== ProcessStatus.COMPLETED,
          );
          if (stillIncomplete.length === 0) {
            await tx.workOrder.update({
              where: { id: workOrderId },
              data: { status: WorkOrderStatus.COMPLETED },
            });
            await syncWorkOrderFinancials(tx, workOrderId, { completedAt: now });
          }
        } else {
          const isNextVerification =
            nextIncomplete.isVerification ||
            nextIncomplete.processType === ProcessType.INTERNAL_VERIFICATION ||
            nextIncomplete.processType === ProcessType.EXTERNAL_VERIFICATION;

          await tx.workOrder.update({
            where: { id: workOrderId },
            data: {
              status: isNextVerification
                ? (nextIncomplete.processType === ProcessType.EXTERNAL_VERIFICATION
                    ? WorkOrderStatus.EXTERNAL_VERIFICATION
                    : WorkOrderStatus.INTERNAL_VERIFICATION)
                : WorkOrderStatus.IN_PROGRESS,
            },
          });
        }

        const stillIncompleteAfterSuccess = workOrder.processes.filter(
          (p) => p.id !== processId && p.status !== ProcessStatus.COMPLETED,
        );
        await this.syncActiveRepetitionProgress(tx, workOrderId, 'VERIFICATION_APPROVED', now, {
          verificationProcessId: processId,
          verificationSequence: verificationProcess.sequence,
          sortedProcesses: sortedProcs,
          allCompleted: stillIncompleteAfterSuccess.length === 0,
        });
      });

      // Notify next technician (or integrated doctor if next step is EXTERNAL_VERIFICATION)
      const nextProcess = sortedProcs.find(
        (p) => p.sequence > verificationProcess.sequence && p.status !== ProcessStatus.COMPLETED,
      );
      if (nextProcess?.processType === ProcessType.EXTERNAL_VERIFICATION) {
        const nextDocId = nextProcess.doctorId || workOrder.doctorId;
        const nextDoc = nextDocId
          ? await this.prisma.doctor.findFirst({ where: { id: nextDocId, tenantId } })
          : null;
        if (nextDoc?.type === DoctorType.INTEGRATED) {
          await this.notifyIntegratedDoctorForExternalVerification(
            workOrder,
            nextProcess,
            nextDoc,
          );
        }
      } else if (nextProcess?.technicianId) {
        try {
          await this.notificationsService.create({
            tenantId,
            userId: nextProcess.technicianId,
            moduleKey: 'LAB',
            type: 'WORK_ORDER',
            title: 'Process Ready to Start',
            body: `Verification "${verificationProcess.processName}" approved. You can now start "${nextProcess.processName}" on Work Order "${workOrder.folioNumber}".`,
            data: {
              templateKey: 'PROCESS_READY',
              workOrderId: workOrder.id,
              folioNumber: workOrder.folioNumber,
              processId: nextProcess.id,
              nextProcess: nextProcess.processName,
            },
          });
        } catch (err) {
          this.logger.warn(`Failed to dispatch next process notification: ${(err as any).message}`);
        }
      }
    } else if (dto.outcome === 'REPETITION') {
      const result = await this.executeRepetitionCycle(tenantId, actor, workOrder, {
        scope: dto.repetitionScope || 'WORK_ORDER',
        responsibleTechnicianId: dto.responsibleTechnicianId,
        startFromProcessId: dto.startFromProcessId,
        triggeringVerificationProcess: verificationProcess,
        notes: dto.notes,
      });
      repetitionResult = {
        cycleNumber: result.cycleNumber,
        responsibleTechnicianId: result.responsibleTechnicianId,
      };
    }
    // REWORK outcome is handled separately via initiateRework endpoint

    await this.auditService.log({
      tenantId,
      branchId: workOrder.branchId,
      moduleKey: 'LAB',
      userId: actor.id,
      action: `VERIFICATION_${dto.outcome}`,
      resourceType: 'WORK_ORDER_PROCESS',
      resourceId: processId,
      newValues: {
        workOrderId,
        outcome: dto.outcome,
        notes: dto.notes,
        ...(repetitionResult
          ? {
              cycleNumber: repetitionResult.cycleNumber,
              responsibleTechnicianId: repetitionResult.responsibleTechnicianId,
            }
          : {}),
      },
    });

    const updatedWo = await this.prisma.workOrder.findUnique({
      where: { id: workOrderId },
      select: { status: true },
    });

    try {
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        status: updatedWo?.status || workOrder.status,
        processId,
        outcome: dto.outcome,
        updatedAt: now.toISOString(),
      });
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:process_updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        processId,
        processName: verificationProcess.processName,
        outcome: dto.outcome,
        workOrderStatus: updatedWo?.status || workOrder.status,
        actorId: actor.id,
        actorName: actor.name,
      });
      if (workOrder.sourceClinicTenantId && workOrder.sourceClinicTenantId !== tenantId) {
        this.notificationsGateway.sendToTenant(workOrder.sourceClinicTenantId, 'work_order:updated', {
          workOrderId,
          folioNumber: workOrder.folioNumber,
          status: updatedWo?.status || workOrder.status,
          processId,
          outcome: dto.outcome,
          updatedAt: now.toISOString(),
        });
      }
    } catch (err) {
      this.logger.warn(`Failed to broadcast evaluateVerification updates: ${(err as any).message}`);
    }

    return this.findOne(tenantId, actor, workOrderId);
  }

  /**
   * Initiate Rework: Reset selected completed production steps to NOT_STARTED
   */
  async initiateRework(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderId: string,
    dto: InitiateReworkDto,
  ) {
    const isAdmin =
      (await this.isTenantAdminUser(actor, tenantId)) ||
      (await this.isLabAdminUser(actor, tenantId));

    if (!isAdmin) {
      throw new ForbiddenException('Only Lab Administrators can initiate rework.');
    }

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      include: {
        processes: {
          orderBy: { sequence: 'asc' },
          include: {
            technician: { select: { id: true, name: true } },
            activityLogs: { orderBy: { timestamp: 'asc' } },
          },
        },
      },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    // Validate processIds: must belong to this WO and be COMPLETED production steps
    const processMap = new Map(workOrder.processes.map((p) => [p.id, p]));
    for (const pid of dto.processIds) {
      const proc = processMap.get(pid);
      if (!proc) {
        throw new BadRequestException(`Process "${pid}" not found in this Work Order.`);
      }
      if (proc.status !== ProcessStatus.COMPLETED) {
        throw new BadRequestException(`Process "${proc.processName}" is not completed — cannot rework.`);
      }
      if (
        proc.isVerification ||
        proc.processType === ProcessType.INTERNAL_VERIFICATION ||
        proc.processType === ProcessType.EXTERNAL_VERIFICATION
      ) {
        throw new BadRequestException(`Cannot rework a verification step "${proc.processName}".`);
      }
    }

    // Find the verification step that triggered this rework
    const sortedProcs = [...workOrder.processes].sort((a, b) => a.sequence - b.sequence);
    let verificationStep = dto.verificationProcessId
      ? sortedProcs.find((p) => p.id === dto.verificationProcessId)
      : undefined;

    if (!verificationStep) {
      verificationStep = sortedProcs.find(
        (p) =>
          (p.isVerification ||
            p.processType === ProcessType.INTERNAL_VERIFICATION ||
            p.processType === ProcessType.EXTERNAL_VERIFICATION) &&
          (p.status === ProcessStatus.IN_PROGRESS ||
            p.status === ProcessStatus.NOT_STARTED ||
            p.status === ProcessStatus.FAILED),
      );
    }

    if (!verificationStep) {
      verificationStep = sortedProcs
        .slice()
        .reverse()
        .find(
          (p) =>
            p.isVerification ||
            p.processType === ProcessType.INTERNAL_VERIFICATION ||
            p.processType === ProcessType.EXTERNAL_VERIFICATION,
        );
    }

    const verificationStageName = verificationStep?.processName || 'External Verification';
    const minReworkSequence = Math.min(...dto.processIds.map((pid) => processMap.get(pid)!.sequence));
    const triggeringSequence = verificationStep ? verificationStep.sequence : 999999;

    // Reset all verification steps between min rework sequence and triggering stage (inclusive)
    const verificationStepsToReset = sortedProcs.filter(
      (p) =>
        (p.isVerification ||
          p.processType === ProcessType.INTERNAL_VERIFICATION ||
          p.processType === ProcessType.EXTERNAL_VERIFICATION) &&
        p.sequence >= minReworkSequence &&
        p.sequence <= triggeringSequence,
    );

    const reworkedNames = dto.processIds.map((pid) => processMap.get(pid)?.processName || pid);
    const now = new Date();
    const defaultAdmin = await this.findBranchDefaultAdmin(tenantId, workOrder.branchId);

    await this.prisma.$transaction(async (tx) => {
      // Reset selected processes (transferring any previously deactivated technician to branch default)
      for (const pid of dto.processIds) {
        const proc = processMap.get(pid)!;
        const newReworkCount = proc.reworkCount + 1;
        const activeTechId =
          proc.processType === ProcessType.EXTERNAL_VERIFICATION
            ? null
            : await this.resolveActiveFallbackAssignee(
                tx,
                tenantId,
                workOrder.branchId,
                proc.processType,
                proc.technicianId,
                defaultAdmin?.id || actor.id,
              );

        const procCompletedStats = this.getEffectiveProcessCompletedStats(proc);

        await tx.workOrderProcess.update({
          where: { id: pid },
          data: {
            status: ProcessStatus.NOT_STARTED,
            technicianId: activeTechId,
            reworkActive: true,
            reworkCount: newReworkCount,
            startedAt: null,
            endedAt: null,
            lastPausedAt: null,
            priorActiveDuration: procCompletedStats.totalSeconds,
            priorCompletedCount: procCompletedStats.totalCount,
            totalActiveDuration: 0,
            totalPauseDuration: 0,
            pauseCount: 0,
            externalResult: null,
            externalNotes: null,
            externalCompletedAt: null,
            externalCompletedById: null,
          },
        });

        await tx.processActivityLog.create({
          data: {
            workOrderProcessId: pid,
            userId: actor.id,
            action: 'REWORK_ASSIGNED',
            notes: `Rework cycle #${newReworkCount} initiated by ${actor.name || 'Admin'} in stage: ${verificationStageName}.${dto.notes ? ' Note: ' + dto.notes : ''}`,
            timestamp: now,
          },
        });

        // Notify assigned active technician
        if (activeTechId) {
          try {
            await this.notificationsService.create({
              tenantId,
              userId: activeTechId,
              moduleKey: 'LAB',
              type: 'WORK_ORDER',
              title: 'Rework Required',
              body: `Step "${proc.processName}" on Work Order "${workOrder.folioNumber}" has been flagged for rework by ${actor.name || 'Admin'}.`,
              data: {
                templateKey: 'REWORK_REQUIRED',
                workOrderId: workOrder.id,
                folioNumber: workOrder.folioNumber,
                processId: pid,
                processName: proc.processName,
                actorName: actor.name || 'Admin',
              },
            });
          } catch (err) {
            this.logger.warn(`Failed to dispatch rework notification to technician ${proc.technicianId}: ${(err as any).message}`);
          }
        }
      }

      // Reset all verification steps in the rework pipeline to NOT_STARTED (intermediate + triggering stage)
      for (const vStep of verificationStepsToReset) {
        const vStepCompletedStats = this.getEffectiveProcessCompletedStats(vStep);
        await tx.workOrderProcess.update({
          where: { id: vStep.id },
          data: {
            status: ProcessStatus.NOT_STARTED,
            startedAt: null,
            endedAt: null,
            lastPausedAt: null,
            priorActiveDuration: vStepCompletedStats.totalSeconds,
            priorCompletedCount: vStepCompletedStats.totalCount,
            totalActiveDuration: 0,
            totalPauseDuration: 0,
            pauseCount: 0,
            externalResult: null,
            externalNotes: null,
            externalCompletedAt: null,
            externalCompletedById: null,
          },
        });

        await tx.processActivityLog.create({
          data: {
            workOrderProcessId: vStep.id,
            userId: actor.id,
            action: 'VERIFICATION_RESET',
            notes: `Verification step reset to Not Started due to rework in step(s): ${reworkedNames.join(', ')} (triggered from stage: ${verificationStageName}).${dto.notes ? ' Note: ' + dto.notes : ''}`,
            timestamp: now,
          },
        });
      }

      // Set WO status to IN_PROGRESS
      await tx.workOrder.update({
        where: { id: workOrderId },
        data: { status: WorkOrderStatus.IN_PROGRESS },
      });
      await syncWorkOrderFinancials(tx, workOrderId);
    });

    await this.auditService.log({
      tenantId,
      branchId: workOrder.branchId,
      moduleKey: 'LAB',
      userId: actor.id,
      action: 'REWORK_INITIATED',
      resourceType: 'WORK_ORDER',
      resourceId: workOrderId,
      newValues: {
        processIds: dto.processIds,
        notes: dto.notes,
        verificationStage: verificationStageName,
        resetVerificationStepIds: verificationStepsToReset.map((v) => v.id),
      },
    });

    try {
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        status: WorkOrderStatus.IN_PROGRESS,
        reworkProcessIds: dto.processIds,
        updatedAt: now.toISOString(),
      });
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:process_updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        reworkProcessIds: dto.processIds,
        workOrderStatus: WorkOrderStatus.IN_PROGRESS,
        actorId: actor.id,
        actorName: actor.name,
      });
      if (workOrder.sourceClinicTenantId && workOrder.sourceClinicTenantId !== tenantId) {
        this.notificationsGateway.sendToTenant(workOrder.sourceClinicTenantId, 'work_order:updated', {
          workOrderId,
          folioNumber: workOrder.folioNumber,
          status: WorkOrderStatus.IN_PROGRESS,
          reworkProcessIds: dto.processIds,
          updatedAt: now.toISOString(),
        });
      }
    } catch (err) {
      this.logger.warn(`Failed to broadcast initiateRework updates: ${(err as any).message}`);
    }

    return this.findOne(tenantId, actor, workOrderId);
  }

  /**
   * Record a payment transaction for a Work Order (Restricted to Lab Admins)
   */
  async recordPayment(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderId: string,
    dto: RecordWorkOrderPaymentDto,
  ) {
    const isTech = await this.isLabTechnicianUser(actor, tenantId);
    if (isTech) {
      throw new ForbiddenException('Technicians are not authorized to record payments.');
    }

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      select: {
        id: true,
        folioNumber: true,
        initialPayment: true,
        paymentReferenceNumbers: true,
        branchId: true,
        status: true,
        createdById: true,
        createdAt: true,
        payments: { select: { id: true, amount: true, status: true } },
      },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    const paymentAmount = Number(dto.amount);
    if (isNaN(paymentAmount) || paymentAmount <= 0) {
      throw new BadRequestException('Payment amount must be a positive number.');
    }

    const { newTotalPaid } = await this.prisma.$transaction(async (tx) => {
      // Backfill legacy initialPayment into WorkOrderPayment history if no rows exist yet
      if (workOrder.payments.length === 0 && Number(workOrder.initialPayment || 0) > 0) {
        await tx.workOrderPayment.create({
          data: {
            workOrderId,
            amount: Number(workOrder.initialPayment),
            notes: 'Initial payment registered at order creation',
            reference: workOrder.paymentReferenceNumbers?.[0] || null,
            status: 'SETTLED',
            recordedById: workOrder.createdById || null,
            createdAt: workOrder.createdAt,
          },
        });
      }

      await tx.workOrderPayment.create({
        data: {
          workOrderId,
          amount: paymentAmount,
          notes: dto.notes?.trim() || null,
          reference: dto.reference?.trim() || null,
          paymentMethod: dto.paymentMethod?.trim() || null,
          status: 'SETTLED',
          recordedById: actor.id,
          createdAt: dto.paymentDate ? new Date(dto.paymentDate) : new Date(),
        },
      });

      const basePaid =
        workOrder.payments.length > 0
          ? workOrder.payments
              .filter((p) => p.status === 'SETTLED')
              .reduce((sum, p) => sum + Number(p.amount || 0), 0)
          : Number(workOrder.initialPayment || 0);

      const calculatedTotalPaid = basePaid + paymentAmount;
      const updateData: any = { initialPayment: calculatedTotalPaid };
      if (dto.reference?.trim() && !workOrder.paymentReferenceNumbers.includes(dto.reference.trim())) {
        updateData.paymentReferenceNumbers = [...workOrder.paymentReferenceNumbers, dto.reference.trim()];
      }

      await tx.workOrder.update({
        where: { id: workOrderId },
        data: updateData,
      });

      await syncWorkOrderFinancials(tx, workOrderId);

      return { newTotalPaid: calculatedTotalPaid };
    });

    await this.auditService.log({
      tenantId,
      branchId: workOrder.branchId,
      moduleKey: 'LAB',
      userId: actor.id,
      action: 'PAYMENT_RECORDED',
      resourceType: 'WORK_ORDER',
      resourceId: workOrderId,
      newValues: {
        amount: paymentAmount,
        notes: dto.notes,
        reference: dto.reference,
        totalPaid: newTotalPaid,
      },
    });

    try {
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:updated', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        status: workOrder.status,
      });
    } catch (err) {
      this.logger.warn(`Failed to broadcast payment sync update: ${(err as any).message}`);
    }

    return this.findOne(tenantId, actor, workOrderId);
  }

  /**
   * Resolve all chat participants associated with a Work Order:
   * - Lab Administrators of the branch (or tenant admins)
   * - Assigned Technicians across all process steps
   * - Integrated Doctor (if doctor.type === 'INTEGRATED' and associated user account exists)
   */
  async getWorkOrderChatParticipants(tenantId: string, workOrderId: string) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      include: {
        branch: { select: { id: true, name: true } },
        doctor: {
          select: {
            id: true,
            name: true,
            type: true,
            clinicName: true,
            email: true,
            phone: true,
          },
        },
        processes: {
          select: {
            technicianId: true,
            technician: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
      },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    const participantsMap = new Map<
      string,
      {
        id: string;
        name: string;
        email?: string;
        role: 'Administrator' | 'Technician' | 'Doctor';
        branchName?: string;
        clinicName?: string;
      }
    >();

    // 1. Lab Administrators of this branch (and tenant admins)
    const branchAdmins = await this.prisma.userRole.findMany({
      where: {
        tenantId,
        role: { slug: { in: ['lab-admin', 'tenant-admin'] } },
        ...(workOrder.branchId ? { OR: [{ branchId: workOrder.branchId }, { branchId: null }] } : {}),
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
        branch: { select: { name: true } },
      },
    });

    for (const ur of branchAdmins) {
      if (ur.user && !participantsMap.has(ur.user.id)) {
        participantsMap.set(ur.user.id, {
          id: ur.user.id,
          name: ur.user.name,
          email: ur.user.email,
          role: 'Administrator',
          branchName: ur.branch?.name || workOrder.branch?.name || 'Main Branch',
        });
      }
    }

    // Include the order creator if user exists
    if (workOrder.createdById && !participantsMap.has(workOrder.createdById)) {
      const creator = await this.prisma.user.findUnique({
        where: { id: workOrder.createdById },
        select: { id: true, name: true, email: true },
      });
      if (creator) {
        participantsMap.set(creator.id, {
          id: creator.id,
          name: creator.name,
          email: creator.email,
          role: 'Administrator',
          branchName: workOrder.branch?.name || 'Main Branch',
        });
      }
    }

    // 2. Technicians assigned to process steps
    for (const proc of workOrder.processes) {
      if (proc.technician && !participantsMap.has(proc.technician.id)) {
        participantsMap.set(proc.technician.id, {
          id: proc.technician.id,
          name: proc.technician.name,
          email: proc.technician.email,
          role: 'Technician',
          branchName: workOrder.branch?.name || 'Main Branch',
        });
      }
    }

    // 3. Integrated Doctor (only if INTEGRATED and has user account)
    if (workOrder.doctor?.type === DoctorType.INTEGRATED && workOrder.doctor.email) {
      const doctorUser = await this.prisma.user.findFirst({
        where: { email: workOrder.doctor.email },
        select: { id: true, name: true, email: true },
      });
      if (doctorUser && !participantsMap.has(doctorUser.id)) {
        participantsMap.set(doctorUser.id, {
          id: doctorUser.id,
          name: workOrder.doctor.name || doctorUser.name,
          email: doctorUser.email,
          role: 'Doctor',
          clinicName: workOrder.doctor.clinicName || undefined,
          branchName: workOrder.doctor.clinicName || workOrder.branch?.name,
        });
      }
    }

    return Array.from(participantsMap.values());
  }

  /**
   * Get chat messages and participants for a Work Order
   */
  async getWorkOrderChat(tenantId: string, actor: AuthenticatedUser, workOrderId: string) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      select: { id: true, folioNumber: true, boxNumber: true },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    const participants = await this.getWorkOrderChatParticipants(tenantId, workOrderId);

    // Fetch chat messages
    const messages = await this.prisma.workOrderChatMessage.findMany({
      where: { workOrderId },
      orderBy: { createdAt: 'asc' },
      include: {
        sender: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    // Mark as read for this actor
    await this.prisma.workOrderChatRead.upsert({
      where: {
        workOrderId_userId: {
          workOrderId,
          userId: actor.id,
        },
      },
      update: { lastReadAt: new Date() },
      create: {
        workOrderId,
        userId: actor.id,
        lastReadAt: new Date(),
      },
    });

    // Format messages with participant role metadata
    const formattedMessages = messages.map((m) => {
      const participant = participants.find((p) => p.id === m.senderId);
      return {
        id: m.id,
        workOrderId: m.workOrderId,
        senderId: m.senderId,
        message: m.message,
        attachments: (m as any).attachments || [],
        createdAt: m.createdAt,
        sender: {
          id: m.sender.id,
          name: m.sender.name,
          email: m.sender.email,
          role: participant?.role || 'User',
          branchName: participant?.branchName,
        },
      };
    });

    return {
      workOrder,
      participants,
      messages: formattedMessages,
      unreadCount: 0,
    };
  }

  /**
   * Send a chat message in a Work Order
   */
  async sendWorkOrderChatMessage(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderId: string,
    dto: SendWorkOrderChatMessageDto,
  ) {
    const messageText = dto?.message?.trim();
    const attachments = dto?.attachments || [];
    if (!messageText && (!attachments || attachments.length === 0)) {
      throw new BadRequestException('Message cannot be empty.');
    }

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      select: { id: true, folioNumber: true, boxNumber: true, branchId: true },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    // Save message
    const chatMessage = await this.prisma.workOrderChatMessage.create({
      data: {
        workOrderId,
        senderId: actor.id,
        message: messageText || null,
        attachments,
      },
      include: {
        sender: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    // Mark as read for the sender
    await this.prisma.workOrderChatRead.upsert({
      where: {
        workOrderId_userId: {
          workOrderId,
          userId: actor.id,
        },
      },
      update: { lastReadAt: new Date() },
      create: {
        workOrderId,
        userId: actor.id,
        lastReadAt: new Date(),
      },
    });

    // Retrieve participants to notify
    const participants = await this.getWorkOrderChatParticipants(tenantId, workOrderId);
    const senderParticipant = participants.find((p) => p.id === actor.id);

    const formattedMessage = {
      id: chatMessage.id,
      workOrderId: chatMessage.workOrderId,
      senderId: chatMessage.senderId,
      message: chatMessage.message,
      attachments: (chatMessage as any).attachments || [],
      createdAt: chatMessage.createdAt,
      sender: {
        id: chatMessage.sender.id,
        name: chatMessage.sender.name,
        email: chatMessage.sender.email,
        role: senderParticipant?.role || 'User',
        branchName: senderParticipant?.branchName,
      },
    };

    // Broadcast to all participants (except sender)
    const recipientIds = participants
      .map((p) => p.id)
      .filter((id) => id !== actor.id);

    const messagePreview = messageText
      ? (messageText.length > 60 ? `${messageText.substring(0, 57)}...` : messageText)
      : '📷 Sent image attachments';

    for (const recipientId of recipientIds) {
      // 1. Real-time chat message event (for open chat tab and unread badge update)
      this.notificationsGateway.sendToUser(recipientId, 'work_order:chat_message', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        message: formattedMessage,
      });

      // 2. In-app Notification for recipient (top bar notification)
      try {
        await this.notificationsService.create({
          tenantId,
          userId: recipientId,
          moduleKey: 'LAB',
          type: 'WORK_ORDER_CHAT',
          title: `WO# ${workOrder.folioNumber} - New Message`,
          body: `${actor.name || 'Team member'}: ${messagePreview}`,
          data: {
            workOrderId,
            folioNumber: workOrder.folioNumber,
            type: 'WORK_ORDER_CHAT',
          },
        });
      } catch (err: any) {
        this.logger.warn(`Failed to dispatch chat notification to user ${recipientId}: ${err.message}`);
      }
    }

    return formattedMessage;
  }

  /**
   * Upload multiple images for a Work Order Chat, validating 5 MB limit and tenant storage quota
   */
  async uploadWorkOrderChatImages(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderId: string,
    files: Express.Multer.File[],
    messageText?: string,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('No images provided for upload.');
    }

    if (files.length > 10) {
      throw new BadRequestException('A maximum of 10 images can be uploaded at once.');
    }

    const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const maxFileSize = 5 * 1024 * 1024; // 5 MB per image

    for (const file of files) {
      if (!allowedMimeTypes.includes(file.mimetype)) {
        throw new BadRequestException(
          `Invalid file format for "${file.originalname}". Only JPEG, PNG, WEBP, and GIF images are allowed.`,
        );
      }
      if (file.size > maxFileSize) {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
        throw new BadRequestException(
          `Image "${file.originalname}" (${sizeMb} MB) exceeds the 5 MB maximum limit per image.`,
        );
      }
    }

    // Validate tenant storage capacity
    const totalIncomingBytes = files.reduce((sum, f) => sum + f.size, 0);
    await this.filesService.validateTenantStorageCapacity(tenantId, totalIncomingBytes);

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      select: { id: true, folioNumber: true, boxNumber: true, branchId: true },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    // Save each image file record
    const savedAttachments: Array<{
      id: string;
      originalName: string;
      mimeType: string;
      size: number;
      url: string;
    }> = [];

    for (const file of files) {
      const fileRecord = await this.filesService.saveFile({
        tenantId,
        branchId: workOrder.branchId || actor.activeBranchId,
        moduleKey: 'LAB',
        resourceType: 'WORK_ORDER_CHAT',
        resourceId: workOrderId,
        file,
        uploadedBy: actor.id,
      });

      savedAttachments.push({
        id: fileRecord.id,
        originalName: fileRecord.originalName,
        mimeType: fileRecord.mimeType,
        size: fileRecord.size,
        url: `/api/files/${fileRecord.id}/download`,
      });
    }

    const trimmedText = messageText?.trim() || null;

    // Save message with attachments
    const chatMessage = await this.prisma.workOrderChatMessage.create({
      data: {
        workOrderId,
        senderId: actor.id,
        message: trimmedText,
        attachments: savedAttachments,
      },
      include: {
        sender: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    // Mark as read for the sender
    await this.prisma.workOrderChatRead.upsert({
      where: {
        workOrderId_userId: {
          workOrderId,
          userId: actor.id,
        },
      },
      update: { lastReadAt: new Date() },
      create: {
        workOrderId,
        userId: actor.id,
        lastReadAt: new Date(),
      },
    });

    // Retrieve participants to notify
    const participants = await this.getWorkOrderChatParticipants(tenantId, workOrderId);
    const senderParticipant = participants.find((p) => p.id === actor.id);

    const formattedMessage = {
      id: chatMessage.id,
      workOrderId: chatMessage.workOrderId,
      senderId: chatMessage.senderId,
      message: chatMessage.message,
      attachments: savedAttachments,
      createdAt: chatMessage.createdAt,
      sender: {
        id: chatMessage.sender.id,
        name: chatMessage.sender.name,
        email: chatMessage.sender.email,
        role: senderParticipant?.role || 'User',
        branchName: senderParticipant?.branchName,
      },
    };

    // Broadcast to all participants (except sender)
    const recipientIds = participants
      .map((p) => p.id)
      .filter((id) => id !== actor.id);

    const countLabel = `${savedAttachments.length} image${savedAttachments.length > 1 ? 's' : ''}`;
    const notificationBody = trimmedText
      ? `${actor.name || 'Team member'}: 📷 [${countLabel}] ${trimmedText.substring(0, 50)}`
      : `${actor.name || 'Team member'} sent ${countLabel}`;

    for (const recipientId of recipientIds) {
      // 1. Real-time chat message event
      this.notificationsGateway.sendToUser(recipientId, 'work_order:chat_message', {
        workOrderId,
        folioNumber: workOrder.folioNumber,
        message: formattedMessage,
      });

      // 2. In-app Notification for recipient
      try {
        await this.notificationsService.create({
          tenantId,
          userId: recipientId,
          moduleKey: 'LAB',
          type: 'WORK_ORDER_CHAT',
          title: `WO# ${workOrder.folioNumber} - New Message`,
          body: notificationBody,
          data: {
            workOrderId,
            folioNumber: workOrder.folioNumber,
            type: 'WORK_ORDER_CHAT',
          },
        });
      } catch (err: any) {
        this.logger.warn(`Failed to dispatch chat notification to user ${recipientId}: ${err.message}`);
      }
    }

    const storageUsage = await this.filesService.getTenantStorageUsage(tenantId);

    return {
      message: formattedMessage,
      storageUsage,
    };
  }

  /**
   * Get storage usage for work order chat
   */
  async getWorkOrderChatStorageUsage(tenantId: string) {
    return this.filesService.getTenantStorageUsage(tenantId);
  }

  /**
   * Mark chat messages as read for a Work Order
   */
  async markWorkOrderChatRead(tenantId: string, actor: AuthenticatedUser, workOrderId: string) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      select: { id: true },
    });
    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${workOrderId}" not found.`);
    }

    await this.prisma.workOrderChatRead.upsert({
      where: {
        workOrderId_userId: {
          workOrderId,
          userId: actor.id,
        },
      },
      update: { lastReadAt: new Date() },
      create: {
        workOrderId,
        userId: actor.id,
        lastReadAt: new Date(),
      },
    });

    return { success: true };
  }

  /**
   * Get unread chat message counts for a list of work order IDs (for cards & table rows)
   */
  async getUnreadChatCounts(
    tenantId: string,
    actor: AuthenticatedUser,
    workOrderIds?: string[],
  ): Promise<Record<string, number>> {
    const reads = await this.prisma.workOrderChatRead.findMany({
      where: {
        userId: actor.id,
        ...(workOrderIds && workOrderIds.length > 0 ? { workOrderId: { in: workOrderIds } } : {}),
      },
      select: { workOrderId: true, lastReadAt: true },
    });

    const readMap = new Map<string, Date>();
    for (const r of reads) {
      readMap.set(r.workOrderId, r.lastReadAt);
    }

    // Query messages not sent by actor
    const messages = await this.prisma.workOrderChatMessage.findMany({
      where: {
        senderId: { not: actor.id },
        workOrder: { tenantId },
        ...(workOrderIds && workOrderIds.length > 0 ? { workOrderId: { in: workOrderIds } } : {}),
      },
      select: { workOrderId: true, createdAt: true },
    });

    const unreadCounts: Record<string, number> = {};

    for (const m of messages) {
      const lastRead = readMap.get(m.workOrderId);
      if (!lastRead || new Date(m.createdAt) > new Date(lastRead)) {
        unreadCounts[m.workOrderId] = (unreadCounts[m.workOrderId] || 0) + 1;
      }
    }

    return unreadCounts;
  }

  /**
   * Dispatch cross-tenant Clinic notifications to the assigned Integrated Doctor
   * AND active Clinic Admin(s) of the Clinic branch when a Work Order reaches External Verification.
   */
  private async notifyIntegratedDoctorForExternalVerification(
    workOrder: {
      id: string;
      tenantId: string;
      branchId: string;
      folioNumber: string;
      sourceClinicTenantId?: string | null;
      sourceClinicBranchId?: string | null;
      sourceConnectionId?: string | null;
      doctorId?: string | null;
    },
    extProcess: {
      id: string;
      processName: string;
      doctorId?: string | null;
    },
    doctorRecord?: {
      id: string;
      name: string;
      email?: string | null;
      type: DoctorType;
      externalId?: string | null;
      clinicId?: string | null;
    } | null,
  ): Promise<void> {
    if (!doctorRecord || doctorRecord.type !== DoctorType.INTEGRATED) {
      return;
    }

    try {
      const clinicRecord = doctorRecord.clinicId
        ? await this.prisma.labClinic.findUnique({
            where: { id: doctorRecord.clinicId },
            select: {
              id: true,
              name: true,
              connectionId: true,
              remoteTenantId: true,
              remoteBranchId: true,
            },
          })
        : null;

      const resolvedConnectionId =
        workOrder.sourceConnectionId || clinicRecord?.connectionId || null;

      const connectionRecord =
        resolvedConnectionId &&
        (!workOrder.sourceClinicTenantId ||
          !workOrder.sourceClinicBranchId ||
          !clinicRecord?.remoteTenantId ||
          !clinicRecord?.remoteBranchId)
          ? await this.prisma.labClinicConnection.findUnique({
              where: { id: resolvedConnectionId },
              select: {
                clinicTenantId: true,
                clinicBranchId: true,
              },
            })
          : null;

      let clinicTenantId =
        workOrder.sourceClinicTenantId ||
        clinicRecord?.remoteTenantId ||
        connectionRecord?.clinicTenantId ||
        null;

      let clinicBranchId =
        workOrder.sourceClinicBranchId ||
        clinicRecord?.remoteBranchId ||
        connectionRecord?.clinicBranchId ||
        null;

      let doctorUser = doctorRecord.externalId
        ? await this.prisma.user.findFirst({
            where: { id: doctorRecord.externalId, status: UserStatus.ACTIVE },
            select: { id: true, name: true, email: true },
          })
        : null;

      if (!doctorUser && doctorRecord.email) {
        doctorUser = await this.prisma.user.findFirst({
          where: {
            email: { equals: doctorRecord.email.trim(), mode: 'insensitive' },
            status: UserStatus.ACTIVE,
          },
          select: { id: true, name: true, email: true },
        });
      }

      if (!clinicTenantId && doctorUser) {
        const clinicMembership = await this.prisma.tenantMembership.findFirst({
          where: {
            userId: doctorUser.id,
            status: UserStatus.ACTIVE,
            tenant: {
              modules: { some: { moduleKey: 'CLINIC', isEnabled: true } },
            },
          },
          select: { tenantId: true },
        });
        clinicTenantId = clinicMembership?.tenantId || null;
      }

      if (clinicTenantId && !clinicBranchId && doctorUser) {
        const doctorBranchRole = await this.prisma.userRole.findFirst({
          where: {
            userId: doctorUser.id,
            tenantId: clinicTenantId,
            branch: { tenantId: clinicTenantId, moduleKey: 'CLINIC', status: 'ACTIVE' },
          },
          select: { branchId: true },
        });
        clinicBranchId = doctorBranchRole?.branchId || null;

        if (!clinicBranchId) {
          const doctorBranch = await this.prisma.userBranch.findFirst({
            where: {
              userId: doctorUser.id,
              branch: { tenantId: clinicTenantId, moduleKey: 'CLINIC', status: 'ACTIVE' },
            },
            orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
            select: { branchId: true },
          });
          clinicBranchId = doctorBranch?.branchId || null;
        }
      }

      const targetTenantId = clinicTenantId || workOrder.tenantId;

      // 1. Notify the assigned Integrated Clinic Doctor (responsible for Start & End actions)
      if (doctorUser) {
        await this.notificationsService.create({
          tenantId: targetTenantId,
          userId: doctorUser.id,
          moduleKey: 'CLINIC',
          type: 'WORK_ORDER',
          title: 'External Verification Ready',
          body: `Work Order "${workOrder.folioNumber}" is ready for your External Verification (${extProcess.processName}).`,
          data: {
            templateKey: 'EXTERNAL_VERIFICATION_DOCTOR_READY',
            workOrderId: workOrder.id,
            processId: extProcess.id,
            folioNumber: workOrder.folioNumber,
            processName: extProcess.processName,
            doctorName: doctorRecord.name,
            targetModule: 'CLINIC',
          },
        });

        this.notificationsGateway.sendToUser(doctorUser.id, 'work_order:updated', {
          workOrderId: workOrder.id,
          folioNumber: workOrder.folioNumber,
          processId: extProcess.id,
          status: WorkOrderStatus.EXTERNAL_VERIFICATION,
        });
        this.notificationsGateway.sendToUser(doctorUser.id, 'notification:refresh', {});
      } else {
        this.logger.warn(
          `Cannot notify Integrated Doctor "${doctorRecord.name}" (${doctorRecord.id}) for WO ${workOrder.folioNumber}: no active Clinic user match found.`,
        );
      }

      // 2. Notify active Clinic Admin(s) of the Clinic branch so they can view the WO
      if (clinicTenantId) {
        const clinicAdminRoleSlugs = ['clinic-admin', 'clinic_admin'];
        const clinicAdminRoleFilter = {
          OR: [
            { slug: { in: clinicAdminRoleSlugs } },
            { name: { contains: 'clinic admin', mode: 'insensitive' as const } },
          ],
        };
        const roleHolders = await this.prisma.userRole.findMany({
          where: {
            tenantId: clinicTenantId,
            role: clinicAdminRoleFilter,
            user: {
              status: UserStatus.ACTIVE,
              memberships: { some: { tenantId: clinicTenantId, status: UserStatus.ACTIVE } },
            },
            ...(clinicBranchId
              ? {
                  OR: [
                    { branchId: clinicBranchId },
                    {
                      branchId: null,
                      user: { userBranches: { some: { branchId: clinicBranchId } } },
                    },
                  ],
                }
              : {}),
          },
          select: { userId: true },
        });

        const clinicAdminIds = new Set<string>(roleHolders.map((r) => r.userId));

        if (clinicAdminIds.size === 0 && clinicBranchId) {
          const branchAdmins = await this.prisma.userBranch.findMany({
            where: {
              branchId: clinicBranchId,
              user: {
                status: UserStatus.ACTIVE,
                memberships: { some: { tenantId: clinicTenantId, status: UserStatus.ACTIVE } },
                userRoles: {
                  some: {
                    tenantId: clinicTenantId,
                    role: clinicAdminRoleFilter,
                  },
                },
              },
            },
            select: { userId: true },
          });
          for (const ba of branchAdmins) {
            clinicAdminIds.add(ba.userId);
          }
        }

        for (const adminId of clinicAdminIds) {
          if (doctorUser && adminId === doctorUser.id) continue;
          try {
            await this.notificationsService.create({
              tenantId: clinicTenantId,
              userId: adminId,
              moduleKey: 'CLINIC',
              type: 'WORK_ORDER',
              title: 'External Verification Started',
              body: `Work Order "${workOrder.folioNumber}" has entered External Verification (${extProcess.processName}) for Dr. "${doctorRecord.name}".`,
              data: {
                templateKey: 'EXTERNAL_VERIFICATION_CLINIC_ADMIN_READY',
                workOrderId: workOrder.id,
                processId: extProcess.id,
                folioNumber: workOrder.folioNumber,
                processName: extProcess.processName,
                doctorName: doctorRecord.name,
                targetModule: 'CLINIC',
              },
            });

            this.notificationsGateway.sendToUser(adminId, 'work_order:updated', {
              workOrderId: workOrder.id,
              folioNumber: workOrder.folioNumber,
              processId: extProcess.id,
              status: WorkOrderStatus.EXTERNAL_VERIFICATION,
            });
            this.notificationsGateway.sendToUser(adminId, 'notification:refresh', {});
          } catch (adminNotifErr) {
            this.logger.warn(
              `Failed to notify Clinic Admin ${adminId} for External Verification: ${(adminNotifErr as any)?.message || adminNotifErr}`,
            );
          }
        }
      }

      if (targetTenantId !== workOrder.tenantId) {
        this.notificationsGateway.sendToTenant(targetTenantId, 'work_order:updated', {
          workOrderId: workOrder.id,
          folioNumber: workOrder.folioNumber,
          processId: extProcess.id,
          status: WorkOrderStatus.EXTERNAL_VERIFICATION,
        });
      }
    } catch (err) {
      this.logger.warn(
        `Failed to notify Integrated Doctor / Clinic Admin for External Verification: ${(err as any)?.message || err}`,
      );
    }
  }
}

