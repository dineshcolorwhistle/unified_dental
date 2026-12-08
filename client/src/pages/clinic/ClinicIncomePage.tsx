import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import {
  PageHeader,
  BentoCard,
  IconWell,
  StageBadge,
  DataTableShell,
  ModalShell,
  AppIcon,
} from '../../components/ui';
import type { StageVariant } from '../../components/ui';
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
  CreateInventoryIncomeResponse,
} from '../../services/incomeService';
import api from '../../services/api';

export const ClinicIncomePage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isClinicDoctor, isTenantAdmin } = useAuth();
  const { error } = useToast();

  // List State
  const [records, setRecords] = useState<IncomeRecordSummary[]>([]);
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
    try {
      const res = await api.get('/clinic/appointments/working-hours/doctors', {
        params: isTenantAdmin && branchFilter !== 'ALL' ? { branchId: branchFilter } : undefined,
      });
      const list = res.data?.doctors || (Array.isArray(res.data) ? res.data : []);
      setDoctors(list);
    } catch (err) {
      console.error('Failed to load clinic doctors', err);
    }
  }, [isTenantAdmin, branchFilter]);

  useEffect(() => {
    fetchDoctors();
  }, [fetchDoctors]);

  // Fetch Income Records
  const fetchRecords = useCallback(async () => {
    try {
      setLoading(true);
      const res = await incomeService.getAll({
        page,
        limit,
        search: search.trim() || undefined,
        incomeType: incomeTypeFilter !== 'ALL' ? incomeTypeFilter : undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        doctorId: doctorFilter !== 'ALL' ? doctorFilter : undefined,
        branchId: isTenantAdmin && branchFilter !== 'ALL' ? branchFilter : undefined,
        startDate: dateRange.startDate || undefined,
        endDate: dateRange.endDate || undefined,
      });

      setRecords(res.records || []);
      setTotalCount(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Failed to load income records';
      error(msg);
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [page, limit, search, incomeTypeFilter, statusFilter, doctorFilter, isTenantAdmin, branchFilter, dateRange, error]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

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

  const statusOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ALL', label: t('income.allStatuses', 'All Statuses') },
      { value: 'NOT_STARTED', label: t('income.statusNotStarted', 'Not Started') },
      { value: 'IN_PROGRESS', label: t('income.statusInProgress', 'In Progress') },
      { value: 'PENDING', label: t('income.statusPending', 'Pending') },
      { value: 'PARTIAL', label: t('income.statusPartiallyPaid', 'Partially Paid') },
      { value: 'PAID', label: t('income.statusPaid', 'Paid') },
    ],
    [t],
  );

  const handleInventoryIncomeCreated = (res: CreateInventoryIncomeResponse) => {
    setPage(1);
    fetchRecords();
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

    const detailUrl = isInventory
      ? `/clinic/income/${rec.id}`
      : `/clinic/appointments/${rec.appointmentId}/income`;

    return {
      isInventory,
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
        title={t('income.listingTitle', 'Income Records')}
        subtitle={t(
          'income.listingSubtitleUpdated',
          'Comprehensive log of appointment billing and direct inventory income transactions',
        )}
        leadingIcon={<IconWell icon="payments" variant="emerald" size="lg" />}
        actions={
          !isClinicDoctor ? (
            <button
              type="button"
              onClick={() => setIsAddIncomeModalOpen(true)}
              className="ui-btn-primary w-full sm:w-auto"
            >
              <AppIcon name="add" size="sm" />
              <span>{t('income.addIncome', 'Add Income')}</span>
            </button>
          ) : undefined
        }
      />

      {/* Filter Toolbar */}
      <BentoCard padding="md" radius="xl">
        <div className="flex flex-col gap-3">
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${
              isTenantAdmin ? 'xl:grid-cols-6' : 'xl:grid-cols-5'
            } gap-3 items-center`}
          >
            {/* Search Input */}
            <div className="relative">
              <AppIcon
                name="search"
                size="xs"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant pointer-events-none"
              />
              <input
                type="text"
                className="ui-input !pl-9"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={t(
                  'income.searchPlaceholderUpdated',
                  'Search patient, ref/appointment #, product, or doctor...',
                )}
              />
            </div>

            {isTenantAdmin && (
              <div>
                <SearchableSelect
                  options={branchOptions}
                  value={branchFilter}
                  onChange={(val) => {
                    setBranchFilter(val);
                    setDoctorFilter('ALL');
                    setPage(1);
                  }}
                  placeholder={t('income.selectBranch')}
                  icon={<AppIcon name="apartment" size="xs" />}
                />
              </div>
            )}

            {/* Income Type Filter */}
            <div>
              <SearchableSelect
                options={incomeTypeOptions}
                value={incomeTypeFilter}
                onChange={(val) => {
                  setIncomeTypeFilter(val);
                  setPage(1);
                }}
                placeholder={t('income.incomeTypeFilter', 'Income Type')}
              />
            </div>

            {/* Doctor Filter */}
            <div>
              <SearchableSelect
                options={doctorOptions}
                value={doctorFilter}
                onChange={(val) => {
                  setDoctorFilter(val);
                  setPage(1);
                }}
                placeholder={t('income.doctorFilter', 'Doctor')}
              />
            </div>

            {/* Status Filter */}
            <div>
              <SearchableSelect
                options={statusOptions}
                value={statusFilter}
                onChange={(val) => {
                  setStatusFilter(val);
                  setPage(1);
                }}
                placeholder={t('income.statusFilter', 'Status')}
              />
            </div>

            {/* Date Range Picker */}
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

          {/* Reset Filter Button */}
          {hasActiveFilters && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleResetFilters}
                className="ui-btn-secondary !min-h-[36px] !px-3 !py-1.5 !text-label-md"
              >
                <AppIcon name="restart_alt" size="xs" />
                <span>{t('income.resetFilters', 'Reset Filters')}</span>
              </button>
            </div>
          )}
        </div>
      </BentoCard>

      {/* Income Records List / Table */}
      <DataTableShell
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
            <div key={rec.id} className="p-3.5 flex flex-col gap-2.5 bg-light-surface">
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
                    ${meta.grandTotal.toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] text-light-on-surface-variant">
                    {t('income.totalPaid', 'Total Paid')}
                  </span>
                  <span className="font-mono font-bold text-stage-emerald-text">
                    ${meta.paid.toFixed(2)}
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
                    ${meta.balDue.toFixed(2)}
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
                  <AppIcon name="attach_money" size="xs" />
                  <span>{t('income.manageIncome', 'Manage')}</span>
                </button>
              )}
            </div>
          );
        })}
      >
        <table className="w-full min-w-[920px] border-collapse text-left text-body-sm">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('income.colPatient', 'Patient Name')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('income.colIncomeType', 'Type')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('income.colReference', 'Reference / Appointment #')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('income.colDoctor', 'Doctor')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                {t('income.grandTotal', 'Grand Total')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                {t('income.totalPaid', 'Total Paid')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                {t('income.colPendingAmount', 'Pending Amount')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                {t('income.colStatus', 'Status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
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
                  <td className="px-4 py-3.5 align-middle">
                    <div className="font-semibold text-light-on-surface">
                      {meta.patientFullName || '—'}
                    </div>
                    {rec.patient?.recordNumber && (
                      <div className="font-mono text-[11px] text-light-on-surface-variant mt-0.5">
                        Exp: {rec.patient.recordNumber}
                      </div>
                    )}
                  </td>

                  {/* 2. Income Type Badge */}
                  <td className="px-4 py-3.5 align-middle whitespace-nowrap">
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
                  </td>

                  {/* 3. Reference / Appointment Number + Date */}
                  <td className="px-4 py-3.5 align-middle">
                    <div
                      className={`font-semibold ${
                        meta.isInventory ? 'text-stage-emerald-text' : 'text-light-primary'
                      }`}
                    >
                      {meta.refNumber}
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant mt-0.5">
                      {meta.displayDate}
                      {meta.isInventory &&
                        meta.productCount > 0 &&
                        ` • ${t('income.itemsCountLabel', '{{count}} item(s)', {
                          count: meta.productCount,
                        })}`}
                    </div>
                  </td>

                  {/* 4. Doctor */}
                  <td className="px-4 py-3.5 align-middle">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full inline-block shrink-0"
                        style={{ backgroundColor: meta.docColor }}
                      />
                      <span className="font-medium text-light-on-surface">{meta.docName}</span>
                    </div>
                  </td>

                  {/* 5. Grand Total */}
                  <td className="px-4 py-3.5 align-middle text-right font-mono font-semibold text-light-on-surface">
                    ${meta.grandTotal.toFixed(2)}
                  </td>

                  {/* 6. Total Paid */}
                  <td className="px-4 py-3.5 align-middle text-right font-mono font-semibold text-stage-emerald-text">
                    ${meta.paid.toFixed(2)}
                  </td>

                  {/* 7. Pending Amount */}
                  <td className="px-4 py-3.5 align-middle text-right font-mono">
                    {meta.balDue > 0 ? (
                      <span className="font-bold text-stage-rose-text">
                        ${meta.balDue.toFixed(2)}
                      </span>
                    ) : (
                      <span className="font-medium text-stage-emerald-text">$0.00</span>
                    )}
                  </td>

                  {/* 8. Status */}
                  <td className="px-4 py-3.5 align-middle text-center">
                    <StageBadge variant={meta.statusVariant} size="sm" showDot>
                      {meta.statusLabel}
                    </StageBadge>
                  </td>

                  {/* 9. Actions */}
                  <td className="px-4 py-3.5 align-middle text-right">
                    {meta.isScheduled ? (
                      <Tooltip
                        content={t(
                          'income.notStartedTooltip',
                          'Appointment has not started yet. Billing is available once started.',
                        )}
                      >
                        <span className="inline-flex">
                          <button
                            type="button"
                            disabled
                            className="ui-btn-secondary !min-h-[36px] !px-3 !py-1.5 !text-[12px] opacity-50 cursor-not-allowed pointer-events-none"
                            aria-label={t('income.statusNotStarted', 'Not Started')}
                          >
                            <AppIcon name="attach_money" size="xs" />
                            <span>{t('income.statusNotStarted', 'Not Started')}</span>
                          </button>
                        </span>
                      </Tooltip>
                    ) : (
                      <Tooltip content={t('income.manageIncomeTooltip', 'Manage Income')}>
                        <button
                          type="button"
                          onClick={() => navigate(meta.detailUrl)}
                          className="ui-btn-primary !min-h-[36px] !px-3 !py-1.5 !text-[12px]"
                          aria-label={t('income.manageIncomeTooltip', 'Manage Income')}
                        >
                          <AppIcon name="attach_money" size="xs" />
                          <span>{t('income.manageIncome', 'Manage')}</span>
                        </button>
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
