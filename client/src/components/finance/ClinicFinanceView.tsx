import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  Banknote,
  BarChart3,
  Building2,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Eye,
  Layers,
  Package,
  Receipt,
  RotateCcw,
  Scale,
  Search,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { formatCurrency, formatDate } from '../../core/utils/dateUtils';
import api from '../../services/api';
import {
  clinicFinanceService,
  type ClinicAppointmentPaymentState,
  type ClinicFinanceOverviewResponse,
  type ClinicPendingPaymentsResponse,
  type TrendRange,
} from '../../services/finance.service';
import { KpiStatCard, MiniProgressRing, MiniSparkline } from './KpiStatCard';
import { ClinicMonthlyTrendChart } from './ClinicMonthlyTrendChart';
import { ClinicPaymentDonut } from './ClinicPaymentDonut';
import { ClinicCategoryBreakdownChart } from './ClinicCategoryBreakdownChart';
import {
  ClinicAppointmentFinanceModal,
  type AppointmentFinanceSummaryPreview,
} from './ClinicAppointmentFinanceModal';
import { SearchableSelect } from '../common/SearchableSelect';
import { DateRangePicker, type DateRange } from '../common/DateRangePicker';
import { Pagination } from '../common/Pagination';

interface BranchOption {
  id: string;
  name: string;
  code?: string | null;
}

const CHART_PALETTE = ['#2563eb', '#7c3aed', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#64748b'];

function getPaymentBadgeStyle(state: ClinicAppointmentPaymentState | string): {
  bg: string;
  color: string;
  border: string;
} {
  switch (state) {
    case 'PAID':
    case 'COMPLETED':
      return {
        bg: 'rgba(16, 185, 129, 0.12)',
        color: '#059669',
        border: 'rgba(16, 185, 129, 0.25)',
      };
    case 'PARTIAL':
    case 'IN_PROGRESS':
      return {
        bg: 'rgba(245, 158, 11, 0.12)',
        color: '#d97706',
        border: 'rgba(245, 158, 11, 0.25)',
      };
    case 'PENDING':
    case 'UNPAID':
      return {
        bg: 'rgba(239, 68, 68, 0.12)',
        color: '#ef4444',
        border: 'rgba(239, 68, 68, 0.25)',
      };
    default:
      return {
        bg: 'rgba(99, 102, 241, 0.12)',
        color: '#4f46e5',
        border: 'rgba(99, 102, 241, 0.25)',
      };
  }
}

export const ClinicFinanceView: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const toast = useToast();
  const { socket } = useNotifications();
  const navigate = useNavigate();

  const currency = user?.activeTenant?.settings?.currency || 'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const dateLocale = i18n.language?.startsWith('es') ? 'es-MX' : 'en-US';
  const fmtMoney = useCallback(
    (val: number | string | null | undefined) => formatCurrency(val, currency, currencyLocale),
    [currency, currencyLocale],
  );

  // ──── Global Header Controls ────
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [dateRange, setDateRange] = useState<DateRange>({
    startDate: '',
    endDate: '',
    preset: 'all',
  });
  const [trendRange, setTrendRange] = useState<TrendRange>('6M');

  const startDate = dateRange.startDate || undefined;
  const endDate = dateRange.endDate || undefined;

  // ──── Overview & Pending Payments State ────
  const [overviewData, setOverviewData] = useState<ClinicFinanceOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);

  const [pendingData, setPendingData] = useState<ClinicPendingPaymentsResponse | null>(null);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingStateFilter, setPendingStateFilter] = useState<'ALL' | 'UNPAID' | 'PARTIAL'>('ALL');
  const [pendingDoctorId, setPendingDoctorId] = useState<string>('all');
  const [pendingSearch, setPendingSearch] = useState('');
  const [debouncedPendingSearch, setDebouncedPendingSearch] = useState('');
  const [pendingPage, setPendingPage] = useState(1);
  const [pendingPageSize, setPendingPageSize] = useState(10);

  // ──── Modal & Scroll Ref ────
  const [previewAppt, setPreviewAppt] = useState<AppointmentFinanceSummaryPreview | null>(null);
  const pendingSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedPendingSearch(pendingSearch);
      setPendingPage(1);
    }, 280);
    return () => clearTimeout(id);
  }, [pendingSearch]);

  // Load Clinic Branches for Tenant Admin dropdown
  useEffect(() => {
    if (!isTenantAdmin) return;
    let cancelled = false;
    api
      .get('/branches', { params: { moduleKey: 'CLINIC' } })
      .then(({ data }) => {
        if (cancelled) return;
        const raw = data?.branches || data || [];
        const active = (Array.isArray(raw) ? raw : []).filter((b: any) => b.status === 'ACTIVE');
        setBranches(active.map((b: any) => ({ id: b.id, name: b.name, code: b.code || null })));
      })
      .catch(() => {
        // Ignore dropdown load errors gracefully
      });
    return () => {
      cancelled = true;
    };
  }, [isTenantAdmin]);

  const branchParam = isTenantAdmin ? selectedBranchId : undefined;

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (!silent) setOverviewLoading(true);
      try {
        const res = await clinicFinanceService.getOverview({
          branchId: branchParam,
          startDate,
          endDate,
          trendRange,
        });
        setOverviewData(res);
      } catch {
        if (!silent) toast.error(t('finance.clinic.loadFailed'));
      } finally {
        if (!silent) setOverviewLoading(false);
      }
    },
    [branchParam, startDate, endDate, trendRange, t, toast],
  );

  const fetchPendingPayments = useCallback(
    async (silent = false) => {
      if (!silent) setPendingLoading(true);
      try {
        const res = await clinicFinanceService.getPendingPayments({
          branchId: branchParam,
          startDate,
          endDate,
          paymentState: pendingStateFilter,
          doctorId: pendingDoctorId !== 'all' ? pendingDoctorId : undefined,
          search: debouncedPendingSearch.trim() || undefined,
          page: pendingPage,
          pageSize: pendingPageSize,
        });
        setPendingData(res);
      } catch {
        if (!silent) toast.error(t('finance.clinic.pending.loadFailed'));
      } finally {
        if (!silent) setPendingLoading(false);
      }
    },
    [
      branchParam,
      startDate,
      endDate,
      pendingStateFilter,
      pendingDoctorId,
      debouncedPendingSearch,
      pendingPage,
      pendingPageSize,
      t,
      toast,
    ],
  );

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    fetchPendingPayments();
  }, [fetchPendingPayments]);

  // Real-time WebSocket Live Sync
  useEffect(() => {
    if (!socket) return;
    const handleSync = () => {
      fetchOverview(true);
      fetchPendingPayments(true);
    };
    socket.on('clinic:dashboard_updated', handleSync);
    return () => {
      socket.off('clinic:dashboard_updated', handleSync);
    };
  }, [socket, fetchOverview, fetchPendingPayments]);

  // ──── Derived Options ────
  const headerBranchLabel = useMemo(() => {
    if (overviewData?.scope?.branchCode && overviewData?.scope?.branchName) {
      return `${overviewData.scope.branchCode} • ${overviewData.scope.branchName}`;
    }
    if (overviewData?.scope?.branchName) return overviewData.scope.branchName;
    if (isTenantAdmin) {
      if (selectedBranchId === 'all') return t('finance.clinic.allBranches');
      const m = branches.find((b) => b.id === selectedBranchId);
      return m ? (m.code ? `${m.code} • ${m.name}` : m.name) : t('finance.clinic.allBranches');
    }
    return t('finance.clinic.assignedBranch');
  }, [overviewData, isTenantAdmin, selectedBranchId, branches, t]);

  const branchOptions = useMemo(() => {
    const opts = [{ value: 'all', label: t('finance.clinic.allBranches') }];
    branches.forEach((b) => opts.push({ value: b.id, label: b.code ? `${b.code} • ${b.name}` : b.name }));
    return opts;
  }, [branches, t]);

  const doctorOptions = useMemo(() => {
    const list = overviewData?.doctors || [];
    const opts = [{ value: 'all', label: t('finance.clinic.pending.allDoctors') }];
    list.forEach((d) => opts.push({ value: d.id, label: d.name }));
    return opts;
  }, [overviewData?.doctors, t]);

  const hasActiveGlobalFilters =
    (isTenantAdmin && selectedBranchId !== 'all') || Boolean(startDate) || Boolean(endDate);

  const handleResetGlobalFilters = () => {
    if (isTenantAdmin) setSelectedBranchId('all');
    setDateRange({ startDate: '', endDate: '', preset: 'all' });
    setPendingPage(1);
  };

  const jumpToPendingSection = () => {
    pendingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ──── Derived Summary Data ────
  const apptSummary = overviewData?.appointmentSummary;
  const invExpSummary = overviewData?.inventoryExpenseSummary;
  const isMultiBranchMode = Boolean(
    isTenantAdmin && overviewData?.scope?.isAllBranches && overviewData.branchPerformance.length > 0,
  );

  const quotedSpark = useMemo(
    () => (overviewData?.monthlyTrend || []).map((m) => m.quoted),
    [overviewData],
  );
  const collectedSpark = useMemo(
    () => (overviewData?.monthlyTrend || []).map((m) => m.collected),
    [overviewData],
  );

  const expensesBreakdownItems = useMemo(
    () =>
      (overviewData?.expensesByCategory || []).map((c, idx) => ({
        key: c.categoryId,
        label: c.categoryName,
        amount: c.amount,
        percentage: c.percentage,
        sublabel: t('finance.clinic.charts.entriesCount', { count: c.count }),
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
      })),
    [overviewData?.expensesByCategory, t],
  );

  const inventoryBreakdownItems = useMemo(
    () =>
      (overviewData?.inventoryByProductType || []).map((pt, idx) => ({
        key: pt.productType,
        label: t(`finance.clinic.productTypes.${pt.productType}`, pt.productType),
        amount: pt.stockInCost > 0 ? pt.stockInCost : pt.currentStockValue,
        percentage: pt.percentage,
        sublabel: t('finance.clinic.charts.stockInVsConsumed', {
          stockIn: fmtMoney(pt.stockInCost),
          consumed: fmtMoney(pt.consumedCost),
          onHand: fmtMoney(pt.currentStockValue),
        }),
        color: CHART_PALETTE[(idx + 2) % CHART_PALETTE.length],
      })),
    [overviewData?.inventoryByProductType, fmtMoney, t],
  );

  const renderBranchComparisonChart = (
    title: string,
    mode: 'revVsOutflow' | 'collVsPending',
  ) => {
    const raw =
      mode === 'revVsOutflow'
        ? overviewData?.branchCharts?.revenueVsOutflowsByBranch || []
        : overviewData?.branchCharts?.collectionsVsPendingByBranch || [];
    if (!raw.length) return null;

    const width = 460;
    const height = 220;
    const pad = { top: 18, right: 16, bottom: 40, left: 54 };
    const chartW = width - pad.left - pad.right;
    const chartH = height - pad.top - pad.bottom;
    const baselineY = pad.top + chartH;

    const maxVal = Math.max(
      ...raw.flatMap((d: any) =>
        mode === 'revVsOutflow' ? [d.collected || 0, d.outflows || 0] : [d.collected || 0, d.pending || 0],
      ),
      100,
    );
    const ySteps = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
      val: maxVal * f,
      y: pad.top + chartH - f * chartH,
    }));
    const slotW = chartW / Math.max(raw.length, 1);
    const barW = Math.min(20, slotW * 0.28);

    const fmtCompact = (val: number) => {
      if (val === 0) return '$0';
      if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
      if (val >= 1_000) return `$${(val / 1_000).toFixed(0)}k`;
      return `$${Math.round(val)}`;
    };

    const primaryColor = mode === 'revVsOutflow' ? '#10b981' : '#2563eb';
    const secondaryColor = mode === 'revVsOutflow' ? '#ef4444' : '#f59e0b';

    return (
      <div
        className="card chart-card-responsive"
        style={{
          padding: '20px 22px',
          borderRadius: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          minWidth: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <BarChart3 size={16} style={{ color: primaryColor, flexShrink: 0 }} />
          <span style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-heading)' }}>{title}</span>
        </div>

        <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          {ySteps.map((yl, i) => (
            <g key={i}>
              <line
                x1={pad.left}
                y1={yl.y}
                x2={width - pad.right}
                y2={yl.y}
                stroke="var(--border-subtle, #e2e8f0)"
                strokeWidth={0.6}
                strokeDasharray="3,3"
              />
              <text x={pad.left - 6} y={yl.y + 3.5} textAnchor="end" fontSize="9" fill="var(--text-muted)">
                {fmtCompact(yl.val)}
              </text>
            </g>
          ))}
          {raw.map((d: any, i: number) => {
            const centerX = pad.left + slotW * i + slotW / 2;
            const label = d.branchName.length > 13 ? `${d.branchName.slice(0, 12)}…` : d.branchName;
            const firstH = ((d.collected || 0) / maxVal) * chartH;
            const secondVal = mode === 'revVsOutflow' ? d.outflows || 0 : d.pending || 0;
            const secondH = (secondVal / maxVal) * chartH;
            const leftX = centerX - barW - 2;
            return (
              <g key={i}>
                <rect x={leftX} y={baselineY - firstH} width={barW} height={firstH} rx={3} fill={primaryColor} />
                <rect x={leftX + barW + 4} y={baselineY - secondH} width={barW} height={secondH} rx={3} fill={secondaryColor} />
                <text x={centerX} y={baselineY + 16} textAnchor="middle" fontSize="9" fontWeight={600} fill="var(--text-muted)">
                  {label}
                </text>
              </g>
            );
          })}
        </svg>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '18px', flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: primaryColor }} />
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
              {t('finance.clinic.charts.collected')}
            </span>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: secondaryColor }} />
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
              {mode === 'revVsOutflow' ? t('finance.clinic.charts.outflows') : t('finance.clinic.columns.pending')}
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', width: '100%', minWidth: 0 }}>
      {/* ────── Unified Header Card (Title + Branch/Date Controls Only) ────── */}
      <div
        className="card finance-header-card"
        style={{
          padding: '20px 24px',
          borderRadius: '16px',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '14px',
        }}
      >
        <div style={{ minWidth: 0, flex: '1 1 280px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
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
              {t('finance.clinic.title')}
            </h1>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 10px',
                borderRadius: '999px',
                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                color: '#059669',
                fontSize: '11.5px',
                fontWeight: 700,
                whiteSpace: 'nowrap',
              }}
            >
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#10b981' }} />
              <span>{t('finance.clinic.liveSync')}</span>
            </span>
          </div>
          <p
            style={{
              margin: '6px 0 0',
              fontSize: '13px',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              flexWrap: 'wrap',
            }}
          >
            <strong style={{ color: 'var(--text-main)' }}>{headerBranchLabel}</strong>
            <span>•</span>
            <span>{t('finance.clinic.subtitle')}</span>
          </p>
        </div>

        <div className="finance-header-controls" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {isTenantAdmin && (
            <div style={{ minWidth: '185px' }}>
              <SearchableSelect
                options={branchOptions}
                value={selectedBranchId}
                onChange={(val) => {
                  setSelectedBranchId(val);
                  setPendingPage(1);
                }}
                icon={<Building2 size={15} style={{ color: '#2563eb' }} />}
                placeholder={t('finance.clinic.allBranches')}
              />
            </div>
          )}

          <DateRangePicker
            value={dateRange}
            align="right"
            onChange={(range) => {
              setDateRange(range);
              setPendingPage(1);
            }}
          />

          {hasActiveGlobalFilters && (
            <button
              type="button"
              onClick={handleResetGlobalFilters}
              className="btn btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                minHeight: '40px',
                padding: '0 12px',
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              <RotateCcw size={13} />
              <span>{t('finance.clinic.reset')}</span>
            </button>
          )}
        </div>
      </div>

      {/* ────── Section 1: Appointment Financial Summary Cards ────── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
              {t('finance.clinic.sections.appointmentSummary')}
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
              {t('finance.clinic.sections.appointmentSummaryDesc')}
            </p>
          </div>
          {overviewLoading && (
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              {t('common.loading', 'Loading...')}
            </span>
          )}
        </div>

        <div className="finance-kpi-grid-4">
          <KpiStatCard
            label={t('finance.clinic.kpis.totalQuoted')}
            value={fmtMoney(apptSummary?.totalQuoted || 0)}
            icon={<Banknote size={18} />}
            iconColor="#2563eb"
            iconBg="rgba(37, 99, 235, 0.12)"
            footerLeft={
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                  {t('finance.clinic.kpis.appointmentsCount', {
                    count: apptSummary?.totalAppointments || 0,
                  })}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {t('finance.clinic.kpis.plannedVsBilled', {
                    planned: fmtMoney(apptSummary?.plannedExpectedTotal || 0),
                    billed: fmtMoney(apptSummary?.actualBilledTotal || 0),
                  })}
                </span>
              </div>
            }
            footerRight={<MiniSparkline values={quotedSpark} color="#2563eb" />}
          />

          <KpiStatCard
            label={t('finance.clinic.kpis.collectedAmount')}
            value={fmtMoney(apptSummary?.totalCollected || 0)}
            valueColor="#10b981"
            icon={<CheckCircle2 size={18} />}
            iconColor="#10b981"
            iconBg="rgba(16, 185, 129, 0.12)"
            footerLeft={
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span style={{ fontWeight: 700, color: '#059669' }}>
                  {t('finance.clinic.kpis.percentCollected', {
                    percent: apptSummary?.collectionRate || 0,
                  })}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {t('finance.clinic.kpis.directAndAdvance', {
                    direct: fmtMoney(apptSummary?.directCollected || 0),
                    advance: fmtMoney(apptSummary?.advanceCollected || 0),
                  })}
                </span>
              </div>
            }
            footerRight={
              <MiniProgressRing percentage={apptSummary?.collectionRate || 0} color="#10b981" />
            }
          />

          <KpiStatCard
            label={t('finance.clinic.kpis.pendingAmount')}
            value={fmtMoney(apptSummary?.totalPending || 0)}
            valueColor="#d97706"
            icon={<Wallet size={18} />}
            iconColor="#d97706"
            iconBg="rgba(245, 158, 11, 0.14)"
            footerLeft={
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span style={{ fontWeight: 700, color: '#d97706' }}>
                  {t('finance.clinic.kpis.percentPending', {
                    percent: apptSummary?.pendingRate || 0,
                  })}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {t('finance.clinic.kpis.billedVsScheduled', {
                    billed: fmtMoney(apptSummary?.billedPendingAmount || 0),
                    scheduled: fmtMoney(apptSummary?.unbilledPendingAmount || 0),
                  })}
                </span>
              </div>
            }
            footerRight={<MiniSparkline values={collectedSpark} color="#d97706" />}
          />

          <KpiStatCard
            label={t('finance.clinic.kpis.completedPending')}
            value={fmtMoney(apptSummary?.completedPendingAmount || 0)}
            valueColor="#ef4444"
            icon={<AlertCircle size={18} />}
            iconColor="#ef4444"
            iconBg="rgba(239, 68, 68, 0.12)"
            onClick={jumpToPendingSection}
            title={t('finance.clinic.kpis.jumpToPending')}
            footerLeft={
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span style={{ fontWeight: 700, color: '#ef4444' }}>
                  {t('finance.clinic.kpis.completedPendingCount', {
                    count: apptSummary?.completedPendingCount || 0,
                  })}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {t('finance.clinic.kpis.jumpToPending')}
                </span>
              </div>
            }
          />
        </div>
      </div>

      {/* ────── Section 2: Inventory & Expense Summary Cards ────── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
            {t('finance.clinic.sections.inventoryExpenseSummary')}
          </h2>
          <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
            {t('finance.clinic.sections.inventoryExpenseSummaryDesc')}
          </p>
        </div>

        <div className="finance-kpi-grid-4">
          <KpiStatCard
            label={t('finance.clinic.kpis.inventoryStockInCost')}
            value={fmtMoney(invExpSummary?.periodInventoryStockInCost || 0)}
            icon={<Package size={18} />}
            iconColor="#7c3aed"
            iconBg="rgba(124, 58, 237, 0.12)"
            footerLeft={
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span style={{ fontWeight: 700, color: '#7c3aed' }}>
                  {t('finance.clinic.kpis.unitsAdded', {
                    count: invExpSummary?.periodUnitsAdded || 0,
                  })}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {t('finance.clinic.kpis.currentStockValue', {
                    value: fmtMoney(invExpSummary?.currentStockValue || 0),
                  })}
                </span>
              </div>
            }
          />

          <KpiStatCard
            label={t('finance.clinic.kpis.clinicExpenses')}
            value={fmtMoney(invExpSummary?.totalExpenses || 0)}
            icon={<Receipt size={18} />}
            iconColor="#ec4899"
            iconBg="rgba(236, 72, 153, 0.12)"
            footerLeft={
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span style={{ fontWeight: 700, color: '#db2777' }}>
                  {t('finance.clinic.kpis.expensesCount', {
                    count: invExpSummary?.expenseCount || 0,
                  })}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {t('finance.clinic.kpis.avgExpense', {
                    amount: fmtMoney(invExpSummary?.avgExpense || 0),
                  })}
                </span>
              </div>
            }
          />

          <KpiStatCard
            label={t('finance.clinic.kpis.totalOutflows')}
            value={fmtMoney(invExpSummary?.totalOutflows || 0)}
            valueColor="#ef4444"
            icon={<ArrowUpRight size={18} />}
            iconColor="#ef4444"
            iconBg="rgba(239, 68, 68, 0.12)"
            footerLeft={
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                  {t('finance.clinic.kpis.invPlusExp')}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {t('finance.clinic.kpis.consumedValue', {
                    amount: fmtMoney(invExpSummary?.periodInventoryConsumedCost || 0),
                  })}
                </span>
              </div>
            }
          />

          <KpiStatCard
            label={t('finance.clinic.kpis.netBalance')}
            value={fmtMoney(invExpSummary?.netClinicBalance || 0)}
            valueColor={(invExpSummary?.netClinicBalance || 0) >= 0 ? '#10b981' : '#ef4444'}
            icon={<Scale size={18} />}
            iconColor={(invExpSummary?.netClinicBalance || 0) >= 0 ? '#10b981' : '#ef4444'}
            iconBg={
              (invExpSummary?.netClinicBalance || 0) >= 0
                ? 'rgba(16, 185, 129, 0.12)'
                : 'rgba(239, 68, 68, 0.12)'
            }
            footerLeft={
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span
                  style={{
                    fontWeight: 700,
                    color: (invExpSummary?.netClinicBalance || 0) >= 0 ? '#059669' : '#ef4444',
                  }}
                >
                  {(invExpSummary?.netClinicBalance || 0) >= 0
                    ? t('finance.clinic.kpis.netSurplus')
                    : t('finance.clinic.kpis.netDeficit')}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {(apptSummary?.directInventorySalesCollected || 0) > 0
                    ? t('finance.clinic.kpis.collectedTotalFoot', {
                        collected: fmtMoney(invExpSummary?.totalRevenueCollected || 0),
                        invSales: fmtMoney(apptSummary?.directInventorySalesCollected || 0),
                      })
                    : t('finance.clinic.kpis.collectedOnlyApptFoot', {
                        collected: fmtMoney(invExpSummary?.totalRevenueCollected || 0),
                        outflows: fmtMoney(invExpSummary?.totalOutflows || 0),
                      })}
                </span>
              </div>
            }
          />
        </div>
      </div>

      {/* ────── Section 3: Primary Financial Charts & Graphs ────── */}
      <div className="finance-overview-charts-grid">
        <ClinicMonthlyTrendChart
          data={overviewData?.monthlyTrend || []}
          trendRange={trendRange}
          onTrendRangeChange={setTrendRange}
          currency={currency}
        />

        <ClinicPaymentDonut
          data={
            overviewData?.paymentDistribution || {
              totalAppointments: 0,
              paidCount: 0,
              partialCount: 0,
              pendingUnpaidCount: 0,
              scheduledOrActiveCount: 0,
              paidPercentage: 0,
              partialPercentage: 0,
              pendingUnpaidPercentage: 0,
              scheduledPercentage: 0,
            }
          }
          collectionRate={apptSummary?.collectionRate || 0}
          completedPendingCount={apptSummary?.completedPendingCount || 0}
          onJumpToCompletedPending={jumpToPendingSection}
        />
      </div>

      {/* ────── Section 4: Outflows Breakdown Charts ────── */}
      <div className="finance-charts-grid">
        <ClinicCategoryBreakdownChart
          title={t('finance.clinic.charts.expensesByCategoryTitle')}
          icon={<Receipt size={16} />}
          iconBg="rgba(236, 72, 153, 0.12)"
          iconColor="#db2777"
          items={expensesBreakdownItems}
          emptyMessage={t('finance.clinic.charts.noExpensesInPeriod')}
          currency={currency}
          locale={currencyLocale}
          headerRight={
            <strong style={{ fontSize: '13.5px', color: 'var(--text-heading)' }}>
              {fmtMoney(invExpSummary?.totalExpenses || 0)}
            </strong>
          }
        />

        <ClinicCategoryBreakdownChart
          title={t('finance.clinic.charts.inventoryByTypeTitle')}
          icon={<Layers size={16} />}
          iconBg="rgba(124, 58, 237, 0.12)"
          iconColor="#7c3aed"
          items={inventoryBreakdownItems}
          emptyMessage={t('finance.clinic.charts.noInventoryData')}
          currency={currency}
          locale={currencyLocale}
          headerRight={
            <strong style={{ fontSize: '13.5px', color: 'var(--text-heading)' }}>
              {fmtMoney(invExpSummary?.periodInventoryStockInCost || 0)}
            </strong>
          }
        />
      </div>

      {/* Collection by Payment Method Strip */}
      {(overviewData?.paymentMethodBreakdown?.length || 0) > 0 && (
        <div
          className="card"
          style={{
            padding: '16px 20px',
            borderRadius: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', fontWeight: 800, color: 'var(--text-heading)' }}>
            <CreditCard size={16} style={{ color: '#2563eb' }} />
            <span>{t('finance.clinic.charts.paymentMethodsTitle')}</span>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))',
              gap: '10px',
            }}
          >
            {overviewData!.paymentMethodBreakdown.map((pm, idx) => (
              <div
                key={pm.method}
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--bg-app)',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '3px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-heading)' }}>
                    {pm.method}
                  </span>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      color: CHART_PALETTE[idx % CHART_PALETTE.length],
                    }}
                  >
                    {pm.percentage}%
                  </span>
                </div>
                <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
                  {fmtMoney(pm.amount)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ────── Section 5: Multi-Branch Comparison Charts & Table (Tenant Admin All Branches) ────── */}
      {isMultiBranchMode && overviewData?.branchCharts && (
        <>
          <div className="finance-charts-grid">
            {renderBranchComparisonChart(
              t('finance.clinic.charts.revenueVsOutflowsByBranch'),
              'revVsOutflow',
            )}
            {renderBranchComparisonChart(
              t('finance.clinic.charts.collectionsVsPendingByBranch'),
              'collVsPending',
            )}
          </div>

          <div className="card" style={{ borderRadius: '16px', overflow: 'hidden' }}>
            <div
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid var(--border-color)',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <Building2 size={18} style={{ color: '#2563eb' }} />
              <div>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
                  {t('finance.clinic.charts.branchPerformanceTitle')}
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                  {t('finance.clinic.charts.branchPerformanceSubtitle')}
                </p>
              </div>
            </div>

            <div className="finance-desktop-table">
              <div className="finance-table-wrap">
                <table className="finance-table">
                  <thead>
                    <tr>
                      <th style={{ width: '16%' }}>{t('finance.clinic.columns.branch')}</th>
                      <th style={{ width: '7%', textAlign: 'center' }}>{t('finance.clinic.columns.appointmentsCount')}</th>
                      <th style={{ width: '11%', textAlign: 'right' }}>{t('finance.clinic.columns.quotedBilled')}</th>
                      <th style={{ width: '11%', textAlign: 'right' }}>{t('finance.clinic.columns.collected')}</th>
                      <th style={{ width: '11%', textAlign: 'right' }}>{t('finance.clinic.columns.pending')}</th>
                      <th style={{ width: '11%', textAlign: 'right' }}>{t('finance.clinic.columns.inventoryCost')}</th>
                      <th style={{ width: '11%', textAlign: 'right' }}>{t('finance.clinic.columns.expenses')}</th>
                      <th style={{ width: '12%', textAlign: 'right' }}>{t('finance.clinic.columns.netBalance')}</th>
                      <th style={{ width: '10%', textAlign: 'right' }}>{t('finance.clinic.columns.collectionRate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overviewData.branchPerformance.map((bp) => (
                      <tr
                        key={bp.branchId}
                        onClick={() => {
                          setSelectedBranchId(bp.branchId);
                          setPendingPage(1);
                        }}
                        style={{ cursor: 'pointer', borderBottom: '1px solid var(--border-subtle, var(--border-color))' }}
                      >
                        <td>
                          <div style={{ fontWeight: 700, color: 'var(--text-heading)' }}>{bp.branchName}</div>
                          {bp.branchCode && (
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              {bp.branchCode}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 600 }}>{bp.appointmentsCount}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(bp.quoted)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#10b981' }}>{fmtMoney(bp.collected)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: bp.pending > 0 ? '#ef4444' : 'var(--text-muted)' }}>
                          {fmtMoney(bp.pending)}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtMoney(bp.inventoryCost)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{fmtMoney(bp.expenses)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: bp.netBalance >= 0 ? '#10b981' : '#ef4444' }}>
                          {fmtMoney(bp.netBalance)}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{bp.collectionRate}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="finance-mobile-cards">
              {overviewData.branchPerformance.map((bp) => (
                <div
                  key={bp.branchId}
                  onClick={() => {
                    setSelectedBranchId(bp.branchId);
                    setPendingPage(1);
                  }}
                  style={{
                    padding: '14px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--bg-app)',
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 800, color: 'var(--text-heading)' }}>{bp.branchName}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                        {bp.branchCode || '—'} • {t('finance.clinic.kpis.appointmentsCount', { count: bp.appointmentsCount })}
                      </div>
                    </div>
                    <span style={{ fontWeight: 800, fontSize: '13px', color: '#2563eb' }}>{bp.collectionRate}%</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px', fontSize: '12px' }}>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '11px' }}>{t('finance.clinic.columns.collected')}</div>
                      <strong style={{ color: '#10b981' }}>{fmtMoney(bp.collected)}</strong>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '11px' }}>{t('finance.clinic.columns.pending')}</div>
                      <strong style={{ color: '#ef4444' }}>{fmtMoney(bp.pending)}</strong>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '11px' }}>{t('finance.clinic.columns.outflows')}</div>
                      <strong>{fmtMoney(bp.outflows)}</strong>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '11px' }}>{t('finance.clinic.columns.netBalance')}</div>
                      <strong style={{ color: bp.netBalance >= 0 ? '#10b981' : '#ef4444' }}>{fmtMoney(bp.netBalance)}</strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* ────── Section 6: Pending Payments (Completed Appointments) ────── */}
      <div ref={pendingSectionRef} className="card" style={{ borderRadius: '16px', overflow: 'hidden' }}>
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
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
                  {t('finance.clinic.pending.title')}
                </h3>
                {pendingData && (
                  <span
                    style={{
                      padding: '3px 10px',
                      borderRadius: '999px',
                      backgroundColor: 'rgba(239, 68, 68, 0.12)',
                      color: '#ef4444',
                      fontSize: '11.5px',
                      fontWeight: 700,
                    }}
                  >
                    {t('finance.clinic.pending.pendingBadge', {
                      count: pendingData.summary.totalPendingCount,
                      amount: fmtMoney(pendingData.summary.totalPendingAmount),
                    })}
                  </span>
                )}
              </div>
              <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {t('finance.clinic.pending.subtitle')}
              </p>
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              {(
                [
                  { key: 'ALL', label: t('finance.clinic.pending.allPending') },
                  { key: 'UNPAID', label: t('finance.clinic.pending.unpaidOnly') },
                  { key: 'PARTIAL', label: t('finance.clinic.pending.partialOnly') },
                ] as const
              ).map((pill) => {
                const active = pendingStateFilter === pill.key;
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => {
                      setPendingStateFilter(pill.key);
                      setPendingPage(1);
                    }}
                    style={{
                      minHeight: '38px',
                      padding: '0 12px',
                      borderRadius: '9px',
                      fontSize: '12px',
                      fontWeight: active ? 700 : 600,
                      border: active ? '1px solid #2563eb' : '1px solid var(--border-color)',
                      backgroundColor: active ? 'rgba(37, 99, 235, 0.1)' : 'var(--bg-app)',
                      color: active ? '#2563eb' : 'var(--text-muted)',
                      cursor: 'pointer',
                    }}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="finance-card-controls" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: '1 1 240px', minWidth: '200px' }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="text"
                className="input"
                value={pendingSearch}
                onChange={(e) => setPendingSearch(e.target.value)}
                placeholder={t('finance.clinic.pending.searchPlaceholder')}
                style={{ paddingLeft: '36px', minHeight: '40px', width: '100%' }}
              />
            </div>

            <div style={{ minWidth: '185px' }}>
              <SearchableSelect
                options={doctorOptions}
                value={pendingDoctorId}
                onChange={(val) => {
                  setPendingDoctorId(val);
                  setPendingPage(1);
                }}
                icon={<Users size={14} style={{ color: 'var(--text-muted)' }} />}
              />
            </div>
          </div>
        </div>

        {pendingLoading ? (
          <div style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
            {t('common.loading', 'Loading...')}
          </div>
        ) : !pendingData?.items?.length ? (
          <div style={{ padding: '40px 20px', textAlign: 'center' }}>
            <CheckCircle2 size={34} style={{ color: '#10b981', margin: '0 auto 10px' }} />
            <div style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--text-heading)' }}>
              {t('finance.clinic.pending.emptyTitle')}
            </div>
            <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
              {t('finance.clinic.pending.emptyDesc')}
            </div>
          </div>
        ) : (
          <>
            <div className="finance-desktop-table">
              <div className="finance-table-wrap">
                <table className="finance-table">
                  <thead>
                    <tr>
                      <th style={{ width: '13%' }}>{t('finance.clinic.columns.appointment')}</th>
                      <th style={{ width: '10%' }}>{t('finance.clinic.columns.date')}</th>
                      <th style={{ width: '16%' }}>{t('finance.clinic.columns.patient')}</th>
                      <th style={{ width: '13%' }}>{t('finance.clinic.columns.doctor')}</th>
                      <th style={{ width: '10%', textAlign: 'right' }}>{t('finance.clinic.columns.quotedBilled')}</th>
                      <th style={{ width: '11%', textAlign: 'right' }}>{t('finance.clinic.columns.collected')}</th>
                      <th style={{ width: '10%', textAlign: 'right' }}>{t('finance.clinic.columns.pending')}</th>
                      <th style={{ width: '8%', textAlign: 'center' }}>{t('finance.clinic.columns.status')}</th>
                      <th style={{ width: '9%', textAlign: 'right' }}>{t('finance.clinic.columns.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingData.items.map((row) => {
                      const badgeStyle = getPaymentBadgeStyle(row.paymentState);
                      return (
                        <tr
                          key={row.id}
                          style={{ borderBottom: '1px solid var(--border-subtle, var(--border-color))' }}
                        >
                          <td>
                            <div style={{ fontFamily: 'monospace', fontWeight: 700, color: '#2563eb', fontSize: '12.5px' }}>
                              {row.appointmentNumber}
                            </div>
                            {row.branchCode && isMultiBranchMode && (
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                {row.branchCode}
                              </div>
                            )}
                          </td>
                          <td>
                            <div style={{ fontWeight: 600 }}>{formatDate(row.date, { locale: dateLocale })}</div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{row.startTime}</div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 700, color: 'var(--text-heading)' }}>{row.patientName}</div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              {row.patientRecordNumber}
                            </div>
                          </td>
                          <td style={{ fontWeight: 600 }}>{row.doctorName}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(row.quoted)}</td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ fontWeight: 700, color: '#10b981' }}>{fmtMoney(row.collected)}</div>
                            {row.advanceUsed > 0 && (
                              <div style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>
                                {t('finance.clinic.appointments.advanceLabel')}: {fmtMoney(row.advanceUsed)}
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 800, color: '#ef4444' }}>
                            {fmtMoney(row.pending)}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <span
                              style={{
                                display: 'inline-block',
                                padding: '3px 8px',
                                borderRadius: '999px',
                                fontSize: '11px',
                                fontWeight: 700,
                                backgroundColor: badgeStyle.bg,
                                color: badgeStyle.color,
                                border: `1px solid ${badgeStyle.border}`,
                              }}
                            >
                              {t(`finance.clinic.states.${row.paymentState}`)}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <button
                                type="button"
                                title={t('finance.clinic.pending.viewBreakdown')}
                                onClick={() =>
                                  setPreviewAppt({
                                    appointmentId: row.appointmentId,
                                    appointmentNumber: row.appointmentNumber,
                                    patientName: row.patientName,
                                    doctorName: row.doctorName,
                                    date: row.date,
                                    quoted: row.quoted,
                                    collected: row.collected,
                                    pending: row.pending,
                                  })
                                }
                                style={{
                                  width: '32px',
                                  height: '32px',
                                  borderRadius: '8px',
                                  border: '1px solid var(--border-color)',
                                  backgroundColor: 'var(--bg-app)',
                                  color: 'var(--text-main)',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer',
                                }}
                              >
                                <Eye size={14} />
                              </button>
                              <button
                                type="button"
                                title={t('finance.clinic.pending.collectPayment')}
                                onClick={() => navigate(`/clinic/appointments/${row.appointmentId}/income`)}
                                style={{
                                  width: '32px',
                                  height: '32px',
                                  borderRadius: '8px',
                                  border: '1px solid rgba(37, 99, 235, 0.3)',
                                  backgroundColor: 'rgba(37, 99, 235, 0.1)',
                                  color: '#2563eb',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer',
                                }}
                              >
                                <ExternalLink size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="finance-mobile-cards">
              {pendingData.items.map((row) => {
                const badgeStyle = getPaymentBadgeStyle(row.paymentState);
                return (
                  <div
                    key={row.id}
                    style={{
                      padding: '14px',
                      borderRadius: '12px',
                      backgroundColor: 'var(--bg-app)',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                      <div>
                        <div style={{ fontFamily: 'monospace', fontWeight: 700, color: '#2563eb', fontSize: '12.5px' }}>
                          {row.appointmentNumber} • {formatDate(row.date, { locale: dateLocale })}
                        </div>
                        <div style={{ fontWeight: 800, color: 'var(--text-heading)', marginTop: '2px' }}>
                          {row.patientName}
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                          Dr. {row.doctorName}
                          {row.branchName ? ` • ${row.branchCode || row.branchName}` : ''}
                        </div>
                      </div>
                      <span
                        style={{
                          padding: '3px 9px',
                          borderRadius: '999px',
                          fontSize: '11px',
                          fontWeight: 700,
                          backgroundColor: badgeStyle.bg,
                          color: badgeStyle.color,
                          border: `1px solid ${badgeStyle.border}`,
                          flexShrink: 0,
                        }}
                      >
                        {t(`finance.clinic.states.${row.paymentState}`)}
                      </span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px', fontSize: '12px' }}>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{t('finance.clinic.columns.quotedBilled')}</div>
                        <strong>{fmtMoney(row.quoted)}</strong>
                      </div>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{t('finance.clinic.columns.collected')}</div>
                        <strong style={{ color: '#10b981' }}>{fmtMoney(row.collected)}</strong>
                      </div>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{t('finance.clinic.columns.pending')}</div>
                        <strong style={{ color: '#ef4444' }}>{fmtMoney(row.pending)}</strong>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() =>
                          setPreviewAppt({
                            appointmentId: row.appointmentId,
                            appointmentNumber: row.appointmentNumber,
                            patientName: row.patientName,
                            doctorName: row.doctorName,
                            date: row.date,
                            quoted: row.quoted,
                            collected: row.collected,
                            pending: row.pending,
                          })
                        }
                        style={{ flex: 1, minHeight: '40px', fontSize: '12.5px', fontWeight: 600 }}
                      >
                        {t('finance.clinic.pending.viewBreakdown')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => navigate(`/clinic/appointments/${row.appointmentId}/income`)}
                        style={{ flex: 1, minHeight: '40px', fontSize: '12.5px', fontWeight: 700 }}
                      >
                        {t('finance.clinic.pending.collectPayment')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {pendingData.pagination.totalItems > 0 && (
              <Pagination
                currentPage={pendingData.pagination.page}
                totalPages={pendingData.pagination.totalPages}
                totalItems={pendingData.pagination.totalItems}
                pageSize={pendingData.pagination.pageSize}
                pageSizeOptions={[10, 25, 50, 100]}
                onPageChange={(p) => setPendingPage(p)}
                onPageSizeChange={(sz) => {
                  setPendingPageSize(sz);
                  setPendingPage(1);
                }}
              />
            )}
          </>
        )}
      </div>

      {/* ────── Appointment Breakdown Modal ────── */}
      <ClinicAppointmentFinanceModal
        preview={previewAppt}
        currency={currency}
        onClose={() => setPreviewAppt(null)}
        onOpenIncomePage={(appointmentId) => {
          setPreviewAppt(null);
          navigate(`/clinic/appointments/${appointmentId}/income`);
        }}
      />
    </div>
  );
};
