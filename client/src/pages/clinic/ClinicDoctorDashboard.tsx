import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useModule } from '../../core/context/ModuleContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import { formatCurrency, formatDate } from '../../core/utils/dateUtils';
import {
  clinicDashboardService,
  ClinicDoctorDashboardResponse,
  ClinicQueueFilterStatus,
  ClinicTodayQueueItem,
  DoctorUpcomingAppointmentItem,
} from '../../services/clinicDashboardService';
import { Pagination } from '../../components/common/Pagination';
import {
  AppIcon,
  BentoCard,
  EmptyState,
  IconWell,
  ModalShell,
  PageHeader,
  SegmentedTabs,
  StageBadge,
  type StageVariant,
} from '../../components/ui';

type InspectableDoctorAppointment = {
  id: string;
  appointmentNumber: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  type: string;
  status: string;
  reason?: string | null;
  notes?: string | null;
  servicesCount: number;
  plannedAmount: number;
  expectedAmount?: number;
  collectedAmount?: number;
  pendingAmount?: number;
  patient: {
    id: string;
    recordNumber: string;
    firstName: string;
    fatherLastName?: string | null;
    motherLastName?: string | null;
    phoneCountryCode?: string | null;
    phoneNumber?: string | null;
  } | null;
};

export const ClinicDoctorDashboard: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, activeTimezone } = useAuth();
  const { hasClinicFeature } = useModule();
  const { error: toastError, success: toastSuccess } = useToast();
  const { socket } = useNotifications();

  const [data, setData] = useState<ClinicDoctorDashboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const [queueStatus, setQueueStatus] = useState<ClinicQueueFilterStatus>('ALL');
  const [queuePage, setQueuePage] = useState<number>(1);
  const [queueLimit, setQueueLimit] = useState<number>(10);

  const [selectedAppointment, setSelectedAppointment] =
    useState<InspectableDoctorAppointment | null>(null);
  const [highlightedAppointmentIds, setHighlightedAppointmentIds] = useState<string[]>([]);

  // Keep read-only appointment details modal live-synced when dashboard refreshes
  useEffect(() => {
    if (!selectedAppointment || !data) return;
    const match =
      data.todayQueue?.items?.find((item) => item.id === selectedAppointment.id) ||
      data.upcomingAppointments?.find((item) => item.id === selectedAppointment.id);
    if (match) {
      setSelectedAppointment(match);
    }
  }, [data, selectedAppointment?.id]);

  const requestSeqRef = useRef<number>(0);
  const seenAssignedIdsRef = useRef<Set<string>>(new Set());
  const highlightTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const timers = highlightTimersRef.current;
    return () => {
      timers.forEach((tm) => clearTimeout(tm));
      timers.clear();
    };
  }, []);

  const highlightAppointmentTemporarily = useCallback((aptId: string) => {
    if (!aptId) return;
    setHighlightedAppointmentIds((prev) => (prev.includes(aptId) ? prev : [...prev, aptId]));
    const existingTimer = highlightTimersRef.current.get(aptId);
    if (existingTimer) clearTimeout(existingTimer);
    const tm = setTimeout(() => {
      highlightTimersRef.current.delete(aptId);
      setHighlightedAppointmentIds((prev) => prev.filter((id) => id !== aptId));
    }, 8000);
    highlightTimersRef.current.set(aptId, tm);
  }, []);

  const fetchDashboard = useCallback(
    async (silent = false) => {
      const reqSeq = ++requestSeqRef.current;
      if (!silent) setLoading(true);
      else setRefreshing(true);

      try {
        const res = await clinicDashboardService.getDoctorDashboard({
          status: queueStatus,
          page: queuePage,
          limit: queueLimit,
        });
        if (reqSeq !== requestSeqRef.current) return;
        setData(res);
      } catch (err: any) {
        if (reqSeq !== requestSeqRef.current) return;
        console.error('Failed to load Clinic Doctor dashboard:', err);
        if (!silent) {
          toastError(err?.response?.data?.message || t('dashboard.clinicDoctor.loadFailed'));
        }
      } finally {
        if (reqSeq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [queueStatus, queuePage, queueLimit, toastError, t],
  );

  useEffect(() => {
    fetchDashboard(false);
    const timer = setInterval(() => fetchDashboard(true), 30_000);
    return () => clearInterval(timer);
  }, [fetchDashboard]);

  useRealtimeSync({
    socket,
    events: [
      'clinic:dashboard_updated',
      'clinic:appointment_updated',
      'clinic:income_updated',
      'clinic:appointment_assigned',
      'treatment_plan:updated',
    ],
    shouldHandle: (payload, eventName) => {
      if (
        eventName === 'socket:reconnect' ||
        eventName === 'visibility:visible' ||
        eventName === 'treatment_plan:updated'
      ) {
        return true;
      }
      return (
        !payload?.doctorId ||
        payload.doctorId === user?.id ||
        payload.previousDoctorId === user?.id
      );
    },
    onSync: async () => {
      await fetchDashboard(true);
    },
  });

  // Notify & highlight newly assigned appointments immediately on Doctor Dashboard
  useEffect(() => {
    if (!socket) return;
    const handleAssignedAppointment = (payload: any) => {
      if (!payload?.appointmentId) return;
      if (payload.doctorId && user?.id && payload.doctorId !== user.id) return;
      const dedupeKey = payload.assignedEventId || `${payload.appointmentId}:${payload.emittedAt || ''}`;
      if (seenAssignedIdsRef.current.has(dedupeKey)) return;
      seenAssignedIdsRef.current.add(dedupeKey);

      highlightAppointmentTemporarily(payload.appointmentId);
      toastSuccess(
        t('dashboard.clinicDoctor.newAppointmentToast', {
          number: payload.appointmentNumber || '',
          date: payload.date ? formatDate(payload.date) : '',
          start: payload.startTime || '',
          end: payload.endTime || '',
        }),
      );
    };

    socket.on('clinic:appointment_assigned', handleAssignedAppointment);
    return () => {
      socket.off('clinic:appointment_assigned', handleAssignedAppointment);
    };
  }, [socket, user?.id, highlightAppointmentTemporarily, toastSuccess, t]);

  const currency =
    data?.meta?.currency ||
    (user?.activeTenant?.settings as any)?.currency ||
    'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';

  const fmtMoney = useCallback(
    (val: number | string | null | undefined) => formatCurrency(val, currency, currencyLocale),
    [currency, currencyLocale],
  );

  const doctorName = data?.meta?.doctor?.name || user?.name || 'Doctor';
  const firstName = doctorName.split(' ')[0] || doctorName;

  const greetingText = useMemo(() => {
    try {
      const hourStr = new Intl.DateTimeFormat('en-US', {
        timeZone: data?.meta?.timezone || activeTimezone,
        hour: '2-digit',
        hour12: false,
      }).format(new Date());
      const hour = parseInt(hourStr, 10);
      if (hour < 12) return t('dashboard.clinicDoctor.greetingMorning', { name: firstName });
      if (hour < 18) return t('dashboard.clinicDoctor.greetingAfternoon', { name: firstName });
      return t('dashboard.clinicDoctor.greetingEvening', { name: firstName });
    } catch {
      const hour = new Date().getHours();
      if (hour < 12) return t('dashboard.clinicDoctor.greetingMorning', { name: firstName });
      if (hour < 18) return t('dashboard.clinicDoctor.greetingAfternoon', { name: firstName });
      return t('dashboard.clinicDoctor.greetingEvening', { name: firstName });
    }
  }, [data?.meta?.timezone, activeTimezone, firstName, t]);

  const branchLabel =
    data?.meta?.branch?.name ||
    user?.availableBranches?.find((b) => b.id === user?.activeBranchId)?.name ||
    'Clinic';
  const branchCode =
    data?.meta?.branch?.code ||
    user?.availableBranches?.find((b) => b.id === user?.activeBranchId)?.code ||
    null;

  if (loading && !data) {
    return (
      <div className="min-h-[340px] flex flex-col items-center justify-center gap-3 text-light-on-surface-variant font-body text-body-md">
        <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
        <span>{t('dashboard.clinicDoctor.loading')}</span>
      </div>
    );
  }

  const canAppointments = hasClinicFeature('appointments');
  const canIncomeFeature = hasClinicFeature('income');
  const canReminders = hasClinicFeature('reminders');
  const canClinicLabs = hasClinicFeature('clinic_labs');
  const incomeEnabled = Boolean(data?.meta?.incomeEnabled ?? true) && canIncomeFeature;

  const aStats = data?.appointmentStats ?? {
    totalAppointments: 0,
    allScheduled: 0,
    allInProgress: 0,
    allCompleted: 0,
    allCancelled: 0,
    todayAppointments: 0,
    todayAllWithCancelled: 0,
    todayCompleted: 0,
    todayPending: 0,
    todayScheduled: 0,
    todayInProgress: 0,
    todayCancelled: 0,
    completionRate: 0,
    upcomingCount: 0,
  };

  const fStats = data?.financialOverview ?? {
    todayExpectedAmount: 0,
    todayCollectedAmount: 0,
    todayPendingAmount: 0,
    plannedExpectedTotal: 0,
    actualBilledTotal: 0,
    directCollected: 0,
    advanceCollected: 0,
    billedPendingAmount: 0,
    unbilledPendingAmount: 0,
    collectionRate: 0,
    monthBilledAmount: 0,
    monthCollectedAmount: 0,
    monthPendingAmount: 0,
    monthRecordsCount: 0,
    monthCollectionRate: 0,
  };

  const queue = data?.todayQueue ?? {
    items: [],
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 1,
    counts: {
      all: 0,
      pending: 0,
      scheduled: 0,
      inProgress: 0,
      completed: 0,
      cancelled: 0,
    },
  };

  const upcomingAppointments: DoctorUpcomingAppointmentItem[] =
    data?.upcomingAppointments || [];

  const getStatusBadgeProps = (
    status: string,
  ): { label: string; variant: StageVariant } => {
    switch (status) {
      case 'SCHEDULED':
        return { label: t('dashboard.clinicAdmin.statusScheduled'), variant: 'blue' };
      case 'IN_PROGRESS':
        return { label: t('dashboard.clinicAdmin.statusInProgress'), variant: 'amber' };
      case 'COMPLETED':
        return { label: t('dashboard.clinicAdmin.statusCompleted'), variant: 'emerald' };
      case 'CANCELLED':
        return { label: t('dashboard.clinicAdmin.statusCancelled'), variant: 'rose' };
      default:
        return { label: status, variant: 'slate' };
    }
  };

  const formatPatientFullName = (
    p: InspectableDoctorAppointment['patient'],
  ): string => {
    if (!p) return '—';
    return [p.firstName, p.fatherLastName, p.motherLastName]
      .filter(Boolean)
      .join(' ')
      .trim();
  };

  const openClinicalOrIncomePage = (appointmentId: string) => {
    navigate(`/clinic/appointments/${appointmentId}/income`);
  };

  const nextUpcoming = upcomingAppointments[0] || null;
  const todayCollectionPct = Math.min(100, Math.max(0, fStats.collectionRate || 0));
  const monthCollectionPct = Math.min(100, Math.max(0, fStats.monthCollectionRate || 0));

  return (
    <div className="flex flex-col gap-4 w-full pb-4">
      {/* 1. Personalized Doctor Header */}
      <PageHeader
        title={greetingText}
        subtitle={`${t('dashboard.clinicDoctor.subtitle', { branch: branchLabel })} • ${t('dashboard.clinicDoctor.realtimeSyncBadge')}`}
        leadingIcon={<IconWell icon="medical_services" variant="blue" size="lg" />}
        badge={{
          label: branchCode ? `${branchLabel} (${branchCode})` : branchLabel,
          variant: 'blue',
          showDot: true,
        }}
        onRefresh={() => fetchDashboard(true)}
        refreshing={refreshing}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canAppointments && (
              <button
                type="button"
                onClick={() => navigate('/clinic/appointments')}
                className="ui-btn-primary"
              >
                <AppIcon name="event_available" size="md" />
                <span>{t('dashboard.clinicDoctor.quickMyAppointments')}</span>
              </button>
            )}
            {incomeEnabled && (
              <button
                type="button"
                onClick={() => navigate('/clinic/income')}
                className="ui-btn-secondary"
              >
                <AppIcon name="attach_money" size="md" />
                <span>{t('dashboard.clinicDoctor.quickIncome')}</span>
              </button>
            )}
            {canReminders && (
              <button
                type="button"
                onClick={() => navigate('/reminders')}
                className="ui-btn-secondary"
              >
                <AppIcon name="notifications" size="md" />
                <span>{t('dashboard.clinicDoctor.quickReminders')}</span>
              </button>
            )}
            {canClinicLabs && (
              <button
                type="button"
                onClick={() => navigate('/clinic/labs/work-orders')}
                className="ui-btn-secondary"
              >
                <AppIcon name="science" size="md" />
                <span>{t('dashboard.clinicDoctor.quickWorkOrders')}</span>
              </button>
            )}
          </div>
        }
      />

      {/* 2. KPI Summary Cards */}
      <BentoCard padding="md">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {/* Card 1: Today's Appointments */}
          <div
            onClick={canAppointments ? () => navigate('/clinic/appointments') : undefined}
            className={`rounded-md bg-slate-well border border-hairline-border p-3.5 space-y-1.5 ${
              canAppointments
                ? 'cursor-pointer hover:border-light-primary/40 transition-colors'
                : ''
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-label text-[11px] font-semibold text-light-on-surface-variant uppercase tracking-wider truncate">
                {t('dashboard.clinicDoctor.todayAppointmentsCard')}
              </span>
              <StageBadge variant="blue" bordered={false} size="sm" className="font-semibold">
                {t('dashboard.clinicDoctor.todayBadge')}
              </StageBadge>
            </div>
            <div className="font-display text-headline-lg text-light-on-surface tabular-nums">
              {aStats.todayAppointments}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {t('dashboard.clinicDoctor.completedProgressShort', {
                rate: aStats.completionRate,
              })}{' '}
              • {t('dashboard.clinicDoctor.completedLabel', { count: aStats.todayCompleted })}
            </div>
          </div>

          {/* Card 2: Upcoming Appointments */}
          <div
            onClick={canAppointments ? () => navigate('/clinic/appointments') : undefined}
            className={`rounded-md bg-slate-well border border-hairline-border p-3.5 space-y-1.5 ${
              canAppointments
                ? 'cursor-pointer hover:border-light-primary/40 transition-colors'
                : ''
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-label text-[11px] font-semibold text-light-on-surface-variant uppercase tracking-wider truncate">
                {t('dashboard.clinicDoctor.upcomingAppointmentsCard')}
              </span>
              <StageBadge variant="violet" bordered={false} size="sm" className="font-semibold">
                {t('dashboard.clinicDoctor.upcomingBadge')}
              </StageBadge>
            </div>
            <div className="font-display text-headline-lg text-light-on-surface tabular-nums">
              {aStats.upcomingCount}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant truncate tabular-nums">
              {nextUpcoming
                ? t('dashboard.clinicDoctor.nextVisitLabel', {
                    date: formatDate(nextUpcoming.date),
                    time: nextUpcoming.startTime,
                  })
                : t('dashboard.clinicDoctor.noUpcomingScheduled')}
            </div>
          </div>

          {/* Card 3 & 4: Appointment Income OR Non-financial Status Cards when Income feature disabled */}
          {incomeEnabled ? (
            <>
              <div
                onClick={() => navigate('/clinic/income')}
                className="rounded-md bg-slate-well border border-hairline-border p-3.5 space-y-1.5 cursor-pointer hover:border-light-primary/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-label text-[11px] font-semibold text-light-on-surface-variant uppercase tracking-wider truncate">
                    {t('dashboard.clinicDoctor.todayIncomeCard')}
                  </span>
                  <StageBadge
                    variant="emerald"
                    bordered={false}
                    size="sm"
                    mono
                    className="font-semibold"
                  >
                    {fStats.collectionRate}%
                  </StageBadge>
                </div>
                <div className="font-display text-headline-lg text-stage-emerald-text tabular-nums">
                  {fmtMoney(fStats.todayCollectedAmount)}
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums truncate">
                  {t('dashboard.clinicDoctor.expectedShort', {
                    amount: fmtMoney(fStats.todayExpectedAmount),
                  })}{' '}
                  •{' '}
                  {t('dashboard.clinicDoctor.todayPendingSub', {
                    amount: fmtMoney(fStats.todayPendingAmount),
                  })}
                </div>
              </div>

              <div
                onClick={() => navigate('/clinic/income')}
                className="rounded-md bg-slate-well border border-hairline-border p-3.5 space-y-1.5 cursor-pointer hover:border-light-primary/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-label text-[11px] font-semibold text-light-on-surface-variant uppercase tracking-wider truncate">
                    {t('dashboard.clinicDoctor.monthIncomeCard')}
                  </span>
                  <StageBadge variant="amber" bordered={false} size="sm" className="font-semibold">
                    {t('dashboard.clinicDoctor.thisMonthBadge')}
                  </StageBadge>
                </div>
                <div className="font-display text-headline-lg text-light-on-surface tabular-nums">
                  {fmtMoney(fStats.monthCollectedAmount)}
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums truncate">
                  {t('dashboard.clinicDoctor.monthBilledSub', {
                    amount: fmtMoney(fStats.monthBilledAmount),
                  })}{' '}
                  •{' '}
                  {t('dashboard.clinicDoctor.monthPendingSub', {
                    amount: fmtMoney(fStats.monthPendingAmount),
                  })}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-md bg-slate-well border border-hairline-border p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-label text-[11px] font-semibold text-light-on-surface-variant uppercase tracking-wider truncate">
                    {t('dashboard.clinicAdmin.todayCompletedAppointments')}
                  </span>
                  <StageBadge variant="emerald" bordered={false} size="sm" mono className="font-semibold">
                    {aStats.completionRate}%
                  </StageBadge>
                </div>
                <div className="font-display text-headline-lg text-stage-emerald-text tabular-nums">
                  {aStats.todayCompleted}
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant">
                  {t('dashboard.clinicAdmin.completedProgressLabel')}
                </div>
              </div>

              <div className="rounded-md bg-slate-well border border-hairline-border p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-label text-[11px] font-semibold text-light-on-surface-variant uppercase tracking-wider truncate">
                    {t('dashboard.clinicAdmin.todayPendingAppointments')}
                  </span>
                  <StageBadge variant="amber" bordered={false} size="sm" className="font-semibold">
                    {t('dashboard.clinicAdmin.remainingBadge')}
                  </StageBadge>
                </div>
                <div className="font-display text-headline-lg text-light-on-surface tabular-nums">
                  {aStats.todayPending}
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {t('dashboard.clinicAdmin.scheduledCount', { count: aStats.todayScheduled })} •{' '}
                  {t('dashboard.clinicAdmin.inProgressCount', { count: aStats.todayInProgress })}
                </div>
              </div>
            </>
          )}
        </div>
      </BentoCard>

      {/* 3. Asymmetric 12-Column Clinical & Financial Workspace */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left 8 Columns: Today's Assigned Appointments */}
        <div className="lg:col-span-8 space-y-4 min-w-0">
          <BentoCard padding="none" className="overflow-hidden">
            <div className="p-5 space-y-4 border-b border-hairline-border">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IconWell icon="event_note" variant="blue" size="md" />
                  <div className="min-w-0">
                    <h2 className="font-headline text-headline-md text-light-on-surface leading-tight">
                      {t('dashboard.clinicDoctor.todayScheduleTitle')}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                      {t('dashboard.clinicDoctor.todayScheduleSubtitle')}
                    </p>
                  </div>
                </div>

                {canAppointments && (
                  <button
                    type="button"
                    onClick={() => navigate('/clinic/appointments')}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-md border border-stage-blue-border bg-stage-blue-bg text-stage-blue-text font-label text-label-md font-semibold hover:opacity-90 shrink-0"
                  >
                    <span>{t('dashboard.clinicDoctor.viewAllAppointmentsBtn')}</span>
                    <AppIcon name="arrow_forward" size="sm" />
                  </button>
                )}
              </div>

              <SegmentedTabs
                ariaLabel={t('dashboard.clinicDoctor.todayScheduleTitle')}
                value={queueStatus}
                onChange={(val) => {
                  setQueueStatus(val);
                  setQueuePage(1);
                }}
                items={[
                  {
                    key: 'ALL',
                    label: t('dashboard.clinicDoctor.tabAll'),
                    count: queue.counts.all,
                    countVariant: 'blue',
                  },
                  {
                    key: 'PENDING',
                    label: t('dashboard.clinicDoctor.tabPending'),
                    count: queue.counts.pending,
                    countVariant: 'amber',
                  },
                  {
                    key: 'COMPLETED',
                    label: t('dashboard.clinicDoctor.tabCompleted'),
                    count: queue.counts.completed,
                    countVariant: 'emerald',
                  },
                  {
                    key: 'CANCELLED',
                    label: t('dashboard.clinicDoctor.tabCancelled'),
                    count: queue.counts.cancelled,
                    countVariant: 'rose',
                  },
                ]}
              />
            </div>

            {queue.items.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon="event_busy"
                  title={t('dashboard.clinicDoctor.noTodayTitle')}
                  description={t('dashboard.clinicDoctor.noTodayDesc')}
                />
              </div>
            ) : (
              <>
                {/* Desktop Queue Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-hairline-border bg-bento-input/60">
                        <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.clinicDoctor.colTime')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.clinicDoctor.colPatient')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.clinicDoctor.colVisit')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.clinicDoctor.colStatus')}
                        </th>
                        {incomeEnabled && (
                          <th className="py-3 px-3 text-right font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                            {t('dashboard.clinicDoctor.colIncome')}
                          </th>
                        )}
                        <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.clinicDoctor.colActions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline-border font-body text-body-md">
                      {queue.items.map((item: ClinicTodayQueueItem) => {
                        const badge = getStatusBadgeProps(item.status);
                        const patientName = formatPatientFullName(item.patient);
                        const isInProgress = item.status === 'IN_PROGRESS';
                        const isCompleted = item.status === 'COMPLETED';
                        const showClinicalShortcut = isInProgress || (isCompleted && incomeEnabled);
                        const isHighlighted = highlightedAppointmentIds.includes(item.id);

                        return (
                          <tr
                            key={item.id}
                            className={`hover:bg-slate-well/60 transition-colors ${
                              isHighlighted ? 'bg-stage-emerald-bg/40' : ''
                            }`}
                          >
                            <td className="py-3 px-4 whitespace-nowrap">
                              <StageBadge variant="slate" mono size="sm">
                                {item.startTime} – {item.endTime}
                              </StageBadge>
                              <div className="font-mono text-label-sm text-light-on-surface-variant mt-1">
                                {item.durationMinutes} min
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-semibold text-light-on-surface">
                                {patientName}
                              </div>
                              <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                                {item.patient?.recordNumber || '—'}
                                {item.patient?.phoneNumber &&
                                  ` • ${item.patient.phoneCountryCode || '+52'} ${item.patient.phoneNumber}`}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono text-label-md font-semibold text-light-primary">
                                  {item.appointmentNumber}
                                </span>
                                {isHighlighted && (
                                  <StageBadge variant="emerald" size="sm" showDot>
                                    {t('dashboard.clinicDoctor.newBadge', 'New')}
                                  </StageBadge>
                                )}
                              </div>
                              <div className="text-body-sm text-light-on-surface-variant mt-0.5">
                                {item.type} •{' '}
                                {t('dashboard.clinicDoctor.servicesCount', {
                                  count: item.servicesCount || 0,
                                })}
                              </div>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <StageBadge
                                variant={badge.variant}
                                showDot
                                bordered={false}
                                size="sm"
                                className="font-semibold"
                              >
                                {badge.label}
                              </StageBadge>
                            </td>
                            {incomeEnabled && (
                              <td className="py-3 px-3 text-right whitespace-nowrap tabular-nums">
                                <div className="font-mono text-mono-md font-semibold text-light-on-surface">
                                  {fmtMoney(item.expectedAmount)}
                                </div>
                                <div className="font-mono text-label-sm text-stage-emerald-text mt-0.5">
                                  {fmtMoney(item.collectedAmount)}
                                  {item.pendingAmount > 0 && (
                                    <span className="text-stage-rose-text ml-1.5">
                                      ({fmtMoney(item.pendingAmount)})
                                    </span>
                                  )}
                                </div>
                              </td>
                            )}
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedAppointment(item)}
                                  className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1.5 rounded-md border border-hairline-border bg-slate-well text-light-on-surface font-label text-label-sm font-semibold hover:bg-light-primary-container/30 transition-colors"
                                >
                                  <AppIcon name="visibility" size="xs" />
                                  <span>{t('dashboard.clinicDoctor.viewDetailsBtn')}</span>
                                </button>

                                {showClinicalShortcut && (
                                  <button
                                    type="button"
                                    onClick={() => openClinicalOrIncomePage(item.id)}
                                    className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md border font-label text-label-sm font-semibold transition-colors ${
                                      isInProgress
                                        ? 'border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text hover:opacity-90'
                                        : 'border-stage-blue-border bg-stage-blue-bg text-stage-blue-text hover:opacity-90'
                                    }`}
                                  >
                                    <AppIcon
                                      name={isInProgress ? 'medical_services' : 'receipt_long'}
                                      size="xs"
                                    />
                                    <span>
                                      {isInProgress
                                        ? t('dashboard.clinicDoctor.manageClinicalBtn')
                                        : t('dashboard.clinicDoctor.viewIncomeBtn')}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked Cards (< md) */}
                <div className="md:hidden divide-y divide-hairline-border">
                  {queue.items.map((item: ClinicTodayQueueItem) => {
                    const badge = getStatusBadgeProps(item.status);
                    const patientName = formatPatientFullName(item.patient);
                    const isInProgress = item.status === 'IN_PROGRESS';
                    const isCompleted = item.status === 'COMPLETED';
                    const showClinicalShortcut = isInProgress || (isCompleted && incomeEnabled);
                    const isHighlighted = highlightedAppointmentIds.includes(item.id);

                    return (
                      <div
                        key={item.id}
                        className={`p-4 space-y-3 transition-colors ${
                          isHighlighted ? 'bg-stage-emerald-bg/40' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <StageBadge variant="slate" mono size="sm">
                              {item.startTime} – {item.endTime} ({item.durationMinutes}m)
                            </StageBadge>
                            {isHighlighted && (
                              <StageBadge variant="emerald" size="sm" showDot>
                                {t('dashboard.clinicDoctor.newBadge', 'New')}
                              </StageBadge>
                            )}
                          </div>
                          <StageBadge
                            variant={badge.variant}
                            showDot
                            bordered={false}
                            size="sm"
                            className="font-semibold"
                          >
                            {badge.label}
                          </StageBadge>
                        </div>

                        <div>
                          <div className="font-headline text-title-md text-light-on-surface">
                            {patientName}
                          </div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                            <span className="text-light-primary font-semibold">
                              {item.appointmentNumber}
                            </span>
                            {item.patient?.recordNumber && ` • ${item.patient.recordNumber}`}
                          </div>
                          <div className="text-body-sm text-light-on-surface-variant mt-1">
                            {item.type} •{' '}
                            {t('dashboard.clinicDoctor.servicesCount', {
                              count: item.servicesCount || 0,
                            })}
                          </div>
                        </div>

                        {incomeEnabled && (
                          <div className="grid grid-cols-3 gap-2 rounded-md border border-hairline-border bg-slate-well p-2.5 text-body-sm">
                            <div>
                              <div className="text-[10px] font-label text-light-on-surface-variant uppercase">
                                {t('dashboard.clinicDoctor.expectedLabel')}
                              </div>
                              <div className="font-mono font-semibold text-light-on-surface tabular-nums">
                                {fmtMoney(item.expectedAmount)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-label text-light-on-surface-variant uppercase">
                                {t('dashboard.clinicDoctor.collectedLabel')}
                              </div>
                              <div className="font-mono font-semibold text-stage-emerald-text tabular-nums">
                                {fmtMoney(item.collectedAmount)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] font-label text-light-on-surface-variant uppercase">
                                {t('dashboard.clinicDoctor.pendingLabel')}
                              </div>
                              <div
                                className={`font-mono font-semibold tabular-nums ${
                                  item.pendingAmount > 0
                                    ? 'text-stage-rose-text'
                                    : 'text-stage-emerald-text'
                                }`}
                              >
                                {fmtMoney(item.pendingAmount)}
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedAppointment(item)}
                            className="flex-1 min-h-[42px] px-3 py-2 rounded-md border border-hairline-border bg-slate-well text-light-on-surface font-label text-label-md font-semibold flex items-center justify-center gap-1.5"
                          >
                            <AppIcon name="visibility" size="sm" />
                            <span>{t('dashboard.clinicDoctor.viewDetailsBtn')}</span>
                          </button>

                          {showClinicalShortcut && (
                            <button
                              type="button"
                              onClick={() => openClinicalOrIncomePage(item.id)}
                              className={`flex-1 min-h-[42px] px-3 py-2 rounded-md border font-label text-label-md font-semibold flex items-center justify-center gap-1.5 ${
                                isInProgress
                                  ? 'border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text'
                                  : 'border-stage-blue-border bg-stage-blue-bg text-stage-blue-text'
                              }`}
                            >
                              <AppIcon
                                name={isInProgress ? 'medical_services' : 'receipt_long'}
                                size="sm"
                              />
                              <span>
                                {isInProgress
                                  ? t('dashboard.clinicDoctor.manageClinicalBtn')
                                  : t('dashboard.clinicDoctor.viewIncomeBtn')}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {queue.total > 0 && (
              <Pagination
                currentPage={queue.page}
                totalPages={queue.totalPages}
                totalItems={queue.total}
                pageSize={queue.limit}
                pageSizeOptions={[10, 25, 50, 100]}
                onPageChange={(p) => setQueuePage(p)}
                onPageSizeChange={(sz) => {
                  setQueueLimit(sz);
                  setQueuePage(1);
                }}
              />
            )}
          </BentoCard>
        </div>

        {/* Right 4 Columns: Income Summary & Upcoming Appointments */}
        <div className="lg:col-span-4 space-y-4 min-w-0">
          {incomeEnabled && (
            <BentoCard padding="md" className="space-y-4">
              <div className="flex items-center gap-2.5">
                <IconWell icon="attach_money" variant="emerald" size="md" />
                <div className="min-w-0">
                  <h2 className="font-headline text-headline-md text-light-on-surface leading-tight">
                    {t('dashboard.clinicDoctor.incomeSummaryTitle')}
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {t('dashboard.clinicDoctor.incomeSummarySubtitle')}
                  </p>
                </div>
              </div>

              {/* Today Income Breakdown */}
              <div className="rounded-md border border-stage-emerald-border bg-stage-emerald-bg/60 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm font-semibold text-light-on-surface">
                    {t('dashboard.clinicDoctor.todayCollectionLabel')}
                  </span>
                  <StageBadge variant="emerald" size="sm" mono>
                    {todayCollectionPct}%
                  </StageBadge>
                </div>
                <div className="w-full h-2 rounded-full bg-hairline-border overflow-hidden">
                  <div
                    className="h-full bg-success transition-all duration-300"
                    style={{ width: `${todayCollectionPct}%` }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1 text-body-sm tabular-nums">
                  <div>
                    <div className="text-[10px] font-label text-light-on-surface-variant uppercase">
                      {t('dashboard.clinicDoctor.expectedLabel')}
                    </div>
                    <div className="font-mono font-semibold text-light-on-surface">
                      {fmtMoney(fStats.todayExpectedAmount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-label text-light-on-surface-variant uppercase">
                      {t('dashboard.clinicDoctor.collectedLabel')}
                    </div>
                    <div className="font-mono font-semibold text-stage-emerald-text">
                      {fmtMoney(fStats.todayCollectedAmount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-label text-light-on-surface-variant uppercase">
                      {t('dashboard.clinicDoctor.pendingLabel')}
                    </div>
                    <div className="font-mono font-semibold text-stage-rose-text">
                      {fmtMoney(fStats.todayPendingAmount)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Month Income Breakdown */}
              <div className="rounded-md border border-hairline-border bg-slate-well p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm font-semibold text-light-on-surface">
                    {t('dashboard.clinicDoctor.monthCollectionLabel')}
                  </span>
                  <StageBadge variant="blue" size="sm" mono>
                    {monthCollectionPct}%
                  </StageBadge>
                </div>
                <div className="w-full h-2 rounded-full bg-hairline-border overflow-hidden">
                  <div
                    className="h-full bg-light-primary transition-all duration-300"
                    style={{ width: `${monthCollectionPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-body-sm text-light-on-surface-variant tabular-nums">
                  <span>
                    {t('dashboard.clinicDoctor.monthRecordsSub', {
                      count: fStats.monthRecordsCount,
                    })}
                  </span>
                  <span className="font-mono font-semibold text-light-on-surface">
                    {fmtMoney(fStats.monthCollectedAmount)} / {fmtMoney(fStats.monthBilledAmount)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => navigate('/clinic/income')}
                className="w-full ui-btn-secondary justify-center min-h-[42px]"
              >
                <AppIcon name="receipt_long" size="sm" />
                <span>{t('dashboard.clinicDoctor.viewAllIncomeBtn')}</span>
              </button>
            </BentoCard>
          )}

          {/* Upcoming Appointments Card */}
          <BentoCard padding="md" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <IconWell icon="event_upcoming" variant="violet" size="md" />
                <div className="min-w-0">
                  <h2 className="font-headline text-headline-md text-light-on-surface leading-tight">
                    {t('dashboard.clinicDoctor.upcomingListTitle')}
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {t('dashboard.clinicDoctor.upcomingListSubtitle')}
                  </p>
                </div>
              </div>
              <StageBadge variant="violet" size="sm" mono>
                {aStats.upcomingCount}
              </StageBadge>
            </div>

            {upcomingAppointments.length === 0 ? (
              <div className="rounded-md border border-dashed border-hairline-border bg-slate-well py-6 px-4 text-center space-y-1">
                <div className="font-label text-label-md font-semibold text-light-on-surface">
                  {t('dashboard.clinicDoctor.noUpcomingTitle')}
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant">
                  {t('dashboard.clinicDoctor.noUpcomingDesc')}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {upcomingAppointments.map((apt) => {
                  const isHighlighted = highlightedAppointmentIds.includes(apt.id);
                  return (
                  <button
                    key={apt.id}
                    type="button"
                    onClick={() => setSelectedAppointment(apt)}
                    className={`w-full text-left rounded-md border p-3 hover:border-light-primary/40 transition-colors space-y-1.5 ${
                      isHighlighted
                        ? 'border-stage-emerald-border bg-stage-emerald-bg/50 ring-1 ring-success/30'
                        : 'border-hairline-border bg-slate-well'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <StageBadge variant="blue" size="sm" mono>
                          {formatDate(apt.date)} • {apt.startTime}
                        </StageBadge>
                        {isHighlighted && (
                          <StageBadge variant="emerald" size="sm" showDot>
                            {t('dashboard.clinicDoctor.newBadge', 'New')}
                          </StageBadge>
                        )}
                      </div>
                      <span className="font-mono text-label-sm font-semibold text-light-primary">
                        {apt.appointmentNumber}
                      </span>
                    </div>
                    <div className="font-headline text-title-sm text-light-on-surface truncate">
                      {formatPatientFullName(apt.patient)}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-body-sm text-light-on-surface-variant tabular-nums">
                      <span className="truncate">
                        {apt.type} •{' '}
                        {t('dashboard.clinicDoctor.servicesCount', {
                          count: apt.servicesCount || 0,
                        })}
                      </span>
                      {incomeEnabled && apt.plannedAmount > 0 && (
                        <span className="font-mono font-semibold text-light-on-surface shrink-0">
                          {fmtMoney(apt.plannedAmount)}
                        </span>
                      )}
                    </div>
                  </button>
                  );
                })}
              </div>
            )}

            {canAppointments && (
              <button
                type="button"
                onClick={() => navigate('/clinic/appointments')}
                className="w-full ui-btn-secondary justify-center min-h-[42px]"
              >
                <AppIcon name="calendar_month" size="sm" />
                <span>{t('dashboard.clinicDoctor.viewAllAppointmentsBtn')}</span>
              </button>
            )}
          </BentoCard>
        </div>
      </section>

      {/* Read-Only Appointment Details Modal */}
      <ModalShell
        isOpen={Boolean(selectedAppointment)}
        onClose={() => setSelectedAppointment(null)}
        title={t('dashboard.clinicDoctor.detailModalTitle')}
        subtitle={selectedAppointment?.appointmentNumber}
        icon={<AppIcon name="event_note" size="md" />}
        iconVariant="blue"
        size="md"
        footer={
          selectedAppointment ? (
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
              <button
                type="button"
                onClick={() => setSelectedAppointment(null)}
                className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
              >
                {t('dashboard.clinicDoctor.closeModalBtn')}
              </button>
              {selectedAppointment.status === 'IN_PROGRESS' && (
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedAppointment.id;
                    setSelectedAppointment(null);
                    openClinicalOrIncomePage(id);
                  }}
                  className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
                >
                  <AppIcon name="medical_services" size="sm" />
                  <span>{t('dashboard.clinicDoctor.openClinicalIncomeBtn')}</span>
                </button>
              )}
              {selectedAppointment.status === 'COMPLETED' && incomeEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedAppointment.id;
                    setSelectedAppointment(null);
                    openClinicalOrIncomePage(id);
                  }}
                  className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
                >
                  <AppIcon name="receipt_long" size="sm" />
                  <span>{t('dashboard.clinicDoctor.openIncomeViewBtn')}</span>
                </button>
              )}
            </div>
          ) : null
        }
      >
        {selectedAppointment && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-md border border-hairline-border bg-slate-well p-3 space-y-1">
                <div className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  {t('dashboard.clinicDoctor.patientInfoLabel')}
                </div>
                <div className="font-headline text-title-md text-light-on-surface">
                  {formatPatientFullName(selectedAppointment.patient)}
                </div>
                <div className="font-mono text-label-sm text-light-on-surface-variant">
                  {selectedAppointment.patient?.recordNumber || '—'}
                  {selectedAppointment.patient?.phoneNumber &&
                    ` • ${selectedAppointment.patient.phoneCountryCode || '+52'} ${selectedAppointment.patient.phoneNumber}`}
                </div>
              </div>

              <div className="rounded-md border border-hairline-border bg-slate-well p-3 space-y-1">
                <div className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  {t('dashboard.clinicDoctor.scheduleInfoLabel')}
                </div>
                <div className="font-mono text-body-md font-semibold text-light-on-surface">
                  {formatDate(selectedAppointment.date)} • {selectedAppointment.startTime} –{' '}
                  {selectedAppointment.endTime}
                </div>
                <div className="flex items-center gap-2 flex-wrap pt-0.5">
                  <StageBadge variant="slate" size="sm">
                    {selectedAppointment.type}
                  </StageBadge>
                  <StageBadge
                    variant={getStatusBadgeProps(selectedAppointment.status).variant}
                    size="sm"
                    showDot
                  >
                    {getStatusBadgeProps(selectedAppointment.status).label}
                  </StageBadge>
                </div>
              </div>
            </div>

            {(selectedAppointment.reason || selectedAppointment.notes) && (
              <div className="rounded-md border border-hairline-border bg-slate-well p-3 space-y-1.5">
                <div className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  {t('dashboard.clinicDoctor.reasonNotesLabel')}
                </div>
                {selectedAppointment.reason && (
                  <div className="font-body text-body-md font-medium text-light-on-surface">
                    {selectedAppointment.reason}
                  </div>
                )}
                {selectedAppointment.notes && (
                  <p className="font-body text-body-sm text-light-on-surface-variant m-0 whitespace-pre-wrap">
                    {selectedAppointment.notes}
                  </p>
                )}
              </div>
            )}

            {incomeEnabled && (
              <div className="rounded-md border border-hairline-border bg-slate-well p-3 space-y-2">
                <div className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  {t('dashboard.clinicDoctor.financialBreakdownLabel')}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-body-sm tabular-nums">
                  <div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      {t('dashboard.clinicDoctor.plannedLabel')}
                    </div>
                    <div className="font-mono font-semibold text-light-on-surface">
                      {fmtMoney(selectedAppointment.plannedAmount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      {t('dashboard.clinicDoctor.expectedLabel')}
                    </div>
                    <div className="font-mono font-semibold text-light-on-surface">
                      {fmtMoney(
                        selectedAppointment.expectedAmount ?? selectedAppointment.plannedAmount,
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      {t('dashboard.clinicDoctor.collectedLabel')}
                    </div>
                    <div className="font-mono font-semibold text-stage-emerald-text">
                      {fmtMoney(selectedAppointment.collectedAmount ?? 0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      {t('dashboard.clinicDoctor.pendingLabel')}
                    </div>
                    <div className="font-mono font-semibold text-stage-rose-text">
                      {fmtMoney(selectedAppointment.pendingAmount ?? 0)}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </ModalShell>
    </div>
  );
};
