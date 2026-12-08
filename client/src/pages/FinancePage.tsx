import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ClinicFinanceView } from '../components/finance/ClinicFinanceView';
import { formatCompactAxisValue } from '../components/finance/chartUtils';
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
import { KpiStatCard } from '../components/finance/KpiStatCard';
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

  const handleManualRefresh = () => {
    if (activeTab === 'overview') {
      fetchOverview();
      fetchPendingOrders();
    } else if (activeTab === 'doctorBalances') {
      fetchDoctorBalances();
    } else if (activeTab === 'doctorLists') {
      fetchDoctorLists();
    }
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
      icon: 'monitoring',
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

  // Compact Dual Branch Comparison Card (5 cols) matching Lab Finance HTML design
  const renderBranchComparisonCard = () => {
    if (!overviewData?.branchCharts) return null;
    const revData = overviewData.branchCharts.revenueByBranch || [];
    const collOutData = overviewData.branchCharts.collectionsVsOutstandingByBranch || [];
    if (!revData.length && !collOutData.length) return null;

    const revMax = Math.max(...revData.map((d) => d.revenue || 0), 1);
    const collMax = Math.max(
      ...collOutData.flatMap((d) => [d.collected || 0, d.outstanding || 0]),
      1,
    );
    const totalCollectedSum = collOutData.reduce((s, d) => s + (d.collected || 0), 0);
    const totalOutstandingSum = collOutData.reduce((s, d) => s + (d.outstanding || 0), 0);

    return (
      <BentoCard padding="md" className="lg:col-span-5 flex flex-col justify-between gap-4 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-title-md text-light-on-surface truncate">
            {t('finance.overview.branchRevenueAndCollections')}
          </h2>
          <span className="px-2.5 py-0.5 rounded-full bg-stage-slate-bg border border-hairline-border font-mono text-label-sm text-light-on-surface-variant shrink-0">
            {t('finance.overview.branchesCount', { count: branchTotalItems })}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
          {/* Panel 1: Revenue by Branch */}
          <div className="rounded-md bg-stage-slate-bg border border-hairline-border p-3 flex flex-col justify-between gap-2.5">
            <div className="font-label text-label-sm text-light-on-surface-variant">
              {t('finance.overview.revenueByBranch')}
            </div>

            <div className="overflow-x-auto no-scrollbar">
              <div className="h-28 flex items-end justify-center gap-4 border-b border-hairline-border pb-2 px-1 min-w-fit">
                {revData.map((row) => {
                  const val = row.revenue || 0;
                  const barH = val > 0 ? Math.max(10, Math.round((val / revMax) * 96)) : 4;
                  return (
                    <div
                      key={row.branchName}
                      className="flex flex-col items-center gap-1 shrink-0"
                    >
                      <div
                        className={`w-8 rounded-t-sm transition-all duration-300 ${
                          val > 0 ? 'bg-light-primary' : 'bg-light-surface-container-highest'
                        }`}
                        style={{ height: `${barH}px` }}
                        title={`${row.branchName} ${fmtMoney(val)}`}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 font-body text-label-sm tabular-nums">
              {revData.map((row) => {
                const shortName =
                  row.branchName.length > 8 ? `${row.branchName.slice(0, 7)}…` : row.branchName;
                const val = row.revenue || 0;
                return (
                  <span
                    key={`lbl-${row.branchName}`}
                    className={
                      val > 0 ? 'text-light-primary font-medium' : 'text-light-on-surface-variant'
                    }
                    title={`${row.branchName}: ${fmtMoney(val)}`}
                  >
                    {shortName}: {formatCompactAxisValue(val)}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Panel 2: Paid vs Outstanding */}
          <div className="rounded-md bg-stage-slate-bg border border-hairline-border p-3 flex flex-col justify-between gap-2.5">
            <div className="font-label text-label-sm text-light-on-surface-variant">
              {t('finance.overview.paidVsOutstanding')}
            </div>

            <div className="overflow-x-auto no-scrollbar">
              <div className="h-28 flex items-end justify-center gap-4 border-b border-hairline-border pb-2 px-1 min-w-fit">
                {collOutData.map((row) => {
                  const collVal = row.collected || 0;
                  const outVal = row.outstanding || 0;
                  const collH = collVal > 0 ? Math.max(6, Math.round((collVal / collMax) * 96)) : 4;
                  const outH = outVal > 0 ? Math.max(6, Math.round((outVal / collMax) * 96)) : 4;
                  return (
                    <div
                      key={row.branchName}
                      className="flex flex-col items-center gap-1 shrink-0"
                    >
                      <div className="flex items-end gap-2 h-24">
                        <div
                          className="w-7 rounded-t-sm bg-success transition-all duration-300"
                          style={{ height: `${collH}px` }}
                          title={`${row.branchName} ${t('finance.overview.paidCollections')}: ${fmtMoney(collVal)}`}
                        />
                        <div
                          className="w-7 rounded-t-sm bg-warning transition-all duration-300"
                          style={{ height: `${outH}px` }}
                          title={`${row.branchName} ${t('finance.overview.outstandingLabel')}: ${fmtMoney(outVal)}`}
                        />
                      </div>
                      {collOutData.length > 1 && (
                        <span className="font-mono text-[10px] text-light-on-surface-variant font-semibold">
                          {row.branchName.length > 8
                            ? `${row.branchName.slice(0, 7)}…`
                            : row.branchName}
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
                <span>{formatCompactAxisValue(totalCollectedSum)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-stage-amber-text font-medium">
                <span className="w-2 h-2 rounded-full bg-warning shrink-0" />
                <span>{formatCompactAxisValue(totalOutstandingSum)}</span>
              </span>
            </div>
          </div>
        </div>
      </BentoCard>
    );
  };

  const collectionEffClamped = Math.min(
    100,
    Math.max(0, overviewData?.kpis?.collectionPercentage ?? 0),
  );

  return (
    <div className="flex flex-col gap-5 w-full min-w-0">
      {/* Unified Page Header + Integrated Sub-View Tabs */}
      <PageHeader
        elevated
        title={t('finance.overviewTitle')}
        subtitle={`${headerBranchLabel} • ${t('finance.overviewSubtitle')}`}
        leadingIcon={<IconWell icon="account_balance" variant="blue" size="lg" />}
        badge={{
          label: t('finance.liveSync'),
          variant: 'emerald',
          showDot: true,
        }}
        onRefresh={handleManualRefresh}
        refreshing={overviewLoading || pendingLoading || doctorLoading || listsLoading}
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
        footer={
          <SegmentedTabs<TabKey>
            items={tabItems}
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel={t('finance.overviewTitle')}
          />
        }
      />

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: OVERVIEW                                                  */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'overview' && (
        <div className="flex flex-col gap-5 min-w-0">
          {overviewLoading && !overviewData ? (
            <BentoCard
              padding="lg"
              className="py-14 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant"
            >
              <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
              <span className="font-body text-body-sm">{t('common.loading', 'Loading...')}</span>
            </BentoCard>
          ) : overviewData ? (
            <>
              {/* Hero Revenue Card (4 cols) + 2×2 Lab KPI Grid (8 cols) */}
              <section
                aria-label={t('finance.overviewTitle')}
                className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
              >
                {/* Left Hero Revenue & Collection Efficiency Card */}
                <BentoCard
                  radius="xl"
                  padding="md"
                  className="lg:col-span-4 flex flex-col justify-between gap-4 min-w-0"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold">
                        {t('finance.overview.totalRevenue')}
                      </span>
                      <IconWell icon="trending_up" variant="blue" size="md" />
                    </div>
                    <div className="font-display text-display-lg text-light-on-surface tabular-nums leading-tight break-words">
                      {fmtMoney(overviewData.kpis.totalRevenue)}
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {t('finance.overview.avgPerMonth')}:{' '}
                      <strong className="font-mono text-light-on-surface">
                        {fmtMoney(overviewData.kpis.avgMonthlyRevenue)}
                      </strong>
                    </p>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-hairline-border">
                    <div className="flex items-center justify-between font-body text-body-sm">
                      <span className="text-light-on-surface-variant">
                        {t('finance.overview.totalWorkOrders')}
                      </span>
                      <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                        {t('finance.overview.casesShort', {
                          count: overviewData.kpis.totalOrders,
                        })}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-body text-body-sm">
                      <span className="text-light-on-surface-variant">
                        {t('finance.overview.settledCasesLabel')}
                      </span>
                      <span className="font-mono font-semibold text-stage-emerald-text tabular-nums">
                        {overviewData.kpis.paidCount} / {overviewData.kpis.totalOrders}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between font-label text-label-sm">
                      <span className="text-light-on-surface-variant">
                        {t('finance.overview.collectionEfficiency')}
                      </span>
                      <span className="font-mono text-light-primary font-semibold tabular-nums">
                        {overviewData.kpis.collectionPercentage}%
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-well overflow-hidden">
                      <div
                        className="h-full rounded-full bg-light-primary transition-all duration-300"
                        style={{ width: `${collectionEffClamped}%` }}
                      />
                    </div>
                  </div>
                </BentoCard>

                {/* Right 2×2 KPI Breakdown Grid */}
                <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
                  {/* 1. Total Collected */}
                  <BentoCard padding="md" className="flex flex-col justify-between gap-3 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold truncate">
                        {t('finance.overview.totalCollected')}
                      </span>
                      <IconWell icon="payments" variant="emerald" size="md" />
                    </div>
                    <div className="font-display text-display-lg text-stage-emerald-text tabular-nums leading-tight break-words">
                      {fmtMoney(overviewData.kpis.totalCollected)}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline-border font-body text-body-sm">
                      <StageBadge variant="emerald" size="sm">
                        {t('finance.overview.paidOrdersBadge', {
                          count: overviewData.kpis.paidCount,
                        })}
                      </StageBadge>
                      <span className="text-light-on-surface-variant tabular-nums">
                        {t('finance.overview.percentOfQuoted', {
                          percent: overviewData.kpis.collectionPercentage,
                        })}
                      </span>
                    </div>
                  </BentoCard>

                  {/* 2. Outstanding */}
                  <BentoCard padding="md" className="flex flex-col justify-between gap-3 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold truncate">
                        {t('finance.overview.outstanding')}
                      </span>
                      <IconWell icon="error_outline" variant="rose" size="md" />
                    </div>
                    <div className="font-display text-display-lg text-light-error tabular-nums leading-tight break-words">
                      {fmtMoney(overviewData.kpis.outstanding)}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline-border font-body text-body-sm">
                      <StageBadge variant="rose" size="sm">
                        {t('finance.overview.pendingBadge', {
                          count: overviewData.kpis.pendingPayments,
                        })}
                      </StageBadge>
                      <span className="text-light-on-surface-variant tabular-nums">
                        {t('finance.overview.percentOfTotal', {
                          percent: overviewData.kpis.outstandingPercentage,
                        })}
                      </span>
                    </div>
                  </BentoCard>

                  {/* 3. Completed WO Outstanding (Interactive drilldown to Pending Tracker) */}
                  <article
                    role="button"
                    tabIndex={0}
                    onClick={handleFocusCompletedPendingTracker}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleFocusCompletedPendingTracker();
                      }
                    }}
                    className="bg-light-surface rounded-lg border border-hairline-border p-5 shadow-bento flex flex-col justify-between gap-3 min-w-0 cursor-pointer hover:border-light-primary/50 hover:shadow-md transition-all duration-state-change ease-state-change active:scale-[0.99]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold truncate">
                        {t('finance.overview.completedWoOutstanding')}
                      </span>
                      <IconWell icon="task_alt" variant="amber" size="md" />
                    </div>
                    <div className="font-display text-display-lg text-stage-amber-text tabular-nums leading-tight break-words">
                      {fmtMoney(overviewData.kpis.completedWoOutstanding)}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline-border font-body text-body-sm">
                      <StageBadge variant="amber" size="sm">
                        {t('finance.overview.actionReq')}
                      </StageBadge>
                      <span className="text-light-on-surface-variant tabular-nums">
                        {t('finance.overview.percentOfOutstanding', {
                          percent: overviewData.kpis.completedOutstandingPercentage,
                        })}
                      </span>
                    </div>
                  </article>

                  {/* 4. Collection % */}
                  <BentoCard padding="md" className="flex flex-col justify-between gap-3 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold truncate">
                        {t('finance.overview.collectionPercent')}
                      </span>
                      <IconWell icon="percent" variant="violet" size="md" />
                    </div>
                    <div className="font-display text-display-lg text-light-on-surface tabular-nums leading-tight break-words">
                      {overviewData.kpis.collectionPercentage}%
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline-border font-body text-body-sm">
                      <span className="text-light-on-surface-variant tabular-nums">
                        {t('finance.overview.settledCount', {
                          paid: overviewData.kpis.paidCount,
                          total: overviewData.kpis.totalOrders,
                        })}
                      </span>
                      <span className="font-semibold text-stage-violet-text tabular-nums">
                        {t('finance.overview.activeCount', {
                          count: overviewData.kpis.pendingPayments,
                        })}
                      </span>
                    </div>
                  </BentoCard>
                </div>
              </section>

              {/* Revenue Trend & Payment Distribution Split (8 + 4) */}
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

              {/* Branch Visual Comparison (5 cols) & Financial Performance Table Split (7 cols) */}
              {overviewData.isAllBranches && overviewData.branchCharts && branchTotalItems > 0 && (
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                  {renderBranchComparisonCard()}

                  <BentoCard
                    padding="none"
                    className="lg:col-span-7 flex flex-col justify-between overflow-hidden min-w-0"
                  >
                    <div className="px-5 py-4 border-b border-hairline-border flex items-center gap-2.5">
                      <IconWell icon="apartment" variant="blue" size="sm" iconSize="md" />
                      <h2 className="font-headline text-title-md text-light-on-surface">
                        {t('finance.overview.branchFinancialPerf')}
                      </h2>
                    </div>

                    {/* Desktop Table (>= md) */}
                    <div className="hidden md:block overflow-x-auto flex-1">
                      <table className="w-full min-w-[540px] border-collapse text-left">
                        <thead>
                          <tr className="border-b border-hairline-border bg-stage-slate-bg">
                            <th className="py-2.5 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                              {t('finance.overview.branch')}
                            </th>
                            <th className="py-2.5 px-2.5 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                              {t('finance.overview.quoted')}
                            </th>
                            <th className="py-2.5 px-2.5 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                              {t('finance.overview.collectedPaid')}
                            </th>
                            <th className="py-2.5 px-2.5 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                              {t('finance.overview.outstandingLabel')}
                            </th>
                            <th className="py-2.5 px-2.5 text-center font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                              {t('finance.overview.collectionPercentCol')}
                            </th>
                            <th className="py-2.5 px-4 text-right font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                              {t('finance.overview.paidSlashPendingCol')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline-border font-body text-body-sm">
                          {paginatedBranchRows.map((bp) => (
                            <tr
                              key={bp.branchId}
                              className="hover:bg-slate-well/50 transition-colors duration-state-change"
                            >
                              <td className="py-3 px-4 align-middle font-semibold text-light-on-surface">
                                {bp.branchName}
                              </td>
                              <td className="py-3 px-2.5 align-middle font-mono font-medium tabular-nums text-light-on-surface">
                                {fmtMoney(bp.quoted)}
                              </td>
                              <td className="py-3 px-2.5 align-middle font-mono font-semibold tabular-nums text-stage-emerald-text">
                                {fmtMoney(bp.collected)}
                              </td>
                              <td
                                className={`py-3 px-2.5 align-middle font-mono font-semibold tabular-nums ${
                                  bp.outstanding > 0
                                    ? 'text-light-error'
                                    : 'text-stage-emerald-text'
                                }`}
                              >
                                {fmtMoney(bp.outstanding)}
                              </td>
                              <td
                                className={`py-3 px-2.5 align-middle text-center font-mono font-semibold tabular-nums ${
                                  bp.collectionPercentage > 50
                                    ? 'text-stage-emerald-text'
                                    : 'text-stage-amber-text'
                                }`}
                              >
                                {bp.collectionPercentage}%
                              </td>
                              <td className="py-3 px-4 align-middle text-right font-mono tabular-nums text-light-on-surface">
                                {bp.paidCount} / {bp.pendingCount}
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
                                {t('finance.overview.quoted')}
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
                                  bp.outstanding > 0
                                    ? 'text-light-error'
                                    : 'text-stage-emerald-text'
                                }`}
                              >
                                {fmtMoney(bp.outstanding)}
                              </span>
                            </div>
                            <div>
                              <span className="text-light-on-surface-variant block">
                                {t('finance.overview.paidSlashPendingCol')}
                              </span>
                              <span className="font-mono font-bold text-light-on-surface tabular-nums">
                                {bp.paidCount} / {bp.pendingCount}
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

              {/* Pending Payment Work Orders Tracker */}
              <div ref={trackerSectionRef} id="pending-orders-tracker">
                <BentoCard padding="none" className="overflow-hidden">
                  <div className="p-5 border-b border-hairline-border flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <IconWell icon="assignment_late" variant="rose" size="md" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-headline text-title-md text-light-on-surface">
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

                      <div className="relative w-full sm:w-[250px]">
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
                            <tr className="bg-light-surface-container-low border-b border-hairline-border">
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
                              <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                                {t('finance.tracker.status')}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline-border font-body text-body-sm">
                            {pendingData.items.map((item) => (
                              <tr
                                key={item.id}
                                onClick={() => setSelectedWorkOrderId(item.id)}
                                className="hover:bg-stage-slate-bg transition-colors duration-state-change cursor-pointer"
                              >
                                <td className="py-3.5 px-4 align-middle">
                                  <span className="inline-flex items-center gap-2 min-w-0">
                                    <span className="w-7 h-7 rounded-md bg-light-primary text-light-on-primary inline-flex items-center justify-center shrink-0">
                                      <AppIcon name="description" size="sm" />
                                    </span>
                                    <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                                      {item.folioNumber}
                                    </span>
                                  </span>
                                </td>
                                <td className="py-3.5 px-3 align-middle font-medium text-light-on-surface">
                                  {item.patient}
                                </td>
                                <td className="py-3.5 px-3 align-middle">
                                  <div className="font-medium text-light-on-surface">
                                    {item.doctorName}
                                  </div>
                                  {item.clinicName && (
                                    <div className="text-label-sm text-light-on-surface-variant mt-0.5">
                                      {item.clinicName}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3.5 px-3 align-middle">
                                  <span className="font-mono font-semibold text-light-on-surface">
                                    {item.branchCode || item.branchName}
                                  </span>
                                </td>
                                <td className="py-3.5 px-3 align-middle text-right font-mono font-semibold tabular-nums text-light-on-surface">
                                  {fmtMoney(item.quoted)}
                                </td>
                                <td className="py-3.5 px-3 align-middle text-right font-mono font-semibold tabular-nums text-stage-emerald-text">
                                  {fmtMoney(item.collected)}
                                </td>
                                <td className="py-3.5 px-3 align-middle text-right font-mono font-semibold tabular-nums text-light-error">
                                  {fmtMoney(item.outstanding)}
                                </td>
                                <td className="py-3.5 px-3 align-middle text-light-on-surface-variant tabular-nums">
                                  {item.deliveryDate
                                    ? formatDate(item.deliveryDate, { format: 'medium' })
                                    : '—'}
                                </td>
                                <td className="py-3.5 px-4 align-middle text-right">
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
                            className="p-4 flex flex-col gap-3 cursor-pointer hover:bg-stage-slate-bg transition-colors"
                          >
                            <div className="flex items-start justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-7 h-7 rounded-md bg-light-primary text-light-on-primary inline-flex items-center justify-center shrink-0">
                                  <AppIcon name="description" size="sm" />
                                </span>
                                <div className="min-w-0">
                                  <div className="font-mono font-bold text-body-md text-light-on-surface tabular-nums">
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
            <BentoCard
              padding="lg"
              className="py-14 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant"
            >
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
                  valueClassName="text-stage-emerald-text"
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
                  icon={<AppIcon name="error_outline" size="md" />}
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
                  icon={<AppIcon name="task_alt" size="md" />}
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
                          <tr className="bg-light-surface-container-low border-b border-hairline-border">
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
                              className="hover:bg-stage-slate-bg transition-colors duration-state-change"
                            >
                              <td className="py-3.5 px-4 align-middle">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className="w-8 h-8 rounded-md text-light-on-primary text-label-sm font-bold inline-flex items-center justify-center shrink-0"
                                    style={{
                                      backgroundColor:
                                        doc.colorCode || 'rgb(var(--ui-primary-rgb))',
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
                                  doc.outstanding > 0
                                    ? 'text-light-error'
                                    : 'text-stage-emerald-text'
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
                            <td className="py-3.5 px-3 text-center text-light-on-surface-variant">
                              —
                            </td>
                            <td className="py-3.5 px-4 text-right text-light-on-surface-variant">
                              —
                            </td>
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
                                  doc.outstanding > 0
                                    ? 'text-light-error'
                                    : 'text-stage-emerald-text'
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
            <BentoCard
              padding="lg"
              className="py-14 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant"
            >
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
                  valueClassName="text-stage-emerald-text"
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
                  icon={<AppIcon name="error_outline" size="md" />}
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
                  icon={<AppIcon name="task_alt" size="md" />}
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
                          <tr className="bg-light-surface-container-low border-b border-hairline-border">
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
                              className="hover:bg-stage-slate-bg transition-colors duration-state-change"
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
                            <td className="py-3.5 px-3 text-center text-light-on-surface-variant">
                              —
                            </td>
                            <td className="py-3.5 px-4 text-right text-light-on-surface-variant">
                              —
                            </td>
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

      {/* Modals */}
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
