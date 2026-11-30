import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { Tooltip } from '../../components/common/Tooltip';
import { Pagination } from '../../components/common/Pagination';
import { formatDate } from '../../core/utils/dateUtils';
import {
  UserCog,
  Plus,
  Search,
  Building2,
  Mail,
  Phone,
  CheckCircle2,
  AlertTriangle,
  Send,
  Trash2,
  Edit2,
  X,
  Clock,
  Users,
  Star,
  UserX,
  UserCheck,
  Filter,
} from 'lucide-react';
import {
  TechnicianDeactivateModal,
  TechnicianDeactivationCheckResult,
} from '../../components/lab/TechnicianDeactivateModal';

interface LabTechnicianRecord {
  id: string;
  email: string;
  name: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  status: 'ACTIVE' | 'INVITED' | 'INACTIVE';
  isDefaultTechnician?: boolean;
  avatarUrl?: string;
  createdAt: string;
  branch: {
    id: string;
    name: string;
    code?: string;
    defaultTechnicianId?: string | null;
  } | null;
  roles: string[];
}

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

export const LabUsersTechniciansPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const isLabAdmin = Boolean(
    !isTenantAdmin &&
      user?.roles?.some((r) => {
        const lower = r.toLowerCase();
        return lower === 'lab admin' || lower === 'lab-admin';
      }),
  );

  const [technicians, setTechnicians] = useState<LabTechnicianRecord[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal States
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingTechnician, setEditingTechnician] = useState<LabTechnicianRecord | null>(null);
  const [deletingTechnician, setDeletingTechnician] = useState<LabTechnicianRecord | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [settingDefaultId, setSettingDefaultId] = useState<string | null>(null);
  const [reactivatingId, setReactivatingId] = useState<string | null>(null);

  // Deactivation Pre-Flight Modal State
  const [deactivatingTech, setDeactivatingTech] = useState<LabTechnicianRecord | null>(null);
  const [deactivationChecking, setDeactivationChecking] = useState(false);
  const [deactivationCheckError, setDeactivationCheckError] = useState<string | null>(null);
  const [deactivationCheckResult, setDeactivationCheckResult] =
    useState<TechnicianDeactivationCheckResult | null>(null);
  const [pendingDeactivationPayload, setPendingDeactivationPayload] = useState<Record<string, any> | null>(
    null,
  );

  // Create Form State
  const [createFormData, setCreateFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phoneCountryCode: '+52',
    phoneNumber: '',
    isDefaultTechnician: false,
  });

  // Edit Form State
  const [editFormData, setEditFormData] = useState({
    firstName: '',
    lastName: '',
    phoneCountryCode: '+52',
    phoneNumber: '',
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
    isDefaultTechnician: false,
  });

  const canManageTechnicians = Boolean(isLabAdmin || isTenantAdmin || user?.isSuperAdmin);

  const parsePhone = (rawPhone?: string) => {
    if (!rawPhone) return { code: '+52', number: '' };
    const match = rawPhone.match(/^(\+\d{1,4})\s*(.*)$/);
    if (match) {
      return { code: match[1], number: match[2] };
    }
    return { code: '+52', number: rawPhone };
  };

  // Load Technicians Data (includeInactive=true for technician management directory)
  const loadData = async () => {
    try {
      setLoading(true);
      const params: any = {
        includeInactive: 'true',
      };
      if (isTenantAdmin && selectedBranchFilter !== 'all') {
        params.branchId = selectedBranchFilter;
      }

      const [techRes, branchesRes] = await Promise.allSettled([
        api.get('/lab/users/technicians', { params }),
        isTenantAdmin ? api.get('/branches', { params: { moduleKey: 'LAB' } }) : Promise.resolve({ data: [] }),
      ]);

      if (techRes.status === 'fulfilled') {
        setTechnicians(techRes.value.data || []);
      }
      if (branchesRes.status === 'fulfilled') {
        setBranches(branchesRes.value.data || []);
      }
    } catch (e) {
      console.error('Failed to load lab technicians:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.activeTenant?.id, selectedBranchFilter]);

  const branchFilterOptions: SearchableSelectOption[] = useMemo(() => {
    return [
      { value: 'all', label: t('labTechnicians.allBranches') },
      ...branches.map((b) => ({
        value: b.id,
        label: `${b.name} ${b.code ? `(${b.code})` : ''}`,
      })),
    ];
  }, [branches, t]);

  const statusFilterOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ALL', label: t('labTechnicians.filters.allStatuses') },
      { value: 'ACTIVE', label: t('common.statusActive') },
      { value: 'INACTIVE', label: t('common.statusInactive') },
    ],
    [t],
  );

  // Filtered & Paginated Technicians
  const filteredTechnicians = useMemo(() => {
    return technicians.filter((tech) => {
      const matchesBranch =
        !isTenantAdmin ||
        selectedBranchFilter === 'all' ||
        tech.branch?.id === selectedBranchFilter;
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && tech.status === 'ACTIVE') ||
        (statusFilter === 'INACTIVE' && tech.status === 'INACTIVE');
      const q = search.toLowerCase().trim();
      const matchesSearch =
        !q ||
        tech.name.toLowerCase().includes(q) ||
        tech.email.toLowerCase().includes(q) ||
        (tech.phone && tech.phone.toLowerCase().includes(q)) ||
        (tech.branch?.name && tech.branch.name.toLowerCase().includes(q));

      return matchesBranch && matchesStatus && matchesSearch;
    });
  }, [technicians, selectedBranchFilter, statusFilter, search, isTenantAdmin]);

  const totalPages = Math.max(1, Math.ceil(filteredTechnicians.length / pageSize));
  const paginatedTechnicians = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTechnicians.slice(start, start + pageSize);
  }, [filteredTechnicians, currentPage, pageSize]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedBranchFilter, statusFilter]);

  const activeCount = technicians.filter((t) => t.status === 'ACTIVE').length;
  const isFirstTechnicianForBranch = activeCount === 0;

  // Handle Create Technician (Lab Admin only)
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createFormData.firstName.trim() || !createFormData.lastName.trim() || !createFormData.email.trim()) {
      toast.warning(t('labTechnicians.alerts.createValidation'));
      return;
    }

    try {
      setSubmitting(true);
      await api.post('/lab/users/technicians', {
        firstName: createFormData.firstName.trim(),
        lastName: createFormData.lastName.trim(),
        email: createFormData.email.trim(),
        phoneCountryCode: createFormData.phoneCountryCode,
        phoneNumber: createFormData.phoneNumber.trim() || undefined,
        isDefaultTechnician: isFirstTechnicianForBranch ? true : createFormData.isDefaultTechnician,
      });

      toast.success(
        t('labTechnicians.alerts.createSuccess', {
          name: `${createFormData.firstName.trim()} ${createFormData.lastName.trim()}`,
        }),
      );

      setShowCreateModal(false);
      setCreateFormData({
        firstName: '',
        lastName: '',
        email: '',
        phoneCountryCode: '+52',
        phoneNumber: '',
        isDefaultTechnician: false,
      });
      loadData();
    } catch (err: any) {
      const errMsg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('labTechnicians.alerts.createFailed');
      toast.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  // Open Edit Modal
  const handleOpenEditModal = (tech: LabTechnicianRecord) => {
    const parsed = parsePhone(tech.phone);
    const parts = (tech.name || '').trim().split(' ');
    const first = tech.firstName || parts[0] || '';
    const last = tech.lastName || parts.slice(1).join(' ') || '';

    setEditingTechnician(tech);
    setEditFormData({
      firstName: first,
      lastName: last,
      phoneCountryCode: parsed.code,
      phoneNumber: parsed.number,
      status: tech.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      isDefaultTechnician: Boolean(tech.isDefaultTechnician),
    });
  };

  // Initiate Deactivation Check Flow (used by row button & Edit modal transition to INACTIVE)
  const handleInitiateDeactivation = async (
    tech: LabTechnicianRecord,
    profilePayload?: Record<string, any>,
  ) => {
    setDeactivatingTech(tech);
    setDeactivationChecking(true);
    setDeactivationCheckError(null);
    setDeactivationCheckResult(null);
    setPendingDeactivationPayload(profilePayload || null);

    try {
      const res = await api.get(`/lab/users/technicians/${tech.id}/deactivation-check`);
      setDeactivationCheckResult(res.data);
    } catch (err: any) {
      const errMsg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('labTechnicians.alerts.deactivationCheckFailed');
      setDeactivationCheckError(errMsg);
    } finally {
      setDeactivationChecking(false);
    }
  };

  const handleConfirmDeactivation = async () => {
    if (!deactivatingTech) return;
    try {
      setSubmitting(true);
      const res = await api.patch(`/lab/users/technicians/${deactivatingTech.id}`, {
        ...(pendingDeactivationPayload || {}),
        status: 'INACTIVE',
      });

      const transferredSteps = res.data?.reassignedStepCount ?? 0;
      const replacementName =
        res.data?.replacementTechnician?.name ||
        deactivationCheckResult?.replacementTechnician?.name ||
        '';

      toast.success(
        transferredSteps > 0 && replacementName
          ? t('labTechnicians.alerts.deactivateTransferSuccess', {
              name: deactivatingTech.name,
              count: transferredSteps,
              replacement: replacementName,
            })
          : t('labTechnicians.alerts.deactivateSuccess', { name: deactivatingTech.name }),
      );

      setDeactivatingTech(null);
      setDeactivationCheckResult(null);
      setPendingDeactivationPayload(null);
      setEditingTechnician(null);
      loadData();
    } catch (err: any) {
      const errMsg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('labTechnicians.alerts.updateFailed');
      toast.error(errMsg);
      // Re-run check if concurrent active WO started before confirm
      try {
        const fresh = await api.get(`/lab/users/technicians/${deactivatingTech.id}/deactivation-check`);
        setDeactivationCheckResult(fresh.data);
      } catch {
        // Ignore fallback refresh failure
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Reactivate inactive technician
  const handleReactivateTechnician = async (tech: LabTechnicianRecord) => {
    try {
      setReactivatingId(tech.id);
      await api.patch(`/lab/users/technicians/${tech.id}`, { status: 'ACTIVE' });
      toast.success(t('labTechnicians.alerts.reactivateSuccess', { name: tech.name }));
      loadData();
    } catch (err: any) {
      const errMsg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('labTechnicians.alerts.updateFailed');
      toast.error(errMsg);
    } finally {
      setReactivatingId(null);
    }
  };

  // Set Technician as Branch Default
  const handleSetDefault = async (tech: LabTechnicianRecord) => {
    try {
      setSettingDefaultId(tech.id);
      await api.patch(`/lab/users/technicians/${tech.id}/set-default`);
      toast.success(
        t('labTechnicians.alerts.setDefaultSuccess', {
          name: tech.name,
          branch: tech.branch?.name || '',
        }),
      );
      loadData();
    } catch (err: any) {
      const errMsg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('labTechnicians.alerts.setDefaultFailed');
      toast.error(errMsg);
    } finally {
      setSettingDefaultId(null);
    }
  };

  // Submit Edit Technician
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTechnician) return;

    const basePayload: Record<string, any> = {
      firstName: editFormData.firstName.trim() || undefined,
      lastName: editFormData.lastName.trim() || undefined,
      phoneCountryCode: editFormData.phoneCountryCode,
      phoneNumber: editFormData.phoneNumber.trim(),
    };

    // Route deactivation transitions through the pre-flight validation & confirmation modal
    if (editFormData.status === 'INACTIVE' && editingTechnician.status !== 'INACTIVE') {
      await handleInitiateDeactivation(editingTechnician, basePayload);
      return;
    }

    try {
      setSubmitting(true);
      await api.patch(`/lab/users/technicians/${editingTechnician.id}`, {
        ...basePayload,
        status: editFormData.status,
        ...(editFormData.status === 'ACTIVE' &&
        editFormData.isDefaultTechnician &&
        !editingTechnician.isDefaultTechnician
          ? { isDefaultTechnician: true }
          : {}),
      });

      toast.success(t('labTechnicians.alerts.updateSuccess'));
      setEditingTechnician(null);
      loadData();
    } catch (err: any) {
      const errMsg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('labTechnicians.alerts.updateFailed');
      toast.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  // Resend Invite Email
  const handleResendInvite = async (tech: LabTechnicianRecord) => {
    try {
      setResendingId(tech.id);
      await api.post(`/lab/users/technicians/${tech.id}/resend-invite`);
      toast.success(t('labTechnicians.alerts.resendSuccess', { email: tech.email }));
    } catch (err: any) {
      const errMsg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('labTechnicians.alerts.resendFailed');
      toast.error(errMsg);
    } finally {
      setResendingId(null);
    }
  };

  // Delete Technician (Tenant Admin only)
  const handleDeleteConfirm = async () => {
    if (!deletingTechnician) return;
    try {
      setSubmitting(true);
      await api.delete(`/lab/users/technicians/${deletingTechnician.id}`);
      toast.success(t('labTechnicians.alerts.deleteSuccess'));
      setDeletingTechnician(null);
      loadData();
    } catch (err: any) {
      const errMsg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('labTechnicians.alerts.deleteFailed');
      toast.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const defaultTechnicians = technicians.filter((t) => t.isDefaultTechnician && t.status === 'ACTIVE');
  const singleBranchSelected = isLabAdmin || selectedBranchFilter !== 'all';
  const defaultTechnicianDisplay = singleBranchSelected
    ? defaultTechnicians[0]?.name || t('labTechnicians.stats.noneAssigned')
    : defaultTechnicians.length === 1
    ? defaultTechnicians[0].name
    : defaultTechnicians.length > 1
    ? t('labTechnicians.stats.multipleAssigned', { count: defaultTechnicians.length })
    : t('labTechnicians.stats.noneAssigned');

  const isEditingDefaultTech = Boolean(editingTechnician?.isDefaultTechnician);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header Section */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                backgroundColor: 'var(--badge-primary-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--primary-600)',
                flexShrink: 0,
              }}
            >
              <UserCog size={20} />
            </div>
            <h1 style={{ fontSize: 'clamp(20px, 2.5vw, 24px)', fontWeight: 800, color: 'var(--text-heading)', margin: 0 }}>
              {t('labTechnicians.pageTitle')}
            </h1>
          </div>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)', margin: 0 }}>
            {t('labTechnicians.pageDesc')}
          </p>
        </div>

        {/* Action Button: Lab Admin can create technician */}
        {isLabAdmin && (
          <button
            onClick={() => setShowCreateModal(true)}
            className="btn btn-primary tech-touch-btn"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 18px',
              fontWeight: 700,
              fontSize: '13px',
              borderRadius: '9px',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <Plus size={16} />
            <span>{t('labTechnicians.createBtn')}</span>
          </button>
        )}
      </div>

      {/* Metric Cards Summary */}
      <div className="tech-stats-grid">
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '16px 20px' }}>
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              backgroundColor: 'var(--badge-primary-bg)',
              color: 'var(--primary-600)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Users size={20} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {t('labTechnicians.stats.totalTechnicians')}
            </div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-main)', marginTop: '2px' }}>
              {loading ? '...' : technicians.length}
            </div>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '16px 20px' }}>
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              backgroundColor: 'var(--badge-success-bg)',
              color: 'var(--emerald-500)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <CheckCircle2 size={20} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {t('labTechnicians.stats.activeTechnicians')}
            </div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-main)', marginTop: '2px' }}>
              {loading ? '...' : activeCount}
            </div>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '16px 20px' }}>
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              backgroundColor: 'var(--badge-warning-bg)',
              color: 'var(--amber-600, #d97706)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Star size={20} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {t('labTechnicians.stats.defaultTechnician')}
            </div>
            <div
              style={{
                fontSize: '14px',
                fontWeight: 700,
                color: 'var(--text-main)',
                marginTop: '4px',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
              title={defaultTechnicianDisplay}
            >
              {loading ? '...' : defaultTechnicianDisplay}
            </div>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '16px 20px' }}>
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              backgroundColor: 'var(--badge-info-bg)',
              color: 'var(--sky-500)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Building2 size={20} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {t('labTechnicians.stats.branchScope')}
            </div>
            <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)', marginTop: '4px' }}>
              {isLabAdmin ? user?.availableBranches?.[0]?.name || 'Current Branch' : t('labTechnicians.allBranches')}
            </div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="card tech-filter-bar" style={{ padding: '16px' }}>
        <div className="tech-filter-search">
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-subtle)',
            }}
          />
          <input
            type="text"
            className="input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('labTechnicians.searchPlaceholder')}
            style={{ paddingLeft: '36px', width: '100%', height: '42px', fontSize: '13px' }}
          />
        </div>

        {/* Status Filter */}
        <div className="tech-filter-select" style={{ width: '185px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Filter size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <SearchableSelect
              options={statusFilterOptions}
              value={statusFilter}
              onChange={(val) => setStatusFilter((val as 'ALL' | 'ACTIVE' | 'INACTIVE') || 'ALL')}
              placeholder={t('labTechnicians.filters.allStatuses')}
            />
          </div>
        </div>

        {/* Tenant Admin gets Branch Filter dropdown */}
        {isTenantAdmin && branches.length > 0 && (
          <div className="tech-filter-select" style={{ width: '220px' }}>
            <SearchableSelect
              options={branchFilterOptions}
              value={selectedBranchFilter}
              onChange={(val) => setSelectedBranchFilter(val)}
              placeholder={t('labTechnicians.filterBranch')}
            />
          </div>
        )}
      </div>

      {/* Technicians Data Table (Desktop) & Stacked Cards (Mobile) */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {/* Desktop Table View */}
        <div className="table-responsive tech-desktop-table">
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'auto' }}>
            <thead>
              <tr style={{ backgroundColor: 'var(--table-th-bg)', borderBottom: '1px solid var(--border-color)' }}>
                <th style={{ padding: '10px 12px', fontSize: '11.5px', fontWeight: 700, textAlign: 'left', color: 'var(--table-th-text)' }}>
                  {t('labTechnicians.table.technician')}
                </th>
                {isTenantAdmin && (
                  <th style={{ padding: '10px 12px', fontSize: '11.5px', fontWeight: 700, textAlign: 'left', color: 'var(--table-th-text)' }}>
                    {t('labTechnicians.table.branch')}
                  </th>
                )}
                <th style={{ padding: '10px 12px', fontSize: '11.5px', fontWeight: 700, textAlign: 'left', color: 'var(--table-th-text)' }}>
                  {t('labTechnicians.table.contact')}
                </th>
                <th style={{ padding: '10px 12px', fontSize: '11.5px', fontWeight: 700, textAlign: 'left', color: 'var(--table-th-text)' }}>
                  {t('labTechnicians.table.status')}
                </th>
                <th style={{ padding: '10px 12px', fontSize: '11.5px', fontWeight: 700, textAlign: 'left', color: 'var(--table-th-text)' }}>
                  {t('labTechnicians.table.created')}
                </th>
                <th style={{ padding: '10px 12px', fontSize: '11.5px', fontWeight: 700, textAlign: 'right', color: 'var(--table-th-text)' }}>
                  {t('labTechnicians.table.actions')}
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={isTenantAdmin ? 6 : 5} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <div style={{ fontSize: '13px', fontWeight: 500 }}>{t('common.loading')}</div>
                  </td>
                </tr>
              ) : paginatedTechnicians.length === 0 ? (
                <tr>
                  <td colSpan={isTenantAdmin ? 6 : 5} style={{ padding: '50px 20px', textAlign: 'center' }}>
                    <div
                      style={{
                        width: '52px',
                        height: '52px',
                        borderRadius: '12px',
                        backgroundColor: 'var(--bg-surface-hover)',
                        color: 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        margin: '0 auto 12px',
                      }}
                    >
                      <UserCog size={26} />
                    </div>
                    <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '4px' }}>
                      {t('labTechnicians.table.noTechniciansTitle')}
                    </div>
                    <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '0 auto 16px', maxWidth: '400px' }}>
                      {t('labTechnicians.table.noTechniciansDesc')}
                    </p>
                    {isLabAdmin && (
                      <button
                        onClick={() => setShowCreateModal(true)}
                        className="btn btn-secondary btn-sm tech-touch-btn"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                      >
                        <Plus size={14} />
                        <span>{t('labTechnicians.table.createFirstBtn')}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                paginatedTechnicians.map((tech) => {
                  const initials = tech.name
                    ? tech.name
                        .split(' ')
                        .filter(Boolean)
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join('')
                        .toUpperCase()
                    : 'LT';

                  const sameBranchOtherActiveCount = technicians.filter(
                    (other) =>
                      other.id !== tech.id &&
                      other.branch?.id === tech.branch?.id &&
                      other.status === 'ACTIVE',
                  ).length;
                  const isDeleteBlockedByDefault = Boolean(
                    tech.isDefaultTechnician && sameBranchOtherActiveCount > 0,
                  );

                  return (
                    <tr
                      key={tech.id}
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        transition: 'background-color 0.15s ease',
                        opacity: tech.status === 'INACTIVE' ? 0.72 : 1,
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--table-row-hover)')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      {/* Technician Identity */}
                      <td style={{ padding: '10px 12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div
                            style={{
                              width: '38px',
                              height: '38px',
                              borderRadius: '10px',
                              backgroundColor: tech.isDefaultTechnician
                                ? 'var(--badge-warning-bg)'
                                : 'var(--badge-primary-bg)',
                              color: tech.isDefaultTechnician
                                ? 'var(--amber-600, #d97706)'
                                : 'var(--primary-600)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              fontSize: '13px',
                              flexShrink: 0,
                            }}
                          >
                            {initials}
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)' }}>
                                {tech.name}
                              </span>
                              {tech.isDefaultTechnician && (
                                <span
                                  className="badge badge-warning"
                                  style={{
                                    fontSize: '10.5px',
                                    padding: '2px 7px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                  }}
                                >
                                  <Star size={10} fill="currentColor" />
                                  {t('labTechnicians.defaultBadge')}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                              <Mail size={12} /> {tech.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Branch Scope */}
                      {isTenantAdmin && (
                        <td style={{ padding: '10px 12px' }}>
                          {tech.branch ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Building2 size={14} style={{ color: 'var(--primary-600)', flexShrink: 0 }} />
                              <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
                                {tech.branch.name}
                              </span>
                              {tech.branch.code && (
                                <span className="badge badge-info" style={{ fontSize: '10px', padding: '1px 5px' }}>
                                  {tech.branch.code}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>—</span>
                          )}
                        </td>
                      )}

                      {/* Contact Info */}
                      <td style={{ padding: '10px 12px' }}>
                        {tech.phone ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--text-main)' }}>
                            <Phone size={13} style={{ color: 'var(--text-muted)' }} />
                            <span>{tech.phone}</span>
                          </div>
                        ) : (
                          <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>—</span>
                        )}
                      </td>

                      {/* Status */}
                      <td style={{ padding: '10px 12px' }}>
                        {tech.status === 'ACTIVE' ? (
                          <span className="badge badge-success" style={{ fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <CheckCircle2 size={11} />
                            {t('common.statusActive')}
                          </span>
                        ) : tech.status === 'INVITED' ? (
                          <span className="badge badge-warning" style={{ fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Clock size={11} />
                            {t('labTechnicians.statusInvited')}
                          </span>
                        ) : (
                          <span className="badge badge-danger" style={{ fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <AlertTriangle size={11} />
                            {t('common.statusInactive')}
                          </span>
                        )}
                      </td>

                      {/* Joined Date */}
                      <td style={{ padding: '10px 12px', fontSize: '12px', color: 'var(--text-muted)' }}>
                        {formatDate(tech.createdAt)}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px' }}>
                          {/* Set as Branch Default */}
                          {canManageTechnicians && tech.status === 'ACTIVE' && !tech.isDefaultTechnician && (
                            <Tooltip content={t('labTechnicians.table.setDefaultTooltip')}>
                              <button
                                onClick={() => handleSetDefault(tech)}
                                disabled={settingDefaultId === tech.id}
                                className="btn btn-icon btn-sm tech-touch-btn"
                                aria-label={t('labTechnicians.table.setDefaultTooltip')}
                                style={{
                                  width: '40px',
                                  height: '40px',
                                  borderRadius: '8px',
                                  backgroundColor: 'var(--badge-warning-bg)',
                                  color: 'var(--amber-600, #d97706)',
                                  border: 'none',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: settingDefaultId === tech.id ? 'not-allowed' : 'pointer',
                                  opacity: settingDefaultId === tech.id ? 0.6 : 1,
                                }}
                              >
                                <Star size={15} />
                              </button>
                            </Tooltip>
                          )}

                          {/* Edit */}
                          {canManageTechnicians && (
                            <Tooltip content={t('labTechnicians.table.editTooltip')}>
                              <button
                                onClick={() => handleOpenEditModal(tech)}
                                className="btn btn-icon btn-sm tech-touch-btn"
                                aria-label={t('labTechnicians.table.editTooltip')}
                                style={{
                                  width: '40px',
                                  height: '40px',
                                  borderRadius: '8px',
                                  backgroundColor: 'var(--bg-surface-hover)',
                                  color: 'var(--text-main)',
                                  border: 'none',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer',
                                }}
                              >
                                <Edit2 size={15} />
                              </button>
                            </Tooltip>
                          )}

                          {/* Deactivate / Reactivate */}
                          {canManageTechnicians &&
                            (tech.status === 'INACTIVE' ? (
                              <Tooltip content={t('labTechnicians.table.reactivateTooltip')}>
                                <button
                                  onClick={() => handleReactivateTechnician(tech)}
                                  disabled={reactivatingId === tech.id}
                                  className="btn btn-icon btn-sm tech-touch-btn"
                                  aria-label={t('labTechnicians.table.reactivateTooltip')}
                                  style={{
                                    width: '40px',
                                    height: '40px',
                                    borderRadius: '8px',
                                    backgroundColor: 'var(--badge-success-bg)',
                                    color: 'var(--emerald-500)',
                                    border: 'none',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: reactivatingId === tech.id ? 'not-allowed' : 'pointer',
                                    opacity: reactivatingId === tech.id ? 0.6 : 1,
                                  }}
                                >
                                  <UserCheck size={15} />
                                </button>
                              </Tooltip>
                            ) : (
                              <Tooltip
                                content={
                                  tech.isDefaultTechnician
                                    ? t('labTechnicians.table.defaultTechCannotDeactivate')
                                    : t('labTechnicians.table.deactivateTooltip')
                                }
                              >
                                <button
                                  onClick={() => handleInitiateDeactivation(tech)}
                                  className="btn btn-icon btn-sm tech-touch-btn"
                                  aria-label={t('labTechnicians.table.deactivateTooltip')}
                                  style={{
                                    width: '40px',
                                    height: '40px',
                                    borderRadius: '8px',
                                    backgroundColor: tech.isDefaultTechnician
                                      ? 'var(--bg-surface-hover)'
                                      : 'var(--badge-warning-bg)',
                                    color: tech.isDefaultTechnician
                                      ? 'var(--text-subtle)'
                                      : 'var(--amber-600, #d97706)',
                                    border: 'none',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <UserX size={15} />
                                </button>
                              </Tooltip>
                            ))}

                          {/* Lab Admin can resend invitation email (active/invited only) */}
                          {isLabAdmin && (
                            <Tooltip content={t('labTechnicians.table.resendTooltip')}>
                              <button
                                onClick={() => handleResendInvite(tech)}
                                disabled={resendingId === tech.id || tech.status === 'INACTIVE'}
                                className="btn btn-icon btn-sm tech-touch-btn"
                                aria-label={t('labTechnicians.table.resendTooltip')}
                                style={{
                                  width: '40px',
                                  height: '40px',
                                  borderRadius: '8px',
                                  backgroundColor: 'var(--bg-surface-hover)',
                                  color: 'var(--primary-600)',
                                  border: 'none',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor:
                                    resendingId === tech.id || tech.status === 'INACTIVE'
                                      ? 'not-allowed'
                                      : 'pointer',
                                  opacity: resendingId === tech.id || tech.status === 'INACTIVE' ? 0.45 : 1,
                                }}
                              >
                                <Send size={15} />
                              </button>
                            </Tooltip>
                          )}

                          {/* Tenant Admin only can delete (disabled when default & other active techs exist) */}
                          {isTenantAdmin && (
                            <Tooltip
                              content={
                                isDeleteBlockedByDefault
                                  ? t('labTechnicians.table.defaultDeleteBlockedTooltip')
                                  : t('labTechnicians.table.deleteTooltip')
                              }
                            >
                              <button
                                onClick={() => !isDeleteBlockedByDefault && setDeletingTechnician(tech)}
                                disabled={isDeleteBlockedByDefault}
                                className="btn btn-icon btn-sm tech-touch-btn"
                                aria-label={t('labTechnicians.table.deleteTooltip')}
                                style={{
                                  width: '40px',
                                  height: '40px',
                                  borderRadius: '8px',
                                  backgroundColor: isDeleteBlockedByDefault
                                    ? 'var(--bg-surface-hover)'
                                    : 'var(--badge-danger-bg)',
                                  color: isDeleteBlockedByDefault ? 'var(--text-subtle)' : 'var(--rose-600)',
                                  border: 'none',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: isDeleteBlockedByDefault ? 'not-allowed' : 'pointer',
                                  opacity: isDeleteBlockedByDefault ? 0.5 : 1,
                                }}
                              >
                                <Trash2 size={15} />
                              </button>
                            </Tooltip>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Stacked Card View (< 768px) */}
        <div className="tech-mobile-cards">
          {loading ? (
            <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
              {t('common.loading')}
            </div>
          ) : paginatedTechnicians.length === 0 ? (
            <div style={{ padding: '36px 16px', textAlign: 'center' }}>
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bg-surface-hover)',
                  color: 'var(--text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 12px',
                }}
              >
                <UserCog size={24} />
              </div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '4px' }}>
                {t('labTechnicians.table.noTechniciansTitle')}
              </div>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '0 auto 14px' }}>
                {t('labTechnicians.table.noTechniciansDesc')}
              </p>
              {isLabAdmin && (
                <button
                  onClick={() => setShowCreateModal(true)}
                  className="btn btn-secondary btn-sm tech-touch-btn"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Plus size={14} />
                  <span>{t('labTechnicians.table.createFirstBtn')}</span>
                </button>
              )}
            </div>
          ) : (
            paginatedTechnicians.map((tech) => {
              const initials = tech.name
                ? tech.name
                    .split(' ')
                    .filter(Boolean)
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()
                : 'LT';
              const sameBranchOtherActiveCount = technicians.filter(
                (other) =>
                  other.id !== tech.id &&
                  other.branch?.id === tech.branch?.id &&
                  other.status === 'ACTIVE',
              ).length;
              const isDeleteBlockedByDefault = Boolean(
                tech.isDefaultTechnician && sameBranchOtherActiveCount > 0,
              );

              return (
                <div
                  key={tech.id}
                  style={{
                    padding: '14px',
                    borderRadius: '12px',
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-surface)',
                    opacity: tech.status === 'INACTIVE' ? 0.78 : 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <div
                        style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '10px',
                          backgroundColor: tech.isDefaultTechnician
                            ? 'var(--badge-warning-bg)'
                            : 'var(--badge-primary-bg)',
                          color: tech.isDefaultTechnician
                            ? 'var(--amber-600, #d97706)'
                            : 'var(--primary-600)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: '13px',
                          flexShrink: 0,
                        }}
                      >
                        {initials}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)' }}>
                            {tech.name}
                          </span>
                          {tech.isDefaultTechnician && (
                            <span
                              className="badge badge-warning"
                              style={{ fontSize: '10.5px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                            >
                              <Star size={10} fill="currentColor" />
                              {t('labTechnicians.defaultBadge')}
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            fontSize: '12px',
                            color: 'var(--text-muted)',
                            overflowWrap: 'anywhere',
                            marginTop: '2px',
                          }}
                        >
                          {tech.email}
                        </div>
                      </div>
                    </div>

                    {tech.status === 'ACTIVE' ? (
                      <span className="badge badge-success" style={{ fontSize: '11px', flexShrink: 0 }}>
                        {t('common.statusActive')}
                      </span>
                    ) : tech.status === 'INVITED' ? (
                      <span className="badge badge-warning" style={{ fontSize: '11px', flexShrink: 0 }}>
                        {t('labTechnicians.statusInvited')}
                      </span>
                    ) : (
                      <span className="badge badge-danger" style={{ fontSize: '11px', flexShrink: 0 }}>
                        {t('common.statusInactive')}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', fontSize: '12px', color: 'var(--text-muted)' }}>
                    {isTenantAdmin && tech.branch && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Building2 size={12} /> {tech.branch.name}
                      </span>
                    )}
                    {tech.phone && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Phone size={12} /> {tech.phone}
                      </span>
                    )}
                    <span>{formatDate(tech.createdAt)}</span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '8px',
                      paddingTop: '8px',
                      borderTop: '1px solid var(--border-subtle)',
                    }}
                  >
                    {canManageTechnicians && tech.status === 'ACTIVE' && !tech.isDefaultTechnician && (
                      <button
                        type="button"
                        onClick={() => handleSetDefault(tech)}
                        disabled={settingDefaultId === tech.id}
                        className="btn btn-sm tech-touch-btn"
                        style={{
                          flex: '1 1 auto',
                          backgroundColor: 'var(--badge-warning-bg)',
                          color: 'var(--amber-600, #d97706)',
                          border: 'none',
                          borderRadius: '8px',
                          fontSize: '12px',
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '5px',
                        }}
                      >
                        <Star size={13} />
                        <span>{t('labTechnicians.table.setDefaultShort')}</span>
                      </button>
                    )}

                    {canManageTechnicians && (
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(tech)}
                        className="btn btn-sm tech-touch-btn"
                        style={{
                          flex: '1 1 auto',
                          backgroundColor: 'var(--bg-surface-hover)',
                          color: 'var(--text-main)',
                          border: 'none',
                          borderRadius: '8px',
                          fontSize: '12px',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '5px',
                        }}
                      >
                        <Edit2 size={13} />
                        <span>{t('labTechnicians.table.editShort')}</span>
                      </button>
                    )}

                    {canManageTechnicians &&
                      (tech.status === 'INACTIVE' ? (
                        <button
                          type="button"
                          onClick={() => handleReactivateTechnician(tech)}
                          disabled={reactivatingId === tech.id}
                          className="btn btn-sm tech-touch-btn"
                          style={{
                            flex: '1 1 auto',
                            backgroundColor: 'var(--badge-success-bg)',
                            color: 'var(--emerald-500)',
                            border: 'none',
                            borderRadius: '8px',
                            fontSize: '12px',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '5px',
                          }}
                        >
                          <UserCheck size={13} />
                          <span>{t('labTechnicians.table.reactivateShort')}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleInitiateDeactivation(tech)}
                          className="btn btn-sm tech-touch-btn"
                          style={{
                            flex: '1 1 auto',
                            backgroundColor: tech.isDefaultTechnician
                              ? 'var(--bg-surface-hover)'
                              : 'var(--badge-warning-bg)',
                            color: tech.isDefaultTechnician
                              ? 'var(--text-subtle)'
                              : 'var(--amber-600, #d97706)',
                            border: 'none',
                            borderRadius: '8px',
                            fontSize: '12px',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '5px',
                          }}
                        >
                          <UserX size={13} />
                          <span>{t('labTechnicians.table.deactivateShort')}</span>
                        </button>
                      ))}

                    {isLabAdmin && tech.status !== 'INACTIVE' && (
                      <button
                        type="button"
                        onClick={() => handleResendInvite(tech)}
                        disabled={resendingId === tech.id}
                        className="btn btn-sm tech-touch-btn"
                        aria-label={t('labTechnicians.table.resendTooltip')}
                        style={{
                          backgroundColor: 'var(--bg-surface-hover)',
                          color: 'var(--primary-600)',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '0 12px',
                        }}
                      >
                        <Send size={14} />
                      </button>
                    )}

                    {isTenantAdmin && (
                      <button
                        type="button"
                        onClick={() => !isDeleteBlockedByDefault && setDeletingTechnician(tech)}
                        disabled={isDeleteBlockedByDefault}
                        className="btn btn-sm tech-touch-btn"
                        aria-label={t('labTechnicians.table.deleteTooltip')}
                        style={{
                          backgroundColor: isDeleteBlockedByDefault
                            ? 'var(--bg-surface-hover)'
                            : 'var(--badge-danger-bg)',
                          color: isDeleteBlockedByDefault ? 'var(--text-subtle)' : 'var(--rose-600)',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '0 12px',
                          opacity: isDeleteBlockedByDefault ? 0.5 : 1,
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Pagination (always rendered when records > 0 per mandatory pagination standard) */}
        {filteredTechnicians.length > 0 && (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredTechnicians.length}
            pageSize={pageSize}
            pageSizeOptions={[10, 25, 50, 100]}
            onPageChange={setCurrentPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setCurrentPage(1);
            }}
          />
        )}
      </div>

      {/* ────────────────────────────────────────────────────────── */}
      {/* ─── CREATE TECHNICIAN MODAL ─── */}
      {/* ────────────────────────────────────────────────────────── */}
      {showCreateModal && (
        <div
          className="tech-modal-overlay"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '16px',
            animation: 'fadeIn 0.15s ease-out',
          }}
        >
          <div
            className="card tech-modal-card"
            style={{
              width: '100%',
              maxWidth: '480px',
              padding: '24px',
              borderRadius: '16px',
              boxShadow: 'var(--shadow-xl)',
              backgroundColor: 'var(--bg-modal)',
              border: '1px solid var(--border-color)',
            }}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '18px' }}>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-heading)', margin: '0 0 4px' }}>
                  {t('labTechnicians.modal.title')}
                </h2>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>
                  {t('labTechnicians.modal.subtitle')}
                </p>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="btn btn-icon btn-sm tech-touch-btn"
                style={{
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleCreateSubmit}>
              {/* Row: First Name & Last Name */}
              <div className="tech-form-grid-2col" style={{ marginBottom: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '6px' }}>
                    {t('labTechnicians.modal.firstName')} <span style={{ color: 'var(--rose-500)' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    className="input"
                    value={createFormData.firstName}
                    onChange={(e) => setCreateFormData({ ...createFormData, firstName: e.target.value })}
                    placeholder={t('labTechnicians.modal.firstNamePlaceholder')}
                    style={{ width: '100%', height: '42px', fontSize: '13px', borderRadius: '10px' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '6px' }}>
                    {t('labTechnicians.modal.lastName')} <span style={{ color: 'var(--rose-500)' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    className="input"
                    value={createFormData.lastName}
                    onChange={(e) => setCreateFormData({ ...createFormData, lastName: e.target.value })}
                    placeholder={t('labTechnicians.modal.lastNamePlaceholder')}
                    style={{ width: '100%', height: '42px', fontSize: '13px', borderRadius: '10px' }}
                  />
                </div>
              </div>

              {/* Email */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '6px' }}>
                  {t('labTechnicians.modal.email')} <span style={{ color: 'var(--rose-500)' }}>*</span>
                </label>
                <input
                  type="email"
                  required
                  className="input"
                  value={createFormData.email}
                  onChange={(e) => setCreateFormData({ ...createFormData, email: e.target.value })}
                  placeholder={t('labTechnicians.modal.emailPlaceholder')}
                  style={{ width: '100%', height: '42px', fontSize: '13px', borderRadius: '10px' }}
                />
              </div>

              {/* Phone with Country Code Selector */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '6px' }}>
                  {t('labTechnicians.modal.phone')}
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <div style={{ width: '90px', flexShrink: 0 }}>
                    <SearchableSelect
                      options={COUNTRY_DIALING_CODES}
                      value={createFormData.phoneCountryCode}
                      onChange={(val) => setCreateFormData({ ...createFormData, phoneCountryCode: val })}
                      placeholder="+52"
                    />
                  </div>
                  <input
                    type="tel"
                    className="input"
                    value={createFormData.phoneNumber}
                    onChange={(e) => setCreateFormData({ ...createFormData, phoneNumber: e.target.value })}
                    placeholder={t('labTechnicians.modal.phonePlaceholder')}
                    style={{ flex: 1, height: '42px', fontSize: '13px', borderRadius: '10px' }}
                  />
                </div>
              </div>

              {/* Default Technician Option */}
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor:
                    isFirstTechnicianForBranch || createFormData.isDefaultTechnician
                      ? 'var(--badge-warning-bg)'
                      : 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  marginBottom: '20px',
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    cursor: isFirstTechnicianForBranch ? 'not-allowed' : 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isFirstTechnicianForBranch ? true : createFormData.isDefaultTechnician}
                    disabled={isFirstTechnicianForBranch}
                    onChange={(e) =>
                      setCreateFormData({ ...createFormData, isDefaultTechnician: e.target.checked })
                    }
                    style={{ width: '18px', height: '18px', marginTop: '2px', flexShrink: 0 }}
                  />
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Star size={14} style={{ color: 'var(--amber-600, #d97706)' }} />
                      <span>{t('labTechnicians.modal.setDefaultLabel')}</span>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.45 }}>
                      {isFirstTechnicianForBranch
                        ? t('labTechnicians.modal.firstTechAutoDefault')
                        : t('labTechnicians.modal.setDefaultDesc')}
                    </div>
                  </div>
                </label>
              </div>

              <div style={{ height: '1px', backgroundColor: 'var(--border-subtle)', marginBottom: '18px' }} />

              {/* Modal Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="btn btn-secondary tech-touch-btn"
                  style={{
                    padding: '8px 18px',
                    fontSize: '13px',
                    fontWeight: 600,
                    borderRadius: '10px',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  {t('labTechnicians.modal.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-primary tech-touch-btn"
                  style={{
                    padding: '8px 20px',
                    fontSize: '13px',
                    fontWeight: 700,
                    borderRadius: '10px',
                    boxShadow: 'var(--shadow-sm)',
                    opacity: submitting ? 0.7 : 1,
                  }}
                >
                  {submitting ? t('labTechnicians.modal.submitting') : t('labTechnicians.modal.submit')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* ─── EDIT TECHNICIAN MODAL ─── */}
      {/* ────────────────────────────────────────────────────────── */}
      {editingTechnician && (
        <div
          className="tech-modal-overlay"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '16px',
            animation: 'fadeIn 0.15s ease-out',
          }}
        >
          <div
            className="card tech-modal-card"
            style={{
              width: '100%',
              maxWidth: '480px',
              padding: '24px',
              borderRadius: '16px',
              boxShadow: 'var(--shadow-xl)',
              backgroundColor: 'var(--bg-modal)',
              border: '1px solid var(--border-color)',
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '18px' }}>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-heading)', margin: '0 0 4px' }}>
                  {t('labTechnicians.modal.editTitle')}
                </h2>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>
                  {editingTechnician.email}
                </p>
              </div>
              <button
                onClick={() => setEditingTechnician(null)}
                className="btn btn-icon btn-sm tech-touch-btn"
                style={{
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit}>
              {/* Row: First Name & Last Name */}
              <div className="tech-form-grid-2col" style={{ marginBottom: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '6px' }}>
                    {t('labTechnicians.modal.firstName')}
                  </label>
                  <input
                    type="text"
                    className="input"
                    value={editFormData.firstName}
                    onChange={(e) => setEditFormData({ ...editFormData, firstName: e.target.value })}
                    style={{ width: '100%', height: '42px', fontSize: '13px', borderRadius: '10px' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '6px' }}>
                    {t('labTechnicians.modal.lastName')}
                  </label>
                  <input
                    type="text"
                    className="input"
                    value={editFormData.lastName}
                    onChange={(e) => setEditFormData({ ...editFormData, lastName: e.target.value })}
                    style={{ width: '100%', height: '42px', fontSize: '13px', borderRadius: '10px' }}
                  />
                </div>
              </div>

              {/* Phone */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '6px' }}>
                  {t('labTechnicians.modal.phone')}
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <div style={{ width: '90px', flexShrink: 0 }}>
                    <SearchableSelect
                      options={COUNTRY_DIALING_CODES}
                      value={editFormData.phoneCountryCode}
                      onChange={(val) => setEditFormData({ ...editFormData, phoneCountryCode: val })}
                      placeholder="+52"
                    />
                  </div>
                  <input
                    type="tel"
                    className="input"
                    value={editFormData.phoneNumber}
                    onChange={(e) => setEditFormData({ ...editFormData, phoneNumber: e.target.value })}
                    style={{ flex: 1, height: '42px', fontSize: '13px', borderRadius: '10px' }}
                  />
                </div>
              </div>

              {/* Status Toggle */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '6px' }}>
                  {t('labTechnicians.modal.status')}
                </label>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setEditFormData({ ...editFormData, status: 'ACTIVE' })}
                    className="tech-touch-btn"
                    style={{
                      flex: 1,
                      padding: '8px',
                      borderRadius: '8px',
                      border: editFormData.status === 'ACTIVE' ? '2px solid var(--primary-600)' : '1px solid var(--border-color)',
                      backgroundColor: editFormData.status === 'ACTIVE' ? 'var(--badge-primary-bg)' : 'var(--bg-surface)',
                      color: editFormData.status === 'ACTIVE' ? 'var(--primary-600)' : 'var(--text-muted)',
                      fontWeight: 700,
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    {t('common.statusActive')}
                  </button>
                  <button
                    type="button"
                    disabled={isEditingDefaultTech}
                    onClick={() =>
                      !isEditingDefaultTech &&
                      setEditFormData({ ...editFormData, status: 'INACTIVE', isDefaultTechnician: false })
                    }
                    className="tech-touch-btn"
                    style={{
                      flex: 1,
                      padding: '8px',
                      borderRadius: '8px',
                      border: editFormData.status === 'INACTIVE' ? '2px solid var(--rose-600)' : '1px solid var(--border-color)',
                      backgroundColor: editFormData.status === 'INACTIVE' ? 'var(--badge-danger-bg)' : 'var(--bg-surface)',
                      color: isEditingDefaultTech
                        ? 'var(--text-subtle)'
                        : editFormData.status === 'INACTIVE'
                        ? 'var(--rose-600)'
                        : 'var(--text-muted)',
                      fontWeight: 700,
                      fontSize: '12px',
                      cursor: isEditingDefaultTech ? 'not-allowed' : 'pointer',
                      opacity: isEditingDefaultTech ? 0.55 : 1,
                    }}
                  >
                    {t('common.statusInactive')}
                  </button>
                </div>
                {isEditingDefaultTech && (
                  <p style={{ fontSize: '11.5px', color: 'var(--amber-600, #d97706)', margin: '6px 0 0', fontWeight: 600 }}>
                    {t('labTechnicians.modal.defaultTechCannotDeactivateHint')}
                  </p>
                )}
              </div>

              {/* Default Technician Setting in Edit Modal */}
              {editFormData.status === 'ACTIVE' && (
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    backgroundColor:
                      isEditingDefaultTech || editFormData.isDefaultTechnician
                        ? 'var(--badge-warning-bg)'
                        : 'var(--bg-surface)',
                    border: '1px solid var(--border-color)',
                    marginBottom: '20px',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '10px',
                      cursor: isEditingDefaultTech ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isEditingDefaultTech ? true : editFormData.isDefaultTechnician}
                      disabled={isEditingDefaultTech}
                      onChange={(e) =>
                        setEditFormData({ ...editFormData, isDefaultTechnician: e.target.checked })
                      }
                      style={{ width: '18px', height: '18px', marginTop: '2px', flexShrink: 0 }}
                    />
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Star size={14} style={{ color: 'var(--amber-600, #d97706)' }} />
                        <span>{t('labTechnicians.modal.setDefaultLabel')}</span>
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px', lineHeight: 1.45 }}>
                        {isEditingDefaultTech
                          ? t('labTechnicians.modal.currentlyDefaultHint')
                          : t('labTechnicians.modal.setDefaultDesc')}
                      </div>
                    </div>
                  </label>
                </div>
              )}

              <div style={{ height: '1px', backgroundColor: 'var(--border-subtle)', marginBottom: '18px' }} />

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setEditingTechnician(null)}
                  className="btn btn-secondary tech-touch-btn"
                  style={{
                    padding: '8px 18px',
                    fontSize: '13px',
                    fontWeight: 600,
                    borderRadius: '10px',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  {t('labTechnicians.modal.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-primary tech-touch-btn"
                  style={{
                    padding: '8px 20px',
                    fontSize: '13px',
                    fontWeight: 700,
                    borderRadius: '10px',
                    opacity: submitting ? 0.7 : 1,
                  }}
                >
                  {submitting ? t('labTechnicians.modal.saving') : t('labTechnicians.modal.saveChanges')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* ─── DELETE TECHNICIAN MODAL (Tenant Admin only) ─── */}
      {/* ────────────────────────────────────────────────────────── */}
      {deletingTechnician && (
        <div
          className="tech-modal-overlay"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '16px',
            animation: 'fadeIn 0.15s ease-out',
          }}
        >
          <div
            className="card tech-modal-card"
            style={{
              width: '100%',
              maxWidth: '420px',
              padding: '24px',
              borderRadius: '16px',
              boxShadow: 'var(--shadow-xl)',
              backgroundColor: 'var(--bg-modal)',
              border: '1px solid var(--border-color)',
            }}
          >
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '12px',
                backgroundColor: 'var(--badge-danger-bg)',
                color: 'var(--rose-600)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '14px',
              }}
            >
              <Trash2 size={22} />
            </div>

            <h3 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--text-heading)', margin: '0 0 6px' }}>
              {t('labTechnicians.deleteModal.title')}
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '0 0 10px', lineHeight: 1.5 }}>
              {t('labTechnicians.deleteModal.confirm', { name: deletingTechnician.name })}
            </p>
            <p style={{ fontSize: '12px', color: 'var(--rose-600)', margin: '0 0 20px', fontWeight: 600 }}>
              {t('labTechnicians.deleteModal.warning')}
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setDeletingTechnician(null)}
                className="btn btn-secondary tech-touch-btn"
                style={{
                  padding: '8px 16px',
                  fontSize: '13px',
                  fontWeight: 600,
                  borderRadius: '10px',
                  border: '1px solid var(--border-color)',
                }}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleDeleteConfirm}
                className="btn btn-danger tech-touch-btn"
                style={{
                  padding: '8px 18px',
                  fontSize: '13px',
                  fontWeight: 700,
                  borderRadius: '10px',
                  backgroundColor: 'var(--rose-600)',
                  color: '#ffffff',
                  opacity: submitting ? 0.7 : 1,
                }}
              >
                {t('labTechnicians.deleteModal.confirmBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* ─── DEACTIVATION VALIDATION & CONFIRMATION MODAL ─── */}
      {/* ────────────────────────────────────────────────────────── */}
      <TechnicianDeactivateModal
        isOpen={Boolean(deactivatingTech)}
        technicianName={deactivatingTech?.name || ''}
        branchName={deactivatingTech?.branch?.name || null}
        checking={deactivationChecking}
        submitting={submitting}
        checkError={deactivationCheckError}
        checkResult={deactivationCheckResult}
        onClose={() => {
          setDeactivatingTech(null);
          setDeactivationCheckResult(null);
          setDeactivationCheckError(null);
          setPendingDeactivationPayload(null);
        }}
        onConfirm={handleConfirmDeactivation}
      />
    </div>
  );
};
export default LabUsersTechniciansPage;
