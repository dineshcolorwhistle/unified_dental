import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { WorkOrderStatus } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { AuthenticatedUser } from '../../shared/common/decorators/current-user.decorator';
import { NotificationsGateway } from '../../core/notifications/notifications.gateway';
import {
  computeWorkOrderFinancials,
  roundCurrency2,
  syncWorkOrderFinancials,
} from '../lab/work-orders/utils/work-order-financials.util';
import {
  QueryFinanceOverviewDto,
  QueryDoctorBalancesDto,
  QueryDoctorListsDto,
  QueryDoctorOrdersDto,
  QueryPendingOrdersDto,
} from './dto';

@Injectable()
export class FinanceService {
  private readonly logger = new Logger(FinanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsGateway: NotificationsGateway,
  ) {}

  // ──────────────── Role & Access Helpers ────────────────

  async isTenantAdmin(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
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

  async isLabAdmin(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    const hasLabAdminRole = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase();
      return lower === 'lab-admin' || lower === 'lab admin' || lower.includes('lab administrator');
    });
    if (hasLabAdminRole) return true;

    const userRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: { in: ['lab-admin'] } },
      },
    });

    return Boolean(userRole);
  }

  async isClinicAdmin(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    const hasClinicAdminRole = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase();
      return (
        lower === 'clinic-admin' ||
        lower.includes('clinic administrator') ||
        lower.includes('clinic admin')
      );
    });
    if (hasClinicAdminRole) return true;

    const userRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: { in: ['clinic-admin'] } },
      },
    });

    return Boolean(userRole);
  }

  /**
   * Resolve branch for the actor. Lab Admins get their assigned branch.
   */
  async resolveBranch(
    actor: AuthenticatedUser,
    tenantId: string,
    moduleKey?: string,
  ): Promise<string> {
    const userRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        branch: moduleKey ? { tenantId, moduleKey } : { tenantId },
      },
      include: { branch: true },
    });

    if (userRole?.branchId) {
      return userRole.branchId;
    }

    const userBranch = await this.prisma.userBranch.findFirst({
      where: {
        userId: actor.id,
        branch: moduleKey ? { tenantId, moduleKey } : { tenantId },
      },
    });

    if (userBranch?.branchId) {
      return userBranch.branchId;
    }

    throw new ForbiddenException(
      moduleKey
        ? `User is not assigned to any ${moduleKey} branch.`
        : 'User is not assigned to any branch in this organization.',
    );
  }

  private async resolveLabScope(
    actor: AuthenticatedUser,
    tenantId: string,
    requestedBranchId?: string,
    allowClinicAdmin = false,
  ): Promise<{
    isTenantAdminUser: boolean;
    isAllBranches: boolean;
    branchFilter: { branchId?: string };
    scopedBranchId: string | null;
  }> {
    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    const isLabAdminUser = await this.isLabAdmin(actor, tenantId);
    const isClinicAdminUser = allowClinicAdmin
      ? await this.isClinicAdmin(actor, tenantId)
      : false;

    if (!isTenantAdminUser && !isLabAdminUser && !isClinicAdminUser) {
      throw new ForbiddenException('You do not have permission to access finance reports.');
    }

    if (isTenantAdminUser) {
      if (!requestedBranchId || requestedBranchId === 'all') {
        return {
          isTenantAdminUser: true,
          isAllBranches: true,
          branchFilter: {},
          scopedBranchId: null,
        };
      }
      return {
        isTenantAdminUser: true,
        isAllBranches: false,
        branchFilter: { branchId: requestedBranchId },
        scopedBranchId: requestedBranchId,
      };
    }

    const assignedBranchId = await this.resolveBranch(actor, tenantId, 'LAB');
    return {
      isTenantAdminUser: false,
      isAllBranches: false,
      branchFilter: { branchId: assignedBranchId },
      scopedBranchId: assignedBranchId,
    };
  }

  // ──────────────── Date & Math Helpers ────────────────

  private round1(value: number): number {
    return Math.round((Number(value) || 0) * 10) / 10;
  }

  private buildDateFilter(startDate?: string, endDate?: string): any {
    const filter: any = {};
    if (startDate) {
      const sMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(startDate);
      if (sMatch) {
        filter.gte = new Date(
          Date.UTC(
            parseInt(sMatch[1], 10),
            parseInt(sMatch[2], 10) - 1,
            parseInt(sMatch[3], 10),
            0,
            0,
            0,
            0,
          ),
        );
      }
    }
    if (endDate) {
      const eMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(endDate);
      if (eMatch) {
        filter.lte = new Date(
          Date.UTC(
            parseInt(eMatch[1], 10),
            parseInt(eMatch[2], 10) - 1,
            parseInt(eMatch[3], 10),
            23,
            59,
            59,
            999,
          ),
        );
      }
    }
    return Object.keys(filter).length ? filter : undefined;
  }

  private formatMonthKey(year: number, monthIndexZeroBased: number): string {
    const date = new Date(Date.UTC(year, monthIndexZeroBased, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  }

  private buildContiguousMonthlyTrend(
    workOrders: Array<{
      createdAt: Date;
      quoted: number;
      collected: number;
    }>,
    trendRange: '3M' | '6M' | '1Y' = '6M',
    endDate?: string,
  ) {
    const monthlyMap = new Map<string, { quoted: number; collected: number }>();
    let latestOrderYear = 0;
    let latestOrderMonth = -1;

    for (const wo of workOrders) {
      const d = new Date(wo.createdAt);
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth();
      if (y > latestOrderYear || (y === latestOrderYear && m > latestOrderMonth)) {
        latestOrderYear = y;
        latestOrderMonth = m;
      }
      const key = `${y}-${String(m + 1).padStart(2, '0')}`;
      const existing = monthlyMap.get(key) || { quoted: 0, collected: 0 };
      existing.quoted += wo.quoted;
      existing.collected += wo.collected;
      monthlyMap.set(key, existing);
    }

    const windowMonths = trendRange === '3M' ? 3 : trendRange === '1Y' ? 12 : 6;

    const now = new Date();
    let anchorYear = now.getUTCFullYear();
    let anchorMonth = now.getUTCMonth();

    if (endDate) {
      const eMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(endDate);
      if (eMatch) {
        anchorYear = parseInt(eMatch[1], 10);
        anchorMonth = parseInt(eMatch[2], 10) - 1;
      }
    } else if (
      latestOrderYear > anchorYear ||
      (latestOrderYear === anchorYear && latestOrderMonth > anchorMonth)
    ) {
      anchorYear = latestOrderYear;
      anchorMonth = latestOrderMonth;
    }

    const trend: Array<{ month: string; quoted: number; collected: number }> = [];
    for (let offset = windowMonths - 1; offset >= 0; offset--) {
      const key = this.formatMonthKey(anchorYear, anchorMonth - offset);
      const bucket = monthlyMap.get(key) || { quoted: 0, collected: 0 };
      trend.push({
        month: key,
        quoted: roundCurrency2(bucket.quoted),
        collected: roundCurrency2(bucket.collected),
      });
    }

    return trend;
  }

  // ──────────────── OVERVIEW (LAB ONLY) ────────────────

  async getOverview(
    query: QueryFinanceOverviewDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const moduleKey = query.moduleKey || 'LAB';

    // Clinic Finance remains untouched and strictly isolated
    if (moduleKey === 'CLINIC') {
      return {
        kpis: {
          totalRevenue: 0,
          totalCollected: 0,
          outstanding: 0,
          completedWoOutstanding: 0,
          completedPendingCount: 0,
          outstandingPercentage: 0,
          completedOutstandingPercentage: 0,
          collectionPercentage: 0,
          paidCount: 0,
          pendingPayments: 0,
          totalOrders: 0,
          avgMonthlyRevenue: 0,
          doctorsWithPending: 0,
          totalDoctorLists: 0,
          branchCode: null,
          branchName: null,
        },
        monthlyTrend: [],
        paymentDistribution: {
          totalOrders: 0,
          paidCount: 0,
          pendingCount: 0,
          paidPercentage: 0,
          pendingPercentage: 0,
        },
        branchPerformance: [],
        branchCharts: null,
        isAllBranches: true,
      };
    }

    const { isTenantAdminUser, isAllBranches, branchFilter, scopedBranchId } =
      await this.resolveLabScope(actor, tenantId, query.branchId, true);

    const dateFilter = this.buildDateFilter(query.startDate, query.endDate);
    const where: any = {
      tenantId,
      moduleKey: 'LAB',
      status: { not: WorkOrderStatus.CANCELLED },
      ...branchFilter,
    };
    if (dateFilter) {
      where.createdAt = dateFilter;
    }

    const [workOrders, activeDoctors, totalDoctorLists, scopedBranch] = await Promise.all([
      this.prisma.workOrder.findMany({
        where,
        select: {
          id: true,
          branchId: true,
          doctorId: true,
          status: true,
          totalQuote: true,
          initialPayment: true,
          createdAt: true,
          payments: {
            select: { amount: true, status: true },
          },
          branch: { select: { id: true, name: true, code: true } },
        },
      }),
      this.prisma.doctor.findMany({
        where: {
          tenantId,
          moduleKey: 'LAB',
          ...branchFilter,
          isActive: true,
        },
        select: { id: true },
      }),
      this.prisma.doctorList.count({
        where: {
          tenantId,
          moduleKey: 'LAB',
          ...branchFilter,
        },
      }),
      scopedBranchId
        ? this.prisma.branch.findUnique({
            where: { id: scopedBranchId },
            select: { id: true, name: true, code: true },
          })
        : Promise.resolve(null),
    ]);

    let totalRevenue = 0;
    let totalCollected = 0;
    let completedWoOutstanding = 0;
    let completedPendingCount = 0;
    let pendingPaymentsCount = 0;
    let paidCount = 0;

    const doctorOutstandingMap = new Map<string, number>();
    const activeDoctorIds = new Set(activeDoctors.map((d) => d.id));
    const trendInputs: Array<{ createdAt: Date; quoted: number; collected: number }> = [];

    for (const wo of workOrders) {
      const f = computeWorkOrderFinancials(wo);
      totalRevenue += f.quoted;
      totalCollected += f.collected;
      completedWoOutstanding += f.completedWoOutstanding;
      if (f.completedWoOutstanding > 0) {
        completedPendingCount++;
      }

      if (f.isPaid) {
        paidCount++;
      } else {
        pendingPaymentsCount++;
      }

      doctorOutstandingMap.set(
        wo.doctorId,
        (doctorOutstandingMap.get(wo.doctorId) || 0) + f.outstanding,
      );

      trendInputs.push({
        createdAt: wo.createdAt,
        quoted: f.quoted,
        collected: f.collected,
      });
    }

    totalRevenue = roundCurrency2(totalRevenue);
    totalCollected = roundCurrency2(totalCollected);
    completedWoOutstanding = roundCurrency2(completedWoOutstanding);

    const outstanding = Math.max(0, roundCurrency2(totalRevenue - totalCollected));
    const collectionPercentage =
      totalRevenue > 0 ? this.round1((totalCollected / totalRevenue) * 100) : 0;
    const outstandingPercentage =
      totalRevenue > 0 ? this.round1((outstanding / totalRevenue) * 100) : 0;
    const completedOutstandingPercentage =
      outstanding > 0 ? this.round1((completedWoOutstanding / outstanding) * 100) : 0;

    let doctorsWithPending = 0;
    for (const [docId, docOutstanding] of doctorOutstandingMap.entries()) {
      if (roundCurrency2(docOutstanding) > 0 && (activeDoctorIds.has(docId) || docOutstanding > 0)) {
        doctorsWithPending++;
      }
    }

    const monthlyTrend = this.buildContiguousMonthlyTrend(
      trendInputs,
      query.trendRange || '6M',
      query.endDate,
    );

    const avgMonthlyRevenue = roundCurrency2(
      totalRevenue / Math.max(monthlyTrend.length, 1),
    );

    const totalOrders = workOrders.length;
    const paymentDistribution = {
      totalOrders,
      paidCount,
      pendingCount: pendingPaymentsCount,
      paidPercentage: totalOrders > 0 ? this.round1((paidCount / totalOrders) * 100) : 0,
      pendingPercentage:
        totalOrders > 0 ? this.round1((pendingPaymentsCount / totalOrders) * 100) : 0,
    };

    // Branch performance (only for Tenant Admin "All Branches" mode)
    let branchPerformance: any[] = [];
    let branchCharts: any = null;

    if (isAllBranches && isTenantAdminUser) {
      const branchMap = new Map<
        string,
        {
          branchId: string;
          branchName: string;
          branchCode: string | null;
          quoted: number;
          collected: number;
          completedWoOutstanding: number;
          paidCount: number;
          pendingCount: number;
        }
      >();

      for (const wo of workOrders) {
        const f = computeWorkOrderFinancials(wo);
        const bId = wo.branchId;
        const bName = wo.branch?.name || 'Unknown';
        const bCode = wo.branch?.code || null;

        const existing = branchMap.get(bId) || {
          branchId: bId,
          branchName: bName,
          branchCode: bCode,
          quoted: 0,
          collected: 0,
          completedWoOutstanding: 0,
          paidCount: 0,
          pendingCount: 0,
        };

        existing.quoted += f.quoted;
        existing.collected += f.collected;
        existing.completedWoOutstanding += f.completedWoOutstanding;
        if (f.isPaid) {
          existing.paidCount++;
        } else {
          existing.pendingCount++;
        }

        branchMap.set(bId, existing);
      }

      const activeBranches = await this.prisma.branch.findMany({
        where: { tenantId, moduleKey: 'LAB', status: 'ACTIVE' },
        select: { id: true, name: true, code: true },
      });

      for (const branch of activeBranches) {
        if (!branchMap.has(branch.id)) {
          branchMap.set(branch.id, {
            branchId: branch.id,
            branchName: branch.name,
            branchCode: branch.code || null,
            quoted: 0,
            collected: 0,
            completedWoOutstanding: 0,
            paidCount: 0,
            pendingCount: 0,
          });
        }
      }

      branchPerformance = Array.from(branchMap.values()).map((bp) => {
        const quoted = roundCurrency2(bp.quoted);
        const collected = roundCurrency2(bp.collected);
        const branchOutstanding = Math.max(0, roundCurrency2(quoted - collected));
        return {
          branchId: bp.branchId,
          branchName: bp.branchName,
          branchCode: bp.branchCode,
          quoted,
          collected,
          outstanding: branchOutstanding,
          completedWoOutstanding: roundCurrency2(bp.completedWoOutstanding),
          collectionPercentage:
            quoted > 0 ? this.round1((collected / quoted) * 100) : 0,
          paidCount: bp.paidCount,
          pendingCount: bp.pendingCount,
        };
      });

      branchCharts = {
        revenueByBranch: branchPerformance.map((bp) => ({
          branchName: bp.branchName,
          revenue: bp.quoted,
        })),
        collectionsVsOutstandingByBranch: branchPerformance.map((bp) => ({
          branchName: bp.branchName,
          collected: bp.collected,
          outstanding: bp.outstanding,
        })),
      };
    }

    return {
      kpis: {
        totalRevenue,
        totalCollected,
        outstanding,
        completedWoOutstanding,
        completedPendingCount,
        outstandingPercentage,
        completedOutstandingPercentage,
        collectionPercentage,
        paidCount,
        pendingPayments: pendingPaymentsCount,
        totalOrders,
        avgMonthlyRevenue,
        doctorsWithPending,
        totalDoctorLists,
        branchCode: scopedBranch?.code || null,
        branchName: scopedBranch?.name || null,
      },
      monthlyTrend,
      paymentDistribution,
      branchPerformance,
      branchCharts,
      isAllBranches,
    };
  }

  // ──────────────── PENDING PAYMENT WORK ORDERS TRACKER (LAB ONLY) ────────────────

  async getPendingOrders(
    query: QueryPendingOrdersDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const moduleKey = query.moduleKey || 'LAB';
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 10));

    if (moduleKey === 'CLINIC') {
      return {
        summary: {
          totalPendingCount: 0,
          totalPendingAmount: 0,
          completedPendingCount: 0,
          completedPendingAmount: 0,
        },
        items: [],
        pagination: {
          page,
          pageSize,
          totalItems: 0,
          totalPages: 0,
        },
      };
    }

    const { branchFilter } = await this.resolveLabScope(
      actor,
      tenantId,
      query.branchId,
      true,
    );

    const dateFilter = this.buildDateFilter(query.startDate, query.endDate);
    const baseWhere: any = {
      tenantId,
      moduleKey: 'LAB',
      status: { not: WorkOrderStatus.CANCELLED },
      ...branchFilter,
    };
    if (dateFilter) {
      baseWhere.createdAt = dateFilter;
    }

    if (query.search && query.search.trim()) {
      const q = query.search.trim();
      baseWhere.OR = [
        { folioNumber: { contains: q, mode: 'insensitive' } },
        { patient: { contains: q, mode: 'insensitive' } },
        { doctor: { name: { contains: q, mode: 'insensitive' } } },
        { doctor: { clinicName: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const orders = await this.prisma.workOrder.findMany({
      where: baseWhere,
      select: {
        id: true,
        folioNumber: true,
        patient: true,
        deliveryDate: true,
        totalQuote: true,
        initialPayment: true,
        status: true,
        createdAt: true,
        branchId: true,
        branch: { select: { id: true, name: true, code: true } },
        doctor: { select: { id: true, name: true, clinicName: true } },
        payments: { select: { amount: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const unpaidOrders = orders
      .map((wo) => {
        const f = computeWorkOrderFinancials(wo);
        return { wo, f };
      })
      .filter(({ f }) => f.outstanding > 0);

    let totalPendingAmount = 0;
    let completedPendingCount = 0;
    let completedPendingAmount = 0;

    for (const { wo, f } of unpaidOrders) {
      totalPendingAmount += f.outstanding;
      if (wo.status === WorkOrderStatus.COMPLETED) {
        completedPendingCount++;
        completedPendingAmount += f.outstanding;
      }
    }

    const filteredOrders =
      query.status && query.status !== 'ALL'
        ? unpaidOrders.filter(({ wo }) => wo.status === query.status)
        : unpaidOrders;

    const totalItems = filteredOrders.length;
    const totalPages = Math.ceil(totalItems / pageSize) || 1;
    const paginated = filteredOrders
      .slice((page - 1) * pageSize, page * pageSize)
      .map(({ wo, f }) => ({
        id: wo.id,
        folioNumber: wo.folioNumber,
        patient: wo.patient || '—',
        doctorId: wo.doctor.id,
        doctorName: wo.doctor.name,
        clinicName: wo.doctor.clinicName || null,
        branchId: wo.branchId,
        branchName: wo.branch?.name || '—',
        branchCode: wo.branch?.code || null,
        quoted: f.quoted,
        collected: f.collected,
        outstanding: f.outstanding,
        deliveryDate: wo.deliveryDate,
        status: wo.status,
        createdAt: wo.createdAt,
      }));

    return {
      summary: {
        totalPendingCount: unpaidOrders.length,
        totalPendingAmount: roundCurrency2(totalPendingAmount),
        completedPendingCount,
        completedPendingAmount: roundCurrency2(completedPendingAmount),
      },
      items: paginated,
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages,
      },
    };
  }

  // ──────────────── DOCTOR BALANCES (LAB ONLY) ────────────────

  async getDoctorBalances(
    query: QueryDoctorBalancesDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const moduleKey = query.moduleKey || 'LAB';
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 10));

    if (moduleKey === 'CLINIC') {
      return {
        kpis: {
          totalOutstandingBalance: 0,
          completedWoOutstanding: 0,
          collectionPercentage: 0,
          completedOutstandingPercentage: 0,
          doctorsWithPending: 0,
          totalDoctors: 0,
          quotedRevenue: 0,
          totalCollected: 0,
        },
        items: [],
        subtotal: {
          totalOrders: 0,
          quoted: 0,
          collected: 0,
          outstanding: 0,
          completedWoOutstanding: 0,
        },
        pagination: {
          page,
          pageSize,
          totalItems: 0,
          totalPages: 0,
        },
      };
    }

    const { branchFilter } = await this.resolveLabScope(
      actor,
      tenantId,
      query.branchId,
      true,
    );

    const dateFilter = this.buildDateFilter(query.startDate, query.endDate);

    // Fetch all non-cancelled Lab work orders in branch/date scope
    const woWhere: any = {
      tenantId,
      moduleKey: 'LAB',
      status: { not: WorkOrderStatus.CANCELLED },
      ...branchFilter,
    };
    if (dateFilter) {
      woWhere.createdAt = dateFilter;
    }

    const [activeDoctors, workOrders] = await Promise.all([
      this.prisma.doctor.findMany({
        where: {
          tenantId,
          moduleKey: 'LAB',
          ...branchFilter,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          clinicName: true,
          phone: true,
          colorCode: true,
        },
      }),
      this.prisma.workOrder.findMany({
        where: woWhere,
        select: {
          id: true,
          doctorId: true,
          status: true,
          totalQuote: true,
          initialPayment: true,
          doctor: {
            select: {
              id: true,
              name: true,
              clinicName: true,
              phone: true,
              colorCode: true,
            },
          },
          payments: {
            select: { amount: true, status: true },
          },
        },
      }),
    ]);

    // Merge active doctors and any doctor who has orders in the filtered range
    const doctorMap = new Map<
      string,
      {
        id: string;
        name: string;
        clinicName: string | null;
        phone: string | null;
        colorCode: string | null;
      }
    >();

    for (const doc of activeDoctors) {
      doctorMap.set(doc.id, {
        id: doc.id,
        name: doc.name,
        clinicName: doc.clinicName || null,
        phone: doc.phone || null,
        colorCode: doc.colorCode || null,
      });
    }

    for (const wo of workOrders) {
      if (wo.doctor && !doctorMap.has(wo.doctor.id)) {
        doctorMap.set(wo.doctor.id, {
          id: wo.doctor.id,
          name: wo.doctor.name,
          clinicName: wo.doctor.clinicName || null,
          phone: wo.doctor.phone || null,
          colorCode: wo.doctor.colorCode || null,
        });
      }
    }

    const doctorAggMap = new Map<
      string,
      {
        totalOrders: number;
        quoted: number;
        collected: number;
        outstanding: number;
        completedWoOutstanding: number;
        pendingCount: number;
        completedPendingCount: number;
      }
    >();

    for (const wo of workOrders) {
      const f = computeWorkOrderFinancials(wo);
      const existing = doctorAggMap.get(wo.doctorId) || {
        totalOrders: 0,
        quoted: 0,
        collected: 0,
        outstanding: 0,
        completedWoOutstanding: 0,
        pendingCount: 0,
        completedPendingCount: 0,
      };
      existing.totalOrders++;
      existing.quoted += f.quoted;
      existing.collected += f.collected;
      existing.outstanding += f.outstanding;
      existing.completedWoOutstanding += f.completedWoOutstanding;
      if (!f.isPaid) {
        existing.pendingCount++;
      }
      if (f.completedWoOutstanding > 0) {
        existing.completedPendingCount++;
      }
      doctorAggMap.set(wo.doctorId, existing);
    }

    const allItems = Array.from(doctorMap.values()).map((doc) => {
      const agg = doctorAggMap.get(doc.id) || {
        totalOrders: 0,
        quoted: 0,
        collected: 0,
        outstanding: 0,
        completedWoOutstanding: 0,
        pendingCount: 0,
        completedPendingCount: 0,
      };
      const quoted = roundCurrency2(agg.quoted);
      const collected = roundCurrency2(agg.collected);
      const outstanding = Math.max(0, roundCurrency2(quoted - collected));
      const completedWoOutstanding = roundCurrency2(agg.completedWoOutstanding);

      return {
        id: doc.id,
        name: doc.name,
        clinicName: doc.clinicName,
        phone: doc.phone,
        colorCode: doc.colorCode,
        totalOrders: agg.totalOrders,
        quoted,
        collected,
        outstanding,
        completedWoOutstanding,
        pendingCount: agg.pendingCount,
        completedPendingCount: agg.completedPendingCount,
        status: (outstanding > 0 ? 'PENDING' : 'SETTLED') as 'PENDING' | 'SETTLED',
      };
    });

    // Full-scope KPIs (consistent with Overview across branch/date filters)
    const fullQuotedRevenue = roundCurrency2(
      allItems.reduce((s, i) => s + i.quoted, 0),
    );
    const fullTotalCollected = roundCurrency2(
      allItems.reduce((s, i) => s + i.collected, 0),
    );
    const fullOutstandingBalance = Math.max(
      0,
      roundCurrency2(fullQuotedRevenue - fullTotalCollected),
    );
    const fullCompletedWoOutstanding = roundCurrency2(
      allItems.reduce((s, i) => s + i.completedWoOutstanding, 0),
    );
    const doctorsWithPending = allItems.filter((i) => i.outstanding > 0).length;

    const kpis = {
      quotedRevenue: fullQuotedRevenue,
      totalCollected: fullTotalCollected,
      totalOutstandingBalance: fullOutstandingBalance,
      completedWoOutstanding: fullCompletedWoOutstanding,
      collectionPercentage:
        fullQuotedRevenue > 0
          ? this.round1((fullTotalCollected / fullQuotedRevenue) * 100)
          : 0,
      completedOutstandingPercentage:
        fullOutstandingBalance > 0
          ? this.round1((fullCompletedWoOutstanding / fullOutstandingBalance) * 100)
          : 0,
      doctorsWithPending,
      totalDoctors: allItems.length,
    };

    // Apply search and onlyPending filters for table rows + subtotal
    let filteredItems = allItems;
    if (query.search && query.search.trim()) {
      const s = query.search.trim().toLowerCase();
      filteredItems = filteredItems.filter(
        (i) =>
          i.name.toLowerCase().includes(s) ||
          (i.clinicName && i.clinicName.toLowerCase().includes(s)) ||
          (i.phone && i.phone.toLowerCase().includes(s)),
      );
    }

    if (query.onlyPending) {
      filteredItems = filteredItems.filter((i) => i.outstanding > 0);
    }

    filteredItems.sort((a, b) => b.outstanding - a.outstanding || a.name.localeCompare(b.name));

    const subtotal = {
      totalOrders: filteredItems.reduce((s, i) => s + i.totalOrders, 0),
      quoted: roundCurrency2(filteredItems.reduce((s, i) => s + i.quoted, 0)),
      collected: roundCurrency2(filteredItems.reduce((s, i) => s + i.collected, 0)),
      outstanding: roundCurrency2(filteredItems.reduce((s, i) => s + i.outstanding, 0)),
      completedWoOutstanding: roundCurrency2(
        filteredItems.reduce((s, i) => s + i.completedWoOutstanding, 0),
      ),
    };

    const totalItems = filteredItems.length;
    const totalPages = Math.ceil(totalItems / pageSize) || 1;
    const paginatedItems = filteredItems.slice((page - 1) * pageSize, page * pageSize);

    return {
      kpis,
      items: paginatedItems,
      subtotal,
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages,
      },
    };
  }

  // ──────────────── DOCTOR ORDERS (LAB ONLY) ────────────────

  async getDoctorOrders(
    doctorId: string,
    query: QueryDoctorOrdersDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const { branchFilter } = await this.resolveLabScope(
      actor,
      tenantId,
      query.branchId,
      false,
    );

    const doctor = await this.prisma.doctor.findFirst({
      where: { id: doctorId, tenantId },
      select: { id: true, name: true, clinicName: true, phone: true },
    });

    if (!doctor) {
      throw new NotFoundException(`Doctor with ID "${doctorId}" not found.`);
    }

    const dateFilter = this.buildDateFilter(query.startDate, query.endDate);

    const woWhere: any = {
      tenantId,
      moduleKey: 'LAB',
      status: { not: WorkOrderStatus.CANCELLED },
      doctorId,
      ...branchFilter,
    };
    if (dateFilter) {
      woWhere.createdAt = dateFilter;
    }

    const workOrders = await this.prisma.workOrder.findMany({
      where: woWhere,
      select: {
        id: true,
        folioNumber: true,
        patient: true,
        status: true,
        deliveryDate: true,
        totalQuote: true,
        initialPayment: true,
        createdAt: true,
        payments: {
          select: { id: true, amount: true, status: true, createdAt: true },
        },
        prosthesisType: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const orders = workOrders.map((wo) => {
      const f = computeWorkOrderFinancials(wo);
      return {
        id: wo.id,
        folioNumber: wo.folioNumber,
        patient: wo.patient || '—',
        prosthesisType: wo.prosthesisType?.name || '—',
        quoted: f.quoted,
        collected: f.collected,
        outstanding: f.outstanding,
        completedWoOutstanding: f.completedWoOutstanding,
        workOrderStatus: wo.status,
        deliveryDate: wo.deliveryDate,
        status: (f.outstanding > 0 ? 'PENDING' : 'SETTLED') as 'PENDING' | 'SETTLED',
        createdAt: wo.createdAt,
      };
    });

    const pendingOrders = orders.filter((o) => o.status === 'PENDING');
    const completedPendingOrders = orders.filter(
      (o) => o.status === 'PENDING' && o.workOrderStatus === WorkOrderStatus.COMPLETED,
    );

    const filteredOrders =
      query.filter === 'pending'
        ? pendingOrders
        : query.filter === 'completedPending'
          ? completedPendingOrders
          : orders;

    const totalQuoted = roundCurrency2(orders.reduce((s, o) => s + o.quoted, 0));
    const totalCollected = roundCurrency2(orders.reduce((s, o) => s + o.collected, 0));
    const totalOutstanding = Math.max(0, roundCurrency2(totalQuoted - totalCollected));
    const completedWoOutstanding = roundCurrency2(
      orders.reduce((s, o) => s + o.completedWoOutstanding, 0),
    );

    return {
      doctor: {
        id: doctor.id,
        name: doctor.name,
        clinicName: doctor.clinicName || null,
        phone: doctor.phone || null,
      },
      summary: {
        quoted: totalQuoted,
        collected: totalCollected,
        outstanding: totalOutstanding,
        completedWoOutstanding,
      },
      counts: {
        pending: pendingOrders.length,
        completedPending: completedPendingOrders.length,
        all: orders.length,
      },
      orders: filteredOrders,
    };
  }

  // ──────────────── MARK AS PAID (LAB ONLY) ────────────────

  async markOrderAsPaid(
    orderId: string,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    const isLabAdminUser = await this.isLabAdmin(actor, tenantId);

    if (!isTenantAdminUser && !isLabAdminUser) {
      throw new ForbiddenException('You do not have permission to record payments.');
    }

    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id: orderId, tenantId, moduleKey: 'LAB' },
      select: {
        id: true,
        totalQuote: true,
        initialPayment: true,
        status: true,
        branchId: true,
        folioNumber: true,
        paymentReferenceNumbers: true,
        createdById: true,
        createdAt: true,
        payments: {
          select: { id: true, amount: true, status: true },
        },
      },
    });

    if (!workOrder) {
      throw new NotFoundException(`Work Order with ID "${orderId}" not found.`);
    }

    if (workOrder.status === WorkOrderStatus.CANCELLED) {
      throw new BadRequestException('Cannot settle payment on a cancelled work order.');
    }

    if (!isTenantAdminUser) {
      const assignedBranchId = await this.resolveBranch(actor, tenantId, 'LAB');
      if (workOrder.branchId !== assignedBranchId) {
        throw new ForbiddenException('You do not have permission to modify this work order.');
      }
    }

    const f = computeWorkOrderFinancials(workOrder);
    const remainingBalance = f.outstanding;

    if (remainingBalance <= 0) {
      throw new BadRequestException('This work order is already fully paid.');
    }

    const newTotalPaid = roundCurrency2(f.collected + remainingBalance);

    await this.prisma.$transaction(async (tx) => {
      // Preserve legacy initialPayment in WorkOrderPayment history if no rows existed
      if (workOrder.payments.length === 0 && Number(workOrder.initialPayment || 0) > 0) {
        await tx.workOrderPayment.create({
          data: {
            workOrderId: orderId,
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
          workOrderId: orderId,
          amount: remainingBalance,
          notes: 'Marked as paid via Finance Module',
          reference: null,
          status: 'SETTLED',
          recordedById: actor.id,
        },
      });

      await tx.workOrder.update({
        where: { id: orderId },
        data: { initialPayment: newTotalPaid },
      });

      await syncWorkOrderFinancials(tx, orderId);
    });

    try {
      this.notificationsGateway.sendToTenant(tenantId, 'work_order:updated', {
        workOrderId: orderId,
        folioNumber: workOrder.folioNumber,
        status: workOrder.status,
      });
    } catch (err) {
      this.logger.warn(`Failed to emit live finance sync update: ${(err as any).message}`);
    }

    return {
      success: true,
      orderId,
      folioNumber: workOrder.folioNumber,
      amountPaid: remainingBalance,
      newTotalPaid,
    };
  }

  // ──────────────── DOCTOR LISTS (LAB ONLY) ────────────────

  async getDoctorLists(
    query: QueryDoctorListsDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    const moduleKey = query.moduleKey || 'LAB';
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 10));

    if (moduleKey === 'CLINIC') {
      return {
        kpis: {
          quotedRevenue: 0,
          totalCollected: 0,
          totalOutstandingBalance: 0,
          completedWoOutstanding: 0,
          collectionPercentage: 0,
          completedOutstandingPercentage: 0,
          listsWithPending: 0,
          totalLists: 0,
        },
        items: [],
        subtotal: {
          totalMembers: 0,
          totalOrders: 0,
          quoted: 0,
          collected: 0,
          outstanding: 0,
          completedWoOutstanding: 0,
        },
        pagination: {
          page,
          pageSize,
          totalItems: 0,
          totalPages: 0,
        },
      };
    }

    const { branchFilter } = await this.resolveLabScope(
      actor,
      tenantId,
      query.branchId,
      true,
    );

    const dateFilter = this.buildDateFilter(query.startDate, query.endDate);

    const lists = await this.prisma.doctorList.findMany({
      where: {
        tenantId,
        moduleKey: 'LAB',
        ...branchFilter,
      },
      select: {
        id: true,
        name: true,
        description: true,
        members: {
          select: {
            doctorId: true,
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    const allMemberDoctorIds = Array.from(
      new Set(lists.flatMap((l) => l.members.map((m) => m.doctorId))),
    );

    // Single batched WorkOrder query for all member doctors (eliminates N+1)
    const woByDoctor = new Map<
      string,
      Array<{
        quoted: number;
        collected: number;
        outstanding: number;
        completedWoOutstanding: number;
        isPaid: boolean;
      }>
    >();

    if (allMemberDoctorIds.length > 0) {
      const woWhere: any = {
        tenantId,
        moduleKey: 'LAB',
        status: { not: WorkOrderStatus.CANCELLED },
        ...branchFilter,
        doctorId: { in: allMemberDoctorIds },
      };
      if (dateFilter) {
        woWhere.createdAt = dateFilter;
      }

      const workOrders = await this.prisma.workOrder.findMany({
        where: woWhere,
        select: {
          doctorId: true,
          status: true,
          totalQuote: true,
          initialPayment: true,
          payments: { select: { amount: true, status: true } },
        },
      });

      for (const wo of workOrders) {
        const f = computeWorkOrderFinancials(wo);
        const arr = woByDoctor.get(wo.doctorId) || [];
        arr.push(f);
        woByDoctor.set(wo.doctorId, arr);
      }
    }

    const allListItems = lists.map((list) => {
      const memberDoctorIds = list.members.map((m) => m.doctorId);
      const memberCount = memberDoctorIds.length;

      let totalOrders = 0;
      let totalQuoted = 0;
      let totalCollected = 0;
      let completedWoOutstanding = 0;
      let pendingCount = 0;
      let completedPendingCount = 0;

      for (const docId of memberDoctorIds) {
        const docOrders = woByDoctor.get(docId) || [];
        for (const f of docOrders) {
          totalOrders++;
          totalQuoted += f.quoted;
          totalCollected += f.collected;
          completedWoOutstanding += f.completedWoOutstanding;
          if (!f.isPaid) pendingCount++;
          if (f.completedWoOutstanding > 0) completedPendingCount++;
        }
      }

      totalQuoted = roundCurrency2(totalQuoted);
      totalCollected = roundCurrency2(totalCollected);
      const outstanding = Math.max(0, roundCurrency2(totalQuoted - totalCollected));
      completedWoOutstanding = roundCurrency2(completedWoOutstanding);

      return {
        id: list.id,
        name: list.name,
        description: list.description || null,
        memberCount,
        totalOrders,
        quoted: totalQuoted,
        collected: totalCollected,
        outstanding,
        completedWoOutstanding,
        pendingCount,
        completedPendingCount,
        status: (outstanding > 0 ? 'PENDING' : 'SETTLED') as 'PENDING' | 'SETTLED',
      };
    });

    // Full-scope KPIs across all lists in branch/date scope
    const fullQuotedRevenue = roundCurrency2(
      allListItems.reduce((s, i) => s + i.quoted, 0),
    );
    const fullTotalCollected = roundCurrency2(
      allListItems.reduce((s, i) => s + i.collected, 0),
    );
    const fullOutstandingBalance = Math.max(
      0,
      roundCurrency2(fullQuotedRevenue - fullTotalCollected),
    );
    const fullCompletedWoOutstanding = roundCurrency2(
      allListItems.reduce((s, i) => s + i.completedWoOutstanding, 0),
    );

    const kpis = {
      quotedRevenue: fullQuotedRevenue,
      totalCollected: fullTotalCollected,
      totalOutstandingBalance: fullOutstandingBalance,
      completedWoOutstanding: fullCompletedWoOutstanding,
      collectionPercentage:
        fullQuotedRevenue > 0
          ? this.round1((fullTotalCollected / fullQuotedRevenue) * 100)
          : 0,
      completedOutstandingPercentage:
        fullOutstandingBalance > 0
          ? this.round1((fullCompletedWoOutstanding / fullOutstandingBalance) * 100)
          : 0,
      listsWithPending: allListItems.filter((i) => i.outstanding > 0).length,
      totalLists: allListItems.length,
    };

    // Apply search filter
    let filteredItems = allListItems;
    if (query.search && query.search.trim()) {
      const s = query.search.trim().toLowerCase();
      filteredItems = filteredItems.filter(
        (i) =>
          i.name.toLowerCase().includes(s) ||
          (i.description && i.description.toLowerCase().includes(s)),
      );
    }

    const subtotal = {
      totalMembers: filteredItems.reduce((s, i) => s + i.memberCount, 0),
      totalOrders: filteredItems.reduce((s, i) => s + i.totalOrders, 0),
      quoted: roundCurrency2(filteredItems.reduce((s, i) => s + i.quoted, 0)),
      collected: roundCurrency2(filteredItems.reduce((s, i) => s + i.collected, 0)),
      outstanding: roundCurrency2(filteredItems.reduce((s, i) => s + i.outstanding, 0)),
      completedWoOutstanding: roundCurrency2(
        filteredItems.reduce((s, i) => s + i.completedWoOutstanding, 0),
      ),
    };

    const totalItems = filteredItems.length;
    const totalPages = Math.ceil(totalItems / pageSize) || 1;
    const paginatedItems = filteredItems.slice((page - 1) * pageSize, page * pageSize);

    return {
      kpis,
      items: paginatedItems,
      subtotal,
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages,
      },
    };
  }

  // ──────────────── DOCTOR LIST BREAKDOWN (LAB ONLY) ────────────────

  async getDoctorListBreakdown(
    listId: string,
    tenantId: string,
    actor: AuthenticatedUser,
    _moduleKey?: string,
    branchId?: string,
    startDate?: string,
    endDate?: string,
  ) {
    const { branchFilter } = await this.resolveLabScope(
      actor,
      tenantId,
      branchId,
      false,
    );

    const list = await this.prisma.doctorList.findFirst({
      where: { id: listId, tenantId, moduleKey: 'LAB' },
      select: {
        id: true,
        name: true,
        description: true,
        members: {
          select: {
            doctor: {
              select: {
                id: true,
                name: true,
                clinicName: true,
                phone: true,
              },
            },
          },
        },
      },
    });

    if (!list) {
      throw new NotFoundException(`Doctor List with ID "${listId}" not found.`);
    }

    const dateFilter = this.buildDateFilter(startDate, endDate);
    const memberDoctorIds = list.members.map((m) => m.doctor.id);

    const woByDoctor = new Map<
      string,
      Array<{
        quoted: number;
        collected: number;
        outstanding: number;
        completedWoOutstanding: number;
      }>
    >();

    if (memberDoctorIds.length > 0) {
      const woWhere: any = {
        tenantId,
        moduleKey: 'LAB',
        status: { not: WorkOrderStatus.CANCELLED },
        ...branchFilter,
        doctorId: { in: memberDoctorIds },
      };
      if (dateFilter) {
        woWhere.createdAt = dateFilter;
      }

      const workOrders = await this.prisma.workOrder.findMany({
        where: woWhere,
        select: {
          doctorId: true,
          status: true,
          totalQuote: true,
          initialPayment: true,
          payments: { select: { amount: true, status: true } },
        },
      });

      for (const wo of workOrders) {
        const f = computeWorkOrderFinancials(wo);
        const arr = woByDoctor.get(wo.doctorId) || [];
        arr.push(f);
        woByDoctor.set(wo.doctorId, arr);
      }
    }

    const members = list.members.map((m) => {
      const orders = woByDoctor.get(m.doctor.id) || [];
      let quoted = 0;
      let collected = 0;
      let completedWoOutstanding = 0;

      for (const f of orders) {
        quoted += f.quoted;
        collected += f.collected;
        completedWoOutstanding += f.completedWoOutstanding;
      }

      quoted = roundCurrency2(quoted);
      collected = roundCurrency2(collected);
      const outstanding = Math.max(0, roundCurrency2(quoted - collected));

      return {
        id: m.doctor.id,
        name: m.doctor.name,
        clinicName: m.doctor.clinicName || null,
        phone: m.doctor.phone || null,
        totalOrders: orders.length,
        quoted,
        collected,
        outstanding,
        completedWoOutstanding: roundCurrency2(completedWoOutstanding),
      };
    });

    const totalQuoted = roundCurrency2(members.reduce((s, m) => s + m.quoted, 0));
    const totalCollected = roundCurrency2(members.reduce((s, m) => s + m.collected, 0));
    const totalOutstanding = Math.max(0, roundCurrency2(totalQuoted - totalCollected));
    const completedWoOutstanding = roundCurrency2(
      members.reduce((s, m) => s + m.completedWoOutstanding, 0),
    );

    return {
      list: {
        id: list.id,
        name: list.name,
        description: list.description,
      },
      summary: {
        quoted: totalQuoted,
        collected: totalCollected,
        outstanding: totalOutstanding,
        completedWoOutstanding,
      },
      members,
    };
  }
}
