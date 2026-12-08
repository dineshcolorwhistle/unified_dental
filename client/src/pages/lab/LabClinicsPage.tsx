import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import api from '../../services/api';
import {
  labClinicService,
  type LabClinicItem,
  type LabClinicStats,
} from '../../services/labClinicService';
import { SearchableSelect, type SearchableSelectOption } from '../../components/common/SearchableSelect';
import { Tooltip } from '../../components/common/Tooltip';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { formatDate, formatCurrency } from '../../core/utils/dateUtils';
import { getApiErrorMessage } from '../../core/utils/apiError';
import {
  PageHeader,
  KpiStatCard,
  TableFilterBar,
  DataTableShell,
  ModalShell,
  StageBadge,
  IconWell,
  ActionWellButton,
  type StageFilterOption,
} from '../../components/ui';
import {
  Building2,
  Plus,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  Globe,
  Calendar,
  Link2,
  Trash2,
  Eye,
  MapPin,
  Phone,
  Stethoscope,
  Loader2,
} from 'lucide-react';

const COUNTRY_DIALING_CODES: SearchableSelectOption[] = [
  { value: '+52', label: '+52' },
  { value: '+1', label: '+1' },
  { value: '+51', label: '+51' },
  { value: '+34', label: '+34' },
  { value: '+57', label: '+57' },
  { value: '+54', label: '+54' },
  { value: '+56', label: '+56' },
  { value: '+44', label: '+44' },
];

type StatusFilter = 'ALL' | 'CONNECTED' | 'NOT_CONNECTED';

function getDisplayHost(rawUrl: string): string {
  if (!rawUrl) return '—';
  try {
    const withProtocol = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    return new URL(withProtocol).host || rawUrl;
  } catch {
    return rawUrl.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  }
}

function isValidClinicUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.includes('.') &&
      parsed.hostname.split('.').every((part) => part.length > 0)
    );
  } catch {
    return false;
  }
}

export const LabClinicsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();
  const toastRef = React.useRef(toast);
  toastRef.current = toast;

  const currency = user?.activeTenant?.settings?.currency || 'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const fmtMoney = useCallback(
    (val: number | string | null | undefined) => formatCurrency(val, currency, currencyLocale),
    [currency, currencyLocale],
  );

  // List, Filters & Pagination State
  const [clinics, setClinics] = useState<LabClinicItem[]>([]);
  const [stats, setStats] = useState<LabClinicStats>({
    totalClinics: 0,
    connectedCount: 0,
    notConnectedCount: 0,
    totalOrders: 0,
  });
  const [branches, setBranches] = useState<
    Array<{ id: string; name: string; code?: string | null; isDefault?: boolean }>
  >([]);
  const [loading, setLoading] = useState(true);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState('all');

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Expandable rows state
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Modals state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [viewingClinic, setViewingClinic] = useState<LabClinicItem | null>(null);
  const [deletingClinic, setDeletingClinic] = useState<LabClinicItem | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Create Clinic Form State
  const [formData, setFormData] = useState({
    name: '',
    websiteUrl: '',
    address: '',
    phoneCountryCode: '+52',
    phoneNumber: '',
    branchId: '',
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Debounce live search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Reset pagination on filter changes
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter, selectedBranchFilter]);

  // Fetch active Lab branches for Tenant Admin
  useEffect(() => {
    if (!isTenantAdmin) return;
    api
      .get('/branches', { params: { moduleKey: 'LAB' } })
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        const activeLabBranches = list.filter(
          (b: any) => b.moduleKey === 'LAB' && b.status === 'ACTIVE',
        );
        setBranches(activeLabBranches);
      })
      .catch(() => {});
  }, [isTenantAdmin]);

  // Fetch Clinics
  const fetchClinics = useCallback(async () => {
    setLoading(true);
    try {
      const response = await labClinicService.getAll({
        branchId: isTenantAdmin && selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined,
        search: debouncedSearch || undefined,
        status: statusFilter,
        page,
        limit,
      });

      setClinics(response.items || []);
      setTotalItems(response.meta?.total || 0);
      setTotalPages(response.meta?.totalPages || 1);
      if (response.stats) {
        setStats(response.stats);
      }
    } catch (err) {
      toastRef.current.error(getApiErrorMessage(err, t('labClinics.alerts.loadFailed')));
    } finally {
      setLoading(false);
    }
  }, [isTenantAdmin, selectedBranchFilter, debouncedSearch, statusFilter, page, limit, t]);

  useEffect(() => {
    fetchClinics();
  }, [fetchClinics]);

  const branchOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'all', label: t('labClinics.filterAllBranches') },
      ...branches.map((b) => ({
        value: b.id,
        label: `${b.name}${b.code ? ` (${b.code})` : ''}`,
      })),
    ],
    [branches, t],
  );

  const modalBranchOptions: SearchableSelectOption[] = useMemo(
    () =>
      branches.map((b) => ({
        value: b.id,
        label: `${b.name}${b.code ? ` (${b.code})` : ''}`,
      })),
    [branches],
  );

  const stageFilterOptions: StageFilterOption<StatusFilter>[] = useMemo(
    () => [
      { key: 'ALL', label: t('labClinics.tabAllClinics'), count: stats.totalClinics, variant: 'blue' },
      {
        key: 'CONNECTED',
        label: t('labClinics.tabConnected'),
        count: stats.connectedCount,
        variant: 'emerald',
      },
      {
        key: 'NOT_CONNECTED',
        label: t('labClinics.tabNotConnected'),
        count: stats.notConnectedCount,
        variant: 'amber',
      },
    ],
    [t, stats],
  );

  const toggleExpand = (clinicId: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [clinicId]: !prev[clinicId],
    }));
  };

  const handleOpenCreateModal = () => {
    const defaultBranch =
      (selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined) ||
      (!isTenantAdmin &&
      user?.activeBranchId &&
      user.activeBranchId !== 'all' &&
      branches.some((b) => b.id === user.activeBranchId)
        ? user.activeBranchId
        : undefined) ||
      branches.find((b) => b.isDefault)?.id ||
      branches[0]?.id ||
      '';

    setFormData({
      name: '',
      websiteUrl: '',
      address: '',
      phoneCountryCode: '+52',
      phoneNumber: '',
      branchId: defaultBranch,
    });
    setFormErrors({});
    setShowCreateModal(true);
  };

  const validateCreateForm = (): boolean => {
    const errors: Record<string, string> = {};
    if (formData.name.trim().length < 2) {
      errors.name = t('labClinics.createModal.nameRequired');
    }
    if (!formData.websiteUrl.trim()) {
      errors.websiteUrl = t('labClinics.createModal.websiteUrlRequired');
    } else if (!isValidClinicUrl(formData.websiteUrl)) {
      errors.websiteUrl = t('labClinics.createModal.websiteUrlInvalid');
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCreateClinic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateCreateForm()) return;

    const fullPhone = formData.phoneNumber.trim()
      ? `${formData.phoneCountryCode} ${formData.phoneNumber.trim()}`
      : undefined;

    setSubmitting(true);
    try {
      await labClinicService.create({
        name: formData.name.trim(),
        websiteUrl: formData.websiteUrl.trim(),
        address: formData.address.trim() || undefined,
        phone: fullPhone,
        ...(isTenantAdmin && formData.branchId ? { branchId: formData.branchId } : {}),
      });
      toast.success(t('labClinics.alerts.createSuccess', { name: formData.name.trim() }));
      setShowCreateModal(false);
      setPage(1);
      await fetchClinics();
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('labClinics.alerts.createFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConnectPlaceholder = () => {
    toast.info(t('labClinics.connectComingSoon'));
  };

  const handleDeleteClinic = async () => {
    if (!deletingClinic || !isTenantAdmin) return;
    setSubmitting(true);
    try {
      await labClinicService.delete(deletingClinic.id);
      toast.success(t('labClinics.alerts.deleteSuccess'));
      setDeletingClinic(null);
      if (clinics.length === 1 && page > 1) {
        setPage((p) => p - 1);
      } else {
        await fetchClinics();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const renderStatusBadge = (status: LabClinicItem['connectionStatus']) => {
    const isConnected = status === 'CONNECTED';
    return (
      <StageBadge variant={isConnected ? 'emerald' : 'amber'} size="sm" showDot>
        {isConnected ? t('labClinics.statusConnected') : t('labClinics.statusNotConnected')}
      </StageBadge>
    );
  };

  const renderExpandedDoctorsPanel = (clinic: LabClinicItem) => (
    <div className="rounded-xl border border-hairline-border bg-light-surface p-4 flex flex-col gap-3.5">
      <div className="flex items-center gap-2 flex-wrap">
        <Building2 size={16} className="text-sky-500 shrink-0" />
        <span className="text-[14px] font-bold text-light-on-surface">
          {t('labClinics.doctorsAndActivity', { name: clinic.name })}
        </span>
      </div>

      {/* Website & Connection Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-light-surface-container-low border border-hairline-border">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <Globe size={15} className="text-sky-500 shrink-0" />
          <span className="text-[12.5px] font-semibold text-light-on-surface-variant">
            {t('labClinics.clinicWebsiteUrl')}
          </span>
          <a
            href={clinic.websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[13px] font-semibold text-light-primary hover:underline break-all"
          >
            {clinic.websiteUrl}
          </a>
        </div>
        <div>{renderStatusBadge(clinic.connectionStatus)}</div>
      </div>

      {/* Optional Address & Contact Strip */}
      {(clinic.address || clinic.phone) && (
        <div className="flex flex-wrap gap-4 text-[12.5px] text-light-on-surface-variant">
          {clinic.address && (
            <div className="inline-flex items-center gap-1.5">
              <MapPin size={14} className="opacity-70 shrink-0" />
              <span>
                <strong className="text-light-on-surface">{t('labClinics.addressLabel')}:</strong>{' '}
                {clinic.address}
              </span>
            </div>
          )}
          {clinic.phone && (
            <div className="inline-flex items-center gap-1.5">
              <Phone size={14} className="opacity-70 shrink-0" />
              <span>
                <strong className="text-light-on-surface">{t('labClinics.contactLabel')}:</strong>{' '}
                {clinic.phone}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Doctors List / Empty State */}
      {clinic.doctors.length === 0 ? (
        <div className="py-4 px-3 text-center text-[13px] text-light-on-surface-variant">
          {t('labClinics.noDoctorsRegistered')}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {clinic.doctors.map((doc) => (
            <div
              key={doc.id}
              className="p-3 rounded-xl border border-hairline-border bg-light-surface-container-low flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Stethoscope size={14} className="text-light-primary shrink-0" />
                  <span className="text-[13px] font-bold text-light-on-surface truncate">
                    {doc.name}
                  </span>
                </div>
                <StageBadge variant={doc.type === 'INTEGRATED' ? 'blue' : 'violet'} size="sm">
                  {doc.type === 'INTEGRATED'
                    ? t('labClinics.doctorTypeIntegrated')
                    : t('labClinics.doctorTypeLocal')}
                </StageBadge>
              </div>

              {(doc.specialization || doc.email || doc.phone) && (
                <div className="text-[11.5px] text-light-on-surface-variant truncate">
                  {[doc.specialization, doc.email, doc.phone].filter(Boolean).join(' · ')}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-hairline-border text-[11.5px] font-semibold">
                <span className="text-stage-emerald-text">
                  {t('labClinics.doctorOrdersCount', { count: doc.ordersCount })}
                </span>
                <span
                  className={
                    doc.pendingPayment > 0 ? 'text-stage-rose-text' : 'text-stage-emerald-text'
                  }
                >
                  {t('labClinics.doctorPendingPayment', {
                    amount: fmtMoney(doc.pendingPayment),
                  })}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderRowActions = (clinic: LabClinicItem, isMobile = false) => {
    const isConnected = clinic.connectionStatus === 'CONNECTED';

    if (isMobile) {
      return (
        <div className="flex items-center justify-end gap-2 w-full">
          {!isConnected ? (
            <button
              type="button"
              onClick={handleConnectPlaceholder}
              className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl border border-stage-blue-border bg-stage-blue-bg text-stage-blue-text text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer"
            >
              <Link2 size={14} />
              <span>{t('labClinics.connectBtn')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setViewingClinic(clinic)}
              className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl border border-stage-blue-border bg-stage-blue-bg text-stage-blue-text text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer"
            >
              <Eye size={15} />
              <span>{t('labClinics.viewDetails')}</span>
            </button>
          )}
          {isTenantAdmin && (
            <ActionWellButton
              icon={<Trash2 size={15} />}
              label={t('labClinics.deleteClinic')}
              variant="rose"
              onClick={() => setDeletingClinic(clinic)}
              className="!min-h-[42px] !min-w-[42px]"
            />
          )}
        </div>
      );
    }

    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        {!isConnected ? (
          <Tooltip content={t('labClinics.connectTooltip')}>
            <button
              type="button"
              onClick={handleConnectPlaceholder}
              className="min-h-[32px] px-3 py-1 rounded-lg border border-stage-blue-border bg-stage-blue-bg text-stage-blue-text text-[12px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer whitespace-nowrap"
            >
              <Link2 size={13} />
              <span>{t('labClinics.connectBtn')}</span>
            </button>
          </Tooltip>
        ) : (
          <Tooltip content={t('labClinics.viewDetails')}>
            <ActionWellButton
              icon={<Eye size={15} />}
              label={t('labClinics.viewDetails')}
              variant="blue"
              onClick={() => setViewingClinic(clinic)}
            />
          </Tooltip>
        )}

        {isTenantAdmin && (
          <Tooltip content={t('labClinics.deleteClinic')}>
            <ActionWellButton
              icon={<Trash2 size={15} />}
              label={t('labClinics.deleteClinic')}
              variant="rose"
              onClick={() => setDeletingClinic(clinic)}
            />
          </Tooltip>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* ─── Header Row ─────────────────────────────────── */}
      <PageHeader
        title={t('labClinics.pageTitle')}
        subtitle={t('labClinics.pageSubtitle')}
        leadingIcon={<IconWell icon="apartment" variant="blue" size="lg" />}
        onRefresh={fetchClinics}
        refreshing={loading}
        actions={
          <button
            type="button"
            className="ui-btn-primary w-full sm:w-auto"
            onClick={handleOpenCreateModal}
          >
            <Plus size={16} />
            <span>{t('labClinics.addClinic')}</span>
          </button>
        }
      />

      {/* ─── 4 KPI Summary Cards ────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiStatCard
          label={t('labClinics.kpiTotalClinics')}
          value={stats.totalClinics}
          icon="apartment"
          variant="blue"
          onClick={() => setStatusFilter('ALL')}
        />
        <KpiStatCard
          label={t('labClinics.kpiConnected')}
          value={stats.connectedCount}
          icon="check_circle"
          variant="emerald"
          onClick={() => setStatusFilter('CONNECTED')}
        />
        <KpiStatCard
          label={t('labClinics.kpiNotConnected')}
          value={stats.notConnectedCount}
          icon="schedule"
          variant="amber"
          onClick={() => setStatusFilter('NOT_CONNECTED')}
        />
        <KpiStatCard
          label={t('labClinics.kpiTotalOrders')}
          value={stats.totalOrders}
          icon="assignment"
          variant="violet"
        />
      </div>

      {/* ─── Search & Stage Filter Bar ──────────────────── */}
      <TableFilterBar<StatusFilter>
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder={t('labClinics.searchPlaceholder')}
        stageFilters={stageFilterOptions}
        activeStage={statusFilter}
        onStageChange={setStatusFilter}
        dropdownFilters={
          isTenantAdmin && branches.length > 1 ? (
            <div className="w-full sm:w-[240px]">
              <SearchableSelect
                options={branchOptions}
                value={selectedBranchFilter}
                onChange={setSelectedBranchFilter}
                placeholder={t('labClinics.filterAllBranches')}
                icon={<Building2 size={14} />}
              />
            </div>
          ) : undefined
        }
      />

      {/* ─── Clinics List Card (Desktop Table + Mobile Cards + Pagination) ─ */}
      <DataTableShell
        loading={loading}
        isEmpty={!loading && clinics.length === 0}
        emptyState={{
          icon: 'apartment',
          title: t('labClinics.emptyTitle'),
          description: t('labClinics.emptyDesc'),
          action: (
            <button
              type="button"
              className="ui-btn-primary"
              onClick={handleOpenCreateModal}
            >
              <Plus size={16} />
              <span>{t('labClinics.emptyAction')}</span>
            </button>
          ),
        }}
        pagination={
          totalItems > 0
            ? {
                currentPage: page,
                totalPages,
                totalItems,
                pageSize: limit,
                pageSizeOptions: [10, 25, 50, 100],
                onPageChange: (p) => setPage(p),
                onPageSizeChange: (sz) => {
                  setLimit(sz);
                  setPage(1);
                },
              }
            : undefined
        }
        mobileCards={clinics.map((clinic) => {
          const isExpanded = Boolean(expandedIds[clinic.id]);
          const displayDate = clinic.integrationDate || clinic.createdAt;
          return (
            <div
              key={clinic.id}
              className="rounded-xl border border-hairline-border bg-light-surface p-4 flex flex-col gap-3 shadow-bento"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Building2 size={15} className="text-sky-500 shrink-0" />
                    <span className="text-[14.5px] font-bold text-light-on-surface">
                      {clinic.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[12px] text-light-on-surface-variant mt-1">
                    <Globe size={12} className="opacity-65 shrink-0" />
                    <span className="break-all">{getDisplayHost(clinic.websiteUrl)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {renderStatusBadge(clinic.connectionStatus)}
                  <button
                    type="button"
                    onClick={() => toggleExpand(clinic.id)}
                    aria-expanded={isExpanded}
                    aria-label={clinic.name}
                    className="w-10 h-10 rounded-lg border border-hairline-border bg-slate-well text-light-on-surface-variant inline-flex items-center justify-center cursor-pointer"
                  >
                    {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap justify-between gap-2 text-[12px] text-light-on-surface-variant">
                <span>
                  <strong className="text-light-on-surface">{t('labClinics.colBranch')}:</strong>{' '}
                  {clinic.branch?.name || '—'}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar size={12} />
                  {formatDate(displayDate, { format: 'medium' })}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-light-surface-container-low border border-hairline-border">
                <div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    {t('labClinics.colProsthesisTypes')}
                  </div>
                  <div className="text-[14px] font-bold text-light-on-surface tabular-nums">
                    {clinic.prosthesisTypesCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    {t('labClinics.colDoctors')}
                  </div>
                  <div className="text-[14px] font-bold text-light-on-surface tabular-nums">
                    {clinic.doctorsCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    {t('labClinics.colTotalOrders')}
                  </div>
                  <div className="text-[14px] font-bold text-stage-emerald-text tabular-nums">
                    {clinic.totalOrders}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    {t('labClinics.colPendingPayment')}
                  </div>
                  <div
                    className={`text-[14px] font-bold font-mono tabular-nums ${
                      clinic.pendingPayment > 0 ? 'text-stage-rose-text' : 'text-stage-emerald-text'
                    }`}
                  >
                    {fmtMoney(clinic.pendingPayment)}
                  </div>
                </div>
              </div>

              {isExpanded && renderExpandedDoctorsPanel(clinic)}

              <div className="pt-2 border-t border-hairline-border">
                {renderRowActions(clinic, true)}
              </div>
            </div>
          );
        })}
      >
        <div className="overflow-x-auto">
          <table className="ui-data-table w-full min-w-[1040px]">
            <thead>
              <tr>
                <th className="w-[48px]" />
                <th>{t('labClinics.colClinicName')}</th>
                <th>{t('labClinics.colStatus')}</th>
                <th>{t('labClinics.colBranch')}</th>
                <th>{t('labClinics.colIntegrationDate')}</th>
                <th className="text-center">{t('labClinics.colProsthesisTypes')}</th>
                <th className="text-center">{t('labClinics.colDoctors')}</th>
                <th className="text-center">{t('labClinics.colTotalOrders')}</th>
                <th className="text-right">{t('labClinics.colPendingPayment')}</th>
                <th className="text-right">{t('labClinics.colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {clinics.map((clinic) => {
                const isExpanded = Boolean(expandedIds[clinic.id]);
                const displayDate = clinic.integrationDate || clinic.createdAt;
                return (
                  <React.Fragment key={clinic.id}>
                    <tr>
                      <td className="pl-3.5 pr-1.5">
                        <button
                          type="button"
                          onClick={() => toggleExpand(clinic.id)}
                          aria-expanded={isExpanded}
                          aria-label={clinic.name}
                          className="w-8 h-8 rounded-lg border border-hairline-border bg-slate-well text-light-on-surface-variant inline-flex items-center justify-center hover:text-light-on-surface cursor-pointer transition-colors"
                        >
                          {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        </button>
                      </td>

                      <td>
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-2">
                            <Building2 size={14} className="text-sky-500 shrink-0" />
                            <span className="font-bold text-[13.5px] text-light-on-surface">
                              {clinic.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[12px] text-light-on-surface-variant">
                            <Globe size={12} className="opacity-65 shrink-0" />
                            <span>{getDisplayHost(clinic.websiteUrl)}</span>
                          </div>
                        </div>
                      </td>

                      <td>{renderStatusBadge(clinic.connectionStatus)}</td>

                      <td>
                        <span className="font-semibold text-[13px] text-light-on-surface">
                          {clinic.branch?.name || '—'}
                        </span>
                      </td>

                      <td>
                        <div className="inline-flex items-center gap-1.5 text-[12.5px] text-light-on-surface-variant">
                          <Calendar size={13} className="opacity-65 shrink-0" />
                          <span>{formatDate(displayDate, { format: 'medium' })}</span>
                        </div>
                      </td>

                      <td className="text-center">
                        {clinic.prosthesisTypesCount === 0 ? (
                          <StageBadge variant="amber" size="sm" mono>
                            0
                          </StageBadge>
                        ) : (
                          <span className="font-bold text-[13px] text-light-on-surface tabular-nums">
                            {clinic.prosthesisTypesCount}
                          </span>
                        )}
                      </td>

                      <td className="text-center">
                        <span className="font-bold text-[13px] text-light-on-surface tabular-nums">
                          {clinic.doctorsCount}
                        </span>
                      </td>

                      <td className="text-center">
                        <StageBadge variant="emerald" size="sm" mono>
                          {clinic.totalOrders}
                        </StageBadge>
                      </td>

                      <td className="text-right">
                        <StageBadge
                          variant={clinic.pendingPayment > 0 ? 'rose' : 'emerald'}
                          size="sm"
                          mono
                        >
                          {fmtMoney(clinic.pendingPayment)}
                        </StageBadge>
                      </td>

                      <td className="text-right">{renderRowActions(clinic)}</td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-light-surface-container-low/60">
                        <td colSpan={10} className="p-3.5">
                          {renderExpandedDoctorsPanel(clinic)}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </DataTableShell>

      {/* ─── MODAL: ADD NEW CLINIC ───────────────────────── */}
      <ModalShell
        isOpen={showCreateModal}
        onClose={() => !submitting && setShowCreateModal(false)}
        title={t('labClinics.createModal.title')}
        subtitle={t('labClinics.createModal.subtitle')}
        icon="apartment"
        iconVariant="blue"
        size="md"
        zIndex={1100}
        disableClose={submitting}
        footer={
          <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => setShowCreateModal(false)}
              disabled={submitting}
            >
              {t('labClinics.createModal.cancelBtn')}
            </button>
            <button
              type="submit"
              form="create-lab-clinic-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submitting}
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              <span>{t('labClinics.createModal.submitBtn')}</span>
            </button>
          </div>
        }
      >
        <form
          id="create-lab-clinic-form"
          onSubmit={handleCreateClinic}
          noValidate
          className="flex flex-col gap-3.5"
        >
          {/* Clinic Name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labClinics.createModal.nameLabel')}{' '}
              <span className="text-stage-rose-text">*</span>
            </label>
            <input
              type="text"
              autoFocus
              className={`ui-input ${formErrors.name ? '!border-stage-rose-text' : ''}`}
              placeholder={t('labClinics.createModal.namePlaceholder')}
              value={formData.name}
              onChange={(e) => {
                setFormData({ ...formData, name: e.target.value });
                if (formErrors.name) setFormErrors({ ...formErrors, name: '' });
              }}
            />
            {formErrors.name && (
              <span className="text-[12px] text-stage-rose-text">{formErrors.name}</span>
            )}
          </div>

          {/* Clinic Website URL */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labClinics.createModal.websiteUrlLabel')}{' '}
              <span className="text-stage-rose-text">*</span>
            </label>
            <input
              type="url"
              className={`ui-input ${formErrors.websiteUrl ? '!border-stage-rose-text' : ''}`}
              placeholder={t('labClinics.createModal.websiteUrlPlaceholder')}
              value={formData.websiteUrl}
              onChange={(e) => {
                setFormData({ ...formData, websiteUrl: e.target.value });
                if (formErrors.websiteUrl) setFormErrors({ ...formErrors, websiteUrl: '' });
              }}
            />
            {formErrors.websiteUrl && (
              <span className="text-[12px] text-stage-rose-text">{formErrors.websiteUrl}</span>
            )}
          </div>

          {/* Address */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labClinics.createModal.addressLabel')}
            </label>
            <input
              type="text"
              className="ui-input"
              placeholder={t('labClinics.createModal.addressPlaceholder')}
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
            />
          </div>

          {/* Contact Number (+52 default compact 90px SearchableSelect per Rule 6) */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labClinics.createModal.contactNumberLabel')}
            </label>
            <div className="flex gap-2 items-center">
              <div className="w-[90px] shrink-0">
                <SearchableSelect
                  options={COUNTRY_DIALING_CODES}
                  value={formData.phoneCountryCode}
                  onChange={(val) => setFormData({ ...formData, phoneCountryCode: val })}
                />
              </div>
              <input
                type="tel"
                className="ui-input flex-1 min-w-0"
                placeholder={t('labClinics.createModal.contactNumberPlaceholder')}
                value={formData.phoneNumber}
                onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
              />
            </div>
          </div>

          {/* Conditional Branch Selector */}
          {isTenantAdmin && branches.length > 1 && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[12.5px] font-semibold text-light-on-surface">
                {t('labClinics.createModal.branchLabel')}
              </label>
              <SearchableSelect
                options={modalBranchOptions}
                value={formData.branchId}
                onChange={(val) => setFormData({ ...formData, branchId: val })}
                icon={<Building2 size={14} />}
              />
            </div>
          )}
        </form>
      </ModalShell>

      {/* ─── MODAL: VIEW CONNECTED CLINIC DETAILS ────────── */}
      <ModalShell
        isOpen={Boolean(viewingClinic)}
        onClose={() => setViewingClinic(null)}
        title={viewingClinic?.name || ''}
        subtitle={t('labClinics.viewModal.subtitle')}
        icon="apartment"
        iconVariant="blue"
        size="lg"
        zIndex={1100}
        footer={
          <div className="flex w-full justify-end">
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => setViewingClinic(null)}
            >
              {t('labClinics.viewModal.closeBtn')}
            </button>
          </div>
        }
      >
        {viewingClinic && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-light-surface-container-low border border-hairline-border">
              <div>
                <div className="text-[11px] font-bold uppercase text-light-on-surface-variant">
                  {t('labClinics.colStatus')}
                </div>
                <div className="mt-1.5">{renderStatusBadge(viewingClinic.connectionStatus)}</div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-light-on-surface-variant">
                  {t('labClinics.colBranch')}
                </div>
                <div className="text-[13.5px] font-bold text-light-on-surface mt-1.5">
                  {viewingClinic.branch?.name || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-light-on-surface-variant">
                  {t('labClinics.viewModal.integrationDateLabel')}
                </div>
                <div className="text-[13.5px] font-semibold text-light-on-surface mt-1.5">
                  {formatDate(viewingClinic.integrationDate || viewingClinic.createdAt, {
                    format: 'medium',
                  })}
                </div>
              </div>
            </div>

            {renderExpandedDoctorsPanel(viewingClinic)}
          </div>
        )}
      </ModalShell>

      {/* ─── MODAL: DELETE CLINIC (TENANT ADMIN ONLY) ────── */}
      {isTenantAdmin && (
        <DeleteConfirmationModal
          isOpen={Boolean(deletingClinic)}
          onClose={() => !submitting && setDeletingClinic(null)}
          onConfirm={handleDeleteClinic}
          title={t('labClinics.deleteModal.title')}
          entityName={deletingClinic?.name}
          message={t('labClinics.deleteModal.confirm', { name: deletingClinic?.name || '' })}
          warning={t('labClinics.deleteModal.warning')}
          confirmText={t('labClinics.deleteModal.confirmBtn')}
          loading={submitting}
          isBlocked={Boolean(
            deletingClinic && (deletingClinic.doctorsCount > 0 || deletingClinic.totalOrders > 0),
          )}
          blockedMessage={
            deletingClinic
              ? t('labClinics.deleteModal.blockedMessage', { name: deletingClinic.name })
              : undefined
          }
          dependencies={
            deletingClinic
              ? [
                  {
                    label: t('labClinics.deleteModal.doctorsDepLabel'),
                    count: deletingClinic.doctorsCount,
                  },
                  {
                    label: t('labClinics.deleteModal.ordersDepLabel'),
                    count: deletingClinic.totalOrders,
                  },
                ]
              : undefined
          }
        />
      )}
    </div>
  );
};
