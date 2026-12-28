import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PatientStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service';
import { AuthenticatedUser } from '../../../shared/common/decorators/current-user.decorator';
import {
  DEFAULT_CURRENCY,
  DEFAULT_TIMEZONE,
  getDateKeyInTz,
  getTimePartsInTz,
  startOfDayInTz,
} from '../../../shared/common/utils/timezone.util';
import { QueryClinicDashboardDto } from './dto/query-clinic-dashboard.dto';
import {
  resolveActorAssignedBranchId,
  resolveActorRoleMatch,
  resolveActorTenantAdmin,
} from '../../../shared/common/utils/actor-scope.util';

function round2(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

const APPOINTMENT_DASHBOARD_INCLUDE = {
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
      avatarUrl: true,
      colorCode: true,
    },
  },
  appointmentServices: {
    select: {
      id: true,
      serviceName: true,
      unitPrice: true,
      quantity: true,
    },
  },
  incomeRecord: {
    select: {
      id: true,
      status: true,
      grandTotal: true,
      totalServices: true,
      totalProducts: true,
      totalPaid: true,
      balanceDue: true,
      payments: {
        select: {
          amount: true,
          advanceUsed: true,
        },
      },
    },
  },
} satisfies Prisma.AppointmentInclude;

type DashboardAppointmentRow = Prisma.AppointmentGetPayload<{
  include: typeof APPOINTMENT_DASHBOARD_INCLUDE;
}>;

@Injectable()
export class ClinicDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Enforce strict Clinic Admin role access and resolve assigned clinic branch ID.
   * All other roles (Tenant Admin, Clinic Staff, Clinic Doctor, etc.) are denied.
   */
  private async resolveClinicAdminBranch(
    actor: AuthenticatedUser,
    tenantId: string,
  ): Promise<string> {
    if (actor.isSuperAdmin) {
      throw new ForbiddenException('Only Clinic Administrators can access the Clinic Dashboard.');
    }

    const isTenantAdmin = await resolveActorTenantAdmin(this.prisma, actor, tenantId);
    if (isTenantAdmin) {
      throw new ForbiddenException('Only Clinic Administrators can access the Clinic Dashboard.');
    }

    const hasClinicAdminRole = await resolveActorRoleMatch(
      this.prisma,
      actor,
      tenantId,
      ['clinic-admin', 'clinic_admin'],
      ['clinic admin', 'clinic administrator'],
    );

    if (!hasClinicAdminRole) {
      throw new ForbiddenException('Only Clinic Administrators can access the Clinic Dashboard.');
    }

    const resolvedBranchId = await resolveActorAssignedBranchId(
      this.prisma,
      actor,
      tenantId,
      'CLINIC',
      ['clinic-admin', 'clinic_admin'],
    );

    if (resolvedBranchId) {
      return resolvedBranchId;
    }

    throw new ForbiddenException(
      'Clinic Administrator must be assigned to an active Clinic branch.',
    );
  }

  /**
   * Enforce strict Clinic Doctor role access and resolve their active assigned clinic branch ID.
   */
  private async resolveClinicDoctorBranch(
    actor: AuthenticatedUser,
    tenantId: string,
  ): Promise<string> {
    if (actor.isSuperAdmin) {
      throw new ForbiddenException('Only Clinic Doctors can access the Doctor Dashboard.');
    }

    const isTenantAdmin = await resolveActorTenantAdmin(this.prisma, actor, tenantId);
    if (isTenantAdmin) {
      throw new ForbiddenException('Only Clinic Doctors can access the Doctor Dashboard.');
    }

    const [hasClinicDoctorRole, hasClinicAdminRole] = await Promise.all([
      resolveActorRoleMatch(
        this.prisma,
        actor,
        tenantId,
        ['clinic-doctor', 'clinic_doctor', 'doctor', 'dentist'],
        ['clinic doctor', 'clinic-doctor'],
      ),
      resolveActorRoleMatch(
        this.prisma,
        actor,
        tenantId,
        ['clinic-admin', 'clinic_admin'],
        ['clinic admin', 'clinic administrator'],
      ),
    ]);

    if (!hasClinicDoctorRole || hasClinicAdminRole) {
      throw new ForbiddenException('Only Clinic Doctors can access the Doctor Dashboard.');
    }

    const resolvedBranchId = await resolveActorAssignedBranchId(
      this.prisma,
      actor,
      tenantId,
      'CLINIC',
      ['clinic-doctor', 'clinic_doctor', 'doctor', 'dentist'],
      true,
    );

    if (resolvedBranchId) {
      return resolvedBranchId;
    }

    throw new ForbiddenException(
      'Clinic Doctor must be assigned to an active Clinic branch.',
    );
  }

  /**
   * Compute shared today metrics, financial overview, per-doctor rollups, and mapped queue items.
   */
  private processTodayAppointments(
    todayAllAppointments: DashboardAppointmentRow[],
    redactFinancials = false,
  ) {
    let todayScheduled = 0;
    let todayInProgress = 0;
    let todayCompleted = 0;
    let todayCancelled = 0;

    let todayExpectedAmount = 0;
    let todayCollectedAmount = 0;
    let todayPendingAmount = 0;
    let plannedExpectedTotal = 0;
    let actualBilledTotal = 0;
    let directCollected = 0;
    let advanceCollected = 0;
    let billedPendingAmount = 0;

    const doctorMap = new Map<
      string,
      {
        doctorId: string;
        doctorName: string;
        colorCode: string | null;
        totalToday: number;
        completed: number;
        pending: number;
        expectedAmount: number;
        collectedAmount: number;
        pendingAmount: number;
      }
    >();

    const enrichedQueue = todayAllAppointments.map((apt) => {
      if (apt.status === 'SCHEDULED') todayScheduled++;
      else if (apt.status === 'IN_PROGRESS') todayInProgress++;
      else if (apt.status === 'COMPLETED') todayCompleted++;
      else if (apt.status === 'CANCELLED') todayCancelled++;

      const servicesFallback = (apt.appointmentServices || []).reduce(
        (sum, s) => sum + Number(s.unitPrice || 0) * (s.quantity || 1),
        0,
      );
      const planned =
        apt.expectedAmount !== null && apt.expectedAmount !== undefined
          ? Number(apt.expectedAmount)
          : servicesFallback;
      const billed = Number(apt.incomeRecord?.grandTotal || 0);
      const paid = Number(apt.incomeRecord?.totalPaid || 0);
      const balanceDue = Number(apt.incomeRecord?.balanceDue || 0);

      const directPay = (apt.incomeRecord?.payments || []).reduce(
        (sum, p) => sum + Number(p.amount || 0),
        0,
      );
      const advancePay = (apt.incomeRecord?.payments || []).reduce(
        (sum, p) => sum + Number(p.advanceUsed || 0),
        0,
      );

      let effectiveExpected = 0;
      let effectivePending = 0;

      if (apt.status !== 'CANCELLED') {
        if (apt.status === 'COMPLETED') {
          effectiveExpected = billed;
          effectivePending = Math.max(0, balanceDue);
        } else if (apt.status === 'IN_PROGRESS') {
          effectiveExpected = Math.max(planned, billed);
          effectivePending = Math.max(0, effectiveExpected - paid);
        } else {
          effectiveExpected = planned;
          effectivePending = Math.max(0, effectiveExpected - paid);
        }

        if (!redactFinancials) {
          todayExpectedAmount += effectiveExpected;
          todayCollectedAmount += paid;
          todayPendingAmount += effectivePending;
          plannedExpectedTotal += planned;
          actualBilledTotal += billed;
          directCollected += directPay;
          advanceCollected += advancePay;
          billedPendingAmount += Math.max(0, balanceDue);
        }

        const docId = apt.doctorId;
        const docEntry = doctorMap.get(docId) || {
          doctorId: docId,
          doctorName: apt.doctor?.name || 'Doctor',
          colorCode: apt.doctor?.colorCode || null,
          totalToday: 0,
          completed: 0,
          pending: 0,
          expectedAmount: 0,
          collectedAmount: 0,
          pendingAmount: 0,
        };
        docEntry.totalToday += 1;
        if (apt.status === 'COMPLETED') docEntry.completed += 1;
        else docEntry.pending += 1;
        if (!redactFinancials) {
          docEntry.expectedAmount += effectiveExpected;
          docEntry.collectedAmount += paid;
          docEntry.pendingAmount += effectivePending;
        }
        doctorMap.set(docId, docEntry);
      }

      return {
        id: apt.id,
        appointmentNumber: apt.appointmentNumber,
        date: apt.date,
        startTime: apt.startTime,
        endTime: apt.endTime,
        durationMinutes: apt.durationMinutes,
        type: apt.type,
        status: apt.status,
        reason: apt.reason,
        notes: apt.notes,
        patient: apt.patient
          ? {
              id: apt.patient.id,
              recordNumber: apt.patient.recordNumber,
              firstName: apt.patient.firstName,
              fatherLastName: apt.patient.fatherLastName,
              motherLastName: apt.patient.motherLastName,
              phoneCountryCode: apt.patient.phoneCountryCode,
              phoneNumber: apt.patient.phoneNumber,
            }
          : null,
        doctor: apt.doctor
          ? {
              id: apt.doctor.id,
              name: apt.doctor.name,
              colorCode: apt.doctor.colorCode,
            }
          : null,
        servicesCount: apt.appointmentServices?.length || 0,
        incomeRecordId: redactFinancials ? null : apt.incomeRecord?.id || null,
        plannedAmount: redactFinancials ? 0 : round2(planned),
        expectedAmount: redactFinancials ? 0 : round2(effectiveExpected),
        collectedAmount: redactFinancials ? 0 : round2(paid),
        pendingAmount: redactFinancials ? 0 : round2(effectivePending),
      };
    });

    const todayAppointments = todayScheduled + todayInProgress + todayCompleted;
    const todayPending = todayScheduled + todayInProgress;
    const todayAllWithCancelled = todayAllAppointments.length;
    const completionRate =
      todayAppointments > 0
        ? Math.round((todayCompleted / todayAppointments) * 1000) / 10
        : 0;

    todayExpectedAmount = round2(todayExpectedAmount);
    todayCollectedAmount = round2(todayCollectedAmount);
    todayPendingAmount = round2(todayPendingAmount);
    plannedExpectedTotal = round2(plannedExpectedTotal);
    actualBilledTotal = round2(actualBilledTotal);
    directCollected = round2(directCollected);
    advanceCollected = round2(advanceCollected);
    billedPendingAmount = round2(billedPendingAmount);
    const unbilledPendingAmount = Math.max(
      0,
      round2(todayPendingAmount - billedPendingAmount),
    );
    const collectionRate =
      todayExpectedAmount > 0
        ? Math.min(
            100,
            Math.round((todayCollectedAmount / todayExpectedAmount) * 1000) / 10,
          )
        : 0;

    const doctorSummary = Array.from(doctorMap.values())
      .map((d) => ({
        ...d,
        expectedAmount: round2(d.expectedAmount),
        collectedAmount: round2(d.collectedAmount),
        pendingAmount: round2(d.pendingAmount),
      }))
      .sort(
        (a, b) =>
          b.totalToday - a.totalToday || a.doctorName.localeCompare(b.doctorName),
      );

    return {
      enrichedQueue,
      doctorSummary,
      todayStats: {
        todayAppointments,
        todayAllWithCancelled,
        todayCompleted,
        todayPending,
        todayScheduled,
        todayInProgress,
        todayCancelled,
        completionRate,
      },
      financialOverview: {
        todayExpectedAmount,
        todayCollectedAmount,
        todayPendingAmount,
        plannedExpectedTotal,
        actualBilledTotal,
        directCollected,
        advanceCollected,
        billedPendingAmount,
        unbilledPendingAmount,
        collectionRate,
      },
    };
  }

  private paginateQueue<T extends { status: string }>(
    enrichedQueue: T[],
    counts: {
      all: number;
      pending: number;
      scheduled: number;
      inProgress: number;
      completed: number;
      cancelled: number;
    },
    query: QueryClinicDashboardDto,
  ) {
    const statusFilter = query.status || 'ALL';
    const filteredQueue = enrichedQueue.filter((item) => {
      if (statusFilter === 'ALL') return true;
      if (statusFilter === 'PENDING') {
        return item.status === 'SCHEDULED' || item.status === 'IN_PROGRESS';
      }
      return item.status === statusFilter;
    });

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
    const totalQueueItems = filteredQueue.length;
    const totalPages = Math.ceil(totalQueueItems / limit) || 1;
    const safePage = Math.min(page, totalPages);
    const paginatedItems = filteredQueue.slice(
      (safePage - 1) * limit,
      safePage * limit,
    );

    return {
      items: paginatedItems,
      total: totalQueueItems,
      page: safePage,
      limit,
      totalPages,
      counts,
    };
  }

  /**
   * Compute full Clinic Admin Dashboard metrics, today's financial overview,
   * doctor workload summary, and paginated today's appointment schedule.
   */
  async getDashboard(
    tenantId: string,
    actor: AuthenticatedUser,
    query: QueryClinicDashboardDto,
  ) {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required');
    }

    const branchId = await this.resolveClinicAdminBranch(actor, tenantId);

    const [tenant, branchInfo] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { settings: true },
      }),
      this.prisma.branch.findUnique({
        where: { id: branchId },
        select: { id: true, name: true, code: true },
      }),
    ]);

    const settings = (tenant?.settings as Record<string, any>) || {};
    const tz = settings.timezone || DEFAULT_TIMEZONE;
    const currency = settings.currency || DEFAULT_CURRENCY;

    const now = new Date();
    const todayKey = getDateKeyInTz(now, tz);
    const { year, month } = getTimePartsInTz(now, tz);
    const monthStartStr = `${year}-${String(month).padStart(2, '0')}-01T12:00:00.000Z`;
    const monthStartInTz = startOfDayInTz(new Date(monthStartStr), tz);

    // Appointment.date is stored at UTC noon (YYYY-MM-DDT12:00:00Z)
    const todayUtcStart = new Date(`${todayKey}T00:00:00.000Z`);
    const todayUtcEnd = new Date(`${todayKey}T23:59:59.999Z`);

    const patientWhere: Prisma.PatientWhereInput = {
      tenantId,
      OR: [{ branchId }, { branchId: null }],
    };

    const allAptWhere: Prisma.AppointmentWhereInput = {
      tenantId,
      branchId,
    };

    const [
      totalPatients,
      activePatients,
      newPatientsThisMonth,
      totalAppointments,
      allScheduled,
      allInProgress,
      allCompleted,
      allCancelled,
      todayAllAppointments,
    ] = await Promise.all([
      this.prisma.patient.count({ where: patientWhere }),
      this.prisma.patient.count({
        where: { ...patientWhere, status: PatientStatus.ACTIVE },
      }),
      this.prisma.patient.count({
        where: { ...patientWhere, createdAt: { gte: monthStartInTz } },
      }),
      this.prisma.appointment.count({ where: allAptWhere }),
      this.prisma.appointment.count({
        where: { ...allAptWhere, status: 'SCHEDULED' },
      }),
      this.prisma.appointment.count({
        where: { ...allAptWhere, status: 'IN_PROGRESS' },
      }),
      this.prisma.appointment.count({
        where: { ...allAptWhere, status: 'COMPLETED' },
      }),
      this.prisma.appointment.count({
        where: { ...allAptWhere, status: 'CANCELLED' },
      }),
      this.prisma.appointment.findMany({
        where: {
          tenantId,
          branchId,
          date: { gte: todayUtcStart, lte: todayUtcEnd },
        },
        orderBy: [{ startTime: 'asc' }, { createdAt: 'asc' }],
        include: APPOINTMENT_DASHBOARD_INCLUDE,
      }),
    ]);

    const inactivePatients = Math.max(0, totalPatients - activePatients);
    const { enrichedQueue, doctorSummary, todayStats, financialOverview } =
      this.processTodayAppointments(todayAllAppointments);

    const todayQueue = this.paginateQueue(
      enrichedQueue,
      {
        all: todayStats.todayAllWithCancelled,
        pending: todayStats.todayPending,
        scheduled: todayStats.todayScheduled,
        inProgress: todayStats.todayInProgress,
        completed: todayStats.todayCompleted,
        cancelled: todayStats.todayCancelled,
      },
      query,
    );

    return {
      meta: {
        todayDate: todayKey,
        timezone: tz,
        currency,
        branch: branchInfo,
      },
      patientStats: {
        totalPatients,
        activePatients,
        inactivePatients,
        newThisMonth: newPatientsThisMonth,
      },
      appointmentStats: {
        totalAppointments,
        allScheduled,
        allInProgress,
        allCompleted,
        allCancelled,
        ...todayStats,
      },
      financialOverview,
      doctorSummary,
      todayQueue,
    };
  }

  /**
   * Compute Clinic Doctor Dashboard metrics strictly scoped to actor.id:
   * today's schedule, upcoming appointments, and appointment-only income (today & this month).
   */
  async getDoctorDashboard(
    tenantId: string,
    actor: AuthenticatedUser,
    query: QueryClinicDashboardDto,
  ) {
    if (!tenantId) {
      throw new BadRequestException('Tenant ID is required');
    }

    const branchId = await this.resolveClinicDoctorBranch(actor, tenantId);

    const [tenant, branchInfo, doctorProfile] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: {
          settings: true,
          clinicType: { select: { features: true } },
        },
      }),
      this.prisma.branch.findUnique({
        where: { id: branchId },
        select: { id: true, name: true, code: true },
      }),
      this.prisma.user.findUnique({
        where: { id: actor.id },
        select: { id: true, name: true, email: true, colorCode: true },
      }),
    ]);

    const settings = (tenant?.settings as Record<string, any>) || {};
    const tz = settings.timezone || DEFAULT_TIMEZONE;
    const currency = settings.currency || DEFAULT_CURRENCY;

    const clinicFeatures = tenant?.clinicType?.features;
    const incomeEnabled = Array.isArray(clinicFeatures)
      ? clinicFeatures.includes('income')
      : true;

    const now = new Date();
    const todayKey = getDateKeyInTz(now, tz);
    const { year, month } = getTimePartsInTz(now, tz);
    const monthPad = String(month).padStart(2, '0');
    const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

    const todayUtcStart = new Date(`${todayKey}T00:00:00.000Z`);
    const todayUtcEnd = new Date(`${todayKey}T23:59:59.999Z`);
    const monthUtcStart = new Date(`${year}-${monthPad}-01T00:00:00.000Z`);
    const monthUtcEnd = new Date(
      `${year}-${monthPad}-${String(lastDayOfMonth).padStart(2, '0')}T23:59:59.999Z`,
    );

    const doctorAptWhere: Prisma.AppointmentWhereInput = {
      tenantId,
      branchId,
      doctorId: actor.id,
    };

    const [
      totalAppointments,
      allScheduled,
      allInProgress,
      allCompleted,
      allCancelled,
      upcomingCount,
      todayAllAppointments,
      upcomingRows,
      monthIncomeRecords,
    ] = await Promise.all([
      this.prisma.appointment.count({ where: doctorAptWhere }),
      this.prisma.appointment.count({
        where: { ...doctorAptWhere, status: 'SCHEDULED' },
      }),
      this.prisma.appointment.count({
        where: { ...doctorAptWhere, status: 'IN_PROGRESS' },
      }),
      this.prisma.appointment.count({
        where: { ...doctorAptWhere, status: 'COMPLETED' },
      }),
      this.prisma.appointment.count({
        where: { ...doctorAptWhere, status: 'CANCELLED' },
      }),
      this.prisma.appointment.count({
        where: {
          ...doctorAptWhere,
          status: 'SCHEDULED',
          date: { gt: todayUtcEnd },
        },
      }),
      this.prisma.appointment.findMany({
        where: {
          ...doctorAptWhere,
          date: { gte: todayUtcStart, lte: todayUtcEnd },
        },
        orderBy: [{ startTime: 'asc' }, { createdAt: 'asc' }],
        include: APPOINTMENT_DASHBOARD_INCLUDE,
      }),
      this.prisma.appointment.findMany({
        where: {
          ...doctorAptWhere,
          status: 'SCHEDULED',
          date: { gt: todayUtcEnd },
        },
        orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
        take: 8,
        include: {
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
          appointmentServices: {
            select: {
              id: true,
              unitPrice: true,
              quantity: true,
            },
          },
        },
      }),
      incomeEnabled
        ? this.prisma.incomeRecord.findMany({
            where: {
              tenantId,
              branchId,
              doctorId: actor.id,
              incomeType: 'APPOINTMENT',
              status: { not: 'CANCELLED' },
              appointment: {
                status: { not: 'CANCELLED' },
                date: { gte: monthUtcStart, lte: monthUtcEnd },
              },
            },
            select: {
              id: true,
              grandTotal: true,
              totalPaid: true,
              balanceDue: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const { enrichedQueue, todayStats, financialOverview } =
      this.processTodayAppointments(todayAllAppointments, !incomeEnabled);

    const todayQueue = this.paginateQueue(
      enrichedQueue,
      {
        all: todayStats.todayAllWithCancelled,
        pending: todayStats.todayPending,
        scheduled: todayStats.todayScheduled,
        inProgress: todayStats.todayInProgress,
        completed: todayStats.todayCompleted,
        cancelled: todayStats.todayCancelled,
      },
      query,
    );

    const monthBilledAmount = round2(
      monthIncomeRecords.reduce((sum, rec) => sum + Number(rec.grandTotal || 0), 0),
    );
    const monthCollectedAmount = round2(
      monthIncomeRecords.reduce((sum, rec) => sum + Number(rec.totalPaid || 0), 0),
    );
    const monthPendingAmount = round2(
      monthIncomeRecords.reduce(
        (sum, rec) => sum + Math.max(0, Number(rec.balanceDue || 0)),
        0,
      ),
    );
    const monthCollectionRate =
      monthBilledAmount > 0
        ? Math.min(
            100,
            Math.round((monthCollectedAmount / monthBilledAmount) * 1000) / 10,
          )
        : 0;

    const upcomingAppointments = upcomingRows.map((apt) => {
      const servicesFallback = (apt.appointmentServices || []).reduce(
        (sum, s) => sum + Number(s.unitPrice || 0) * (s.quantity || 1),
        0,
      );
      const planned =
        apt.expectedAmount !== null && apt.expectedAmount !== undefined
          ? Number(apt.expectedAmount)
          : servicesFallback;
      return {
        id: apt.id,
        appointmentNumber: apt.appointmentNumber,
        date: apt.date,
        startTime: apt.startTime,
        endTime: apt.endTime,
        durationMinutes: apt.durationMinutes,
        type: apt.type,
        status: apt.status,
        reason: apt.reason,
        notes: apt.notes,
        patient: apt.patient
          ? {
              id: apt.patient.id,
              recordNumber: apt.patient.recordNumber,
              firstName: apt.patient.firstName,
              fatherLastName: apt.patient.fatherLastName,
              motherLastName: apt.patient.motherLastName,
              phoneCountryCode: apt.patient.phoneCountryCode,
              phoneNumber: apt.patient.phoneNumber,
            }
          : null,
        servicesCount: apt.appointmentServices?.length || 0,
        plannedAmount: incomeEnabled ? round2(planned) : 0,
      };
    });

    return {
      meta: {
        todayDate: todayKey,
        timezone: tz,
        currency,
        branch: branchInfo,
        incomeEnabled,
        doctor: doctorProfile || {
          id: actor.id,
          name: actor.email || 'Doctor',
          email: actor.email || null,
          colorCode: null,
        },
      },
      appointmentStats: {
        totalAppointments,
        allScheduled,
        allInProgress,
        allCompleted,
        allCancelled,
        upcomingCount,
        ...todayStats,
      },
      financialOverview: {
        ...financialOverview,
        monthBilledAmount,
        monthCollectedAmount,
        monthPendingAmount,
        monthRecordsCount: monthIncomeRecords.length,
        monthCollectionRate,
      },
      todayQueue,
      upcomingAppointments,
    };
  }
}
