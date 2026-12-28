import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import {
  PageHeader,
  KpiStatCard,
  IconWell,
  StageBadge,
  ActionWellButton,
  TableFilterBar,
  DataTableShell,
  ModalShell,
  AppIcon,
} from '../../components/ui';
import type { StageVariant } from '../../components/ui';
import { formatCurrency } from '../../core/utils/dateUtils';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { DateRangePicker, DateRange } from '../../components/common/DateRangePicker';
import { Tooltip } from '../../components/common/Tooltip';
import {
  AddInventoryIncomeModal,
  DoctorOption,
} from '../../components/clinic/AddInventoryIncomeModal';
import {
  incomeService,
  IncomeRecordSummary,
  IncomeSummaryMetrics,
  CreateInventoryIncomeResponse,
} from '../../services/incomeService';
import api from '../../services/api';

export const ClinicIncomePage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { isClinicDoctor, isTenantAdmin, user } = useAuth();
  const { error } = useToast();
  const { socket } = useNotifications();

  const currency = user?.activeTenant?.settings?.currency || 'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const fmtMoney = useCallback(
    (val: number | string | null | undefined) => formatCurrency(val, currency, currencyLocale),
    [currency, currencyLocale],
  );

  // List State
  const [records, setRecords] = useState<IncomeRecordSummary[]>([]);
  const [summary, setSummary] = useState<IncomeSummaryMetrics | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(10);

  // Filters
  const [search, setSearch] = useState<string>('');
  const [incomeTypeFilter, setIncomeTypeFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [doctorFilter, setDoctorFilter] = useState<string>('ALL');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [branches, setBranches] = useState<Array<{ id: string; name: string; code?: string | null }>>([]);
  const [dateRange, setDateRange] = useState<DateRange>({
    startDate: '',
    endDate: '',
    preset: 'all',
  });

  // Doctors for Filter & Modal
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);

  // Add Income Modal & Low Stock Alert
  const [isAddIncomeModalOpen, setIsAddIncomeModalOpen] = useState<boolean>(false);
  const [lowStockAlerts, setLowStockAlerts] = useState<
    CreateInventoryIncomeResponse['lowStockAlerts']
  >([]);

  useEffect(() => {
    if (!isTenantAdmin) {
      setBranches([]);
      return;
    }
    api
      .get('/branches', { params: { moduleKey: 'CLINIC' } })
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        setBranches(list.filter((b: any) => !b.status || b.status === 'ACTIVE'));
      })
      .catch(() => setBranches([]));
  }, [isTenantAdmin]);

  const fetchDoctors = useCallback(async () => {
    if (isClinicDoctor) {
      setDoctors([]);
      return;
    }
    try {
      const res = await api.get('/clinic/appointments/working-hours/doctors', {
        params: isTenantAdmin && branchFilter !== 'ALL' ? { branchId: branchFilter } : undefined,
      });
      const list = res.data?.doctors || (Array.isArray(res.data) ? res.data : []);
      setDoctors(list);
    } catch (err) {
      console.error('Failed to load clinic doctors', err);
    }
  }, [isClinicDoctor, isTenantAdmin, branchFilter]);

  useEffect(() => {
    fetchDoctors();
  }, [fetchDoctors]);

  const requestSeqRef = useRef<number>(0);

  // Fetch Income Records
  const fetchRecords = useCallback(async (silent = false) => {
    const reqSeq = ++requestSeqRef.current;
    try {
      if (!silent) setLoading(true);
      const res = await incomeService.getAll({
        page,
        limit,
        search: search.trim() || undefined,
        incomeType: !isClinicDoctor && incomeTypeFilter !== 'ALL' ? incomeTypeFilter : undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        doctorId: !isClinicDoctor && doctorFilter !== 'ALL' ? doctorFilter : undefined,
        branchId: isTenantAdmin && branchFilter !== 'ALL' ? branchFilter : undefined,
        startDate: dateRange.startDate || undefined,
        endDate: dateRange.endDate || undefined,
      });

      if (reqSeq !== requestSeqRef.current) return;
      setRecords(res.records || []);
      setSummary(res.summary || null);
      setTotalCount(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err: any) {
      if (reqSeq !== requestSeqRef.current) return;
      const msg = err.response?.data?.message || 'Failed to load income records';
      if (!silent) {
        error(msg);
        setRecords([]);
        setSummary(null);
      }
    } finally {
      if (reqSeq === requestSeqRef.current && !silent) {
        setLoading(false);
      }
    }
  }, [isClinicDoctor, page, limit, search, incomeTypeFilter, statusFilter, doctorFilter, isTenantAdmin, branchFilter, dateRange, error]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  // Real-time WebSocket synchronization for Income listing & KPIs
  useRealtimeSync({
    socket,
    events: ['clinic:income_updated', 'clinic:dashboard_updated'],
    shouldHandle: (payload, eventName) => {
      if (eventName === 'socket:reconnect' || eventName === 'visibility:visible') {
        return true;
      }
      if (isClinicDoctor && user?.id && payload?.doctorId) {
        return payload.doctorId === user.id || payload.previousDoctorId === user.id;
      }
      return true;
    },
    onSync: async () => {
      await fetchRecords(true);
    },
  });

  // Reset Filters
  const handleResetFilters = () => {
    setSearch('');
    setIncomeTypeFilter('ALL');
    setStatusFilter('ALL');
    setDoctorFilter('ALL');
    setBranchFilter('ALL');
    setDateRange({ startDate: '', endDate: '', preset: 'all' });
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    search.trim() ||
      incomeTypeFilter !== 'ALL' ||
      statusFilter !== 'ALL' ||
      doctorFilter !== 'ALL' ||
      (isTenantAdmin && branchFilter !== 'ALL') ||
      dateRange.startDate ||
      dateRange.endDate,
  );

  const branchOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ALL', label: t('income.allBranches') },
      ...branches.map((b) => ({
        value: b.id,
        label: b.code ? `${b.name} (${b.code})` : b.name,
      })),
    ],
    [branches, t],
  );

  const doctorOptions: SearchableSelectOption[] = useMemo(() => {
    const opts: SearchableSelectOption[] = [
      { value: 'ALL', label: t('income.allDoctors', 'All Doctors') },
    ];
    doctors.forEach((d) => {
      opts.push({ value: d.id, label: d.name });
    });
    return opts;
  }, [doctors, t]);

  const incomeTypeOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ALL', label: t('income.allIncomeTypes', 'All Income Types') },
      { value: 'APPOINTMENT', label: t('income.typeAppointment', 'Appointment Income') },
      { value: 'INVENTORY', label: t('income.typeInventory', 'Inventory Income') },
    ],
    [t],
  );

  const statusStageFilters = useMemo(
    () => [
      { key: 'ALL', label: t('income.allStatuses'), variant: 'slate' as const },
      { key: 'NOT_STARTED', label: t('income.statusNotStarted'), variant: 'slate' as const },
      { key: 'IN_PROGRESS', label: t('income.statusInProgress'), variant: 'violet' as const },
      { key: 'PENDING', label: t('income.statusPending'), variant: 'amber' as const },
      { key: 'PARTIAL', label: t('income.statusPartiallyPaid'), variant: 'blue' as const },
      { key: 'PAID', label: t('income.statusPaid'), variant: 'emerald' as const },
    ],
    [t],
  );

  const handleInventoryIncomeCreated = (res: CreateInventoryIncomeResponse) => {
    if (page !== 1) {
      setPage(1);
    } else {
      fetchRecords();
    }
    if (res?.lowStockAlerts && res.lowStockAlerts.length > 0) {
      setLowStockAlerts(res.lowStockAlerts);
    }
  };

  const getRecordMeta = (rec: IncomeRecordSummary) => {
    const isInventory = rec.incomeType === 'INVENTORY' || !rec.appointmentId;
    const patientFullName = `${rec.patient?.firstName || ''} ${rec.patient?.fatherLastName || ''}`.trim();
    const refNumber = isInventory
      ? rec.incomeNumber || '—'
      : rec.appointment?.appointmentNumber || '—';
    const displayDateRaw = isInventory
      ? rec.incomeDate || rec.createdAt
      : rec.appointment?.date || rec.incomeDate || rec.createdAt;
    const displayDate = displayDateRaw ? String(displayDateRaw).substring(0, 10) : '';
    const docName = rec.doctor?.name || '—';
    const docColor = rec.doctor?.colorCode || '#6366f1';

    const isScheduled = !isInventory && rec.appointment?.status === 'SCHEDULED';
    const balDue = Number(rec.balanceDue || 0);
    const paid = Number(rec.totalPaid || 0);
    const grandTotal = Number(rec.grandTotal || 0);
    const hasCompletedService = Boolean(
      rec.serviceLines?.some((s) => s.isCompleted) || Number(rec.totalServices || 0) > 0,
    );
    const hasProduct = Boolean(
      (rec.productLines && rec.productLines.length > 0) || Number(rec.totalProducts || 0) > 0,
    );
    const hasServiceOrProduct = hasCompletedService || hasProduct || grandTotal > 0;

    const isIncomeInProgress = !isInventory && !isScheduled && !hasServiceOrProduct;
    const isPaid = hasServiceOrProduct && balDue <= 0 && (paid > 0 || grandTotal > 0);
    const isPartial = hasServiceOrProduct && paid > 0 && balDue > 0;

    const statusLabel = isScheduled
      ? t('income.statusNotStarted', 'Not Started')
      : isIncomeInProgress
      ? t('income.statusInProgress', 'In Progress')
      : isPaid
      ? t('income.statusPaid', 'Paid')
      : isPartial
      ? t('income.statusPartiallyPaid', 'Partially Paid')
      : t('income.statusUnpaid', 'Pending');

    const statusVariant: StageVariant = isScheduled
      ? 'slate'
      : isIncomeInProgress
      ? 'violet'
      : isPaid
      ? 'emerald'
      : isPartial
      ? 'blue'
      : 'amber';

    const isInProgressAppointment = !isInventory && rec.appointment?.status === 'IN_PROGRESS';

    const detailUrl = isInventory
      ? `/clinic/income/${rec.id}`
      : `/clinic/appointments/${rec.appointmentId}/income`;

    return {
      isInventory,
      isInProgressAppointment,
      patientFullName,
      refNumber,
      displayDate,
      docName,
      docColor,
      isScheduled,
      balDue,
      paid,
      grandTotal,
      statusLabel,
      statusVariant,
      detailUrl,
      productCount: rec.productLines?.length || 0,
    };
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header */}
      <PageHeader
        elevated
        title={t('income.listingTitle')}
        subtitle={
          isClinicDoctor
            ? t(
                'income.doctorPageSubtitle',
                'View appointment income and billing details assigned to you',
              )
            : t('income.listingSubtitleUpdated')
        }
        badge={
          totalCount > 0
            ? {
                label: t('income.recordsCount', { count: totalCount }),
                variant: 'emerald',
                showDot: true,
              }
            : undefined
        }
        leadingIcon={<IconWell icon="payments" variant="emerald" size="lg" />}
        onRefresh={() => fetchRecords(false)}
        refreshing={loading}
        actions={
          !isClinicDoctor ? (
            <button
              type="button"
              onClick={() => setIsAddIncomeModalOpen(true)}
              className="ui-btn-primary w-full sm:w-auto"
            >
              <AppIcon name="add" size="sm" />
              <span>{t('income.addIncome')}</span>
            </button>
          ) : undefined
        }
      />

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiStatCard
          label={t('income.summary.totalBilled', 'Total Billed')}
          value={fmtMoney(summary?.totalGrandTotal || 0)}
          footerLeft={t('income.summary.totalRecords', 'Total Records')}
          footerRight={summary?.totalRecords ?? totalCount}
          icon={<AppIcon name="receipt_long" size="md" />}
          variant="blue"
        />
        <KpiStatCard
          label={t('income.summary.totalCollected', 'Total Collected')}
          value={fmtMoney(summary?.totalCollected || 0)}
          footerLeft={
            summary ? t('income.summary.paidCount', { count: summary.paidCount }) : undefined
          }
          footerRight={
            summary && summary.totalGrandTotal > 0
              ? `${Math.min(100, Math.round((summary.totalCollected / summary.totalGrandTotal) * 100))}%`
              : '0%'
          }
          icon={<AppIcon name="payments" size="md" />}
          variant="emerald"
        />
        <KpiStatCard
          label={t('income.summary.pendingBalance', 'Pending Balance')}
          value={fmtMoney(summary?.totalPendingBalance || 0)}
          footerLeft={
            summary ? t('income.summary.pendingCount', { count: summary.pendingCount }) : undefined
          }
          footerRight={
            summary ? t('income.summary.partialCount', { count: summary.partialCount }) : undefined
          }
          icon={<AppIcon name="pending_actions" size="md" />}
          variant={(summary?.totalPendingBalance || 0) > 0 ? 'rose' : 'emerald'}
        />
        <KpiStatCard
          label={t('income.summary.totalRecords', 'Total Records')}
          value={summary?.totalRecords ?? totalCount}
          footerLeft={
            summary
              ? `${t('income.summary.paidCount', { count: summary.paidCount })} • ${t(
                  'income.summary.partialCount',
                  { count: summary.partialCount },
                )}`
              : undefined
          }
          footerRight={
            summary ? t('income.summary.pendingCount', { count: summary.pendingCount }) : undefined
          }
          icon={<AppIcon name="analytics" size="md" />}
          variant="violet"
        />
      </div>

      {/* Filter Toolbar (Standardized Crisp Clinical TableFilterBar) */}
      <TableFilterBar<string>
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder={t('income.searchPlaceholderUpdated')}
        stageFilters={statusStageFilters}
        activeStage={statusFilter}
        onStageChange={(stage) => {
          setStatusFilter(stage);
          setPage(1);
        }}
        topRightActions={
          hasActiveFilters ? (
            <button
              type="button"
              onClick={handleResetFilters}
              className="ui-btn-secondary !min-h-[40px]"
            >
              <AppIcon name="restart_alt" size="xs" />
              <span>{t('income.resetFilters')}</span>
            </button>
          ) : undefined
        }
        dropdownFilters={
          <div
            className={`grid grid-cols-1 ${
              isClinicDoctor
                ? 'sm:grid-cols-1 md:max-w-[320px]'
                : isTenantAdmin
                  ? 'sm:grid-cols-2 xl:grid-cols-4'
                  : 'sm:grid-cols-2 xl:grid-cols-3'
            } gap-3 w-full items-center`}
          >
            {isTenantAdmin && !isClinicDoctor && (
              <div>
                <SearchableSelect
                  options={branchOptions}
                  value={branchFilter}
                  onChange={(val) => {
                    setBranchFilter(val);
                    setDoctorFilter('ALL');
                    setPage(1);
                  }}
                  placeholder={t('income.filterBranch')}
                  icon={<AppIcon name="apartment" size="xs" />}
                />
              </div>
            )}

            {!isClinicDoctor && (
              <div>
                <SearchableSelect
                  options={incomeTypeOptions}
                  value={incomeTypeFilter}
                  onChange={(val) => {
                    setIncomeTypeFilter(val);
                    setPage(1);
                  }}
                  placeholder={t('income.incomeTypeFilter')}
                  icon={<AppIcon name="category" size="xs" />}
                />
              </div>
            )}

            {!isClinicDoctor && (
              <div>
                <SearchableSelect
                  options={doctorOptions}
                  value={doctorFilter}
                  onChange={(val) => {
                    setDoctorFilter(val);
                    setPage(1);
                  }}
                  placeholder={t('income.doctorFilter')}
                  icon={<AppIcon name="person" size="xs" />}
                />
              </div>
            )}

            <div>
              <DateRangePicker
                value={dateRange}
                onChange={(dr) => {
                  setDateRange(dr);
                  setPage(1);
                }}
              />
            </div>
          </div>
        }
      />

      {/* Income Records List / Table */}
      <DataTableShell
        tableBreakpoint="lg"
        disableHorizontalScroll
        loading={loading}
        isEmpty={!loading && records.length === 0}
        emptyState={{
          icon: 'receipt_long',
          title: t('income.noRecordsFound', 'No income records found'),
          description: hasActiveFilters
            ? t(
                'income.noRecordsFilteredHint',
                'Try adjusting your search filters to find more results.',
              )
            : t(
                'income.noRecordsEmptyHint',
                'Income records are generated automatically from appointments or can be added directly for inventory purchases.',
              ),
        }}
        pagination={
          totalCount > 0
            ? {
                currentPage: page,
                totalPages,
                totalItems: totalCount,
                pageSize: limit,
                pageSizeOptions: [10, 25, 50, 100],
                onPageChange: (p) => setPage(p),
                onPageSizeChange: (sz) => {
                  setLimit(sz);
                  setPage(1);
                },
              }
            : null
        }
        mobileCards={records.map((rec) => {
          const meta = getRecordMeta(rec);
          return (
            <div key={rec.id} className="rounded-lg border border-hairline-border p-3.5 flex flex-col gap-2.5 bg-light-surface">
              {/* Top Row: Type Badge & Status Badge */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <StageBadge
                  variant={meta.isInventory ? 'emerald' : 'violet'}
                  size="sm"
                >
                  <AppIcon
                    name={meta.isInventory ? 'inventory_2' : 'calendar_today'}
                    size="xs"
                    className="mr-1"
                  />
                  {meta.isInventory
                    ? t('income.typeInventory', 'Inventory Income')
                    : t('income.typeAppointment', 'Appointment Income')}
                </StageBadge>

                <StageBadge variant={meta.statusVariant} size="sm" showDot>
                  {meta.statusLabel}
                </StageBadge>
              </div>

              {/* Patient + Reference + Doctor */}
              <div>
                <div className="font-headline text-body-md font-bold text-light-on-surface">
                  {meta.patientFullName || '—'}
                </div>
                <div className="font-body text-[12px] text-light-on-surface-variant mt-0.5">
                  <strong
                    className={
                      meta.isInventory ? 'text-stage-emerald-text' : 'text-light-primary'
                    }
                  >
                    {meta.refNumber}
                  </strong>
                  {meta.displayDate && ` • ${meta.displayDate}`}
                  {meta.isInventory &&
                    meta.productCount > 0 &&
                    ` • ${t('income.itemsCountLabel', '{{count}} item(s)', {
                      count: meta.productCount,
                    })}`}
                </div>
                <div className="flex items-center gap-1.5 mt-1 font-body text-[12px] text-light-on-surface">
                  <span
                    className="w-2 h-2 rounded-full inline-block shrink-0"
                    style={{ backgroundColor: meta.docColor }}
                  />
                  <span>{meta.docName}</span>
                </div>
              </div>

              {/* Totals Row */}
              <div className="grid grid-cols-3 gap-2 p-2.5 rounded-md bg-light-surface-container-low border border-hairline-border text-[12px]">
                <div>
                  <span className="block text-[10px] text-light-on-surface-variant">
                    {t('income.grandTotal', 'Grand Total')}
                  </span>
                  <span className="font-mono font-bold text-light-on-surface">
                    {fmtMoney(meta.grandTotal)}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] text-light-on-surface-variant">
                    {t('income.totalPaid', 'Total Paid')}
                  </span>
                  <span className="font-mono font-bold text-stage-emerald-text">
                    {fmtMoney(meta.paid)}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] text-light-on-surface-variant">
                    {t('income.colPendingAmount', 'Pending Amount')}
                  </span>
                  <span
                    className={`font-mono font-bold ${
                      meta.balDue > 0 ? 'text-stage-rose-text' : 'text-stage-emerald-text'
                    }`}
                  >
                    {fmtMoney(meta.balDue)}
                  </span>
                </div>
              </div>

              {/* Action Button */}
              {meta.isScheduled ? (
                <button
                  type="button"
                  disabled
                  className="ui-btn-secondary w-full !min-h-[42px] opacity-55 cursor-not-allowed"
                >
                  <AppIcon name="attach_money" size="xs" />
                  <span>{t('income.statusNotStarted', 'Not Started')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate(meta.detailUrl)}
                  className="ui-btn-primary w-full !min-h-[42px]"
                >
                  <AppIcon
                    name={
                      isClinicDoctor
                        ? meta.isInProgressAppointment
                          ? 'medical_services'
                          : 'visibility'
                        : 'attach_money'
                    }
                    size="xs"
                  />
                  <span>
                    {isClinicDoctor
                      ? meta.isInProgressAppointment
                        ? t('income.manageServicesAndInventory', 'Services & Inventory')
                        : t('income.viewIncomeDetails', 'View Details')
                      : t('income.manageIncome', 'Manage')}
                  </span>
                </button>
              )}
            </div>
          );
        })}
      >
        <table className="w-full table-fixed border-collapse text-left text-body-sm">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="w-[17%] px-3.5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('income.colPatient', 'Patient Name')}
              </th>
              <th className="w-[21%] px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('income.colReference', 'Reference #')}
              </th>
              <th className="w-[11%] px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('income.colDoctor', 'Doctor')}
              </th>
              <th className="w-[10%] px-2.5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                {t('income.grandTotal', 'Grand Total')}
              </th>
              <th className="w-[10%] px-2.5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                {t('income.totalPaid', 'Total Paid')}
              </th>
              <th className="w-[11%] px-2.5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                {t('income.colPendingAmount', 'Pending Amount')}
              </th>
              <th className="w-[12%] px-2 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                {t('income.colStatus', 'Status')}
              </th>
              <th className="w-[8%] px-2 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                {t('income.colActions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {records.map((rec) => {
              const meta = getRecordMeta(rec);
              return (
                <tr
                  key={rec.id}
                  className="hover:bg-slate-well/50 transition-colors duration-state-change"
                >
                  {/* 1. Patient Name */}
                  <td className="px-3.5 py-3.5 align-middle min-w-0">
                    <div className="font-semibold text-light-on-surface truncate" title={meta.patientFullName || '—'}>
                      {meta.patientFullName || '—'}
                    </div>
                    {rec.patient?.recordNumber && (
                      <div className="font-mono text-[11px] text-light-on-surface-variant mt-0.5 truncate">
                        Exp: {rec.patient.recordNumber}
                      </div>
                    )}
                  </td>

                  {/* 2. Reference # + Date + Income Type Badge */}
                  <td className="px-3 py-3.5 align-middle min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`font-mono font-semibold text-[12px] whitespace-nowrap ${
                          meta.isInventory ? 'text-stage-emerald-text' : 'text-light-primary'
                        }`}
                      >
                        {meta.refNumber}
                      </span>
                      <span className="text-[11px] text-light-on-surface-variant whitespace-nowrap">
                        • {meta.displayDate}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                      <StageBadge
                        variant={meta.isInventory ? 'emerald' : 'violet'}
                        size="sm"
                        className="whitespace-nowrap"
                      >
                        <AppIcon
                          name={meta.isInventory ? 'inventory_2' : 'calendar_today'}
                          size="xs"
                          className="mr-1"
                        />
                        {meta.isInventory
                          ? t('income.typeInventory', 'Inventory Income')
                          : t('income.typeAppointment', 'Appointment Income')}
                      </StageBadge>
                      {meta.isInventory && meta.productCount > 0 && (
                        <span className="text-[10.5px] text-light-on-surface-variant font-mono whitespace-nowrap">
                          ({t('income.itemsCountLabel', '{{count}} item(s)', {
                            count: meta.productCount,
                          })})
                        </span>
                      )}
                    </div>
                  </td>

                  {/* 3. Doctor */}
                  <td className="px-3 py-3.5 align-middle min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full inline-block shrink-0"
                        style={{ backgroundColor: meta.docColor }}
                      />
                      <span className="font-medium text-light-on-surface truncate" title={meta.docName}>
                        {meta.docName}
                      </span>
                    </div>
                  </td>

                  {/* 4. Grand Total */}
                  <td className="px-2.5 py-3.5 align-middle text-right font-mono text-[13px] font-semibold text-light-on-surface tabular-nums whitespace-nowrap">
                    {fmtMoney(meta.grandTotal)}
                  </td>

                  {/* 5. Total Paid */}
                  <td className="px-2.5 py-3.5 align-middle text-right font-mono text-[13px] font-semibold text-stage-emerald-text tabular-nums whitespace-nowrap">
                    {fmtMoney(meta.paid)}
                  </td>

                  {/* 6. Pending Amount */}
                  <td className="px-2.5 py-3.5 align-middle text-right font-mono text-[13px] tabular-nums whitespace-nowrap">
                    {meta.balDue > 0 ? (
                      <span className="font-bold text-stage-rose-text">
                        {fmtMoney(meta.balDue)}
                      </span>
                    ) : (
                      <span className="font-medium text-stage-emerald-text">{fmtMoney(0)}</span>
                    )}
                  </td>

                  {/* 7. Status */}
                  <td className="px-2 py-3.5 align-middle text-center">
                    <StageBadge
                      variant={meta.statusVariant}
                      size="sm"
                      showDot
                      className="whitespace-nowrap"
                    >
                      {meta.statusLabel}
                    </StageBadge>
                  </td>

                  {/* 8. Actions */}
                  <td className="px-2.5 py-3.5 align-middle text-center">
                    {meta.isScheduled ? (
                      <Tooltip
                        content={t(
                          'income.notStartedTooltip',
                          'Appointment has not started yet. Billing is available once started.',
                        )}
                      >
                        <span className="inline-flex">
                          <ActionWellButton
                            variant="slate"
                            icon="attach_money"
                            label={t('income.statusNotStarted', 'Not Started')}
                            disabled
                            className="opacity-50 cursor-not-allowed pointer-events-none"
                          />
                        </span>
                      </Tooltip>
                    ) : (
                      <Tooltip
                        content={
                          isClinicDoctor
                            ? meta.isInProgressAppointment
                              ? t('income.manageServicesAndInventory', 'Services & Inventory')
                              : t('income.viewIncomeDetails', 'View Details')
                            : t('income.manageIncomeTooltip', 'Manage Income')
                        }
                      >
                        <ActionWellButton
                          variant="blue"
                          icon={
                            isClinicDoctor
                              ? meta.isInProgressAppointment
                                ? 'medical_services'
                                : 'visibility'
                              : 'attach_money'
                          }
                          label={
                            isClinicDoctor
                              ? meta.isInProgressAppointment
                                ? t('income.manageServicesAndInventory', 'Services & Inventory')
                                : t('income.viewIncomeDetails', 'View Details')
                              : t('income.manageIncomeTooltip', 'Manage Income')
                          }
                          onClick={() => navigate(meta.detailUrl)}
                        />
                      </Tooltip>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </DataTableShell>

      {/* Add Inventory Income Modal */}
      <AddInventoryIncomeModal
        isOpen={isAddIncomeModalOpen}
        onClose={() => setIsAddIncomeModalOpen(false)}
        onCreated={handleInventoryIncomeCreated}
        initialDoctors={doctors}
      />

      {/* Low Stock / Out of Stock Alert Modal after Inventory Sale */}
      <ModalShell
        isOpen={lowStockAlerts.length > 0}
        onClose={() => setLowStockAlerts([])}
        title={
          lowStockAlerts.some((a) => a.isOutOfStock)
            ? t('income.outOfStockTitle', 'Product Out of Stock')
            : t('income.minStockAlertTitle', 'Low Stock Alert')
        }
        icon={<AppIcon name="warning" size="md" />}
        iconVariant={lowStockAlerts.some((a) => a.isOutOfStock) ? 'rose' : 'amber'}
        size="md"
        zIndex={1100}
        footer={
          <button
            type="button"
            onClick={() => setLowStockAlerts([])}
            className="ui-btn-primary w-full sm:w-auto min-w-[100px]"
          >
            {t('income.alertUnderstood', 'Understood')}
          </button>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="font-body text-body-sm text-light-on-surface m-0 leading-relaxed">
            {t(
              'income.minStockAlertMsg',
              'Adding this product reduced inventory to or below the configured minimum quantity threshold. Please plan a restock purchase order.',
            )}
          </p>
          <div className="flex flex-col gap-2">
            {lowStockAlerts.map((alertItem, idx) => (
              <div
                key={idx}
                className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border flex justify-between items-center gap-2 text-body-sm"
              >
                <div>
                  <div className="font-bold text-light-on-surface">{alertItem.productName}</div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    {t('income.configuredMinStockLabel', 'Configured Min. Stock')}:{' '}
                    {alertItem.minQuantity}
                  </div>
                </div>
                <div className="text-right">
                  <StageBadge
                    variant={alertItem.isOutOfStock ? 'rose' : 'amber'}
                    size="sm"
                  >
                    {t('income.remainingStockLabel', 'Remaining Stock')}:{' '}
                    {alertItem.remainingStock}
                  </StageBadge>
                </div>
              </div>
            ))}
          </div>
        </div>
      </ModalShell>
    </div>
  );
};
