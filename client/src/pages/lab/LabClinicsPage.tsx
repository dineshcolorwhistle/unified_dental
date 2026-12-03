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
import { Pagination } from '../../components/common/Pagination';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { formatDate, formatCurrency } from '../../core/utils/dateUtils';
import { getApiErrorMessage } from '../../core/utils/apiError';
import {
  Building2,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  ClipboardList,
  ChevronDown,
  ChevronUp,
  Globe,
  Calendar,
  Link2,
  Trash2,
  Eye,
  X,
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
  const [branches, setBranches] = useState<Array<{ id: string; name: string; code?: string | null; isDefault?: boolean }>>([]);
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

  const toggleExpand = (clinicId: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [clinicId]: !prev[clinicId],
    }));
  };

  const handleOpenCreateModal = () => {
    const defaultBranch =
      (selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined) ||
      (user?.activeBranchId && user.activeBranchId !== 'all' && branches.some((b) => b.id === user.activeBranchId)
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
      toast.success(
        t('labClinics.alerts.createSuccess', { name: formData.name.trim() }),
      );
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
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          padding: '4px 10px',
          borderRadius: '9999px',
          fontSize: '12px',
          fontWeight: 700,
          whiteSpace: 'nowrap',
          backgroundColor: isConnected ? 'var(--badge-success-bg)' : 'var(--badge-warning-bg)',
          color: isConnected ? 'var(--badge-success-text)' : 'var(--badge-warning-text)',
        }}
      >
        {isConnected ? <CheckCircle2 size={13} /> : <Clock size={13} />}
        <span>
          {isConnected ? t('labClinics.statusConnected') : t('labClinics.statusNotConnected')}
        </span>
      </span>
    );
  };

  const renderExpandedDoctorsPanel = (clinic: LabClinicItem) => (
    <div
      style={{
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-color)',
        borderRadius: '12px',
        padding: '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
      }}
    >
      {/* Expanded Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <Building2 size={16} style={{ color: 'var(--sky-500)', flexShrink: 0 }} />
        <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)' }}>
          {t('labClinics.doctorsAndActivity', { name: clinic.name })}
        </span>
      </div>

      {/* Website & Connection Status Strip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          padding: '10px 14px',
          borderRadius: '10px',
          backgroundColor: 'var(--bg-surface-muted)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', minWidth: 0 }}>
          <Globe size={15} style={{ color: 'var(--sky-500)', flexShrink: 0 }} />
          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-muted)' }}>
            {t('labClinics.clinicWebsiteUrl')}
          </span>
          <a
            href={clinic.websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              fontSize: '13px',
              fontWeight: 600,
              color: 'var(--sky-500)',
              textDecoration: 'none',
              wordBreak: 'break-all',
            }}
          >
            {clinic.websiteUrl}
          </a>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {renderStatusBadge(clinic.connectionStatus)}
        </div>
      </div>

      {/* Optional Address & Contact Strip */}
      {(clinic.address || clinic.phone) && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '16px',
            fontSize: '12.5px',
            color: 'var(--text-muted)',
          }}
        >
          {clinic.address && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <MapPin size={14} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
              <span>
                <strong>{t('labClinics.addressLabel')}:</strong> {clinic.address}
              </span>
            </div>
          )}
          {clinic.phone && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Phone size={14} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
              <span>
                <strong>{t('labClinics.contactLabel')}:</strong> {clinic.phone}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Doctors List / Empty State */}
      {clinic.doctors.length === 0 ? (
        <div
          style={{
            padding: '18px 12px',
            textAlign: 'center',
            fontSize: '13px',
            color: 'var(--text-muted)',
          }}
        >
          {t('labClinics.noDoctorsRegistered')}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))', gap: '10px' }}>
          {clinic.doctors.map((doc) => (
            <div
              key={doc.id}
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <Stethoscope size={14} style={{ color: 'var(--primary-600)', flexShrink: 0 }} />
                  <span
                    style={{
                      fontSize: '13px',
                      fontWeight: 700,
                      color: 'var(--text-heading)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {doc.name}
                  </span>
                </div>
                <span
                  className={`badge ${doc.type === 'INTEGRATED' ? 'badge-info' : 'badge-primary'}`}
                  style={{ fontSize: '10.5px', padding: '2px 7px' }}
                >
                  {doc.type === 'INTEGRATED'
                    ? t('labClinics.doctorTypeIntegrated')
                    : t('labClinics.doctorTypeLocal')}
                </span>
              </div>

              {(doc.specialization || doc.email || doc.phone) && (
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                  {[doc.specialization, doc.email, doc.phone].filter(Boolean).join(' · ')}
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  paddingTop: '6px',
                  borderTop: '1px solid var(--border-subtle)',
                  fontSize: '11.5px',
                  fontWeight: 600,
                }}
              >
                <span style={{ color: 'var(--badge-success-text)' }}>
                  {t('labClinics.doctorOrdersCount', { count: doc.ordersCount })}
                </span>
                <span
                  style={{
                    color:
                      doc.pendingPayment > 0
                        ? 'var(--badge-danger-text)'
                        : 'var(--badge-success-text)',
                  }}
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
    const btnMinHeight = isMobile ? '42px' : '32px';

    return (
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          width: isMobile ? '100%' : 'auto',
          justifyContent: isMobile ? 'flex-end' : 'flex-end',
        }}
      >
        {!isConnected ? (
          <Tooltip content={t('labClinics.connectTooltip')}>
            <button
              type="button"
              onClick={handleConnectPlaceholder}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                minHeight: btnMinHeight,
                padding: isMobile ? '8px 14px' : '5px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(2, 132, 199, 0.35)',
                backgroundColor: 'var(--badge-info-bg)',
                color: 'var(--badge-info-text)',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer',
                flex: isMobile ? 1 : undefined,
                whiteSpace: 'nowrap',
              }}
            >
              <Link2 size={14} />
              <span>{t('labClinics.connectBtn')}</span>
            </button>
          </Tooltip>
        ) : (
          <Tooltip content={t('labClinics.viewDetails')}>
            <button
              type="button"
              onClick={() => setViewingClinic(clinic)}
              aria-label={t('labClinics.viewDetails')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                minWidth: btnMinHeight,
                minHeight: btnMinHeight,
                padding: isMobile ? '8px 14px' : '0 8px',
                borderRadius: '8px',
                border: '1px solid rgba(2, 132, 199, 0.25)',
                backgroundColor: 'var(--badge-info-bg)',
                color: 'var(--badge-info-text)',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer',
                flex: isMobile ? 1 : undefined,
              }}
            >
              <Eye size={15} />
              {isMobile && <span>{t('labClinics.viewDetails')}</span>}
            </button>
          </Tooltip>
        )}

        {isTenantAdmin && (
          <Tooltip content={t('labClinics.deleteClinic')}>
            <button
              type="button"
              onClick={() => setDeletingClinic(clinic)}
              aria-label={t('labClinics.deleteClinic')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: btnMinHeight,
                minHeight: btnMinHeight,
                padding: '0 8px',
                borderRadius: '8px',
                border: '1px solid rgba(244, 63, 94, 0.25)',
                backgroundColor: 'var(--badge-danger-bg)',
                color: 'var(--badge-danger-text)',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <Trash2 size={15} />
            </button>
          </Tooltip>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', overflowX: 'hidden' }}>
      {/* ─── Header Row ─────────────────────────────────── */}
      <div className="lab-clinics-header">
        <div>
          <h1 className="lab-clinics-title">{t('labClinics.pageTitle')}</h1>
          <p className="lab-clinics-subtitle">{t('labClinics.pageSubtitle')}</p>
        </div>

        <button
          type="button"
          className="btn btn-primary lab-clinics-add-btn"
          onClick={handleOpenCreateModal}
        >
          <Plus size={16} />
          <span>{t('labClinics.addClinic')}</span>
        </button>
      </div>

      {/* ─── 4 KPI Summary Cards ────────────────────────── */}
      <div className="lab-clinics-kpi-grid">
        <div
          className="card"
          style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '14px' }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '11px',
              backgroundColor: 'var(--badge-info-bg)',
              color: 'var(--badge-info-text)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Building2 size={21} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-heading)', lineHeight: 1.15 }}>
              {stats.totalClinics}
            </div>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginTop: '3px' }}>
              {t('labClinics.kpiTotalClinics')}
            </div>
          </div>
        </div>

        <div
          className="card"
          style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '14px' }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '11px',
              backgroundColor: 'var(--badge-success-bg)',
              color: 'var(--badge-success-text)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <CheckCircle2 size={21} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-heading)', lineHeight: 1.15 }}>
              {stats.connectedCount}
            </div>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginTop: '3px' }}>
              {t('labClinics.kpiConnected')}
            </div>
          </div>
        </div>

        <div
          className="card"
          style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '14px' }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '11px',
              backgroundColor: 'var(--badge-warning-bg)',
              color: 'var(--badge-warning-text)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Clock size={21} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-heading)', lineHeight: 1.15 }}>
              {stats.notConnectedCount}
            </div>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginTop: '3px' }}>
              {t('labClinics.kpiNotConnected')}
            </div>
          </div>
        </div>

        <div
          className="card"
          style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '14px' }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '11px',
              backgroundColor: 'var(--badge-info-bg)',
              color: 'var(--badge-info-text)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <ClipboardList size={21} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-heading)', lineHeight: 1.15 }}>
              {stats.totalOrders}
            </div>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginTop: '3px' }}>
              {t('labClinics.kpiTotalOrders')}
            </div>
          </div>
        </div>
      </div>

      {/* ─── Search & Status Filter Pills Card ──────────── */}
      <div className="card lab-clinics-filter-card">
        <div className="lab-clinics-search-row">
          <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: '380px', minWidth: 0 }}>
            <Search
              size={16}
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
              className="form-input"
              placeholder={t('labClinics.searchPlaceholder')}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              style={{
                paddingLeft: '36px',
                paddingRight: searchInput ? '34px' : '12px',
                minHeight: '40px',
                width: '100%',
              }}
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label={t('common.close')}
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '4px',
                  display: 'flex',
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {isTenantAdmin && branches.length > 1 && (
            <div style={{ width: '240px', maxWidth: '100%' }}>
              <SearchableSelect
                options={branchOptions}
                value={selectedBranchFilter}
                onChange={setSelectedBranchFilter}
                placeholder={t('labClinics.filterAllBranches')}
                icon={<Building2 size={14} />}
              />
            </div>
          )}
        </div>

        <div className="lab-clinics-pills-row">
          <button
            type="button"
            className={`lab-clinics-pill-btn ${statusFilter === 'ALL' ? 'is-active' : ''}`}
            onClick={() => setStatusFilter('ALL')}
          >
            <span>{t('labClinics.tabAllClinics')}</span>
            <span className="lab-clinics-pill-count">{stats.totalClinics}</span>
          </button>

          <button
            type="button"
            className={`lab-clinics-pill-btn ${statusFilter === 'CONNECTED' ? 'is-active' : ''}`}
            onClick={() => setStatusFilter('CONNECTED')}
          >
            <CheckCircle2
              size={14}
              style={{
                color: statusFilter === 'CONNECTED' ? '#ffffff' : 'var(--emerald-500)',
              }}
            />
            <span>{t('labClinics.tabConnected')}</span>
            <span className="lab-clinics-pill-count">{stats.connectedCount}</span>
          </button>

          <button
            type="button"
            className={`lab-clinics-pill-btn ${statusFilter === 'NOT_CONNECTED' ? 'is-active' : ''}`}
            onClick={() => setStatusFilter('NOT_CONNECTED')}
          >
            <Clock
              size={14}
              style={{
                color: statusFilter === 'NOT_CONNECTED' ? '#ffffff' : 'var(--amber-500)',
              }}
            />
            <span>{t('labClinics.tabNotConnected')}</span>
            <span className="lab-clinics-pill-count">{stats.notConnectedCount}</span>
          </button>
        </div>
      </div>

      {/* ─── Clinics List Card (Desktop Table + Mobile Cards + Pagination) ─ */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div
            style={{
              padding: '56px 24px',
              textAlign: 'center',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
            }}
          >
            <Loader2 size={20} className="animate-spin" />
            <span>{t('common.loading')}</span>
          </div>
        ) : clinics.length === 0 ? (
          <div style={{ padding: '56px 24px', textAlign: 'center' }}>
            <div
              style={{
                width: '52px',
                height: '52px',
                borderRadius: '14px',
                backgroundColor: 'var(--bg-surface-muted)',
                border: '1px solid var(--border-color)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
                marginBottom: '12px',
              }}
            >
              <Building2 size={24} />
            </div>
            <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-heading)', margin: '0 0 6px' }}>
              {t('labClinics.emptyTitle')}
            </h3>
            <p style={{ fontSize: '13.5px', color: 'var(--text-muted)', margin: '0 auto 18px', maxWidth: '460px' }}>
              {t('labClinics.emptyDesc')}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleOpenCreateModal}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minHeight: '42px' }}
            >
              <Plus size={16} />
              <span>{t('labClinics.emptyAction')}</span>
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="lab-clinics-desktop-table">
              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="table" style={{ width: '100%', minWidth: '1040px' }}>
                  <thead>
                    <tr>
                      <th style={{ width: '48px' }} />
                      <th>{t('labClinics.colClinicName')}</th>
                      <th>{t('labClinics.colStatus')}</th>
                      <th>{t('labClinics.colBranch')}</th>
                      <th>{t('labClinics.colIntegrationDate')}</th>
                      <th style={{ textAlign: 'center' }}>{t('labClinics.colProsthesisTypes')}</th>
                      <th style={{ textAlign: 'center' }}>{t('labClinics.colDoctors')}</th>
                      <th style={{ textAlign: 'center' }}>{t('labClinics.colTotalOrders')}</th>
                      <th style={{ textAlign: 'right' }}>{t('labClinics.colPendingPayment')}</th>
                      <th style={{ textAlign: 'right' }}>{t('labClinics.colActions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clinics.map((clinic) => {
                      const isExpanded = Boolean(expandedIds[clinic.id]);
                      const displayDate = clinic.integrationDate || clinic.createdAt;
                      return (
                        <React.Fragment key={clinic.id}>
                          <tr className="table-row-hover">
                            <td style={{ paddingLeft: '14px', paddingRight: '6px' }}>
                              <button
                                type="button"
                                onClick={() => toggleExpand(clinic.id)}
                                aria-expanded={isExpanded}
                                aria-label={clinic.name}
                                style={{
                                  width: '32px',
                                  height: '32px',
                                  borderRadius: '8px',
                                  border: '1px solid var(--border-color)',
                                  backgroundColor: 'var(--bg-surface-muted)',
                                  color: 'var(--text-muted)',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer',
                                }}
                              >
                                {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                              </button>
                            </td>

                            <td>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                                  <Building2 size={14} style={{ color: 'var(--sky-500)', flexShrink: 0 }} />
                                  <span style={{ fontWeight: 700, fontSize: '13.5px', color: 'var(--text-heading)' }}>
                                    {clinic.name}
                                  </span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px', color: 'var(--text-muted)' }}>
                                  <Globe size={12} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
                                  <span>{getDisplayHost(clinic.websiteUrl)}</span>
                                </div>
                              </div>
                            </td>

                            <td>{renderStatusBadge(clinic.connectionStatus)}</td>

                            <td>
                              <span style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-heading)' }}>
                                {clinic.branch?.name || '—'}
                              </span>
                            </td>

                            <td>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', color: 'var(--text-muted)' }}>
                                <Calendar size={13} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
                                <span>{formatDate(displayDate, { format: 'medium' })}</span>
                              </div>
                            </td>

                            <td style={{ textAlign: 'center' }}>
                              {clinic.prosthesisTypesCount === 0 ? (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    minWidth: '24px',
                                    height: '24px',
                                    padding: '0 8px',
                                    borderRadius: '9999px',
                                    backgroundColor: 'var(--badge-warning-bg)',
                                    color: 'var(--badge-warning-text)',
                                    fontSize: '12px',
                                    fontWeight: 700,
                                  }}
                                >
                                  0
                                </span>
                              ) : (
                                <span style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-heading)' }}>
                                  {clinic.prosthesisTypesCount}
                                </span>
                              )}
                            </td>

                            <td style={{ textAlign: 'center' }}>
                              <span style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-heading)' }}>
                                {clinic.doctorsCount}
                              </span>
                            </td>

                            <td style={{ textAlign: 'center' }}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  minWidth: '24px',
                                  height: '24px',
                                  padding: '0 8px',
                                  borderRadius: '9999px',
                                  backgroundColor: 'var(--badge-success-bg)',
                                  color: 'var(--badge-success-text)',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                }}
                              >
                                {clinic.totalOrders}
                              </span>
                            </td>

                            <td style={{ textAlign: 'right' }}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  padding: '4px 10px',
                                  borderRadius: '9999px',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  backgroundColor:
                                    clinic.pendingPayment > 0
                                      ? 'var(--badge-danger-bg)'
                                      : 'var(--badge-success-bg)',
                                  color:
                                    clinic.pendingPayment > 0
                                      ? 'var(--badge-danger-text)'
                                      : 'var(--badge-success-text)',
                                }}
                              >
                                {fmtMoney(clinic.pendingPayment)}
                              </span>
                            </td>

                            <td style={{ textAlign: 'right' }}>{renderRowActions(clinic)}</td>
                          </tr>

                          {isExpanded && (
                            <tr style={{ backgroundColor: 'var(--bg-surface-muted)' }}>
                              <td colSpan={10} style={{ padding: '14px 18px' }}>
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
            </div>

            {/* Mobile Stacked Cards */}
            <div className="lab-clinics-mobile-cards">
              {clinics.map((clinic) => {
                const isExpanded = Boolean(expandedIds[clinic.id]);
                const displayDate = clinic.integrationDate || clinic.createdAt;
                return (
                  <div
                    key={clinic.id}
                    style={{
                      border: '1px solid var(--border-color)',
                      borderRadius: '12px',
                      backgroundColor: 'var(--bg-surface)',
                      padding: '14px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap' }}>
                          <Building2 size={15} style={{ color: 'var(--sky-500)', flexShrink: 0 }} />
                          <span style={{ fontSize: '14.5px', fontWeight: 700, color: 'var(--text-heading)' }}>
                            {clinic.name}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                          <Globe size={12} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
                          <span style={{ wordBreak: 'break-all' }}>{getDisplayHost(clinic.websiteUrl)}</span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                        {renderStatusBadge(clinic.connectionStatus)}
                        <button
                          type="button"
                          onClick={() => toggleExpand(clinic.id)}
                          aria-expanded={isExpanded}
                          aria-label={clinic.name}
                          style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '8px',
                            border: '1px solid var(--border-color)',
                            backgroundColor: 'var(--bg-surface-muted)',
                            color: 'var(--text-muted)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
                      <span>
                        <strong>{t('labClinics.colBranch')}:</strong> {clinic.branch?.name || '—'}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Calendar size={12} />
                        {formatDate(displayDate, { format: 'medium' })}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                        gap: '8px',
                        padding: '10px',
                        borderRadius: '10px',
                        backgroundColor: 'var(--bg-surface-muted)',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {t('labClinics.colProsthesisTypes')}
                        </div>
                        <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)' }}>
                          {clinic.prosthesisTypesCount}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {t('labClinics.colDoctors')}
                        </div>
                        <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)' }}>
                          {clinic.doctorsCount}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {t('labClinics.colTotalOrders')}
                        </div>
                        <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--badge-success-text)' }}>
                          {clinic.totalOrders}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {t('labClinics.colPendingPayment')}
                        </div>
                        <div
                          style={{
                            fontSize: '14px',
                            fontWeight: 700,
                            color:
                              clinic.pendingPayment > 0
                                ? 'var(--badge-danger-text)'
                                : 'var(--badge-success-text)',
                          }}
                        >
                          {fmtMoney(clinic.pendingPayment)}
                        </div>
                      </div>
                    </div>

                    {isExpanded && renderExpandedDoctorsPanel(clinic)}

                    <div style={{ paddingTop: '4px', borderTop: '1px solid var(--border-subtle)' }}>
                      {renderRowActions(clinic, true)}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Mandatory Pagination (Rule 11 — always rendered whenever totalItems > 0) */}
        {!loading && totalItems > 0 && (
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={totalItems}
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

      {/* ─── MODAL: ADD NEW CLINIC ───────────────────────── */}
      {showCreateModal && (
        <div
          className="modal-overlay"
          style={{ zIndex: 1100 }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) {
              setShowCreateModal(false);
            }
          }}
        >
          <div className="modal-content lab-clinics-modal-dialog" role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-heading)', margin: '0 0 4px' }}>
                  {t('labClinics.createModal.title')}
                </h3>
                <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: 0 }}>
                  {t('labClinics.createModal.subtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !submitting && setShowCreateModal(false)}
                aria-label={t('common.close')}
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateClinic} noValidate>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {/* Clinic Name */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    {t('labClinics.createModal.nameLabel')}{' '}
                    <span style={{ color: 'var(--rose-500)' }}>*</span>
                  </label>
                  <input
                    type="text"
                    autoFocus
                    className="form-input"
                    style={{ minHeight: '42px' }}
                    placeholder={t('labClinics.createModal.namePlaceholder')}
                    value={formData.name}
                    onChange={(e) => {
                      setFormData({ ...formData, name: e.target.value });
                      if (formErrors.name) setFormErrors({ ...formErrors, name: '' });
                    }}
                  />
                  {formErrors.name && (
                    <span style={{ fontSize: '12px', color: 'var(--rose-500)', marginTop: '4px', display: 'block' }}>
                      {formErrors.name}
                    </span>
                  )}
                </div>

                {/* Clinic Website URL */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    {t('labClinics.createModal.websiteUrlLabel')}{' '}
                    <span style={{ color: 'var(--rose-500)' }}>*</span>
                  </label>
                  <input
                    type="url"
                    className="form-input"
                    style={{ minHeight: '42px' }}
                    placeholder={t('labClinics.createModal.websiteUrlPlaceholder')}
                    value={formData.websiteUrl}
                    onChange={(e) => {
                      setFormData({ ...formData, websiteUrl: e.target.value });
                      if (formErrors.websiteUrl) setFormErrors({ ...formErrors, websiteUrl: '' });
                    }}
                  />
                  {formErrors.websiteUrl && (
                    <span style={{ fontSize: '12px', color: 'var(--rose-500)', marginTop: '4px', display: 'block' }}>
                      {formErrors.websiteUrl}
                    </span>
                  )}
                </div>

                {/* Address */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">{t('labClinics.createModal.addressLabel')}</label>
                  <input
                    type="text"
                    className="form-input"
                    style={{ minHeight: '42px' }}
                    placeholder={t('labClinics.createModal.addressPlaceholder')}
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  />
                </div>

                {/* Contact Number (+52 default compact 90px SearchableSelect per Rule 6) */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">
                    {t('labClinics.createModal.contactNumberLabel')}
                  </label>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <div style={{ width: '90px', flexShrink: 0 }}>
                      <SearchableSelect
                        options={COUNTRY_DIALING_CODES}
                        value={formData.phoneCountryCode}
                        onChange={(val) =>
                          setFormData({ ...formData, phoneCountryCode: val })
                        }
                        triggerStyle={{ minHeight: '42px' }}
                      />
                    </div>
                    <input
                      type="tel"
                      className="form-input"
                      style={{ flex: 1, minHeight: '42px' }}
                      placeholder={t('labClinics.createModal.contactNumberPlaceholder')}
                      value={formData.phoneNumber}
                      onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
                    />
                  </div>
                </div>

                {/* Conditional Branch Selector (Tenant Admin with multiple active Lab branches) */}
                {isTenantAdmin && branches.length > 1 && (
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">{t('labClinics.createModal.branchLabel')}</label>
                    <SearchableSelect
                      options={modalBranchOptions}
                      value={formData.branchId}
                      onChange={(val) => setFormData({ ...formData, branchId: val })}
                      icon={<Building2 size={14} />}
                      triggerStyle={{ minHeight: '42px' }}
                    />
                  </div>
                )}
              </div>

              <div className="modal-footer lab-clinics-modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowCreateModal(false)}
                  disabled={submitting}
                  style={{ minHeight: '40px' }}
                >
                  {t('labClinics.createModal.cancelBtn')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={submitting}
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', minHeight: '40px' }}
                >
                  {submitting ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
                  <span>{t('labClinics.createModal.submitBtn')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: VIEW CONNECTED CLINIC DETAILS ────────── */}
      {viewingClinic && (
        <div
          className="modal-overlay"
          style={{ zIndex: 1100 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setViewingClinic(null);
            }
          }}
        >
          <div className="modal-content" style={{ maxWidth: '640px', width: '95vw' }} role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-heading)', margin: '0 0 4px' }}>
                  {viewingClinic.name}
                </h3>
                <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: 0 }}>
                  {t('labClinics.viewModal.subtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingClinic(null)}
                aria-label={t('common.close')}
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '12px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--bg-surface-muted)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    {t('labClinics.colStatus')}
                  </div>
                  <div style={{ marginTop: '4px' }}>{renderStatusBadge(viewingClinic.connectionStatus)}</div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    {t('labClinics.colBranch')}
                  </div>
                  <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-heading)', marginTop: '6px' }}>
                    {viewingClinic.branch?.name || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    {t('labClinics.viewModal.integrationDateLabel')}
                  </div>
                  <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-heading)', marginTop: '6px' }}>
                    {formatDate(viewingClinic.integrationDate || viewingClinic.createdAt, { format: 'medium' })}
                  </div>
                </div>
              </div>

              {renderExpandedDoctorsPanel(viewingClinic)}
            </div>

            <div className="modal-footer lab-clinics-modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setViewingClinic(null)}
                style={{ minHeight: '40px' }}
              >
                {t('labClinics.viewModal.closeBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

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
