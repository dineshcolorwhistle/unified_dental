import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { Pagination } from '../../components/common/Pagination';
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
import {
  DollarSign,
  Search,
  Calendar,
  RotateCcw,
  Receipt,
  Plus,
  Package,
  AlertTriangle,
  X,
} from 'lucide-react';

export const ClinicIncomePage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { isClinicDoctor } = useAuth();
  const { error } = useToast();
  const isSpanish = i18n.language?.startsWith('es');

  // Responsive viewport check (< 768px)
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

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

  const fetchDoctors = useCallback(async () => {
    try {
      const res = await api.get('/clinic/appointments/working-hours/doctors');
      const list = res.data?.doctors || (Array.isArray(res.data) ? res.data : []);
      setDoctors(list);
    } catch (err) {
      console.error('Failed to load clinic doctors', err);
    }
  }, []);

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
  }, [page, limit, search, incomeTypeFilter, statusFilter, doctorFilter, dateRange, error]);

  useEffect(() => {
    fetchRecords();
  }, [fetchRecords]);

  // Reset Filters
  const handleResetFilters = () => {
    setSearch('');
    setIncomeTypeFilter('ALL');
    setStatusFilter('ALL');
    setDoctorFilter('ALL');
    setDateRange({ startDate: '', endDate: '', preset: 'all' });
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    search.trim() ||
      incomeTypeFilter !== 'ALL' ||
      statusFilter !== 'ALL' ||
      doctorFilter !== 'ALL' ||
      dateRange.startDate ||
      dateRange.endDate,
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

    const statusBadgeClass = isScheduled
      ? 'badge-secondary'
      : isIncomeInProgress
      ? 'badge-info'
      : isPaid
      ? 'badge-success'
      : isPartial
      ? 'badge-info'
      : 'badge-warning';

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
      statusBadgeClass,
      detailUrl,
      productCount: rec.productLines?.length || 0,
    };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Page Header */}
      <div
        style={{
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
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              backgroundColor: 'rgba(16, 185, 129, 0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#059669',
              flexShrink: 0,
            }}
          >
            <DollarSign size={22} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h1
              className="text-lg sm:text-xl md:text-2xl"
              style={{ fontWeight: 800, color: 'var(--text-heading)', margin: 0 }}
            >
              {t('income.listingTitle', 'Income Records')}
            </h1>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
              {t(
                'income.listingSubtitleUpdated',
                'Comprehensive log of appointment billing and direct inventory income transactions',
              )}
            </p>
          </div>
        </div>

        {!isClinicDoctor && (
          <button
            type="button"
            onClick={() => setIsAddIncomeModalOpen(true)}
            className="btn btn-primary"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              minHeight: '42px',
              padding: '8px 16px',
              fontSize: '13.5px',
              fontWeight: 600,
              backgroundColor: '#059669',
            }}
          >
            <Plus size={16} />
            <span>{t('income.addIncome', 'Add Income')}</span>
          </button>
        )}
      </div>

      {/* Filter Toolbar */}
      <div
        className="card"
        style={{
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: '12px',
            alignItems: 'center',
          }}
        >
          {/* Search Input */}
          <div style={{ position: 'relative' }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="text"
              className="input"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={t(
                'income.searchPlaceholderUpdated',
                'Search patient, ref/appointment #, product, or doctor...',
              )}
              style={{ paddingLeft: '34px', width: '100%', minHeight: '40px', fontSize: '13px' }}
            />
          </div>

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
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={handleResetFilters}
              className="btn btn-secondary btn-sm"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', minHeight: '36px' }}
            >
              <RotateCcw size={13} />
              <span>{t('income.resetFilters', 'Reset Filters')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Income Records List / Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '14px' }}>
            {t('income.loadingRecords', 'Loading income records...')}
          </div>
        ) : records.length === 0 ? (
          <div
            style={{
              padding: '60px 20px',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '12px',
                backgroundColor: 'var(--bg-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
              }}
            >
              <Receipt size={24} />
            </div>
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-heading)', margin: 0 }}>
              {t('income.noRecordsFound', 'No income records found')}
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0, maxWidth: '400px' }}>
              {hasActiveFilters
                ? t('income.noRecordsFilteredHint', 'Try adjusting your search filters to find more results.')
                : t(
                    'income.noRecordsEmptyHint',
                    'Income records are generated automatically from appointments or can be added directly for inventory purchases.',
                  )}
            </p>
          </div>
        ) : isMobile ? (
          /* Mobile Stacked Card View (< 768px) */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '12px' }}>
            {records.map((rec) => {
              const meta = getRecordMeta(rec);
              return (
                <div
                  key={rec.id}
                  style={{
                    padding: '14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-secondary)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  {/* Top Row: Type Badge & Status Badge */}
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
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: 700,
                        backgroundColor: meta.isInventory
                          ? 'rgba(16, 185, 129, 0.12)'
                          : 'rgba(99, 102, 241, 0.12)',
                        color: meta.isInventory ? '#059669' : '#4f46e5',
                        border: meta.isInventory
                          ? '1px solid rgba(16, 185, 129, 0.3)'
                          : '1px solid rgba(99, 102, 241, 0.3)',
                      }}
                    >
                      {meta.isInventory ? <Package size={12} /> : <Calendar size={12} />}
                      <span>
                        {meta.isInventory
                          ? t('income.typeInventory', 'Inventory Income')
                          : t('income.typeAppointment', 'Appointment Income')}
                      </span>
                    </span>

                    <span
                      className={`badge ${meta.statusBadgeClass}`}
                      style={{ fontSize: '11px', padding: '3px 8px', fontWeight: 600 }}
                    >
                      {meta.statusLabel}
                    </span>
                  </div>

                  {/* Patient + Reference + Doctor */}
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-heading)' }}>
                      {meta.patientFullName || '—'}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      <strong style={{ color: meta.isInventory ? '#059669' : 'var(--primary-600)' }}>
                        {meta.refNumber}
                      </strong>
                      {meta.displayDate && ` • ${meta.displayDate}`}
                      {meta.isInventory &&
                        meta.productCount > 0 &&
                        ` • ${t('income.itemsCountLabel', '{{count}} item(s)', { count: meta.productCount })}`}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px', fontSize: '12px' }}>
                      <span
                        style={{
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          backgroundColor: meta.docColor,
                          display: 'inline-block',
                        }}
                      />
                      <span>{meta.docName}</span>
                    </div>
                  </div>

                  {/* Totals Row */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 1fr)',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-color)',
                      fontSize: '12px',
                    }}
                  >
                    <div>
                      <span style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)' }}>
                        {t('income.grandTotal', 'Grand Total')}
                      </span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                        ${meta.grandTotal.toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)' }}>
                        {t('income.totalPaid', 'Total Paid')}
                      </span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--emerald-600)' }}>
                        ${meta.paid.toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted)' }}>
                        {t('income.colPendingAmount', 'Pending Amount')}
                      </span>
                      <span
                        style={{
                          fontFamily: 'monospace',
                          fontWeight: 700,
                          color: meta.balDue > 0 ? 'var(--rose-500)' : 'var(--emerald-600)',
                        }}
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
                      className="btn btn-secondary btn-sm"
                      style={{
                        width: '100%',
                        minHeight: '42px',
                        justifyContent: 'center',
                        opacity: 0.55,
                        cursor: 'not-allowed',
                      }}
                    >
                      <DollarSign size={14} />
                      <span>{t('income.statusNotStarted', 'Not Started')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigate(meta.detailUrl)}
                      className="btn btn-primary btn-sm"
                      style={{
                        width: '100%',
                        minHeight: '42px',
                        justifyContent: 'center',
                        gap: '6px',
                        fontWeight: 600,
                      }}
                    >
                      <DollarSign size={14} />
                      <span>{t('income.manageIncome', 'Manage')}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* Desktop Table View (>= 768px) */
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-color)' }}>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--text-muted)' }}>
                    {t('income.colPatient', 'Patient Name')}
                  </th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--text-muted)' }}>
                    {t('income.colIncomeType', 'Type')}
                  </th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--text-muted)' }}>
                    {t('income.colReference', 'Reference / Appointment #')}
                  </th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--text-muted)' }}>
                    {t('income.colDoctor', 'Doctor')}
                  </th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--text-muted)', textAlign: 'right' }}>
                    {t('income.grandTotal', 'Grand Total')}
                  </th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--text-muted)', textAlign: 'right' }}>
                    {t('income.totalPaid', 'Total Paid')}
                  </th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--text-muted)', textAlign: 'right' }}>
                    {t('income.colPendingAmount', 'Pending Amount')}
                  </th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--text-muted)', textAlign: 'center' }}>
                    {t('income.colStatus', 'Status')}
                  </th>
                  <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--text-muted)', textAlign: 'right' }}>
                    {t('income.colActions', 'Actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {records.map((rec) => {
                  const meta = getRecordMeta(rec);

                  return (
                    <tr
                      key={rec.id}
                      style={{
                        borderBottom: '1px solid var(--border-color)',
                        transition: 'background-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = 'var(--bg-secondary)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = 'transparent';
                      }}
                    >
                      {/* 1. Patient Name */}
                      <td style={{ padding: '14px 16px' }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-heading)' }}>
                          {meta.patientFullName || '—'}
                        </div>
                        {rec.patient?.recordNumber && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            Exp: {rec.patient.recordNumber}
                          </div>
                        )}
                      </td>

                      {/* 2. Income Type Badge */}
                      <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: 700,
                            backgroundColor: meta.isInventory
                              ? 'rgba(16, 185, 129, 0.12)'
                              : 'rgba(99, 102, 241, 0.12)',
                            color: meta.isInventory ? '#059669' : '#4f46e5',
                            border: meta.isInventory
                              ? '1px solid rgba(16, 185, 129, 0.3)'
                              : '1px solid rgba(99, 102, 241, 0.3)',
                          }}
                        >
                          {meta.isInventory ? <Package size={12} /> : <Calendar size={12} />}
                          <span>
                            {meta.isInventory
                              ? t('income.typeInventory', 'Inventory Income')
                              : t('income.typeAppointment', 'Appointment Income')}
                          </span>
                        </span>
                      </td>

                      {/* 3. Reference / Appointment Number + Date */}
                      <td style={{ padding: '14px 16px' }}>
                        <div
                          style={{
                            fontWeight: 600,
                            color: meta.isInventory ? '#059669' : 'var(--primary-600)',
                          }}
                        >
                          {meta.refNumber}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                          {meta.displayDate}
                          {meta.isInventory &&
                            meta.productCount > 0 &&
                            ` • ${t('income.itemsCountLabel', '{{count}} item(s)', { count: meta.productCount })}`}
                        </div>
                      </td>

                      {/* 4. Doctor */}
                      <td style={{ padding: '14px 16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span
                            style={{
                              width: '8px',
                              height: '8px',
                              borderRadius: '50%',
                              backgroundColor: meta.docColor,
                              display: 'inline-block',
                              flexShrink: 0,
                            }}
                          />
                          <span style={{ fontWeight: 500, color: 'var(--text-body)' }}>{meta.docName}</span>
                        </div>
                      </td>

                      {/* 5. Grand Total */}
                      <td style={{ padding: '14px 16px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>
                        ${meta.grandTotal.toFixed(2)}
                      </td>

                      {/* 6. Total Paid */}
                      <td style={{ padding: '14px 16px', textAlign: 'right', fontFamily: 'monospace', color: 'var(--emerald-600)', fontWeight: 600 }}>
                        ${meta.paid.toFixed(2)}
                      </td>

                      {/* 7. Pending Amount */}
                      <td style={{ padding: '14px 16px', textAlign: 'right', fontFamily: 'monospace' }}>
                        {meta.balDue > 0 ? (
                          <span style={{ fontWeight: 700, color: 'var(--rose-500)' }}>
                            ${meta.balDue.toFixed(2)}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--emerald-600)', fontWeight: 500 }}>
                            $0.00
                          </span>
                        )}
                      </td>

                      {/* 8. Status */}
                      <td style={{ padding: '14px 16px', textAlign: 'center' }}>
                        <span
                          className={`badge ${meta.statusBadgeClass}`}
                          style={{ fontSize: '11px', padding: '3px 8px', fontWeight: 600 }}
                        >
                          {meta.statusLabel}
                        </span>
                      </td>

                      {/* 9. Actions */}
                      <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                        {meta.isScheduled ? (
                          <Tooltip
                            content={t(
                              'income.notStartedTooltip',
                              'Appointment has not started yet. Billing is available once started.',
                            )}
                          >
                            <span style={{ display: 'inline-flex' }}>
                              <button
                                type="button"
                                disabled
                                className="btn btn-secondary btn-sm"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  padding: '6px 12px',
                                  fontSize: '12px',
                                  fontWeight: 500,
                                  opacity: 0.5,
                                  cursor: 'not-allowed',
                                  pointerEvents: 'none',
                                  minHeight: '36px',
                                }}
                                aria-label={t('income.statusNotStarted', 'Not Started')}
                              >
                                <DollarSign size={13} />
                                <span>{t('income.statusNotStarted', 'Not Started')}</span>
                              </button>
                            </span>
                          </Tooltip>
                        ) : (
                          <Tooltip content={t('income.manageIncomeTooltip', 'Manage Income')}>
                            <button
                              type="button"
                              onClick={() => navigate(meta.detailUrl)}
                              className="btn btn-primary btn-sm"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '6px 12px',
                                fontSize: '12px',
                                fontWeight: 600,
                                minHeight: '36px',
                              }}
                              aria-label={t('income.manageIncomeTooltip', 'Manage Income')}
                            >
                              <DollarSign size={13} />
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
          </div>
        )}

        {/* Mandatory Pagination (Rule 11) */}
        {totalCount > 0 && (
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={totalCount}
            pageSize={limit}
            pageSizeOptions={[10, 25, 50, 100]}
            onPageChange={(p) => setPage(p)}
            onPageSizeChange={(sz) => {
              setLimit(sz);
              setPage(1);
            }}
          />
        )}
      </div>

      {/* Add Inventory Income Modal */}
      <AddInventoryIncomeModal
        isOpen={isAddIncomeModalOpen}
        onClose={() => setIsAddIncomeModalOpen(false)}
        onCreated={handleInventoryIncomeCreated}
        initialDoctors={doctors}
      />

      {/* Low Stock / Out of Stock Alert Modal after Inventory Sale */}
      {lowStockAlerts.length > 0 && (
        <div className="modal-backdrop" style={{ zIndex: 1100 }}>
          <div className="modal-content" style={{ maxWidth: '480px', width: '95%' }}>
            <div className="modal-header" style={{ borderBottom: '1px solid var(--border-color)' }}>
              <h3
                style={{
                  margin: 0,
                  fontSize: '16px',
                  fontWeight: 700,
                  color: lowStockAlerts.some((a) => a.isOutOfStock) ? '#dc2626' : '#d97706',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <AlertTriangle size={20} />
                <span>
                  {lowStockAlerts.some((a) => a.isOutOfStock)
                    ? t('income.outOfStockTitle', 'Product Out of Stock')
                    : t('income.minStockAlertTitle', 'Low Stock Alert')}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setLowStockAlerts([])}
                className="btn-icon"
                style={{ border: 'none', background: 'none', cursor: 'pointer', minWidth: '36px', minHeight: '36px' }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <p style={{ fontSize: '13px', color: 'var(--text-body)', margin: 0, lineHeight: 1.5 }}>
                {t(
                  'income.minStockAlertMsg',
                  'Adding this product reduced inventory to or below the configured minimum quantity threshold. Please plan a restock purchase order.',
                )}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {lowStockAlerts.map((alertItem, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--bg-secondary)',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '12.5px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--text-heading)' }}>
                        {alertItem.productName}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {t('income.configuredMinStockLabel', 'Configured Min. Stock')}: {alertItem.minQuantity}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div
                        style={{
                          fontWeight: 700,
                          color: alertItem.isOutOfStock ? '#dc2626' : '#d97706',
                        }}
                      >
                        {t('income.remainingStockLabel', 'Remaining Stock')}: {alertItem.remainingStock}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="modal-footer" style={{ padding: '12px 20px', display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setLowStockAlerts([])}
                className="btn btn-primary btn-sm"
                style={{ minHeight: '40px', minWidth: '100px' }}
              >
                {t('income.alertUnderstood', 'Understood')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
