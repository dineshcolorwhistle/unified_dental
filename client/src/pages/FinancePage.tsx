import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  CreditCard,
  TrendingUp,
  Banknote,
  AlertCircle,
  CheckCircle2,
  Percent,
  Users,
  Building2,
  FileText,
  Search,
  ListFilter,
  BarChart3,
  RotateCcw,
  Receipt,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { useAuth } from '../core/context/AuthContext';
import { useModule } from '../core/context/ModuleContext';
import { useToast } from '../core/context/ToastContext';
import { useNotifications } from '../core/context/NotificationContext';
import { formatCurrency, formatDate } from '../core/utils/dateUtils';
import {
  financeService,
  type FinanceOverviewResponse,
  type PendingOrdersResponse,
  type DoctorBalancesResponse,
  type DoctorListsResponse,
  type TrendRange,
} from '../services/finance.service';
import {
  KpiStatCard,
  MiniSparkline,
  MiniProgressRing,
} from '../components/finance/KpiStatCard';
import { MonthlyTrendChart } from '../components/finance/MonthlyTrendChart';
import { PaymentStatusDonut } from '../components/finance/PaymentStatusDonut';
import { DoctorOrdersModal } from '../components/finance/DoctorOrdersModal';
import { DoctorListBreakdownModal } from '../components/finance/DoctorListBreakdownModal';
import { ViewWorkOrderModal } from '../components/lab/ViewWorkOrderModal';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { DateRangePicker, type DateRange } from '../components/common/DateRangePicker';
import { Pagination } from '../components/common/Pagination';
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

  // Common Filters: Branch & Date Range (shared by all 3 Lab Finance tabs)
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [dateRange, setDateRange] = useState<DateRange>(getInitialDateRange);

  const startDate = dateRange.startDate || undefined;
  const endDate = dateRange.endDate || undefined;

  // Overview state
  const [trendRange, setTrendRange] = useState<TrendRange>('6M');
  const [overviewData, setOverviewData] = useState<FinanceOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);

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

  // Debounce search inputs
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

  // Resolve header branch label cleanly (e.g. "CRIMA" or "All Branches")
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

  // Fetch Overview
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

  // Fetch Pending Payment Work Orders Tracker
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

  // Fetch Doctor Balances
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

  // Fetch Doctor Lists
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

  // Load tab data when tab or filters change (Lab only)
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

  // Real-time WebSocket Live Sync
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

  // Status badges
  const renderOrderStatusPill = (status: string) => {
    const map: Record<string, { bg: string; color: string; dot: string }> = {
      COMPLETED: { bg: 'rgba(16, 185, 129, 0.12)', color: '#059669', dot: '#10b981' },
      IN_PROGRESS: { bg: 'rgba(245, 158, 11, 0.12)', color: '#d97706', dot: '#f59e0b' },
      INTERNAL_VERIFICATION: { bg: 'rgba(139, 92, 246, 0.12)', color: '#7c3aed', dot: '#8b5cf6' },
      EXTERNAL_VERIFICATION: { bg: 'rgba(99, 102, 241, 0.12)', color: '#4f46e5', dot: '#6366f1' },
      ASSIGNED: { bg: 'rgba(59, 130, 246, 0.12)', color: '#2563eb', dot: '#3b82f6' },
      CREATED: { bg: 'rgba(100, 116, 139, 0.12)', color: 'var(--text-muted)', dot: '#94a3b8' },
    };
    const style = map[status] || map.CREATED;
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          padding: '3px 9px',
          borderRadius: '999px',
          fontSize: '11px',
          fontWeight: 700,
          backgroundColor: style.bg,
          color: style.color,
          whiteSpace: 'nowrap',
        }}
      >
        <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: style.dot, flexShrink: 0 }} />
        <span>{t(`enums.workOrderStatus.${status}`, status)}</span>
      </span>
    );
  };

  // Multi-Branch Bar Chart Helper (All Branches mode for Tenant Admin)
  const BranchBarChart = ({
    data,
    title,
    icon,
    mode,
  }: {
    data: { branchName: string; revenue?: number; collected?: number; outstanding?: number }[];
    title: string;
    icon: React.ReactNode;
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
      <div className="card chart-card-responsive" style={{ borderRadius: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
          <span style={{ color: '#2563eb' }}>{icon}</span>
          <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)' }}>{title}</span>
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
            {yLabels.map((yl, i) => (
              <g key={i}>
                <line
                  x1={pad.left}
                  y1={yl.y}
                  x2={width - pad.right}
                  y2={yl.y}
                  stroke="var(--border-subtle, #e2e8f0)"
                  strokeWidth={0.5}
                  strokeDasharray="3,3"
                />
                <text x={pad.left - 8} y={yl.y + 3.5} textAnchor="end" fontSize="8.5" fill="var(--text-muted)">
                  {fmtMoney(yl.val)}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const slotW = chartW / Math.max(data.length, 1);
              const groupCenterX = pad.left + slotW * i + slotW / 2;
              const displayName = d.branchName.length > 14 ? d.branchName.slice(0, 13) + '…' : d.branchName;

              if (mode === 'revenue') {
                const barH = ((d.revenue || 0) / maxVal) * chartH;
                const barX = groupCenterX - barW / 2;
                return (
                  <g key={i}>
                    <rect x={barX} y={baselineY - barH} width={barW} height={barH} rx={3} fill="#2563eb" />
                    <text x={groupCenterX} y={baselineY + 16} textAnchor="middle" fontSize="9" fontWeight={500} fill="var(--text-muted)">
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
                  <rect x={groupLeft} y={baselineY - collH} width={halfBar} height={collH} rx={2.5} fill="#10b981" />
                  <rect x={groupLeft + halfBar + 4} y={baselineY - outH} width={halfBar} height={outH} rx={2.5} fill="#f59e0b" />
                  <text x={groupCenterX} y={baselineY + 16} textAnchor="middle" fontSize="9" fontWeight={500} fill="var(--text-muted)">
                    {displayName}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {mode === 'collectionsVsOutstanding' && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '20px', marginTop: '12px', flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#10b981', display: 'inline-block' }} />
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                {t('finance.overview.paidCollections')}
              </span>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#f59e0b', display: 'inline-block' }} />
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                {t('finance.overview.outstandingLabel')}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  };

  // Tab badge counts (always populated immediately on initial Overview load)
  const doctorBadgeCount =
    doctorData?.kpis?.doctorsWithPending ?? overviewData?.kpis?.doctorsWithPending ?? 0;
  const listsBadgeCount =
    listsData?.kpis?.totalLists ?? overviewData?.kpis?.totalDoctorLists ?? 0;

  // ════════════════════════════════════════════════════════════════════════
  // CLINIC MODULE VIEW — UNTOUCHED PER REQUIREMENT
  // ════════════════════════════════════════════════════════════════════════
  if (moduleKey === 'CLINIC') {
    return (
      <div style={{ paddingBottom: '60px' }}>
        {/* Page Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '24px',
            flexWrap: 'wrap',
            gap: '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '12px',
                backgroundColor: 'rgba(56, 189, 248, 0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#0284c7',
              }}
            >
              <CreditCard size={22} />
            </div>
            <div>
              <h1 style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-heading)', margin: 0, letterSpacing: '-0.02em' }}>
                {t('finance.clinicTitle', 'Clinic Finance & Accounts')}
              </h1>
              <p style={{ fontSize: '13.5px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                {t('finance.clinicSubtitle', 'Monitor procedure revenue, clinical collections, billing records, and practice accounting.')}
              </p>
            </div>
          </div>
        </div>

        {/* Informative Banner */}
        <div
          className="card"
          style={{
            padding: '36px 28px',
            borderRadius: '14px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            marginBottom: '24px',
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '16px',
              backgroundColor: 'rgba(56, 189, 248, 0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#0284c7',
              marginBottom: '16px',
            }}
          >
            <Clock size={28} />
          </div>
          <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-heading)', margin: '0 0 8px 0' }}>
            {t('finance.clinicComingSoonTitle', 'Clinic Finance Module In Development')}
          </h2>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)', maxWidth: '640px', lineHeight: 1.6, margin: '0 0 24px 0' }}>
            {t(
              'finance.clinicComingSoonDesc',
              'The dedicated Dental Clinic Finance & Accounts module is currently under active development. Upcoming capabilities will include patient procedure billing, chair revenue summaries, doctor commissions, and real-time ledger reporting. In the meantime, you can manage operating costs in Expenses and configure payment types in Payment Methods.',
            )}
          </p>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' }}>
            <Link
              to="/expenses"
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}
            >
              <Receipt size={16} />
              <span>{t('nav.expenses', 'Expenses')}</span>
              <ArrowRight size={14} />
            </Link>
            <Link
              to="/clinic/configurations/payment-methods"
              className="btn btn-secondary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}
            >
              <CreditCard size={16} />
              <span>{t('nav.paymentMethods', 'Payment Methods')}</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>

        {/* Quick Reference Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
          <div className="card" style={{ padding: '20px', borderRadius: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: 'var(--badge-primary-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary-600)' }}>
                <Receipt size={18} />
              </div>
              <div>
                <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)', margin: 0 }}>
                  {t('finance.cards.expensesTitle', 'Operating Expenses')}
                </h3>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{t('finance.cards.expensesTag', 'Active Module')}</span>
              </div>
            </div>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 14px 0' }}>
              {t('finance.cards.expensesDesc', 'Log and categorize daily clinical expenditures, dental supply purchases, vendor invoices, and maintenance costs.')}
            </p>
            <Link to="/expenses" style={{ fontSize: '13px', fontWeight: 600, color: 'var(--primary-600)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              {t('finance.cards.openExpenses', 'View Expenses')} <ArrowRight size={14} />
            </Link>
          </div>

          <div className="card" style={{ padding: '20px', borderRadius: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: 'rgba(56, 189, 248, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0284c7' }}>
                <CreditCard size={18} />
              </div>
              <div>
                <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)', margin: 0 }}>
                  {t('finance.cards.paymentMethodsTitle', 'Payment Methods')}
                </h3>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{t('finance.cards.paymentMethodsTag', 'Clinic Configuration')}</span>
              </div>
            </div>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 14px 0' }}>
              {t('finance.cards.paymentMethodsDesc', 'Define and manage accepted payment options (Cash, Credit Card, Debit Card, Bank Transfer) across clinic branches.')}
            </p>
            <Link to="/clinic/configurations/payment-methods" style={{ fontSize: '13px', fontWeight: 600, color: '#0284c7', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              {t('finance.cards.openPaymentMethods', 'Configure Payment Methods')} <ArrowRight size={14} />
            </Link>
          </div>

          <div className="card" style={{ padding: '20px', borderRadius: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: 'rgba(16, 185, 129, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#059669' }}>
                <Building2 size={18} />
              </div>
              <div>
                <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)', margin: 0 }}>
                  {t('finance.cards.branchesTitle', 'Clinic Branches')}
                </h3>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{t('finance.cards.branchesTag', 'Practice Locations')}</span>
              </div>
            </div>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 14px 0' }}>
              {t('finance.cards.branchesDesc', 'Manage branch physical facilities, operating hours, contact telephone numbers, and localized personnel assignments.')}
            </p>
            <Link to="/branches" style={{ fontSize: '13px', fontWeight: 600, color: '#059669', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              {t('finance.cards.openBranches', 'Manage Branches')} <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ════════════════════════════════════════════════════════════════════════
  // LAB MODULE VIEW
  // ════════════════════════════════════════════════════════════════════════
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', width: '100%', minWidth: 0 }}>
      {/* ────── Unified Header Card & Tab Bar ────── */}
      <div
        className="card finance-header-card"
        style={{
          padding: '20px 24px',
          borderRadius: '16px',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        {/* Top Row: Title + Live Sync + Branch/Date Controls */}
        <div
          style={{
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
                {t('finance.overviewTitle')}
              </h1>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 10px',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(37, 99, 235, 0.1)',
                  color: '#2563eb',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                }}
              >
                <span
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    backgroundColor: '#2563eb',
                  }}
                />
                <span>{t('finance.liveSync')}</span>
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
              <span>{t('finance.overviewSubtitle')}</span>
            </p>
          </div>

          <div className="finance-header-controls" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {isTenantAdmin && (
              <div style={{ minWidth: '170px' }}>
                <SearchableSelect
                  options={branchOptions}
                  value={selectedBranchId}
                  onChange={(val) => {
                    setSelectedBranchId(val);
                    setTrackerPage(1);
                    setDoctorPage(1);
                    setListsPage(1);
                  }}
                  icon={<Building2 size={15} style={{ color: '#2563eb' }} />}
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
                setDoctorPage(1);
                setListsPage(1);
              }}
            />

            {hasActiveGlobalFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="btn btn-secondary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  height: '38px',
                  padding: '0 12px',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                <RotateCcw size={13} />
                <span>{t('finance.controls.reset')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Bottom Row: Segmented Tabs Track */}
        <div style={{ paddingTop: '14px', borderTop: '1px solid var(--border-subtle, var(--border-color))' }}>
          <div
            className="finance-tabs-track"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              backgroundColor: 'var(--bg-surface-muted, var(--bg-app))',
              padding: '4px',
              borderRadius: '12px',
              border: '1px solid var(--border-subtle, var(--border-color))',
              gap: '4px',
              maxWidth: '100%',
            }}
          >
            {[
              {
                key: 'overview' as TabKey,
                label: t('finance.tabs.overview'),
                icon: <TrendingUp size={14} />,
                badge: null as number | null,
                badgeType: 'neutral' as const,
              },
              {
                key: 'doctorBalances' as TabKey,
                label: t('finance.tabs.doctorBalances'),
                icon: <Users size={14} />,
                badge: doctorBadgeCount > 0 ? doctorBadgeCount : null,
                badgeType: 'danger' as const,
              },
              {
                key: 'doctorLists' as TabKey,
                label: t('finance.tabs.doctorLists'),
                icon: <ListFilter size={14} />,
                badge: listsBadgeCount > 0 ? listsBadgeCount : null,
                badgeType: 'neutral' as const,
              },
            ].map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    padding: '8px 14px',
                    minHeight: '38px',
                    borderRadius: '9px',
                    fontSize: '13px',
                    fontWeight: isActive ? 700 : 600,
                    cursor: 'pointer',
                    border: 'none',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    backgroundColor: isActive ? 'var(--bg-card)' : 'transparent',
                    color: isActive ? '#2563eb' : 'var(--text-muted)',
                    boxShadow: isActive ? 'var(--shadow-sm)' : 'none',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {tab.icon}
                  <span style={{ color: isActive ? 'var(--text-heading)' : 'var(--text-muted)' }}>
                    {tab.label}
                  </span>
                  {tab.badge !== null && (
                    <span
                      style={{
                        backgroundColor:
                          tab.badgeType === 'danger'
                            ? 'rgba(239, 68, 68, 0.12)'
                            : 'rgba(100, 116, 139, 0.14)',
                        color: tab.badgeType === 'danger' ? '#dc2626' : 'var(--text-main)',
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '1px 7px',
                        borderRadius: '999px',
                        minWidth: '20px',
                        textAlign: 'center',
                      }}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: OVERVIEW                                                  */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0 }}>
          {overviewLoading && !overviewData ? (
            <div className="card" style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
              {t('common.loading')}
            </div>
          ) : overviewData ? (
            <>
              {/* 5 KPI Cards */}
              <div className="finance-kpi-grid-5">
                <KpiStatCard
                  label={t('finance.overview.totalRevenue')}
                  value={fmtMoney(overviewData.kpis.totalRevenue)}
                  icon={<TrendingUp size={16} />}
                  iconColor="#2563eb"
                  iconBg="rgba(37, 99, 235, 0.1)"
                  footerLeft={
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                      {t('finance.overview.avgPerMonth')}:{' '}
                      <strong style={{ color: 'var(--text-heading)' }}>
                        {fmtMoney(overviewData.kpis.avgMonthlyRevenue)}
                      </strong>
                    </span>
                  }
                  footerRight={
                    <MiniSparkline
                      values={overviewData.monthlyTrend.map((m) => m.quoted)}
                      color="#2563eb"
                    />
                  }
                />

                <KpiStatCard
                  label={t('finance.overview.totalCollected')}
                  value={fmtMoney(overviewData.kpis.totalCollected)}
                  icon={<Banknote size={16} />}
                  iconColor="#059669"
                  iconBg="rgba(16, 185, 129, 0.12)"
                  footerLeft={
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        backgroundColor: 'rgba(16, 185, 129, 0.12)',
                        color: '#059669',
                        fontSize: '11px',
                        fontWeight: 700,
                      }}
                    >
                      {t('finance.overview.paidOrdersBadge', {
                        count: overviewData.kpis.paidCount,
                      })}
                    </span>
                  }
                  footerRight={
                    <MiniSparkline
                      values={overviewData.monthlyTrend.map((m) => m.collected)}
                      color="#10b981"
                    />
                  }
                />

                <KpiStatCard
                  label={t('finance.overview.outstanding')}
                  value={fmtMoney(overviewData.kpis.outstanding)}
                  valueColor="#dc2626"
                  icon={<AlertCircle size={16} />}
                  iconColor="#dc2626"
                  iconBg="rgba(239, 68, 68, 0.1)"
                  footerLeft={
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        backgroundColor: 'rgba(239, 68, 68, 0.1)',
                        color: '#dc2626',
                        fontSize: '11px',
                        fontWeight: 700,
                      }}
                    >
                      {t('finance.overview.pendingBadge', {
                        count: overviewData.kpis.pendingPayments,
                      })}
                    </span>
                  }
                  footerRight={
                    <span style={{ color: 'var(--text-main)', fontWeight: 700, fontSize: '11.5px' }}>
                      {t('finance.overview.percentOfTotal', {
                        percent: overviewData.kpis.outstandingPercentage,
                      })}
                    </span>
                  }
                />

                <KpiStatCard
                  label={t('finance.overview.completedWoOutstanding')}
                  value={fmtMoney(overviewData.kpis.completedWoOutstanding)}
                  valueColor="#d97706"
                  icon={<CheckCircle2 size={16} />}
                  iconColor="#d97706"
                  iconBg="rgba(245, 158, 11, 0.12)"
                  onClick={handleFocusCompletedPendingTracker}
                  footerLeft={
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        backgroundColor: 'rgba(245, 158, 11, 0.14)',
                        color: '#b45309',
                        fontSize: '11px',
                        fontWeight: 700,
                      }}
                    >
                      {t('finance.overview.actionReq')}
                    </span>
                  }
                  footerRight={
                    <span style={{ color: 'var(--text-main)', fontWeight: 700, fontSize: '11.5px' }}>
                      {t('finance.overview.percentOfOutstanding', {
                        percent: overviewData.kpis.completedOutstandingPercentage,
                      })}
                    </span>
                  }
                />

                <KpiStatCard
                  label={t('finance.overview.collectionPercent')}
                  value={`${overviewData.kpis.collectionPercentage}%`}
                  icon={<Percent size={16} />}
                  iconColor="#7c3aed"
                  iconBg="rgba(139, 92, 246, 0.1)"
                  footerLeft={
                    <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>
                      {t('finance.overview.settledCount', {
                        paid: overviewData.kpis.paidCount,
                        total: overviewData.kpis.totalOrders,
                      })}
                    </span>
                  }
                  footerRight={
                    <MiniProgressRing
                      percentage={overviewData.kpis.collectionPercentage}
                      color="#2563eb"
                    />
                  }
                />
              </div>

              {/* Asymmetric 2-Column Analytics Row */}
              <div className="finance-overview-charts-grid">
                <MonthlyTrendChart
                  data={overviewData.monthlyTrend}
                  trendRange={trendRange}
                  onTrendRangeChange={setTrendRange}
                  currency={currency}
                />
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

              {/* Multi-Branch Comparison Section (Tenant Admin All Branches Mode) */}
              {overviewData.isAllBranches && overviewData.branchCharts && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                  <div className="grid-split-2 finance-charts-grid">
                    <BranchBarChart
                      data={overviewData.branchCharts.revenueByBranch}
                      title={t('finance.overview.revenueByBranch')}
                      icon={<Building2 size={16} />}
                      mode="revenue"
                    />
                    <BranchBarChart
                      data={overviewData.branchCharts.collectionsVsOutstandingByBranch}
                      title={t('finance.overview.collectionsVsOutstanding')}
                      icon={<BarChart3 size={16} />}
                      mode="collectionsVsOutstanding"
                    />
                  </div>

                  {overviewData.branchPerformance.length > 0 && (
                    <div className="card" style={{ padding: 0, overflow: 'hidden', borderRadius: '16px' }}>
                      <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Building2 size={16} style={{ color: '#2563eb' }} />
                        <span style={{ fontSize: '14.5px', fontWeight: 800, color: 'var(--text-heading)' }}>
                          {t('finance.overview.branchFinancialPerf')}
                        </span>
                      </div>

                      {/* Desktop Table (>= 1024px, Zero Horizontal Scroll) */}
                      <div className="finance-desktop-table">
                        <div className="finance-table-wrap">
                          <table className="finance-table">
                            <colgroup>
                              <col style={{ width: '17%' }} />
                              <col style={{ width: '14%' }} />
                              <col style={{ width: '14%' }} />
                              <col style={{ width: '14%' }} />
                              <col style={{ width: '15%' }} />
                              <col style={{ width: '10%' }} />
                              <col style={{ width: '8%' }} />
                              <col style={{ width: '8%' }} />
                            </colgroup>
                            <thead>
                              <tr style={{ backgroundColor: 'var(--table-th-bg)', borderBottom: '1px solid var(--border-color)' }}>
                                <th>{t('finance.overview.branch')}</th>
                                <th>{t('finance.overview.quotedRevenue')}</th>
                                <th>{t('finance.overview.collectedPaid')}</th>
                                <th>{t('finance.overview.outstandingLabel')}</th>
                                <th>{t('finance.overview.completedWoOutstandingCol')}</th>
                                <th>{t('finance.overview.collectionPercentCol')}</th>
                                <th>{t('finance.overview.paidWO')}</th>
                                <th>{t('finance.overview.pendingWO')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {overviewData.branchPerformance.map((bp) => (
                                <tr key={bp.branchId} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                  <td style={{ fontWeight: 600 }}>{bp.branchName}</td>
                                  <td style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(bp.quoted)}</td>
                                  <td style={{ color: '#059669', fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(bp.collected)}</td>
                                  <td style={{ color: bp.outstanding > 0 ? '#dc2626' : '#059669', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                                    {fmtMoney(bp.outstanding)}
                                  </td>
                                  <td style={{ color: bp.completedWoOutstanding > 0 ? '#d97706' : 'var(--text-muted)', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                                    {fmtMoney(bp.completedWoOutstanding)}
                                  </td>
                                  <td style={{ color: bp.collectionPercentage > 50 ? '#059669' : '#d97706', fontWeight: 700 }}>
                                    {bp.collectionPercentage}%
                                  </td>
                                  <td>{bp.paidCount}</td>
                                  <td>{bp.pendingCount}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Mobile / Tablet Stacked Cards (< 1024px) */}
                      <div className="finance-mobile-cards">
                        {overviewData.branchPerformance.map((bp) => (
                          <div
                            key={`m-bp-${bp.branchId}`}
                            style={{
                              padding: '14px',
                              borderRadius: '12px',
                              border: '1px solid var(--border-color)',
                              backgroundColor: 'var(--bg-surface)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '10px',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                              <strong style={{ fontSize: '14px', color: 'var(--text-heading)' }}>{bp.branchName}</strong>
                              <span style={{ fontSize: '12px', fontWeight: 700, color: bp.collectionPercentage > 50 ? '#059669' : '#d97706' }}>
                                {bp.collectionPercentage}%
                              </span>
                            </div>
                            <div className="rg-2" style={{ gap: '8px', fontSize: '12px' }}>
                              <div>
                                <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.overview.quotedRevenue')}</div>
                                <div style={{ fontWeight: 700 }}>{fmtMoney(bp.quoted)}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.overview.collectedPaid')}</div>
                                <div style={{ fontWeight: 700, color: '#059669' }}>{fmtMoney(bp.collected)}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.overview.outstandingLabel')}</div>
                                <div style={{ fontWeight: 700, color: bp.outstanding > 0 ? '#dc2626' : '#059669' }}>{fmtMoney(bp.outstanding)}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.overview.completedWoOutstandingCol')}</div>
                                <div style={{ fontWeight: 700, color: bp.completedWoOutstanding > 0 ? '#d97706' : 'var(--text-muted)' }}>{fmtMoney(bp.completedWoOutstanding)}</div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Pending Payment Work Orders Tracker */}
              <div
                ref={trackerSectionRef}
                id="pending-orders-tracker"
                className="card"
                style={{ padding: 0, overflow: 'hidden', borderRadius: '16px' }}
              >
                {/* Tracker Header */}
                <div
                  style={{
                    padding: '18px 22px',
                    borderBottom: '1px solid var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '14px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                    <div
                      style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '10px',
                        backgroundColor: 'rgba(239, 68, 68, 0.1)',
                        color: '#dc2626',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Receipt size={18} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
                          {t('finance.tracker.title')}
                        </span>
                        <span
                          style={{
                            padding: '2px 9px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: 700,
                            backgroundColor: 'rgba(239, 68, 68, 0.1)',
                            color: '#dc2626',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {t('finance.tracker.casesBadge', {
                            count: pendingData?.pagination?.totalItems ?? 0,
                          })}
                        </span>
                      </div>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                        {t('finance.tracker.subtitle')}
                      </p>
                    </div>
                  </div>

                  {/* Status Dropdown + Search Input */}
                  <div className="finance-card-controls" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div style={{ minWidth: '170px' }}>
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

                    <div style={{ position: 'relative', width: '240px', maxWidth: '100%' }}>
                      <Search
                        size={14}
                        style={{
                          position: 'absolute',
                          left: '11px',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          color: 'var(--text-muted)',
                        }}
                      />
                      <input
                        className="input"
                        placeholder={t('finance.tracker.searchPlaceholder')}
                        value={trackerSearch}
                        onChange={(e) => setTrackerSearch(e.target.value)}
                        style={{ paddingLeft: '34px', fontSize: '12.5px', height: '38px' }}
                      />
                    </div>
                  </div>
                </div>

                {/* Desktop Table (>= 1024px, Zero Horizontal Scroll) */}
                <div className="finance-desktop-table">
                  <div className="finance-table-wrap">
                    <table className="finance-table">
                      <colgroup>
                        <col style={{ width: '12%' }} />
                        <col style={{ width: '13%' }} />
                        <col style={{ width: '18%' }} />
                        <col style={{ width: '8%' }} />
                        <col style={{ width: '10%' }} />
                        <col style={{ width: '9%' }} />
                        <col style={{ width: '10%' }} />
                        <col style={{ width: '10%' }} />
                        <col style={{ width: '10%' }} />
                      </colgroup>
                      <thead>
                        <tr style={{ backgroundColor: 'var(--table-th-bg)', borderBottom: '1px solid var(--border-color)' }}>
                          <th>{t('finance.tracker.folio')}</th>
                          <th>{t('finance.tracker.patient')}</th>
                          <th>{t('finance.tracker.doctorClinic')}</th>
                          <th>{t('finance.tracker.branch')}</th>
                          <th>{t('finance.tracker.quoted')}</th>
                          <th>{t('finance.tracker.paid')}</th>
                          <th>{t('finance.tracker.outstanding')}</th>
                          <th>{t('finance.tracker.estDueDate')}</th>
                          <th>{t('finance.tracker.status')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pendingLoading && !pendingData ? (
                          <tr>
                            <td colSpan={9} style={{ padding: '44px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
                              {t('common.loading')}
                            </td>
                          </tr>
                        ) : !pendingData || pendingData.items.length === 0 ? (
                          <tr>
                            <td colSpan={9} style={{ padding: '48px 20px', textAlign: 'center' }}>
                              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '4px' }}>
                                {t('finance.tracker.noData')}
                              </div>
                              <div style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
                                {t('finance.tracker.noDataDesc')}
                              </div>
                            </td>
                          </tr>
                        ) : (
                          pendingData.items.map((item) => (
                            <tr
                              key={item.id}
                              onClick={() => setSelectedWorkOrderId(item.id)}
                              style={{
                                borderBottom: '1px solid var(--border-color)',
                                cursor: 'pointer',
                                transition: 'background-color 0.15s ease',
                              }}
                            >
                              <td>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                  <span
                                    style={{
                                      width: '28px',
                                      height: '28px',
                                      borderRadius: '8px',
                                      backgroundColor: '#2563eb',
                                      color: '#ffffff',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      flexShrink: 0,
                                    }}
                                  >
                                    <FileText size={13} />
                                  </span>
                                  <span style={{ fontWeight: 700, fontFamily: 'monospace', color: 'var(--text-heading)', fontSize: '12.5px' }}>
                                    {item.folioNumber}
                                  </span>
                                </div>
                              </td>
                              <td style={{ fontWeight: 600, color: 'var(--text-heading)' }}>
                                {item.patient}
                              </td>
                              <td>
                                <div style={{ fontWeight: 600, color: 'var(--text-heading)' }}>
                                  {item.doctorName}
                                </div>
                                {item.clinicName && (
                                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                                    {item.clinicName}
                                  </div>
                                )}
                              </td>
                              <td style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                                {item.branchCode || item.branchName}
                              </td>
                              <td style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                                {fmtMoney(item.quoted)}
                              </td>
                              <td style={{ color: '#059669', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                                {fmtMoney(item.collected)}
                              </td>
                              <td style={{ color: '#dc2626', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                                {fmtMoney(item.outstanding)}
                              </td>
                              <td style={{ color: 'var(--text-muted)' }}>
                                {item.deliveryDate ? formatDate(item.deliveryDate, { format: 'medium' }) : '—'}
                              </td>
                              <td>{renderOrderStatusPill(item.status)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Mobile / Tablet Stacked Cards (< 1024px — Zero Horizontal Scroll) */}
                <div className="finance-mobile-cards">
                  {pendingLoading && !pendingData ? (
                    <div style={{ padding: '36px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                      {t('common.loading')}
                    </div>
                  ) : !pendingData || pendingData.items.length === 0 ? (
                    <div style={{ padding: '36px 16px', textAlign: 'center' }}>
                      <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '4px' }}>
                        {t('finance.tracker.noData')}
                      </div>
                      <div style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
                        {t('finance.tracker.noDataDesc')}
                      </div>
                    </div>
                  ) : (
                    pendingData.items.map((item) => (
                      <div
                        key={`m-tracker-${item.id}`}
                        onClick={() => setSelectedWorkOrderId(item.id)}
                        style={{
                          padding: '14px',
                          borderRadius: '12px',
                          border: '1px solid var(--border-color)',
                          backgroundColor: 'var(--bg-surface)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span
                              style={{
                                width: '28px',
                                height: '28px',
                                borderRadius: '8px',
                                backgroundColor: '#2563eb',
                                color: '#ffffff',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              <FileText size={13} />
                            </span>
                            <div>
                              <div style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: '13.5px', color: 'var(--text-heading)' }}>
                                {item.folioNumber}
                              </div>
                              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                                {item.branchCode || item.branchName} • {item.deliveryDate ? formatDate(item.deliveryDate, { format: 'medium' }) : '—'}
                              </div>
                            </div>
                          </div>
                          {renderOrderStatusPill(item.status)}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-heading)' }}>{item.patient}</div>
                          <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                            {item.doctorName}{item.clinicName ? ` • ${item.clinicName}` : ''}
                          </div>
                        </div>

                        <div className="rg-3" style={{ gap: '8px', fontSize: '12px', paddingTop: '8px', borderTop: '1px dashed var(--border-color)' }}>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.tracker.quoted')}</div>
                            <div style={{ fontWeight: 700 }}>{fmtMoney(item.quoted)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.tracker.paid')}</div>
                            <div style={{ fontWeight: 700, color: '#059669' }}>{fmtMoney(item.collected)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.tracker.outstanding')}</div>
                            <div style={{ fontWeight: 700, color: '#dc2626' }}>{fmtMoney(item.outstanding)}</div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Mandatory Pagination (Rule 11: always visible when totalItems > 0) */}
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
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: DOCTOR BALANCES                                           */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'doctorBalances' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0 }}>
          {doctorLoading && !doctorData ? (
            <div className="card" style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
              {t('common.loading')}
            </div>
          ) : doctorData ? (
            <>
              {/* 4 KPI Cards (Exact Order Matching Reference Screenshot 2) */}
              <div className="finance-kpi-grid-4">
                <KpiStatCard
                  label={t('finance.doctorBalances.quotedRevenue')}
                  value={fmtMoney(doctorData.kpis.quotedRevenue)}
                  icon={<TrendingUp size={16} />}
                  iconColor="#2563eb"
                  iconBg="rgba(37, 99, 235, 0.1)"
                  footerLeft={
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                      {t('finance.doctorBalances.allDoctors')}
                    </span>
                  }
                  footerRight={
                    <span style={{ color: 'var(--text-heading)', fontWeight: 700 }}>
                      {doctorData.kpis.totalDoctors}
                    </span>
                  }
                />

                <KpiStatCard
                  label={t('finance.doctorBalances.totalCollected')}
                  value={fmtMoney(doctorData.kpis.totalCollected)}
                  icon={<Banknote size={16} />}
                  iconColor="#059669"
                  iconBg="rgba(16, 185, 129, 0.12)"
                  footerLeft={
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        backgroundColor: 'rgba(16, 185, 129, 0.12)',
                        color: '#059669',
                        fontSize: '11px',
                        fontWeight: 700,
                      }}
                    >
                      {t('finance.doctorBalances.percentCollected', {
                        percent: doctorData.kpis.collectionPercentage,
                      })}
                    </span>
                  }
                />

                <KpiStatCard
                  label={t('finance.doctorBalances.totalOutstandingBalance')}
                  value={fmtMoney(doctorData.kpis.totalOutstandingBalance)}
                  valueColor="#dc2626"
                  icon={<AlertCircle size={16} />}
                  iconColor="#dc2626"
                  iconBg="rgba(239, 68, 68, 0.1)"
                  footerLeft={
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        backgroundColor: 'rgba(239, 68, 68, 0.1)',
                        color: '#dc2626',
                        fontSize: '11px',
                        fontWeight: 700,
                      }}
                    >
                      {t('finance.doctorBalances.withPendingCount', {
                        count: doctorData.kpis.doctorsWithPending,
                      })}
                    </span>
                  }
                />

                <KpiStatCard
                  label={t('finance.doctorBalances.completedWoOutstanding')}
                  value={fmtMoney(doctorData.kpis.completedWoOutstanding)}
                  valueColor="#d97706"
                  icon={<CheckCircle2 size={16} />}
                  iconColor="#d97706"
                  iconBg="rgba(245, 158, 11, 0.12)"
                  footerLeft={
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                      {t('finance.doctorBalances.readyForCollection')}
                    </span>
                  }
                  footerRight={
                    <span style={{ color: 'var(--text-heading)', fontWeight: 700 }}>
                      {doctorData.kpis.completedOutstandingPercentage}%
                    </span>
                  }
                />
              </div>

              {/* Doctor & Clinic Balances Table Card */}
              <div className="card" style={{ padding: 0, overflow: 'hidden', borderRadius: '16px' }}>
                <div
                  style={{
                    padding: '18px 22px',
                    borderBottom: '1px solid var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '14px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                    <div
                      style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '10px',
                        backgroundColor: 'rgba(37, 99, 235, 0.1)',
                        color: '#2563eb',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Users size={18} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
                          {t('finance.doctorBalances.sectionTitle')}
                        </span>
                        <span
                          style={{
                            padding: '2px 9px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: 700,
                            backgroundColor: 'rgba(37, 99, 235, 0.1)',
                            color: '#2563eb',
                          }}
                        >
                          {doctorData.pagination.totalItems}
                        </span>
                      </div>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                        {t('finance.doctorBalances.sectionSubtitle')}
                      </p>
                    </div>
                  </div>

                  {/* Card Header Controls: Search + Only with Pending Balance Toggle Button */}
                  <div className="finance-card-controls" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div style={{ position: 'relative', width: '230px', maxWidth: '100%' }}>
                      <Search
                        size={14}
                        style={{
                          position: 'absolute',
                          left: '11px',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          color: 'var(--text-muted)',
                        }}
                      />
                      <input
                        className="input"
                        placeholder={t('finance.doctorBalances.searchPlaceholder')}
                        value={doctorSearch}
                        onChange={(e) => setDoctorSearch(e.target.value)}
                        style={{ paddingLeft: '34px', fontSize: '12.5px', height: '38px' }}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setDoctorOnlyPending((prev) => !prev);
                        setDoctorPage(1);
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '7px',
                        height: '38px',
                        padding: '0 14px',
                        borderRadius: '9px',
                        fontSize: '12.5px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: doctorOnlyPending ? '1px solid #2563eb' : '1px solid var(--border-color)',
                        backgroundColor: doctorOnlyPending ? '#2563eb' : 'var(--bg-surface)',
                        color: doctorOnlyPending ? '#ffffff' : 'var(--text-main)',
                        transition: 'all 0.15s ease',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Banknote size={14} />
                      <span>{t('finance.doctorBalances.onlyPending')}</span>
                    </button>
                  </div>
                </div>

                {/* Desktop 9-Column Table (>= 1024px, Zero Horizontal Scroll) */}
                <div className="finance-desktop-table">
                  <div className="finance-table-wrap">
                    <table className="finance-table">
                      <colgroup>
                        <col style={{ width: '19%' }} />
                        <col style={{ width: '14%' }} />
                        <col style={{ width: '7%' }} />
                        <col style={{ width: '11%' }} />
                        <col style={{ width: '10%' }} />
                        <col style={{ width: '11%' }} />
                        <col style={{ width: '11%' }} />
                        <col style={{ width: '8%' }} />
                        <col style={{ width: '9%' }} />
                      </colgroup>
                      <thead>
                        <tr style={{ backgroundColor: 'var(--table-th-bg)', borderBottom: '1px solid var(--border-color)' }}>
                          <th>{t('finance.doctorBalances.doctor')}</th>
                          <th>{t('finance.doctorBalances.clinic')}</th>
                          <th>{t('finance.doctorBalances.totalOrders')}</th>
                          <th>{t('finance.doctorBalances.quoted')}</th>
                          <th>{t('finance.doctorBalances.collected')}</th>
                          <th>{t('finance.doctorBalances.totalOutstandingCol')}</th>
                          <th>{t('finance.doctorBalances.completedWoOutstandingCol')}</th>
                          <th>{t('finance.doctorBalances.status')}</th>
                          <th style={{ textAlign: 'right' }}>{t('finance.doctorBalances.actions')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {doctorData.items.length === 0 ? (
                          <tr>
                            <td colSpan={9} style={{ padding: '50px 20px', textAlign: 'center' }}>
                              <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '4px' }}>
                                {t('finance.doctorBalances.noData')}
                              </div>
                              <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                                {t('finance.doctorBalances.noDataDesc')}
                              </div>
                            </td>
                          </tr>
                        ) : (
                          <>
                            {doctorData.items.map((doc) => (
                              <tr key={doc.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                <td>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                                    <span
                                      style={{
                                        width: '32px',
                                        height: '32px',
                                        borderRadius: '9px',
                                        backgroundColor: doc.colorCode || '#2563eb',
                                        color: '#ffffff',
                                        fontSize: '11.5px',
                                        fontWeight: 800,
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        flexShrink: 0,
                                      }}
                                    >
                                      {getDoctorInitials(doc.name)}
                                    </span>
                                    <div style={{ minWidth: 0 }}>
                                      <div style={{ fontWeight: 700, color: 'var(--text-heading)' }}>{doc.name}</div>
                                      {doc.phone && (
                                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                                          {doc.phone}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-main)' }}>
                                    <Building2 size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                                    <span>{doc.clinicName || '—'}</span>
                                  </div>
                                </td>
                                <td>
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      padding: '2px 9px',
                                      borderRadius: '999px',
                                      backgroundColor: 'rgba(37, 99, 235, 0.1)',
                                      color: '#2563eb',
                                      fontSize: '11.5px',
                                      fontWeight: 700,
                                    }}
                                  >
                                    {doc.totalOrders}
                                  </span>
                                </td>
                                <td style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(doc.quoted)}</td>
                                <td style={{ color: '#059669', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(doc.collected)}</td>
                                <td style={{ color: doc.outstanding > 0 ? '#dc2626' : '#059669', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                                  {fmtMoney(doc.outstanding)}
                                </td>
                                <td style={{ color: doc.completedWoOutstanding > 0 ? '#d97706' : 'var(--text-muted)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                                  {fmtMoney(doc.completedWoOutstanding)}
                                </td>
                                <td>
                                  {doc.status === 'PENDING' ? (
                                    <span
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        padding: '3px 9px',
                                        borderRadius: '999px',
                                        fontSize: '11px',
                                        fontWeight: 700,
                                        backgroundColor: 'rgba(245, 158, 11, 0.14)',
                                        color: '#b45309',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: '#d97706' }} />
                                      {t('finance.doctorBalances.pendingBadge', { count: doc.pendingCount })}
                                    </span>
                                  ) : (
                                    <span
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        padding: '3px 9px',
                                        borderRadius: '999px',
                                        fontSize: '11px',
                                        fontWeight: 700,
                                        backgroundColor: 'rgba(16, 185, 129, 0.12)',
                                        color: '#059669',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: '#10b981' }} />
                                      {t('finance.doctorBalances.settledBadge')}
                                    </span>
                                  )}
                                </td>
                                <td style={{ textAlign: 'right' }}>
                                  <button
                                    type="button"
                                    className="btn btn-secondary"
                                    style={{
                                      padding: '5px 10px',
                                      fontSize: '11.5px',
                                      fontWeight: 600,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                      color: '#2563eb',
                                    }}
                                    onClick={() =>
                                      setViewOrdersDoctor({
                                        id: doc.id,
                                        name: doc.name,
                                        clinicName: doc.clinicName,
                                      })
                                    }
                                  >
                                    <FileText size={12} />
                                    <span>{t('finance.doctorBalances.viewOrders')}</span>
                                  </button>
                                </td>
                              </tr>
                            ))}

                            {/* Subtotal Row */}
                            <tr style={{ backgroundColor: 'var(--bg-surface-muted, var(--bg-app))', borderTop: '2px solid var(--border-color)' }}>
                              <td style={{ fontWeight: 800, color: 'var(--text-heading)' }}>
                                {t('finance.doctorBalances.subtotal')}
                              </td>
                              <td style={{ color: 'var(--text-muted)' }}>—</td>
                              <td style={{ fontWeight: 800, color: '#2563eb' }}>{doctorData.subtotal.totalOrders}</td>
                              <td style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(doctorData.subtotal.quoted)}</td>
                              <td style={{ fontWeight: 800, color: '#059669', fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(doctorData.subtotal.collected)}</td>
                              <td style={{ fontWeight: 800, color: doctorData.subtotal.outstanding > 0 ? '#dc2626' : '#059669', fontVariantNumeric: 'tabular-nums' }}>
                                {fmtMoney(doctorData.subtotal.outstanding)}
                              </td>
                              <td style={{ fontWeight: 800, color: doctorData.subtotal.completedWoOutstanding > 0 ? '#d97706' : 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                                {fmtMoney(doctorData.subtotal.completedWoOutstanding)}
                              </td>
                              <td style={{ color: 'var(--text-muted)' }}>—</td>
                              <td style={{ color: 'var(--text-muted)', textAlign: 'right' }}>—</td>
                            </tr>
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Mobile / Tablet Stacked Cards (< 1024px — Zero Horizontal Scroll) */}
                <div className="finance-mobile-cards">
                  {doctorData.items.length === 0 ? (
                    <div style={{ padding: '40px 16px', textAlign: 'center' }}>
                      <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '4px' }}>
                        {t('finance.doctorBalances.noData')}
                      </div>
                      <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                        {t('finance.doctorBalances.noDataDesc')}
                      </div>
                    </div>
                  ) : (
                    <>
                      {doctorData.items.map((doc) => (
                        <div
                          key={`m-doc-${doc.id}`}
                          style={{
                            padding: '14px',
                            borderRadius: '12px',
                            border: '1px solid var(--border-color)',
                            backgroundColor: 'var(--bg-surface)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '12px',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <span
                                style={{
                                  width: '34px',
                                  height: '34px',
                                  borderRadius: '9px',
                                  backgroundColor: doc.colorCode || '#2563eb',
                                  color: '#ffffff',
                                  fontSize: '12px',
                                  fontWeight: 800,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                {getDoctorInitials(doc.name)}
                              </span>
                              <div>
                                <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-heading)' }}>{doc.name}</div>
                                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                  {doc.clinicName || '—'}{doc.phone ? ` • ${doc.phone}` : ''}
                                </div>
                              </div>
                            </div>
                            <span
                              style={{
                                padding: '3px 9px',
                                borderRadius: '999px',
                                fontSize: '11px',
                                fontWeight: 700,
                                backgroundColor: doc.status === 'PENDING' ? 'rgba(245, 158, 11, 0.14)' : 'rgba(16, 185, 129, 0.12)',
                                color: doc.status === 'PENDING' ? '#b45309' : '#059669',
                              }}
                            >
                              {doc.status === 'PENDING'
                                ? t('finance.doctorBalances.pendingBadge', { count: doc.pendingCount })
                                : t('finance.doctorBalances.settledBadge')}
                            </span>
                          </div>

                          <div className="rg-2" style={{ gap: '8px', fontSize: '12px' }}>
                            <div>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorBalances.quoted')}</div>
                              <div style={{ fontWeight: 700 }}>{fmtMoney(doc.quoted)}</div>
                            </div>
                            <div>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorBalances.collected')}</div>
                              <div style={{ fontWeight: 700, color: '#059669' }}>{fmtMoney(doc.collected)}</div>
                            </div>
                            <div>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorBalances.totalOutstandingCol')}</div>
                              <div style={{ fontWeight: 700, color: doc.outstanding > 0 ? '#dc2626' : '#059669' }}>{fmtMoney(doc.outstanding)}</div>
                            </div>
                            <div>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorBalances.completedWoOutstandingCol')}</div>
                              <div style={{ fontWeight: 700, color: doc.completedWoOutstanding > 0 ? '#d97706' : 'var(--text-muted)' }}>{fmtMoney(doc.completedWoOutstanding)}</div>
                            </div>
                          </div>

                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ width: '100%', minHeight: '40px', fontSize: '12.5px', fontWeight: 600, justifyContent: 'center', color: '#2563eb' }}
                            onClick={() =>
                              setViewOrdersDoctor({
                                id: doc.id,
                                name: doc.name,
                                clinicName: doc.clinicName,
                              })
                            }
                          >
                            <FileText size={14} />
                            <span>{t('finance.doctorBalances.viewOrders')} ({doc.totalOrders})</span>
                          </button>
                        </div>
                      ))}

                      {/* Mobile Subtotal Card */}
                      <div
                        style={{
                          padding: '14px',
                          borderRadius: '12px',
                          border: '1.5px solid var(--border-color)',
                          backgroundColor: 'var(--bg-surface-muted, var(--bg-app))',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <strong style={{ fontSize: '13.5px', color: 'var(--text-heading)' }}>{t('finance.doctorBalances.subtotal')}</strong>
                          <span style={{ fontSize: '12px', fontWeight: 700, color: '#2563eb' }}>{doctorData.subtotal.totalOrders} {t('finance.overview.orders')}</span>
                        </div>
                        <div className="rg-2" style={{ gap: '8px', fontSize: '12px' }}>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorBalances.quoted')}</div>
                            <div style={{ fontWeight: 800 }}>{fmtMoney(doctorData.subtotal.quoted)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorBalances.collected')}</div>
                            <div style={{ fontWeight: 800, color: '#059669' }}>{fmtMoney(doctorData.subtotal.collected)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorBalances.totalOutstandingCol')}</div>
                            <div style={{ fontWeight: 800, color: '#dc2626' }}>{fmtMoney(doctorData.subtotal.outstanding)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorBalances.completedWoOutstandingCol')}</div>
                            <div style={{ fontWeight: 800, color: '#d97706' }}>{fmtMoney(doctorData.subtotal.completedWoOutstanding)}</div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Mandatory Pagination (Rule 11) */}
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
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 3: DOCTOR LISTS                                              */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'doctorLists' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0 }}>
          {listsLoading && !listsData ? (
            <div className="card" style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
              {t('common.loading')}
            </div>
          ) : listsData ? (
            <>
              {/* 4 KPI Cards (Exact Order Matching Reference Screenshot 3) */}
              <div className="finance-kpi-grid-4">
                <KpiStatCard
                  label={t('finance.doctorLists.quotedRevenue')}
                  value={fmtMoney(listsData.kpis.quotedRevenue)}
                  icon={<TrendingUp size={16} />}
                  iconColor="#2563eb"
                  iconBg="rgba(37, 99, 235, 0.1)"
                  footerLeft={
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                      {t('finance.doctorLists.doctorListsCount')}
                    </span>
                  }
                  footerRight={
                    <span style={{ color: 'var(--text-heading)', fontWeight: 700 }}>
                      {listsData.kpis.totalLists}
                    </span>
                  }
                />

                <KpiStatCard
                  label={t('finance.doctorLists.totalCollected')}
                  value={fmtMoney(listsData.kpis.totalCollected)}
                  icon={<Banknote size={16} />}
                  iconColor="#059669"
                  iconBg="rgba(16, 185, 129, 0.12)"
                  footerLeft={
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        backgroundColor: 'rgba(16, 185, 129, 0.12)',
                        color: '#059669',
                        fontSize: '11px',
                        fontWeight: 700,
                      }}
                    >
                      {t('finance.doctorLists.percentCollected', {
                        percent: listsData.kpis.collectionPercentage,
                      })}
                    </span>
                  }
                />

                <KpiStatCard
                  label={t('finance.doctorLists.totalOutstandingBalance')}
                  value={fmtMoney(listsData.kpis.totalOutstandingBalance)}
                  valueColor="#dc2626"
                  icon={<AlertCircle size={16} />}
                  iconColor="#dc2626"
                  iconBg="rgba(239, 68, 68, 0.1)"
                  footerLeft={
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: '999px',
                        backgroundColor: 'rgba(239, 68, 68, 0.1)',
                        color: '#dc2626',
                        fontSize: '11px',
                        fontWeight: 700,
                      }}
                    >
                      {t('finance.doctorLists.withPendingCount', {
                        count: listsData.kpis.listsWithPending,
                      })}
                    </span>
                  }
                />

                <KpiStatCard
                  label={t('finance.doctorLists.completedWoOutstanding')}
                  value={fmtMoney(listsData.kpis.completedWoOutstanding)}
                  valueColor={listsData.kpis.completedWoOutstanding > 0 ? '#d97706' : 'var(--text-heading)'}
                  icon={<CheckCircle2 size={16} />}
                  iconColor="#d97706"
                  iconBg="rgba(245, 158, 11, 0.12)"
                  footerLeft={
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                      {t('finance.doctorLists.readyForCollection')}
                    </span>
                  }
                  footerRight={
                    <span style={{ color: 'var(--text-heading)', fontWeight: 700 }}>
                      {listsData.kpis.completedOutstandingPercentage}%
                    </span>
                  }
                />
              </div>

              {/* Doctor Lists Table Card */}
              <div className="card" style={{ padding: 0, overflow: 'hidden', borderRadius: '16px' }}>
                <div
                  style={{
                    padding: '18px 22px',
                    borderBottom: '1px solid var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '14px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                    <div
                      style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '10px',
                        backgroundColor: 'rgba(139, 92, 246, 0.12)',
                        color: '#7c3aed',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <ListFilter size={18} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
                          {t('finance.doctorLists.sectionTitle')}
                        </span>
                        <span
                          style={{
                            padding: '2px 9px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: 700,
                            backgroundColor: 'rgba(139, 92, 246, 0.12)',
                            color: '#7c3aed',
                          }}
                        >
                          {listsData.pagination.totalItems}
                        </span>
                      </div>
                      <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                        {t('finance.doctorLists.sectionSubtitle')}
                      </p>
                    </div>
                  </div>

                  {/* Card Header Search Input */}
                  <div style={{ position: 'relative', width: '240px', maxWidth: '100%' }}>
                    <Search
                      size={14}
                      style={{
                        position: 'absolute',
                        left: '11px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: 'var(--text-muted)',
                      }}
                    />
                    <input
                      className="input"
                      placeholder={t('finance.doctorLists.searchPlaceholder')}
                      value={listsSearch}
                      onChange={(e) => setListsSearch(e.target.value)}
                      style={{ paddingLeft: '34px', fontSize: '12.5px', height: '38px' }}
                    />
                  </div>
                </div>

                {/* Desktop 9-Column Table (>= 1024px, Zero Horizontal Scroll) */}
                <div className="finance-desktop-table">
                  <div className="finance-table-wrap">
                    <table className="finance-table">
                      <colgroup>
                        <col style={{ width: '17%' }} />
                        <col style={{ width: '10%' }} />
                        <col style={{ width: '8%' }} />
                        <col style={{ width: '11%' }} />
                        <col style={{ width: '10%' }} />
                        <col style={{ width: '11%' }} />
                        <col style={{ width: '13%' }} />
                        <col style={{ width: '9%' }} />
                        <col style={{ width: '11%' }} />
                      </colgroup>
                      <thead>
                        <tr style={{ backgroundColor: 'var(--table-th-bg)', borderBottom: '1px solid var(--border-color)' }}>
                          <th>{t('finance.doctorLists.listName')}</th>
                          <th>{t('finance.doctorLists.members')}</th>
                          <th>{t('finance.doctorLists.totalOrders')}</th>
                          <th>{t('finance.doctorLists.quoted')}</th>
                          <th>{t('finance.doctorLists.collected')}</th>
                          <th>{t('finance.doctorLists.totalOutstandingCol')}</th>
                          <th>{t('finance.doctorLists.completedWoOutstandingCol')}</th>
                          <th>{t('finance.doctorLists.status')}</th>
                          <th style={{ textAlign: 'right' }}>{t('finance.doctorLists.actions')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {listsData.items.length === 0 ? (
                          <tr>
                            <td colSpan={9} style={{ padding: '50px 20px', textAlign: 'center' }}>
                              <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '4px' }}>
                                {t('finance.doctorLists.noData')}
                              </div>
                              <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                                {t('finance.doctorLists.noDataDesc')}
                              </div>
                            </td>
                          </tr>
                        ) : (
                          <>
                            {listsData.items.map((item) => (
                              <tr key={item.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                <td>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                                    <span
                                      style={{
                                        width: '32px',
                                        height: '32px',
                                        borderRadius: '9px',
                                        backgroundColor: '#2563eb',
                                        color: '#ffffff',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        flexShrink: 0,
                                      }}
                                    >
                                      <ListFilter size={15} />
                                    </span>
                                    <div style={{ minWidth: 0 }}>
                                      <div style={{ fontWeight: 700, color: 'var(--text-heading)' }}>{item.name}</div>
                                      {item.description && (
                                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                                          {item.description}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      padding: '3px 9px',
                                      borderRadius: '999px',
                                      fontSize: '11px',
                                      fontWeight: 700,
                                      backgroundColor: 'rgba(139, 92, 246, 0.1)',
                                      color: '#7c3aed',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {t('finance.doctorLists.membersBadge', { count: item.memberCount })}
                                  </span>
                                </td>
                                <td>
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      padding: '2px 9px',
                                      borderRadius: '999px',
                                      backgroundColor: 'rgba(37, 99, 235, 0.1)',
                                      color: '#2563eb',
                                      fontSize: '11.5px',
                                      fontWeight: 700,
                                    }}
                                  >
                                    {item.totalOrders}
                                  </span>
                                </td>
                                <td style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(item.quoted)}</td>
                                <td style={{ color: '#059669', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(item.collected)}</td>
                                <td style={{ color: item.outstanding > 0 ? '#dc2626' : '#059669', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                                  {fmtMoney(item.outstanding)}
                                </td>
                                <td style={{ color: item.completedWoOutstanding > 0 ? '#d97706' : 'var(--text-muted)', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                                  {fmtMoney(item.completedWoOutstanding)}
                                </td>
                                <td>
                                  {item.status === 'PENDING' ? (
                                    <span
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        padding: '3px 9px',
                                        borderRadius: '999px',
                                        fontSize: '11px',
                                        fontWeight: 700,
                                        backgroundColor: 'rgba(245, 158, 11, 0.14)',
                                        color: '#b45309',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: '#d97706' }} />
                                      {t('finance.doctorLists.pendingBadge', { count: item.pendingCount })}
                                    </span>
                                  ) : (
                                    <span
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '5px',
                                        padding: '3px 9px',
                                        borderRadius: '999px',
                                        fontSize: '11px',
                                        fontWeight: 700,
                                        backgroundColor: 'rgba(16, 185, 129, 0.12)',
                                        color: '#059669',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: '#10b981' }} />
                                      {t('finance.doctorLists.settledBadge')}
                                    </span>
                                  )}
                                </td>
                                <td style={{ textAlign: 'right' }}>
                                  <button
                                    type="button"
                                    className="btn btn-secondary"
                                    style={{
                                      padding: '5px 10px',
                                      fontSize: '11.5px',
                                      fontWeight: 600,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '5px',
                                      color: '#2563eb',
                                    }}
                                    onClick={() =>
                                      setViewBreakdownList({
                                        id: item.id,
                                        name: item.name,
                                        description: item.description,
                                      })
                                    }
                                  >
                                    <FileText size={12} />
                                    <span>{t('finance.doctorLists.viewBreakdown')}</span>
                                  </button>
                                </td>
                              </tr>
                            ))}

                            {/* Subtotal Row */}
                            <tr style={{ backgroundColor: 'var(--bg-surface-muted, var(--bg-app))', borderTop: '2px solid var(--border-color)' }}>
                              <td style={{ fontWeight: 800, color: 'var(--text-heading)' }}>
                                {t('finance.doctorLists.subtotal')}
                              </td>
                              <td style={{ fontWeight: 800, color: '#7c3aed' }}>{listsData.subtotal.totalMembers}</td>
                              <td style={{ fontWeight: 800, color: '#2563eb' }}>{listsData.subtotal.totalOrders}</td>
                              <td style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(listsData.subtotal.quoted)}</td>
                              <td style={{ fontWeight: 800, color: '#059669', fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(listsData.subtotal.collected)}</td>
                              <td style={{ fontWeight: 800, color: listsData.subtotal.outstanding > 0 ? '#dc2626' : '#059669', fontVariantNumeric: 'tabular-nums' }}>
                                {fmtMoney(listsData.subtotal.outstanding)}
                              </td>
                              <td style={{ fontWeight: 800, color: listsData.subtotal.completedWoOutstanding > 0 ? '#d97706' : 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                                {fmtMoney(listsData.subtotal.completedWoOutstanding)}
                              </td>
                              <td style={{ color: 'var(--text-muted)' }}>—</td>
                              <td style={{ color: 'var(--text-muted)', textAlign: 'right' }}>—</td>
                            </tr>
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Mobile / Tablet Stacked Cards (< 1024px — Zero Horizontal Scroll) */}
                <div className="finance-mobile-cards">
                  {listsData.items.length === 0 ? (
                    <div style={{ padding: '40px 16px', textAlign: 'center' }}>
                      <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '4px' }}>
                        {t('finance.doctorLists.noData')}
                      </div>
                      <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                        {t('finance.doctorLists.noDataDesc')}
                      </div>
                    </div>
                  ) : (
                    <>
                      {listsData.items.map((item) => (
                        <div
                          key={`m-list-${item.id}`}
                          style={{
                            padding: '14px',
                            borderRadius: '12px',
                            border: '1px solid var(--border-color)',
                            backgroundColor: 'var(--bg-surface)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '12px',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <span
                                style={{
                                  width: '32px',
                                  height: '32px',
                                  borderRadius: '9px',
                                  backgroundColor: '#2563eb',
                                  color: '#ffffff',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                <ListFilter size={15} />
                              </span>
                              <div>
                                <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-heading)' }}>{item.name}</div>
                                {item.description && (
                                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>{item.description}</div>
                                )}
                              </div>
                            </div>
                            <span
                              style={{
                                padding: '3px 9px',
                                borderRadius: '999px',
                                fontSize: '11px',
                                fontWeight: 700,
                                backgroundColor: item.status === 'PENDING' ? 'rgba(245, 158, 11, 0.14)' : 'rgba(16, 185, 129, 0.12)',
                                color: item.status === 'PENDING' ? '#b45309' : '#059669',
                              }}
                            >
                              {item.status === 'PENDING'
                                ? t('finance.doctorLists.pendingBadge', { count: item.pendingCount })
                                : t('finance.doctorLists.settledBadge')}
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span style={{ padding: '2px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, backgroundColor: 'rgba(139, 92, 246, 0.1)', color: '#7c3aed' }}>
                              {t('finance.doctorLists.membersBadge', { count: item.memberCount })}
                            </span>
                            <span style={{ padding: '2px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 700, backgroundColor: 'rgba(37, 99, 235, 0.1)', color: '#2563eb' }}>
                              {item.totalOrders} {t('finance.overview.orders')}
                            </span>
                          </div>

                          <div className="rg-2" style={{ gap: '8px', fontSize: '12px' }}>
                            <div>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorLists.quoted')}</div>
                              <div style={{ fontWeight: 700 }}>{fmtMoney(item.quoted)}</div>
                            </div>
                            <div>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorLists.collected')}</div>
                              <div style={{ fontWeight: 700, color: '#059669' }}>{fmtMoney(item.collected)}</div>
                            </div>
                            <div>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorLists.totalOutstandingCol')}</div>
                              <div style={{ fontWeight: 700, color: item.outstanding > 0 ? '#dc2626' : '#059669' }}>{fmtMoney(item.outstanding)}</div>
                            </div>
                            <div>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorLists.completedWoOutstandingCol')}</div>
                              <div style={{ fontWeight: 700, color: item.completedWoOutstanding > 0 ? '#d97706' : 'var(--text-muted)' }}>{fmtMoney(item.completedWoOutstanding)}</div>
                            </div>
                          </div>

                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ width: '100%', minHeight: '40px', fontSize: '12.5px', fontWeight: 600, justifyContent: 'center', color: '#2563eb' }}
                            onClick={() =>
                              setViewBreakdownList({
                                id: item.id,
                                name: item.name,
                                description: item.description,
                              })
                            }
                          >
                            <FileText size={14} />
                            <span>{t('finance.doctorLists.viewBreakdown')}</span>
                          </button>
                        </div>
                      ))}

                      {/* Mobile Subtotal Card */}
                      <div
                        style={{
                          padding: '14px',
                          borderRadius: '12px',
                          border: '1.5px solid var(--border-color)',
                          backgroundColor: 'var(--bg-surface-muted, var(--bg-app))',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                          <strong style={{ fontSize: '13.5px', color: 'var(--text-heading)' }}>{t('finance.doctorLists.subtotal')}</strong>
                          <span style={{ fontSize: '12px', fontWeight: 700, color: '#7c3aed' }}>
                            {listsData.subtotal.totalMembers} {t('finance.doctorLists.members')} • {listsData.subtotal.totalOrders} {t('finance.overview.orders')}
                          </span>
                        </div>
                        <div className="rg-2" style={{ gap: '8px', fontSize: '12px' }}>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorLists.quoted')}</div>
                            <div style={{ fontWeight: 800 }}>{fmtMoney(listsData.subtotal.quoted)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorLists.collected')}</div>
                            <div style={{ fontWeight: 800, color: '#059669' }}>{fmtMoney(listsData.subtotal.collected)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorLists.totalOutstandingCol')}</div>
                            <div style={{ fontWeight: 800, color: '#dc2626' }}>{fmtMoney(listsData.subtotal.outstanding)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorLists.completedWoOutstandingCol')}</div>
                            <div style={{ fontWeight: 800, color: '#d97706' }}>{fmtMoney(listsData.subtotal.completedWoOutstanding)}</div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Mandatory Pagination (Rule 11: visible whenever totalItems > 0, even for 1 page) */}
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
              </div>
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
