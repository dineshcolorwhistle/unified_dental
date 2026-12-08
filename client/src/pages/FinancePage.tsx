import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ClinicFinanceView } from '../components/finance/ClinicFinanceView';
import { useAuth } from '../core/context/AuthContext';
import { useModule } from '../core/context/ModuleContext';
import { useToast } from '../core/context/ToastContext';
import { useNotifications } from '../core/context/NotificationContext';
import { formatCurrency, formatDate } from '../core/utils/dateUtils';
import {
  financeService,
  type DoctorBalancesResponse,
  type DoctorListsResponse,
  type FinanceOverviewResponse,
  type PendingOrdersResponse,
  type TrendRange,
} from '../services/finance.service';
import {
  KpiStatCard,
  MiniProgressRing,
  MiniSparkline,
} from '../components/finance/KpiStatCard';
import { MonthlyTrendChart } from '../components/finance/MonthlyTrendChart';
import { PaymentStatusDonut } from '../components/finance/PaymentStatusDonut';
import { DoctorOrdersModal } from '../components/finance/DoctorOrdersModal';
import { DoctorListBreakdownModal } from '../components/finance/DoctorListBreakdownModal';
import { ViewWorkOrderModal } from '../components/lab/ViewWorkOrderModal';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { DateRangePicker, type DateRange } from '../components/common/DateRangePicker';
import { Pagination } from '../components/common/Pagination';
import {
  AppIcon,
  BentoCard,
  EmptyState,
  IconWell,
  PageHeader,
  SegmentedTabs,
  StageBadge,
  type StageVariant,
} from '../components/ui';
import api from '../services/api';

type TabKey = 'overview' | 'doctorBalances' | 'doctorLists';

interface BranchOption {
  id: string;
  name: string;
  code?: string | null;
}

function getInitialDateRange(): DateRange {
  return {
    startDate: '',
    endDate: '',
    preset: 'all',
  };
}

function getDoctorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function getOrderStageVariant(status: string): StageVariant {
  switch (status) {
    case 'COMPLETED':
      return 'emerald';
    case 'IN_PROGRESS':
      return 'amber';
    case 'INTERNAL_VERIFICATION':
    case 'EXTERNAL_VERIFICATION':
      return 'violet';
    case 'ASSIGNED':
      return 'blue';
    default:
      return 'slate';
  }
}

export const FinancePage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { activeModuleMode } = useModule();
  const toast = useToast();
  const { socket } = useNotifications();

  const moduleKey = activeModuleMode === 'PLATFORM' ? 'LAB' : activeModuleMode || 'LAB';
  const currency = user?.activeTenant?.settings?.currency || 'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const fmtMoney = useCallback(
    (val: number | string | null | undefined) => formatCurrency(val, currency, currencyLocale),
    [currency, currencyLocale],
  );

  // Active Tab
  const [activeTab, setActiveTab] = useState<TabKey>('overview');

  // Common Filters: Branch & Date Range
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [dateRange, setDateRange] = useState<DateRange>(getInitialDateRange);

  const startDate = dateRange.startDate || undefined;
  const endDate = dateRange.endDate || undefined;

  // Overview state + Branch performance pagination
  const [trendRange, setTrendRange] = useState<TrendRange>('6M');
  const [overviewData, setOverviewData] = useState<FinanceOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [branchPage, setBranchPage] = useState(1);
  const [branchPageSize, setBranchPageSize] = useState(10);

  // Pending Payment Work Orders Tracker state
  const [pendingData, setPendingData] = useState<PendingOrdersResponse | null>(null);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [trackerStatus, setTrackerStatus] = useState<string>('ALL');
  const [trackerSearch, setTrackerSearch] = useState<string>('');
  const [debouncedTrackerSearch, setDebouncedTrackerSearch] = useState<string>('');
  const [trackerPage, setTrackerPage] = useState<number>(1);
  const [trackerPageSize, setTrackerPageSize] = useState<number>(10);

  // Doctor Balances state
  const [doctorData, setDoctorData] = useState<DoctorBalancesResponse | null>(null);
  const [doctorLoading, setDoctorLoading] = useState(false);
  const [doctorSearch, setDoctorSearch] = useState('');
  const [debouncedDoctorSearch, setDebouncedDoctorSearch] = useState('');
  const [doctorOnlyPending, setDoctorOnlyPending] = useState(false);
  const [doctorPage, setDoctorPage] = useState(1);
  const [doctorPageSize, setDoctorPageSize] = useState(10);

  // Doctor Lists state
  const [listsData, setListsData] = useState<DoctorListsResponse | null>(null);
  const [listsLoading, setListsLoading] = useState(false);
  const [listsSearch, setListsSearch] = useState('');
  const [debouncedListsSearch, setDebouncedListsSearch] = useState('');
  const [listsPage, setListsPage] = useState(1);
  const [listsPageSize, setListsPageSize] = useState(10);

  // Modals
  const [viewOrdersDoctor, setViewOrdersDoctor] = useState<{
    id: string;
    name: string;
    clinicName: string | null;
  } | null>(null);
  const [viewBreakdownList, setViewBreakdownList] = useState<{
    id: string;
    name: string;
    description: string | null;
  } | null>(null);
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<string | null>(null);

  const trackerSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedTrackerSearch(trackerSearch);
      setTrackerPage(1);
    }, 280);
    return () => clearTimeout(id);
  }, [trackerSearch]);

  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedDoctorSearch(doctorSearch);
      setDoctorPage(1);
    }, 280);
    return () => clearTimeout(id);
  }, [doctorSearch]);

  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedListsSearch(listsSearch);
      setListsPage(1);
    }, 280);
    return () => clearTimeout(id);
  }, [listsSearch]);

  // Load Lab branches when module is LAB
  useEffect(() => {
    if (moduleKey !== 'LAB') return;
    setSelectedBranchId('all');
    const loadBranches = async () => {
      try {
        const { data } = await api.get('/branches', { params: { moduleKey: 'LAB' } });
        const list = (data?.branches || data || []).filter((b: any) => b.status === 'ACTIVE');
        setBranches(list.map((b: any) => ({ id: b.id, name: b.name, code: b.code || null })));
      } catch {
        // ignore
      }
    };
    loadBranches();
  }, [moduleKey]);

  const headerBranchLabel = useMemo(() => {
    if (overviewData?.kpis?.branchCode) return overviewData.kpis.branchCode;
    if (overviewData?.kpis?.branchName) return overviewData.kpis.branchName;

    if (isTenantAdmin) {
      if (selectedBranchId === 'all') {
        return t('finance.controls.allBranches');
      }
      const match = branches.find((b) => b.id === selectedBranchId);
      return match?.code || match?.name || t('finance.controls.allBranches');
    }

    if (user?.availableBranches && user.availableBranches.length > 0) {
      const match =
        user.availableBranches.find((b) => b.id === user.activeBranchId) ||
        user.availableBranches[0];
      if (match?.code) return match.code;
      if (match?.name) return match.name;
    }

    const fromBranches =
      branches.find((b) => b.id === user?.activeBranchId) || branches[0];
    return fromBranches?.code || fromBranches?.name || t('finance.controls.myBranch');
  }, [overviewData, isTenantAdmin, selectedBranchId, branches, user, t]);

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (moduleKey !== 'LAB') return;
      if (!silent) setOverviewLoading(true);
      try {
        const result = await financeService.getOverview({
          branchId: selectedBranchId,
          moduleKey: 'LAB',
          startDate,
          endDate,
          trendRange,
        });
        setOverviewData(result);
      } catch {
        if (!silent) toast.error(t('finance.overview.loadFailed'));
      } finally {
        if (!silent) setOverviewLoading(false);
      }
    },
    [moduleKey, selectedBranchId, startDate, endDate, trendRange, t, toast],
  );

  const fetchPendingOrders = useCallback(
    async (silent = false) => {
      if (moduleKey !== 'LAB') return;
      if (!silent) setPendingLoading(true);
      try {
        const result = await financeService.getPendingOrders({
          branchId: selectedBranchId,
          moduleKey: 'LAB',
          startDate,
          endDate,
          status: trackerStatus !== 'ALL' ? trackerStatus : undefined,
          search: debouncedTrackerSearch.trim() || undefined,
          page: trackerPage,
          pageSize: trackerPageSize,
        });
        setPendingData(result);
      } catch {
        if (!silent) toast.error(t('finance.tracker.loadFailed'));
      } finally {
        if (!silent) setPendingLoading(false);
      }
    },
    [
      moduleKey,
      selectedBranchId,
      startDate,
      endDate,
      trackerStatus,
      debouncedTrackerSearch,
      trackerPage,
      trackerPageSize,
      t,
      toast,
    ],
  );

  const fetchDoctorBalances = useCallback(
    async (silent = false) => {
      if (moduleKey !== 'LAB') return;
      if (!silent) setDoctorLoading(true);
      try {
        const result = await financeService.getDoctorBalances({
          branchId: selectedBranchId,
          moduleKey: 'LAB',
          startDate,
          endDate,
          search: debouncedDoctorSearch.trim() || undefined,
          onlyPending: doctorOnlyPending || undefined,
          page: doctorPage,
          pageSize: doctorPageSize,
        });
        setDoctorData(result);
      } catch {
        if (!silent) toast.error(t('finance.doctorBalances.loadFailed'));
      } finally {
        if (!silent) setDoctorLoading(false);
      }
    },
    [
      moduleKey,
      selectedBranchId,
      startDate,
      endDate,
      debouncedDoctorSearch,
      doctorOnlyPending,
      doctorPage,
      doctorPageSize,
      t,
      toast,
    ],
  );

  const fetchDoctorLists = useCallback(
    async (silent = false) => {
      if (moduleKey !== 'LAB') return;
      if (!silent) setListsLoading(true);
      try {
        const result = await financeService.getDoctorLists({
          branchId: selectedBranchId,
          moduleKey: 'LAB',
          startDate,
          endDate,
          search: debouncedListsSearch.trim() || undefined,
          page: listsPage,
          pageSize: listsPageSize,
        });
        setListsData(result);
      } catch {
        if (!silent) toast.error(t('finance.doctorLists.loadFailed'));
      } finally {
        if (!silent) setListsLoading(false);
      }
    },
    [
      moduleKey,
      selectedBranchId,
      startDate,
      endDate,
      debouncedListsSearch,
      listsPage,
      listsPageSize,
      t,
      toast,
    ],
  );

  useEffect(() => {
    if (moduleKey !== 'LAB') return;
    if (activeTab === 'overview') {
      fetchOverview();
    } else if (activeTab === 'doctorBalances') {
      fetchDoctorBalances();
    } else if (activeTab === 'doctorLists') {
      fetchDoctorLists();
    }
  }, [moduleKey, activeTab, fetchOverview, fetchDoctorBalances, fetchDoctorLists]);

  useEffect(() => {
    if (moduleKey !== 'LAB' || activeTab !== 'overview') return;
    fetchPendingOrders();
  }, [moduleKey, activeTab, fetchPendingOrders]);

  // WebSocket Live Sync
  useEffect(() => {
    if (!socket || moduleKey !== 'LAB') return;

    const handleLiveSync = () => {
      if (activeTab === 'overview') {
        fetchOverview(true);
        fetchPendingOrders(true);
      } else if (activeTab === 'doctorBalances') {
        fetchDoctorBalances(true);
      } else if (activeTab === 'doctorLists') {
        fetchDoctorLists(true);
      }
    };

    socket.on('work_order:updated', handleLiveSync);
    socket.on('work_order:created', handleLiveSync);
    socket.on('work_order:process_updated', handleLiveSync);

    return () => {
      socket.off('work_order:updated', handleLiveSync);
      socket.off('work_order:created', handleLiveSync);
      socket.off('work_order:process_updated', handleLiveSync);
    };
  }, [
    socket,
    moduleKey,
    activeTab,
    fetchOverview,
    fetchPendingOrders,
    fetchDoctorBalances,
    fetchDoctorLists,
  ]);

  const branchOptions = useMemo(() => {
    const opts = [{ value: 'all', label: t('finance.controls.allBranches') }];
    branches.forEach((b) => opts.push({ value: b.id, label: b.name }));
    return opts;
  }, [branches, t]);

  const trackerStatusOptions = useMemo(
    () => [
      { value: 'ALL', label: t('finance.tracker.allStatuses') },
      { value: 'COMPLETED', label: t('enums.workOrderStatus.COMPLETED', 'Completed') },
      { value: 'IN_PROGRESS', label: t('enums.workOrderStatus.IN_PROGRESS', 'In Progress') },
      {
        value: 'INTERNAL_VERIFICATION',
        label: t('enums.workOrderStatus.INTERNAL_VERIFICATION', 'Internal Verification'),
      },
      {
        value: 'EXTERNAL_VERIFICATION',
        label: t('enums.workOrderStatus.EXTERNAL_VERIFICATION', 'External Verification'),
      },
      { value: 'ASSIGNED', label: t('enums.workOrderStatus.ASSIGNED', 'Assigned') },
      { value: 'CREATED', label: t('enums.workOrderStatus.CREATED', 'Created') },
    ],
    [t],
  );

  const hasActiveGlobalFilters =
    (isTenantAdmin && selectedBranchId !== 'all') ||
    Boolean(dateRange.startDate) ||
    Boolean(dateRange.endDate);

  const handleResetFilters = () => {
    setSelectedBranchId('all');
    setDateRange(getInitialDateRange());
    setTrackerStatus('ALL');
    setTrackerSearch('');
    setTrackerPage(1);
    setBranchPage(1);
    setDoctorSearch('');
    setDoctorOnlyPending(false);
    setDoctorPage(1);
    setListsSearch('');
    setListsPage(1);
  };

  const handleFocusCompletedPendingTracker = () => {
    setTrackerStatus('COMPLETED');
    setTrackerPage(1);
    setTimeout(() => {
      trackerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const refreshActiveAfterModalChange = () => {
    fetchOverview(true);
    if (activeTab === 'overview') fetchPendingOrders(true);
    if (activeTab === 'doctorBalances') fetchDoctorBalances(true);
    if (activeTab === 'doctorLists') fetchDoctorLists(true);
  };

  // Multi-Branch Bar Chart Helper
  const BranchBarChart = ({
    data,
    title,
    iconName,
    mode,
  }: {
    data: { branchName: string; revenue?: number; collected?: number; outstanding?: number }[];
    title: string;
    iconName: string;
    mode: 'revenue' | 'collectionsVsOutstanding';
  }) => {
    const width = 460;
    const height = 210;
    const pad = { top: 20, right: 20, bottom: 28, left: 70 };
    const chartW = width - pad.left - pad.right;
    const chartH = height - pad.top - pad.bottom;
    const baselineY = pad.top + chartH;
    const barW = Math.min(48, Math.max(16, (chartW / Math.max(data.length, 1)) * 0.45));

    const maxVal =
      mode === 'revenue'
        ? Math.max(...data.map((d) => d.revenue || 0), 1)
        : Math.max(...data.flatMap((d) => [d.collected || 0, d.outstanding || 0]), 1);

    const yTicks = 4;
    const yLabels = Array.from({ length: yTicks + 1 }, (_, i) => {
      const val = (maxVal / yTicks) * i;
      const y = baselineY - (val / maxVal) * chartH;
      return { val, y };
    });

    return (
      <BentoCard padding="md" className="flex flex-col justify-between gap-4 min-w-0 h-full">
        <div className="flex items-center gap-2.5 min-w-0">
          <IconWell icon={iconName} variant="blue" size="sm" iconSize="md" />
          <h3 className="font-headline text-title-md text-light-on-surface truncate">{title}</h3>
        </div>

        <div className="flex-1 flex items-center justify-center overflow-x-auto no-scrollbar">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={title}
            className="w-full min-w-[320px] sm:min-w-0 h-auto block"
          >
            {yLabels.map((yl, i) => (
              <g key={i}>
                <line
                  x1={pad.left}
                  y1={yl.y}
                  x2={width - pad.right}
                  y2={yl.y}
                  stroke="var(--ui-border-hairline)"
                  strokeWidth={1}
                  strokeDasharray="3,3"
                />
                <text
                  x={pad.left - 8}
                  y={yl.y + 3.5}
                  textAnchor="end"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="9"
                  fill="var(--ui-text-muted)"
                >
                  {fmtMoney(yl.val)}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const slotW = chartW / Math.max(data.length, 1);
              const groupCenterX = pad.left + slotW * i + slotW / 2;
              const displayName =
                d.branchName.length > 14 ? `${d.branchName.slice(0, 13)}…` : d.branchName;

              if (mode === 'revenue') {
                const barH = ((d.revenue || 0) / maxVal) * chartH;
                const barX = groupCenterX - barW / 2;
                return (
                  <g key={i}>
                    <rect
                      x={barX}
                      y={baselineY - barH}
                      width={barW}
                      height={barH}
                      rx={3}
                      fill="rgb(var(--ui-primary-rgb))"
                    />
                    <text
                      x={groupCenterX}
                      y={baselineY + 16}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight={500}
                      fill="var(--ui-text-muted)"
                    >
                      {displayName}
                    </text>
                  </g>
                );
              }

              const collH = ((d.collected || 0) / maxVal) * chartH;
              const outH = ((d.outstanding || 0) / maxVal) * chartH;
              const halfBar = barW * 0.9;
              const groupLeft = groupCenterX - halfBar - 2;

              return (
                <g key={i}>
                  <rect
                    x={groupLeft}
                    y={baselineY - collH}
                    width={halfBar}
                    height={collH}
                    rx={2.5}
                    fill="var(--ui-success)"
                  />
                  <rect
                    x={groupLeft + halfBar + 4}
                    y={baselineY - outH}
                    width={halfBar}
                    height={outH}
                    rx={2.5}
                    fill="var(--ui-warning)"
                  />
                  <text
                    x={groupCenterX}
                    y={baselineY + 16}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight={500}
                    fill="var(--ui-text-muted)"
                  >
                    {displayName}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {mode === 'collectionsVsOutstanding' && (
          <div className="flex flex-wrap items-center justify-center gap-5 pt-1 font-body text-body-sm text-light-on-surface-variant">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-success shrink-0" />
              <span>{t('finance.overview.paidCollections')}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-warning shrink-0" />
              <span>{t('finance.overview.outstandingLabel')}</span>
            </span>
          </div>
        )}
      </BentoCard>
    );
  };

  // Tab badge counts
  const doctorBadgeCount =
    doctorData?.kpis?.doctorsWithPending ?? overviewData?.kpis?.doctorsWithPending ?? 0;
  const listsBadgeCount =
    listsData?.kpis?.totalLists ?? overviewData?.kpis?.totalDoctorLists ?? 0;

  // Clinic Module Delegation
  if (moduleKey === 'CLINIC') {
    return <ClinicFinanceView />;
  }

  // Lab Branch Performance Pagination (Rule 11)
  const branchPerformanceList = overviewData?.branchPerformance || [];
  const branchTotalItems = branchPerformanceList.length;
  const branchTotalPages = Math.max(1, Math.ceil(branchTotalItems / branchPageSize));
  const safeBranchPage = Math.min(branchPage, branchTotalPages);
  const paginatedBranchRows = branchPerformanceList.slice(
    (safeBranchPage - 1) * branchPageSize,
    safeBranchPage * branchPageSize,
  );

  const tabItems = [
    {
      key: 'overview' as TabKey,
      label: t('finance.tabs.overview'),
      icon: 'trending_up',
    },
    {
      key: 'doctorBalances' as TabKey,
      label: t('finance.tabs.doctorBalances'),
      icon: 'group',
      count: doctorBadgeCount > 0 ? doctorBadgeCount : undefined,
      countVariant: 'rose' as const,
    },
    {
      key: 'doctorLists' as TabKey,
      label: t('finance.tabs.doctorLists'),
      icon: 'list_alt',
      count: listsBadgeCount > 0 ? listsBadgeCount : undefined,
      countVariant: 'slate' as const,
    },
  ];

  return (
    <div className="flex flex-col gap-5 w-full min-w-0">
      <PageHeader
        elevated
        title={t('finance.overviewTitle')}
        subtitle={`${headerBranchLabel} • ${t('finance.overviewSubtitle')}`}
        leadingIcon={<IconWell icon="account_balance" variant="blue" size="lg" />}
        badge={{
          label: t('finance.liveSync'),
          variant: 'blue',
          showDot: true,
        }}
        actions={
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            {isTenantAdmin && (
              <div className="w-full sm:w-[200px]">
                <SearchableSelect
                  options={branchOptions}
                  value={selectedBranchId}
                  onChange={(val) => {
                    setSelectedBranchId(val);
                    setTrackerPage(1);
                    setBranchPage(1);
                    setDoctorPage(1);
                    setListsPage(1);
                  }}
                  placeholder={t('finance.controls.allBranches')}
                />
              </div>
            )}

            <DateRangePicker
              value={dateRange}
              align="right"
              onChange={(newRange) => {
                setDateRange(newRange);
                setTrackerPage(1);
                setBranchPage(1);
                setDoctorPage(1);
                setListsPage(1);
              }}
            />

            {hasActiveGlobalFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="ui-btn-secondary !min-h-[42px]"
              >
                <AppIcon name="restart_alt" size="sm" />
                <span>{t('finance.controls.reset')}</span>
              </button>
            )}
          </div>
        }
      />

      {/* Segmented Tabs Track */}
      <div>
        <SegmentedTabs<TabKey>
          items={tabItems}
          value={activeTab}
          onChange={setActiveTab}
          ariaLabel={t('finance.overviewTitle')}
        />
      </div>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: OVERVIEW                                                  */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'overview' && (
        <div className="flex flex-col gap-5 min-w-0">
          {overviewLoading && !overviewData ? (
            <BentoCard padding="lg" className="py-14 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
              <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
              <span className="font-body text-body-sm">{t('common.loading', 'Loading...')}</span>
            </BentoCard>
          ) : overviewData ? (
            <>
              {/* 5 KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-stretch">
                <KpiStatCard
                  label={t('finance.overview.totalRevenue')}
                  value={fmtMoney(overviewData.kpis.totalRevenue)}
                  icon={<AppIcon name="trending_up" size="md" />}
                  iconVariant="blue"
                  footerLeft={
                    <span className="text-light-on-surface-variant font-medium">
                      {t('finance.overview.avgPerMonth')}:{' '}
                      <strong className="text-light-on-surface font-mono">
                        {fmtMoney(overviewData.kpis.avgMonthlyRevenue)}
                      </strong>
                    </span>
                  }
                  footerRight={
                    <MiniSparkline
                      values={overviewData.monthlyTrend.map((m) => m.quoted)}
                      color="rgb(var(--ui-primary-rgb))"
                    />
                  }
                />

                <KpiStatCard
                  label={t('finance.overview.totalCollected')}
                  value={fmtMoney(overviewData.kpis.totalCollected)}
                  icon={<AppIcon name="payments" size="md" />}
                  iconVariant="emerald"
                  footerLeft={
                    <StageBadge variant="emerald" size="sm">
                      {t('finance.overview.paidOrdersBadge', {
                        count: overviewData.kpis.paidCount,
                      })}
                    </StageBadge>
                  }
                  footerRight={
                    <MiniSparkline
                      values={overviewData.monthlyTrend.map((m) => m.collected)}
                      color="var(--ui-success)"
                    />
                  }
                />

                <KpiStatCard
                  label={t('finance.overview.outstanding')}
                  value={fmtMoney(overviewData.kpis.outstanding)}
                  valueClassName="text-light-error"
                  icon={<AppIcon name="error" size="md" />}
                  iconVariant="rose"
                  footerLeft={
                    <StageBadge variant="rose" size="sm">
                      {t('finance.overview.pendingBadge', {
                        count: overviewData.kpis.pendingPayments,
                      })}
                    </StageBadge>
                  }
                  footerRight={
                    <span className="font-mono text-label-md font-semibold text-light-on-surface tabular-nums">
                      {t('finance.overview.percentOfTotal', {
                        percent: overviewData.kpis.outstandingPercentage,
                      })}
                    </span>
                  }
                />

                <KpiStatCard
                  label={t('finance.overview.completedWoOutstanding')}
                  value={fmtMoney(overviewData.kpis.completedWoOutstanding)}
                  valueClassName="text-stage-amber-text"
                  icon={<AppIcon name="check_circle" size="md" />}
                  iconVariant="amber"
                  onClick={handleFocusCompletedPendingTracker}
                  footerLeft={
                    <StageBadge variant="amber" size="sm">
                      {t('finance.overview.actionReq')}
                    </StageBadge>
                  }
                  footerRight={
                    <span className="font-mono text-label-md font-semibold text-light-on-surface tabular-nums">
                      {t('finance.overview.percentOfOutstanding', {
                        percent: overviewData.kpis.completedOutstandingPercentage,
                      })}
                    </span>
                  }
                />

                <KpiStatCard
                  label={t('finance.overview.collectionPercent')}
                  value={`${overviewData.kpis.collectionPercentage}%`}
                  icon={<AppIcon name="percent" size="md" />}
                  iconVariant="violet"
                  footerLeft={
                    <span className="text-light-on-surface-variant font-medium tabular-nums">
                      {t('finance.overview.settledCount', {
                        paid: overviewData.kpis.paidCount,
                        total: overviewData.kpis.totalOrders,
                      })}
                    </span>
                  }
                  footerRight={
                    <MiniProgressRing percentage={overviewData.kpis.collectionPercentage} />
                  }
                />
              </div>

              {/* Asymmetric 2-Column Analytics Row */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                <div className="lg:col-span-8 min-w-0">
                  <MonthlyTrendChart
                    data={overviewData.monthlyTrend}
                    trendRange={trendRange}
                    onTrendRangeChange={setTrendRange}
                    currency={currency}
                  />
                </div>
                <div className="lg:col-span-4 min-w-0">
                  <PaymentStatusDonut
                    data={overviewData.paymentDistribution}
                    collectionPercentage={overviewData.kpis.collectionPercentage}
                    onFilterUnpaidAccounts={() => {
                      setDoctorOnlyPending(true);
                      setDoctorPage(1);
                      setActiveTab('doctorBalances');
                    }}
                  />
                </div>
              </div>

              {/* Multi-Branch Comparison Section */}
              {overviewData.isAllBranches && overviewData.branchCharts && (
                <div className="flex flex-col gap-5">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                    <BranchBarChart
                      data={overviewData.branchCharts.revenueByBranch}
                      title={t('finance.overview.revenueByBranch')}
                      iconName="apartment"
                      mode="revenue"
                    />
                    <BranchBarChart
                      data={overviewData.branchCharts.collectionsVsOutstandingByBranch}
                      title={t('finance.overview.collectionsVsOutstanding')}
                      iconName="bar_chart"
                      mode="collectionsVsOutstanding"
                    />
                  </div>

                  {branchTotalItems > 0 && (
                    <BentoCard padding="none" className="overflow-hidden">
                      <div className="px-5 py-4 border-b border-hairline-border flex items-center gap-2.5">
                        <IconWell icon="apartment" variant="blue" size="sm" iconSize="md" />
                        <h3 className="font-headline text-title-md text-light-on-surface">
                          {t('finance.overview.branchFinancialPerf')}
                        </h3>
                      </div>

                      {/* Desktop Table (>= md) */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full min-w-[760px] border-collapse text-left">
                          <thead>
                            <tr className="bg-slate-well border-b border-hairline-border">
                              <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                                {t('finance.overview.branch')}
                              </th>
                              <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                                {t('finance.overview.quotedRevenue')}
                              </th>
                              <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                                {t('finance.overview.collectedPaid')}
                              </th>
                              <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                                {t('finance.overview.outstandingLabel')}
                              </th>
                              <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                                {t('finance.overview.completedWoOutstandingCol')}
                              </th>
                              <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                                {t('finance.overview.collectionPercentCol')}
                              </th>
                              <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-center">
                                {t('finance.overview.paidWO')}
                              </th>
                              <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-center">
                                {t('finance.overview.pendingWO')}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline-border font-body text-body-sm">
                            {paginatedBranchRows.map((bp) => (
                              <tr
                                key={bp.branchId}
                                className="hover:bg-slate-well/50 transition-colors duration-state-change"
                              >
                                <td className="py-3.5 px-4 align-middle font-semibold text-light-on-surface">
                                  {bp.branchName}
                                </td>
                                <td className="py-3.5 px-3 align-middle text-right font-mono tabular-nums text-light-on-surface">
                                  {fmtMoney(bp.quoted)}
                                </td>
                                <td className="py-3.5 px-3 align-middle text-right font-mono tabular-nums text-stage-emerald-text font-semibold">
                                  {fmtMoney(bp.collected)}
                                </td>
                                <td
                                  className={`py-3.5 px-3 align-middle text-right font-mono font-semibold tabular-nums ${
                                    bp.outstanding > 0 ? 'text-light-error' : 'text-stage-emerald-text'
                                  }`}
                                >
                                  {fmtMoney(bp.outstanding)}
                                </td>
                                <td
                                  className={`py-3.5 px-3 align-middle text-right font-mono font-semibold tabular-nums ${
                                    bp.completedWoOutstanding > 0
                                      ? 'text-stage-amber-text'
                                      : 'text-light-on-surface-variant'
                                  }`}
                                >
                                  {fmtMoney(bp.completedWoOutstanding)}
                                </td>
                                <td
                                  className={`py-3.5 px-3 align-middle text-right font-mono font-bold tabular-nums ${
                                    bp.collectionPercentage > 50
                                      ? 'text-stage-emerald-text'
                                      : 'text-stage-amber-text'
                                  }`}
                                >
                                  {bp.collectionPercentage}%
                                </td>
                                <td className="py-3.5 px-3 align-middle text-center font-mono text-light-on-surface tabular-nums">
                                  {bp.paidCount}
                                </td>
                                <td className="py-3.5 px-4 align-middle text-center font-mono text-light-on-surface tabular-nums">
                                  {bp.pendingCount}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Stacked Cards (< md) */}
                      <div className="md:hidden divide-y divide-hairline-border">
                        {paginatedBranchRows.map((bp) => (
                          <div key={`m-bp-${bp.branchId}`} className="p-4 flex flex-col gap-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <strong className="font-headline text-body-md text-light-on-surface">
                                {bp.branchName}
                              </strong>
                              <StageBadge
                                variant={bp.collectionPercentage > 50 ? 'emerald' : 'amber'}
                                size="sm"
                              >
                                {bp.collectionPercentage}%
                              </StageBadge>
                            </div>
                            <div className="grid grid-cols-2 gap-2 p-2.5 rounded-md bg-stage-slate-bg border border-hairline-border text-label-sm">
                              <div>
                                <span className="text-light-on-surface-variant block">
                                  {t('finance.overview.quotedRevenue')}
                                </span>
                                <span className="font-mono font-bold text-light-on-surface tabular-nums">
                                  {fmtMoney(bp.quoted)}
                                </span>
                              </div>
                              <div>
                                <span className="text-light-on-surface-variant block">
                                  {t('finance.overview.collectedPaid')}
                                </span>
                                <span className="font-mono font-bold text-stage-emerald-text tabular-nums">
                                  {fmtMoney(bp.collected)}
                                </span>
                              </div>
                              <div>
                                <span className="text-light-on-surface-variant block">
                                  {t('finance.overview.outstandingLabel')}
                                </span>
                                <span
                                  className={`font-mono font-bold tabular-nums ${
                                    bp.outstanding > 0 ? 'text-light-error' : 'text-stage-emerald-text'
                                  }`}
                                >
                                  {fmtMoney(bp.outstanding)}
                                </span>
                              </div>
                              <div>
                                <span className="text-light-on-surface-variant block">
                                  {t('finance.overview.completedWoOutstandingCol')}
                                </span>
                                <span
                                  className={`font-mono font-bold tabular-nums ${
                                    bp.completedWoOutstanding > 0
                                      ? 'text-stage-amber-text'
                                      : 'text-light-on-surface-variant'
                                  }`}
                                >
                                  {fmtMoney(bp.completedWoOutstanding)}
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
                  )}
                </div>
              )}

              {/* Pending Payment Work Orders Tracker */}
              <div ref={trackerSectionRef} id="pending-orders-tracker">
                <BentoCard padding="none" className="overflow-hidden">
                  <div className="p-5 border-b border-hairline-border flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <IconWell icon="receipt_long" variant="rose" size="md" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-headline text-headline-md text-light-on-surface">
                            {t('finance.tracker.title')}
                          </h2>
                          <StageBadge variant="rose" size="sm" className="font-mono">
                            {t('finance.tracker.casesBadge', {
                              count: pendingData?.pagination?.totalItems ?? 0,
                            })}
                          </StageBadge>
                        </div>
                        <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                          {t('finance.tracker.subtitle')}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <div className="w-full sm:w-[190px]">
                        <SearchableSelect
                          options={trackerStatusOptions}
                          value={trackerStatus}
                          onChange={(val) => {
                            setTrackerStatus(val);
                            setTrackerPage(1);
                          }}
                          placeholder={t('finance.tracker.allStatuses')}
                        />
                      </div>

                      <div className="relative w-full sm:w-[240px]">
                        <AppIcon
                          name="search"
                          size="lg"
                          className="text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          type="search"
                          className="ui-input pl-10 pr-4"
                          placeholder={t('finance.tracker.searchPlaceholder')}
                          value={trackerSearch}
                          onChange={(e) => setTrackerSearch(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>

                  {pendingLoading && !pendingData ? (
                    <div className="py-12 px-4 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
                      <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
                      <span className="font-body text-body-sm">{t('common.loading')}</span>
                    </div>
                  ) : !pendingData || pendingData.items.length === 0 ? (
                    <div className="p-5">
                      <EmptyState
                        icon="check_circle"
                        title={t('finance.tracker.noData')}
                        description={t('finance.tracker.noDataDesc')}
                        className="py-8"
                      />
                    </div>
                  ) : (
                    <>
                      {/* Desktop Table (>= md) */}
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full min-w-[880px] border-collapse text-left">
                          <thead>
                            <tr className="bg-slate-well border-b border-hairline-border">
                              <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                                {t('finance.tracker.folio')}
                              </th>
                              <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                                {t('finance.tracker.patient')}
                              </th>
                              <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                                {t('finance.tracker.doctorClinic')}
                              </th>
                              <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                                {t('finance.tracker.branch')}
                              </th>
                              <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                                {t('finance.tracker.quoted')}
                              </th>
                              <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                                {t('finance.tracker.paid')}
                              </th>
                              <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                                {t('finance.tracker.outstanding')}
                              </th>
                              <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                                {t('finance.tracker.estDueDate')}
                              </th>
                              <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                                {t('finance.tracker.status')}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline-border font-body text-body-sm">
                            {pendingData.items.map((item) => (
                              <tr
                                key={item.id}
                                onClick={() => setSelectedWorkOrderId(item.id)}
                                className="hover:bg-slate-well/50 transition-colors duration-state-change cursor-pointer"
                              >
                                <td className="py-3.5 px-4 align-middle">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <IconWell icon="description" variant="blue" size="sm" iconSize="sm" />
                                    <span className="font-mono font-bold text-light-on-surface">
                                      {item.folioNumber}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-3.5 px-3 align-middle font-semibold text-light-on-surface">
                                  {item.patient}
                                </td>
                                <td className="py-3.5 px-3 align-middle">
                                  <div className="font-semibold text-light-on-surface">
                                    {item.doctorName}
                                  </div>
                                  {item.clinicName && (
                                    <div className="text-label-sm text-light-on-surface-variant mt-0.5">
                                      {item.clinicName}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3.5 px-3 align-middle font-medium text-light-on-surface-variant">
                                  {item.branchCode || item.branchName}
                                </td>
                                <td className="py-3.5 px-3 align-middle text-right font-mono font-semibold tabular-nums text-light-on-surface">
                                  {fmtMoney(item.quoted)}
                                </td>
                                <td className="py-3.5 px-3 align-middle text-right font-mono font-semibold tabular-nums text-stage-emerald-text">
                                  {fmtMoney(item.collected)}
                                </td>
                                <td className="py-3.5 px-3 align-middle text-right font-mono font-bold tabular-nums text-light-error">
                                  {fmtMoney(item.outstanding)}
                                </td>
                                <td className="py-3.5 px-3 align-middle text-light-on-surface-variant tabular-nums">
                                  {item.deliveryDate
                                    ? formatDate(item.deliveryDate, { format: 'medium' })
                                    : '—'}
                                </td>
                                <td className="py-3.5 px-4 align-middle">
                                  <StageBadge
                                    variant={getOrderStageVariant(item.status)}
                                    size="sm"
                                    showDot
                                  >
                                    {t(`enums.workOrderStatus.${item.status}`, item.status)}
                                  </StageBadge>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Stacked Cards (< md) */}
                      <div className="md:hidden divide-y divide-hairline-border">
                        {pendingData.items.map((item) => (
                          <div
                            key={`m-tracker-${item.id}`}
                            onClick={() => setSelectedWorkOrderId(item.id)}
                            className="p-4 flex flex-col gap-3 cursor-pointer hover:bg-slate-well/40 transition-colors"
                          >
                            <div className="flex items-start justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <IconWell icon="description" variant="blue" size="sm" iconSize="sm" />
                                <div className="min-w-0">
                                  <div className="font-mono font-bold text-body-md text-light-on-surface">
                                    {item.folioNumber}
                                  </div>
                                  <div className="text-label-sm text-light-on-surface-variant">
                                    {item.branchCode || item.branchName} •{' '}
                                    {item.deliveryDate
                                      ? formatDate(item.deliveryDate, { format: 'medium' })
                                      : '—'}
                                  </div>
                                </div>
                              </div>
                              <StageBadge
                                variant={getOrderStageVariant(item.status)}
                                size="sm"
                                showDot
                              >
                                {t(`enums.workOrderStatus.${item.status}`, item.status)}
                              </StageBadge>
                            </div>

                            <div>
                              <div className="font-headline text-body-md font-bold text-light-on-surface">
                                {item.patient}
                              </div>
                              <div className="text-label-sm text-light-on-surface-variant">
                                {item.doctorName}
                                {item.clinicName ? ` • ${item.clinicName}` : ''}
                              </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2 p-2.5 rounded-md bg-stage-slate-bg border border-hairline-border text-label-sm">
                              <div>
                                <span className="text-light-on-surface-variant block">
                                  {t('finance.tracker.quoted')}
                                </span>
                                <span className="font-mono font-bold text-light-on-surface tabular-nums">
                                  {fmtMoney(item.quoted)}
                                </span>
                              </div>
                              <div>
                                <span className="text-light-on-surface-variant block">
                                  {t('finance.tracker.paid')}
                                </span>
                                <span className="font-mono font-bold text-stage-emerald-text tabular-nums">
                                  {fmtMoney(item.collected)}
                                </span>
                              </div>
                              <div>
                                <span className="text-light-on-surface-variant block">
                                  {t('finance.tracker.outstanding')}
                                </span>
                                <span className="font-mono font-bold text-light-error tabular-nums">
                                  {fmtMoney(item.outstanding)}
                                </span>
                              </div>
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
                      pageSize={trackerPageSize}
                      pageSizeOptions={[10, 25, 50, 100]}
                      onPageChange={(p) => setTrackerPage(p)}
                      onPageSizeChange={(sz) => {
                        setTrackerPageSize(sz);
                        setTrackerPage(1);
                      }}
                    />
                  )}
                </BentoCard>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: DOCTOR BALANCES                                           */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'doctorBalances' && (
        <div className="flex flex-col gap-5 min-w-0">
          {doctorLoading && !doctorData ? (
            <BentoCard padding="lg" className="py-14 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
              <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
              <span className="font-body text-body-sm">{t('common.loading')}</span>
            </BentoCard>
          ) : doctorData ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
                <KpiStatCard
                  label={t('finance.doctorBalances.quotedRevenue')}
                  value={fmtMoney(doctorData.kpis.quotedRevenue)}
                  icon={<AppIcon name="trending_up" size="md" />}
                  iconVariant="blue"
                  footerLeft={
                    <span className="text-light-on-surface-variant font-medium">
                      {t('finance.doctorBalances.allDoctors')}
                    </span>
                  }
                  footerRight={
                    <span className="font-mono font-bold text-light-on-surface tabular-nums">
                      {doctorData.kpis.totalDoctors}
                    </span>
                  }
                />

                <KpiStatCard
                  label={t('finance.doctorBalances.totalCollected')}
                  value={fmtMoney(doctorData.kpis.totalCollected)}
                  icon={<AppIcon name="payments" size="md" />}
                  iconVariant="emerald"
                  footerLeft={
                    <StageBadge variant="emerald" size="sm">
                      {t('finance.doctorBalances.percentCollected', {
                        percent: doctorData.kpis.collectionPercentage,
                      })}
                    </StageBadge>
                  }
                />

                <KpiStatCard
                  label={t('finance.doctorBalances.totalOutstandingBalance')}
                  value={fmtMoney(doctorData.kpis.totalOutstandingBalance)}
                  valueClassName="text-light-error"
                  icon={<AppIcon name="error" size="md" />}
                  iconVariant="rose"
                  footerLeft={
                    <StageBadge variant="rose" size="sm">
                      {t('finance.doctorBalances.withPendingCount', {
                        count: doctorData.kpis.doctorsWithPending,
                      })}
                    </StageBadge>
                  }
                />

                <KpiStatCard
                  label={t('finance.doctorBalances.completedWoOutstanding')}
                  value={fmtMoney(doctorData.kpis.completedWoOutstanding)}
                  valueClassName="text-stage-amber-text"
                  icon={<AppIcon name="check_circle" size="md" />}
                  iconVariant="amber"
                  footerLeft={
                    <span className="text-light-on-surface-variant font-medium">
                      {t('finance.doctorBalances.readyForCollection')}
                    </span>
                  }
                  footerRight={
                    <span className="font-mono font-bold text-light-on-surface tabular-nums">
                      {doctorData.kpis.completedOutstandingPercentage}%
                    </span>
                  }
                />
              </div>

              <BentoCard padding="none" className="overflow-hidden">
                <div className="p-5 border-b border-hairline-border flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <IconWell icon="group" variant="blue" size="md" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-headline text-headline-md text-light-on-surface">
                          {t('finance.doctorBalances.sectionTitle')}
                        </h2>
                        <StageBadge variant="blue" size="sm" className="font-mono">
                          {doctorData.pagination.totalItems}
                        </StageBadge>
                      </div>
                      <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                        {t('finance.doctorBalances.sectionSubtitle')}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <div className="relative w-full sm:w-[230px]">
                      <AppIcon
                        name="search"
                        size="lg"
                        className="text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      />
                      <input
                        type="search"
                        className="ui-input pl-10 pr-4"
                        placeholder={t('finance.doctorBalances.searchPlaceholder')}
                        value={doctorSearch}
                        onChange={(e) => setDoctorSearch(e.target.value)}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setDoctorOnlyPending((prev) => !prev);
                        setDoctorPage(1);
                      }}
                      className={
                        doctorOnlyPending
                          ? 'ui-btn-primary !min-h-[42px]'
                          : 'ui-btn-secondary !min-h-[42px]'
                      }
                    >
                      <AppIcon name="payments" size="sm" />
                      <span>{t('finance.doctorBalances.onlyPending')}</span>
                    </button>
                  </div>
                </div>

                {doctorData.items.length === 0 ? (
                  <div className="p-5">
                    <EmptyState
                      icon="group"
                      title={t('finance.doctorBalances.noData')}
                      description={t('finance.doctorBalances.noDataDesc')}
                      className="py-8"
                    />
                  </div>
                ) : (
                  <>
                    {/* Desktop Table (>= md) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full min-w-[920px] border-collapse text-left">
                        <thead>
                          <tr className="bg-slate-well border-b border-hairline-border">
                            <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                              {t('finance.doctorBalances.doctor')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                              {t('finance.doctorBalances.clinic')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-center">
                              {t('finance.doctorBalances.totalOrders')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                              {t('finance.doctorBalances.quoted')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                              {t('finance.doctorBalances.collected')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                              {t('finance.doctorBalances.totalOutstandingCol')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                              {t('finance.doctorBalances.completedWoOutstandingCol')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-center">
                              {t('finance.doctorBalances.status')}
                            </th>
                            <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                              {t('finance.doctorBalances.actions')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline-border font-body text-body-sm">
                          {doctorData.items.map((doc) => (
                            <tr
                              key={doc.id}
                              className="hover:bg-slate-well/50 transition-colors duration-state-change"
                            >
                              <td className="py-3.5 px-4 align-middle">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className="w-8 h-8 rounded-md text-light-on-primary text-label-sm font-bold inline-flex items-center justify-center shrink-0"
                                    style={{
                                      backgroundColor: doc.colorCode || 'rgb(var(--ui-primary-rgb))',
                                    }}
                                  >
                                    {getDoctorInitials(doc.name)}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="font-semibold text-light-on-surface truncate">
                                      {doc.name}
                                    </div>
                                    {doc.phone && (
                                      <div className="text-label-sm text-light-on-surface-variant">
                                        {doc.phone}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-3.5 px-3 align-middle text-light-on-surface-variant">
                                <div className="inline-flex items-center gap-1.5">
                                  <AppIcon name="apartment" size="xs" />
                                  <span>{doc.clinicName || '—'}</span>
                                </div>
                              </td>
                              <td className="py-3.5 px-3 align-middle text-center">
                                <StageBadge variant="blue" size="sm" className="font-mono">
                                  {doc.totalOrders}
                                </StageBadge>
                              </td>
                              <td className="py-3.5 px-3 align-middle text-right font-mono font-semibold tabular-nums text-light-on-surface">
                                {fmtMoney(doc.quoted)}
                              </td>
                              <td className="py-3.5 px-3 align-middle text-right font-mono font-semibold tabular-nums text-stage-emerald-text">
                                {fmtMoney(doc.collected)}
                              </td>
                              <td
                                className={`py-3.5 px-3 align-middle text-right font-mono font-bold tabular-nums ${
                                  doc.outstanding > 0 ? 'text-light-error' : 'text-stage-emerald-text'
                                }`}
                              >
                                {fmtMoney(doc.outstanding)}
                              </td>
                              <td
                                className={`py-3.5 px-3 align-middle text-right font-mono font-bold tabular-nums ${
                                  doc.completedWoOutstanding > 0
                                    ? 'text-stage-amber-text'
                                    : 'text-light-on-surface-variant'
                                }`}
                              >
                                {fmtMoney(doc.completedWoOutstanding)}
                              </td>
                              <td className="py-3.5 px-3 align-middle text-center">
                                {doc.status === 'PENDING' ? (
                                  <StageBadge variant="amber" size="sm" showDot>
                                    {t('finance.doctorBalances.pendingBadge', {
                                      count: doc.pendingCount,
                                    })}
                                  </StageBadge>
                                ) : (
                                  <StageBadge variant="emerald" size="sm" showDot>
                                    {t('finance.doctorBalances.settledBadge')}
                                  </StageBadge>
                                )}
                              </td>
                              <td className="py-3.5 px-4 align-middle text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setViewOrdersDoctor({
                                      id: doc.id,
                                      name: doc.name,
                                      clinicName: doc.clinicName,
                                    })
                                  }
                                  className="ui-btn-secondary !min-h-[36px] !px-3 !py-1.5 !text-[12px]"
                                >
                                  <AppIcon name="description" size="xs" />
                                  <span>{t('finance.doctorBalances.viewOrders')}</span>
                                </button>
                              </td>
                            </tr>
                          ))}

                          {/* Subtotal Row */}
                          <tr className="bg-stage-slate-bg border-t-2 border-hairline-border">
                            <td className="py-3.5 px-4 font-headline font-bold text-light-on-surface">
                              {t('finance.doctorBalances.subtotal')}
                            </td>
                            <td className="py-3.5 px-3 text-light-on-surface-variant">—</td>
                            <td className="py-3.5 px-3 text-center font-mono font-bold text-light-primary">
                              {doctorData.subtotal.totalOrders}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono font-bold tabular-nums text-light-on-surface">
                              {fmtMoney(doctorData.subtotal.quoted)}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono font-bold tabular-nums text-stage-emerald-text">
                              {fmtMoney(doctorData.subtotal.collected)}
                            </td>
                            <td
                              className={`py-3.5 px-3 text-right font-mono font-bold tabular-nums ${
                                doctorData.subtotal.outstanding > 0
                                  ? 'text-light-error'
                                  : 'text-stage-emerald-text'
                              }`}
                            >
                              {fmtMoney(doctorData.subtotal.outstanding)}
                            </td>
                            <td
                              className={`py-3.5 px-3 text-right font-mono font-bold tabular-nums ${
                                doctorData.subtotal.completedWoOutstanding > 0
                                  ? 'text-stage-amber-text'
                                  : 'text-light-on-surface-variant'
                              }`}
                            >
                              {fmtMoney(doctorData.subtotal.completedWoOutstanding)}
                            </td>
                            <td className="py-3.5 px-3 text-center text-light-on-surface-variant">—</td>
                            <td className="py-3.5 px-4 text-right text-light-on-surface-variant">—</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Stacked Cards (< md) */}
                    <div className="md:hidden divide-y divide-hairline-border">
                      {doctorData.items.map((doc) => (
                        <div key={`m-doc-${doc.id}`} className="p-4 flex flex-col gap-3">
                          <div className="flex items-start justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="w-9 h-9 rounded-md text-light-on-primary text-label-sm font-bold inline-flex items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: doc.colorCode || 'rgb(var(--ui-primary-rgb))',
                                }}
                              >
                                {getDoctorInitials(doc.name)}
                              </span>
                              <div className="min-w-0">
                                <div className="font-headline text-body-md font-bold text-light-on-surface">
                                  {doc.name}
                                </div>
                                <div className="text-label-sm text-light-on-surface-variant">
                                  {doc.clinicName || '—'}
                                  {doc.phone ? ` • ${doc.phone}` : ''}
                                </div>
                              </div>
                            </div>

                            {doc.status === 'PENDING' ? (
                              <StageBadge variant="amber" size="sm" showDot>
                                {t('finance.doctorBalances.pendingBadge', {
                                  count: doc.pendingCount,
                                })}
                              </StageBadge>
                            ) : (
                              <StageBadge variant="emerald" size="sm" showDot>
                                {t('finance.doctorBalances.settledBadge')}
                              </StageBadge>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-2 p-2.5 rounded-md bg-stage-slate-bg border border-hairline-border text-label-sm">
                            <div>
                              <span className="text-light-on-surface-variant block">
                                {t('finance.doctorBalances.quoted')}
                              </span>
                              <span className="font-mono font-bold text-light-on-surface tabular-nums">
                                {fmtMoney(doc.quoted)}
                              </span>
                            </div>
                            <div>
                              <span className="text-light-on-surface-variant block">
                                {t('finance.doctorBalances.collected')}
                              </span>
                              <span className="font-mono font-bold text-stage-emerald-text tabular-nums">
                                {fmtMoney(doc.collected)}
                              </span>
                            </div>
                            <div>
                              <span className="text-light-on-surface-variant block">
                                {t('finance.doctorBalances.totalOutstandingCol')}
                              </span>
                              <span
                                className={`font-mono font-bold tabular-nums ${
                                  doc.outstanding > 0 ? 'text-light-error' : 'text-stage-emerald-text'
                                }`}
                              >
                                {fmtMoney(doc.outstanding)}
                              </span>
                            </div>
                            <div>
                              <span className="text-light-on-surface-variant block">
                                {t('finance.doctorBalances.completedWoOutstandingCol')}
                              </span>
                              <span
                                className={`font-mono font-bold tabular-nums ${
                                  doc.completedWoOutstanding > 0
                                    ? 'text-stage-amber-text'
                                    : 'text-light-on-surface-variant'
                                }`}
                              >
                                {fmtMoney(doc.completedWoOutstanding)}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setViewOrdersDoctor({
                                id: doc.id,
                                name: doc.name,
                                clinicName: doc.clinicName,
                              })
                            }
                            className="ui-btn-secondary w-full !min-h-[42px]"
                          >
                            <AppIcon name="description" size="sm" />
                            <span>
                              {t('finance.doctorBalances.viewOrders')} ({doc.totalOrders})
                            </span>
                          </button>
                        </div>
                      ))}

                      {/* Mobile Subtotal Card */}
                      <div className="p-4 bg-stage-slate-bg flex flex-col gap-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <strong className="font-headline text-body-md text-light-on-surface">
                            {t('finance.doctorBalances.subtotal')}
                          </strong>
                          <StageBadge variant="blue" size="sm" className="font-mono">
                            {doctorData.subtotal.totalOrders} {t('finance.overview.orders')}
                          </StageBadge>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-label-sm">
                          <div>
                            <span className="text-light-on-surface-variant block">
                              {t('finance.doctorBalances.quoted')}
                            </span>
                            <span className="font-mono font-bold text-light-on-surface tabular-nums">
                              {fmtMoney(doctorData.subtotal.quoted)}
                            </span>
                          </div>
                          <div>
                            <span className="text-light-on-surface-variant block">
                              {t('finance.doctorBalances.collected')}
                            </span>
                            <span className="font-mono font-bold text-stage-emerald-text tabular-nums">
                              {fmtMoney(doctorData.subtotal.collected)}
                            </span>
                          </div>
                          <div>
                            <span className="text-light-on-surface-variant block">
                              {t('finance.doctorBalances.totalOutstandingCol')}
                            </span>
                            <span className="font-mono font-bold text-light-error tabular-nums">
                              {fmtMoney(doctorData.subtotal.outstanding)}
                            </span>
                          </div>
                          <div>
                            <span className="text-light-on-surface-variant block">
                              {t('finance.doctorBalances.completedWoOutstandingCol')}
                            </span>
                            <span className="font-mono font-bold text-stage-amber-text tabular-nums">
                              {fmtMoney(doctorData.subtotal.completedWoOutstanding)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {doctorData.pagination.totalItems > 0 && (
                  <Pagination
                    currentPage={doctorData.pagination.page}
                    totalPages={doctorData.pagination.totalPages}
                    totalItems={doctorData.pagination.totalItems}
                    pageSize={doctorPageSize}
                    pageSizeOptions={[10, 25, 50, 100]}
                    onPageChange={(p) => setDoctorPage(p)}
                    onPageSizeChange={(sz) => {
                      setDoctorPageSize(sz);
                      setDoctorPage(1);
                    }}
                  />
                )}
              </BentoCard>
            </>
          ) : null}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 3: DOCTOR LISTS                                              */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'doctorLists' && (
        <div className="flex flex-col gap-5 min-w-0">
          {listsLoading && !listsData ? (
            <BentoCard padding="lg" className="py-14 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
              <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
              <span className="font-body text-body-sm">{t('common.loading')}</span>
            </BentoCard>
          ) : listsData ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
                <KpiStatCard
                  label={t('finance.doctorLists.quotedRevenue')}
                  value={fmtMoney(listsData.kpis.quotedRevenue)}
                  icon={<AppIcon name="trending_up" size="md" />}
                  iconVariant="blue"
                  footerLeft={
                    <span className="text-light-on-surface-variant font-medium">
                      {t('finance.doctorLists.doctorListsCount')}
                    </span>
                  }
                  footerRight={
                    <span className="font-mono font-bold text-light-on-surface tabular-nums">
                      {listsData.kpis.totalLists}
                    </span>
                  }
                />

                <KpiStatCard
                  label={t('finance.doctorLists.totalCollected')}
                  value={fmtMoney(listsData.kpis.totalCollected)}
                  icon={<AppIcon name="payments" size="md" />}
                  iconVariant="emerald"
                  footerLeft={
                    <StageBadge variant="emerald" size="sm">
                      {t('finance.doctorLists.percentCollected', {
                        percent: listsData.kpis.collectionPercentage,
                      })}
                    </StageBadge>
                  }
                />

                <KpiStatCard
                  label={t('finance.doctorLists.totalOutstandingBalance')}
                  value={fmtMoney(listsData.kpis.totalOutstandingBalance)}
                  valueClassName="text-light-error"
                  icon={<AppIcon name="error" size="md" />}
                  iconVariant="rose"
                  footerLeft={
                    <StageBadge variant="rose" size="sm">
                      {t('finance.doctorLists.withPendingCount', {
                        count: listsData.kpis.listsWithPending,
                      })}
                    </StageBadge>
                  }
                />

                <KpiStatCard
                  label={t('finance.doctorLists.completedWoOutstanding')}
                  value={fmtMoney(listsData.kpis.completedWoOutstanding)}
                  valueClassName={
                    listsData.kpis.completedWoOutstanding > 0
                      ? 'text-stage-amber-text'
                      : 'text-light-on-surface'
                  }
                  icon={<AppIcon name="check_circle" size="md" />}
                  iconVariant="amber"
                  footerLeft={
                    <span className="text-light-on-surface-variant font-medium">
                      {t('finance.doctorLists.readyForCollection')}
                    </span>
                  }
                  footerRight={
                    <span className="font-mono font-bold text-light-on-surface tabular-nums">
                      {listsData.kpis.completedOutstandingPercentage}%
                    </span>
                  }
                />
              </div>

              <BentoCard padding="none" className="overflow-hidden">
                <div className="p-5 border-b border-hairline-border flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <IconWell icon="list_alt" variant="violet" size="md" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-headline text-headline-md text-light-on-surface">
                          {t('finance.doctorLists.sectionTitle')}
                        </h2>
                        <StageBadge variant="violet" size="sm" className="font-mono">
                          {listsData.pagination.totalItems}
                        </StageBadge>
                      </div>
                      <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                        {t('finance.doctorLists.sectionSubtitle')}
                      </p>
                    </div>
                  </div>

                  <div className="relative w-full sm:w-[240px]">
                    <AppIcon
                      name="search"
                      size="lg"
                      className="text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="search"
                      className="ui-input pl-10 pr-4"
                      placeholder={t('finance.doctorLists.searchPlaceholder')}
                      value={listsSearch}
                      onChange={(e) => setListsSearch(e.target.value)}
                    />
                  </div>
                </div>

                {listsData.items.length === 0 ? (
                  <div className="p-5">
                    <EmptyState
                      icon="list_alt"
                      title={t('finance.doctorLists.noData')}
                      description={t('finance.doctorLists.noDataDesc')}
                      className="py-8"
                    />
                  </div>
                ) : (
                  <>
                    {/* Desktop Table (>= md) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full min-w-[920px] border-collapse text-left">
                        <thead>
                          <tr className="bg-slate-well border-b border-hairline-border">
                            <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                              {t('finance.doctorLists.listName')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-center">
                              {t('finance.doctorLists.members')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-center">
                              {t('finance.doctorLists.totalOrders')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                              {t('finance.doctorLists.quoted')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                              {t('finance.doctorLists.collected')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                              {t('finance.doctorLists.totalOutstandingCol')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                              {t('finance.doctorLists.completedWoOutstandingCol')}
                            </th>
                            <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-center">
                              {t('finance.doctorLists.status')}
                            </th>
                            <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                              {t('finance.doctorLists.actions')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline-border font-body text-body-sm">
                          {listsData.items.map((item) => (
                            <tr
                              key={item.id}
                              className="hover:bg-slate-well/50 transition-colors duration-state-change"
                            >
                              <td className="py-3.5 px-4 align-middle">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <IconWell icon="list_alt" variant="blue" size="sm" iconSize="sm" />
                                  <div className="min-w-0">
                                    <div className="font-semibold text-light-on-surface">
                                      {item.name}
                                    </div>
                                    {item.description && (
                                      <div className="text-label-sm text-light-on-surface-variant">
                                        {item.description}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-3.5 px-3 align-middle text-center">
                                <StageBadge variant="violet" size="sm" className="font-mono">
                                  {t('finance.doctorLists.membersBadge', {
                                    count: item.memberCount,
                                  })}
                                </StageBadge>
                              </td>
                              <td className="py-3.5 px-3 align-middle text-center">
                                <StageBadge variant="blue" size="sm" className="font-mono">
                                  {item.totalOrders}
                                </StageBadge>
                              </td>
                              <td className="py-3.5 px-3 align-middle text-right font-mono font-semibold tabular-nums text-light-on-surface">
                                {fmtMoney(item.quoted)}
                              </td>
                              <td className="py-3.5 px-3 align-middle text-right font-mono font-semibold tabular-nums text-stage-emerald-text">
                                {fmtMoney(item.collected)}
                              </td>
                              <td
                                className={`py-3.5 px-3 align-middle text-right font-mono font-bold tabular-nums ${
                                  item.outstanding > 0
                                    ? 'text-light-error'
                                    : 'text-stage-emerald-text'
                                }`}
                              >
                                {fmtMoney(item.outstanding)}
                              </td>
                              <td
                                className={`py-3.5 px-3 align-middle text-right font-mono font-bold tabular-nums ${
                                  item.completedWoOutstanding > 0
                                    ? 'text-stage-amber-text'
                                    : 'text-light-on-surface-variant'
                                }`}
                              >
                                {fmtMoney(item.completedWoOutstanding)}
                              </td>
                              <td className="py-3.5 px-3 align-middle text-center">
                                {item.status === 'PENDING' ? (
                                  <StageBadge variant="amber" size="sm" showDot>
                                    {t('finance.doctorLists.pendingBadge', {
                                      count: item.pendingCount,
                                    })}
                                  </StageBadge>
                                ) : (
                                  <StageBadge variant="emerald" size="sm" showDot>
                                    {t('finance.doctorLists.settledBadge')}
                                  </StageBadge>
                                )}
                              </td>
                              <td className="py-3.5 px-4 align-middle text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setViewBreakdownList({
                                      id: item.id,
                                      name: item.name,
                                      description: item.description,
                                    })
                                  }
                                  className="ui-btn-secondary !min-h-[36px] !px-3 !py-1.5 !text-[12px]"
                                >
                                  <AppIcon name="description" size="xs" />
                                  <span>{t('finance.doctorLists.viewBreakdown')}</span>
                                </button>
                              </td>
                            </tr>
                          ))}

                          {/* Subtotal Row */}
                          <tr className="bg-stage-slate-bg border-t-2 border-hairline-border">
                            <td className="py-3.5 px-4 font-headline font-bold text-light-on-surface">
                              {t('finance.doctorLists.subtotal')}
                            </td>
                            <td className="py-3.5 px-3 text-center font-mono font-bold text-stage-violet-text">
                              {listsData.subtotal.totalMembers}
                            </td>
                            <td className="py-3.5 px-3 text-center font-mono font-bold text-light-primary">
                              {listsData.subtotal.totalOrders}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono font-bold tabular-nums text-light-on-surface">
                              {fmtMoney(listsData.subtotal.quoted)}
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono font-bold tabular-nums text-stage-emerald-text">
                              {fmtMoney(listsData.subtotal.collected)}
                            </td>
                            <td
                              className={`py-3.5 px-3 text-right font-mono font-bold tabular-nums ${
                                listsData.subtotal.outstanding > 0
                                  ? 'text-light-error'
                                  : 'text-stage-emerald-text'
                              }`}
                            >
                              {fmtMoney(listsData.subtotal.outstanding)}
                            </td>
                            <td
                              className={`py-3.5 px-3 text-right font-mono font-bold tabular-nums ${
                                listsData.subtotal.completedWoOutstanding > 0
                                  ? 'text-stage-amber-text'
                                  : 'text-light-on-surface-variant'
                              }`}
                            >
                              {fmtMoney(listsData.subtotal.completedWoOutstanding)}
                            </td>
                            <td className="py-3.5 px-3 text-center text-light-on-surface-variant">—</td>
                            <td className="py-3.5 px-4 text-right text-light-on-surface-variant">—</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Stacked Cards (< md) */}
                    <div className="md:hidden divide-y divide-hairline-border">
                      {listsData.items.map((item) => (
                        <div key={`m-list-${item.id}`} className="p-4 flex flex-col gap-3">
                          <div className="flex items-start justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <IconWell icon="list_alt" variant="blue" size="sm" iconSize="sm" />
                              <div className="min-w-0">
                                <div className="font-headline text-body-md font-bold text-light-on-surface">
                                  {item.name}
                                </div>
                                {item.description && (
                                  <div className="text-label-sm text-light-on-surface-variant">
                                    {item.description}
                                  </div>
                                )}
                              </div>
                            </div>

                            {item.status === 'PENDING' ? (
                              <StageBadge variant="amber" size="sm" showDot>
                                {t('finance.doctorLists.pendingBadge', {
                                  count: item.pendingCount,
                                })}
                              </StageBadge>
                            ) : (
                              <StageBadge variant="emerald" size="sm" showDot>
                                {t('finance.doctorLists.settledBadge')}
                              </StageBadge>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <StageBadge variant="violet" size="sm" className="font-mono">
                              {t('finance.doctorLists.membersBadge', { count: item.memberCount })}
                            </StageBadge>
                            <StageBadge variant="blue" size="sm" className="font-mono">
                              {item.totalOrders} {t('finance.overview.orders')}
                            </StageBadge>
                          </div>

                          <div className="grid grid-cols-2 gap-2 p-2.5 rounded-md bg-stage-slate-bg border border-hairline-border text-label-sm">
                            <div>
                              <span className="text-light-on-surface-variant block">
                                {t('finance.doctorLists.quoted')}
                              </span>
                              <span className="font-mono font-bold text-light-on-surface tabular-nums">
                                {fmtMoney(item.quoted)}
                              </span>
                            </div>
                            <div>
                              <span className="text-light-on-surface-variant block">
                                {t('finance.doctorLists.collected')}
                              </span>
                              <span className="font-mono font-bold text-stage-emerald-text tabular-nums">
                                {fmtMoney(item.collected)}
                              </span>
                            </div>
                            <div>
                              <span className="text-light-on-surface-variant block">
                                {t('finance.doctorLists.totalOutstandingCol')}
                              </span>
                              <span
                                className={`font-mono font-bold tabular-nums ${
                                  item.outstanding > 0
                                    ? 'text-light-error'
                                    : 'text-stage-emerald-text'
                                }`}
                              >
                                {fmtMoney(item.outstanding)}
                              </span>
                            </div>
                            <div>
                              <span className="text-light-on-surface-variant block">
                                {t('finance.doctorLists.completedWoOutstandingCol')}
                              </span>
                              <span
                                className={`font-mono font-bold tabular-nums ${
                                  item.completedWoOutstanding > 0
                                    ? 'text-stage-amber-text'
                                    : 'text-light-on-surface-variant'
                                }`}
                              >
                                {fmtMoney(item.completedWoOutstanding)}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setViewBreakdownList({
                                id: item.id,
                                name: item.name,
                                description: item.description,
                              })
                            }
                            className="ui-btn-secondary w-full !min-h-[42px]"
                          >
                            <AppIcon name="description" size="sm" />
                            <span>{t('finance.doctorLists.viewBreakdown')}</span>
                          </button>
                        </div>
                      ))}

                      {/* Mobile Subtotal Card */}
                      <div className="p-4 bg-stage-slate-bg flex flex-col gap-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <strong className="font-headline text-body-md text-light-on-surface">
                            {t('finance.doctorLists.subtotal')}
                          </strong>
                          <StageBadge variant="violet" size="sm" className="font-mono">
                            {listsData.subtotal.totalMembers} {t('finance.doctorLists.members')} •{' '}
                            {listsData.subtotal.totalOrders} {t('finance.overview.orders')}
                          </StageBadge>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-label-sm">
                          <div>
                            <span className="text-light-on-surface-variant block">
                              {t('finance.doctorLists.quoted')}
                            </span>
                            <span className="font-mono font-bold text-light-on-surface tabular-nums">
                              {fmtMoney(listsData.subtotal.quoted)}
                            </span>
                          </div>
                          <div>
                            <span className="text-light-on-surface-variant block">
                              {t('finance.doctorLists.collected')}
                            </span>
                            <span className="font-mono font-bold text-stage-emerald-text tabular-nums">
                              {fmtMoney(listsData.subtotal.collected)}
                            </span>
                          </div>
                          <div>
                            <span className="text-light-on-surface-variant block">
                              {t('finance.doctorLists.totalOutstandingCol')}
                            </span>
                            <span className="font-mono font-bold text-light-error tabular-nums">
                              {fmtMoney(listsData.subtotal.outstanding)}
                            </span>
                          </div>
                          <div>
                            <span className="text-light-on-surface-variant block">
                              {t('finance.doctorLists.completedWoOutstandingCol')}
                            </span>
                            <span className="font-mono font-bold text-stage-amber-text tabular-nums">
                              {fmtMoney(listsData.subtotal.completedWoOutstanding)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {listsData.pagination.totalItems > 0 && (
                  <Pagination
                    currentPage={listsData.pagination.page}
                    totalPages={listsData.pagination.totalPages}
                    totalItems={listsData.pagination.totalItems}
                    pageSize={listsPageSize}
                    pageSizeOptions={[10, 25, 50, 100]}
                    onPageChange={(p) => setListsPage(p)}
                    onPageSizeChange={(sz) => {
                      setListsPageSize(sz);
                      setListsPage(1);
                    }}
                  />
                )}
              </BentoCard>
            </>
          ) : null}
        </div>
      )}

      {/* ────── Modals ────── */}
      {viewOrdersDoctor && (
        <DoctorOrdersModal
          doctorId={viewOrdersDoctor.id}
          doctorName={viewOrdersDoctor.name}
          clinicName={viewOrdersDoctor.clinicName}
          branchId={selectedBranchId !== 'all' ? selectedBranchId : undefined}
          moduleKey="LAB"
          startDate={startDate}
          endDate={endDate}
          onClose={() => setViewOrdersDoctor(null)}
          onRefresh={refreshActiveAfterModalChange}
        />
      )}

      {viewBreakdownList && (
        <DoctorListBreakdownModal
          listId={viewBreakdownList.id}
          listName={viewBreakdownList.name}
          listDescription={viewBreakdownList.description}
          branchId={selectedBranchId !== 'all' ? selectedBranchId : undefined}
          moduleKey="LAB"
          startDate={startDate}
          endDate={endDate}
          onClose={() => setViewBreakdownList(null)}
          onRefresh={refreshActiveAfterModalChange}
        />
      )}

      {selectedWorkOrderId && (
        <ViewWorkOrderModal
          workOrderId={selectedWorkOrderId}
          isOpen={Boolean(selectedWorkOrderId)}
          initialTab="payments"
          onClose={() => setSelectedWorkOrderId(null)}
          onOrderUpdated={refreshActiveAfterModalChange}
        />
      )}
    </div>
  );
};
