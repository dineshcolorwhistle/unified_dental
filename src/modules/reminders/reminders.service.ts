import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { NotificationsService } from '../../core/notifications/notifications.service';
import { NotificationsGateway } from '../../core/notifications/notifications.gateway';
import { AuditService } from '../../core/audit/audit.service';
import { AuthenticatedUser } from '../../shared/common/decorators/current-user.decorator';
import { CreateReminderDto } from './dto/create-reminder.dto';
import { UpdateReminderDto } from './dto/update-reminder.dto';
import { QueryRemindersDto } from './dto/query-reminders.dto';
import { UpdateReminderStatusDto } from './dto/update-reminder-status.dto';
import {
  parseCalendarDate,
  getDateKeyInTz,
  DEFAULT_TIMEZONE,
} from '../../shared/common/utils/timezone.util';
import {
  ReminderAlertType,
  ReminderPriority,
  ReminderRecurrence,
  ReminderEndType,
  ReminderExecutionStatus,
  DoctorType,
  UserStatus,
} from '@prisma/client';
import {
  computeReminderStatus,
  buildOccurrenceKey,
  computeScheduledUtcForDateKey,
  normalizeReminderTime,
  isOccurrenceOnDate,
  generateSchedulePoints,
  resolveOccurrenceEffectiveStatus,
  buildAssigneeOccurrences,
  AssigneeOccurrenceItem,
} from './utils/reminder-status.util';

export interface CandidateAssignee {
  id: string; // "u:<userId>" or "d:<doctorId>"
  type: 'USER' | 'DOCTOR';
  rawId: string;
  name: string;
  email: string | null;
  profession: string; // 'Tenant Admin' | 'Lab Admin' | 'Technician' | 'Doctor' | 'Clinic Admin' | 'Clinic Staff'
  label: string;
}

@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);
  private immediateAlertEvaluator?: (reminderId: string) => Promise<void>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly auditService: AuditService,
  ) {}

  registerImmediateAlertEvaluator(evaluator: (reminderId: string) => Promise<void>) {
    this.immediateAlertEvaluator = evaluator;
  }

  /**
   * Helper to verify if the actor is a Tenant Administrator or Super Admin
   */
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

  /**
   * Helper to verify if the actor has Lab Administrator privileges
   */
  async isLabAdmin(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    if (actor.isSuperAdmin) return true;

    const hasLabRole = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase();
      return lower === 'lab-admin' || lower.includes('lab admin') || lower.includes('lab administrator');
    });
    if (hasLabRole) return true;

    const userRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: { in: ['lab-admin', 'lab_admin'] } },
      },
    });

    return Boolean(userRole);
  }

  /**
   * Helper to verify if the actor has Clinic Administrator privileges
   */
  async isClinicAdmin(actor: AuthenticatedUser, tenantId: string): Promise<boolean> {
    if (actor.isSuperAdmin) return true;

    const hasClinicRole = actor.roles?.some((r: string) => {
      const lower = r.toLowerCase();
      return (
        lower === 'clinic-admin' ||
        lower.includes('clinic admin') ||
        lower.includes('clinic administrator')
      );
    });
    if (hasClinicRole) return true;

    const userRole = await this.prisma.userRole.findFirst({
      where: {
        userId: actor.id,
        tenantId,
        role: { slug: { in: ['clinic-admin', 'clinic_admin'] } },
      },
    });

    return Boolean(userRole);
  }

  private async getActorScopeFlags(actor: AuthenticatedUser, tenantId: string) {
    const [isTenantAdminUser, isLabAdminUser, isClinicAdminUser] = await Promise.all([
      this.isTenantAdmin(actor, tenantId),
      this.isLabAdmin(actor, tenantId),
      this.isClinicAdmin(actor, tenantId),
    ]);
    return {
      isTenantAdminUser,
      isLabAdminUser,
      isClinicAdminUser,
      isManager: isTenantAdminUser || isLabAdminUser || isClinicAdminUser,
    };
  }

  private async resolveActorDefaultBranchId(
    actorId: string,
    tenantId: string,
    moduleKey: string,
  ): Promise<string | null> {
    const modUpper = moduleKey.toUpperCase();
    const roleBranch = await this.prisma.userRole.findFirst({
      where: {
        userId: actorId,
        tenantId,
        branch: { tenantId, moduleKey: modUpper },
      },
      select: { branchId: true },
    });
    if (roleBranch?.branchId) return roleBranch.branchId;

    const ub = await this.prisma.userBranch.findFirst({
      where: {
        userId: actorId,
        branch: { tenantId, moduleKey: modUpper },
      },
      orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
      select: { branchId: true },
    });
    return ub?.branchId || null;
  }

  /**
   * Resolve active portal Admin user(s) who act as notification & follow-up proxies for
   * LOCAL Lab Doctors (who do not have portal login access).
   * Follows the branch-default admin resolution pattern used in WorkOrdersService.
   */
  async resolveDoctorProxyRecipients(
    tenantId: string,
    branchId?: string | null,
    createdById?: string | null,
    moduleKey: string = 'LAB',
  ): Promise<Array<{ id: string; name: string }>> {
    const recipients = new Map<string, { id: string; name: string }>();
    const targetMod = moduleKey.toUpperCase();
    const adminSlugs =
      targetMod === 'CLINIC' ? ['clinic-admin', 'clinic_admin'] : ['lab-admin', 'lab_admin'];

    // 1. Include the active creator admin if present
    if (createdById) {
      const creator = await this.prisma.user.findFirst({
        where: {
          id: createdById,
          status: UserStatus.ACTIVE,
          memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
        },
        select: { id: true, name: true },
      });
      if (creator) {
        recipients.set(creator.id, creator);
      }
    }

    // 2. Branch default (or earliest active) module admin for the reminder branch
    if (branchId) {
      const defaultAdminBranch = await this.prisma.userBranch.findFirst({
        where: {
          branchId,
          isDefault: true,
          user: {
            status: UserStatus.ACTIVE,
            memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
            userRoles: {
              some: {
                tenantId,
                role: { slug: { in: adminSlugs } },
              },
            },
          },
        },
        include: { user: { select: { id: true, name: true } } },
      });

      if (defaultAdminBranch?.user) {
        recipients.set(defaultAdminBranch.user.id, defaultAdminBranch.user);
      } else {
        const earliestBranchAdmin = await this.prisma.userBranch.findFirst({
          where: {
            branchId,
            user: {
              status: UserStatus.ACTIVE,
              memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
              userRoles: {
                some: {
                  tenantId,
                  role: { slug: { in: adminSlugs } },
                },
              },
            },
          },
          orderBy: { id: 'asc' },
          include: { user: { select: { id: true, name: true } } },
        });
        if (earliestBranchAdmin?.user) {
          recipients.set(earliestBranchAdmin.user.id, earliestBranchAdmin.user);
        }
      }
    }

    // 3. Fallback to any active module admin in the tenant if none found yet
    if (recipients.size === 0) {
      const anyModuleAdmin = await this.prisma.user.findFirst({
        where: {
          status: UserStatus.ACTIVE,
          memberships: { some: { tenantId, status: UserStatus.ACTIVE } },
          userRoles: {
            some: {
              tenantId,
              role: { slug: { in: adminSlugs } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true, name: true },
      });
      if (anyModuleAdmin) {
        recipients.set(anyModuleAdmin.id, anyModuleAdmin);
      }
    }

    // 4. Final fallback: tenant owner / tenant-admin
    if (recipients.size === 0) {
      const ownerMem = await this.prisma.tenantMembership.findFirst({
        where: {
          tenantId,
          status: UserStatus.ACTIVE,
          user: { status: UserStatus.ACTIVE },
          OR: [
            { isOwner: true },
            {
              user: {
                userRoles: {
                  some: { tenantId, role: { slug: { in: ['tenant-admin', 'admin'] } } },
                },
              },
            },
          ],
        },
        include: { user: { select: { id: true, name: true } } },
      });
      if (ownerMem?.user) {
        recipients.set(ownerMem.user.id, ownerMem.user);
      }
    }

    return Array.from(recipients.values());
  }

  /**
   * Resolve a user's canonical operational profession from their tenant roles & ownership.
   * Checks doctor/associate-doctor/dentist roles before general staff roles so multi-role
   * practitioners are never misclassified as generic staff.
   */
  private resolveMemberProfession(
    userRoles: Array<{ role?: { slug?: string | null; name?: string | null } | null }>,
    isOwner: boolean,
    isSuperAdmin = false,
  ): string {
    const roleSlugs = userRoles.map((ur) => ur.role?.slug?.toLowerCase() || '').filter(Boolean);
    const roleNames = userRoles.map((ur) => ur.role?.name?.toLowerCase() || '').filter(Boolean);

    if (
      isOwner ||
      isSuperAdmin ||
      roleSlugs.some((s) => ['tenant-admin', 'tenant_admin', 'admin', 'administrator'].includes(s))
    ) {
      return 'Tenant Admin';
    }
    if (
      roleSlugs.some((s) => ['lab-admin', 'lab_admin', 'lab-administrator'].includes(s)) ||
      roleNames.some((n) => n.includes('lab admin'))
    ) {
      return 'Lab Admin';
    }
    if (
      roleSlugs.some((s) => ['clinic-admin', 'clinic_admin', 'clinic-administrator'].includes(s)) ||
      roleNames.some((n) => n.includes('clinic admin'))
    ) {
      return 'Clinic Admin';
    }
    if (
      roleSlugs.some(
        (s) =>
          ['clinic-doctor', 'clinic_doctor', 'doctor', 'dentist', 'associate-doctor', 'associate_doctor'].includes(s) ||
          s.includes('doctor') ||
          s.includes('dentist'),
      ) ||
      roleNames.some((n) => n.includes('doctor') || n.includes('dentist'))
    ) {
      return 'Doctor';
    }
    if (
      roleSlugs.some((s) => ['lab-technician', 'lab_technician', 'technician', 'tech'].includes(s)) ||
      roleNames.some((n) => n.includes('technician'))
    ) {
      return 'Technician';
    }
    if (
      roleSlugs.some((s) => ['clinic-staff', 'clinic_staff', 'staff', 'receptionist', 'nurse'].includes(s)) ||
      roleNames.some((n) => n.includes('clinic staff'))
    ) {
      return 'Clinic Staff';
    }
    return 'Staff';
  }

  private buildReminderInclude(includeNotificationLogs = false, alertLogsOnly = false) {
    return {
      assignees: {
        include: {
          doctor: {
            select: {
              id: true,
              name: true,
              phone: true,
              clinicName: true,
              type: true,
              moduleKey: true,
            },
          },
        },
      },
      branch: { select: { id: true, name: true, code: true } },
      creator: { select: { id: true, name: true, email: true } },
      completedBy: { select: { id: true, name: true, email: true } },
      occurrences: {
        orderBy: { scheduledAt: 'asc' as const },
        include: {
          startedBy: { select: { id: true, name: true } },
          completedBy: { select: { id: true, name: true } },
          proxyForAssignee: { select: { id: true, name: true, profession: true } },
          completions: {
            orderBy: { completedAt: 'asc' as const },
            include: {
              assignee: {
                select: { id: true, userId: true, doctorId: true, name: true, profession: true },
              },
              completedBy: { select: { id: true, name: true, email: true } },
            },
          },
        },
      },
      _count: { select: { notificationLogs: true } },
      ...(includeNotificationLogs
        ? alertLogsOnly
          ? {
              notificationLogs: {
                where: { alertType: { in: [ReminderAlertType.PRE_2H, ReminderAlertType.OVERDUE] } },
                select: { occurrenceKey: true, alertType: true, notifiedAt: true },
              },
            }
          : {
              notificationLogs: {
                orderBy: { scheduledAt: 'desc' as const },
                take: 50,
              },
            }
        : {}),
    };
  }

  private enrichReminder(
    item: any,
    tz: string,
    now: Date,
    actorId?: string,
    auditHistory?: any[],
  ) {
    const statusData = computeReminderStatus(item, tz, now, actorId);
    const isSeriesCancelled =
      item.isActive === false || item.status === ReminderExecutionStatus.CANCELLED;

    return {
      ...item,
      occurrences: (item.occurrences || []).map((occ: any) => ({
        ...occ,
        effectiveStatus: resolveOccurrenceEffectiveStatus(
          occ,
          new Date(occ.scheduledAt),
          item.assignees,
          now,
          isSeriesCancelled,
        ),
      })),
      ...(auditHistory !== undefined ? { auditHistory } : {}),
      computedStatus: statusData.computedStatus,
      isOverdue: statusData.isOverdue,
      overdueMinutes: statusData.overdueMinutes,
      overdueCount: statusData.overdueCount,
      completedCount: statusData.completedCount,
      activeOccurrenceKey: statusData.activeOccurrenceKey,
      nextOccurrenceKey: statusData.nextOccurrenceKey,
      nextScheduledAtUtc: statusData.nextScheduledAtUtc,
      sentCount: statusData.sentCount,
      canCancel: statusData.canCancel,
      isStarted: statusData.isStarted,
      targetOccurrences: statusData.targetOccurrences,
      scheduledAtUtc: statusData.scheduledAtUtc,
      myAssigneeId: statusData.myAssigneeId ?? null,
      myActiveOccurrenceKey: statusData.myActiveOccurrenceKey ?? null,
      myNextScheduledAtUtc: statusData.myNextScheduledAtUtc ?? null,
      myPendingActionable: statusData.myPendingActionable ?? false,
      myCompletedCount: statusData.myCompletedCount ?? 0,
      myOverdueCount: statusData.myOverdueCount ?? 0,
      myOverdueMinutes: statusData.myOverdueMinutes ?? 0,
      myDueTodayCount: statusData.myDueTodayCount ?? 0,
      myActiveStatus: statusData.myActiveStatus ?? statusData.computedStatus,
    };
  }

  /**
   * Get all eligible assignees: Tenant Admins, Lab Admins, Clinic Staff, Technicians, and Doctors
   * (including associate/clinic doctors with User logins and external/local Doctor records).
   */
  async getCandidateAssignees(
    tenantId: string,
    actor: AuthenticatedUser,
    moduleKey?: string,
    branchId?: string,
  ): Promise<CandidateAssignee[]> {
    const candidates: CandidateAssignee[] = [];
    const seenIds = new Set<string>();
    const seenDoctorEmails = new Set<string>();
    const modUpper = moduleKey ? moduleKey.toUpperCase() : undefined;

    const memberships = await this.prisma.tenantMembership.findMany({
      where: {
        tenantId,
        status: UserStatus.ACTIVE,
        user: { status: UserStatus.ACTIVE },
      },
      include: {
        user: {
          include: {
            userRoles: {
              where: { tenantId },
              include: { role: true },
            },
            moduleAccess: {
              where: { tenantId, isActive: true },
            },
            userBranches: {
              where: { branch: { tenantId } },
              include: { branch: { select: { id: true, moduleKey: true } } },
            },
          },
        },
      },
    });

    for (const mem of memberships) {
      const u = mem.user;
      if (!u || seenIds.has(`u:${u.id}`)) continue;

      const profession = this.resolveMemberProfession(u.userRoles || [], mem.isOwner, u.isSuperAdmin);

      const userModuleKeys = new Set<string>([
        ...(u.moduleAccess || []).map((ma) => ma.moduleKey.toUpperCase()),
        ...(u.userBranches || [])
          .map((ub) => ub.branch?.moduleKey?.toUpperCase())
          .filter((k): k is string => Boolean(k)),
      ]);

      if (modUpper === 'LAB') {
        if (['Clinic Admin', 'Clinic Staff'].includes(profession)) {
          continue;
        }
        if (
          ['Doctor', 'Staff'].includes(profession) &&
          userModuleKeys.size > 0 &&
          !userModuleKeys.has('LAB')
        ) {
          continue;
        }
      } else if (modUpper === 'CLINIC') {
        if (['Lab Admin', 'Technician'].includes(profession)) {
          continue;
        }
        if (
          ['Doctor', 'Staff'].includes(profession) &&
          userModuleKeys.size > 0 &&
          !userModuleKeys.has('CLINIC')
        ) {
          continue;
        }
      }

      if (branchId && branchId !== 'all' && profession !== 'Tenant Admin') {
        const assignedBranchIds = new Set<string>([
          ...(u.userBranches || []).map((ub) => ub.branchId),
          ...(u.userRoles || []).map((ur) => ur.branchId).filter((b): b is string => Boolean(b)),
        ]);
        if (assignedBranchIds.size > 0 && !assignedBranchIds.has(branchId)) {
          continue;
        }
      }

      seenIds.add(`u:${u.id}`);
      if (profession === 'Doctor' && u.email) {
        seenDoctorEmails.add(u.email.trim().toLowerCase());
      }

      candidates.push({
        id: `u:${u.id}`,
        type: 'USER',
        rawId: u.id,
        name: u.name,
        email: u.email,
        profession,
        label: `${u.name} (${profession})`,
      });
    }

    const doctorWhere: any = { tenantId, isActive: true };
    if (modUpper === 'LAB' || modUpper === 'CLINIC') {
      doctorWhere.moduleKey = modUpper;
    }
    if (branchId && branchId !== 'all') {
      doctorWhere.OR = [{ branchId }, { branchId: null }];
    }

    const doctors = await this.prisma.doctor.findMany({
      where: doctorWhere,
      orderBy: { name: 'asc' },
    });

    for (const doc of doctors) {
      if (seenIds.has(`d:${doc.id}`)) continue;

      const docEmailLower = doc.email?.trim().toLowerCase();
      if (docEmailLower && seenDoctorEmails.has(docEmailLower)) {
        continue;
      }

      seenIds.add(`d:${doc.id}`);

      candidates.push({
        id: `d:${doc.id}`,
        type: 'DOCTOR',
        rawId: doc.id,
        name: doc.name,
        email: doc.email || null,
        profession: 'Doctor',
        label: `${doc.name} (Doctor)`,
      });
    }

    return candidates.sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Lightweight summary of upcoming, due-today, and overdue reminders assigned to the current user
   * (plus LOCAL Lab Doctor proxy items needing Lab Admin follow-up).
   */
  async getMySummary(tenantId: string, actor: AuthenticatedUser, moduleKey?: string) {
    const { isLabAdminUser } = await this.getActorScopeFlags(actor, tenantId);
    const modUpper =
      moduleKey && moduleKey !== 'ALL' && moduleKey !== 'all' ? moduleKey.toUpperCase() : undefined;

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });
    const tz = (tenant?.settings as any)?.timezone || DEFAULT_TIMEZONE;
    const now = new Date();
    const todayKey = getDateKeyInTz(now, tz);

    const baseWhere: any = {
      tenantId,
      isActive: true,
      status: { not: ReminderExecutionStatus.CANCELLED },
      ...(modUpper ? { moduleKey: modUpper } : {}),
    };

    const assignedRaw = await this.prisma.reminder.findMany({
      where: {
        ...baseWhere,
        assignees: { some: { userId: actor.id } },
      },
      include: this.buildReminderInclude(true, true),
    });

    const actionableOccurrences: AssigneeOccurrenceItem[] = [];
    for (const item of assignedRaw) {
      const occs = buildAssigneeOccurrences(item, tz, now, actor.id);
      for (const occ of occs) {
        if (!occ.myCompleted && occ.status !== 'CANCELLED') {
          actionableOccurrences.push(occ);
        }
      }
    }

    actionableOccurrences.sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      return new Date(a.scheduledAtUtc).getTime() - new Date(b.scheduledAtUtc).getTime();
    });

    const sortActionable = (list: any[]) =>
      list.sort((a, b) => {
        const aOverdue = (a.myOverdueCount || 0) > 0 || a.isOverdue;
        const bOverdue = (b.myOverdueCount || 0) > 0 || b.isOverdue;
        if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
        const aTimeRaw = a.myNextScheduledAtUtc || a.nextScheduledAtUtc;
        const bTimeRaw = b.myNextScheduledAtUtc || b.nextScheduledAtUtc;
        const aTime = aTimeRaw ? new Date(aTimeRaw).getTime() : Number.MAX_SAFE_INTEGER;
        const bTime = bTimeRaw ? new Date(bTimeRaw).getTime() : Number.MAX_SAFE_INTEGER;
        return aTime - bTime;
      });

    let pendingCount = 0;
    let inProgressCount = 0;
    let overdueCount = 0;
    let dueTodayCount = 0;

    for (const occ of actionableOccurrences) {
      if (occ.status === 'IN_PROGRESS') {
        inProgressCount++;
      } else {
        pendingCount++;
      }
      if (occ.isOverdue) {
        overdueCount++;
      }
      if (occ.isDueToday || getDateKeyInTz(occ.scheduledAtUtc, tz) === todayKey) {
        dueTodayCount++;
      }
    }

    // Lab Admin also sees LOCAL Lab Doctor proxy tasks (no portal login) awaiting follow-up
    let proxyItems: any[] = [];
    let proxyPendingCount = 0;
    let proxyOverdueCount = 0;

    if (isLabAdminUser && (!modUpper || modUpper === 'LAB')) {
      const actorBranchId = await this.resolveActorDefaultBranchId(actor.id, tenantId, 'LAB');
      const proxyWhere: any = {
        ...baseWhere,
        moduleKey: 'LAB',
        assignees: {
          some: {
            userId: null,
            doctorId: { not: null },
            doctor: { type: DoctorType.LOCAL },
          },
        },
      };
      if (actorBranchId) {
        proxyWhere.OR = [{ branchId: actorBranchId }, { branchId: null }];
      }

      const proxyRaw = await this.prisma.reminder.findMany({
        where: proxyWhere,
        include: this.buildReminderInclude(false),
      });

      const proxyEnriched = proxyRaw
        .map((item) => this.enrichReminder(item, tz, now, actor.id))
        .filter((r) => r.computedStatus === 'PENDING' || r.computedStatus === 'IN_PROGRESS');

      sortActionable(proxyEnriched);
      proxyPendingCount = proxyEnriched.length;
      proxyOverdueCount = proxyEnriched.filter((r) => r.isOverdue).length;
      proxyItems = proxyEnriched.slice(0, 5);
    }

    return {
      pendingCount,
      inProgressCount,
      overdueCount,
      dueTodayCount,
      totalActionable: actionableOccurrences.length,
      items: actionableOccurrences.slice(0, 5),
      proxyPendingCount,
      proxyOverdueCount,
      proxyItems,
    };
  }

  /**
   * List reminders with role-scoped visibility, filters, search, and pagination
   */
  async findAll(query: QueryRemindersDto, tenantId: string, actor: AuthenticatedUser) {
    const {
      page = 1,
      limit = 20,
      search,
      priority,
      recurrence,
      category,
      branchId,
      moduleKey,
      status = 'all',
      scope,
      assigneeId,
      overdueOnly,
    } = query;

    const skip = (Number(page) - 1) * Number(limit);
    const take = Number(limit);
    const { isManager, isTenantAdminUser } = await this.getActorScopeFlags(actor, tenantId);

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });
    const tz = (tenant?.settings as any)?.timezone || DEFAULT_TIMEZONE;
    const now = new Date();

    const where: any = {
      tenantId,
    };

    if (moduleKey && moduleKey !== 'all' && moduleKey !== 'ALL') {
      where.moduleKey = moduleKey.toUpperCase();
    }

    if (isTenantAdminUser) {
      if (branchId && branchId !== 'all' && branchId !== 'ALL') {
        where.branchId = branchId;
      }
    } else if (isManager && scope !== 'assigned_to_me') {
      const targetModule =
        moduleKey && moduleKey !== 'all' && moduleKey !== 'ALL' ? moduleKey.toUpperCase() : 'LAB';
      const actorBranchId = await this.resolveActorDefaultBranchId(actor.id, tenantId, targetModule);
      if (!actorBranchId) {
        return {
          data: [],
          meta: {
            page: Number(page),
            limit: Number(limit),
            total: 0,
            totalPages: 1,
          },
        };
      }
      where.branchId = actorBranchId;
    }

    if (priority) {
      where.priority = priority;
    }

    if (recurrence) {
      where.recurrence = recurrence;
    }

    if (category && category.trim()) {
      where.category = { contains: category.trim(), mode: 'insensitive' };
    }

    // Strict visibility scope: Non-admin roles (Lab Technician, Clinic Staff, Clinic Doctor)
    // ONLY see reminders assigned to them. Managers may toggle "assigned_to_me" or filter by assignee.
    const forceAssignedToMe = !isManager || scope === 'assigned_to_me';

    if (search && search.trim()) {
      where.OR = forceAssignedToMe
        ? [
            { title: { contains: search.trim(), mode: 'insensitive' } },
            { description: { contains: search.trim(), mode: 'insensitive' } },
          ]
        : [
            { title: { contains: search.trim(), mode: 'insensitive' } },
            { category: { contains: search.trim(), mode: 'insensitive' } },
            { description: { contains: search.trim(), mode: 'insensitive' } },
            { assignees: { some: { name: { contains: search.trim(), mode: 'insensitive' } } } },
          ];
    }

    if (forceAssignedToMe) {
      where.assignees = { some: { userId: actor.id } };
    } else if (assigneeId && assigneeId !== 'all') {
      const rawId = assigneeId.replace(/^(u:|d:)/, '');
      where.assignees = {
        some: {
          OR: [{ userId: rawId }, { doctorId: rawId }],
        },
      };
    }

    const normStatus = (status || 'all').toLowerCase();
    const isOverdueFilter = normStatus === 'overdue' || overdueOnly === 'true';

    if (normStatus === 'cancelled' || normStatus === 'inactive') {
      where.isActive = false;
    }

    // Assignee view ("Assigned to Me" & non-manager roles): return each scheduled occurrence as its own task row
    if (forceAssignedToMe) {
      if (isOverdueFilter || ['pending', 'in_progress', 'active'].includes(normStatus)) {
        where.isActive = true;
      }

      const candidates = await this.prisma.reminder.findMany({
        where,
        orderBy: [{ startDate: 'asc' }, { reminderTime: 'asc' }],
        include: this.buildReminderInclude(true, true),
      });

      let occurrences: AssigneeOccurrenceItem[] = [];
      for (const candidate of candidates) {
        occurrences.push(...buildAssigneeOccurrences(candidate, tz, now, actor.id));
      }

      if (isOverdueFilter) {
        occurrences = occurrences.filter((o) => o.isOverdue);
      } else if (normStatus === 'pending') {
        occurrences = occurrences.filter((o) => o.status === 'PENDING');
      } else if (normStatus === 'in_progress') {
        occurrences = occurrences.filter((o) => o.status === 'IN_PROGRESS');
      } else if (normStatus === 'completed') {
        occurrences = occurrences.filter(
          (o) => o.status === 'COMPLETED' || o.status === 'WAITING_OTHERS',
        );
      } else if (normStatus === 'active') {
        occurrences = occurrences.filter(
          (o) => o.status === 'PENDING' || o.status === 'IN_PROGRESS',
        );
      } else if (normStatus === 'cancelled' || normStatus === 'inactive') {
        occurrences = occurrences.filter((o) => o.status === 'CANCELLED');
      }

      occurrences.sort((a, b) => {
        const aDone = a.myCompleted || a.status === 'CANCELLED';
        const bDone = b.myCompleted || b.status === 'CANCELLED';
        if (aDone !== bDone) return aDone ? 1 : -1;

        if (!aDone) {
          if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
          return new Date(a.scheduledAtUtc).getTime() - new Date(b.scheduledAtUtc).getTime();
        }

        return new Date(b.scheduledAtUtc).getTime() - new Date(a.scheduledAtUtc).getTime();
      });

      const total = occurrences.length;
      const paginated = occurrences.slice(skip, skip + take);

      return {
        data: paginated,
        meta: {
          page: Number(page),
          limit: Number(limit),
          total,
          totalPages: Math.ceil(total / take) || 1,
        },
      };
    }

    // Filters that depend on dynamic occurrence/overdue computation evaluate candidates cleanly
    if (
      isOverdueFilter ||
      ['pending', 'in_progress', 'completed', 'active'].includes(normStatus)
    ) {
      if (isOverdueFilter || ['pending', 'in_progress', 'active'].includes(normStatus)) {
        where.isActive = true;
      }

      const candidates = await this.prisma.reminder.findMany({
        where,
        orderBy: [{ startDate: 'desc' }, { reminderTime: 'asc' }],
        include: this.buildReminderInclude(false),
      });

      let enriched = candidates.map((item) => this.enrichReminder(item, tz, now, actor.id));

      if (isOverdueFilter) {
        enriched = enriched.filter(
          (r) => r.isOverdue && (r.computedStatus === 'PENDING' || r.computedStatus === 'IN_PROGRESS'),
        );
      } else if (normStatus === 'pending') {
        enriched = enriched.filter((r) => r.computedStatus === 'PENDING');
      } else if (normStatus === 'in_progress') {
        enriched = enriched.filter((r) => r.computedStatus === 'IN_PROGRESS');
      } else if (normStatus === 'completed') {
        enriched = enriched.filter((r) => r.computedStatus === 'COMPLETED');
      } else if (normStatus === 'active') {
        enriched = enriched.filter(
          (r) => r.computedStatus === 'PENDING' || r.computedStatus === 'IN_PROGRESS',
        );
      }

      if (isOverdueFilter) {
        enriched.sort((a, b) => {
          const aDone = a.computedStatus === 'COMPLETED' || a.computedStatus === 'CANCELLED';
          const bDone = b.computedStatus === 'COMPLETED' || b.computedStatus === 'CANCELLED';
          if (aDone !== bDone) return aDone ? 1 : -1;
          if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
          const aTimeRaw = a.nextScheduledAtUtc;
          const bTimeRaw = b.nextScheduledAtUtc;
          const aTime = aTimeRaw ? new Date(aTimeRaw).getTime() : new Date(a.startDate).getTime();
          const bTime = bTimeRaw ? new Date(bTimeRaw).getTime() : new Date(b.startDate).getTime();
          return aTime - bTime;
        });
      }

      const total = enriched.length;
      const paginated = enriched.slice(skip, skip + take);

      return {
        data: paginated,
        meta: {
          page: Number(page),
          limit: Number(limit),
          total,
          totalPages: Math.ceil(total / take) || 1,
        },
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.reminder.findMany({
        where,
        skip,
        take,
        orderBy: [{ startDate: 'desc' }, { reminderTime: 'asc' }],
        include: this.buildReminderInclude(false),
      }),
      this.prisma.reminder.count({ where }),
    ]);

    const enriched = items.map((item) => this.enrichReminder(item, tz, now, actor.id));

    return {
      data: enriched,
      meta: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / take) || 1,
      },
    };
  }

  /**
   * Find single reminder by ID with enriched status, occurrence audit trail, and delivery logs
   */
  async findOne(id: string, tenantId: string, actor: AuthenticatedUser) {
    const [{ isManager, isTenantAdminUser }, tenant] = await Promise.all([
      this.getActorScopeFlags(actor, tenantId),
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { settings: true },
      }),
    ]);
    const tz = (tenant?.settings as any)?.timezone || DEFAULT_TIMEZONE;

    const reminder = await this.prisma.reminder.findFirst({
      where: { id, tenantId },
      include: this.buildReminderInclude(true),
    });

    if (!reminder) {
      throw new NotFoundException(`Reminder with ID '${id}' not found`);
    }

    if (!isManager) {
      const isAssigned = reminder.assignees.some((a) => a.userId === actor.id);
      if (!isAssigned) {
        throw new ForbiddenException('You can only view reminders assigned to you.');
      }
    } else if (!isTenantAdminUser) {
      const actorBranchId = await this.resolveActorDefaultBranchId(
        actor.id,
        tenantId,
        reminder.moduleKey || 'LAB',
      );
      const isAssigned = reminder.assignees.some((a) => a.userId === actor.id);
      if (!isAssigned && (!actorBranchId || (reminder.branchId && reminder.branchId !== actorBranchId))) {
        throw new ForbiddenException('You can only view reminders belonging to your assigned branch.');
      }
    }

    const auditLogs = await this.prisma.auditLog.findMany({
      where: {
        tenantId,
        resourceType: 'REMINDER',
        resourceId: reminder.id,
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return this.enrichReminder(reminder, tz, new Date(), actor.id, auditLogs);
  }

  /**
   * Resolve and map candidate assignees from string array (e.g. ["u:123", "d:456"])
   */
  private async resolveAssignees(tenantId: string, assigneeIds: string[]) {
    const userIds = assigneeIds
      .filter((id) => id.startsWith('u:'))
      .map((id) => id.replace('u:', ''));
    const doctorIds = assigneeIds
      .filter((id) => id.startsWith('d:'))
      .map((id) => id.replace('d:', ''));

    const [users, doctors] = await Promise.all([
      userIds.length > 0
        ? this.prisma.user.findMany({
            where: { id: { in: userIds } },
            include: {
              memberships: { where: { tenantId } },
              userRoles: { where: { tenantId }, include: { role: true } },
            },
          })
        : [],
      doctorIds.length > 0
        ? this.prisma.doctor.findMany({
            where: { id: { in: doctorIds }, tenantId },
          })
        : [],
    ]);

    const assigneesData: Array<{
      userId?: string;
      doctorId?: string;
      name: string;
      email?: string | null;
      profession: string;
    }> = [];

    for (const u of users) {
      const isOwner = Boolean(u.memberships?.some((m) => m.isOwner));
      const profession = this.resolveMemberProfession(u.userRoles || [], isOwner, u.isSuperAdmin);

      assigneesData.push({
        userId: u.id,
        name: u.name,
        email: u.email,
        profession,
      });
    }

    for (const d of doctors) {
      assigneesData.push({
        doctorId: d.id,
        name: d.name,
        email: d.email || null,
        profession: 'Doctor',
      });
    }

    return assigneesData;
  }

  private async notifyAssignedRecipients(
    reminder: any,
    assignees: Array<{ userId?: string | null; doctorId?: string | null; name: string }>,
    tz: string,
    actorId: string,
    onlyUserIds?: Set<string>,
  ) {
    const startDateKey = getDateKeyInTz(reminder.startDate, tz);
    const normTime = normalizeReminderTime(reminder.reminderTime);
    const occurrenceKey = buildOccurrenceKey(startDateKey, normTime);
    const scheduledLabel = `${startDateKey} ${normTime} (${tz})`;

    const notifiedUserIds = new Set<string>();

    for (const assignee of assignees) {
      if (assignee.userId) {
        if (onlyUserIds && !onlyUserIds.has(assignee.userId)) continue;
        if (assignee.userId === actorId) continue;
        if (notifiedUserIds.has(assignee.userId)) continue;
        notifiedUserIds.add(assignee.userId);

        try {
          await this.notificationsService.create({
            tenantId: reminder.tenantId,
            userId: assignee.userId,
            moduleKey: reminder.moduleKey,
            type: 'REMINDER_ASSIGNED',
            title: `New Reminder Assigned: ${reminder.title}`,
            body: `You have been assigned to "${reminder.title}" scheduled for ${scheduledLabel}.`,
            data: {
              reminderId: reminder.id,
              occurrenceKey,
              moduleKey: reminder.moduleKey,
              priority: reminder.priority,
              scheduledLabel,
              reminderTitle: reminder.title,
            },
          });
        } catch (err: any) {
          this.logger.warn(`Failed to send REMINDER_ASSIGNED to ${assignee.userId}: ${err.message}`);
        }
      }
    }

    // For initial assignment to LOCAL Lab Doctors (without userId), alert branch default Lab Admin if different from actor
    if (!onlyUserIds) {
      const localDoctorAssignees = assignees.filter((a) => !a.userId && a.doctorId);
      if (localDoctorAssignees.length > 0) {
        const proxyAdmins = await this.resolveDoctorProxyRecipients(
          reminder.tenantId,
          reminder.branchId,
          reminder.createdBy,
          reminder.moduleKey,
        );
        for (const docAssignee of localDoctorAssignees) {
          for (const admin of proxyAdmins) {
            if (admin.id === actorId || notifiedUserIds.has(`proxy:${admin.id}:${docAssignee.doctorId}`)) {
              continue;
            }
            notifiedUserIds.add(`proxy:${admin.id}:${docAssignee.doctorId}`);
            try {
              await this.notificationsService.create({
                tenantId: reminder.tenantId,
                userId: admin.id,
                moduleKey: reminder.moduleKey,
                type: 'REMINDER_DOCTOR_PROXY',
                title: `Lab Doctor Follow-Up Assigned: ${docAssignee.name}`,
                body: `Reminder "${reminder.title}" assigned to Dr. ${docAssignee.name} (No Portal Access) is scheduled for ${scheduledLabel}.`,
                data: {
                  reminderId: reminder.id,
                  occurrenceKey,
                  moduleKey: reminder.moduleKey,
                  priority: reminder.priority,
                  scheduledLabel,
                  reminderTitle: reminder.title,
                  doctorId: docAssignee.doctorId,
                  doctorName: docAssignee.name,
                },
              });
            } catch (err: any) {
              this.logger.warn(`Failed to send REMINDER_DOCTOR_PROXY to ${admin.id}: ${err.message}`);
            }
          }
        }
      }
    }
  }

  /**
   * Create a new Reminder
   */
  async create(dto: CreateReminderDto, tenantId: string, actor: AuthenticatedUser) {
    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    const isLabAdminUser = await this.isLabAdmin(actor, tenantId);
    const isClinicAdminUser = await this.isClinicAdmin(actor, tenantId);

    const targetModule = (dto.moduleKey || 'LAB').toUpperCase();

    if (isTenantAdminUser && !actor.isSuperAdmin) {
      throw new ForbiddenException(
        'Tenant Administrators cannot create reminders. Creation is reserved for module administrators.',
      );
    }

    if (targetModule === 'LAB' && !isLabAdminUser) {
      throw new ForbiddenException('Creation is reserved for Lab Administrators.');
    }

    if (targetModule === 'CLINIC' && !isClinicAdminUser) {
      throw new ForbiddenException('Creation is reserved for Clinic Administrators.');
    }

    if (!dto.assigneeIds || dto.assigneeIds.length === 0) {
      throw new BadRequestException('At least one assignee is required for the reminder.');
    }

    const assigneesData = await this.resolveAssignees(tenantId, dto.assigneeIds);
    if (assigneesData.length === 0) {
      throw new BadRequestException('No valid assignees found from the selected options.');
    }

    const parsedStartDate = parseCalendarDate(dto.startDate);
    const parsedEndDate = dto.endDate ? parseCalendarDate(dto.endDate) : null;

    const maxDate = new Date();
    maxDate.setFullYear(maxDate.getFullYear() + 3);
    if (parsedStartDate.getTime() > maxDate.getTime()) {
      throw new BadRequestException('Start date cannot be beyond 3 years from today.');
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });
    const tz = (tenant?.settings as any)?.timezone || DEFAULT_TIMEZONE;
    const normTime = normalizeReminderTime(dto.reminderTime);
    const resolvedBranchId =
      dto.branchId || (await this.resolveActorDefaultBranchId(actor.id, tenantId, targetModule));

    const now = new Date();
    const reminder = await this.prisma.$transaction(async (tx) => {
      const created = await tx.reminder.create({
        data: {
          tenantId,
          branchId: resolvedBranchId || null,
          moduleKey: targetModule,
          title: dto.title.trim(),
          priority: dto.priority || ReminderPriority.MEDIUM,
          category: dto.category ? dto.category.trim() : null,
          description: dto.description ? dto.description.trim() : null,
          recurrence: dto.recurrence,
          startDate: parsedStartDate,
          reminderTime: normTime,
          recurrenceConfig: (dto.recurrenceConfig as any) || {},
          endType: dto.recurrence === ReminderRecurrence.ONE_TIME ? null : dto.endType || null,
          endDate: dto.recurrence === ReminderRecurrence.ONE_TIME ? null : parsedEndDate,
          endOccurrences:
            dto.recurrence === ReminderRecurrence.ONE_TIME ? null : dto.endOccurrences || null,
          status: ReminderExecutionStatus.PENDING,
          isActive: true,
          createdBy: actor.id,
          assignees: {
            create: assigneesData.map((a) => ({
              userId: a.userId,
              doctorId: a.doctorId,
              name: a.name,
              email: a.email,
              profession: a.profession,
            })),
          },
        },
        include: this.buildReminderInclude(false),
      });

      const occCap =
        created.recurrence === ReminderRecurrence.ONE_TIME
          ? 1
          : created.endType === ReminderEndType.NEVER
          ? 12
          : 365;
      const { points } = generateSchedulePoints(created, tz, undefined, occCap);

      if (points.length > 0) {
        await tx.reminderOccurrence.createMany({
          data: points.map((pt) => {
            const isDueOrPast = pt.scheduledAtUtc.getTime() <= now.getTime();
            return {
              reminderId: created.id,
              occurrenceKey: pt.occurrenceKey,
              scheduledAt: pt.scheduledAtUtc,
              status: isDueOrPast
                ? ReminderExecutionStatus.IN_PROGRESS
                : ReminderExecutionStatus.PENDING,
              startedAt: isDueOrPast ? pt.scheduledAtUtc : null,
            };
          }),
          skipDuplicates: true,
        });

        if (points.some((pt) => pt.scheduledAtUtc.getTime() <= now.getTime())) {
          await tx.reminder.update({
            where: { id: created.id },
            data: { status: ReminderExecutionStatus.IN_PROGRESS },
          });
        }
      }

      return tx.reminder.findUnique({
        where: { id: created.id },
        include: this.buildReminderInclude(false),
      });
    });

    if (reminder) {
      await this.notifyAssignedRecipients(reminder, reminder.assignees, tz, actor.id);
      await this.auditService.log({
        tenantId,
        branchId: reminder.branchId,
        moduleKey: reminder.moduleKey,
        userId: actor.id,
        action: 'CREATE_REMINDER',
        resourceType: 'REMINDER',
        resourceId: reminder.id,
        newValues: { title: reminder.title, recurrence: reminder.recurrence, priority: reminder.priority },
      });

      if (this.immediateAlertEvaluator) {
        try {
          await this.immediateAlertEvaluator(reminder.id);
        } catch (evalErr: any) {
          this.logger.warn(`Immediate alert evaluation failed for ${reminder.id}: ${evalErr.message}`);
        }
      }
    }

    this.notificationsGateway.sendToTenant(tenantId, 'sidebar:metrics_updated', {
      moduleKey: reminder?.moduleKey || targetModule,
      source: 'reminders',
    });

    this.logger.log(`✅ Reminder created: "${dto.title}" by ${actor.email} for tenant ${tenantId}`);
    return reminder ? this.enrichReminder(reminder, tz, new Date(), actor.id) : null;
  }

  /**
   * Update an existing Reminder (preserves existing Edit behavior & assignee completion history)
   */
  async update(id: string, dto: UpdateReminderDto, tenantId: string, actor: AuthenticatedUser) {
    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    const isLabAdminUser = await this.isLabAdmin(actor, tenantId);
    const isClinicAdminUser = await this.isClinicAdmin(actor, tenantId);

    const existing = await this.findOne(id, tenantId, actor);
    const targetModule = (existing.moduleKey || 'LAB').toUpperCase();

    if (isTenantAdminUser && !actor.isSuperAdmin) {
      throw new ForbiddenException(
        'Tenant Administrators cannot update reminders. Updates are reserved for module administrators.',
      );
    }

    if (targetModule === 'LAB' && !isLabAdminUser) {
      throw new ForbiddenException('Updates are reserved for Lab Administrators.');
    }

    if (targetModule === 'CLINIC' && !isClinicAdminUser) {
      throw new ForbiddenException('Updates are reserved for Clinic Administrators.');
    }

    const previousUserIds = new Set<string>(
      (existing.assignees || [])
        .map((a: any) => a.userId)
        .filter((uId: any): uId is string => Boolean(uId)),
    );

    let assigneesDiff: {
      removeIds: string[];
      toUpdate: Array<{ id: string; name: string; email?: string | null; profession: string }>;
      toCreate: Array<{
        userId?: string;
        doctorId?: string;
        name: string;
        email?: string | null;
        profession: string;
      }>;
    } | null = null;

    if (dto.assigneeIds) {
      if (dto.assigneeIds.length === 0) {
        throw new BadRequestException('At least one assignee is required for the reminder.');
      }
      const assigneesData = await this.resolveAssignees(tenantId, dto.assigneeIds);
      if (assigneesData.length === 0) {
        throw new BadRequestException('No valid assignees found from the selected options.');
      }

      const keyOf = (a: { userId?: string | null; doctorId?: string | null }) =>
        a.userId ? `u:${a.userId}` : a.doctorId ? `d:${a.doctorId}` : '';

      const existingByKey = new Map<string, any>();
      for (const ex of existing.assignees || []) {
        const k = keyOf(ex);
        if (k) existingByKey.set(k, ex);
      }

      const nextKeys = new Set<string>();
      const toUpdate: Array<{ id: string; name: string; email?: string | null; profession: string }> = [];
      const toCreate: Array<{
        userId?: string;
        doctorId?: string;
        name: string;
        email?: string | null;
        profession: string;
      }> = [];

      for (const nextItem of assigneesData) {
        const k = keyOf(nextItem);
        if (!k) continue;
        nextKeys.add(k);
        const matched = existingByKey.get(k);
        if (matched) {
          toUpdate.push({
            id: matched.id,
            name: nextItem.name,
            email: nextItem.email,
            profession: nextItem.profession,
          });
        } else {
          toCreate.push(nextItem);
        }
      }

      const removeIds = (existing.assignees || [])
        .filter((ex: any) => {
          const k = keyOf(ex);
          return !k || !nextKeys.has(k);
        })
        .map((ex: any) => ex.id);

      assigneesDiff = { removeIds, toUpdate, toCreate };
    }

    const parsedStartDate = dto.startDate ? parseCalendarDate(dto.startDate) : undefined;
    const parsedEndDate =
      dto.endDate !== undefined ? (dto.endDate ? parseCalendarDate(dto.endDate) : null) : undefined;
    const normTime =
      dto.reminderTime !== undefined ? normalizeReminderTime(dto.reminderTime) : undefined;

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });
    const tz = (tenant?.settings as any)?.timezone || DEFAULT_TIMEZONE;
    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      if (assigneesDiff) {
        if (assigneesDiff.removeIds.length > 0) {
          await tx.reminderAssignee.deleteMany({
            where: { id: { in: assigneesDiff.removeIds } },
          });
        }
        for (const item of assigneesDiff.toUpdate) {
          await tx.reminderAssignee.update({
            where: { id: item.id },
            data: {
              name: item.name,
              email: item.email,
              profession: item.profession,
            },
          });
        }
        if (assigneesDiff.toCreate.length > 0) {
          await tx.reminderAssignee.createMany({
            data: assigneesDiff.toCreate.map((a) => ({
              reminderId: existing.id,
              userId: a.userId,
              doctorId: a.doctorId,
              name: a.name,
              email: a.email,
              profession: a.profession,
            })),
          });
        }
      }

      const res = await tx.reminder.update({
        where: { id: existing.id },
        data: {
          title: dto.title !== undefined ? dto.title.trim() : undefined,
          priority: dto.priority !== undefined ? dto.priority : undefined,
          category:
            dto.category !== undefined ? (dto.category ? dto.category.trim() : null) : undefined,
          description:
            dto.description !== undefined
              ? dto.description
                ? dto.description.trim()
                : null
              : undefined,
          recurrence: dto.recurrence !== undefined ? dto.recurrence : undefined,
          startDate: parsedStartDate,
          reminderTime: normTime,
          recurrenceConfig:
            dto.recurrenceConfig !== undefined ? (dto.recurrenceConfig as any) : undefined,
          endType: dto.endType !== undefined ? dto.endType : undefined,
          endDate: parsedEndDate,
          endOccurrences: dto.endOccurrences !== undefined ? dto.endOccurrences : undefined,
          branchId: dto.branchId !== undefined ? dto.branchId || null : undefined,
        },
        include: this.buildReminderInclude(true),
      });

      if (res.isActive && res.status !== ReminderExecutionStatus.CANCELLED) {
        const occCap =
          res.recurrence === ReminderRecurrence.ONE_TIME
            ? 1
            : res.endType === ReminderEndType.NEVER
            ? 12
            : 365;
        const { points } = generateSchedulePoints(res, tz, undefined, occCap);
        const plannedKeys = points.map((p) => p.occurrenceKey);

        // Preserve any occurrence that is COMPLETED or already has per-assignee completions
        await tx.reminderOccurrence.deleteMany({
          where: {
            reminderId: res.id,
            status: { not: ReminderExecutionStatus.COMPLETED },
            completions: { none: {} },
            occurrenceKey: { notIn: plannedKeys.length > 0 ? plannedKeys : ['__none__'] },
          },
        });

        for (const pt of points) {
          const isDueOrPast = pt.scheduledAtUtc.getTime() <= now.getTime();
          const existingPointOcc = (res.occurrences || []).find(
            (o: any) => o.occurrenceKey === pt.occurrenceKey,
          );

          if (!existingPointOcc) {
            await tx.reminderOccurrence.create({
              data: {
                reminderId: res.id,
                occurrenceKey: pt.occurrenceKey,
                scheduledAt: pt.scheduledAtUtc,
                status: isDueOrPast
                  ? ReminderExecutionStatus.IN_PROGRESS
                  : ReminderExecutionStatus.PENDING,
                startedAt: isDueOrPast ? pt.scheduledAtUtc : null,
              },
            });
          } else {
            const recomputedOccStatus = resolveOccurrenceEffectiveStatus(
              existingPointOcc,
              pt.scheduledAtUtc,
              res.assignees,
              now,
              false,
            );
            await tx.reminderOccurrence.update({
              where: { id: existingPointOcc.id },
              data: {
                scheduledAt: pt.scheduledAtUtc,
                status:
                  recomputedOccStatus === 'COMPLETED'
                    ? ReminderExecutionStatus.COMPLETED
                    : recomputedOccStatus === 'IN_PROGRESS'
                    ? ReminderExecutionStatus.IN_PROGRESS
                    : ReminderExecutionStatus.PENDING,
                ...(recomputedOccStatus !== 'COMPLETED'
                  ? { completedAt: null, completedById: null, completedLate: false }
                  : {}),
              },
            });
          }
        }

        const refreshed = await tx.reminder.findUnique({
          where: { id: res.id },
          include: this.buildReminderInclude(true),
        });
        if (refreshed) {
          const rolledUp = computeReminderStatus(refreshed, tz, now);
          const nextStatus =
            rolledUp.computedStatus === 'COMPLETED'
              ? ReminderExecutionStatus.COMPLETED
              : rolledUp.computedStatus === 'IN_PROGRESS'
              ? ReminderExecutionStatus.IN_PROGRESS
              : ReminderExecutionStatus.PENDING;
          if (refreshed.status !== nextStatus) {
            await tx.reminder.update({
              where: { id: res.id },
              data: {
                status: nextStatus,
                ...(nextStatus !== ReminderExecutionStatus.COMPLETED
                  ? { completedAt: null, completedById: null, completionNote: null }
                  : {}),
              },
            });
          }
        }
      }

      return tx.reminder.findUnique({
        where: { id: res.id },
        include: this.buildReminderInclude(true),
      });
    });

    if (updated && dto.assigneeIds) {
      const newlyAddedUserIds = new Set<string>(
        updated.assignees
          .map((a) => a.userId)
          .filter((uId): uId is string => Boolean(uId) && !previousUserIds.has(uId)),
      );
      if (newlyAddedUserIds.size > 0) {
        await this.notifyAssignedRecipients(updated, updated.assignees, tz, actor.id, newlyAddedUserIds);
      }
    }

    if (
      updated &&
      updated.isActive &&
      updated.status !== ReminderExecutionStatus.CANCELLED &&
      this.immediateAlertEvaluator
    ) {
      try {
        await this.immediateAlertEvaluator(updated.id);
      } catch (evalErr: any) {
        this.logger.warn(`Immediate alert evaluation failed after update for ${updated.id}: ${evalErr.message}`);
      }
    }

    this.notificationsGateway.sendToTenant(tenantId, 'sidebar:metrics_updated', {
      moduleKey: updated?.moduleKey || existing.moduleKey,
      source: 'reminders',
    });

    this.logger.log(`✅ Reminder updated: "${updated?.title}" by ${actor.email}`);
    return updated ? this.enrichReminder(updated, tz, new Date(), actor.id) : null;
  }

  /**
   * Update execution status (Per-assignee COMPLETED for occurrence date, or Admin Reopen to PENDING)
   */
  async updateStatus(
    id: string,
    dto: UpdateReminderStatusDto,
    tenantId: string,
    actor: AuthenticatedUser,
  ) {
    if (dto.status === ReminderExecutionStatus.CANCELLED) {
      throw new BadRequestException('Use the cancel endpoint to cancel an active reminder.');
    }
    if (dto.status === ReminderExecutionStatus.IN_PROGRESS) {
      throw new BadRequestException(
        'Manual start is disabled. Occurrences transition to In Progress automatically at their scheduled time.',
      );
    }

    const { isLabAdminUser, isClinicAdminUser } = await this.getActorScopeFlags(actor, tenantId);
    const existing = await this.findOne(id, tenantId, actor);

    if (!existing.isActive || existing.status === ReminderExecutionStatus.CANCELLED) {
      throw new BadRequestException('Cannot update status of a cancelled reminder.');
    }

    const targetModule = (existing.moduleKey || 'LAB').toUpperCase();
    const isTargetModuleAdmin =
      actor.isSuperAdmin || (targetModule === 'LAB' ? isLabAdminUser : isClinicAdminUser);
    const actorAssignee = existing.assignees.find((a: any) => a.userId === actor.id);
    const isAssignedUser = Boolean(actorAssignee);

    if (!isAssignedUser && !isTargetModuleAdmin) {
      throw new ForbiddenException(
        'Only assigned users or module administrators can update reminder execution status.',
      );
    }

    if (dto.proxyForAssigneeId) {
      if (!isTargetModuleAdmin) {
        throw new ForbiddenException(
          'Only module administrators can mark completion on behalf of another assignee.',
        );
      }
      const proxyTarget = existing.assignees.find((a: any) => a.id === dto.proxyForAssigneeId);
      if (!proxyTarget) {
        throw new BadRequestException('Invalid assignee reference for proxy completion.');
      }
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });
    const tz = (tenant?.settings as any)?.timezone || DEFAULT_TIMEZONE;
    const now = new Date();

    const startDateKey = getDateKeyInTz(existing.startDate, tz);
    const normTime = normalizeReminderTime(existing.reminderTime);

    let targetOccKey: string;
    let targetDateKey: string;

    if (existing.recurrence === ReminderRecurrence.ONE_TIME) {
      targetDateKey = startDateKey;
      targetOccKey = buildOccurrenceKey(startDateKey, normTime);
    } else {
      targetOccKey =
        dto.occurrenceKey ||
        (isAssignedUser && !dto.proxyForAssigneeId ? existing.myActiveOccurrenceKey : null) ||
        existing.activeOccurrenceKey ||
        existing.nextOccurrenceKey ||
        buildOccurrenceKey(getDateKeyInTz(now, tz), normTime);

      const datePart = targetOccKey.split('_')[0];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
        throw new BadRequestException(`Invalid occurrenceKey format: "${targetOccKey}".`);
      }
      targetDateKey = datePart;
      targetOccKey = buildOccurrenceKey(targetDateKey, normTime);

      const existsInDb = existing.occurrences?.some((o: any) => o.occurrenceKey === targetOccKey);
      if (!existsInDb && !isOccurrenceOnDate(existing, targetDateKey, tz)) {
        throw new BadRequestException(
          `Date "${targetDateKey}" does not match the recurrence schedule for this reminder.`,
        );
      }
    }

    const scheduledAtUtc = computeScheduledUtcForDateKey(targetDateKey, normTime, tz);
    const existingOcc = existing.occurrences?.find((o: any) => o.occurrenceKey === targetOccKey);
    const existingEffectiveStatus = resolveOccurrenceEffectiveStatus(
      existingOcc,
      scheduledAtUtc,
      existing.assignees,
      now,
      false,
    );

    if (
      existingEffectiveStatus === 'COMPLETED' &&
      dto.status !== ReminderExecutionStatus.COMPLETED &&
      !isTargetModuleAdmin
    ) {
      throw new ForbiddenException('Only module administrators can reopen a completed reminder.');
    }

    const cleanedNote = dto.completionNote?.trim() || null;
    const existingCompletions: any[] = existingOcc?.completions || [];
    const completedAssigneeIdSet = new Set<string>(existingCompletions.map((c: any) => c.assigneeId));

    let targetAssignees: any[] = [];
    let isProxyAction = false;

    if (dto.status === ReminderExecutionStatus.COMPLETED) {
      if (dto.proxyForAssigneeId) {
        const proxyTarget = existing.assignees.find((a: any) => a.id === dto.proxyForAssigneeId);
        if (proxyTarget) {
          targetAssignees = [proxyTarget];
          isProxyAction = true;
        }
      } else if (actorAssignee && !completedAssigneeIdSet.has(actorAssignee.id)) {
        // Assigned user (including an assigned Admin) completes their own assignee slot first
        targetAssignees = [actorAssignee];
        isProxyAction = false;
      } else if (actorAssignee && completedAssigneeIdSet.has(actorAssignee.id)) {
        throw new BadRequestException('You have already marked this occurrence as completed.');
      } else if (isTargetModuleAdmin) {
        // Unassigned Module Admin completing from Admin Reminder page -> complete remaining uncompleted assignees
        const remaining = (existing.assignees || []).filter(
          (a: any) => !completedAssigneeIdSet.has(a.id),
        );
        if (remaining.length === 0) {
          throw new BadRequestException('This occurrence is already completed by all assignees.');
        }
        targetAssignees = remaining;
        isProxyAction = true;
      }
    }

    let overallOccStatusAfter: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' =
      existingEffectiveStatus;

    await this.prisma.$transaction(async (tx) => {
      if (dto.status === ReminderExecutionStatus.COMPLETED) {
        const isLate = now.getTime() > scheduledAtUtc.getTime();
        const occRecord = await tx.reminderOccurrence.upsert({
          where: {
            reminderId_occurrenceKey: {
              reminderId: existing.id,
              occurrenceKey: targetOccKey,
            },
          },
          update: {
            startedAt:
              existingOcc?.startedAt
                ? new Date(existingOcc.startedAt)
                : scheduledAtUtc.getTime() <= now.getTime()
                ? scheduledAtUtc
                : now,
            startedById: existingOcc?.startedById || actor.id,
          },
          create: {
            reminderId: existing.id,
            occurrenceKey: targetOccKey,
            scheduledAt: scheduledAtUtc,
            status: ReminderExecutionStatus.IN_PROGRESS,
            startedAt: scheduledAtUtc.getTime() <= now.getTime() ? scheduledAtUtc : now,
            startedById: actor.id,
          },
        });

        for (const assigneeTarget of targetAssignees) {
          await tx.reminderOccurrenceCompletion.upsert({
            where: {
              occurrenceId_assigneeId: {
                occurrenceId: occRecord.id,
                assigneeId: assigneeTarget.id,
              },
            },
            update: {
              completedById: actor.id,
              completedAt: now,
              completionNote: cleanedNote,
              completedLate: isLate,
              isProxy: isProxyAction,
            },
            create: {
              occurrenceId: occRecord.id,
              assigneeId: assigneeTarget.id,
              completedById: actor.id,
              completedAt: now,
              completionNote: cleanedNote,
              completedLate: isLate,
              isProxy: isProxyAction,
            },
          });
        }

        const refreshedOcc = await tx.reminderOccurrence.findUnique({
          where: { id: occRecord.id },
          include: { completions: true },
        });

        const updatedStatus = resolveOccurrenceEffectiveStatus(
          refreshedOcc || undefined,
          scheduledAtUtc,
          existing.assignees,
          now,
          false,
        );
        overallOccStatusAfter = updatedStatus;

        const allDone = updatedStatus === 'COMPLETED';
        await tx.reminderOccurrence.update({
          where: { id: occRecord.id },
          data: {
            status: allDone
              ? ReminderExecutionStatus.COMPLETED
              : ReminderExecutionStatus.IN_PROGRESS,
            completedAt: allDone ? now : null,
            completedById: allDone ? actor.id : null,
            proxyForAssigneeId:
              allDone && isProxyAction && targetAssignees.length === 1
                ? targetAssignees[0].id
                : null,
            completionNote: allDone ? cleanedNote ?? occRecord.completionNote : occRecord.completionNote,
            completedLate: allDone ? isLate : false,
          },
        });
      } else {
        // Admin Reopen to PENDING (or IN_PROGRESS if scheduled time already passed)
        const occRecord = await tx.reminderOccurrence.upsert({
          where: {
            reminderId_occurrenceKey: {
              reminderId: existing.id,
              occurrenceKey: targetOccKey,
            },
          },
          update: {
            status:
              scheduledAtUtc.getTime() <= now.getTime()
                ? ReminderExecutionStatus.IN_PROGRESS
                : ReminderExecutionStatus.PENDING,
            completedAt: null,
            completedById: null,
            proxyForAssigneeId: null,
            completedLate: false,
          },
          create: {
            reminderId: existing.id,
            occurrenceKey: targetOccKey,
            scheduledAt: scheduledAtUtc,
            status:
              scheduledAtUtc.getTime() <= now.getTime()
                ? ReminderExecutionStatus.IN_PROGRESS
                : ReminderExecutionStatus.PENDING,
          },
        });

        await tx.reminderOccurrenceCompletion.deleteMany({
          where: { occurrenceId: occRecord.id },
        });

        overallOccStatusAfter =
          scheduledAtUtc.getTime() <= now.getTime() ? 'IN_PROGRESS' : 'PENDING';
      }

      // Reload with all occurrences & completions to compute authoritative parent series rollup
      const reloaded = await tx.reminder.findUnique({
        where: { id: existing.id },
        include: this.buildReminderInclude(false),
      });

      if (reloaded) {
        const evalCandidate = {
          ...reloaded,
          status:
            dto.status === ReminderExecutionStatus.COMPLETED
              ? reloaded.status
              : ReminderExecutionStatus.PENDING,
        };
        const rolledUp = computeReminderStatus(evalCandidate, tz, now);

        const nextParentStatus =
          rolledUp.computedStatus === 'COMPLETED'
            ? ReminderExecutionStatus.COMPLETED
            : rolledUp.computedStatus === 'IN_PROGRESS'
            ? ReminderExecutionStatus.IN_PROGRESS
            : ReminderExecutionStatus.PENDING;

        await tx.reminder.update({
          where: { id: existing.id },
          data: {
            status: nextParentStatus,
            completedAt: nextParentStatus === ReminderExecutionStatus.COMPLETED ? now : null,
            completedById:
              nextParentStatus === ReminderExecutionStatus.COMPLETED ? actor.id : null,
            completionNote:
              nextParentStatus === ReminderExecutionStatus.COMPLETED ? cleanedNote : null,
          },
        });
      }
    });

    await this.auditService.log({
      tenantId,
      branchId: existing.branchId,
      moduleKey: existing.moduleKey,
      userId: actor.id,
      action:
        dto.status === ReminderExecutionStatus.COMPLETED
          ? overallOccStatusAfter === 'COMPLETED'
            ? 'REMINDER_COMPLETED'
            : 'REMINDER_ASSIGNEE_COMPLETED'
          : 'REMINDER_REOPENED',
      resourceType: 'REMINDER',
      resourceId: existing.id,
      oldValues: {
        occurrenceKey: targetOccKey,
        status: existingEffectiveStatus,
      },
      newValues: {
        occurrenceKey: targetOccKey,
        occurrenceDate: targetDateKey,
        overallOccurrenceStatus: overallOccStatusAfter,
        completedById: dto.status === ReminderExecutionStatus.COMPLETED ? actor.id : null,
        completedByName:
          dto.status === ReminderExecutionStatus.COMPLETED ? actor.name || actor.email : null,
        completedAt: dto.status === ReminderExecutionStatus.COMPLETED ? now.toISOString() : null,
        completedAssignees: targetAssignees.map((a: any) => ({
          id: a.id,
          name: a.name,
          profession: a.profession,
          isProxy: isProxyAction,
        })),
        proxyForAssigneeId: dto.proxyForAssigneeId || null,
        completionNote: cleanedNote,
      },
    });

    this.notificationsGateway.sendToTenant(tenantId, 'sidebar:metrics_updated', {
      moduleKey: existing.moduleKey,
      source: 'reminders',
    });

    this.logger.log(
      `📌 Reminder "${existing.title}" (${targetOccKey}) -> ${overallOccStatusAfter} by ${actor.email}`,
    );

    return this.findOne(existing.id, tenantId, actor);
  }

  /**
   * Cancel an active Reminder (Module Admin)
   */
  async cancel(id: string, tenantId: string, actor: AuthenticatedUser) {
    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);
    const isLabAdminUser = await this.isLabAdmin(actor, tenantId);
    const isClinicAdminUser = await this.isClinicAdmin(actor, tenantId);

    const existing = await this.findOne(id, tenantId, actor);
    const targetModule = (existing.moduleKey || 'LAB').toUpperCase();

    if (isTenantAdminUser && !actor.isSuperAdmin) {
      throw new ForbiddenException(
        'Tenant Administrators cannot cancel reminders. Cancellation is reserved for module administrators.',
      );
    }

    if (targetModule === 'LAB' && !isLabAdminUser) {
      throw new ForbiddenException('Cancellation is reserved for Lab Administrators.');
    }

    if (targetModule === 'CLINIC' && !isClinicAdminUser) {
      throw new ForbiddenException('Cancellation is reserved for Clinic Administrators.');
    }

    if (!existing.canCancel) {
      if (existing.computedStatus === 'COMPLETED') {
        throw new BadRequestException('This reminder is already completed and cannot be cancelled.');
      }
      if (existing.computedStatus === 'CANCELLED') {
        throw new BadRequestException('This reminder is already cancelled.');
      }
      if (existing.isOverdue) {
        throw new BadRequestException('Overdue reminders cannot be cancelled.');
      }
      throw new BadRequestException('This reminder cannot be cancelled in its current state.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.reminder.update({
        where: { id: existing.id },
        data: {
          isActive: false,
          status: ReminderExecutionStatus.CANCELLED,
        },
      });

      await tx.reminderOccurrence.updateMany({
        where: {
          reminderId: existing.id,
          status: { in: [ReminderExecutionStatus.PENDING, ReminderExecutionStatus.IN_PROGRESS] },
        },
        data: { status: ReminderExecutionStatus.CANCELLED },
      });
    });

    await this.auditService.log({
      tenantId,
      branchId: existing.branchId,
      moduleKey: existing.moduleKey,
      userId: actor.id,
      action: 'CANCEL_REMINDER',
      resourceType: 'REMINDER',
      resourceId: existing.id,
    });

    this.notificationsGateway.sendToTenant(tenantId, 'sidebar:metrics_updated', {
      moduleKey: existing.moduleKey,
      source: 'reminders',
    });

    this.logger.log(`🛑 Reminder cancelled: "${existing.title}" by ${actor.email}`);
    return this.findOne(existing.id, tenantId, actor);
  }

  /**
   * Delete a Reminder (Tenant Admin ONLY)
   */
  async remove(id: string, tenantId: string, actor: AuthenticatedUser) {
    const isTenantAdminUser = await this.isTenantAdmin(actor, tenantId);

    if (!isTenantAdminUser) {
      throw new ForbiddenException(
        'Only Tenant Administrators have the authority to delete reminders. Lab Administrators cannot delete reminders.',
      );
    }

    const existing = await this.findOne(id, tenantId, actor);

    await this.prisma.reminder.delete({
      where: { id: existing.id },
    });

    await this.auditService.log({
      tenantId,
      branchId: existing.branchId,
      moduleKey: existing.moduleKey,
      userId: actor.id,
      action: 'DELETE_REMINDER',
      resourceType: 'REMINDER',
      resourceId: existing.id,
      oldValues: { title: existing.title },
    });

    this.notificationsGateway.sendToTenant(tenantId, 'sidebar:metrics_updated', {
      moduleKey: existing.moduleKey,
      source: 'reminders',
    });

    this.logger.log(`🗑️ Reminder deleted: "${existing.title}" by Tenant Admin ${actor.email}`);
    return { success: true, message: 'Reminder deleted successfully', id };
  }
}
