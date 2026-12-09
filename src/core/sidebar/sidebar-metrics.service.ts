import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import {
  ReminderExecutionStatus,
  WorkOrderStatus,
} from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { AuthenticatedUser } from '../../shared/common/decorators/current-user.decorator';
import {
  DEFAULT_CURRENCY,
  DEFAULT_TIMEZONE,
} from '../../shared/common/utils/timezone.util';
import {
  computeWorkOrderFinancials,
  roundCurrency2,
} from '../../modules/lab/work-orders/utils/work-order-financials.util';
import { RemindersService } from '../../modules/reminders/reminders.service';
import { computeReminderStatus } from '../../modules/reminders/utils/reminder-status.util';
import { QuerySidebarMetricsDto } from './dto/query-sidebar-metrics.dto';

export interface SidebarMetricsResult {
  moduleKey: 'LAB' | 'CLINIC';
  scope: 'ALL_BRANCHES' | 'BRANCH';
  branchId: string | null;
  currency: string;
  financeCollected: number | null;
  remindersCount: number | null;
  remindersOverdue: boolean;
  inventoryCount: number | null;
  expensesAmount: number | null;
  workOrdersCount: number | null;
  patientsCount: number | null;
  appointmentsCount: number | null;
}

@Injectable()
export class SidebarMetricsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remindersService: RemindersService,
  ) {}

  private hasRoleMatch(
    actor: AuthenticatedUser,
    dbSlugs: string[],
    slugMatches: string[],
    nameIncludes: string[],
  ): boolean {
    const actorRoles = actor.roles || [];
    const matchedActor = actorRoles.some((r) => {
      const lower = r.toLowerCase().replace(/_/g, '-');
      return (
        slugMatches.includes(lower) ||
        nameIncludes.some((inc) => lower.includes(inc))
      );
    });
    if (matchedActor) return true;

    return dbSlugs.some((slug) => slugMatches.includes(slug.toLowerCase()));
  }

  private async resolveAssignedBranchForModule(
    actor: AuthenticatedUser,
    tenantId: string,
    moduleKey: 'LAB' | 'CLINIC',
    preferredRoleSlugs: string[],
  ): Promise<string | null> {
    if (preferredRoleSlugs.length > 0) {
      const roleBranch = await this.prisma.userRole.findFirst({
        where: {
          userId: actor.id,
          tenantId,
          role: { slug: { in: preferredRoleSlugs } },
          branch: { tenantId, moduleKey },
        },
        select: { branchId: true },
      });
      if (roleBranch?.branchId) {
        return roleBranch.branchId;
      }
    }

    const anyModuleRoleBranch = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        branch: { tenantId, moduleKey },
      },
      select: { branchId: true },
    });
    if (anyModuleRoleBranch?.branchId) {
      return anyModuleRoleBranch.branchId;
    }

    const userBranch = await this.prisma.userBranch.findFirst({
      where: {
        userId: actor.id,
        branch: { tenantId, moduleKey },
      },
      orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
      select: { branchId: true },
    });
    if (userBranch?.branchId) {
      return userBranch.branchId;
    }

    if (actor.activeBranchId && actor.activeBranchId !== 'all') {
      const verifiedBranch = await this.prisma.branch.findFirst({
        where: {
          id: actor.activeBranchId,
          tenantId,
          moduleKey,
          OR: [
            { userBranches: { some: { userId: actor.id } } },
            { userRoles: { some: { userId: actor.id, tenantId } } },
          ],
        },
        select: { id: true },
      });
      if (verifiedBranch) {
        return verifiedBranch.id;
      }
    }

    return null;
  }

  async getMetrics(
    query: QuerySidebarMetricsDto,
    actor: AuthenticatedUser,
  ): Promise<SidebarMetricsResult> {
    const tenantId = actor.activeTenantId;
    if (!tenantId) {
      throw new BadRequestException('Active tenant context is required.');
    }

    const [tenant, enabledModules, membership, userRoles, moduleAccess] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: {
          id: true,
          settings: true,
          clinicType: { select: { features: true } },
        },
      }),
      this.prisma.tenantModule.findMany({
        where: { tenantId, isEnabled: true },
        select: { moduleKey: true },
      }),
      this.prisma.tenantMembership.findUnique({
        where: { userId_tenantId: { userId: actor.id, tenantId } },
        select: { isOwner: true, status: true },
      }),
      this.prisma.userRole.findMany({
        where: { userId: actor.id, tenantId },
        include: { role: { select: { slug: true, moduleKey: true } } },
      }),
      this.prisma.userModuleAccess.findMany({
        where: { userId: actor.id, tenantId, isActive: true },
        select: { moduleKey: true },
      }),
    ]);

    if (!tenant) {
      throw new ForbiddenException('Organization not found.');
    }

    const dbRoleSlugs = userRoles.map((ur) => ur.role?.slug || '').filter(Boolean);
    const isTenantAdmin =
      actor.isSuperAdmin ||
      Boolean(membership?.isOwner) ||
      this.hasRoleMatch(
        actor,
        dbRoleSlugs,
        ['tenant-admin', 'admin', 'administrator'],
        ['tenant administrator', 'tenant admin'],
      );

    const enabledSet = new Set(enabledModules.map((m) => m.moduleKey.toUpperCase()));
    const userAllowedSet = new Set<string>([
      ...moduleAccess.map((m) => m.moduleKey.toUpperCase()),
      ...userRoles.map((ur) => ur.role?.moduleKey?.toUpperCase()).filter((k): k is string => Boolean(k)),
    ]);

    const resolvedModule: 'LAB' | 'CLINIC' =
      query.moduleKey ||
      (enabledSet.has('CLINIC') && (isTenantAdmin || userAllowedSet.has('CLINIC'))
        ? 'CLINIC'
        : 'LAB');

    if (!enabledSet.has(resolvedModule)) {
      throw new ForbiddenException(`Module ${resolvedModule} is not enabled for this organization.`);
    }

    if (!isTenantAdmin && userAllowedSet.size > 0 && !userAllowedSet.has(resolvedModule)) {
      throw new ForbiddenException(`Access denied for module ${resolvedModule}.`);
    }

    const isLabAdmin =
      !isTenantAdmin &&
      this.hasRoleMatch(actor, dbRoleSlugs, ['lab-admin', 'lab_admin'], ['lab admin', 'lab administrator']);
    const isClinicAdmin =
      !isTenantAdmin &&
      this.hasRoleMatch(actor, dbRoleSlugs, ['clinic-admin', 'clinic_admin'], ['clinic admin', 'clinic administrator']);
    const isLabTechnician =
      !isTenantAdmin &&
      !isLabAdmin &&
      this.hasRoleMatch(
        actor,
        dbRoleSlugs,
        ['lab-technician', 'lab_technician', 'technician'],
        ['technician'],
      );
    const isClinicDoctor =
      !isTenantAdmin &&
      !isClinicAdmin &&
      this.hasRoleMatch(
        actor,
        dbRoleSlugs,
        ['clinic-doctor', 'clinic_doctor', 'doctor', 'dentist'],
        ['clinic doctor', 'clinic-doctor'],
      );

    const settings = (tenant.settings as Record<string, any>) || {};
    const currency = settings.currency || DEFAULT_CURRENCY;
    const tz = settings.timezone || DEFAULT_TIMEZONE;
    const clinicFeatures = Array.isArray(tenant.clinicType?.features)
      ? tenant.clinicType.features
      : null;
    const hasClinicFeature = (featureKey: string): boolean => {
      if (resolvedModule !== 'CLINIC') return true;
      if (!clinicFeatures || clinicFeatures.length === 0) return true;
      return clinicFeatures.includes(featureKey);
    };

    // Strict server-side branch resolution: Tenant Admin -> all branches; others -> assigned branch ONLY
    let scopedBranchId: string | null = null;
    if (!isTenantAdmin) {
      const preferredSlugs =
        resolvedModule === 'LAB'
          ? isLabAdmin
            ? ['lab-admin', 'lab_admin']
            : ['lab-technician', 'lab_technician', 'technician']
          : isClinicAdmin
          ? ['clinic-admin', 'clinic_admin']
          : ['clinic-staff', 'clinic_staff', 'clinic-doctor', 'clinic_doctor'];

      scopedBranchId = await this.resolveAssignedBranchForModule(
        actor,
        tenantId,
        resolvedModule,
        preferredSlugs,
      );

      // Fail-closed: unassigned non-tenant-admin users must never see organization-wide counts
      if (!scopedBranchId) {
        return {
          moduleKey: resolvedModule,
          scope: 'BRANCH',
          branchId: null,
          currency,
          financeCollected: resolvedModule === 'LAB' ? (isLabAdmin ? 0 : null) : isClinicAdmin && hasClinicFeature('finance') ? 0 : null,
          remindersCount: 0,
          remindersOverdue: false,
          inventoryCount: isLabTechnician || isClinicDoctor ? null : 0,
          expensesAmount: isLabTechnician || isClinicDoctor ? null : 0,
          workOrdersCount: resolvedModule === 'LAB' && isLabAdmin ? 0 : null,
          patientsCount: resolvedModule === 'CLINIC' && !isClinicDoctor && hasClinicFeature('patients') ? 0 : null,
          appointmentsCount: resolvedModule === 'CLINIC' && hasClinicFeature('appointments') ? 0 : null,
        };
      }
    }

    const isManager = isTenantAdmin || (resolvedModule === 'LAB' ? isLabAdmin : isClinicAdmin);
    const branchWhere = scopedBranchId ? { branchId: scopedBranchId } : {};

    const canFinance =
      resolvedModule === 'LAB'
        ? isTenantAdmin || isLabAdmin
        : (isTenantAdmin || isClinicAdmin) && hasClinicFeature('finance');
    const canReminders = resolvedModule === 'LAB' || hasClinicFeature('reminders');
    const canInventory =
      !isLabTechnician &&
      !isClinicDoctor &&
      (resolvedModule === 'LAB' || hasClinicFeature('inventory'));
    const canExpenses =
      !isLabTechnician &&
      !isClinicDoctor &&
      (resolvedModule === 'LAB' || hasClinicFeature('expenses'));
    const canWorkOrders = resolvedModule === 'LAB' && (isTenantAdmin || isLabAdmin);
    const canPatients =
      resolvedModule === 'CLINIC' && !isClinicDoctor && hasClinicFeature('patients');
    const canAppointments = resolvedModule === 'CLINIC' && hasClinicFeature('appointments');

    const clinicScopeRelationWhere = scopedBranchId
      ? { branchId: scopedBranchId }
      : { OR: [{ branchId: null }, { branch: { moduleKey: 'CLINIC' } }] };

    const [
      financeCollected,
      remindersData,
      inventoryCount,
      expensesAmount,
      workOrdersCount,
      patientsCount,
      appointmentsCount,
    ] = await Promise.all([
      // 1. Finance: Total collected amount
      canFinance
        ? resolvedModule === 'LAB'
          ? this.computeLabFinanceCollected(tenantId, scopedBranchId)
          : this.computeClinicFinanceCollected(tenantId, clinicScopeRelationWhere)
        : Promise.resolve(null),

      // 2. Reminders: Total count + overdue flag
      canReminders
        ? isManager
          ? this.computeManagerReminders(tenantId, resolvedModule, scopedBranchId, tz)
          : this.computeAssigneeReminders(tenantId, actor, resolvedModule)
        : Promise.resolve({ count: null, overdue: false }),

      // 3. Inventory: Total catalog item count
      canInventory
        ? this.prisma.inventoryItem.count({
            where: {
              tenantId,
              moduleKey: resolvedModule,
              ...branchWhere,
            },
          })
        : Promise.resolve(null),

      // 4. Expenses: Total expense amount
      canExpenses
        ? this.prisma.expense
            .aggregate({
              where: {
                tenantId,
                moduleKey: resolvedModule,
                ...branchWhere,
              },
              _sum: { amount: true },
            })
            .then((agg) => roundCurrency2(Number(agg._sum.amount || 0)))
        : Promise.resolve(null),

      // 5. Work Orders (LAB)
      canWorkOrders
        ? this.prisma.workOrder.count({
            where: {
              tenantId,
              moduleKey: 'LAB',
              ...branchWhere,
            },
          })
        : Promise.resolve(null),

      // 6. Patients (CLINIC)
      canPatients
        ? this.prisma.patient.count({
            where: {
              tenantId,
              ...branchWhere,
            },
          })
        : Promise.resolve(null),

      // 7. Appointments (CLINIC)
      canAppointments
        ? this.prisma.appointment.count({
            where: {
              tenantId,
              ...branchWhere,
            },
          })
        : Promise.resolve(null),
    ]);

    return {
      moduleKey: resolvedModule,
      scope: isTenantAdmin ? 'ALL_BRANCHES' : 'BRANCH',
      branchId: scopedBranchId,
      currency,
      financeCollected,
      remindersCount: remindersData.count,
      remindersOverdue: remindersData.overdue,
      inventoryCount,
      expensesAmount,
      workOrdersCount,
      patientsCount,
      appointmentsCount,
    };
  }

  private async computeLabFinanceCollected(
    tenantId: string,
    branchId: string | null,
  ): Promise<number> {
    const workOrders = await this.prisma.workOrder.findMany({
      where: {
        tenantId,
        moduleKey: 'LAB',
        status: { not: WorkOrderStatus.CANCELLED },
        ...(branchId ? { branchId } : {}),
      },
      select: {
        totalQuote: true,
        initialPayment: true,
        status: true,
        payments: {
          select: { amount: true, status: true },
        },
      },
    });

    let totalCollected = 0;
    for (const wo of workOrders) {
      totalCollected += computeWorkOrderFinancials(wo).collected;
    }
    return roundCurrency2(totalCollected);
  }

  private async computeClinicFinanceCollected(
    tenantId: string,
    clinicScopeWhere: Record<string, any>,
  ): Promise<number> {
    const [appointmentsWithIncome, directInventoryIncomeAgg] = await Promise.all([
      this.prisma.appointment.findMany({
        where: {
          tenantId,
          status: { not: 'CANCELLED' },
          ...clinicScopeWhere,
          incomeRecord: {
            is: {
              status: { not: 'CANCELLED' },
            },
          },
        },
        select: {
          incomeRecord: {
            select: { totalPaid: true },
          },
        },
      }),
      this.prisma.incomeRecord.aggregate({
        where: {
          tenantId,
          incomeType: 'INVENTORY',
          status: { not: 'CANCELLED' },
          ...clinicScopeWhere,
        },
        _sum: { totalPaid: true },
      }),
    ]);

    const appointmentCollected = appointmentsWithIncome.reduce(
      (sum, apt) => sum + Number(apt.incomeRecord?.totalPaid || 0),
      0,
    );
    const inventorySalesCollected = Number(directInventoryIncomeAgg._sum.totalPaid || 0);

    return roundCurrency2(appointmentCollected + inventorySalesCollected);
  }

  private async computeManagerReminders(
    tenantId: string,
    moduleKey: 'LAB' | 'CLINIC',
    branchId: string | null,
    tz: string,
  ): Promise<{ count: number; overdue: boolean }> {
    const baseWhere: any = {
      tenantId,
      moduleKey,
      ...(branchId ? { branchId } : {}),
    };

    const [count, activeReminders] = await Promise.all([
      this.prisma.reminder.count({ where: baseWhere }),
      this.prisma.reminder.findMany({
        where: {
          ...baseWhere,
          isActive: true,
          status: {
            in: [ReminderExecutionStatus.PENDING, ReminderExecutionStatus.IN_PROGRESS],
          },
        },
        select: {
          isActive: true,
          status: true,
          recurrence: true,
          startDate: true,
          reminderTime: true,
          recurrenceConfig: true,
          endType: true,
          endDate: true,
          endOccurrences: true,
          completedAt: true,
          assignees: {
            select: { id: true, userId: true, doctorId: true },
          },
          occurrences: {
            select: {
              occurrenceKey: true,
              scheduledAt: true,
              status: true,
              completions: { select: { assigneeId: true } },
            },
          },
          _count: { select: { notificationLogs: true } },
        },
      }),
    ]);

    const now = new Date();
    const overdue = activeReminders.some((item) => computeReminderStatus(item, tz, now).isOverdue);

    return { count, overdue };
  }

  private async computeAssigneeReminders(
    tenantId: string,
    actor: AuthenticatedUser,
    moduleKey: 'LAB' | 'CLINIC',
  ): Promise<{ count: number; overdue: boolean }> {
    const summary = await this.remindersService.getMySummary(tenantId, actor, moduleKey);
    const count = (summary?.totalActionable || 0) + (summary?.proxyPendingCount || 0);
    const overdue = (summary?.overdueCount || 0) + (summary?.proxyOverdueCount || 0) > 0;
    return { count, overdue };
  }
}
