import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { AuthenticatedUser } from '../../shared/common/decorators/current-user.decorator';
import { roundCurrency2 } from '../lab/work-orders/utils/work-order-financials.util';
import {
  DEFAULT_CURRENCY,
  DEFAULT_TIMEZONE,
  endOfDayInTz,
  getTimePartsInTz,
  parseCalendarDate,
  startOfDayInTz,
} from '../../shared/common/utils/timezone.util';
import {
  QueryClinicFinanceOverviewDto,
  QueryClinicPendingPaymentsDto,
} from './dto';

export type ClinicAppointmentPaymentState =
  | 'PAID'
  | 'PARTIAL'
  | 'PENDING'
  | 'NOT_STARTED'
  | 'IN_PROGRESS';

export type ClinicInventoryMovementType = 'STOCK_IN' | 'CONSUMPTION' | 'RESTORATION' | 'OTHER';

interface ClinicScope {
  tenantId: string;
  isTenantAdminUser: boolean;
  isClinicAdminUser: boolean;
  isAllBranches: boolean;
  scopedBranchId: string | null;
  branchCode: string | null;
  branchName: string | null;
  timezone: string;
  currency: string;
}

interface ComputedAppointmentFinancials {
  planned: number;
  billed: number;
  totalServices: number;
  totalProducts: number;
  totalDiscount: number;
  collected: number;
  directPaid: number;
  advanceUsed: number;
  balanceDue: number;
  effectiveQuoted: number;
  effectivePending: number;
  paymentState: ClinicAppointmentPaymentState;
  paymentMethods: string[];
}

const CLINIC_APT_INCLUDE = {
  patient: {
    select: {
      id: true,
      recordNumber: true,
      firstName: true,
      fatherLastName: true,
      motherLastName: true,
      phoneCountryCode: true,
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
  branch: {
    select: {
      id: true,
      name: true,
      code: true,
    },
  },
  appointmentServices: {
    select: {
      unitPrice: true,
      quantity: true,
    },
  },
  incomeRecord: {
    select: {
      id: true,
      incomeNumber: true,
      status: true,
      grandTotal: true,
      totalServices: true,
      totalProducts: true,
      totalDiscount: true,
      totalPaid: true,
      balanceDue: true,
      payments: {
        select: {
          id: true,
          paymentDate: true,
          paymentMethodName: true,
          amount: true,
          advanceUsed: true,
          allocation: true,
        },
        orderBy: { paymentDate: 'asc' as const },
      },
    },
  },
} as const;

type ScopedAppointment = Prisma.AppointmentGetPayload<{
  include: typeof CLINIC_APT_INCLUDE;
}>;

@Injectable()
export class ClinicFinanceService {
  constructor(private readonly prisma: PrismaService) {}

  // ──────────────── Role & Branch Scope Resolution ────────────────

  private async isTenantAdmin(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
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
      select: { isOwner: true },
    });
    if (membership?.isOwner) return true;

    const userAdminRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: { in: ['tenant-admin', 'admin', 'administrator'] } },
      },
      select: { id: true },
    });

    return Boolean(userAdminRole);
  }

  private async isClinicAdmin(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    const hasRoleString = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase().replace(/_/g, '-');
      return (
        lower === 'clinic-admin' ||
        lower === 'clinic admin' ||
        lower.includes('clinic administrator') ||
        lower.includes('clinic admin')
      );
    });
    if (hasRoleString) return true;

    const userRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: 'clinic-admin' },
      },
      select: { id: true },
    });

    return Boolean(userRole);
  }

  private async resolveAssignedClinicBranch(
    actor: AuthenticatedUser,
    tenantId: string,
  ): Promise<string> {
    const clinicRoleWithBranch = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: 'clinic-admin' },
        branch: { tenantId, moduleKey: 'CLINIC' },
      },
      select: { branchId: true },
    });
    if (clinicRoleWithBranch?.branchId) {
      return clinicRoleWithBranch.branchId;
    }

    const userBranch = await this.prisma.userBranch.findFirst({
      where: {
        userId: actor.id,
        branch: { tenantId, moduleKey: 'CLINIC' },
      },
      select: { branchId: true },
    });
    if (userBranch?.branchId) {
      return userBranch.branchId;
    }

    if (actor.activeBranchId && actor.activeBranchId !== 'all') {
      const activeBranch = await this.prisma.branch.findFirst({
        where: { id: actor.activeBranchId, tenantId, moduleKey: 'CLINIC' },
        select: { id: true },
      });
      if (activeBranch) {
        return activeBranch.id;
      }
    }

    throw new ForbiddenException(
      'Clinic Administrator must be assigned to an active Clinic branch.',
    );
  }

  private async resolveClinicScope(
    actor: AuthenticatedUser,
    tenantId: string,
    requestedBranchId?: string,
  ): Promise<ClinicScope> {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required.');
    }

    const [clinicModule, tenant, isTenantAdminUser] = await Promise.all([
      this.prisma.tenantModule.findFirst({
        where: { tenantId, moduleKey: 'CLINIC', isEnabled: true },
        select: { id: true },
      }),
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: {
          settings: true,
          clinicType: { select: { features: true } },
        },
      }),
      this.isTenantAdmin(actor, tenantId),
    ]);

    if (!clinicModule) {
      throw new ForbiddenException('Clinic module is not enabled for this organization.');
    }

    const clinicFeatures = tenant?.clinicType?.features;
    if (Array.isArray(clinicFeatures) && clinicFeatures.length > 0 && !clinicFeatures.includes('finance')) {
      throw new ForbiddenException('Finance feature is not enabled for this clinic type.');
    }

    const isClinicAdminUser = isTenantAdminUser
      ? false
      : await this.isClinicAdmin(actor, tenantId);

    if (!isTenantAdminUser && !isClinicAdminUser) {
      throw new ForbiddenException(
        'Only Tenant Administrators and Clinic Administrators can access Clinic Finance.',
      );
    }

    const settings = (tenant?.settings as Record<string, any>) || {};
    const timezone = settings.timezone || DEFAULT_TIMEZONE;
    const currency = settings.currency || DEFAULT_CURRENCY;

    if (isTenantAdminUser) {
      if (!requestedBranchId || requestedBranchId === 'all') {
        return {
          tenantId,
          isTenantAdminUser: true,
          isClinicAdminUser: false,
          isAllBranches: true,
          scopedBranchId: null,
          branchCode: null,
          branchName: null,
          timezone,
          currency,
        };
      }

      const branch = await this.prisma.branch.findFirst({
        where: { id: requestedBranchId, tenantId, moduleKey: 'CLINIC' },
        select: { id: true, name: true, code: true },
      });
      if (!branch) {
        throw new BadRequestException('Selected branch does not belong to the Clinic module.');
      }

      return {
        tenantId,
        isTenantAdminUser: true,
        isClinicAdminUser: false,
        isAllBranches: false,
        scopedBranchId: branch.id,
        branchCode: branch.code || null,
        branchName: branch.name,
        timezone,
        currency,
      };
    }

    // Clinic Admin: always locked to assigned CLINIC branch regardless of query.branchId
    const assignedBranchId = await this.resolveAssignedClinicBranch(actor, tenantId);
    const branch = await this.prisma.branch.findUnique({
      where: { id: assignedBranchId },
      select: { id: true, name: true, code: true },
    });

    return {
      tenantId,
      isTenantAdminUser: false,
      isClinicAdminUser: true,
      isAllBranches: false,
      scopedBranchId: assignedBranchId,
      branchCode: branch?.code || null,
      branchName: branch?.name || null,
      timezone,
      currency,
    };
  }

  // ──────────────── Date, Formatting & Scope Where Helpers ────────────────

  private round1(value: number): number {
    return Math.round((Number(value) || 0) * 10) / 10;
  }

  private buildCalendarDateFilter(startDate?: string, endDate?: string): Prisma.DateTimeFilter | undefined {
    const filter: Prisma.DateTimeFilter = {};
    if (startDate) {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(startDate);
      if (m) {
        filter.gte = new Date(
          Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), 0, 0, 0, 0),
        );
      }
    }
    if (endDate) {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(endDate);
      if (m) {
        filter.lte = new Date(
          Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), 23, 59, 59, 999),
        );
      }
    }
    return Object.keys(filter).length > 0 ? filter : undefined;
  }

  private buildTimestampDateFilter(
    startDate?: string,
    endDate?: string,
    timezone: string = DEFAULT_TIMEZONE,
  ): Prisma.DateTimeFilter | undefined {
    const filter: Prisma.DateTimeFilter = {};
    if (startDate && /^\d{4}-\d{2}-\d{2}/.test(startDate)) {
      filter.gte = startOfDayInTz(parseCalendarDate(startDate), timezone);
    }
    if (endDate && /^\d{4}-\d{2}-\d{2}/.test(endDate)) {
      filter.lte = endOfDayInTz(parseCalendarDate(endDate), timezone);
    }
    return Object.keys(filter).length > 0 ? filter : undefined;
  }

  private isDateWithinTimestampFilter(date: Date, filter?: Prisma.DateTimeFilter): boolean {
    if (!filter) return true;
    const ms = new Date(date).getTime();
    if (filter.gte && ms < new Date(filter.gte).getTime()) return false;
    if (filter.lte && ms > new Date(filter.lte).getTime()) return false;
    return true;
  }

  private buildAppointmentScopeWhere(scope: ClinicScope): Prisma.AppointmentWhereInput {
    if (scope.scopedBranchId) {
      return {
        tenantId: scope.tenantId,
        branchId: scope.scopedBranchId,
        status: { not: 'CANCELLED' },
      };
    }
    return {
      tenantId: scope.tenantId,
      status: { not: 'CANCELLED' },
      OR: [{ branchId: null }, { branch: { moduleKey: 'CLINIC' } }],
    };
  }

  private buildIncomeRecordScopeWhere(scope: ClinicScope): Prisma.IncomeRecordWhereInput {
    if (scope.scopedBranchId) {
      return {
        tenantId: scope.tenantId,
        branchId: scope.scopedBranchId,
        status: { not: 'CANCELLED' },
      };
    }
    return {
      tenantId: scope.tenantId,
      status: { not: 'CANCELLED' },
      OR: [{ branchId: null }, { branch: { moduleKey: 'CLINIC' } }],
    };
  }

  private formatPatientName(patient: {
    firstName: string;
    fatherLastName?: string | null;
    motherLastName?: string | null;
  }): string {
    return [patient.firstName, patient.fatherLastName, patient.motherLastName]
      .filter(Boolean)
      .join(' ')
      .trim();
  }

  private formatMonthKey(year: number, monthIndexZeroBased: number): string {
    const d = new Date(Date.UTC(year, monthIndexZeroBased, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }

  private parsePagination(pageStr?: string, pageSizeStr?: string) {
    const page = Math.max(1, parseInt(pageStr || '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(pageSizeStr || '10', 10) || 10));
    return { page, pageSize };
  }

  // ──────────────── Domain Calculation Helpers ────────────────

  private computeAppointmentFinancials(apt: ScopedAppointment): ComputedAppointmentFinancials {
    const servicesFallback = (apt.appointmentServices || []).reduce(
      (sum, s) => sum + Number(s.unitPrice || 0) * (s.quantity || 1),
      0,
    );
    const planned =
      apt.expectedAmount !== null && apt.expectedAmount !== undefined
        ? Number(apt.expectedAmount)
        : servicesFallback;

    const record = apt.incomeRecord;
    const isCancelledIncome = record?.status === 'CANCELLED';

    const billed = !isCancelledIncome ? Number(record?.grandTotal || 0) : 0;
    const totalServices = !isCancelledIncome ? Number(record?.totalServices || 0) : 0;
    const totalProducts = !isCancelledIncome ? Number(record?.totalProducts || 0) : 0;
    const totalDiscount = !isCancelledIncome ? Number(record?.totalDiscount || 0) : 0;
    const collected = !isCancelledIncome ? Number(record?.totalPaid || 0) : 0;
    const balanceDue = !isCancelledIncome ? Number(record?.balanceDue || 0) : 0;

    const payments = !isCancelledIncome ? record?.payments || [] : [];
    const directPaid = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const advanceUsed = payments.reduce((sum, p) => sum + Number(p.advanceUsed || 0), 0);
    const paymentMethods = Array.from(
      new Set(payments.map((p) => p.paymentMethodName).filter(Boolean)),
    );

    let effectiveQuoted = 0;
    let effectivePending = 0;

    if (apt.status === 'COMPLETED') {
      effectiveQuoted = billed;
      effectivePending = Math.max(0, balanceDue);
    } else if (apt.status === 'IN_PROGRESS') {
      effectiveQuoted = Math.max(planned, billed);
      effectivePending = Math.max(0, effectiveQuoted - collected);
    } else {
      effectiveQuoted = planned;
      effectivePending = Math.max(0, effectiveQuoted - collected);
    }

    let paymentState: ClinicAppointmentPaymentState;
    if (apt.status === 'COMPLETED') {
      if (effectivePending <= 0.009) {
        paymentState = 'PAID';
      } else if (collected > 0.009) {
        paymentState = 'PARTIAL';
      } else {
        paymentState = 'PENDING';
      }
    } else {
      if (collected > 0.009 && effectivePending <= 0.009) {
        paymentState = 'PAID';
      } else if (collected > 0.009) {
        paymentState = 'PARTIAL';
      } else if (apt.status === 'IN_PROGRESS') {
        paymentState = 'IN_PROGRESS';
      } else {
        paymentState = 'NOT_STARTED';
      }
    }

    return {
      planned: roundCurrency2(planned),
      billed: roundCurrency2(billed),
      totalServices: roundCurrency2(totalServices),
      totalProducts: roundCurrency2(totalProducts),
      totalDiscount: roundCurrency2(totalDiscount),
      collected: roundCurrency2(collected),
      directPaid: roundCurrency2(directPaid),
      advanceUsed: roundCurrency2(advanceUsed),
      balanceDue: roundCurrency2(balanceDue),
      effectiveQuoted: roundCurrency2(effectiveQuoted),
      effectivePending: roundCurrency2(effectivePending),
      paymentState,
      paymentMethods,
    };
  }

  private classifyInventoryActivity(
    activity: {
      action: string;
      quantityChanged: number | null;
      reason: string | null;
      changes: Prisma.JsonValue | null;
      item: { unitPrice: Prisma.Decimal | number | string };
    },
  ): {
    movementType: ClinicInventoryMovementType;
    unitsIn: number;
    stockInCost: number;
    unitsConsumed: number;
    consumedCost: number;
    unitCost: number;
  } {
    const qty = Number(activity.quantityChanged || 0);
    const changesObj = (activity.changes as Record<string, any> | null) || null;
    const rawUnitPrice =
      activity.action === 'CREATED' && changesObj?.unitPrice?.new !== undefined
        ? Number(changesObj.unitPrice.new)
        : Number(activity.item.unitPrice || 0);
    const unitCost = roundCurrency2(rawUnitPrice);

    const reason = activity.reason || '';
    const isIncomeRestoration =
      reason.startsWith('Restored from deleted Income product line') ||
      (qty > 0 && reason.startsWith('Adjusted quantity on Income Record'));

    if (qty > 0) {
      if (isIncomeRestoration) {
        return {
          movementType: 'RESTORATION',
          unitsIn: 0,
          stockInCost: 0,
          unitsConsumed: 0,
          consumedCost: 0,
          unitCost,
        };
      }
      if (['CREATED', 'STOCK_ADDED', 'STOCK_ADJUSTED', 'ITEM_UPDATED'].includes(activity.action)) {
        return {
          movementType: 'STOCK_IN',
          unitsIn: qty,
          stockInCost: roundCurrency2(qty * unitCost),
          unitsConsumed: 0,
          consumedCost: 0,
          unitCost,
        };
      }
    }

    if (qty < 0) {
      const absQty = Math.abs(qty);
      return {
        movementType: 'CONSUMPTION',
        unitsIn: 0,
        stockInCost: 0,
        unitsConsumed: absQty,
        consumedCost: roundCurrency2(absQty * unitCost),
        unitCost,
      };
    }

    return {
      movementType: 'OTHER',
      unitsIn: 0,
      stockInCost: 0,
      unitsConsumed: 0,
      consumedCost: 0,
      unitCost,
    };
  }

  private async getClinicDoctors(scope: ClinicScope) {
    return this.prisma.user.findMany({
      where: {
        userRoles: {
          some: {
            tenantId: scope.tenantId,
            role: { slug: 'clinic-doctor' },
            ...(scope.scopedBranchId ? { branchId: scope.scopedBranchId } : {}),
          },
        },
      },
      select: {
        id: true,
        name: true,
        email: true,
        colorCode: true,
      },
      orderBy: { name: 'asc' },
    });
  }

  // ──────────────── 1. CLINIC OVERVIEW ────────────────

  async getOverview(
    query: QueryClinicFinanceOverviewDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const scope = await this.resolveClinicScope(actor, tenantId, query.branchId);
    const calDateFilter = this.buildCalendarDateFilter(query.startDate, query.endDate);
    const tsDateFilter = this.buildTimestampDateFilter(
      query.startDate,
      query.endDate,
      scope.timezone,
    );

    const branchWhere = scope.scopedBranchId ? { branchId: scope.scopedBranchId } : {};

    // Determine contiguous monthly trend window [windowStart .. windowEnd]
    const trendRange = query.trendRange || '6M';
    const windowMonths = trendRange === '3M' ? 3 : trendRange === '1Y' ? 12 : 6;
    const nowParts = getTimePartsInTz(new Date(), scope.timezone);
    let anchorYear = nowParts.year;
    let anchorMonth = nowParts.month - 1;
    if (query.endDate) {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(query.endDate);
      if (m) {
        anchorYear = parseInt(m[1], 10);
        anchorMonth = parseInt(m[2], 10) - 1;
      }
    }
    const windowMonthKeys: string[] = [];
    for (let offset = windowMonths - 1; offset >= 0; offset--) {
      windowMonthKeys.push(this.formatMonthKey(anchorYear, anchorMonth - offset));
    }
    const [winStartY, winStartM] = windowMonthKeys[0].split('-').map((n) => parseInt(n, 10));
    const [winEndY, winEndM] = windowMonthKeys[windowMonthKeys.length - 1]
      .split('-')
      .map((n) => parseInt(n, 10));
    const trendCalStart = new Date(Date.UTC(winStartY, winStartM - 1, 1, 0, 0, 0, 0));
    const trendCalEnd = new Date(Date.UTC(winEndY, winEndM, 0, 23, 59, 59, 999));
    const trendTsStart = startOfDayInTz(
      new Date(Date.UTC(winStartY, winStartM - 1, 1, 12, 0, 0, 0)),
      scope.timezone,
    );
    const lastDayNum = new Date(Date.UTC(winEndY, winEndM, 0)).getUTCDate();
    const trendTsEnd = endOfDayInTz(
      new Date(Date.UTC(winEndY, winEndM - 1, lastDayNum, 12, 0, 0, 0)),
      scope.timezone,
    );

    const [
      appointments,
      directInventoryIncomeRecords,
      inventoryItems,
      periodActivities,
      expenses,
      doctors,
      trendAppointments,
      trendInventorySales,
      trendActivities,
      trendExpenses,
      activeClinicBranches,
    ] = await Promise.all([
      this.prisma.appointment.findMany({
        where: {
          ...this.buildAppointmentScopeWhere(scope),
          ...(calDateFilter ? { date: calDateFilter } : {}),
        },
        include: CLINIC_APT_INCLUDE,
      }),
      this.prisma.incomeRecord.findMany({
        where: {
          ...this.buildIncomeRecordScopeWhere(scope),
          incomeType: 'INVENTORY',
          ...(calDateFilter ? { incomeDate: calDateFilter } : {}),
        },
        select: {
          id: true,
          branchId: true,
          grandTotal: true,
          totalPaid: true,
          balanceDue: true,
        },
      }),
      this.prisma.inventoryItem.findMany({
        where: {
          tenantId,
          moduleKey: 'CLINIC',
          ...branchWhere,
        },
        select: {
          id: true,
          branchId: true,
          quantity: true,
          minQuantity: true,
          unitPrice: true,
          status: true,
          createdAt: true,
          category: { select: { id: true, name: true, productType: true } },
          _count: { select: { activities: true } },
        },
      }),
      this.prisma.inventoryActivity.findMany({
        where: {
          tenantId,
          item: {
            moduleKey: 'CLINIC',
            ...branchWhere,
          },
          ...(tsDateFilter ? { createdAt: tsDateFilter } : {}),
        },
        select: {
          id: true,
          action: true,
          quantityChanged: true,
          reason: true,
          changes: true,
          createdAt: true,
          item: {
            select: {
              id: true,
              branchId: true,
              unitPrice: true,
              category: { select: { id: true, name: true, productType: true } },
            },
          },
        },
      }),
      this.prisma.expense.findMany({
        where: {
          tenantId,
          moduleKey: 'CLINIC',
          ...branchWhere,
          ...(calDateFilter ? { expenseDate: calDateFilter } : {}),
        },
        select: {
          id: true,
          branchId: true,
          amount: true,
          paymentMethod: true,
          expenseDate: true,
          category: { select: { id: true, name: true } },
        },
      }),
      this.getClinicDoctors(scope),
      // Trend data queries
      this.prisma.appointment.findMany({
        where: {
          ...this.buildAppointmentScopeWhere(scope),
          date: { gte: trendCalStart, lte: trendCalEnd },
        },
        select: {
          date: true,
          status: true,
          expectedAmount: true,
          appointmentServices: { select: { unitPrice: true, quantity: true } },
          incomeRecord: {
            select: {
              status: true,
              grandTotal: true,
              totalPaid: true,
              balanceDue: true,
            },
          },
        },
      }),
      this.prisma.incomeRecord.findMany({
        where: {
          ...this.buildIncomeRecordScopeWhere(scope),
          incomeType: 'INVENTORY',
          incomeDate: { gte: trendCalStart, lte: trendCalEnd },
        },
        select: { incomeDate: true, totalPaid: true },
      }),
      this.prisma.inventoryActivity.findMany({
        where: {
          tenantId,
          item: { moduleKey: 'CLINIC', ...branchWhere },
          createdAt: { gte: trendTsStart, lte: trendTsEnd },
        },
        select: {
          action: true,
          quantityChanged: true,
          reason: true,
          changes: true,
          createdAt: true,
          item: { select: { unitPrice: true } },
        },
      }),
      this.prisma.expense.findMany({
        where: {
          tenantId,
          moduleKey: 'CLINIC',
          ...branchWhere,
          expenseDate: { gte: trendCalStart, lte: trendCalEnd },
        },
        select: { expenseDate: true, amount: true },
      }),
      scope.isAllBranches && scope.isTenantAdminUser
        ? this.prisma.branch.findMany({
            where: { tenantId, moduleKey: 'CLINIC', status: 'ACTIVE' },
            select: { id: true, name: true, code: true },
            orderBy: { name: 'asc' },
          })
        : Promise.resolve([]),
    ]);

    // 1. Appointment Financial Summary
    let totalQuoted = 0;
    let totalCollected = 0;
    let totalPending = 0;
    let plannedExpectedTotal = 0;
    let actualBilledTotal = 0;
    let directCollected = 0;
    let advanceCollected = 0;
    let billedPendingAmount = 0;
    let unbilledPendingAmount = 0;
    let completedPendingAmount = 0;
    let completedPendingCount = 0;

    let paidCount = 0;
    let partialCount = 0;
    let pendingUnpaidCount = 0;
    let scheduledOrActiveCount = 0;

    const paymentMethodMap = new Map<string, { method: string; amount: number; count: number }>();

    // Per-branch aggregation container (used when Tenant Admin queries All Branches)
    interface BranchAgg {
      branchId: string;
      branchName: string;
      branchCode: string | null;
      appointmentsCount: number;
      quoted: number;
      collected: number;
      pending: number;
      completedPending: number;
      inventorySalesCollected: number;
      inventoryCost: number;
      expenses: number;
    }
    const branchMap = new Map<string, BranchAgg>();
    const ensureBranchAgg = (
      branchId: string,
      branchName: string,
      branchCode: string | null,
    ): BranchAgg => {
      const existing = branchMap.get(branchId);
      if (existing) return existing;
      const created: BranchAgg = {
        branchId,
        branchName,
        branchCode,
        appointmentsCount: 0,
        quoted: 0,
        collected: 0,
        pending: 0,
        completedPending: 0,
        inventorySalesCollected: 0,
        inventoryCost: 0,
        expenses: 0,
      };
      branchMap.set(branchId, created);
      return created;
    };

    for (const b of activeClinicBranches) {
      ensureBranchAgg(b.id, b.name, b.code || null);
    }

    for (const apt of appointments) {
      const f = this.computeAppointmentFinancials(apt);
      totalQuoted += f.effectiveQuoted;
      totalCollected += f.collected;
      totalPending += f.effectivePending;
      plannedExpectedTotal += f.planned;
      actualBilledTotal += f.billed;
      directCollected += f.directPaid;
      advanceCollected += f.advanceUsed;

      if (apt.status === 'COMPLETED') {
        billedPendingAmount += f.effectivePending;
        if (f.effectivePending > 0.009) {
          completedPendingAmount += f.effectivePending;
          completedPendingCount++;
        }
      } else {
        unbilledPendingAmount += f.effectivePending;
      }

      if (f.paymentState === 'PAID') paidCount++;
      else if (f.paymentState === 'PARTIAL') partialCount++;
      else if (f.paymentState === 'PENDING') pendingUnpaidCount++;
      else scheduledOrActiveCount++;

      // Track payment method split on appointment payments
      const payments =
        apt.incomeRecord && apt.incomeRecord.status !== 'CANCELLED'
          ? apt.incomeRecord.payments || []
          : [];
      for (const p of payments) {
        const directAmt = Number(p.amount || 0);
        const advAmt = Number(p.advanceUsed || 0);
        if (directAmt > 0) {
          const mName = p.paymentMethodName || 'Other';
          const prev = paymentMethodMap.get(mName) || { method: mName, amount: 0, count: 0 };
          prev.amount += directAmt;
          prev.count += 1;
          paymentMethodMap.set(mName, prev);
        }
        if (advAmt > 0) {
          const prevAdv = paymentMethodMap.get('Patient Advance') || {
            method: 'Patient Advance',
            amount: 0,
            count: 0,
          };
          prevAdv.amount += advAmt;
          prevAdv.count += 1;
          paymentMethodMap.set('Patient Advance', prevAdv);
        }
      }

      if (scope.isAllBranches && scope.isTenantAdminUser && apt.branchId) {
        const bAgg = ensureBranchAgg(
          apt.branchId,
          apt.branch?.name || 'Clinic Branch',
          apt.branch?.code || null,
        );
        bAgg.appointmentsCount += 1;
        bAgg.quoted += f.effectiveQuoted;
        bAgg.collected += f.collected;
        bAgg.pending += f.effectivePending;
        if (apt.status === 'COMPLETED' && f.effectivePending > 0.009) {
          bAgg.completedPending += f.effectivePending;
        }
      }
    }

    totalQuoted = roundCurrency2(totalQuoted);
    totalCollected = roundCurrency2(totalCollected);
    totalPending = roundCurrency2(totalPending);
    completedPendingAmount = roundCurrency2(completedPendingAmount);

    const directInventorySalesCollected = roundCurrency2(
      directInventoryIncomeRecords.reduce((sum, r) => sum + Number(r.totalPaid || 0), 0),
    );
    if (scope.isAllBranches && scope.isTenantAdminUser) {
      for (const invRec of directInventoryIncomeRecords) {
        if (invRec.branchId) {
          const bAgg = branchMap.get(invRec.branchId);
          if (bAgg) {
            bAgg.inventorySalesCollected += Number(invRec.totalPaid || 0);
          }
        }
      }
    }

    const totalAppointments = appointments.length;
    const collectionRate =
      totalQuoted > 0 ? this.round1((totalCollected / totalQuoted) * 100) : 0;
    const pendingRate =
      totalQuoted > 0 ? this.round1((totalPending / totalQuoted) * 100) : 0;

    // 2. Inventory & Expense Summary
    let currentStockValue = 0;
    let totalUnitsOnHand = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    const productTypeMap = new Map<
      string,
      {
        productType: string;
        stockInCost: number;
        consumedCost: number;
        currentStockValue: number;
        unitsAdded: number;
        unitsConsumed: number;
      }
    >();
    const ensureProdType = (pt: string) => {
      const key = pt || 'FOR_USE';
      const existing = productTypeMap.get(key);
      if (existing) return existing;
      const created = {
        productType: key,
        stockInCost: 0,
        consumedCost: 0,
        currentStockValue: 0,
        unitsAdded: 0,
        unitsConsumed: 0,
      };
      productTypeMap.set(key, created);
      return created;
    };

    let periodInventoryStockInCost = 0;
    let periodUnitsAdded = 0;
    let periodInventoryConsumedCost = 0;
    let periodUnitsConsumed = 0;

    for (const item of inventoryItems) {
      const qty = Number(item.quantity || 0);
      const price = Number(item.unitPrice || 0);
      const val = qty * price;
      currentStockValue += val;
      totalUnitsOnHand += qty;
      if (item.status === 'LOW_STOCK') lowStockCount++;
      if (item.status === 'OUT_OF_STOCK' || qty <= 0) outOfStockCount++;

      const ptEntry = ensureProdType(item.category?.productType || 'FOR_USE');
      ptEntry.currentStockValue += val;

      // Legacy fallback: items without any InventoryActivity rows
      if (
        (item._count?.activities || 0) === 0 &&
        qty > 0 &&
        this.isDateWithinTimestampFilter(item.createdAt, tsDateFilter)
      ) {
        periodUnitsAdded += qty;
        periodInventoryStockInCost += val;
        ptEntry.unitsAdded += qty;
        ptEntry.stockInCost += val;
        if (scope.isAllBranches && scope.isTenantAdminUser && item.branchId) {
          const bAgg = branchMap.get(item.branchId);
          if (bAgg) bAgg.inventoryCost += val;
        }
      }
    }

    for (const act of periodActivities) {
      const c = this.classifyInventoryActivity(act);
      const ptEntry = ensureProdType(act.item.category?.productType || 'FOR_USE');
      if (c.movementType === 'STOCK_IN') {
        periodUnitsAdded += c.unitsIn;
        periodInventoryStockInCost += c.stockInCost;
        ptEntry.unitsAdded += c.unitsIn;
        ptEntry.stockInCost += c.stockInCost;
        if (scope.isAllBranches && scope.isTenantAdminUser && act.item.branchId) {
          const bAgg = branchMap.get(act.item.branchId);
          if (bAgg) bAgg.inventoryCost += c.stockInCost;
        }
      } else if (c.movementType === 'CONSUMPTION') {
        periodUnitsConsumed += c.unitsConsumed;
        periodInventoryConsumedCost += c.consumedCost;
        ptEntry.unitsConsumed += c.unitsConsumed;
        ptEntry.consumedCost += c.consumedCost;
      }
    }

    currentStockValue = roundCurrency2(currentStockValue);
    periodInventoryStockInCost = roundCurrency2(periodInventoryStockInCost);
    periodInventoryConsumedCost = roundCurrency2(periodInventoryConsumedCost);

    // Expenses Summary & Category Breakdown
    let totalExpenses = 0;
    const expenseCatMap = new Map<
      string,
      { categoryId: string; categoryName: string; amount: number; count: number }
    >();

    for (const exp of expenses) {
      const amt = Number(exp.amount || 0);
      totalExpenses += amt;

      const catId = exp.category?.id || 'uncategorized';
      const catName = exp.category?.name || 'Other';
      const catEntry = expenseCatMap.get(catId) || {
        categoryId: catId,
        categoryName: catName,
        amount: 0,
        count: 0,
      };
      catEntry.amount += amt;
      catEntry.count += 1;
      expenseCatMap.set(catId, catEntry);

      if (scope.isAllBranches && scope.isTenantAdminUser && exp.branchId) {
        const bAgg = branchMap.get(exp.branchId);
        if (bAgg) bAgg.expenses += amt;
      }
    }

    totalExpenses = roundCurrency2(totalExpenses);
    const expenseCount = expenses.length;
    const avgExpense = expenseCount > 0 ? roundCurrency2(totalExpenses / expenseCount) : 0;
    const totalOutflows = roundCurrency2(periodInventoryStockInCost + totalExpenses);
    const totalRevenueCollected = roundCurrency2(totalCollected + directInventorySalesCollected);
    const netClinicBalance = roundCurrency2(totalRevenueCollected - totalOutflows);

    // 3. Contiguous Monthly Trend
    const trendBuckets = new Map<
      string,
      {
        quoted: number;
        appointmentCollected: number;
        inventorySalesCollected: number;
        expenses: number;
        inventoryCost: number;
      }
    >();
    for (const key of windowMonthKeys) {
      trendBuckets.set(key, {
        quoted: 0,
        appointmentCollected: 0,
        inventorySalesCollected: 0,
        expenses: 0,
        inventoryCost: 0,
      });
    }

    for (const apt of trendAppointments) {
      const key = apt.date.toISOString().slice(0, 7);
      const bucket = trendBuckets.get(key);
      if (!bucket) continue;

      const plannedFallback = (apt.appointmentServices || []).reduce(
        (s, srv) => s + Number(srv.unitPrice || 0) * (srv.quantity || 1),
        0,
      );
      const planned =
        apt.expectedAmount !== null && apt.expectedAmount !== undefined
          ? Number(apt.expectedAmount)
          : plannedFallback;
      const isCancelledInc = apt.incomeRecord?.status === 'CANCELLED';
      const billed = !isCancelledInc ? Number(apt.incomeRecord?.grandTotal || 0) : 0;
      const paid = !isCancelledInc ? Number(apt.incomeRecord?.totalPaid || 0) : 0;

      const quoted =
        apt.status === 'COMPLETED'
          ? billed
          : apt.status === 'IN_PROGRESS'
            ? Math.max(planned, billed)
            : planned;

      bucket.quoted += quoted;
      bucket.appointmentCollected += paid;
    }

    for (const sale of trendInventorySales) {
      const key = sale.incomeDate.toISOString().slice(0, 7);
      const bucket = trendBuckets.get(key);
      if (bucket) {
        bucket.inventorySalesCollected += Number(sale.totalPaid || 0);
      }
    }

    for (const exp of trendExpenses) {
      const key = exp.expenseDate.toISOString().slice(0, 7);
      const bucket = trendBuckets.get(key);
      if (bucket) {
        bucket.expenses += Number(exp.amount || 0);
      }
    }

    for (const act of trendActivities) {
      const c = this.classifyInventoryActivity(act);
      if (c.movementType !== 'STOCK_IN') continue;
      const parts = getTimePartsInTz(act.createdAt, scope.timezone);
      const key = `${parts.year}-${String(parts.month).padStart(2, '0')}`;
      const bucket = trendBuckets.get(key);
      if (bucket) {
        bucket.inventoryCost += c.stockInCost;
      }
    }

    const monthlyTrend = windowMonthKeys.map((month) => {
      const b = trendBuckets.get(month)!;
      const appointmentCollected = roundCurrency2(b.appointmentCollected);
      const inventorySalesCollected = roundCurrency2(b.inventorySalesCollected);
      const collected = roundCurrency2(appointmentCollected + inventorySalesCollected);
      const expTotal = roundCurrency2(b.expenses);
      const invCostTotal = roundCurrency2(b.inventoryCost);
      const outflows = roundCurrency2(expTotal + invCostTotal);
      return {
        month,
        quoted: roundCurrency2(b.quoted),
        collected,
        appointmentCollected,
        inventorySalesCollected,
        expenses: expTotal,
        inventoryCost: invCostTotal,
        outflows,
      };
    });

    // 4. Breakdowns & Multi-Branch Formatting
    const expensesByCategory = Array.from(expenseCatMap.values())
      .map((c) => ({
        ...c,
        amount: roundCurrency2(c.amount),
        percentage: totalExpenses > 0 ? this.round1((c.amount / totalExpenses) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const inventoryByProductType = Array.from(productTypeMap.values())
      .map((p) => ({
        ...p,
        stockInCost: roundCurrency2(p.stockInCost),
        consumedCost: roundCurrency2(p.consumedCost),
        currentStockValue: roundCurrency2(p.currentStockValue),
        percentage:
          periodInventoryStockInCost > 0
            ? this.round1((p.stockInCost / periodInventoryStockInCost) * 100)
            : currentStockValue > 0
              ? this.round1((p.currentStockValue / currentStockValue) * 100)
              : 0,
      }))
      .sort((a, b) => b.stockInCost - a.stockInCost || b.currentStockValue - a.currentStockValue);

    const totalMethodAmount = Array.from(paymentMethodMap.values()).reduce(
      (s, m) => s + m.amount,
      0,
    );
    const paymentMethodBreakdown = Array.from(paymentMethodMap.values())
      .map((m) => ({
        method: m.method,
        amount: roundCurrency2(m.amount),
        count: m.count,
        percentage: totalMethodAmount > 0 ? this.round1((m.amount / totalMethodAmount) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const branchPerformance =
      scope.isAllBranches && scope.isTenantAdminUser
        ? Array.from(branchMap.values())
            .map((b) => {
              const quoted = roundCurrency2(b.quoted);
              const collected = roundCurrency2(b.collected);
              const pending = roundCurrency2(b.pending);
              const invCost = roundCurrency2(b.inventoryCost);
              const expAmt = roundCurrency2(b.expenses);
              const outflows = roundCurrency2(invCost + expAmt);
              const netBalance = roundCurrency2(
                collected + b.inventorySalesCollected - outflows,
              );
              return {
                branchId: b.branchId,
                branchName: b.branchName,
                branchCode: b.branchCode,
                appointmentsCount: b.appointmentsCount,
                quoted,
                collected,
                pending,
                completedPending: roundCurrency2(b.completedPending),
                inventoryCost: invCost,
                expenses: expAmt,
                outflows,
                netBalance,
                collectionRate: quoted > 0 ? this.round1((collected / quoted) * 100) : 0,
              };
            })
            .sort((a, b) => b.quoted - a.quoted || b.outflows - a.outflows)
        : [];

    const branchCharts =
      scope.isAllBranches && scope.isTenantAdminUser && branchPerformance.length > 0
        ? {
            revenueVsOutflowsByBranch: branchPerformance.map((b) => ({
              branchName: b.branchCode || b.branchName,
              collected: b.collected,
              outflows: b.outflows,
            })),
            collectionsVsPendingByBranch: branchPerformance.map((b) => ({
              branchName: b.branchCode || b.branchName,
              collected: b.collected,
              pending: b.pending,
            })),
          }
        : null;

    return {
      scope: {
        isTenantAdmin: scope.isTenantAdminUser,
        isClinicAdmin: scope.isClinicAdminUser,
        isAllBranches: scope.isAllBranches,
        branchId: scope.scopedBranchId,
        branchCode: scope.branchCode,
        branchName: scope.branchName,
        currency: scope.currency,
        timezone: scope.timezone,
      },
      appointmentSummary: {
        totalAppointments,
        totalQuoted,
        plannedExpectedTotal: roundCurrency2(plannedExpectedTotal),
        actualBilledTotal: roundCurrency2(actualBilledTotal),
        totalCollected,
        directCollected: roundCurrency2(directCollected),
        advanceCollected: roundCurrency2(advanceCollected),
        directInventorySalesCollected,
        totalPending,
        billedPendingAmount: roundCurrency2(billedPendingAmount),
        unbilledPendingAmount: roundCurrency2(unbilledPendingAmount),
        completedPendingAmount,
        completedPendingCount,
        collectionRate,
        pendingRate,
        paidCount,
        partialCount,
        pendingUnpaidCount,
        scheduledOrActiveCount,
      },
      inventoryExpenseSummary: {
        periodInventoryStockInCost,
        periodUnitsAdded,
        periodInventoryConsumedCost,
        periodUnitsConsumed,
        currentStockValue,
        totalUnitsOnHand,
        totalItemsCount: inventoryItems.length,
        lowStockCount,
        outOfStockCount,
        totalExpenses,
        expenseCount,
        avgExpense,
        totalOutflows,
        totalRevenueCollected,
        netClinicBalance,
      },
      monthlyTrend,
      paymentDistribution: {
        totalAppointments,
        paidCount,
        partialCount,
        pendingUnpaidCount,
        scheduledOrActiveCount,
        paidPercentage:
          totalAppointments > 0 ? this.round1((paidCount / totalAppointments) * 100) : 0,
        partialPercentage:
          totalAppointments > 0 ? this.round1((partialCount / totalAppointments) * 100) : 0,
        pendingUnpaidPercentage:
          totalAppointments > 0 ? this.round1((pendingUnpaidCount / totalAppointments) * 100) : 0,
        scheduledPercentage:
          totalAppointments > 0
            ? this.round1((scheduledOrActiveCount / totalAppointments) * 100)
            : 0,
      },
      expensesByCategory,
      inventoryByProductType,
      paymentMethodBreakdown,
      branchPerformance,
      branchCharts,
      doctors,
    };
  }

  // ──────────────── 2. COMPLETED APPOINTMENTS PENDING PAYMENTS ────────────────

  async getPendingPayments(
    query: QueryClinicPendingPaymentsDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const scope = await this.resolveClinicScope(actor, tenantId, query.branchId);
    const calDateFilter = this.buildCalendarDateFilter(query.startDate, query.endDate);
    const { page, pageSize } = this.parsePagination(query.page, query.pageSize);

    const where: Prisma.AppointmentWhereInput = {
      ...this.buildAppointmentScopeWhere(scope),
      status: 'COMPLETED',
      ...(calDateFilter ? { date: calDateFilter } : {}),
      ...(query.doctorId && query.doctorId !== 'all' ? { doctorId: query.doctorId } : {}),
      incomeRecord: {
        is: {
          status: { not: 'CANCELLED' },
          balanceDue: { gt: new Prisma.Decimal('0.009') },
        },
      },
    };

    const completedPendingApts = await this.prisma.appointment.findMany({
      where,
      include: CLINIC_APT_INCLUDE,
      orderBy: [{ date: 'desc' }, { startTime: 'desc' }],
    });

    const enriched = completedPendingApts.map((apt) => {
      const f = this.computeAppointmentFinancials(apt);
      return {
        id: apt.id,
        appointmentId: apt.id,
        appointmentNumber: apt.appointmentNumber,
        incomeRecordId: apt.incomeRecord?.id || null,
        incomeNumber: apt.incomeRecord?.incomeNumber || null,
        date: apt.date.toISOString(),
        startTime: apt.startTime,
        endTime: apt.endTime,
        patientId: apt.patient.id,
        patientName: this.formatPatientName(apt.patient),
        patientRecordNumber: apt.patient.recordNumber,
        patientPhone: apt.patient.phoneNumber
          ? `${apt.patient.phoneCountryCode || '+52'} ${apt.patient.phoneNumber}`
          : null,
        doctorId: apt.doctor.id,
        doctorName: apt.doctor.name,
        doctorColor: apt.doctor.colorCode || null,
        branchId: apt.branchId,
        branchName: apt.branch?.name || scope.branchName || null,
        branchCode: apt.branch?.code || scope.branchCode || null,
        quoted: f.effectiveQuoted,
        totalServices: f.totalServices,
        totalProducts: f.totalProducts,
        totalDiscount: f.totalDiscount,
        collected: f.collected,
        directPaid: f.directPaid,
        advanceUsed: f.advanceUsed,
        pending: f.effectivePending,
        paymentState: f.paymentState as 'UNPAID' | 'PARTIAL' | 'PENDING',
        paymentMethods: f.paymentMethods,
      };
    });

    const unpaidCount = enriched.filter((r) => r.paymentState === 'PENDING').length;
    const partialCount = enriched.filter((r) => r.paymentState === 'PARTIAL').length;
    const totalPendingAmount = roundCurrency2(enriched.reduce((s, r) => s + r.pending, 0));
    const totalBilledAmount = roundCurrency2(enriched.reduce((s, r) => s + r.quoted, 0));
    const totalCollectedAmount = roundCurrency2(enriched.reduce((s, r) => s + r.collected, 0));

    let filtered = enriched;
    if (query.paymentState === 'UNPAID') {
      filtered = filtered.filter((r) => r.paymentState === 'PENDING');
    } else if (query.paymentState === 'PARTIAL') {
      filtered = filtered.filter((r) => r.paymentState === 'PARTIAL');
    }

    if (query.search?.trim()) {
      const q = query.search.trim().toLowerCase();
      filtered = filtered.filter(
        (r) =>
          r.appointmentNumber.toLowerCase().includes(q) ||
          (r.incomeNumber && r.incomeNumber.toLowerCase().includes(q)) ||
          r.patientName.toLowerCase().includes(q) ||
          r.patientRecordNumber.toLowerCase().includes(q) ||
          r.doctorName.toLowerCase().includes(q),
      );
    }

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);
    const items = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

    return {
      summary: {
        totalPendingCount: enriched.length,
        unpaidCount,
        partialCount,
        totalBilledAmount,
        totalCollectedAmount,
        totalPendingAmount,
        filteredPendingAmount: roundCurrency2(filtered.reduce((s, r) => s + r.pending, 0)),
      },
      items,
      pagination: {
        page: safePage,
        pageSize,
        totalItems,
        totalPages,
      },
    };
  }
}
