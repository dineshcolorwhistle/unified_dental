import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import {
  resolveActorAssignedBranchId,
  resolveActorRoleMatch,
  resolveActorTenantAdmin,
} from '../../../shared/common/utils/actor-scope.util';
import {
  QueryIncomeRecordsDto,
  AddServiceLineDto,
  UpdateServiceLineDto,
  AddProductLineDto,
  UpdateProductLineDto,
  AddIncomePaymentDto,
  CreateInventoryIncomeDto,
} from './dto';
import { Prisma } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { NotificationsGateway } from '../../../core/notifications/notifications.gateway';

@Injectable()
export class IncomeService {
  private readonly logger = new Logger(IncomeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  /**
   * Acquires an exclusive row-level lock on the target IncomeRecord inside an active
   * transaction so concurrent service/product/payment updates serialize deterministically.
   */
  private async lockIncomeRecordInTx(
    tx: Prisma.TransactionClient,
    incomeRecordId: string,
    tenantId: string,
  ): Promise<void> {
    await tx.$queryRaw`SELECT id FROM income_records WHERE id = ${incomeRecordId} AND tenant_id = ${tenantId} FOR UPDATE`;
  }

  /**
   * Re-checks mutable status after acquiring the IncomeRecord lock inside a transaction
   * to prevent race conditions against concurrent End Appointment or Finalize actions.
   */
  private async assertMutableRecordInTx(
    tx: Prisma.TransactionClient,
    incomeRecordId: string,
    tenantId: string,
    options?: { forServiceLine?: boolean },
  ) {
    await this.lockIncomeRecordInTx(tx, incomeRecordId, tenantId);
    const locked = await tx.incomeRecord.findFirst({
      where: { id: incomeRecordId, tenantId },
      include: { appointment: { select: { status: true } } },
    });
    if (!locked) throw new NotFoundException('Income record not found');

    if ((locked as any).incomeType === 'INVENTORY' || !locked.appointmentId) {
      if (options?.forServiceLine) {
        throw new BadRequestException(
          'Service lines cannot be added or modified on an Inventory Income record.',
        );
      }
      if (locked.status === 'CANCELLED') {
        throw new ForbiddenException('Cannot modify products for a cancelled income record.');
      }
      if (locked.status === 'FINALIZED') {
        throw new ForbiddenException(
          'Cannot add, modify, or delete products on a finalized income record. Only payment settlements are permitted.',
        );
      }
      return locked;
    }

    const aptStatus = locked.appointment?.status;
    if (aptStatus === 'SCHEDULED') {
      throw new ForbiddenException(
        'The appointment has not started yet. Services and products cannot be managed until the appointment is In Progress.',
      );
    }
    if (aptStatus === 'CANCELLED') {
      throw new ForbiddenException('Cannot modify services or products for a cancelled appointment.');
    }
    if (aptStatus === 'COMPLETED') {
      throw new ForbiddenException(
        'Cannot add, modify, or delete services or products after the appointment has ended. Only payment settlements are permitted.',
      );
    }
    return locked;
  }

  /**
   * Broadcasts synchronized real-time updates for both Appointment Income pages
   * and clinic dashboards/listings whenever income lines, totals, or payments change.
   */
  private emitIncomeRealtimeUpdate(params: {
    tenantId: string;
    type:
      | 'income_created'
      | 'income_service_added'
      | 'income_service_updated'
      | 'income_service_completed'
      | 'income_service_deleted'
      | 'income_product_added'
      | 'income_product_updated'
      | 'income_product_deleted'
      | 'income_payment_added'
      | 'income_finalized'
      | 'inventory_income_created';
    actorId: string;
    record: {
      id: string;
      appointmentId?: string | null;
      incomeType?: string | null;
      branchId?: string | null;
      doctorId?: string | null;
      totalServices?: any;
      totalProducts?: any;
      grandTotal?: any;
      totalPaid?: any;
      balanceDue?: any;
    };
    lineId?: string;
  }) {
    try {
      const eventId = uuidv4();
      const emittedAt = new Date().toISOString();
      const payload = {
        eventId,
        emittedAt,
        type: params.type,
        incomeRecordId: params.record.id,
        appointmentId: params.record.appointmentId || null,
        incomeType: (params.record.incomeType || 'APPOINTMENT') as 'APPOINTMENT' | 'INVENTORY',
        branchId: params.record.branchId || null,
        doctorId: params.record.doctorId || null,
        actorId: params.actorId,
        lineId: params.lineId || null,
        totals: {
          totalServices: Number(params.record.totalServices || 0),
          totalProducts: Number(params.record.totalProducts || 0),
          grandTotal: Number(params.record.grandTotal || 0),
          totalPaid: Number(params.record.totalPaid || 0),
          balanceDue: Number(params.record.balanceDue || 0),
        },
      };

      const targetUsers = params.record.doctorId ? [params.record.doctorId] : [];
      this.notificationsGateway.emitClinicSync({
        tenantId: params.tenantId,
        event: 'clinic:income_updated',
        payload,
        userIds: targetUsers,
      });
      this.notificationsGateway.emitClinicSync({
        tenantId: params.tenantId,
        event: 'clinic:dashboard_updated',
        payload,
        userIds: targetUsers,
      });
    } catch (err: any) {
      this.logger.warn(`Failed to broadcast income real-time update: ${err.message}`);
    }
  }

  /**
   * Verify branch + strict Clinic Doctor ownership before reading an IncomeRecord.
   */
  private async assertCanReadIncomeRecord(
    record: {
      id: string;
      branchId?: string | null;
      doctorId?: string | null;
      incomeType?: string | null;
    },
    tenantId: string,
    actor?: AuthenticatedUser,
  ) {
    if (!actor) return;

    const isAdmin = await this.isTenantAdmin(actor, tenantId);
    if (!isAdmin) {
      const actorBranchId = await this.resolveClinicBranch(actor, tenantId);
      if (!actorBranchId || (record.branchId && record.branchId !== actorBranchId)) {
        throw new ForbiddenException('You do not have access to income records outside your branch.');
      }

      if (await this.isStrictClinicDoctor(actor, tenantId)) {
        if ((record as any).incomeType !== 'APPOINTMENT' || record.doctorId !== actor.id) {
          throw new ForbiddenException('Doctors can only view Appointment Income records assigned to them.');
        }
      }
    }
  }

  /**
   * Enforce Appointment Income vs Inventory Income role-based editing rules:
   * - APPOINTMENT income:
   *   - ONLY the assigned doctor (`clinic-doctor` with `record.doctorId === actor.id`) can manage services & inventory items.
   *   - Clinic Admin, other doctors, and non-doctor staff are blocked (`403 Forbidden`).
   *   - Appointment MUST be `IN_PROGRESS`.
   * - INVENTORY income:
   *   - Service lines are disallowed; doctors cannot manage direct inventory sales.
   *   - Clinic Admin/operators can manage products prior to `FINALIZED` or `CANCELLED`.
   */
  private async assertAppointmentActive(
    incomeRecordId: string,
    tenantId: string,
    actor: AuthenticatedUser,
    options?: { forServiceLine?: boolean },
  ) {
    const record = await this.prisma.incomeRecord.findFirst({
      where: { id: incomeRecordId, tenantId },
      include: { appointment: { select: { status: true } } },
    });
    if (!record) throw new NotFoundException('Income record not found');

    const isAdmin = await this.isTenantAdmin(actor, tenantId);
    if (!isAdmin) {
      const actorBranchId = await this.resolveClinicBranch(actor, tenantId);
      if (!actorBranchId || (record.branchId && record.branchId !== actorBranchId)) {
        throw new ForbiddenException('You do not have access to income records outside your branch.');
      }
    }

    const isDoctor = await this.isStrictClinicDoctor(actor, tenantId);

    if ((record as any).incomeType === 'INVENTORY' || !record.appointmentId) {
      if (options?.forServiceLine) {
        throw new BadRequestException(
          'Service lines cannot be added or modified on an Inventory Income record.',
        );
      }
      if (isDoctor) {
        throw new ForbiddenException(
          'Clinic Doctors cannot manage direct Inventory Income records.',
        );
      }
      if (record.status === 'CANCELLED') {
        throw new ForbiddenException('Cannot modify products for a cancelled income record.');
      }
      if (record.status === 'FINALIZED') {
        throw new ForbiddenException(
          'Cannot add, modify, or delete products on a finalized income record. Only payment settlements are permitted.',
        );
      }
      return record;
    }

    // APPOINTMENT income: ONLY the assigned doctor may add/edit/remove/complete services or inventory items
    if (!isDoctor || record.doctorId !== actor.id) {
      throw new ForbiddenException(
        options?.forServiceLine
          ? 'Only the doctor assigned to this appointment can manage services.'
          : 'Only the doctor assigned to this appointment can manage inventory items.',
      );
    }

    const aptStatus = record.appointment?.status;

    if (aptStatus === 'SCHEDULED') {
      throw new ForbiddenException(
        'The appointment has not started yet. Services and products cannot be managed until the appointment is In Progress.',
      );
    }
    if (aptStatus === 'CANCELLED') {
      throw new ForbiddenException('Cannot modify services or products for a cancelled appointment.');
    }
    if (aptStatus === 'COMPLETED') {
      throw new ForbiddenException(
        'Cannot add, modify, or delete services or products after the appointment has ended. Only payment settlements are permitted.',
      );
    }
    return record;
  }

  /**
   * Ensure payments are permitted for this income record and actor.
   * - Doctors (`clinic-doctor`) CANNOT add or process payments.
   * - APPOINTMENT: allowed when appointment is IN_PROGRESS or COMPLETED (not SCHEDULED or CANCELLED).
   * - INVENTORY: allowed whenever record is not CANCELLED.
   */
  private async assertPaymentAllowed(
    incomeRecordId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    if (await this.isStrictClinicDoctor(actor, tenantId)) {
      throw new ForbiddenException('Doctors do not have permission to add or process payments.');
    }

    const record = await this.prisma.incomeRecord.findFirst({
      where: { id: incomeRecordId, tenantId },
      include: { appointment: { select: { status: true } } },
    });
    if (!record) throw new NotFoundException('Income record not found');

    const isAdmin = await this.isTenantAdmin(actor, tenantId);
    if (!isAdmin) {
      const actorBranchId = await this.resolveClinicBranch(actor, tenantId);
      if (!actorBranchId || (record.branchId && record.branchId !== actorBranchId)) {
        throw new ForbiddenException('You do not have access to income records outside your branch.');
      }
    }

    if ((record as any).incomeType === 'INVENTORY' || !record.appointmentId) {
      if (record.status === 'CANCELLED') {
        throw new ForbiddenException('Cannot record payments for a cancelled income record.');
      }
      return record;
    }

    const aptStatus = record.appointment?.status;

    if (aptStatus === 'SCHEDULED') {
      throw new ForbiddenException(
        'The appointment has not started yet. Payments cannot be recorded until the appointment is In Progress or Completed.',
      );
    }
    if (aptStatus === 'CANCELLED') {
      throw new ForbiddenException('Cannot record payments for a cancelled appointment.');
    }
    return record;
  }

  /**
   * Normalizes a YYYY-MM-DD string or Date to UTC noon to prevent timezone date shifts
   */
  private normalizeDateToUtcNoon(dateInput?: string | Date | null): Date {
    if (!dateInput) {
      const now = new Date();
      return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12, 0, 0, 0));
    }

    if (typeof dateInput === 'string') {
      const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateInput.trim());
      if (match) {
        return new Date(
          Date.UTC(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10), 12, 0, 0, 0),
        );
      }
      const parsed = new Date(dateInput);
      if (!isNaN(parsed.getTime())) {
        return new Date(
          Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 12, 0, 0, 0),
        );
      }
      throw new BadRequestException(`Invalid date format: ${dateInput}`);
    }

    return new Date(
      Date.UTC(dateInput.getUTCFullYear(), dateInput.getUTCMonth(), dateInput.getUTCDate(), 12, 0, 0, 0),
    );
  }

  /**
   * Normalize legacy single advancePaymentId/advanceUsed or multi-advance advanceAllocations[]
   * into a deduplicated, positive list of advance allocations and their total amount.
   */
  private normalizeAdvanceAllocations(paymentInput: {
    advanceUsed?: number;
    advancePaymentId?: string;
    advanceAllocations?: Array<{ advancePaymentId: string; amountUsed: number }>;
  }): {
    allocations: Array<{ advancePaymentId: string; amountUsed: number }>;
    totalAdvanceUsed: number;
  } {
    const rawAllocations = paymentInput.advanceAllocations;
    if (rawAllocations && rawAllocations.length > 0) {
      const seen = new Set<string>();
      const allocations: Array<{ advancePaymentId: string; amountUsed: number }> = [];

      for (const item of rawAllocations) {
        if (!item?.advancePaymentId) {
          throw new BadRequestException('Each advance allocation must specify an advancePaymentId.');
        }
        if (seen.has(item.advancePaymentId)) {
          throw new BadRequestException(
            'Duplicate advance payment in allocations. Each advance payment can only be applied once per transaction.',
          );
        }
        const amt = Math.round(Number(item.amountUsed || 0) * 100) / 100;
        if (!Number.isFinite(amt) || amt <= 0) {
          throw new BadRequestException('Each selected advance allocation amount must be greater than zero.');
        }
        seen.add(item.advancePaymentId);
        allocations.push({ advancePaymentId: item.advancePaymentId, amountUsed: amt });
      }

      const totalAdvanceUsed =
        Math.round(allocations.reduce((sum, item) => sum + item.amountUsed, 0) * 100) / 100;

      const legacyAmt = Number(paymentInput.advanceUsed || 0);
      if (legacyAmt > 0 && Math.abs(legacyAmt - totalAdvanceUsed) > 0.02) {
        throw new BadRequestException(
          `Advance total ($${legacyAmt.toFixed(2)}) does not match the sum of selected advance allocations ($${totalAdvanceUsed.toFixed(2)}).`,
        );
      }

      return { allocations, totalAdvanceUsed };
    }

    const legacyAdvanceUsed = Math.round(Number(paymentInput.advanceUsed || 0) * 100) / 100;
    if (legacyAdvanceUsed > 0) {
      if (!paymentInput.advancePaymentId) {
        throw new BadRequestException('Advance payment ID is required when applying an advance.');
      }
      return {
        allocations: [{ advancePaymentId: paymentInput.advancePaymentId, amountUsed: legacyAdvanceUsed }],
        totalAdvanceUsed: legacyAdvanceUsed,
      };
    }

    return { allocations: [], totalAdvanceUsed: 0 };
  }

  /**
   * Validate income-type eligibility (doctor-based vs general) and atomically deduct balances
   * across one or more advance payments within an active transaction.
   */
  private async deductAdvancesInTx(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      patientId: string;
      incomeType: 'APPOINTMENT' | 'INVENTORY';
      doctorId: string | null;
      allocations: Array<{ advancePaymentId: string; amountUsed: number }>;
    },
  ): Promise<
    Array<{
      advancePaymentId: string;
      amountUsed: number;
      balanceBefore: number;
      balanceAfter: number;
      paymentDate: Date;
    }>
  > {
    const { tenantId, patientId, incomeType, doctorId, allocations } = params;
    if (!allocations.length) return [];

    const snapshots: Array<{
      advancePaymentId: string;
      amountUsed: number;
      balanceBefore: number;
      balanceAfter: number;
      paymentDate: Date;
    }> = [];

    for (const alloc of allocations) {
      const adv = await tx.patientAdvancePayment.findFirst({
        where: { id: alloc.advancePaymentId, tenantId, patientId },
        select: {
          id: true,
          doctorId: true,
          paymentDate: true,
          status: true,
          balanceRemaining: true,
        },
      });

      if (!adv) {
        throw new NotFoundException('Advance payment not found for selected patient.');
      }

      if (incomeType === 'INVENTORY') {
        if (adv.doctorId !== null) {
          throw new BadRequestException(
            'Only general advance payments (without an assigned doctor) can be applied to Inventory Income.',
          );
        }
      } else {
        if (!doctorId || adv.doctorId !== doctorId) {
          throw new BadRequestException(
            'Only advance payments associated with the appointment doctor can be applied to Appointment Income.',
          );
        }
      }

      if (adv.status === 'CONSUMED' || adv.status === 'CANCELLED') {
        throw new BadRequestException('Selected advance payment is no longer available.');
      }

      const balanceBefore = Math.round(Number(adv.balanceRemaining) * 100) / 100;
      if (balanceBefore + 0.001 < alloc.amountUsed) {
        throw new BadRequestException(
          `Insufficient advance balance. Available: $${balanceBefore.toFixed(2)}, Requested: $${alloc.amountUsed.toFixed(2)}`,
        );
      }

      const rawAfter = Math.max(0, Math.round((balanceBefore - alloc.amountUsed) * 100) / 100);
      const balanceAfter = rawAfter <= 0.005 ? 0 : rawAfter;
      const newStatus = balanceAfter <= 0 ? 'CONSUMED' : 'PARTIALLY_USED';

      const updateRes = await tx.patientAdvancePayment.updateMany({
        where: {
          id: adv.id,
          tenantId,
          patientId,
          balanceRemaining: { gte: new Prisma.Decimal(alloc.amountUsed.toFixed(2)) },
        },
        data: {
          balanceRemaining: new Prisma.Decimal(balanceAfter.toFixed(2)),
          status: newStatus,
        },
      });

      if (updateRes.count !== 1) {
        throw new BadRequestException(
          'Advance payment balance changed during transaction. Please refresh and try again.',
        );
      }

      snapshots.push({
        advancePaymentId: adv.id,
        amountUsed: alloc.amountUsed,
        balanceBefore,
        balanceAfter,
        paymentDate: adv.paymentDate,
      });
    }

    return snapshots;
  }

  /**
   * Persist per-advance adjustment ledger rows linked to a recorded IncomePayment.
   */
  private async recordAdvanceUsagesInTx(
    tx: Prisma.TransactionClient,
    params: {
      tenantId: string;
      incomeRecordId: string;
      incomePaymentId: string;
      usages: Array<{
        advancePaymentId: string;
        amountUsed: number;
        balanceBefore: number;
        balanceAfter: number;
      }>;
    },
  ): Promise<void> {
    const { tenantId, incomeRecordId, incomePaymentId, usages } = params;
    for (const usage of usages) {
      await (tx as any).incomePaymentAdvanceUsage.create({
        data: {
          tenantId,
          incomeRecordId,
          incomePaymentId,
          advancePaymentId: usage.advancePaymentId,
          amountUsed: new Prisma.Decimal(usage.amountUsed.toFixed(2)),
          balanceBefore: new Prisma.Decimal(usage.balanceBefore.toFixed(2)),
          balanceAfter: new Prisma.Decimal(usage.balanceAfter.toFixed(2)),
        },
      });
    }
  }

  /**
   * Generate sequential yearly income reference number (e.g. INC-2026-0001)
   */
  private async generateIncomeNumber(
    tenantId: string,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<string> {
    const currentYear = new Date().getFullYear();
    const prefix = `INC-${currentYear}-`;

    const lastRecord = await (client as any).incomeRecord.findFirst({
      where: {
        tenantId,
        incomeNumber: { startsWith: prefix },
      },
      orderBy: { incomeNumber: 'desc' },
      select: { incomeNumber: true },
    });

    let nextSeq = 1;
    if (lastRecord?.incomeNumber) {
      const parts = String(lastRecord.incomeNumber).split('-');
      const numPart = parseInt(parts[2], 10);
      if (!isNaN(numPart)) {
        nextSeq = numPart + 1;
      }
    }

    return `${prefix}${nextSeq.toString().padStart(4, '0')}`;
  }

  /**
   * Resolve Clinic branch ID for actor
   */
  private async resolveClinicBranch(
    actor: AuthenticatedUser,
    tenantId: string,
    requestedBranchId?: string,
    fallbackBranchId?: string | null,
  ): Promise<string | null> {
    const isAdmin = await this.isTenantAdmin(actor, tenantId);

    if (isAdmin) {
      if (requestedBranchId && requestedBranchId !== 'all') {
        const branch = await this.prisma.branch.findFirst({
          where: { id: requestedBranchId, tenantId, moduleKey: 'CLINIC' },
        });
        if (!branch) {
          throw new BadRequestException('Selected clinic branch is invalid or does not belong to this organization.');
        }
        return branch.id;
      }
      if (fallbackBranchId) {
        return fallbackBranchId;
      }
      const firstBranch = await this.prisma.branch.findFirst({
        where: { tenantId, moduleKey: 'CLINIC', status: 'ACTIVE' },
        select: { id: true },
      });
      return firstBranch?.id || null;
    }

    const assignedBranchId = await resolveActorAssignedBranchId(
      this.prisma,
      actor,
      tenantId,
      'CLINIC',
    );
    return assignedBranchId || fallbackBranchId || null;
  }

  /**
   * Check whether actor is restricted strictly to Clinic Doctor role
   */
  private async isStrictClinicDoctor(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    if (actor.isSuperAdmin) return false;
    if (await this.isTenantAdmin(actor, tenantId)) return false;

    const hasOperationalRole = await resolveActorRoleMatch(
      this.prisma,
      actor,
      tenantId,
      ['clinic-admin', 'clinic-staff'],
      ['clinic admin', 'clinic-admin', 'clinic staff', 'clinic-staff'],
    );
    if (hasOperationalRole) return false;

    return resolveActorRoleMatch(
      this.prisma,
      actor,
      tenantId,
      ['clinic-doctor', 'doctor', 'dentist'],
      ['doctor', 'clinic doctor', 'clinic-doctor'],
    );
  }

  /**
   * Helper to check admin status
   */
  private async isTenantAdmin(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    return resolveActorTenantAdmin(this.prisma, actor, tenantId);
  }

  /**
   * Helper to recalculate IncomeRecord totals.
   * NOTE: ONLY COMPLETED service lines contribute to totalServices and grandTotal!
   */
  async recalculateTotals(
    incomeRecordId: string,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<any> {
    const serviceLines = await client.incomeServiceLine.findMany({
      where: { incomeRecordId },
    });

    const productLines = await client.incomeProductLine.findMany({
      where: { incomeRecordId },
    });

    const payments = await client.incomePayment.findMany({
      where: { incomeRecordId },
    });

    // Only completed services contribute to billable total
    let totalServices = 0;
    let totalDiscount = 0;

    for (const line of serviceLines) {
      if (line.isCompleted) {
        totalServices += Number(line.lineTotal);
        totalDiscount += Number(line.discountAmount);
      }
    }

    let totalProducts = 0;
    for (const p of productLines) {
      totalProducts += Number(p.lineTotal);
    }

    const grandTotal = totalServices + totalProducts;

    let totalPaid = 0;
    for (const pay of payments) {
      totalPaid += Number(pay.amount) + Number(pay.advanceUsed || 0);
    }

    const balanceDue = Math.max(0, grandTotal - totalPaid);

    const updated = await client.incomeRecord.update({
      where: { id: incomeRecordId },
      data: {
        totalServices: new Prisma.Decimal(totalServices.toFixed(2)),
        totalProducts: new Prisma.Decimal(totalProducts.toFixed(2)),
        totalDiscount: new Prisma.Decimal(totalDiscount.toFixed(2)),
        grandTotal: new Prisma.Decimal(grandTotal.toFixed(2)),
        totalPaid: new Prisma.Decimal(totalPaid.toFixed(2)),
        balanceDue: new Prisma.Decimal(balanceDue.toFixed(2)),
      },
    });

    // Settle individual line payment statuses based on payments received
    await this.updatePaymentStatuses(incomeRecordId, client);

    return updated;
  }

  /**
   * Helper to update line payment statuses accurately based on received payments and completion
   */
  async updatePaymentStatuses(
    incomeRecordId: string,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<void> {
    const serviceLines = await client.incomeServiceLine.findMany({
      where: { incomeRecordId },
      orderBy: { createdAt: 'asc' },
    });

    const productLines = await client.incomeProductLine.findMany({
      where: { incomeRecordId },
      orderBy: { createdAt: 'asc' },
    });

    const payments = await client.incomePayment.findMany({
      where: { incomeRecordId },
    });

    let servicesPaymentPool = 0;
    let productsPaymentPool = 0;
    let bothPaymentPool = 0;

    for (const pay of payments) {
      const totalAmount = Number(pay.amount) + Number(pay.advanceUsed || 0);
      if (pay.allocation === 'SERVICES') {
        servicesPaymentPool += totalAmount;
      } else if (pay.allocation === 'PRODUCTS') {
        productsPaymentPool += totalAmount;
      } else {
        bothPaymentPool += totalAmount;
      }
    }

    // 1. Pay products from products pool first, then from both pool
    let remainingProdFunds = productsPaymentPool;
    for (const prod of productLines) {
      const cost = Number(prod.lineTotal);
      if (remainingProdFunds >= cost) {
        remainingProdFunds -= cost;
        await client.incomeProductLine.update({
          where: { id: prod.id },
          data: { paymentStatus: 'PAID' },
        });
      } else if (remainingProdFunds + bothPaymentPool >= cost) {
        const fromBoth = cost - remainingProdFunds;
        remainingProdFunds = 0;
        bothPaymentPool -= fromBoth;
        await client.incomeProductLine.update({
          where: { id: prod.id },
          data: { paymentStatus: 'PAID' },
        });
      } else {
        await client.incomeProductLine.update({
          where: { id: prod.id },
          data: { paymentStatus: 'PENDING' },
        });
      }
    }

    // 2. Pay completed services from services pool, then from remaining both pool
    let remainingSvcFunds = servicesPaymentPool + bothPaymentPool;
    for (const line of serviceLines) {
      // Uncompleted services cannot be paid
      if (!line.isCompleted) {
        if (line.paymentStatus !== 'PENDING') {
          await client.incomeServiceLine.update({
            where: { id: line.id },
            data: { paymentStatus: 'PENDING' },
          });
        }
        continue;
      }

      const cost = Number(line.lineTotal);
      if (remainingSvcFunds >= cost) {
        remainingSvcFunds -= cost;
        await client.incomeServiceLine.update({
          where: { id: line.id },
          data: { paymentStatus: 'PAID' },
        });
      } else {
        await client.incomeServiceLine.update({
          where: { id: line.id },
          data: { paymentStatus: 'PENDING' },
        });
      }
    }
  }

  /**
   * Helper to write income audit entry
   */
  private async writeAudit(
    tenantId: string,
    incomeRecordId: string,
    userId: string,
    action: string,
    resourceType: string,
    resourceId?: string,
    oldValues?: any,
    newValues?: any,
    description?: string,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    try {
      await client.incomeAudit.create({
        data: {
          tenantId,
          incomeRecordId,
          userId,
          action,
          resourceType,
          resourceId,
          oldValues: oldValues ? (oldValues as any) : undefined,
          newValues: newValues ? (newValues as any) : undefined,
          description,
        },
      });
    } catch (err: any) {
      this.logger.error(`Failed to write income audit: ${err.message}`);
    }
  }

  /**
   * List all income records with pagination and filters
   */
  async findAll(tenantId: string, query: QueryIncomeRecordsDto, actor: AuthenticatedUser) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const where: Prisma.IncomeRecordWhereInput = { tenantId };
    const andConditions: Prisma.IncomeRecordWhereInput[] = [];

    const isAdmin = await this.isTenantAdmin(actor, tenantId);
    const isDoctor = await this.isStrictClinicDoctor(actor, tenantId);

    if (!isAdmin) {
      const actorBranchId = await this.resolveClinicBranch(actor, tenantId);
      if (!actorBranchId) {
        return {
          records: [],
          total: 0,
          page,
          limit,
          totalPages: 1,
          summary: {
            totalRecords: 0,
            totalGrandTotal: 0,
            totalCollected: 0,
            totalPendingBalance: 0,
            paidCount: 0,
            partialCount: 0,
            pendingCount: 0,
          },
        };
      }
      where.branchId = actorBranchId;
    } else if (query.branchId && query.branchId !== 'all') {
      where.branchId = query.branchId;
    }

    if (isDoctor) {
      where.doctorId = actor.id;
      (where as any).incomeType = 'APPOINTMENT';
    } else {
      if (query.doctorId && query.doctorId !== 'ALL') {
        where.doctorId = query.doctorId;
      }

      if (query.incomeType && query.incomeType !== 'ALL') {
        if (query.incomeType === 'APPOINTMENT' || query.incomeType === 'INVENTORY') {
          (where as any).incomeType = query.incomeType;
        }
      }
    }

    if (query.status && query.status !== 'ALL') {
      if (query.status === 'NOT_STARTED') {
        andConditions.push({
          incomeType: 'APPOINTMENT' as any,
          appointment: { status: 'SCHEDULED' },
        });
      } else if (query.status === 'IN_PROGRESS') {
        andConditions.push({
          incomeType: 'APPOINTMENT' as any,
          appointment: { status: { not: 'SCHEDULED' } },
          serviceLines: { none: { isCompleted: true } },
          productLines: { none: {} },
          totalPaid: { equals: 0 },
          grandTotal: { equals: 0 },
        });
      } else if (query.status === 'PAID') {
        andConditions.push({
          OR: [
            { incomeType: 'INVENTORY' as any },
            { appointment: { status: { not: 'SCHEDULED' } } },
          ],
          totalPaid: { gt: 0 },
          balanceDue: { lte: 0 },
        });
      } else if (query.status === 'PARTIAL') {
        andConditions.push({
          OR: [
            { incomeType: 'INVENTORY' as any },
            { appointment: { status: { not: 'SCHEDULED' } } },
          ],
          totalPaid: { gt: 0 },
          balanceDue: { gt: 0 },
        });
      } else if (query.status === 'PENDING') {
        andConditions.push({
          OR: [
            { incomeType: 'INVENTORY' as any },
            { appointment: { status: { not: 'SCHEDULED' } } },
          ],
          totalPaid: { equals: 0 },
        });
        andConditions.push({
          OR: [
            { grandTotal: { gt: 0 } },
            { serviceLines: { some: { isCompleted: true } } },
            { productLines: { some: {} } },
          ],
        });
      } else {
        where.status = query.status;
      }
    }

    if (query.startDate || query.endDate) {
      const dateFilter: Prisma.DateTimeFilter = {};
      if (query.startDate) {
        dateFilter.gte = new Date(query.startDate + 'T00:00:00Z');
      }
      if (query.endDate) {
        dateFilter.lte = new Date(query.endDate + 'T23:59:59Z');
      }
      andConditions.push({
        OR: [
          { incomeType: 'APPOINTMENT' as any, appointment: { date: dateFilter } },
          { incomeType: 'INVENTORY' as any, incomeDate: dateFilter },
        ],
      });
    }

    if (query.search?.trim()) {
      const q = query.search.trim();
      andConditions.push({
        OR: [
          { incomeNumber: { contains: q, mode: 'insensitive' } } as any,
          { appointment: { appointmentNumber: { contains: q, mode: 'insensitive' } } },
          { patient: { firstName: { contains: q, mode: 'insensitive' } } },
          { patient: { fatherLastName: { contains: q, mode: 'insensitive' } } },
          { patient: { recordNumber: { contains: q, mode: 'insensitive' } } },
          { doctor: { name: { contains: q, mode: 'insensitive' } } },
          { productLines: { some: { productName: { contains: q, mode: 'insensitive' } } } },
        ],
      });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const appendWhereConditions = (...extras: Prisma.IncomeRecordWhereInput[]): Prisma.IncomeRecordWhereInput => ({
      ...where,
      AND: [...andConditions, ...extras],
    });

    const [total, records, aggTotals, paidCount, partialCount, pendingCount] = await Promise.all([
      this.prisma.incomeRecord.count({ where }),
      this.prisma.incomeRecord.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          appointment: {
            select: {
              id: true,
              appointmentNumber: true,
              date: true,
              startTime: true,
              endTime: true,
              status: true,
              expectedAmount: true,
            },
          },
          serviceLines: {
            select: {
              id: true,
              isCompleted: true,
            },
          },
          productLines: {
            select: {
              id: true,
              productName: true,
              quantity: true,
            },
          },
          patient: {
            select: {
              id: true,
              recordNumber: true,
              firstName: true,
              fatherLastName: true,
              motherLastName: true,
              phoneNumber: true,
            },
          },
          doctor: {
            select: {
              id: true,
              name: true,
              email: true,
              colorCode: true,
            },
          },
          createdBy: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      }),
      this.prisma.incomeRecord.aggregate({
        where,
        _sum: {
          grandTotal: true,
          totalPaid: true,
          balanceDue: true,
        },
      }),
      this.prisma.incomeRecord.count({
        where: appendWhereConditions({
          OR: [
            { incomeType: 'INVENTORY' as any },
            { appointment: { status: { not: 'SCHEDULED' } } },
          ],
          totalPaid: { gt: 0 },
          balanceDue: { lte: 0 },
        }),
      }),
      this.prisma.incomeRecord.count({
        where: appendWhereConditions({
          OR: [
            { incomeType: 'INVENTORY' as any },
            { appointment: { status: { not: 'SCHEDULED' } } },
          ],
          totalPaid: { gt: 0 },
          balanceDue: { gt: 0 },
        }),
      }),
      this.prisma.incomeRecord.count({
        where: appendWhereConditions(
          {
            OR: [
              { incomeType: 'INVENTORY' as any },
              { appointment: { status: { not: 'SCHEDULED' } } },
            ],
            totalPaid: { equals: 0 },
          },
          {
            OR: [
              { grandTotal: { gt: 0 } },
              { serviceLines: { some: { isCompleted: true } } },
              { productLines: { some: {} } },
            ],
          },
        ),
      }),
    ]);

    const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

    return {
      records,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      summary: {
        totalRecords: total,
        totalGrandTotal: round2(Number(aggTotals._sum.grandTotal || 0)),
        totalCollected: round2(Number(aggTotals._sum.totalPaid || 0)),
        totalPendingBalance: round2(Math.max(0, Number(aggTotals._sum.balanceDue || 0))),
        paidCount,
        partialCount,
        pendingCount,
      },
    };
  }

  /**
   * Create a direct Inventory Income record without linking an appointment
   */
  async createInventoryIncome(
    dto: CreateInventoryIncomeDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    if (await this.isStrictClinicDoctor(actor, tenantId)) {
      throw new ForbiddenException('Clinic Doctors do not have permission to create direct Inventory Income records.');
    }

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('At least one inventory item is required.');
    }

    // Validate patient
    const patient = await this.prisma.patient.findFirst({
      where: { id: dto.patientId, tenantId },
      select: {
        id: true,
        firstName: true,
        fatherLastName: true,
        recordNumber: true,
        branchId: true,
      },
    });
    if (!patient) {
      throw new NotFoundException('Selected patient not found in this organization.');
    }

    // Validate doctor
    const doctor = await this.prisma.user.findFirst({
      where: {
        id: dto.doctorId,
        memberships: { some: { tenantId } },
      },
      select: { id: true, name: true },
    });
    if (!doctor) {
      throw new NotFoundException('Selected doctor not found in this organization.');
    }

    // Aggregate quantities per inventoryItemId to protect against duplicate line stock bypass
    const consolidatedItems = new Map<
      string,
      { inventoryItemId: string; quantity: number; unitPrice?: number }
    >();
    for (const raw of dto.items) {
      const qty = Math.floor(Number(raw.quantity) || 0);
      if (qty < 1) {
        throw new BadRequestException('Item quantity must be at least 1.');
      }
      const existing = consolidatedItems.get(raw.inventoryItemId);
      if (existing) {
        existing.quantity += qty;
        if (raw.unitPrice !== undefined) {
          existing.unitPrice = Number(raw.unitPrice);
        }
      } else {
        consolidatedItems.set(raw.inventoryItemId, {
          inventoryItemId: raw.inventoryItemId,
          quantity: qty,
          unitPrice: raw.unitPrice !== undefined ? Number(raw.unitPrice) : undefined,
        });
      }
    }

    const itemEntries = Array.from(consolidatedItems.values());
    const incomeDate = this.normalizeDateToUtcNoon(dto.incomeDate);
    const isAdmin = await this.isTenantAdmin(actor, tenantId);
    const resolvedBranchId = await this.resolveClinicBranch(
      actor,
      tenantId,
      dto.branchId,
      patient.branchId,
    );

    const lowStockAlerts: Array<{
      productName: string;
      quantityAdded: number;
      remainingStock: number;
      minQuantity: number;
      isOutOfStock: boolean;
    }> = [];

    const createdRecordId = await this.prisma.$transaction(async (tx) => {
      const incomeNumber = await this.generateIncomeNumber(tenantId, tx);

      // Validate and deduct stock for each inventory item
      const linePayloads: Array<{
        inventoryItemId: string;
        productName: string;
        quantity: number;
        unitPrice: number;
        lineTotal: number;
        branchId: string;
      }> = [];

      let totalProducts = 0;

      for (const entry of itemEntries) {
        const item = await tx.inventoryItem.findFirst({
          where: { id: entry.inventoryItemId, tenantId },
        });
        if (!item) {
          throw new NotFoundException(`Inventory item '${entry.inventoryItemId}' not found.`);
        }
        if (item.moduleKey !== 'CLINIC') {
          throw new BadRequestException(
            `Inventory item '${item.name}' does not belong to the Clinic module.`,
          );
        }
        if (item.status === 'DISCONTINUED') {
          throw new BadRequestException(
            `Inventory item '${item.name}' is discontinued and cannot be sold.`,
          );
        }
        if (!isAdmin && resolvedBranchId && item.branchId !== resolvedBranchId) {
          throw new ForbiddenException(
            `Inventory item '${item.name}' belongs to a different branch.`,
          );
        }
        if (item.quantity < entry.quantity) {
          throw new BadRequestException(
            `Insufficient inventory stock for '${item.name}'. Available: ${item.quantity}, Requested: ${entry.quantity}`,
          );
        }

        const prevQty = item.quantity;
        const newQty = prevQty - entry.quantity;
        const nextStatus =
          newQty === 0
            ? 'OUT_OF_STOCK'
            : newQty <= item.minQuantity
            ? 'LOW_STOCK'
            : 'IN_STOCK';

        await tx.inventoryItem.update({
          where: { id: item.id },
          data: {
            quantity: newQty,
            status: nextStatus,
          },
        });

        await tx.inventoryActivity.create({
          data: {
            tenantId,
            itemId: item.id,
            userId: actor.id,
            action: 'STOCK_ADJUSTED',
            quantityChanged: -entry.quantity,
            previousQuantity: prevQty,
            newQuantity: newQty,
            reason: `Sold via Inventory Income ${incomeNumber}`,
          },
        });

        if (newQty <= item.minQuantity) {
          lowStockAlerts.push({
            productName: item.name,
            quantityAdded: entry.quantity,
            remainingStock: newQty,
            minQuantity: item.minQuantity,
            isOutOfStock: newQty === 0,
          });
        }

        const unitPrice =
          entry.unitPrice !== undefined ? Number(entry.unitPrice) : Number(item.unitPrice);
        const lineTotal = unitPrice * entry.quantity;
        totalProducts += lineTotal;

        linePayloads.push({
          inventoryItemId: item.id,
          productName: item.name,
          quantity: entry.quantity,
          unitPrice,
          lineTotal,
          branchId: item.branchId,
        });
      }

      const grandTotal = totalProducts;
      const effectiveBranchId = resolvedBranchId || linePayloads[0]?.branchId || null;

      // Validate payment details if supplied
      let payAmount = 0;
      let advanceUsed = 0;
      let totalPaid = 0;
      let paymentMethod: { id: string; name: string; type: string } | null = null;
      let paymentDate = incomeDate;
      let advanceAllocations: Array<{ advancePaymentId: string; amountUsed: number }> = [];
      let appliedAdvanceUsages: Array<{
        advancePaymentId: string;
        amountUsed: number;
        balanceBefore: number;
        balanceAfter: number;
        paymentDate: Date;
      }> = [];

      if (dto.payment) {
        payAmount = Math.round(Number(dto.payment.amount || 0) * 100) / 100;
        const normalizedAdv = this.normalizeAdvanceAllocations(dto.payment);
        advanceAllocations = normalizedAdv.allocations;
        advanceUsed = normalizedAdv.totalAdvanceUsed;
        totalPaid = Math.round((payAmount + advanceUsed) * 100) / 100;

        if (totalPaid <= 0) {
          throw new BadRequestException(
            'Payment amount or advance applied must be greater than zero when recording a payment.',
          );
        }

        if (totalPaid > grandTotal + 0.01) {
          throw new BadRequestException(
            `Total payment ($${totalPaid.toFixed(2)}) cannot exceed the inventory total ($${grandTotal.toFixed(2)}).`,
          );
        }

        if (payAmount > 0 && !dto.payment.paymentMethodId) {
          throw new BadRequestException('Payment method is required when recording a cash or card payment.');
        }

        if (dto.payment.paymentMethodId) {
          const foundMethod = await tx.paymentMethod.findFirst({
            where: { id: dto.payment.paymentMethodId, tenantId },
            select: { id: true, name: true, type: true },
          });
          if (!foundMethod) {
            throw new NotFoundException('Selected payment method not found.');
          }
          if (foundMethod.type !== 'INCOME' && foundMethod.type !== 'BOTH') {
            throw new BadRequestException('Selected payment method is not configured for Income.');
          }
          paymentMethod = foundMethod;
        }

        if (advanceAllocations.length > 0) {
          appliedAdvanceUsages = await this.deductAdvancesInTx(tx, {
            tenantId,
            patientId: patient.id,
            incomeType: 'INVENTORY',
            doctorId: null,
            allocations: advanceAllocations,
          });
        }

        if (dto.payment.paymentDate) {
          paymentDate = this.normalizeDateToUtcNoon(dto.payment.paymentDate);
        }
      }

      const balanceDue = Math.max(0, grandTotal - totalPaid);
      const recordStatus = balanceDue <= 0 && totalPaid > 0 ? 'FINALIZED' : 'DRAFT';

      const createdRecord = await (tx as any).incomeRecord.create({
        data: {
          tenantId,
          branchId: effectiveBranchId,
          incomeNumber,
          incomeType: 'INVENTORY',
          incomeDate,
          appointmentId: null,
          patientId: patient.id,
          doctorId: doctor.id,
          status: recordStatus,
          notes: dto.notes?.trim() || null,
          totalServices: new Prisma.Decimal('0.00'),
          totalProducts: new Prisma.Decimal(totalProducts.toFixed(2)),
          totalDiscount: new Prisma.Decimal('0.00'),
          grandTotal: new Prisma.Decimal(grandTotal.toFixed(2)),
          totalPaid: new Prisma.Decimal(totalPaid.toFixed(2)),
          balanceDue: new Prisma.Decimal(balanceDue.toFixed(2)),
          createdById: actor.id,
        },
      });

      for (const lp of linePayloads) {
        await tx.incomeProductLine.create({
          data: {
            tenantId,
            incomeRecordId: createdRecord.id,
            inventoryItemId: lp.inventoryItemId,
            productName: lp.productName,
            quantity: lp.quantity,
            unitPrice: new Prisma.Decimal(lp.unitPrice.toFixed(2)),
            lineTotal: new Prisma.Decimal(lp.lineTotal.toFixed(2)),
            paymentStatus: 'PENDING',
          },
        });
      }

      if (totalPaid > 0) {
        const createdPayment = await (tx as any).incomePayment.create({
          data: {
            tenantId,
            incomeRecordId: createdRecord.id,
            paymentDate,
            paymentMethodId: paymentMethod ? paymentMethod.id : null,
            paymentMethodName: paymentMethod ? paymentMethod.name : 'Advance Adjustment',
            amount: new Prisma.Decimal(payAmount.toFixed(2)),
            advanceUsed: new Prisma.Decimal(advanceUsed.toFixed(2)),
            advancePaymentId:
              advanceAllocations.length === 1 ? advanceAllocations[0].advancePaymentId : null,
            allocation: 'PRODUCTS',
            notes: dto.payment?.notes?.trim() || null,
            createdById: actor.id,
          },
        });

        if (appliedAdvanceUsages.length > 0) {
          await this.recordAdvanceUsagesInTx(tx, {
            tenantId,
            incomeRecordId: createdRecord.id,
            incomePaymentId: createdPayment.id,
            usages: appliedAdvanceUsages,
          });
        }
      }

      await this.updatePaymentStatuses(createdRecord.id, tx);

      const patientDisplayName = `${patient.firstName} ${patient.fatherLastName || ''}`.trim();
      await tx.incomeAudit.create({
        data: {
          tenantId,
          incomeRecordId: createdRecord.id,
          userId: actor.id,
          action: 'INCOME_RECORD_CREATED',
          resourceType: 'INCOME_RECORD',
          resourceId: createdRecord.id,
          newValues: {
            incomeType: 'INVENTORY',
            incomeNumber,
            patientName: patientDisplayName,
            doctorName: doctor.name,
            itemsCount: linePayloads.length,
            grandTotal,
            totalPaid,
            balanceDue,
          },
          description: `Created direct Inventory Income ${incomeNumber} for ${patientDisplayName} (${linePayloads.length} item(s), Total: $${grandTotal.toFixed(2)}${totalPaid > 0 ? `, Paid: $${totalPaid.toFixed(2)}` : ''})`,
        },
      });

      return createdRecord.id;
    });

    const fullRecord = await this.findOne(createdRecordId, tenantId);
    this.emitIncomeRealtimeUpdate({
      tenantId,
      type: 'inventory_income_created',
      actorId: actor.id,
      record: fullRecord,
    });
    return {
      record: fullRecord,
      lowStockAlerts,
    };
  }

  /**
   * Get or auto-create an income record for an appointment
   */
  async getOrCreateByAppointment(
    appointmentId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    if (!tenantId) throw new BadRequestException('Tenant ID is required');

    let record = await this.prisma.incomeRecord.findFirst({
      where: { appointmentId, tenantId },
      include: {
        appointment: {
          include: {
            appointmentServices: true,
          },
        },
        patient: true,
        doctor: true,
        serviceLines: {
          orderBy: { createdAt: 'asc' },
          include: {
            service: true,
            doctor: { select: { id: true, name: true } },
            completedBy: { select: { id: true, name: true } },
          },
        },
        productLines: {
          orderBy: { createdAt: 'asc' },
          include: {
            inventoryItem: {
              include: {
                category: { select: { id: true, name: true, productType: true } },
              },
            },
          },
        },
        payments: {
          orderBy: { createdAt: 'desc' },
          include: {
            paymentMethod: true,
            advancePayment: { select: { id: true, receiptNumber: true, paymentDate: true, balanceRemaining: true, doctorId: true } },
            advanceUsages: {
              orderBy: { createdAt: 'asc' },
              include: {
                advancePayment: {
                  select: { id: true, paymentDate: true, amount: true, balanceRemaining: true, doctorId: true },
                },
              },
            },
            createdBy: { select: { id: true, name: true } },
          },
        } as any,
      },
    });

    if (record) {
      await this.assertCanReadIncomeRecord(record, tenantId, actor);

      // Self-heal: If record is in DRAFT and has no service lines, but the appointment has appointmentServices, populate them atomically
      if (
        record.status === 'DRAFT' &&
        (!record.serviceLines || record.serviceLines.length === 0) &&
        record.appointment?.appointmentServices &&
        record.appointment.appointmentServices.length > 0
      ) {
        const aptServices = record.appointment.appointmentServices;
        await this.prisma.$transaction(async (tx) => {
          await this.lockIncomeRecordInTx(tx, record!.id, tenantId);
          const existingCount = await tx.incomeServiceLine.count({
            where: { incomeRecordId: record!.id },
          });
          if (existingCount > 0) return;

          for (const aptSvc of aptServices) {
            const lineTotal = Number(aptSvc.unitPrice) * (aptSvc.quantity || 1);
            await tx.incomeServiceLine.create({
              data: {
                tenantId,
                incomeRecordId: record!.id,
                doctorId: record!.doctorId,
                serviceId: aptSvc.serviceId,
                serviceName: aptSvc.serviceName,
                quantity: aptSvc.quantity || 1,
                unitPrice: aptSvc.unitPrice,
                discountType: 'PERCENTAGE',
                discountValue: 0,
                discountAmount: 0,
                lineTotal: new Prisma.Decimal(lineTotal.toFixed(2)),
                isFromAppointment: true,
                isCompleted: false,
              },
            });
          }
          await this.recalculateTotals(record!.id, tx);
        });
        return this.findOne(record.id, tenantId, actor);
      }
      return this.findOne(record.id, tenantId, actor);
    }

    // Appointment must exist
    const appointment = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, tenantId },
      include: {
        appointmentServices: true,
      },
    });

    if (!appointment) {
      throw new NotFoundException(`Appointment with ID '${appointmentId}' not found`);
    }

    const isAdmin = await this.isTenantAdmin(actor, tenantId);
    if (!isAdmin) {
      const actorBranchId = await this.resolveClinicBranch(actor, tenantId);
      if (!actorBranchId || (appointment.branchId && appointment.branchId !== actorBranchId)) {
        throw new ForbiddenException('You do not have access to appointments outside your branch.');
      }
      if (await this.isStrictClinicDoctor(actor, tenantId)) {
        if (appointment.doctorId !== actor.id) {
          throw new ForbiddenException('You can only access Appointment Income records assigned to you.');
        }
        if (appointment.status !== 'IN_PROGRESS' && appointment.status !== 'COMPLETED') {
          throw new ForbiddenException(
            'Appointment income record cannot be initialized by a doctor until the appointment is In Progress.',
          );
        }
      }
    }

    // Create DRAFT IncomeRecord atomically, handling concurrent initialization gracefully
    let createdRecordId: string;
    let newlyCreated = false;
    try {
      createdRecordId = await this.prisma.$transaction(async (tx) => {
        const created = await (tx as any).incomeRecord.create({
          data: {
            tenantId,
            branchId: appointment.branchId,
            incomeType: 'APPOINTMENT',
            incomeDate: appointment.date,
            appointmentId: appointment.id,
            patientId: appointment.patientId,
            doctorId: appointment.doctorId,
            status: 'DRAFT',
            createdById: actor.id,
          },
        });

        if (appointment.appointmentServices && appointment.appointmentServices.length > 0) {
          for (const aptSvc of appointment.appointmentServices) {
            const lineTotal = Number(aptSvc.unitPrice) * (aptSvc.quantity || 1);
            await tx.incomeServiceLine.create({
              data: {
                tenantId,
                incomeRecordId: created.id,
                doctorId: appointment.doctorId,
                serviceId: aptSvc.serviceId,
                serviceName: aptSvc.serviceName,
                quantity: aptSvc.quantity || 1,
                unitPrice: aptSvc.unitPrice,
                discountType: 'PERCENTAGE',
                discountValue: 0,
                discountAmount: 0,
                lineTotal: new Prisma.Decimal(lineTotal.toFixed(2)),
                isFromAppointment: true,
                isCompleted: false,
              },
            });
          }
          await this.recalculateTotals(created.id, tx);
        }

        await this.writeAudit(
          tenantId,
          created.id,
          actor.id,
          'INCOME_RECORD_CREATED',
          'INCOME_RECORD',
          created.id,
          null,
          { status: 'DRAFT' },
          `Income record auto-generated for appointment ${appointment.appointmentNumber}`,
          tx,
        );

        return created.id;
      });
      newlyCreated = true;
    } catch (err: any) {
      if (err?.code === 'P2002') {
        const existing = await this.prisma.incomeRecord.findFirst({
          where: { appointmentId, tenantId },
          select: { id: true },
        });
        if (!existing) throw err;
        createdRecordId = existing.id;
      } else {
        throw err;
      }
    }

    const fullRecord = await this.findOne(createdRecordId, tenantId, actor);
    if (newlyCreated) {
      this.emitIncomeRealtimeUpdate({
        tenantId,
        type: 'income_created',
        actorId: actor.id,
        record: fullRecord,
      });
    }
    return fullRecord;
  }

  /**
   * Find single income record by ID with all relations
   */
  async findOne(id: string, tenantId: string, actor?: AuthenticatedUser) {
    const record = await this.prisma.incomeRecord.findFirst({
      where: { id, tenantId },
      include: {
        appointment: {
          select: {
            id: true,
            appointmentNumber: true,
            date: true,
            startTime: true,
            endTime: true,
            durationMinutes: true,
            status: true,
            expectedAmount: true,
            actualStartTime: true,
            actualEndTime: true,
            appointmentServices: true,
          },
        },
        patient: {
          select: {
            id: true,
            recordNumber: true,
            firstName: true,
            fatherLastName: true,
            motherLastName: true,
            phoneNumber: true,
            phoneCountryCode: true,
            email: true,
          },
        },
        doctor: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
            colorCode: true,
          },
        },
        createdBy: {
          select: { id: true, name: true },
        },
        serviceLines: {
          orderBy: { createdAt: 'asc' },
          include: {
            service: { select: { id: true, name: true, price: true } },
            doctor: { select: { id: true, name: true } },
            completedBy: { select: { id: true, name: true } },
          },
        },
        productLines: {
          orderBy: { createdAt: 'asc' },
          include: {
            inventoryItem: {
              select: {
                id: true,
                name: true,
                sku: true,
                unitPrice: true,
                quantity: true,
                minQuantity: true,
                brand: true,
                supplier: true,
                status: true,
                expiryDate: true,
                description: true,
                moduleKey: true,
                branchId: true,
                category: { select: { id: true, name: true, productType: true } },
              },
            },
          },
        },
        payments: {
          orderBy: { paymentDate: 'desc' },
          include: {
            paymentMethod: { select: { id: true, name: true, type: true } },
            advancePayment: { select: { id: true, receiptNumber: true, paymentDate: true, balanceRemaining: true, doctorId: true } },
            advanceUsages: {
              orderBy: { createdAt: 'asc' },
              include: {
                advancePayment: {
                  select: { id: true, paymentDate: true, amount: true, balanceRemaining: true, doctorId: true },
                },
              },
            },
            createdBy: { select: { id: true, name: true } },
          },
        } as any,
      },
    });

    if (!record) {
      throw new NotFoundException(`Income record with ID '${id}' not found`);
    }

    await this.assertCanReadIncomeRecord(record, tenantId, actor);

    return record;
  }

  /**
   * Add a service line
   */
  async addServiceLine(
    incomeRecordId: string,
    dto: AddServiceLineDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertAppointmentActive(incomeRecordId, tenantId, actor, { forServiceLine: true });

    const service = await this.prisma.service.findFirst({
      where: { id: dto.serviceId, tenantId },
    });
    if (!service) throw new NotFoundException('Service not found');

    const lineId = await this.prisma.$transaction(async (tx) => {
      const record = await this.assertMutableRecordInTx(tx, incomeRecordId, tenantId, {
        forServiceLine: true,
      });

      const doctorId = dto.doctorId || record.doctorId;

      // Check doctor custom price if unitPrice not explicitly provided
      let unitPrice = dto.unitPrice !== undefined ? Number(dto.unitPrice) : null;
      if (unitPrice === null) {
        const doctorSvc = await tx.doctorService.findFirst({
          where: { tenantId, doctorId, serviceId: dto.serviceId },
        });
        unitPrice = doctorSvc ? Number(doctorSvc.customPrice) : Number(service.price);
      }

      const qty = dto.quantity || 1;
      const discountType = dto.discountType || 'PERCENTAGE';
      const discountValue = Number(dto.discountValue || 0);

      let discountAmount = 0;
      if (discountType === 'PERCENTAGE') {
        discountAmount = (unitPrice * qty * discountValue) / 100;
      } else {
        discountAmount = discountValue;
      }
      const lineTotal = Math.max(0, unitPrice * qty - discountAmount);

      const line = await tx.incomeServiceLine.create({
        data: {
          tenantId,
          incomeRecordId,
          doctorId,
          serviceId: dto.serviceId,
          serviceName: service.name,
          quantity: qty,
          unitPrice: new Prisma.Decimal(unitPrice.toFixed(2)),
          discountType,
          discountValue: new Prisma.Decimal(discountValue.toFixed(2)),
          discountAmount: new Prisma.Decimal(discountAmount.toFixed(2)),
          lineTotal: new Prisma.Decimal(lineTotal.toFixed(2)),
          isFromAppointment: false,
          isCompleted: false, // Starts as pending
        },
      });

      await this.recalculateTotals(incomeRecordId, tx);

      await this.writeAudit(
        tenantId,
        incomeRecordId,
        actor.id,
        'SERVICE_ADDED',
        'SERVICE_LINE',
        line.id,
        null,
        { serviceName: service.name, quantity: qty, unitPrice, lineTotal },
        `Added service ${service.name} (Qty: ${qty})`,
        tx,
      );

      return line.id;
    });

    const fullRecord = await this.findOne(incomeRecordId, tenantId);
    this.emitIncomeRealtimeUpdate({
      tenantId,
      type: 'income_service_added',
      actorId: actor.id,
      record: fullRecord,
      lineId,
    });

    return fullRecord;
  }

  /**
   * Update service line (quantity, discount)
   */
  async updateServiceLine(
    incomeRecordId: string,
    lineId: string,
    dto: UpdateServiceLineDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertAppointmentActive(incomeRecordId, tenantId, actor, { forServiceLine: true });

    await this.prisma.$transaction(async (tx) => {
      await this.assertMutableRecordInTx(tx, incomeRecordId, tenantId, {
        forServiceLine: true,
      });

      const line = await tx.incomeServiceLine.findFirst({
        where: { id: lineId, incomeRecordId, tenantId },
      });
      if (!line) throw new NotFoundException('Service line not found');

      if (line.isCompleted || line.paymentStatus === 'PAID') {
        throw new BadRequestException('Completed or paid service lines cannot be modified.');
      }

      const qty = dto.quantity !== undefined ? dto.quantity : line.quantity;
      const unitPrice = dto.unitPrice !== undefined ? Number(dto.unitPrice) : Number(line.unitPrice);
      const discountType = dto.discountType || line.discountType;
      const discountValue =
        dto.discountValue !== undefined ? Number(dto.discountValue) : Number(line.discountValue);

      let discountAmount = 0;
      if (discountType === 'PERCENTAGE') {
        discountAmount = (unitPrice * qty * discountValue) / 100;
      } else {
        discountAmount = discountValue;
      }
      const lineTotal = Math.max(0, unitPrice * qty - discountAmount);

      await tx.incomeServiceLine.update({
        where: { id: lineId },
        data: {
          quantity: qty,
          unitPrice: new Prisma.Decimal(unitPrice.toFixed(2)),
          discountType,
          discountValue: new Prisma.Decimal(discountValue.toFixed(2)),
          discountAmount: new Prisma.Decimal(discountAmount.toFixed(2)),
          lineTotal: new Prisma.Decimal(lineTotal.toFixed(2)),
        },
      });

      await this.recalculateTotals(incomeRecordId, tx);

      await this.writeAudit(
        tenantId,
        incomeRecordId,
        actor.id,
        'SERVICE_UPDATED',
        'SERVICE_LINE',
        line.id,
        { quantity: line.quantity, discountValue: line.discountValue, lineTotal: line.lineTotal },
        { quantity: qty, discountValue, lineTotal },
        `Updated service ${line.serviceName}`,
        tx,
      );
    });

    const fullRecord = await this.findOne(incomeRecordId, tenantId);
    this.emitIncomeRealtimeUpdate({
      tenantId,
      type: 'income_service_updated',
      actorId: actor.id,
      record: fullRecord,
      lineId,
    });

    return fullRecord;
  }

  /**
   * Mark service line as completed (Irreversible)
   */
  async toggleServiceComplete(
    incomeRecordId: string,
    lineId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertAppointmentActive(incomeRecordId, tenantId, actor, { forServiceLine: true });

    await this.prisma.$transaction(async (tx) => {
      await this.assertMutableRecordInTx(tx, incomeRecordId, tenantId, {
        forServiceLine: true,
      });

      const line = await tx.incomeServiceLine.findFirst({
        where: { id: lineId, incomeRecordId, tenantId },
      });
      if (!line) throw new NotFoundException('Service line not found');

      if (line.isCompleted) {
        throw new BadRequestException('Service is already completed and cannot be reverted.');
      }

      const completionRes = await tx.incomeServiceLine.updateMany({
        where: { id: lineId, incomeRecordId, tenantId, isCompleted: false },
        data: {
          isCompleted: true,
          completedAt: new Date(),
          completedById: actor.id,
        },
      });

      if (completionRes.count !== 1) {
        throw new BadRequestException('Service is already completed and cannot be reverted.');
      }

      // Recalculate totals — completed services count into billable total
      await this.recalculateTotals(incomeRecordId, tx);

      await this.writeAudit(
        tenantId,
        incomeRecordId,
        actor.id,
        'SERVICE_COMPLETED',
        'SERVICE_LINE',
        line.id,
        { isCompleted: false },
        { isCompleted: true },
        `Marked service '${line.serviceName}' as Completed`,
        tx,
      );
    });

    const fullRecord = await this.findOne(incomeRecordId, tenantId);
    this.emitIncomeRealtimeUpdate({
      tenantId,
      type: 'income_service_completed',
      actorId: actor.id,
      record: fullRecord,
      lineId,
    });

    return fullRecord;
  }

  /**
   * Delete service line (disallowed if completed or paid)
   */
  async removeServiceLine(
    incomeRecordId: string,
    lineId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertAppointmentActive(incomeRecordId, tenantId, actor, { forServiceLine: true });

    await this.prisma.$transaction(async (tx) => {
      await this.assertMutableRecordInTx(tx, incomeRecordId, tenantId, {
        forServiceLine: true,
      });

      const line = await tx.incomeServiceLine.findFirst({
        where: { id: lineId, incomeRecordId, tenantId },
      });
      if (!line) throw new NotFoundException('Service line not found');

      if (line.isCompleted || line.paymentStatus === 'PAID') {
        throw new BadRequestException('Completed or paid service lines cannot be deleted.');
      }

      await tx.incomeServiceLine.delete({ where: { id: lineId } });

      await this.recalculateTotals(incomeRecordId, tx);

      await this.writeAudit(
        tenantId,
        incomeRecordId,
        actor.id,
        'SERVICE_DELETED',
        'SERVICE_LINE',
        line.id,
        { serviceName: line.serviceName, lineTotal: line.lineTotal },
        null,
        `Deleted service line '${line.serviceName}'`,
        tx,
      );
    });

    const fullRecord = await this.findOne(incomeRecordId, tenantId);
    this.emitIncomeRealtimeUpdate({
      tenantId,
      type: 'income_service_deleted',
      actorId: actor.id,
      record: fullRecord,
      lineId,
    });

    return fullRecord;
  }

  /**
   * Add a product line from inventory (deducts stock)
   */
  async addProductLine(
    incomeRecordId: string,
    dto: AddProductLineDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertAppointmentActive(incomeRecordId, tenantId, actor);

    const qty = dto.quantity || 1;

    const lineId = await this.prisma.$transaction(async (tx) => {
      const record = await this.assertMutableRecordInTx(tx, incomeRecordId, tenantId);

      const item = await tx.inventoryItem.findFirst({
        where: { id: dto.inventoryItemId, tenantId },
      });
      if (!item) throw new NotFoundException('Inventory item not found');
      if (item.status === 'DISCONTINUED') {
        throw new BadRequestException(`Inventory item '${item.name}' is discontinued.`);
      }

      const decrementRes = await tx.inventoryItem.updateMany({
        where: {
          id: item.id,
          tenantId,
          status: { not: 'DISCONTINUED' },
          quantity: { gte: qty },
        },
        data: {
          quantity: { decrement: qty },
        },
      });

      if (decrementRes.count !== 1) {
        const latestItem = await tx.inventoryItem.findFirst({
          where: { id: item.id, tenantId },
          select: { quantity: true },
        });
        const availableQty = latestItem?.quantity ?? 0;
        throw new BadRequestException(
          `Insufficient inventory stock for '${item.name}'. Available: ${availableQty}, Requested: ${qty}`,
        );
      }

      const updatedItem = await tx.inventoryItem.findUnique({
        where: { id: item.id },
        select: { quantity: true, minQuantity: true, unitPrice: true },
      });
      const newQty = updatedItem?.quantity ?? 0;
      const prevQty = newQty + qty;
      const minQuantity = updatedItem?.minQuantity ?? item.minQuantity;

      await tx.inventoryItem.update({
        where: { id: item.id },
        data: {
          status: newQty === 0 ? 'OUT_OF_STOCK' : newQty <= minQuantity ? 'LOW_STOCK' : 'IN_STOCK',
        },
      });

      await tx.inventoryActivity.create({
        data: {
          tenantId,
          itemId: item.id,
          userId: actor.id,
          action: 'STOCK_ADJUSTED',
          quantityChanged: -qty,
          previousQuantity: prevQty,
          newQuantity: newQty,
          reason: `Used for Income Record #${(record as any).incomeNumber || record.id}`,
        },
      });

      const unitPrice = dto.unitPrice !== undefined ? Number(dto.unitPrice) : Number(item.unitPrice);
      const lineTotal = unitPrice * qty;

      const createdLine = await tx.incomeProductLine.create({
        data: {
          tenantId,
          incomeRecordId,
          inventoryItemId: item.id,
          productName: item.name,
          quantity: qty,
          unitPrice: new Prisma.Decimal(unitPrice.toFixed(2)),
          lineTotal: new Prisma.Decimal(lineTotal.toFixed(2)),
          paymentStatus: 'PENDING',
        },
      });

      await this.recalculateTotals(incomeRecordId, tx);

      await this.writeAudit(
        tenantId,
        incomeRecordId,
        actor.id,
        'PRODUCT_ADDED',
        'PRODUCT_LINE',
        item.id,
        null,
        { productName: item.name, quantity: qty, unitPrice, lineTotal },
        `Added product '${item.name}' (Qty: ${qty}, Stock deducted: ${qty})`,
        tx,
      );

      return createdLine.id;
    });

    const fullRecord = await this.findOne(incomeRecordId, tenantId);
    this.emitIncomeRealtimeUpdate({
      tenantId,
      type: 'income_product_added',
      actorId: actor.id,
      record: fullRecord,
      lineId,
    });

    return fullRecord;
  }

  /**
   * Update a product line quantity (adjusts inventory stock dynamically)
   */
  async updateProductLine(
    incomeRecordId: string,
    lineId: string,
    dto: UpdateProductLineDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertAppointmentActive(incomeRecordId, tenantId, actor);

    await this.prisma.$transaction(async (tx) => {
      await this.assertMutableRecordInTx(tx, incomeRecordId, tenantId);

      const line = await tx.incomeProductLine.findFirst({
        where: { id: lineId, incomeRecordId, tenantId },
        include: { inventoryItem: true },
      });
      if (!line) throw new NotFoundException('Product line not found');

      if (line.paymentStatus === 'PAID') {
        throw new BadRequestException('Paid product lines cannot be modified.');
      }

      const item = line.inventoryItem;
      const oldQty = line.quantity;
      const newQty = dto.quantity;
      const delta = newQty - oldQty;

      const unitPrice = dto.unitPrice !== undefined ? Number(dto.unitPrice) : Number(line.unitPrice);
      const lineTotal = unitPrice * newQty;

      if (item && delta !== 0) {
        if (delta > 0) {
          const decRes = await tx.inventoryItem.updateMany({
            where: {
              id: item.id,
              tenantId,
              status: { not: 'DISCONTINUED' },
              quantity: { gte: delta },
            },
            data: { quantity: { decrement: delta } },
          });
          if (decRes.count !== 1) {
            const latestItem = await tx.inventoryItem.findFirst({
              where: { id: item.id, tenantId },
              select: { quantity: true },
            });
            throw new BadRequestException(
              `Insufficient inventory stock for '${item.name}'. Available: ${latestItem?.quantity ?? 0}, Additional requested: ${delta}`,
            );
          }
        } else {
          await tx.inventoryItem.update({
            where: { id: item.id },
            data: { quantity: { increment: Math.abs(delta) } },
          });
        }

        const updatedItem = await tx.inventoryItem.findUnique({
          where: { id: item.id },
          select: { quantity: true, minQuantity: true },
        });
        const updatedItemQty = updatedItem?.quantity ?? 0;
        const prevQty = updatedItemQty + delta;
        const minQuantity = updatedItem?.minQuantity ?? item.minQuantity;

        await tx.inventoryItem.update({
          where: { id: item.id },
          data: {
            status:
              updatedItemQty <= minQuantity
                ? updatedItemQty === 0
                  ? 'OUT_OF_STOCK'
                  : 'LOW_STOCK'
                : 'IN_STOCK',
          },
        });

        await tx.inventoryActivity.create({
          data: {
            tenantId,
            itemId: item.id,
            userId: actor.id,
            action: 'STOCK_ADJUSTED',
            quantityChanged: -delta,
            previousQuantity: prevQty,
            newQuantity: updatedItemQty,
            reason: `Adjusted quantity on Income Record #${incomeRecordId} line #${lineId} (${oldQty} -> ${newQty})`,
          },
        });
      }

      await tx.incomeProductLine.update({
        where: { id: lineId },
        data: {
          quantity: newQty,
          unitPrice: new Prisma.Decimal(unitPrice.toFixed(2)),
          lineTotal: new Prisma.Decimal(lineTotal.toFixed(2)),
        },
      });

      await this.recalculateTotals(incomeRecordId, tx);

      await this.writeAudit(
        tenantId,
        incomeRecordId,
        actor.id,
        'PRODUCT_UPDATED',
        'PRODUCT_LINE',
        line.id,
        { quantity: oldQty, unitPrice: line.unitPrice, lineTotal: line.lineTotal },
        { quantity: newQty, unitPrice, lineTotal },
        `Updated product '${line.productName}' quantity from ${oldQty} to ${newQty}`,
        tx,
      );
    });

    const fullRecord = await this.findOne(incomeRecordId, tenantId);
    this.emitIncomeRealtimeUpdate({
      tenantId,
      type: 'income_product_updated',
      actorId: actor.id,
      record: fullRecord,
      lineId,
    });

    return fullRecord;
  }

  /**
   * Delete a product line (restores inventory stock, disallowed if paid)
   */
  async removeProductLine(
    incomeRecordId: string,
    lineId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertAppointmentActive(incomeRecordId, tenantId, actor);

    await this.prisma.$transaction(async (tx) => {
      await this.assertMutableRecordInTx(tx, incomeRecordId, tenantId);

      const line = await tx.incomeProductLine.findFirst({
        where: { id: lineId, incomeRecordId, tenantId },
        include: { inventoryItem: true },
      });
      if (!line) throw new NotFoundException('Product line not found');

      if (line.paymentStatus === 'PAID') {
        throw new BadRequestException('Paid product lines cannot be deleted.');
      }

      const item = line.inventoryItem;
      const qtyToRestore = line.quantity;

      if (item) {
        await tx.inventoryItem.update({
          where: { id: item.id },
          data: { quantity: { increment: qtyToRestore } },
        });

        const updatedItem = await tx.inventoryItem.findUnique({
          where: { id: item.id },
          select: { quantity: true, minQuantity: true },
        });
        const newQty = updatedItem?.quantity ?? qtyToRestore;
        const prevQty = newQty - qtyToRestore;
        const minQuantity = updatedItem?.minQuantity ?? item.minQuantity;

        await tx.inventoryItem.update({
          where: { id: item.id },
          data: {
            status: newQty <= minQuantity ? (newQty === 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK') : 'IN_STOCK',
          },
        });

        await tx.inventoryActivity.create({
          data: {
            tenantId,
            itemId: item.id,
            userId: actor.id,
            action: 'STOCK_ADJUSTED',
            quantityChanged: qtyToRestore,
            previousQuantity: prevQty,
            newQuantity: newQty,
            reason: `Restored from deleted Income product line #${line.id}`,
          },
        });
      }

      await tx.incomeProductLine.delete({ where: { id: lineId } });

      await this.recalculateTotals(incomeRecordId, tx);

      await this.writeAudit(
        tenantId,
        incomeRecordId,
        actor.id,
        'PRODUCT_DELETED',
        'PRODUCT_LINE',
        line.id,
        { productName: line.productName, quantity: line.quantity, lineTotal: line.lineTotal },
        null,
        `Removed product '${line.productName}' and restored ${qtyToRestore} units to inventory stock`,
        tx,
      );
    });

    const fullRecord = await this.findOne(incomeRecordId, tenantId);
    this.emitIncomeRealtimeUpdate({
      tenantId,
      type: 'income_product_deleted',
      actorId: actor.id,
      record: fullRecord,
      lineId,
    });

    return fullRecord;
  }

  /**
   * Record a payment
   */
  async addPayment(
    incomeRecordId: string,
    dto: AddIncomePaymentDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    await this.assertPaymentAllowed(incomeRecordId, tenantId, actor);

    const payAmount = Math.round(Number(dto.amount || 0) * 100) / 100;
    const { allocations, totalAdvanceUsed } = this.normalizeAdvanceAllocations(dto);
    const totalPayment = Math.round((payAmount + totalAdvanceUsed) * 100) / 100;

    if (totalPayment <= 0) {
      throw new BadRequestException('Payment amount or advance applied must be greater than zero.');
    }

    if (payAmount > 0 && !dto.paymentMethodId) {
      throw new BadRequestException('Payment method is required when recording a cash or card payment.');
    }

    const paymentDate = this.normalizeDateToUtcNoon(dto.paymentDate);

    await this.prisma.$transaction(async (tx) => {
      await this.lockIncomeRecordInTx(tx, incomeRecordId, tenantId);

      const record = await tx.incomeRecord.findFirst({
        where: { id: incomeRecordId, tenantId },
        include: { patient: true },
      });
      if (!record) throw new NotFoundException('Income record not found');

      let method: { id: string; name: string; type: string } | null = null;
      if (dto.paymentMethodId) {
        const foundMethod = await tx.paymentMethod.findFirst({
          where: { id: dto.paymentMethodId, tenantId },
          select: { id: true, name: true, type: true },
        });
        if (!foundMethod) throw new NotFoundException('Payment method not found');

        if (foundMethod.type !== 'INCOME' && foundMethod.type !== 'BOTH') {
          throw new BadRequestException('Selected payment method is not configured for Income');
        }
        method = foundMethod;
      }

      // Ensure totals are fresh and validate against remaining balance due
      await this.recalculateTotals(incomeRecordId, tx);
      const refreshedRecord = await tx.incomeRecord.findFirst({
        where: { id: incomeRecordId, tenantId },
        select: { balanceDue: true },
      });
      const remainingBalanceDue = Number(refreshedRecord?.balanceDue ?? record.balanceDue ?? 0);

      if (remainingBalanceDue <= 0) {
        throw new BadRequestException('There is no remaining balance due on this income record.');
      }

      if (totalPayment > remainingBalanceDue + 0.01) {
        throw new BadRequestException(
          `Total payment ($${totalPayment.toFixed(2)}) cannot exceed the remaining balance due ($${remainingBalanceDue.toFixed(2)}).`,
        );
      }

      const effectiveIncomeType: 'APPOINTMENT' | 'INVENTORY' =
        (record as any).incomeType === 'INVENTORY' || !record.appointmentId
          ? 'INVENTORY'
          : 'APPOINTMENT';

      const appliedUsages = await this.deductAdvancesInTx(tx, {
        tenantId,
        patientId: record.patientId,
        incomeType: effectiveIncomeType,
        doctorId: record.doctorId,
        allocations,
      });

      const methodDisplayName = method ? method.name : 'Advance Adjustment';

      const payment = await (tx as any).incomePayment.create({
        data: {
          tenantId,
          incomeRecordId,
          paymentDate,
          paymentMethodId: method ? method.id : null,
          paymentMethodName: methodDisplayName,
          amount: new Prisma.Decimal(payAmount.toFixed(2)),
          advanceUsed: new Prisma.Decimal(totalAdvanceUsed.toFixed(2)),
          advancePaymentId: allocations.length === 1 ? allocations[0].advancePaymentId : null,
          allocation: dto.allocation || 'BOTH',
          notes: dto.notes,
          createdById: actor.id,
        },
      });

      if (appliedUsages.length > 0) {
        await this.recordAdvanceUsagesInTx(tx, {
          tenantId,
          incomeRecordId,
          incomePaymentId: payment.id,
          usages: appliedUsages,
        });
      }

      const updatedRecord = await this.recalculateTotals(incomeRecordId, tx);

      if (
        effectiveIncomeType === 'INVENTORY' &&
        Number(updatedRecord?.balanceDue ?? 0) <= 0 &&
        Number(updatedRecord?.totalPaid ?? 0) > 0 &&
        record.status !== 'FINALIZED'
      ) {
        await tx.incomeRecord.update({
          where: { id: incomeRecordId },
          data: { status: 'FINALIZED' },
        });
      }

      const advanceAuditSummary =
        appliedUsages.length > 0
          ? ` (Advance used: $${totalAdvanceUsed.toFixed(2)} [${appliedUsages
              .map(
                (u) =>
                  `${new Date(u.paymentDate).toISOString().slice(0, 10)}: $${u.amountUsed.toFixed(2)}`,
              )
              .join(', ')}])`
          : '';

      await tx.incomeAudit.create({
        data: {
          tenantId,
          incomeRecordId,
          userId: actor.id,
          action: 'PAYMENT_ADDED',
          resourceType: 'PAYMENT',
          resourceId: payment.id,
          newValues: {
            amount: payAmount,
            method: methodDisplayName,
            advanceUsed: totalAdvanceUsed,
            advanceUsages: appliedUsages.map((u) => ({
              advancePaymentId: u.advancePaymentId,
              paymentDate: new Date(u.paymentDate).toISOString().slice(0, 10),
              amountUsed: u.amountUsed,
              balanceBefore: u.balanceBefore,
              balanceAfter: u.balanceAfter,
            })),
            allocation: dto.allocation,
          },
          description: `Recorded payment of $${payAmount.toFixed(2)} via ${methodDisplayName}${advanceAuditSummary}`,
        },
      });
    });

    const fullRecord = await this.findOne(incomeRecordId, tenantId);
    this.emitIncomeRealtimeUpdate({
      tenantId,
      type: 'income_payment_added',
      actorId: actor.id,
      record: fullRecord,
    });

    return fullRecord;
  }

  /**
   * Get variance summary between expected and actual completed services
   */
  async getVariance(incomeRecordId: string, tenantId: string, actor?: AuthenticatedUser) {
    const record = await this.prisma.incomeRecord.findFirst({
      where: { id: incomeRecordId, tenantId },
      include: {
        appointment: {
          include: { appointmentServices: true },
        },
        serviceLines: true,
      },
    });
    if (!record) throw new NotFoundException('Income record not found');

    await this.assertCanReadIncomeRecord(record, tenantId, actor);

    const expectedAmount = Number(record.appointment?.expectedAmount || 0);

    const completedLines = record.serviceLines.filter((l) => l.isCompleted);
    const pendingLines = record.serviceLines.filter((l) => !l.isCompleted);

    const actualCompletedTotal = completedLines.reduce((acc, l) => acc + Number(l.lineTotal), 0);
    const pendingTotal = pendingLines.reduce((acc, l) => acc + Number(l.lineTotal), 0);
    const difference = actualCompletedTotal - expectedAmount;

    const hasVariation = Math.abs(difference) > 0.01;

    // Breakdown details
    const expectedServiceIds = new Set(
      record.appointment?.appointmentServices.map((as) => as.serviceId) || [],
    );

    const addedServices = record.serviceLines.filter((l) => !l.isFromAppointment);
    const missingExpectedServices = (record.appointment?.appointmentServices || []).filter(
      (as) => !record.serviceLines.some((sl) => sl.serviceId === as.serviceId),
    );

    return {
      expectedAmount,
      actualCompletedTotal,
      pendingTotal,
      difference,
      hasVariation,
      variationType: difference > 0 ? 'HIGHER' : difference < 0 ? 'LOWER' : 'EQUAL',
      expectedServicesCount: record.appointment?.appointmentServices.length || 0,
      completedServicesCount: completedLines.length,
      pendingServicesCount: pendingLines.length,
      addedServicesCount: addedServices.length,
      missingExpectedCount: missingExpectedServices.length,
      addedServices: addedServices.map((s) => ({
        name: s.serviceName,
        lineTotal: Number(s.lineTotal),
        isCompleted: s.isCompleted,
      })),
      pendingServices: pendingLines.map((s) => ({
        name: s.serviceName,
        lineTotal: Number(s.lineTotal),
      })),
    };
  }

  /**
   * Get audit trail with pagination
   */
  async getAudit(
    incomeRecordId: string,
    tenantId: string,
    query?: { page?: number; limit?: number },
    actor?: AuthenticatedUser,
  ) {
    const record = await this.prisma.incomeRecord.findFirst({
      where: { id: incomeRecordId, tenantId },
      select: { id: true, branchId: true, doctorId: true, incomeType: true },
    });
    if (!record) throw new NotFoundException('Income record not found');

    await this.assertCanReadIncomeRecord(record, tenantId, actor);

    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query?.limit) || 10));
    const skip = (page - 1) * limit;

    const where = { incomeRecordId, tenantId };

    const [total, records] = await Promise.all([
      this.prisma.incomeAudit.count({ where }),
      this.prisma.incomeAudit.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      }),
    ]);

    return {
      records,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Finalize income record
   */
  async finalize(incomeRecordId: string, tenantId: string, actor: AuthenticatedUser) {
    if (await this.isStrictClinicDoctor(actor, tenantId)) {
      throw new ForbiddenException('Doctors do not have permission to finalize income records.');
    }

    const record = await this.prisma.incomeRecord.findFirst({
      where: { id: incomeRecordId, tenantId },
    });
    if (!record) throw new NotFoundException('Income record not found');

    const isAdmin = await this.isTenantAdmin(actor, tenantId);
    if (!isAdmin) {
      const actorBranchId = await this.resolveClinicBranch(actor, tenantId);
      if (!actorBranchId || (record.branchId && record.branchId !== actorBranchId)) {
        throw new ForbiddenException('You do not have access to income records outside your branch.');
      }
    }

    const updated = await this.prisma.incomeRecord.update({
      where: { id: incomeRecordId },
      data: { status: 'FINALIZED' },
    });

    await this.writeAudit(
      tenantId,
      incomeRecordId,
      actor.id,
      'STATUS_CHANGED',
      'INCOME_RECORD',
      incomeRecordId,
      { status: record.status },
      { status: 'FINALIZED' },
      'Finalized income record',
    );

    this.emitIncomeRealtimeUpdate({
      tenantId,
      type: 'income_finalized',
      actorId: actor.id,
      record: updated,
    });

    return updated;
  }
}
