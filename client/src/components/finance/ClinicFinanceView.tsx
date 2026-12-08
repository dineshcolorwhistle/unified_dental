import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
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
import { ClinicMonthlyTrendChart } from './ClinicMonthlyTrendChart';
import { ClinicPaymentDonut } from './ClinicPaymentDonut';
import { ClinicCategoryBreakdownChart } from './ClinicCategoryBreakdownChart';
import {
  ClinicAppointmentFinanceModal,
  type AppointmentFinanceSummaryPreview,
} from './ClinicAppointmentFinanceModal';
import { formatCompactAxisValue } from './chartUtils';
import { SearchableSelect } from '../common/SearchableSelect';
import { DateRangePicker, type DateRange } from '../common/DateRangePicker';
import { Pagination } from '../common/Pagination';
import { Tooltip } from '../common/Tooltip';
import {
  ActionWellButton,
  AppIcon,
  BentoCard,
  EmptyState,
  IconWell,
  PageHeader,
  SegmentedTabs,
  StageBadge,
  type StageVariant,
} from '../ui';

interface BranchOption {
  id: string;
  name: string;
  code?: string | null;
}

const BREAKDOWN_BAR_CLASSES = [
  'bg-light-primary',
  'bg-success',
  'bg-light-secondary',
  'bg-warning',
  'bg-light-error',
];

function getPaymentBadgeVariant(state: ClinicAppointmentPaymentState | string): StageVariant {
  switch (state) {
    case 'PAID':
    case 'COMPLETED':
      return 'emerald';
    case 'PARTIAL':
    case 'IN_PROGRESS':
      return 'amber';
    case 'PENDING':
    case 'UNPAID':
      return 'rose';
    default:
      return 'blue';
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

  // Global Header Controls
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

  // Overview & Branch Performance Pagination State
  const [overviewData, setOverviewData] = useState<ClinicFinanceOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [branchPage, setBranchPage] = useState(1);
  const [branchPageSize, setBranchPageSize] = useState(10);

  // Pending Payments State
  const [pendingData, setPendingData] = useState<ClinicPendingPaymentsResponse | null>(null);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingStateFilter, setPendingStateFilter] = useState<'ALL' | 'UNPAID' | 'PARTIAL'>('ALL');
  const [pendingDoctorId, setPendingDoctorId] = useState<string>('all');
  const [pendingSearch, setPendingSearch] = useState('');
  const [debouncedPendingSearch, setDebouncedPendingSearch] = useState('');
  const [pendingPage, setPendingPage] = useState(1);
  const [pendingPageSize, setPendingPageSize] = useState(10);

  // Modal & Scroll Anchor
  const [previewAppt, setPreviewAppt] = useState<AppointmentFinanceSummaryPreview | null>(null);
  const pendingSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedPendingSearch(pendingSearch);
      setPendingPage(1);
    }, 280);
    return () => clearTimeout(id);
  }, [pendingSearch]);

  // Load Clinic Branches for Tenant Admin filter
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

  // Derived Header & Dropdown Options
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
    branches.forEach((b) =>
      opts.push({ value: b.id, label: b.code ? `${b.name} (${b.code})` : b.name }),
    );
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
    setBranchPage(1);
  };

  const handleRefreshAll = () => {
    fetchOverview();
    fetchPendingPayments();
  };

  const jumpToPendingSection = () => {
    pendingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Summary Derived Data
  const apptSummary = overviewData?.appointmentSummary;
  const invExpSummary = overviewData?.inventoryExpenseSummary;
  const branchPerformance = overviewData?.branchPerformance || [];
  const isMultiBranchMode = Boolean(
    isTenantAdmin && overviewData?.scope?.isAllBranches && branchPerformance.length > 0,
  );

  // Branch Performance client-side pagination (Rule 11)
  const branchTotalItems = branchPerformance.length;
  const branchTotalPages = Math.max(1, Math.ceil(branchTotalItems / branchPageSize));
  const safeBranchPage = Math.min(branchPage, branchTotalPages);
  const paginatedBranches = useMemo(
    () =>
      branchPerformance.slice(
        (safeBranchPage - 1) * branchPageSize,
        safeBranchPage * branchPageSize,
      ),
    [branchPerformance, safeBranchPage, branchPageSize],
  );

  const expensesBreakdownItems = useMemo(
    () =>
      (overviewData?.expensesByCategory || []).map((c, idx) => ({
        key: c.categoryId,
        label: c.categoryName,
        amount: c.amount,
        percentage: c.percentage,
        sublabel: t('finance.clinic.charts.entriesCount', { count: c.count }),
        barClass: BREAKDOWN_BAR_CLASSES[idx % BREAKDOWN_BAR_CLASSES.length],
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
        caption: t('finance.clinic.charts.stockInVsConsumed', {
          stockIn: fmtMoney(pt.stockInCost),
          consumed: fmtMoney(pt.consumedCost),
          onHand: fmtMoney(pt.currentStockValue),
        }),
        barClass: idx % 2 === 0 ? 'bg-success' : 'bg-light-secondary',
      })),
    [overviewData?.inventoryByProductType, fmtMoney, t],
  );

  // Branch Bar Comparison Panel Builder (Dual mini bar comparisons matching design mockup)
  const renderBranchComparisonCard = () => {
    const revOutData = overviewData?.branchCharts?.revenueVsOutflowsByBranch || [];
    const collPendData = overviewData?.branchCharts?.collectionsVsPendingByBranch || [];
    if (!revOutData.length && !collPendData.length) return null;

    const revMax = Math.max(
      ...revOutData.flatMap((d) => [d.collected || 0, d.outflows || 0]),
      1,
    );
    const collMax = Math.max(
      ...collPendData.flatMap((d) => [d.collected || 0, d.pending || 0]),
      1,
    );
    const badgeText =
      branchPerformance.length === 1
        ? branchPerformance[0].branchCode || branchPerformance[0].branchName
        : t('finance.clinic.charts.branchesCount', { count: branchPerformance.length });

    return (
      <BentoCard padding="md" className="lg:col-span-5 flex flex-col justify-between gap-4 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-headline-md text-light-on-surface truncate">
            {t('finance.clinic.charts.branchRevenueVsOutflows')}
          </h2>
          <span className="px-2.5 py-0.5 rounded-full bg-stage-slate-bg border border-hairline-border font-mono text-label-sm text-light-on-surface-variant shrink-0">
            {badgeText}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 flex-1">
          {/* Collected vs Outflows */}
          <div className="rounded-md bg-stage-slate-bg border border-hairline-border p-3.5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-sm text-light-on-surface-variant font-semibold">
                {t('finance.clinic.charts.collectedVsOutflowsShort')}
              </span>
            </div>

            <div className="overflow-x-auto no-scrollbar">
              <div className="h-28 flex items-end justify-center gap-4 border-b border-hairline-border pb-2 px-1 min-w-fit">
                {revOutData.map((row) => {
                  const collH = Math.max(4, Math.round(((row.collected || 0) / revMax) * 96));
                  const outH = Math.max(4, Math.round(((row.outflows || 0) / revMax) * 96));
                  return (
                    <div
                      key={row.branchName}
                      className="flex flex-col items-center gap-1 shrink-0"
                    >
                      <div className="flex items-end gap-2 h-24">
                        <div
                          className="w-6 rounded-t-sm bg-success transition-all duration-300"
                          style={{ height: `${row.collected > 0 ? collH : 3}px` }}
                          title={`${row.branchName}: ${fmtMoney(row.collected)}`}
                        />
                        <div
                          className="w-6 rounded-t-sm bg-light-error transition-all duration-300"
                          style={{ height: `${row.outflows > 0 ? outH : 3}px` }}
                          title={`${row.branchName}: ${fmtMoney(row.outflows)}`}
                        />
                      </div>
                      {revOutData.length > 1 && (
                        <span className="font-mono text-[10px] text-light-on-surface-variant font-semibold">
                          {row.branchName}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 font-body text-body-sm tabular-nums">
              <span className="inline-flex items-center gap-1.5 text-stage-emerald-text font-medium">
                <span className="w-2 h-2 rounded-full bg-success shrink-0" />
                <span>
                  {formatCompactAxisValue(
                    revOutData.reduce((s, d) => s + (d.collected || 0), 0),
                  )}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-light-error font-medium">
                <span className="w-2 h-2 rounded-full bg-light-error shrink-0" />
                <span>
                  {formatCompactAxisValue(
                    revOutData.reduce((s, d) => s + (d.outflows || 0), 0),
                  )}
                </span>
              </span>
            </div>
          </div>

          {/* Collected vs Pending */}
          <div className="rounded-md bg-stage-slate-bg border border-hairline-border p-3.5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-sm text-light-on-surface-variant font-semibold">
                {t('finance.clinic.charts.collectedVsPendingShort')}
              </span>
            </div>

            <div className="overflow-x-auto no-scrollbar">
              <div className="h-28 flex items-end justify-center gap-4 border-b border-hairline-border pb-2 px-1 min-w-fit">
                {collPendData.map((row) => {
                  const collH = Math.max(4, Math.round(((row.collected || 0) / collMax) * 96));
                  const pendH = Math.max(4, Math.round(((row.pending || 0) / collMax) * 96));
                  return (
                    <div
                      key={row.branchName}
                      className="flex flex-col items-center gap-1 shrink-0"
                    >
                      <div className="flex items-end gap-2 h-24">
                        <div
                          className="w-6 rounded-t-sm bg-light-primary transition-all duration-300"
                          style={{ height: `${row.collected > 0 ? collH : 3}px` }}
                          title={`${row.branchName}: ${fmtMoney(row.collected)}`}
                        />
                        <div
                          className="w-6 rounded-t-sm bg-warning transition-all duration-300"
                          style={{ height: `${row.pending > 0 ? pendH : 3}px` }}
                          title={`${row.branchName}: ${fmtMoney(row.pending)}`}
                        />
                      </div>
                      {collPendData.length > 1 && (
                        <span className="font-mono text-[10px] text-light-on-surface-variant font-semibold">
                          {row.branchName}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 font-body text-body-sm tabular-nums">
              <span className="inline-flex items-center gap-1.5 text-light-primary font-medium">
                <span className="w-2 h-2 rounded-full bg-light-primary shrink-0" />
                <span>
                  {formatCompactAxisValue(
                    collPendData.reduce((s, d) => s + (d.collected || 0), 0),
                  )}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-stage-amber-text font-medium">
                <span className="w-2 h-2 rounded-full bg-warning shrink-0" />
                <span>
                  {formatCompactAxisValue(
                    collPendData.reduce((s, d) => s + (d.pending || 0), 0),
                  )}
                </span>
              </span>
            </div>
          </div>
        </div>
      </BentoCard>
    );
  };

  const pendingStateTabItems = useMemo(
    () => [
      { key: 'ALL' as const, label: t('finance.clinic.pending.allPending') },
      { key: 'UNPAID' as const, label: t('finance.clinic.pending.unpaidOnly') },
      { key: 'PARTIAL' as const, label: t('finance.clinic.pending.partialOnly') },
    ],
    [t],
  );

  const netBalance = invExpSummary?.netClinicBalance ?? 0;
  const isNetSurplus = netBalance >= 0;
  const collectionPctClamped = Math.min(100, Math.max(0, apptSummary?.collectionRate ?? 0));

  return (
    <div className="flex flex-col gap-5">
      {/* ────── Page Header & Scope Selectors ────── */}
      <PageHeader
        elevated
        title={t('finance.clinic.title')}
        titleBadge={
          <StageBadge variant="emerald" size="sm" showDot>
            {t('finance.clinic.liveSync')}
          </StageBadge>
        }
        subtitle={`${headerBranchLabel} • ${t('finance.clinic.subtitle')}`}
        leadingIcon={<IconWell icon="account_balance" variant="emerald" size="lg" />}
        actions={
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            {isTenantAdmin && (
              <div className="w-full sm:w-[210px]">
                <SearchableSelect
                  options={branchOptions}
                  value={selectedBranchId}
                  onChange={(val) => {
                    setSelectedBranchId(val || 'all');
                    setPendingPage(1);
                    setBranchPage(1);
                  }}
                  placeholder={t('finance.clinic.allBranches')}
                />
              </div>
            )}

            <div className="w-full sm:w-auto">
              <DateRangePicker
                value={dateRange}
                onChange={(r) => {
                  setDateRange(r);
                  setPendingPage(1);
                  setBranchPage(1);
                }}
              />
            </div>

            {hasActiveGlobalFilters && (
              <button
                type="button"
                onClick={handleResetGlobalFilters}
                className="ui-btn-secondary !min-h-[42px]"
              >
                <AppIcon name="restart_alt" size="sm" />
                <span>{t('finance.clinic.reset')}</span>
              </button>
            )}

            <Tooltip content={t('common.refresh', 'Refresh')}>
              <button
                type="button"
                onClick={handleRefreshAll}
                aria-label={t('common.refresh', 'Refresh')}
                className="ui-btn-secondary !px-3 !min-h-[42px]"
              >
                <AppIcon name="refresh" size="md" />
              </button>
            </Tooltip>
          </div>
        }
      />

      {/* ────── Executive Net Position + 2×2 Financial Breakdown Grid ────── */}
      {overviewLoading && !overviewData ? (
        <BentoCard padding="lg" className="py-14 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
          <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
          <span className="font-body text-body-sm">{t('common.loading', 'Loading...')}</span>
        </BentoCard>
      ) : overviewData && apptSummary && invExpSummary ? (
        <>
          <section
            aria-label={t('finance.clinic.sections.appointmentSummary')}
            className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
          >
            {/* Left Hero Ledger Card (4 cols) */}
            <BentoCard
              radius="xl"
              padding="md"
              className="lg:col-span-4 flex flex-col justify-between gap-4 min-w-0"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold">
                    {t('finance.clinic.kpis.netBalance')}
                  </span>
                  <StageBadge variant={isNetSurplus ? 'emerald' : 'rose'} size="sm">
                    {isNetSurplus
                      ? t('finance.clinic.kpis.netSurplus')
                      : t('finance.clinic.kpis.netDeficit')}
                  </StageBadge>
                </div>

                <div
                  className={`font-display text-display-lg tabular-nums leading-tight break-words ${
                    isNetSurplus ? 'text-stage-emerald-text' : 'text-stage-rose-text'
                  }`}
                >
                  {fmtMoney(netBalance)}
                </div>

                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {invExpSummary.directInventorySalesCollected > 0
                    ? t('finance.clinic.kpis.collectedTotalFoot', {
                        collected: fmtMoney(invExpSummary.totalRevenueCollected),
                        invSales: fmtMoney(invExpSummary.directInventorySalesCollected),
                      })
                    : t('finance.clinic.kpis.collectedOnlyApptFoot', {
                        collected: fmtMoney(invExpSummary.totalRevenueCollected),
                        outflows: fmtMoney(invExpSummary.totalOutflows),
                      })}
                </p>
              </div>

              <div className="space-y-2.5 pt-3 border-t border-hairline-border">
                <div className="flex items-center justify-between gap-2 font-body text-body-sm">
                  <span className="text-light-on-surface-variant">
                    {t('finance.clinic.kpis.totalQuotedShort', {
                      count: apptSummary.totalAppointments,
                    })}
                  </span>
                  <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                    {fmtMoney(apptSummary.totalQuoted)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 font-body text-body-sm">
                  <span className="text-light-on-surface-variant">
                    {t('finance.clinic.kpis.totalOutflowsShort')}
                  </span>
                  <span className="font-mono font-semibold text-light-error tabular-nums">
                    {fmtMoney(invExpSummary.totalOutflows)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 font-body text-body-sm">
                  <span className="text-light-on-surface-variant inline-flex items-center gap-1.5">
                    <span>{t('finance.clinic.kpis.completedPending')}</span>
                    {apptSummary.completedPendingCount > 0 && (
                      <StageBadge variant="rose" size="sm" className="!py-0 !px-1.5 font-mono">
                        {apptSummary.completedPendingCount}
                      </StageBadge>
                    )}
                  </span>
                  {apptSummary.completedPendingAmount > 0 ? (
                    <button
                      type="button"
                      onClick={jumpToPendingSection}
                      className="font-mono font-semibold text-stage-rose-text hover:underline tabular-nums inline-flex items-center gap-1"
                    >
                      <span>{fmtMoney(apptSummary.completedPendingAmount)}</span>
                      <AppIcon name="arrow_forward" size="xs" />
                    </button>
                  ) : (
                    <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                      {fmtMoney(apptSummary.completedPendingAmount)}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between font-label text-label-sm">
                  <span className="text-light-on-surface-variant">
                    {t('finance.clinic.charts.appointmentCollectionRate')}
                  </span>
                  <span className="font-mono text-light-primary font-semibold tabular-nums">
                    {apptSummary.collectionRate}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-well overflow-hidden">
                  <div
                    className="h-full rounded-full bg-light-primary transition-all duration-300"
                    style={{ width: `${collectionPctClamped}%` }}
                  />
                </div>
              </div>
            </BentoCard>

            {/* Right 2×2 Financial Breakdown Grid (8 cols) */}
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
              {/* 1. Collected Amount */}
              <BentoCard padding="md" className="flex flex-col justify-between gap-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold truncate">
                    {t('finance.clinic.kpis.collectedAmount')}
                  </span>
                  <IconWell icon="check_circle" variant="emerald" size="md" />
                </div>
                <div className="font-display text-display-lg text-stage-emerald-text tabular-nums leading-tight break-words">
                  {fmtMoney(apptSummary.totalCollected)}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-hairline-border font-body text-body-sm">
                  <span className="text-stage-emerald-text font-medium tabular-nums">
                    {t('finance.clinic.kpis.percentCollected', {
                      percent: apptSummary.collectionRate,
                    })}
                  </span>
                  <span className="text-light-on-surface-variant tabular-nums">
                    {apptSummary.advanceCollected > 0
                      ? t('finance.clinic.kpis.directAndAdvance', {
                          direct: fmtMoney(apptSummary.directCollected),
                          advance: fmtMoney(apptSummary.advanceCollected),
                        })
                      : t('finance.clinic.kpis.directOnly', {
                          direct: fmtMoney(apptSummary.directCollected),
                        })}
                  </span>
                </div>
              </BentoCard>

              {/* 2. Pending Amount */}
              <BentoCard padding="md" className="flex flex-col justify-between gap-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold truncate">
                    {t('finance.clinic.kpis.pendingAmount')}
                  </span>
                  <IconWell icon="pending_actions" variant="amber" size="md" />
                </div>
                <div className="font-display text-display-lg text-stage-amber-text tabular-nums leading-tight break-words">
                  {fmtMoney(apptSummary.totalPending)}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-hairline-border font-body text-body-sm">
                  <span className="text-stage-amber-text font-medium tabular-nums">
                    {t('finance.clinic.kpis.percentPending', {
                      percent: apptSummary.pendingRate,
                    })}
                  </span>
                  <span className="text-light-on-surface-variant tabular-nums">
                    {apptSummary.billedPendingAmount > 0
                      ? t('finance.clinic.kpis.billedVsScheduled', {
                          billed: fmtMoney(apptSummary.billedPendingAmount),
                          scheduled: fmtMoney(apptSummary.unbilledPendingAmount),
                        })
                      : t('finance.clinic.kpis.scheduledShort', {
                          amount: fmtMoney(apptSummary.unbilledPendingAmount),
                        })}
                  </span>
                </div>
              </BentoCard>

              {/* 3. Inventory Stock-In Cost */}
              <BentoCard padding="md" className="flex flex-col justify-between gap-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold truncate">
                    {t('finance.clinic.kpis.inventoryStockInCost')}
                  </span>
                  <IconWell icon="inventory_2" variant="violet" size="md" />
                </div>
                <div className="font-display text-display-lg text-light-on-surface tabular-nums leading-tight break-words">
                  {fmtMoney(invExpSummary.periodInventoryStockInCost)}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-hairline-border font-body text-body-sm">
                  <span className="text-stage-violet-text font-medium tabular-nums">
                    {t('finance.clinic.kpis.unitsAdded', {
                      count: invExpSummary.periodUnitsAdded,
                    })}
                  </span>
                  <span className="text-light-on-surface-variant tabular-nums">
                    {t('finance.clinic.kpis.onHandShort', {
                      value: fmtMoney(invExpSummary.currentStockValue),
                    })}
                  </span>
                </div>
              </BentoCard>

              {/* 4. Clinic Expenses */}
              <BentoCard padding="md" className="flex flex-col justify-between gap-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold truncate">
                    {t('finance.clinic.kpis.clinicExpenses')}
                  </span>
                  <IconWell icon="receipt_long" variant="rose" size="md" />
                </div>
                <div className="font-display text-display-lg text-light-on-surface tabular-nums leading-tight break-words">
                  {fmtMoney(invExpSummary.totalExpenses)}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-hairline-border font-body text-body-sm">
                  <span className="text-light-error font-medium tabular-nums">
                    {t('finance.clinic.kpis.expensesCount', {
                      count: invExpSummary.expenseCount,
                    })}
                  </span>
                  <span className="text-light-on-surface-variant tabular-nums">
                    {t('finance.clinic.kpis.avgShort', {
                      amount: fmtMoney(invExpSummary.avgExpense),
                    })}
                  </span>
                </div>
              </BentoCard>
            </div>
          </section>

          {/* ────── Performance Trend & Payment Status Split (8 + 4) ────── */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-8 min-w-0">
              <ClinicMonthlyTrendChart
                data={overviewData.monthlyTrend}
                trendRange={trendRange}
                onTrendRangeChange={setTrendRange}
                currency={currency}
              />
            </div>

            <div className="lg:col-span-4 min-w-0">
              <ClinicPaymentDonut
                data={overviewData.paymentDistribution}
                collectionRate={apptSummary.collectionRate}
                completedPendingCount={apptSummary.completedPendingCount}
                onJumpToCompletedPending={jumpToPendingSection}
              />
            </div>
          </section>

          {/* ────── Category, Inventory & Payment Methods 3-Column Strip ────── */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
            <ClinicCategoryBreakdownChart
              title={t('finance.clinic.charts.expensesByCategoryTitle')}
              iconName="receipt_long"
              iconVariant="rose"
              headerRight={
                <span className="font-mono text-mono-md font-semibold text-light-on-surface tabular-nums">
                  {fmtMoney(invExpSummary.totalExpenses)}
                </span>
              }
              items={expensesBreakdownItems}
              emptyMessage={t('finance.clinic.charts.noExpensesInPeriod')}
              currency={currency}
              locale={currencyLocale}
            />

            <ClinicCategoryBreakdownChart
              title={t('finance.clinic.charts.inventoryByTypeTitle')}
              iconName="inventory_2"
              iconVariant="violet"
              headerRight={
                <span className="font-mono text-mono-md font-semibold text-light-on-surface tabular-nums">
                  {fmtMoney(invExpSummary.periodInventoryStockInCost)}
                </span>
              }
              items={inventoryBreakdownItems}
              emptyMessage={t('finance.clinic.charts.noInventoryData')}
              currency={currency}
              locale={currencyLocale}
            />

            <BentoCard padding="md" className="flex flex-col gap-3.5 min-w-0 h-full">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <IconWell icon="credit_card" variant="blue" size="sm" iconSize="md" />
                  <h3 className="font-headline text-title-md text-light-on-surface truncate">
                    {t('finance.clinic.charts.paymentMethodsTitle')}
                  </h3>
                </div>
              </div>

              {!overviewData.paymentMethodBreakdown.length ? (
                <div className="flex-1 flex items-center">
                  <EmptyState
                    icon="credit_card"
                    title={t('finance.clinic.charts.noPaymentMethods')}
                    className="w-full py-6"
                  />
                </div>
              ) : (
                <div className="space-y-2.5">
                  {overviewData.paymentMethodBreakdown.map((pm) => (
                    <div
                      key={pm.method}
                      className="rounded-md border border-hairline-border bg-stage-slate-bg p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-body text-body-sm text-light-on-surface-variant truncate">
                          {pm.method}
                          <span className="ml-1.5 text-label-sm">
                            ({t('finance.clinic.charts.entriesCount', { count: pm.count })})
                          </span>
                        </div>
                        <div className="font-mono text-title-md font-bold text-light-on-surface tabular-nums mt-0.5">
                          {fmtMoney(pm.amount)}
                        </div>
                      </div>
                      <StageBadge variant="blue" size="sm" className="font-mono shrink-0">
                        {pm.percentage}%
                      </StageBadge>
                    </div>
                  ))}
                </div>
              )}
            </BentoCard>
          </section>

          {/* ────── Branch Comparison Chart & Performance Table Split (5 + 7) ────── */}
          {isMultiBranchMode && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {renderBranchComparisonCard()}

              <BentoCard
                padding="none"
                className="lg:col-span-7 flex flex-col justify-between overflow-hidden min-w-0"
              >
                <div className="p-5 border-b border-hairline-border flex items-start gap-3">
                  <IconWell icon="apartment" variant="blue" size="sm" iconSize="md" />
                  <div className="min-w-0">
                    <h2 className="font-headline text-headline-md text-light-on-surface leading-snug">
                      {t('finance.clinic.charts.branchPerformanceTitle')}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                      {t('finance.clinic.charts.branchPerformanceCompactSubtitle')}
                    </p>
                  </div>
                </div>

                {/* Desktop Table (>= md) */}
                <div className="hidden md:block overflow-x-auto flex-1">
                  <table className="w-full min-w-[580px] text-left border-collapse">
                    <thead>
                      <tr className="border-b border-hairline-border bg-stage-slate-bg">
                        <th className="py-2.5 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('finance.clinic.columns.branch')}
                        </th>
                        <th className="py-2.5 px-2.5 text-center font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('finance.clinic.columns.appointmentsCount')}
                        </th>
                        <th className="py-2.5 px-2.5 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('finance.clinic.columns.quotedBilled')}
                        </th>
                        <th className="py-2.5 px-2.5 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('finance.clinic.columns.collected')}
                        </th>
                        <th className="py-2.5 px-2.5 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('finance.clinic.columns.pending')}
                        </th>
                        <th className="py-2.5 px-2.5 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('finance.clinic.columns.netBalance')}
                        </th>
                        <th className="py-2.5 px-4 text-right font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('finance.clinic.columns.collectionRate')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline-border font-body text-body-sm">
                      {paginatedBranches.map((bp) => (
                        <tr
                          key={bp.branchId}
                          className="hover:bg-slate-well/50 transition-colors duration-state-change"
                        >
                          <td className="py-3 px-4 align-middle">
                            <div className="font-semibold text-light-on-surface">{bp.branchName}</div>
                            {bp.branchCode && (
                              <div className="font-mono text-label-sm text-light-on-surface-variant">
                                {bp.branchCode}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-2.5 align-middle text-center font-mono font-semibold text-light-on-surface tabular-nums">
                            {bp.appointmentsCount}
                          </td>
                          <td className="py-3 px-2.5 align-middle font-mono font-medium text-light-on-surface tabular-nums">
                            {fmtMoney(bp.quoted)}
                          </td>
                          <td className="py-3 px-2.5 align-middle font-mono font-semibold text-stage-emerald-text tabular-nums">
                            {fmtMoney(bp.collected)}
                          </td>
                          <td className="py-3 px-2.5 align-middle font-mono font-semibold text-light-error tabular-nums">
                            {fmtMoney(bp.pending)}
                          </td>
                          <td
                            className={`py-3 px-2.5 align-middle font-mono font-semibold tabular-nums ${
                              bp.netBalance >= 0
                                ? 'text-stage-emerald-text'
                                : 'text-stage-rose-text'
                            }`}
                          >
                            {fmtMoney(bp.netBalance)}
                          </td>
                          <td className="py-3 px-4 align-middle text-right font-mono font-semibold text-light-on-surface tabular-nums">
                            {bp.collectionRate}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked Cards (< md) */}
                <div className="md:hidden divide-y divide-hairline-border">
                  {paginatedBranches.map((bp) => (
                    <div key={`m-bp-${bp.branchId}`} className="p-4 flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-headline text-body-md font-bold text-light-on-surface">
                            {bp.branchName}
                          </div>
                          <div className="font-mono text-label-sm text-light-on-surface-variant">
                            {bp.branchCode ? `${bp.branchCode} • ` : ''}
                            {t('finance.clinic.kpis.appointmentsCount', {
                              count: bp.appointmentsCount,
                            })}
                          </div>
                        </div>
                        <StageBadge variant={bp.collectionRate >= 50 ? 'emerald' : 'amber'} size="sm">
                          {bp.collectionRate}%
                        </StageBadge>
                      </div>

                      <div className="grid grid-cols-2 gap-2 p-2.5 rounded-md bg-stage-slate-bg border border-hairline-border font-body text-label-sm">
                        <div>
                          <span className="text-light-on-surface-variant block">
                            {t('finance.clinic.columns.quotedBilled')}
                          </span>
                          <span className="font-mono font-bold text-light-on-surface tabular-nums">
                            {fmtMoney(bp.quoted)}
                          </span>
                        </div>
                        <div>
                          <span className="text-light-on-surface-variant block">
                            {t('finance.clinic.columns.collected')}
                          </span>
                          <span className="font-mono font-bold text-stage-emerald-text tabular-nums">
                            {fmtMoney(bp.collected)}
                          </span>
                        </div>
                        <div>
                          <span className="text-light-on-surface-variant block">
                            {t('finance.clinic.columns.pending')}
                          </span>
                          <span className="font-mono font-bold text-light-error tabular-nums">
                            {fmtMoney(bp.pending)}
                          </span>
                        </div>
                        <div>
                          <span className="text-light-on-surface-variant block">
                            {t('finance.clinic.columns.netBalance')}
                          </span>
                          <span
                            className={`font-mono font-bold tabular-nums ${
                              bp.netBalance >= 0
                                ? 'text-stage-emerald-text'
                                : 'text-stage-rose-text'
                            }`}
                          >
                            {fmtMoney(bp.netBalance)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {branchTotalItems > 0 && (
                  <Pagination
                    currentPage={safeBranchPage}
                    totalPages={branchTotalPages}
                    totalItems={branchTotalItems}
                    pageSize={branchPageSize}
                    pageSizeOptions={[10, 25, 50, 100]}
                    onPageChange={(p) => setBranchPage(p)}
                    onPageSizeChange={(sz) => {
                      setBranchPageSize(sz);
                      setBranchPage(1);
                    }}
                  />
                )}
              </BentoCard>
            </section>
          )}
        </>
      ) : null}

      {/* ────── Pending Payments (Completed Appointments) ────── */}
      <div ref={pendingSectionRef} id="clinic-pending-payments-section">
        <BentoCard padding="none" className="overflow-hidden">
          {/* Header & Payment State Segmented Tabs */}
          <div className="p-5 border-b border-hairline-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  {t('finance.clinic.pending.title')}
                </h2>
                <StageBadge variant="rose" size="sm" className="font-mono tabular-nums">
                  {t('finance.clinic.pending.pendingBadge', {
                    count: pendingData?.summary?.totalPendingCount ?? 0,
                    amount: fmtMoney(pendingData?.summary?.totalPendingAmount ?? 0),
                  })}
                </StageBadge>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                {t('finance.clinic.pending.subtitle')}
              </p>
            </div>

            <SegmentedTabs<'ALL' | 'UNPAID' | 'PARTIAL'>
              items={pendingStateTabItems}
              value={pendingStateFilter}
              onChange={(key) => {
                setPendingStateFilter(key);
                setPendingPage(1);
              }}
              ariaLabel={t('finance.clinic.pending.title')}
              className="self-start sm:self-auto"
            />
          </div>

          {/* Search & Doctor Filters */}
          <div className="p-4 border-b border-hairline-border bg-light-surface-container-low/50 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1">
              <AppIcon
                name="search"
                size="lg"
                className="text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="search"
                value={pendingSearch}
                onChange={(e) => setPendingSearch(e.target.value)}
                placeholder={t('finance.clinic.pending.searchPlaceholder')}
                className="ui-input pl-10 pr-4"
              />
            </div>

            <div className="w-full sm:w-[220px] shrink-0">
              <SearchableSelect
                options={doctorOptions}
                value={pendingDoctorId}
                onChange={(val) => {
                  setPendingDoctorId(val || 'all');
                  setPendingPage(1);
                }}
                placeholder={t('finance.clinic.pending.allDoctors')}
              />
            </div>
          </div>

          {/* Table / Mobile Cards / Empty State */}
          {pendingLoading && !pendingData ? (
            <div className="py-12 px-4 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
              <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
              <span className="font-body text-body-sm">{t('common.loading', 'Loading...')}</span>
            </div>
          ) : !pendingData || pendingData.items.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon="check_circle"
                title={t('finance.clinic.pending.emptyTitle')}
                description={t('finance.clinic.pending.emptyDesc')}
                className="py-10"
              />
            </div>
          ) : (
            <>
              {/* Desktop Table (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[880px] text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-well border-b border-hairline-border">
                      <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                        {t('finance.clinic.columns.appointment')}
                      </th>
                      <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                        {t('finance.clinic.columns.patient')}
                      </th>
                      <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                        {t('finance.clinic.columns.doctor')}
                      </th>
                      <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                        {t('finance.clinic.columns.date')}
                      </th>
                      <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                        {t('finance.clinic.columns.quotedBilled')}
                      </th>
                      <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                        {t('finance.clinic.columns.collected')}
                      </th>
                      <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                        {t('finance.clinic.columns.pending')}
                      </th>
                      <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-center">
                        {t('finance.clinic.columns.status')}
                      </th>
                      <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                        {t('finance.clinic.columns.actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border font-body text-body-sm">
                    {pendingData.items.map((row) => (
                      <tr
                        key={row.id}
                        className="hover:bg-slate-well/50 transition-colors duration-state-change"
                      >
                        <td className="py-3.5 px-4 align-middle">
                          <span className="font-mono font-semibold text-light-primary">
                            {row.appointmentNumber}
                          </span>
                          {row.branchName && (
                            <div className="text-label-sm text-light-on-surface-variant mt-0.5">
                              {row.branchCode || row.branchName}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 align-middle">
                          <div className="font-semibold text-light-on-surface">
                            {row.patientName}
                          </div>
                          {row.patientRecordNumber && (
                            <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                              {row.patientRecordNumber}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 align-middle text-light-on-surface font-medium">
                          Dr. {row.doctorName}
                        </td>
                        <td className="py-3.5 px-3 align-middle text-light-on-surface-variant tabular-nums">
                          {formatDate(row.date, { locale: dateLocale })}
                        </td>
                        <td className="py-3.5 px-3 align-middle text-right font-mono font-medium text-light-on-surface tabular-nums">
                          {fmtMoney(row.quoted)}
                        </td>
                        <td className="py-3.5 px-3 align-middle text-right font-mono font-semibold text-stage-emerald-text tabular-nums">
                          {fmtMoney(row.collected)}
                        </td>
                        <td className="py-3.5 px-3 align-middle text-right font-mono font-bold text-light-error tabular-nums">
                          {fmtMoney(row.pending)}
                        </td>
                        <td className="py-3.5 px-3 align-middle text-center">
                          <StageBadge
                            variant={getPaymentBadgeVariant(row.paymentState)}
                            size="sm"
                            showDot
                          >
                            {t(`finance.clinic.states.${row.paymentState}`)}
                          </StageBadge>
                        </td>
                        <td className="py-3.5 px-4 align-middle text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Tooltip content={t('finance.clinic.pending.viewBreakdown')}>
                              <ActionWellButton
                                variant="slate"
                                icon="visibility"
                                label={t('finance.clinic.pending.viewBreakdown')}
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
                              />
                            </Tooltip>
                            <Tooltip content={t('finance.clinic.pending.collectPayment')}>
                              <ActionWellButton
                                variant="blue"
                                icon="open_in_new"
                                label={t('finance.clinic.pending.collectPayment')}
                                onClick={() =>
                                  navigate(`/clinic/appointments/${row.appointmentId}/income`)
                                }
                              />
                            </Tooltip>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards (< md) */}
              <div className="md:hidden divide-y divide-hairline-border">
                {pendingData.items.map((row) => (
                  <div key={`m-pending-${row.id}`} className="p-4 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-label-md font-bold text-light-primary">
                          {row.appointmentNumber} • {formatDate(row.date, { locale: dateLocale })}
                        </div>
                        <div className="font-headline text-body-md font-bold text-light-on-surface mt-0.5">
                          {row.patientName}
                        </div>
                        <div className="font-body text-label-sm text-light-on-surface-variant">
                          Dr. {row.doctorName}
                          {row.branchName ? ` • ${row.branchCode || row.branchName}` : ''}
                        </div>
                      </div>
                      <StageBadge
                        variant={getPaymentBadgeVariant(row.paymentState)}
                        size="sm"
                        showDot
                      >
                        {t(`finance.clinic.states.${row.paymentState}`)}
                      </StageBadge>
                    </div>

                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-md bg-stage-slate-bg border border-hairline-border text-label-sm">
                      <div>
                        <span className="text-light-on-surface-variant block">
                          {t('finance.clinic.columns.quotedBilled')}
                        </span>
                        <span className="font-mono font-bold text-light-on-surface tabular-nums">
                          {fmtMoney(row.quoted)}
                        </span>
                      </div>
                      <div>
                        <span className="text-light-on-surface-variant block">
                          {t('finance.clinic.columns.collected')}
                        </span>
                        <span className="font-mono font-bold text-stage-emerald-text tabular-nums">
                          {fmtMoney(row.collected)}
                        </span>
                      </div>
                      <div>
                        <span className="text-light-on-surface-variant block">
                          {t('finance.clinic.columns.pending')}
                        </span>
                        <span className="font-mono font-bold text-light-error tabular-nums">
                          {fmtMoney(row.pending)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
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
                        className="ui-btn-secondary w-full !min-h-[42px]"
                      >
                        <AppIcon name="visibility" size="sm" />
                        <span>{t('finance.clinic.pending.viewBreakdown')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`/clinic/appointments/${row.appointmentId}/income`)}
                        className="ui-btn-primary w-full !min-h-[42px]"
                      >
                        <AppIcon name="open_in_new" size="sm" />
                        <span>{t('finance.clinic.pending.collectPayment')}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {pendingData && pendingData.pagination.totalItems > 0 && (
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
        </BentoCard>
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
