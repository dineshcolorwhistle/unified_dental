import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Building2,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  DollarSign,
  Inbox,
  RefreshCw,
  Stethoscope,
  TrendingUp,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../core/context/AuthContext';
import { useModule } from '../../core/context/ModuleContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { formatCurrency, formatDate } from '../../core/utils/dateUtils';
import {
  clinicDashboardService,
  ClinicDashboardResponse,
  ClinicQueueFilterStatus,
  ClinicTodayQueueItem,
} from '../../services/clinicDashboardService';
import { MiniProgressRing } from '../../components/finance/KpiStatCard';
import { Pagination } from '../../components/common/Pagination';
import { Tooltip } from '../../components/common/Tooltip';

const QUEUE_STATUS_META: Record<
  ClinicTodayQueueItem['status'],
  { bg: string; color: string; border: string; dot: string }
> = {
  SCHEDULED: {
    bg: 'rgba(2, 132, 199, 0.12)',
    color: '#0284c7',
    border: 'rgba(2, 132, 199, 0.28)',
    dot: '#0284c7',
  },
  IN_PROGRESS: {
    bg: 'rgba(245, 158, 11, 0.14)',
    color: '#d97706',
    border: 'rgba(245, 158, 11, 0.32)',
    dot: '#f59e0b',
  },
  COMPLETED: {
    bg: 'rgba(16, 185, 129, 0.12)',
    color: '#059669',
    border: 'rgba(16, 185, 129, 0.28)',
    dot: '#10b981',
  },
  CANCELLED: {
    bg: 'rgba(244, 63, 94, 0.12)',
    color: '#e11d48',
    border: 'rgba(244, 63, 94, 0.28)',
    dot: '#f43f5e',
  },
};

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

  // Responsive viewport check (< 768px)
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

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
          toastError(
            err?.response?.data?.message || t('dashboard.clinicAdmin.loadFailed'),
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [queueStatus, queuePage, queueLimit, toastError, t],
  );

  useEffect(() => {
    fetchDashboard();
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
    (val: number | string | null | undefined) =>
      formatCurrency(val, currency, currencyLocale),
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
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '340px',
          gap: '12px',
          color: 'var(--text-muted)',
        }}
      >
        <RefreshCw
          size={28}
          style={{ color: 'var(--primary-600)', animation: 'spin 1s linear infinite' }}
        />
        <span style={{ fontSize: '14px', fontWeight: 600 }}>
          {t('dashboard.clinicAdmin.loading')}
        </span>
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

  const statCards = [
    {
      key: 'totalPatients',
      label: t('dashboard.clinicAdmin.totalPatients'),
      value: pStats.totalPatients,
      accent: '#0d9488',
      glowBg: 'rgba(13, 148, 136, 0.09)',
      icon: <Users size={18} />,
      iconBg: 'rgba(13, 148, 136, 0.14)',
      iconColor: '#0d9488',
      pillText: t('dashboard.clinicAdmin.activeBadge', { count: pStats.activePatients }),
      pillBg: 'rgba(13, 148, 136, 0.12)',
      pillColor: '#0f766e',
      footerLeft: t('dashboard.clinicAdmin.newThisMonth', { count: pStats.newThisMonth }),
      footerRight: t('dashboard.clinicAdmin.inactiveCount', { count: pStats.inactivePatients }),
      onClick: canPatients ? () => navigate('/clinic/patients') : undefined,
    },
    {
      key: 'totalAppointments',
      label: t('dashboard.clinicAdmin.totalAppointments'),
      value: aStats.totalAppointments,
      accent: '#4f46e5',
      glowBg: 'rgba(79, 70, 229, 0.08)',
      icon: <Calendar size={18} />,
      iconBg: 'rgba(79, 70, 229, 0.13)',
      iconColor: '#4f46e5',
      pillText: t('dashboard.clinicAdmin.allTimeBadge'),
      pillBg: 'rgba(79, 70, 229, 0.12)',
      pillColor: '#4f46e5',
      footerLeft: t('dashboard.clinicAdmin.completedCount', { count: aStats.allCompleted }),
      footerRight: t('dashboard.clinicAdmin.cancelledCount', { count: aStats.allCancelled }),
      onClick: canAppointments ? () => navigate('/clinic/appointments') : undefined,
    },
    {
      key: 'todayAppointments',
      label: t('dashboard.clinicAdmin.todayAppointments'),
      value: aStats.todayAppointments,
      accent: '#0284c7',
      glowBg: 'rgba(2, 132, 199, 0.08)',
      icon: <CalendarCheck size={18} />,
      iconBg: 'rgba(2, 132, 199, 0.13)',
      iconColor: '#0284c7',
      pillText: t('dashboard.clinicAdmin.todayBadge'),
      pillBg: 'rgba(2, 132, 199, 0.12)',
      pillColor: '#0284c7',
      footerLeft: t('dashboard.clinicAdmin.completionRateLabel', {
        rate: aStats.completionRate,
      }),
      footerRight:
        aStats.todayCancelled > 0
          ? t('dashboard.clinicAdmin.cancelledTodayCount', {
              count: aStats.todayCancelled,
            })
          : t('dashboard.clinicAdmin.onSchedule'),
      onClick: canAppointments ? () => navigate('/clinic/appointments') : undefined,
    },
    {
      key: 'todayCompleted',
      label: t('dashboard.clinicAdmin.todayCompletedAppointments'),
      value: aStats.todayCompleted,
      accent: '#059669',
      glowBg: 'rgba(16, 185, 129, 0.09)',
      icon: <CheckCircle2 size={18} />,
      iconBg: 'rgba(16, 185, 129, 0.14)',
      iconColor: '#059669',
      pillText: t('dashboard.clinicAdmin.doneBadge'),
      pillBg: 'rgba(16, 185, 129, 0.13)',
      pillColor: '#059669',
      ringPercentage: aStats.completionRate,
      footerLeft: t('dashboard.clinicAdmin.ofTodayLabel', {
        rate: aStats.completionRate,
      }),
      footerRight: t('dashboard.clinicAdmin.completedProgressLabel'),
    },
    {
      key: 'todayPending',
      label: t('dashboard.clinicAdmin.todayPendingAppointments'),
      value: aStats.todayPending,
      accent: '#d97706',
      glowBg: 'rgba(245, 158, 11, 0.09)',
      icon: <Clock size={18} />,
      iconBg: 'rgba(245, 158, 11, 0.14)',
      iconColor: '#d97706',
      pillText: t('dashboard.clinicAdmin.remainingBadge'),
      pillBg: 'rgba(245, 158, 11, 0.13)',
      pillColor: '#d97706',
      footerLeft: t('dashboard.clinicAdmin.scheduledCount', {
        count: aStats.todayScheduled,
      }),
      footerRight: t('dashboard.clinicAdmin.inProgressCount', {
        count: aStats.todayInProgress,
      }),
    },
  ];

  // Progress bar segment proportions for Today's Appointment Completion
  const todayTotalActive = Math.max(aStats.todayAppointments, 1);
  const completedPct =
    aStats.todayAppointments > 0
      ? (aStats.todayCompleted / todayTotalActive) * 100
      : 0;
  const inProgressPct =
    aStats.todayAppointments > 0
      ? (aStats.todayInProgress / todayTotalActive) * 100
      : 0;
  const scheduledPct =
    aStats.todayAppointments > 0
      ? Math.max(0, 100 - completedPct - inProgressPct)
      : 0;

  // Financial proportions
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
    fStats.todayExpectedAmount > 0
      ? Math.max(0, 100 - collectedPct - billedDuePct)
      : 0;

  const directSharePct =
    fStats.todayCollectedAmount > 0
      ? (fStats.directCollected / fStats.todayCollectedAmount) * 100
      : 0;
  const billedPendingSharePct =
    fStats.todayPendingAmount > 0
      ? (fStats.billedPendingAmount / fStats.todayPendingAmount) * 100
      : 0;
  const billedVsExpectedPct =
    fStats.todayExpectedAmount > 0
      ? Math.min(100, (fStats.actualBilledTotal / fStats.todayExpectedAmount) * 100)
      : 0;

  const isAllSettled = fStats.todayPendingAmount <= 0.009;

  const getStatusLabel = (status: ClinicTodayQueueItem['status']) => {
    switch (status) {
      case 'SCHEDULED':
        return t('dashboard.clinicAdmin.statusScheduled');
      case 'IN_PROGRESS':
        return t('dashboard.clinicAdmin.statusInProgress');
      case 'COMPLETED':
        return t('dashboard.clinicAdmin.statusCompleted');
      case 'CANCELLED':
        return t('dashboard.clinicAdmin.statusCancelled');
    }
  };

  const queueTabs: Array<{
    key: ClinicQueueFilterStatus;
    label: string;
    count: number;
  }> = [
    { key: 'ALL', label: t('dashboard.clinicAdmin.tabAll'), count: queue.counts.all },
    {
      key: 'PENDING',
      label: t('dashboard.clinicAdmin.tabPending'),
      count: queue.counts.pending,
    },
    {
      key: 'COMPLETED',
      label: t('dashboard.clinicAdmin.tabCompleted'),
      count: queue.counts.completed,
    },
    {
      key: 'CANCELLED',
      label: t('dashboard.clinicAdmin.tabCancelled'),
      count: queue.counts.cancelled,
    },
  ];

  const handleRowAction = (item: ClinicTodayQueueItem) => {
    if (
      canIncome &&
      (item.status === 'IN_PROGRESS' || item.status === 'COMPLETED')
    ) {
      navigate(`/clinic/appointments/${item.id}/income`);
    } else if (canAppointments) {
      navigate('/clinic/appointments');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
      {/* ─── 1. HERO HEADER BANNER ──────────────────────────────────────────── */}
      <div
        className="clinic-hero-banner"
        style={{
          position: 'relative',
          overflow: 'hidden',
          borderRadius: '18px',
          padding: '22px 26px',
          background:
            'linear-gradient(135deg, rgba(13, 148, 136, 0.11) 0%, rgba(2, 132, 199, 0.06) 48%, var(--bg-card) 100%)',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '18px',
        }}
      >
        {/* Ambient decorative glow */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: '-60px',
            right: '-40px',
            width: '220px',
            height: '220px',
            borderRadius: '50%',
            background:
              'radial-gradient(circle, rgba(20, 184, 166, 0.16) 0%, rgba(20, 184, 166, 0) 70%)',
            pointerEvents: 'none',
          }}
        />

        <div style={{ minWidth: 0, flex: '1 1 320px', position: 'relative', zIndex: 1 }}>
          {/* Meta Pills Row */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
              marginBottom: '10px',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 11px',
                borderRadius: '999px',
                backgroundColor: 'var(--badge-primary-bg)',
                color: 'var(--badge-primary-text)',
                fontSize: '11.5px',
                fontWeight: 700,
                border: '1px solid rgba(13, 148, 136, 0.22)',
              }}
            >
              <Building2 size={12} />
              <span>
                {branchLabel}
                {branchCode ? ` (${branchCode})` : ''}
              </span>
            </span>

            {data?.meta?.todayDate && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 11px',
                  borderRadius: '999px',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-main)',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  border: '1px solid var(--border-color)',
                }}
              >
                <Calendar size={12} style={{ color: 'var(--primary-600)' }} />
                <span>{formatDate(data.meta.todayDate, { format: 'long' })}</span>
              </span>
            )}

            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 11px',
                borderRadius: '999px',
                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                color: '#059669',
                fontSize: '11.5px',
                fontWeight: 700,
                border: '1px solid rgba(16, 185, 129, 0.25)',
              }}
            >
              <span
                style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  backgroundColor: '#10b981',
                  boxShadow: '0 0 0 3px rgba(16, 185, 129, 0.22)',
                }}
              />
              <span>{t('dashboard.clinicAdmin.realtimeMonitoring')}</span>
            </span>
          </div>

          {/* Greeting Title */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '13px',
                background: 'linear-gradient(135deg, #0d9488, #0f766e)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 6px 16px rgba(13, 148, 136, 0.28)',
                flexShrink: 0,
              }}
            >
              <Stethoscope size={22} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h1
                className="text-xl sm:text-2xl"
                style={{
                  margin: 0,
                  fontWeight: 800,
                  color: 'var(--text-heading)',
                  letterSpacing: '-0.02em',
                  lineHeight: 1.2,
                }}
              >
                {greetingText}
              </h1>
              <p
                className="text-xs sm:text-sm"
                style={{
                  margin: '4px 0 0',
                  color: 'var(--text-muted)',
                  fontWeight: 500,
                }}
              >
                {t('dashboard.clinicAdmin.clinicConsole')} • {branchLabel}
              </p>
            </div>
          </div>
        </div>

        {/* Hero Action Buttons */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap',
            position: 'relative',
            zIndex: 1,
          }}
        >
          {canAppointments && (
            <button
              type="button"
              onClick={() => navigate('/clinic/appointments')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                minHeight: '42px',
                padding: '9px 16px',
                borderRadius: '11px',
                background: 'linear-gradient(135deg, #0d9488, #0f766e)',
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: 700,
                boxShadow: '0 4px 12px rgba(13, 148, 136, 0.25)',
                cursor: 'pointer',
              }}
            >
              <CalendarCheck size={16} />
              <span>{t('dashboard.clinicAdmin.appointmentsBtn')}</span>
            </button>
          )}

          {canPatients && (
            <button
              type="button"
              onClick={() => navigate('/clinic/patients')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                minHeight: '42px',
                padding: '9px 14px',
                borderRadius: '11px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-heading)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <UserRound size={15} style={{ color: 'var(--primary-600)' }} />
              <span>{t('dashboard.clinicAdmin.patientsBtn')}</span>
            </button>
          )}

          {canIncome && (
            <button
              type="button"
              onClick={() => navigate('/clinic/income')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                minHeight: '42px',
                padding: '9px 14px',
                borderRadius: '11px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-heading)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <DollarSign size={15} style={{ color: '#059669' }} />
              <span>{t('dashboard.clinicAdmin.incomeBtn')}</span>
            </button>
          )}

          <Tooltip content={t('common.refresh')}>
            <button
              type="button"
              onClick={() => fetchDashboard(true)}
              disabled={refreshing}
              aria-label={t('common.refresh')}
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '11px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-heading)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: refreshing ? 'wait' : 'pointer',
                flexShrink: 0,
              }}
            >
              <RefreshCw
                size={16}
                style={{
                  animation: refreshing ? 'spin 0.9s linear infinite' : undefined,
                }}
              />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* ─── 2. SECTION 1: PATIENT & APPOINTMENT STATISTICS (5 CARDS) ───────── */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '9px',
                backgroundColor: 'var(--badge-primary-bg)',
                color: 'var(--primary-600)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Activity size={16} />
            </div>
            <div>
              <h2
                className="text-base sm:text-lg"
                style={{ margin: 0, fontWeight: 800, color: 'var(--text-heading)' }}
              >
                {t('dashboard.clinicAdmin.patientAppointmentSection')}
              </h2>
              <p className="text-xs" style={{ margin: '1px 0 0', color: 'var(--text-muted)' }}>
                {t('dashboard.clinicAdmin.patientAppointmentSubtitle')}
              </p>
            </div>
          </div>
        </div>

        <div className="clinic-kpi-5">
          {statCards.map((card) => (
            <div
              key={card.key}
              className="clinic-stat-card"
              onClick={card.onClick}
              role={card.onClick ? 'button' : undefined}
              tabIndex={card.onClick ? 0 : undefined}
              onKeyDown={
                card.onClick
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        card.onClick?.();
                      }
                    }
                  : undefined
              }
              style={{
                position: 'relative',
                overflow: 'hidden',
                borderRadius: '16px',
                padding: '18px 18px 15px',
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                boxShadow: 'var(--shadow-sm)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '12px',
                cursor: card.onClick ? 'pointer' : 'default',
                minWidth: 0,
              }}
            >
              {/* Top Accent Bar */}
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  height: '3px',
                  background: card.accent,
                }}
              />
              {/* Soft Corner Glow */}
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: '-24px',
                  right: '-24px',
                  width: '96px',
                  height: '96px',
                  borderRadius: '50%',
                  background: `radial-gradient(circle, ${card.glowBg} 0%, transparent 72%)`,
                  pointerEvents: 'none',
                }}
              />

              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      color: 'var(--text-muted)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      lineHeight: 1.35,
                    }}
                  >
                    {card.label}
                  </span>
                  <div
                    style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '10px',
                      backgroundColor: card.iconBg,
                      color: card.iconColor,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {card.icon}
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    marginTop: '12px',
                  }}
                >
                  <span
                    style={{
                      fontSize: '30px',
                      fontWeight: 800,
                      color: 'var(--text-heading)',
                      lineHeight: 1.05,
                      fontVariantNumeric: 'tabular-nums',
                      fontFamily: 'var(--font-heading)',
                    }}
                  >
                    {card.value}
                  </span>

                  {card.ringPercentage !== undefined ? (
                    <MiniProgressRing
                      percentage={card.ringPercentage}
                      color={card.accent}
                    />
                  ) : (
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '3px 9px',
                        borderRadius: '999px',
                        backgroundColor: card.pillBg,
                        color: card.pillColor,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {card.pillText}
                    </span>
                  )}
                </div>
              </div>

              <div
                style={{
                  paddingTop: '10px',
                  borderTop: '1px dashed var(--border-color)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '6px',
                  fontSize: '11.5px',
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                  {card.footerLeft}
                </span>
                <span style={{ color: 'var(--text-heading)', fontWeight: 700 }}>
                  {card.footerRight}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ─── 3. SECTION 2: FINANCIAL OVERVIEW — TODAY'S APPOINTMENTS ─────────── */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '30px',
                height: '30px',
                borderRadius: '9px',
                backgroundColor: 'rgba(16, 185, 129, 0.14)',
                color: '#059669',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <DollarSign size={16} />
            </div>
            <div>
              <h2
                className="text-base sm:text-lg"
                style={{ margin: 0, fontWeight: 800, color: 'var(--text-heading)' }}
              >
                {t('dashboard.clinicAdmin.financialOverviewSection')}
              </h2>
              <p className="text-xs" style={{ margin: '1px 0 0', color: 'var(--text-muted)' }}>
                {t('dashboard.clinicAdmin.financialOverviewSubtitle')}
              </p>
            </div>
          </div>
        </div>

        <div className="clinic-kpi-3">
          {/* Card 1: Today's Expected Amount */}
          <div
            className="clinic-stat-card"
            style={{
              position: 'relative',
              overflow: 'hidden',
              borderRadius: '16px',
              padding: '20px 22px 16px',
              background:
                'linear-gradient(145deg, rgba(37, 99, 235, 0.08) 0%, var(--bg-card) 60%)',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              borderLeft: '4px solid #2563eb',
              boxShadow: 'var(--shadow-sm)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '14px',
              minWidth: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
              <div>
                <span
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 800,
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  {t('dashboard.clinicAdmin.todayExpectedAmount')}
                </span>
                <div
                  style={{
                    fontSize: 'clamp(22px, 2.2vw, 28px)',
                    fontWeight: 800,
                    color: 'var(--text-heading)',
                    marginTop: '8px',
                    lineHeight: 1.1,
                    fontVariantNumeric: 'tabular-nums',
                    fontFamily: 'var(--font-heading)',
                  }}
                >
                  {fmtMoney(fStats.todayExpectedAmount)}
                </div>
              </div>

              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '11px',
                  backgroundColor: 'rgba(37, 99, 235, 0.13)',
                  color: '#2563eb',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <TrendingUp size={20} />
              </div>
            </div>

            <div>
              {/* Mini comparison bar: Billed vs Expected */}
              <div
                style={{
                  width: '100%',
                  height: '6px',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(37, 99, 235, 0.14)',
                  overflow: 'hidden',
                  marginBottom: '10px',
                }}
              >
                <div
                  style={{
                    width: `${billedVsExpectedPct}%`,
                    height: '100%',
                    borderRadius: '999px',
                    background: 'linear-gradient(90deg, #3b82f6, #2563eb)',
                    transition: 'width 0.4s ease',
                  }}
                />
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  fontSize: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                  {t('dashboard.clinicAdmin.plannedBaseline', {
                    amount: fmtMoney(fStats.plannedExpectedTotal),
                  })}
                </span>
                <span style={{ color: '#2563eb', fontWeight: 700 }}>
                  {t('dashboard.clinicAdmin.actualBilled', {
                    amount: fmtMoney(fStats.actualBilledTotal),
                  })}
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: Today's Collected Amount */}
          <div
            className="clinic-stat-card"
            onClick={canIncome ? () => navigate('/clinic/income') : undefined}
            role={canIncome ? 'button' : undefined}
            tabIndex={canIncome ? 0 : undefined}
            onKeyDown={
              canIncome
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      navigate('/clinic/income');
                    }
                  }
                : undefined
            }
            style={{
              position: 'relative',
              overflow: 'hidden',
              borderRadius: '16px',
              padding: '20px 22px 16px',
              background:
                'linear-gradient(145deg, rgba(16, 185, 129, 0.09) 0%, var(--bg-card) 60%)',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              borderLeft: '4px solid #059669',
              boxShadow: 'var(--shadow-sm)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '14px',
              cursor: canIncome ? 'pointer' : 'default',
              minWidth: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
              <div>
                <span
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 800,
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  {t('dashboard.clinicAdmin.todayCollectedAmount')}
                </span>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    marginTop: '8px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    style={{
                      fontSize: 'clamp(22px, 2.2vw, 28px)',
                      fontWeight: 800,
                      color: '#059669',
                      lineHeight: 1.1,
                      fontVariantNumeric: 'tabular-nums',
                      fontFamily: 'var(--font-heading)',
                    }}
                  >
                    {fmtMoney(fStats.todayCollectedAmount)}
                  </span>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      backgroundColor: 'rgba(16, 185, 129, 0.14)',
                      color: '#059669',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {t('dashboard.clinicAdmin.collectedBadge', {
                      rate: fStats.collectionRate,
                    })}
                  </span>
                </div>
              </div>

              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '11px',
                  backgroundColor: 'rgba(16, 185, 129, 0.14)',
                  color: '#059669',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Wallet size={20} />
              </div>
            </div>

            <div>
              {/* Direct vs Advance split bar */}
              <div
                style={{
                  width: '100%',
                  height: '6px',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(16, 185, 129, 0.14)',
                  overflow: 'hidden',
                  display: 'flex',
                  marginBottom: '10px',
                }}
              >
                <div
                  style={{
                    width: `${directSharePct}%`,
                    height: '100%',
                    backgroundColor: '#059669',
                    transition: 'width 0.4s ease',
                  }}
                />
                <div
                  style={{
                    width: `${Math.max(0, 100 - directSharePct)}%`,
                    height: '100%',
                    backgroundColor: '#2dd4bf',
                    transition: 'width 0.4s ease',
                  }}
                />
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  fontSize: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                  {t('dashboard.clinicAdmin.directPayments', {
                    amount: fmtMoney(fStats.directCollected),
                  })}
                </span>
                <span style={{ color: '#0f766e', fontWeight: 700 }}>
                  {t('dashboard.clinicAdmin.advanceUsed', {
                    amount: fmtMoney(fStats.advanceCollected),
                  })}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Today's Pending Amount */}
          <div
            className="clinic-stat-card"
            style={{
              position: 'relative',
              overflow: 'hidden',
              borderRadius: '16px',
              padding: '20px 22px 16px',
              background: isAllSettled
                ? 'linear-gradient(145deg, rgba(16, 185, 129, 0.07) 0%, var(--bg-card) 60%)'
                : 'linear-gradient(145deg, rgba(244, 63, 94, 0.08) 0%, var(--bg-card) 60%)',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              borderLeft: `4px solid ${isAllSettled ? '#10b981' : '#e11d48'}`,
              boxShadow: 'var(--shadow-sm)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '14px',
              minWidth: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
              <div>
                <span
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 800,
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  {t('dashboard.clinicAdmin.todayPendingAmount')}
                </span>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    marginTop: '8px',
                    flexWrap: 'wrap',
                  }}
                >
                  <span
                    style={{
                      fontSize: 'clamp(22px, 2.2vw, 28px)',
                      fontWeight: 800,
                      color: isAllSettled ? '#059669' : '#e11d48',
                      lineHeight: 1.1,
                      fontVariantNumeric: 'tabular-nums',
                      fontFamily: 'var(--font-heading)',
                    }}
                  >
                    {fmtMoney(fStats.todayPendingAmount)}
                  </span>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      backgroundColor: isAllSettled
                        ? 'rgba(16, 185, 129, 0.14)'
                        : 'rgba(244, 63, 94, 0.13)',
                      color: isAllSettled ? '#059669' : '#e11d48',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isAllSettled
                      ? t('dashboard.clinicAdmin.allSettledBadge')
                      : t('dashboard.clinicAdmin.pendingBalanceBadge')}
                  </span>
                </div>
              </div>

              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '11px',
                  backgroundColor: isAllSettled
                    ? 'rgba(16, 185, 129, 0.14)'
                    : 'rgba(244, 63, 94, 0.13)',
                  color: isAllSettled ? '#059669' : '#e11d48',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {isAllSettled ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
              </div>
            </div>

            <div>
              {/* Billed Due vs Scheduled Unbilled bar */}
              <div
                style={{
                  width: '100%',
                  height: '6px',
                  borderRadius: '999px',
                  backgroundColor: isAllSettled
                    ? 'rgba(16, 185, 129, 0.14)'
                    : 'rgba(244, 63, 94, 0.14)',
                  overflow: 'hidden',
                  display: 'flex',
                  marginBottom: '10px',
                }}
              >
                {!isAllSettled && (
                  <>
                    <div
                      style={{
                        width: `${billedPendingSharePct}%`,
                        height: '100%',
                        backgroundColor: '#e11d48',
                        transition: 'width 0.4s ease',
                      }}
                    />
                    <div
                      style={{
                        width: `${Math.max(0, 100 - billedPendingSharePct)}%`,
                        height: '100%',
                        backgroundColor: '#f59e0b',
                        transition: 'width 0.4s ease',
                      }}
                    />
                  </>
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  fontSize: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ color: isAllSettled ? 'var(--text-muted)' : '#e11d48', fontWeight: 700 }}>
                  {t('dashboard.clinicAdmin.billedDue', {
                    amount: fmtMoney(fStats.billedPendingAmount),
                  })}
                </span>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                  {t('dashboard.clinicAdmin.scheduledUnbilled', {
                    amount: fmtMoney(fStats.unbilledPendingAmount),
                  })}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── 4. DAILY OPERATIONS SPLIT: TODAY SCHEDULE + PROGRESS & DOCTORS ─── */}
      <div className="clinic-dashboard-split">
        {/* LEFT: Today's Appointment Schedule (Paginated Table / Mobile Cards) */}
        <div
          style={{
            borderRadius: '18px',
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            boxShadow: 'var(--shadow-sm)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
          }}
        >
          {/* Card Header + Status Tabs */}
          <div
            style={{
              padding: '18px 20px',
              borderBottom: '1px solid var(--border-color)',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '11px',
                    backgroundColor: 'rgba(2, 132, 199, 0.12)',
                    color: '#0284c7',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <CalendarCheck size={19} />
                </div>
                <div>
                  <h2
                    className="text-base sm:text-lg"
                    style={{ margin: 0, fontWeight: 800, color: 'var(--text-heading)' }}
                  >
                    {t('dashboard.clinicAdmin.todayScheduleTitle')}
                  </h2>
                  <p className="text-xs" style={{ margin: '2px 0 0', color: 'var(--text-muted)' }}>
                    {t('dashboard.clinicAdmin.todayScheduleSubtitle')}
                  </p>
                </div>
              </div>

              {canAppointments && (
                <button
                  type="button"
                  onClick={() => navigate('/clinic/appointments')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    minHeight: '38px',
                    padding: '7px 13px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--primary-600)',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span>{t('dashboard.clinicAdmin.appointmentsBtn')}</span>
                  <ArrowRight size={14} />
                </button>
              )}
            </div>

            {/* Segmented Filter Tabs */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px',
                borderRadius: '12px',
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                maxWidth: '100%',
                overflowX: 'auto',
                alignSelf: 'flex-start',
              }}
            >
              {queueTabs.map((tab) => {
                const isActive = queueStatus === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setQueueStatus(tab.key);
                      setQueuePage(1);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '7px',
                      minHeight: '36px',
                      padding: '6px 12px',
                      borderRadius: '9px',
                      border: isActive
                        ? '1px solid var(--border-color)'
                        : '1px solid transparent',
                      backgroundColor: isActive ? 'var(--bg-card)' : 'transparent',
                      color: isActive ? 'var(--primary-600)' : 'var(--text-muted)',
                      boxShadow: isActive ? 'var(--shadow-sm)' : 'none',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span>{tab.label}</span>
                    <span
                      style={{
                        padding: '1px 7px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 800,
                        backgroundColor: isActive
                          ? 'var(--badge-primary-bg)'
                          : 'rgba(148, 163, 184, 0.16)',
                        color: isActive ? 'var(--primary-600)' : 'var(--text-muted)',
                      }}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Schedule Content */}
          {queue.items.length === 0 ? (
            <div
              style={{
                padding: '48px 24px',
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <div
                style={{
                  width: '50px',
                  height: '50px',
                  borderRadius: '14px',
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Inbox size={24} />
              </div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)' }}>
                {t('dashboard.clinicAdmin.noAppointmentsToday')}
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: '13px',
                  color: 'var(--text-muted)',
                  maxWidth: '380px',
                }}
              >
                {t('dashboard.clinicAdmin.noAppointmentsTodayDesc')}
              </p>
            </div>
          ) : isMobile ? (
            /* Mobile Stacked Cards (< 768px) */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '14px' }}>
              {queue.items.map((item) => {
                const stMeta = QUEUE_STATUS_META[item.status] || QUEUE_STATUS_META.SCHEDULED;
                const patientName = item.patient
                  ? `${item.patient.firstName} ${item.patient.fatherLastName || ''}`.trim()
                  : '—';
                const canBilling =
                  canIncome &&
                  (item.status === 'IN_PROGRESS' || item.status === 'COMPLETED');

                return (
                  <div
                    key={item.id}
                    style={{
                      borderRadius: '13px',
                      padding: '14px',
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '3px 9px',
                          borderRadius: '8px',
                          backgroundColor: 'var(--bg-card)',
                          border: '1px solid var(--border-color)',
                          fontSize: '12px',
                          fontWeight: 700,
                          color: 'var(--text-heading)',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        <Clock size={12} style={{ color: 'var(--primary-600)' }} />
                        <span>
                          {item.startTime} – {item.endTime}
                        </span>
                      </span>

                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '11px',
                          fontWeight: 700,
                          padding: '3px 9px',
                          borderRadius: '999px',
                          backgroundColor: stMeta.bg,
                          color: stMeta.color,
                          border: `1px solid ${stMeta.border}`,
                        }}
                      >
                        <span
                          style={{
                            width: '6px',
                            height: '6px',
                            borderRadius: '50%',
                            backgroundColor: stMeta.dot,
                          }}
                        />
                        {getStatusLabel(item.status)}
                      </span>
                    </div>

                    <div>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)' }}>
                        {patientName}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        <strong style={{ color: 'var(--primary-600)' }}>{item.appointmentNumber}</strong>
                        {item.patient?.recordNumber && ` • ${item.patient.recordNumber}`}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '12px',
                          color: 'var(--text-main)',
                          marginTop: '4px',
                        }}
                      >
                        <span
                          style={{
                            width: '8px',
                            height: '8px',
                            borderRadius: '50%',
                            backgroundColor: item.doctor?.colorCode || '#0d9488',
                          }}
                        />
                        <span>Dr. {item.doctor?.name || '—'}</span>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, 1fr)',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: '10px',
                        backgroundColor: 'var(--bg-card)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '11.5px',
                      }}
                    >
                      <div>
                        <span style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)' }}>
                          {t('dashboard.clinicAdmin.colExpected')}
                        </span>
                        <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {fmtMoney(item.expectedAmount)}
                        </strong>
                      </div>
                      <div>
                        <span style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)' }}>
                          {t('dashboard.clinicAdmin.colCollected')}
                        </span>
                        <strong style={{ color: '#059669', fontVariantNumeric: 'tabular-nums' }}>
                          {fmtMoney(item.collectedAmount)}
                        </strong>
                      </div>
                      <div>
                        <span style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)' }}>
                          {t('dashboard.clinicAdmin.colPending')}
                        </span>
                        <strong
                          style={{
                            color: item.pendingAmount > 0 ? '#e11d48' : '#059669',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {fmtMoney(item.pendingAmount)}
                        </strong>
                      </div>
                    </div>

                    {(canBilling || canAppointments) && (
                      <button
                        type="button"
                        onClick={() => handleRowAction(item)}
                        style={{
                          width: '100%',
                          minHeight: '44px',
                          borderRadius: '10px',
                          border: '1px solid var(--border-color)',
                          backgroundColor: canBilling
                            ? 'rgba(13, 148, 136, 0.12)'
                            : 'var(--bg-card)',
                          color: canBilling ? '#0f766e' : 'var(--text-heading)',
                          fontSize: '13px',
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          cursor: 'pointer',
                        }}
                      >
                        {canBilling ? <CreditCard size={15} /> : <Calendar size={15} />}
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
          ) : (
            /* Desktop Table (>= 768px) */
            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  textAlign: 'left',
                  fontSize: '13px',
                }}
              >
                <thead>
                  <tr
                    style={{
                      backgroundColor: 'var(--table-th-bg)',
                      borderBottom: '1px solid var(--border-color)',
                    }}
                  >
                    <th style={{ padding: '11px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--table-th-text)' }}>
                      {t('dashboard.clinicAdmin.colTime')}
                    </th>
                    <th style={{ padding: '11px 14px', fontSize: '11.5px', fontWeight: 700, color: 'var(--table-th-text)' }}>
                      {t('dashboard.clinicAdmin.colPatient')}
                    </th>
                    <th style={{ padding: '11px 14px', fontSize: '11.5px', fontWeight: 700, color: 'var(--table-th-text)' }}>
                      {t('dashboard.clinicAdmin.colDoctor')}
                    </th>
                    <th style={{ padding: '11px 14px', fontSize: '11.5px', fontWeight: 700, color: 'var(--table-th-text)' }}>
                      {t('dashboard.clinicAdmin.colStatus')}
                    </th>
                    <th style={{ padding: '11px 14px', fontSize: '11.5px', fontWeight: 700, color: 'var(--table-th-text)', textAlign: 'right' }}>
                      {t('dashboard.clinicAdmin.colExpected')}
                    </th>
                    <th style={{ padding: '11px 14px', fontSize: '11.5px', fontWeight: 700, color: 'var(--table-th-text)', textAlign: 'right' }}>
                      {t('dashboard.clinicAdmin.colCollected')}
                    </th>
                    <th style={{ padding: '11px 14px', fontSize: '11.5px', fontWeight: 700, color: 'var(--table-th-text)', textAlign: 'right' }}>
                      {t('dashboard.clinicAdmin.colPending')}
                    </th>
                    <th style={{ padding: '11px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--table-th-text)', textAlign: 'right' }}>
                      {t('dashboard.clinicAdmin.colAction')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {queue.items.map((item) => {
                    const stMeta = QUEUE_STATUS_META[item.status] || QUEUE_STATUS_META.SCHEDULED;
                    const patientName = item.patient
                      ? `${item.patient.firstName} ${item.patient.fatherLastName || ''}`.trim()
                      : '—';
                    const canBilling =
                      canIncome &&
                      (item.status === 'IN_PROGRESS' || item.status === 'COMPLETED');

                    return (
                      <tr
                        key={item.id}
                        style={{
                          borderBottom: '1px solid var(--table-row-border)',
                          transition: 'background-color 0.14s ease',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = 'var(--table-row-hover)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = 'transparent';
                        }}
                      >
                        <td style={{ padding: '13px 16px', whiteSpace: 'nowrap' }}>
                          <div
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              padding: '3px 9px',
                              borderRadius: '8px',
                              backgroundColor: 'var(--bg-surface)',
                              border: '1px solid var(--border-color)',
                              fontWeight: 700,
                              fontSize: '12px',
                              color: 'var(--text-heading)',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            <Clock size={12} style={{ color: 'var(--primary-600)' }} />
                            <span>
                              {item.startTime} – {item.endTime}
                            </span>
                          </div>
                        </td>

                        <td style={{ padding: '13px 14px' }}>
                          <div style={{ fontWeight: 700, color: 'var(--text-heading)' }}>
                            {patientName}
                          </div>
                          <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            <span style={{ color: 'var(--primary-600)', fontWeight: 600 }}>
                              {item.appointmentNumber}
                            </span>
                            {item.patient?.recordNumber && ` • ${item.patient.recordNumber}`}
                          </div>
                        </td>

                        <td style={{ padding: '13px 14px', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                            <span
                              style={{
                                width: '8px',
                                height: '8px',
                                borderRadius: '50%',
                                backgroundColor: item.doctor?.colorCode || '#0d9488',
                                flexShrink: 0,
                              }}
                            />
                            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                              Dr. {item.doctor?.name || '—'}
                            </span>
                          </div>
                        </td>

                        <td style={{ padding: '13px 14px', whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              fontSize: '11.5px',
                              fontWeight: 700,
                              padding: '3px 9px',
                              borderRadius: '999px',
                              backgroundColor: stMeta.bg,
                              color: stMeta.color,
                              border: `1px solid ${stMeta.border}`,
                            }}
                          >
                            <span
                              style={{
                                width: '6px',
                                height: '6px',
                                borderRadius: '50%',
                                backgroundColor: stMeta.dot,
                              }}
                            />
                            {getStatusLabel(item.status)}
                          </span>
                        </td>

                        <td
                          style={{
                            padding: '13px 14px',
                            textAlign: 'right',
                            fontWeight: 600,
                            fontVariantNumeric: 'tabular-nums',
                            color: 'var(--text-heading)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {fmtMoney(item.expectedAmount)}
                        </td>

                        <td
                          style={{
                            padding: '13px 14px',
                            textAlign: 'right',
                            fontWeight: 700,
                            fontVariantNumeric: 'tabular-nums',
                            color: '#059669',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {fmtMoney(item.collectedAmount)}
                        </td>

                        <td
                          style={{
                            padding: '13px 14px',
                            textAlign: 'right',
                            fontWeight: 700,
                            fontVariantNumeric: 'tabular-nums',
                            color: item.pendingAmount > 0 ? '#e11d48' : '#059669',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {fmtMoney(item.pendingAmount)}
                        </td>

                        <td style={{ padding: '13px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {(canBilling || canAppointments) && (
                            <button
                              type="button"
                              onClick={() => handleRowAction(item)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                minHeight: '34px',
                                padding: '5px 11px',
                                borderRadius: '8px',
                                border: '1px solid var(--border-color)',
                                backgroundColor: canBilling
                                  ? 'rgba(13, 148, 136, 0.12)'
                                  : 'var(--bg-surface)',
                                color: canBilling ? '#0f766e' : 'var(--text-heading)',
                                fontSize: '12px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {canBilling ? <CreditCard size={13} /> : <Calendar size={13} />}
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
          )}

          {/* Mandatory Pagination Standard (Rule 11: always render when totalCount > 0) */}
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
        </div>

        {/* RIGHT: Progress Pulse & Doctor Activity */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0 }}>
          {/* Card A: Today's Progress & Collection Pulse */}
          <div
            style={{
              borderRadius: '18px',
              padding: '20px',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              boxShadow: 'var(--shadow-sm)',
              display: 'flex',
              flexDirection: 'column',
              gap: '18px',
            }}
          >
            <div>
              <h3
                style={{
                  margin: 0,
                  fontSize: '16px',
                  fontWeight: 800,
                  color: 'var(--text-heading)',
                }}
              >
                {t('dashboard.clinicAdmin.progressPulseTitle')}
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {t('dashboard.clinicAdmin.progressPulseSubtitle')}
              </p>
            </div>

            {/* Dual Circular Ring Readouts */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '12px',
              }}
            >
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {t('dashboard.clinicAdmin.appointmentCompletionTitle')}
                  </div>
                  <div
                    style={{
                      fontSize: '20px',
                      fontWeight: 800,
                      color: '#059669',
                      marginTop: '2px',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {aStats.completionRate}%
                  </div>
                </div>
                <MiniProgressRing percentage={aStats.completionRate} color="#059669" />
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {t('dashboard.clinicAdmin.revenueCollectionTitle')}
                  </div>
                  <div
                    style={{
                      fontSize: '20px',
                      fontWeight: 800,
                      color: '#0284c7',
                      marginTop: '2px',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {fStats.collectionRate}%
                  </div>
                </div>
                <MiniProgressRing percentage={fStats.collectionRate} color="#0284c7" />
              </div>
            </div>

            {/* Segmented Bar 1: Appointment Completion */}
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '12px',
                  fontWeight: 700,
                  marginBottom: '6px',
                  color: 'var(--text-heading)',
                }}
              >
                <span>{t('dashboard.clinicAdmin.appointmentCompletionTitle')}</span>
                <span style={{ color: 'var(--text-muted)' }}>
                  {aStats.todayCompleted} / {aStats.todayAppointments}
                </span>
              </div>
              <div
                style={{
                  width: '100%',
                  height: '9px',
                  borderRadius: '999px',
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  overflow: 'hidden',
                  display: 'flex',
                }}
              >
                <div style={{ width: `${completedPct}%`, backgroundColor: '#10b981', transition: 'width 0.4s ease' }} />
                <div style={{ width: `${inProgressPct}%`, backgroundColor: '#f59e0b', transition: 'width 0.4s ease' }} />
                <div style={{ width: `${scheduledPct}%`, backgroundColor: '#0284c7', transition: 'width 0.4s ease' }} />
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap',
                  marginTop: '8px',
                  fontSize: '11px',
                  color: 'var(--text-muted)',
                  fontWeight: 600,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#10b981' }} />
                  {t('dashboard.clinicAdmin.completedShort')} ({aStats.todayCompleted})
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#f59e0b' }} />
                  {t('dashboard.clinicAdmin.inProgressShort')} ({aStats.todayInProgress})
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#0284c7' }} />
                  {t('dashboard.clinicAdmin.scheduledShort')} ({aStats.todayScheduled})
                </span>
              </div>
            </div>

            {/* Segmented Bar 2: Revenue Collection */}
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '12px',
                  fontWeight: 700,
                  marginBottom: '6px',
                  color: 'var(--text-heading)',
                }}
              >
                <span>{t('dashboard.clinicAdmin.revenueCollectionTitle')}</span>
                <span style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                  {fmtMoney(fStats.todayCollectedAmount)} / {fmtMoney(fStats.todayExpectedAmount)}
                </span>
              </div>
              <div
                style={{
                  width: '100%',
                  height: '9px',
                  borderRadius: '999px',
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  overflow: 'hidden',
                  display: 'flex',
                }}
              >
                <div style={{ width: `${collectedPct}%`, backgroundColor: '#10b981', transition: 'width 0.4s ease' }} />
                <div style={{ width: `${billedDuePct}%`, backgroundColor: '#e11d48', transition: 'width 0.4s ease' }} />
                <div style={{ width: `${unbilledPct}%`, backgroundColor: '#f59e0b', transition: 'width 0.4s ease' }} />
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap',
                  marginTop: '8px',
                  fontSize: '11px',
                  color: 'var(--text-muted)',
                  fontWeight: 600,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#10b981' }} />
                  {t('dashboard.clinicAdmin.collectedShort')}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#e11d48' }} />
                  {t('dashboard.clinicAdmin.billedDueShort')}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: '#f59e0b' }} />
                  {t('dashboard.clinicAdmin.unbilledShort')}
                </span>
              </div>
            </div>
          </div>

          {/* Card B: Today's Doctor Activity */}
          <div
            style={{
              borderRadius: '18px',
              padding: '20px',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              boxShadow: 'var(--shadow-sm)',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div>
              <h3
                style={{
                  margin: 0,
                  fontSize: '16px',
                  fontWeight: 800,
                  color: 'var(--text-heading)',
                }}
              >
                {t('dashboard.clinicAdmin.doctorActivityTitle')}
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {t('dashboard.clinicAdmin.doctorActivitySubtitle')}
              </p>
            </div>

            {doctorSummary.length === 0 ? (
              <div
                style={{
                  padding: '22px 14px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px dashed var(--border-color)',
                  textAlign: 'center',
                  fontSize: '12.5px',
                  color: 'var(--text-muted)',
                }}
              >
                {t('dashboard.clinicAdmin.noDoctorActivity')}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {doctorSummary.map((doc) => {
                  const docPct =
                    doc.totalToday > 0
                      ? Math.round((doc.completed / doc.totalToday) * 100)
                      : 0;
                  const docColor = doc.colorCode || '#0d9488';

                  return (
                    <div
                      key={doc.doctorId}
                      style={{
                        padding: '12px 14px',
                        borderRadius: '12px',
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                          <div
                            style={{
                              width: '32px',
                              height: '32px',
                              borderRadius: '9px',
                              backgroundColor: docColor,
                              color: '#ffffff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '11.5px',
                              fontWeight: 800,
                              flexShrink: 0,
                            }}
                          >
                            {getDoctorInitials(doc.doctorName)}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: '13px',
                                fontWeight: 700,
                                color: 'var(--text-heading)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              Dr. {doc.doctorName}
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              {t('dashboard.clinicAdmin.aptsCount', {
                                completed: doc.completed,
                                total: doc.totalToday,
                              })}
                            </div>
                          </div>
                        </div>

                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div
                            style={{
                              fontSize: '12.5px',
                              fontWeight: 800,
                              color: '#059669',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {fmtMoney(doc.collectedAmount)}
                          </div>
                          <div
                            style={{
                              fontSize: '10.5px',
                              color: 'var(--text-muted)',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            / {fmtMoney(doc.expectedAmount)}
                          </div>
                        </div>
                      </div>

                      <div
                        style={{
                          width: '100%',
                          height: '5px',
                          borderRadius: '999px',
                          backgroundColor: 'var(--bg-card)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${docPct}%`,
                            height: '100%',
                            backgroundColor: docColor,
                            borderRadius: '999px',
                            transition: 'width 0.35s ease',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
