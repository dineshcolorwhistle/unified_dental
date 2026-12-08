import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useModule } from '../../core/context/ModuleContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { formatCurrency } from '../../core/utils/dateUtils';
import {
  clinicDashboardService,
  ClinicDashboardResponse,
  ClinicQueueFilterStatus,
  ClinicTodayQueueItem,
} from '../../services/clinicDashboardService';
import { Pagination } from '../../components/common/Pagination';
import {
  AppIcon,
  BentoCard,
  CountSummaryPill,
  EmptyState,
  IconWell,
  SegmentedTabs,
  StageBadge,
  type StageVariant,
} from '../../components/ui';

function getDoctorInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export const ClinicAdminDashboard: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, activeTimezone } = useAuth();
  const { hasClinicFeature } = useModule();
  const { error: toastError } = useToast();
  const { socket } = useNotifications();

  const [data, setData] = useState<ClinicDashboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Today's queue filters & pagination
  const [queueStatus, setQueueStatus] = useState<ClinicQueueFilterStatus>('ALL');
  const [queuePage, setQueuePage] = useState<number>(1);
  const [queueLimit, setQueueLimit] = useState<number>(10);

  const fetchDashboard = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);

      try {
        const res = await clinicDashboardService.getDashboard({
          status: queueStatus,
          page: queuePage,
          limit: queueLimit,
        });
        setData(res);
      } catch (err: any) {
        console.error('Failed to load Clinic Admin dashboard:', err);
        if (!silent) {
          toastError(err?.response?.data?.message || t('dashboard.clinicAdmin.loadFailed'));
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [queueStatus, queuePage, queueLimit, toastError, t],
  );

  useEffect(() => {
    fetchDashboard(false);
    const timer = setInterval(() => fetchDashboard(true), 30_000);
    return () => clearInterval(timer);
  }, [fetchDashboard]);

  // Real-time Socket.IO sync on clinic mutations
  useEffect(() => {
    if (!socket) return;
    const handleRealtimeSync = () => {
      fetchDashboard(true);
    };

    socket.on('clinic:dashboard_updated', handleRealtimeSync);
    socket.on('treatment_plan:updated', handleRealtimeSync);

    return () => {
      socket.off('clinic:dashboard_updated', handleRealtimeSync);
      socket.off('treatment_plan:updated', handleRealtimeSync);
    };
  }, [socket, fetchDashboard]);

  const currency =
    data?.meta?.currency ||
    (user?.activeTenant?.settings as any)?.currency ||
    'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';

  const fmtMoney = useCallback(
    (val: number | string | null | undefined) => formatCurrency(val, currency, currencyLocale),
    [currency, currencyLocale],
  );

  // Greeting in tenant business timezone
  const firstName = user?.name ? user.name.split(' ')[0] : 'Admin';
  const greetingText = useMemo(() => {
    try {
      const hourStr = new Intl.DateTimeFormat('en-US', {
        timeZone: data?.meta?.timezone || activeTimezone,
        hour: '2-digit',
        hour12: false,
      }).format(new Date());
      const hour = parseInt(hourStr, 10);
      if (hour < 12) return t('dashboard.clinicAdmin.greetingMorning', { name: firstName });
      if (hour < 18) return t('dashboard.clinicAdmin.greetingAfternoon', { name: firstName });
      return t('dashboard.clinicAdmin.greetingEvening', { name: firstName });
    } catch {
      const hour = new Date().getHours();
      if (hour < 12) return t('dashboard.clinicAdmin.greetingMorning', { name: firstName });
      if (hour < 18) return t('dashboard.clinicAdmin.greetingAfternoon', { name: firstName });
      return t('dashboard.clinicAdmin.greetingEvening', { name: firstName });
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
        <span>{t('dashboard.clinicAdmin.loading')}</span>
      </div>
    );
  }

  const pStats = data?.patientStats ?? {
    totalPatients: 0,
    activePatients: 0,
    inactivePatients: 0,
    newThisMonth: 0,
  };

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
  };

  const doctorSummary = data?.doctorSummary || [];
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

  const canPatients = hasClinicFeature('patients');
  const canAppointments = hasClinicFeature('appointments');
  const canIncome = hasClinicFeature('income');

  // Progress bar segment proportions
  const todayTotalActive = Math.max(aStats.todayAppointments, 1);
  const completedPct =
    aStats.todayAppointments > 0 ? (aStats.todayCompleted / todayTotalActive) * 100 : 0;
  const inProgressPct =
    aStats.todayAppointments > 0 ? (aStats.todayInProgress / todayTotalActive) * 100 : 0;
  const scheduledPct =
    aStats.todayAppointments > 0 ? Math.max(0, 100 - completedPct - inProgressPct) : 0;

  const finDenom = Math.max(fStats.todayExpectedAmount, 1);
  const collectedPct =
    fStats.todayExpectedAmount > 0
      ? Math.min(100, (fStats.todayCollectedAmount / finDenom) * 100)
      : 0;
  const billedDuePct =
    fStats.todayExpectedAmount > 0
      ? Math.min(100 - collectedPct, (fStats.billedPendingAmount / finDenom) * 100)
      : 0;
  const unbilledPct =
    fStats.todayExpectedAmount > 0 ? Math.max(0, 100 - collectedPct - billedDuePct) : 0;

  const isAllSettled = fStats.todayPendingAmount <= 0.009;

  const getStatusBadgeProps = (
    status: ClinicTodayQueueItem['status'],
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
    }
  };

  const handleRowAction = (item: ClinicTodayQueueItem) => {
    if (canIncome && (item.status === 'IN_PROGRESS' || item.status === 'COMPLETED')) {
      navigate(`/clinic/appointments/${item.id}/income`);
    } else if (canAppointments) {
      navigate('/clinic/appointments');
    }
  };

  return (
    <div className="flex flex-col gap-4 w-full pb-4">
      {/* 1. Unified Clinic Hero Card + Integrated 5-Metric Chair Strip */}
      <BentoCard padding="md" className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <IconWell icon="stethoscope" variant="blue" size="lg" />
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-headline text-headline-md sm:text-headline-lg text-light-on-surface leading-tight">
                  {greetingText}
                </h1>
                <StageBadge variant="blue" showDot size="md" bordered={false}>
                  {branchCode ? `${branchLabel} (${branchCode})` : branchLabel}
                </StageBadge>
                <StageBadge variant="emerald" showDot size="md" bordered={false}>
                  {t('dashboard.clinicAdmin.realtimeSyncBadge')}
                </StageBadge>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {t('dashboard.clinicAdmin.consoleSubtitle', { branch: branchLabel })}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canAppointments && (
              <button
                type="button"
                onClick={() => navigate('/clinic/appointments')}
                className="ui-btn-primary"
              >
                <AppIcon name="event_available" size="md" />
                <span>{t('nav.appointment')}</span>
              </button>
            )}
            {canPatients && (
              <button
                type="button"
                onClick={() => navigate('/clinic/patients')}
                className="ui-btn-secondary"
              >
                <AppIcon name="person" size="md" />
                <span>{t('nav.patient')}</span>
              </button>
            )}
            {canIncome && (
              <button
                type="button"
                onClick={() => navigate('/clinic/income')}
                className="ui-btn-secondary"
              >
                <AppIcon name="attach_money" size="md" />
                <span>{t('nav.income')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => fetchDashboard(true)}
              disabled={refreshing}
              aria-label={t('common.refresh')}
              title={t('common.refresh')}
              className="ui-btn-icon shrink-0"
            >
              <AppIcon
                name="refresh"
                size="lg"
                className={refreshing ? 'animate-spin' : ''}
              />
            </button>
          </div>
        </div>

        {/* Integrated 5-Metric Chair & Patient Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-4 border-t border-hairline-border">
          <div
            onClick={canPatients ? () => navigate('/clinic/patients') : undefined}
            className={`rounded-md bg-slate-well border border-hairline-border p-3.5 space-y-1.5 ${
              canPatients ? 'cursor-pointer hover:border-light-primary/40 transition-colors' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-label text-[11px] font-semibold text-light-on-surface-variant uppercase tracking-wider truncate">
                {t('dashboard.clinicAdmin.totalPatients')}
              </span>
              <StageBadge variant="emerald" bordered={false} size="sm" mono className="font-semibold">
                {t('dashboard.clinicAdmin.activeBadge', { count: pStats.activePatients })}
              </StageBadge>
            </div>
            <div className="font-display text-headline-lg text-light-on-surface tabular-nums">
              {pStats.totalPatients}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {t('dashboard.clinicAdmin.newThisMonth', { count: pStats.newThisMonth })} •{' '}
              {t('dashboard.clinicAdmin.inactiveCount', { count: pStats.inactivePatients })}
            </div>
          </div>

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
                {t('dashboard.clinicAdmin.totalAppointments')}
              </span>
              <StageBadge variant="violet" bordered={false} size="sm" className="font-semibold">
                {t('dashboard.clinicAdmin.allTimeBadge')}
              </StageBadge>
            </div>
            <div className="font-display text-headline-lg text-light-on-surface tabular-nums">
              {aStats.totalAppointments}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {t('dashboard.clinicAdmin.completedCount', { count: aStats.allCompleted })} •{' '}
              {t('dashboard.clinicAdmin.cancelledCount', { count: aStats.allCancelled })}
            </div>
          </div>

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
                {t('dashboard.clinicAdmin.todayAppointments')}
              </span>
              <StageBadge variant="blue" bordered={false} size="sm" className="font-semibold">
                {t('dashboard.clinicAdmin.todayBadge')}
              </StageBadge>
            </div>
            <div className="font-display text-headline-lg text-light-on-surface tabular-nums">
              {aStats.todayAppointments}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {t('dashboard.clinicAdmin.completionRateLabel', { rate: aStats.completionRate })} •{' '}
              {aStats.todayCancelled > 0
                ? t('dashboard.clinicAdmin.cancelledTodayCount', { count: aStats.todayCancelled })
                : t('dashboard.clinicAdmin.onSchedule')}
            </div>
          </div>

          <div className="rounded-md bg-slate-well border border-hairline-border p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="font-label text-[11px] font-semibold text-light-on-surface-variant uppercase tracking-wider truncate">
                {t('dashboard.clinicAdmin.todayCompletedAppointments')}
              </span>
              <StageBadge variant="emerald" bordered={false} size="sm" mono className="font-semibold">
                {t('dashboard.clinicAdmin.ofTodayLabel', { rate: aStats.completionRate })}
              </StageBadge>
            </div>
            <div className="font-display text-headline-lg text-light-on-surface tabular-nums">
              {aStats.todayCompleted}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {t('dashboard.clinicAdmin.ofTodayLabel', { rate: aStats.completionRate })} •{' '}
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
        </div>
      </BentoCard>

      {/* 2. Asymmetric 12-Column Clinical Workspace */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Primary Column (8 cols): Appointment Schedule + Doctor Chair Activity */}
        <div className="lg:col-span-8 space-y-4 min-w-0">
          {/* Today's Appointment Schedule */}
          <BentoCard padding="none" className="overflow-hidden">
            <div className="p-5 space-y-4 border-b border-hairline-border">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <IconWell icon="event_note" variant="blue" size="md" />
                  <div className="min-w-0">
                    <h2 className="font-headline text-headline-md text-light-on-surface leading-tight">
                      {t('dashboard.clinicAdmin.todayScheduleTitle')}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                      {t('dashboard.clinicAdmin.todayScheduleSubtitle')}
                    </p>
                  </div>
                </div>

                {canAppointments && (
                  <button
                    type="button"
                    onClick={() => navigate('/clinic/appointments')}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-md border border-stage-blue-border bg-stage-blue-bg text-stage-blue-text font-label text-label-md font-semibold hover:opacity-90 shrink-0"
                  >
                    <span>{t('nav.appointment')}</span>
                    <AppIcon name="arrow_forward" size="sm" />
                  </button>
                )}
              </div>

              <SegmentedTabs
                ariaLabel={t('dashboard.clinicAdmin.todayScheduleTitle')}
                value={queueStatus}
                onChange={(val) => {
                  setQueueStatus(val);
                  setQueuePage(1);
                }}
                items={[
                  {
                    key: 'ALL',
                    label: t('dashboard.clinicAdmin.tabAll'),
                    count: queue.counts.all,
                    countVariant: 'blue',
                  },
                  {
                    key: 'PENDING',
                    label: t('dashboard.clinicAdmin.tabPending'),
                    count: queue.counts.pending,
                    countVariant: 'amber',
                  },
                  {
                    key: 'COMPLETED',
                    label: t('dashboard.clinicAdmin.tabCompleted'),
                    count: queue.counts.completed,
                    countVariant: 'emerald',
                  },
                  {
                    key: 'CANCELLED',
                    label: t('dashboard.clinicAdmin.tabCancelled'),
                    count: queue.counts.cancelled,
                    countVariant: 'rose',
                  },
                ]}
              />
            </div>

            {queue.items.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon="inbox"
                  title={t('dashboard.clinicAdmin.noAppointmentsToday')}
                  description={t('dashboard.clinicAdmin.noAppointmentsTodayDesc')}
                />
              </div>
            ) : (
              <>
                {/* Desktop Schedule Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-hairline-border bg-bento-input/60">
                        <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.clinicAdmin.colTime')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.clinicAdmin.colPatient')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.clinicAdmin.colDoctor')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.clinicAdmin.colStatus')}
                        </th>
                        <th className="py-3 px-3 text-right font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.clinicAdmin.colExpected')}
                        </th>
                        <th className="py-3 px-3 text-right font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.clinicAdmin.colCollected')}
                        </th>
                        <th className="py-3 px-3 text-right font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.clinicAdmin.colPending')}
                        </th>
                        <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.clinicAdmin.colActions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline-border font-body text-body-md">
                      {queue.items.map((item) => {
                        const badge = getStatusBadgeProps(item.status);
                        const patientName = item.patient
                          ? `${item.patient.firstName} ${item.patient.fatherLastName || ''}`.trim()
                          : '—';
                        const canBilling =
                          canIncome &&
                          (item.status === 'IN_PROGRESS' || item.status === 'COMPLETED');

                        return (
                          <tr
                            key={item.id}
                            className="hover:bg-slate-well/60 transition-colors"
                          >
                            <td className="py-3 px-4 whitespace-nowrap">
                              <StageBadge variant="slate" mono size="sm">
                                {item.startTime} – {item.endTime}
                              </StageBadge>
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-medium text-light-on-surface">
                                {patientName}
                              </div>
                              <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                                <span className="text-light-primary font-semibold">
                                  {item.appointmentNumber}
                                </span>
                                {item.patient?.recordNumber && ` • ${item.patient.recordNumber}`}
                              </div>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{
                                    backgroundColor: item.doctor?.colorCode || '#2464EC',
                                  }}
                                />
                                <span className="font-medium text-light-on-surface">
                                  Dr. {item.doctor?.name || '—'}
                                </span>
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
                            <td className="py-3 px-3 text-right font-mono text-mono-md font-semibold text-light-on-surface tabular-nums whitespace-nowrap">
                              {fmtMoney(item.expectedAmount)}
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-mono-md font-semibold text-stage-emerald-text tabular-nums whitespace-nowrap">
                              {fmtMoney(item.collectedAmount)}
                            </td>
                            <td
                              className={`py-3 px-3 text-right font-mono text-mono-md font-semibold tabular-nums whitespace-nowrap ${
                                item.pendingAmount > 0
                                  ? 'text-stage-rose-text'
                                  : 'text-stage-emerald-text'
                              }`}
                            >
                              {fmtMoney(item.pendingAmount)}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {(canBilling || canAppointments) && (
                                <button
                                  type="button"
                                  onClick={() => handleRowAction(item)}
                                  className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-md border font-label text-label-md font-semibold transition-colors ${
                                    canBilling
                                      ? 'border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text hover:opacity-90'
                                      : 'border-hairline-border bg-slate-well text-light-on-surface hover:bg-light-primary-container'
                                  }`}
                                >
                                  <AppIcon
                                    name={canBilling ? 'credit_card' : 'calendar_today'}
                                    size="xs"
                                  />
                                  <span>
                                    {canBilling
                                      ? t('dashboard.clinicAdmin.manageBilling')
                                      : t('dashboard.clinicAdmin.viewSchedule')}
                                  </span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked Cards (< md) */}
                <div className="md:hidden divide-y divide-hairline-border">
                  {queue.items.map((item) => {
                    const badge = getStatusBadgeProps(item.status);
                    const patientName = item.patient
                      ? `${item.patient.firstName} ${item.patient.fatherLastName || ''}`.trim()
                      : '—';
                    const canBilling =
                      canIncome &&
                      (item.status === 'IN_PROGRESS' || item.status === 'COMPLETED');

                    return (
                      <div key={item.id} className="p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <StageBadge variant="slate" mono size="sm">
                            {item.startTime} – {item.endTime}
                          </StageBadge>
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
                          <div className="flex items-center gap-1.5 text-body-sm text-light-on-surface mt-1">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: item.doctor?.colorCode || '#2464EC' }}
                            />
                            <span>Dr. {item.doctor?.name || '—'}</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 rounded-md border border-hairline-border bg-slate-well p-2.5 text-body-sm">
                          <div>
                            <div className="text-[10px] font-label text-light-on-surface-variant uppercase">
                              {t('dashboard.clinicAdmin.colExpected')}
                            </div>
                            <div className="font-mono font-semibold text-light-on-surface tabular-nums">
                              {fmtMoney(item.expectedAmount)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-label text-light-on-surface-variant uppercase">
                              {t('dashboard.clinicAdmin.colCollected')}
                            </div>
                            <div className="font-mono font-semibold text-stage-emerald-text tabular-nums">
                              {fmtMoney(item.collectedAmount)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-label text-light-on-surface-variant uppercase">
                              {t('dashboard.clinicAdmin.colPending')}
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

                        {(canBilling || canAppointments) && (
                          <button
                            type="button"
                            onClick={() => handleRowAction(item)}
                            className={`w-full min-h-[42px] px-3 py-2 rounded-md border font-label text-label-md font-semibold flex items-center justify-center gap-1.5 ${
                              canBilling
                                ? 'border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text'
                                : 'border-hairline-border bg-slate-well text-light-on-surface'
                            }`}
                          >
                            <AppIcon
                              name={canBilling ? 'credit_card' : 'calendar_today'}
                              size="sm"
                            />
                            <span>
                              {canBilling
                                ? t('dashboard.clinicAdmin.manageBilling')
                                : t('dashboard.clinicAdmin.viewSchedule')}
                            </span>
                          </button>
                        )}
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

          {/* Today's Doctor Activity */}
          <BentoCard padding="md" className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <IconWell icon="medical_information" variant="violet" size="md" />
                <div className="min-w-0">
                  <h2 className="font-headline text-headline-md text-light-on-surface leading-tight">
                    {t('dashboard.clinicAdmin.doctorActivityTitle')}
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {t('dashboard.clinicAdmin.doctorActivitySubtitle')}
                  </p>
                </div>
              </div>

              <CountSummaryPill
                icon="stethoscope"
                variant="violet"
                label={t('dashboard.clinicAdmin.activeChairsLabel', 'Active Chairs')}
                count={doctorSummary.length}
              />
            </div>

            {doctorSummary.length === 0 ? (
              <div className="rounded-md border border-dashed border-hairline-border bg-slate-well py-6 px-4 text-center font-body text-body-sm text-light-on-surface-variant">
                {t('dashboard.clinicAdmin.noDoctorActivity')}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {doctorSummary.map((doc) => {
                  const docPct =
                    doc.totalToday > 0 ? Math.round((doc.completed / doc.totalToday) * 100) : 0;
                  const docColor = doc.colorCode || '#2464EC';

                  return (
                    <article
                      key={doc.doctorId}
                      className="rounded-md border border-hairline-border bg-slate-well p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className="w-8 h-8 rounded-md text-white flex items-center justify-center font-headline text-label-sm font-bold shrink-0"
                            style={{ backgroundColor: docColor }}
                          >
                            {getDoctorInitials(doc.doctorName)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-label text-label-lg font-semibold text-light-on-surface truncate">
                              Dr. {doc.doctorName}
                            </div>
                            <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                              {t('dashboard.clinicAdmin.aptsCount', {
                                completed: doc.completed,
                                total: doc.totalToday,
                              })}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-mono text-mono-md font-semibold text-stage-emerald-text tabular-nums">
                            {fmtMoney(doc.collectedAmount)}
                          </div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                            / {fmtMoney(doc.expectedAmount)}
                          </div>
                        </div>
                      </div>

                      <div className="w-full h-1.5 rounded-full bg-hairline-border overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${docPct}%`, backgroundColor: docColor }}
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </BentoCard>
        </div>

        {/* Right Financial & Progress Rail (4 cols) */}
        <div className="lg:col-span-4 space-y-4 min-w-0">
          {/* Card 1: Financial Overview Ledger */}
          <BentoCard padding="md" className="space-y-4">
            <div className="flex items-center gap-2.5">
              <IconWell icon="attach_money" variant="emerald" size="md" />
              <div className="min-w-0">
                <h2 className="font-headline text-headline-md text-light-on-surface leading-tight">
                  {t('dashboard.clinicAdmin.financialOverviewTitle')}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {t('dashboard.clinicAdmin.todayBadge')}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {/* Expected Amount */}
              <div className="rounded-md border border-stage-blue-border bg-stage-blue-bg p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
                    {t('dashboard.clinicAdmin.expectedAmount')}
                  </span>
                  <AppIcon name="trending_up" size="sm" className="text-stage-blue-text" />
                </div>
                <div className="font-mono text-headline-md font-bold text-light-on-surface tabular-nums">
                  {fmtMoney(fStats.todayExpectedAmount)}
                </div>
                <div className="flex items-center justify-between gap-2 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  <span>
                    {t('dashboard.clinicAdmin.plannedShort')}: {fmtMoney(fStats.plannedExpectedTotal)}
                  </span>
                  <span className="font-semibold text-stage-blue-text">
                    {t('dashboard.clinicAdmin.billedShort')}: {fmtMoney(fStats.actualBilledTotal)}
                  </span>
                </div>
              </div>

              {/* Collected Amount */}
              <div className="rounded-md border border-stage-emerald-border bg-stage-emerald-bg p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
                    {t('dashboard.clinicAdmin.collectedAmount')}
                  </span>
                  <StageBadge variant="emerald" size="sm" mono className="font-semibold">
                    {t('dashboard.clinicAdmin.collectedPctLabel', { rate: fStats.collectionRate })}
                  </StageBadge>
                </div>
                <div className="font-mono text-headline-md font-bold text-stage-emerald-text tabular-nums">
                  {fmtMoney(fStats.todayCollectedAmount)}
                </div>
                <div className="flex items-center justify-between gap-2 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  <span>
                    {t('dashboard.clinicAdmin.directShort')}: {fmtMoney(fStats.directCollected)}
                  </span>
                  <span className="font-semibold text-stage-emerald-text">
                    {t('dashboard.clinicAdmin.advanceShort')}: {fmtMoney(fStats.advanceCollected)}
                  </span>
                </div>
              </div>

              {/* Pending Amount */}
              <div className="rounded-md border border-hairline-border bg-slate-well p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm font-semibold text-light-on-surface-variant uppercase tracking-wider">
                    {t('dashboard.clinicAdmin.pendingAmount')}
                  </span>
                  <StageBadge
                    variant={isAllSettled ? 'emerald' : 'rose'}
                    bordered={false}
                    size="sm"
                    className="font-semibold"
                  >
                    {isAllSettled
                      ? t('dashboard.clinicAdmin.allSettledBadge')
                      : t('dashboard.clinicAdmin.pendingDueBadge')}
                  </StageBadge>
                </div>
                <div
                  className={`font-mono text-headline-md font-bold tabular-nums ${
                    isAllSettled ? 'text-stage-emerald-text' : 'text-stage-rose-text'
                  }`}
                >
                  {fmtMoney(fStats.todayPendingAmount)}
                </div>
                <div className="flex items-center justify-between gap-2 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  <span>
                    {t('dashboard.clinicAdmin.billedDueShort')}: {fmtMoney(fStats.billedPendingAmount)}
                  </span>
                  <span>
                    {t('dashboard.clinicAdmin.unbilledShort')}: {fmtMoney(fStats.unbilledPendingAmount)}
                  </span>
                </div>
              </div>
            </div>
          </BentoCard>

          {/* Card 2: Progress & Collection Pulse (Standalone Non-Finance Progress Indicators) */}
          <BentoCard padding="md" className="space-y-4">
            <div>
              <h2 className="font-headline text-headline-md text-light-on-surface">
                {t('dashboard.clinicAdmin.progressPulseTitle')}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {t('dashboard.clinicAdmin.progressPulseSubtitle')}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-md border border-hairline-border bg-slate-well p-3">
                <div className="font-label text-label-sm text-light-on-surface-variant">
                  {t('dashboard.clinicAdmin.completionShort')}
                </div>
                <div className="font-headline text-headline-md text-stage-emerald-text tabular-nums mt-1">
                  {aStats.completionRate}%
                </div>
              </div>
              <div className="rounded-md border border-hairline-border bg-slate-well p-3">
                <div className="font-label text-label-sm text-light-on-surface-variant">
                  {t('dashboard.clinicAdmin.collectionShort')}
                </div>
                <div className="font-headline text-headline-md text-stage-blue-text tabular-nums mt-1">
                  {fStats.collectionRate}%
                </div>
              </div>
            </div>

            {/* Segmented Bar 1: Appointment Completion */}
            <div className="space-y-2 pt-1 font-body text-body-sm">
              <div className="flex items-center justify-between">
                <span className="font-medium text-light-on-surface">
                  {t('dashboard.clinicAdmin.appointmentCompletionTitle')}
                </span>
                <span className="font-mono text-light-on-surface-variant tabular-nums">
                  {aStats.todayCompleted} / {aStats.todayAppointments}
                </span>
              </div>

              <div className="w-full h-2.5 rounded-full bg-slate-well border border-hairline-border overflow-hidden flex">
                <div className="h-full bg-success transition-all duration-300" style={{ width: `${completedPct}%` }} />
                <div className="h-full bg-warning transition-all duration-300" style={{ width: `${inProgressPct}%` }} />
                <div className="h-full bg-light-primary transition-all duration-300" style={{ width: `${scheduledPct}%` }} />
              </div>

              <div className="flex flex-wrap items-center gap-3 text-light-on-surface-variant tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-success shrink-0" />
                  {t('dashboard.clinicAdmin.completedShort')} ({aStats.todayCompleted})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-warning shrink-0" />
                  {t('dashboard.clinicAdmin.inProgressShort')} ({aStats.todayInProgress})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-light-primary shrink-0" />
                  {t('dashboard.clinicAdmin.scheduledShort')} ({aStats.todayScheduled})
                </span>
              </div>
            </div>

            {/* Segmented Bar 2: Revenue Collection */}
            <div className="space-y-2 pt-3 border-t border-hairline-border font-body text-body-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-light-on-surface">
                  {t('dashboard.clinicAdmin.revenueCollectionTitle')}
                </span>
                <span className="font-mono text-light-on-surface-variant tabular-nums">
                  {fmtMoney(fStats.todayCollectedAmount)} / {fmtMoney(fStats.todayExpectedAmount)}
                </span>
              </div>

              <div className="w-full h-2.5 rounded-full bg-slate-well border border-hairline-border overflow-hidden flex">
                <div className="h-full bg-success transition-all duration-300" style={{ width: `${collectedPct}%` }} />
                <div className="h-full bg-light-error transition-all duration-300" style={{ width: `${billedDuePct}%` }} />
                <div className="h-full bg-warning transition-all duration-300" style={{ width: `${unbilledPct}%` }} />
              </div>

              <div className="flex flex-wrap items-center gap-3 text-light-on-surface-variant">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-success shrink-0" />
                  {t('dashboard.clinicAdmin.collectedShort')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-light-error shrink-0" />
                  {t('dashboard.clinicAdmin.billedDueShort')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-warning shrink-0" />
                  {t('dashboard.clinicAdmin.unbilledShort')}
                </span>
              </div>
            </div>
          </BentoCard>
        </div>
      </section>
    </div>
  );
};
