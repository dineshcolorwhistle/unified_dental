import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { Tooltip } from '../../components/common/Tooltip';
import { formatDate } from '../../core/utils/dateUtils';
import {
  PageHeader,
  KpiStatCard,
  TableFilterBar,
  DataTableShell,
  ModalShell,
  SegmentedTabs,
  StageBadge,
  IconWell,
  ActionWellButton,
} from '../../components/ui';
import {
  COUNTRY_DIALING_CODES,
  DEFAULT_COUNTRY_DIALING_CODE,
} from '../../core/constants/phoneCodes';
import { useUserRegistrationWorkflow, type UserManagementTab } from '../../hooks/useUserRegistrationWorkflow';
import {
  ApproveRegistrationModal,
  RejectRegistrationModal,
  UserIncomingRequestsTab,
  UserRegistrationQrBanner,
  UserRegistrationQrModal,
} from '../../components/user-registration';
import {
  Plus,
  Building2,
  Mail,
  Phone,
  CheckCircle2,
  AlertTriangle,
  Send,
  Trash2,
  Edit2,
  Clock,
  Star,
  UserX,
  UserCheck,
  Filter,
  Users,
  Inbox,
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
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [settingDefaultId, setSettingDefaultId] = useState<string | null>(null);
  const [reactivatingId, setReactivatingId] = useState<string | null>(null);

  // Deactivation Pre-Flight Modal State
  const [deactivatingTech, setDeactivatingTech] = useState<LabTechnicianRecord | null>(null);
  const [deactivationChecking, setDeactivationChecking] = useState(false);
  const [deactivationCheckError, setDeactivationCheckError] = useState<string | null>(null);
  const [deactivationCheckResult, setDeactivationCheckResult] =
    useState<TechnicianDeactivationCheckResult | null>(null);
  const [pendingDeactivationPayload, setPendingDeactivationPayload] = useState<Record<
    string,
    any
  > | null>(null);

  // Create Form State
  const [createFormData, setCreateFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phoneCountryCode: DEFAULT_COUNTRY_DIALING_CODE,
    phoneNumber: '',
    isDefaultTechnician: false,
  });

  // Edit Form State
  const [editFormData, setEditFormData] = useState({
    firstName: '',
    lastName: '',
    phoneCountryCode: DEFAULT_COUNTRY_DIALING_CODE,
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

  // Load Technicians Data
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
        isTenantAdmin
          ? api.get('/branches', { params: { moduleKey: 'LAB' } })
          : Promise.resolve({ data: [] }),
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

  const reg = useUserRegistrationWorkflow({
    targetRole: 'LAB_TECHNICIAN',
    canViewRequests: canManageTechnicians,
    canManageQr: isLabAdmin,
    onUserApproved: loadData,
  });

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

  const activeCount = technicians.filter((tech) => tech.status === 'ACTIVE').length;
  const isFirstTechnicianForBranch = activeCount === 0;

  // Handle Create Technician (Lab Admin only)
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !createFormData.firstName.trim() ||
      !createFormData.lastName.trim() ||
      !createFormData.email.trim()
    ) {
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

  // Initiate Deactivation Check Flow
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

  const defaultTechnicians = technicians.filter(
    (tech) => tech.isDefaultTechnician && tech.status === 'ACTIVE',
  );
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
    <div className="flex flex-col gap-5">
      {/* Header Section */}
      <PageHeader
        title={t('labTechnicians.pageTitle')}
        subtitle={t('labTechnicians.pageDesc')}
        leadingIcon={<IconWell icon="engineering" variant="blue" size="lg" />}
        onRefresh={() => {
          loadData();
          reg.refreshRegistrationWorkflow();
        }}
        refreshing={loading || reg.requestsLoading}
        actions={
          isLabAdmin ? (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="ui-btn-primary w-full sm:w-auto"
            >
              <Plus size={16} />
              <span>{t('labTechnicians.createBtn')}</span>
            </button>
          ) : undefined
        }
      />

      {/* QR Self-Registration Banner & View Tabs */}
      {isLabAdmin && (
        <UserRegistrationQrBanner
          qrInfo={reg.qrInfo}
          loading={reg.qrLoading}
          pendingCount={reg.counts.pending}
          onOpenQrModal={() => reg.setQrModalOpen(true)}
          onViewIncomingRequests={() => reg.setActiveTab('incoming')}
        />
      )}

      {canManageTechnicians && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs<UserManagementTab>
            value={reg.activeTab}
            onChange={reg.setActiveTab}
            items={[
              {
                key: 'directory',
                label: t('userRegistration.tabs.directory'),
                icon: <Users size={15} />,
                count: technicians.length,
              },
              {
                key: 'incoming',
                label: t('userRegistration.tabs.incomingRequests'),
                icon: <Inbox size={15} />,
                count: reg.counts.pending,
              },
            ]}
          />
        </div>
      )}

      {canManageTechnicians && reg.activeTab === 'incoming' ? (
        <UserIncomingRequestsTab
          targetRole="LAB_TECHNICIAN"
          requests={reg.requests}
          loading={reg.requestsLoading}
          canManage={reg.canManageRequests}
          searchValue={reg.searchInput}
          onSearchChange={reg.setSearchInput}
          statusFilter={reg.statusFilter}
          onStatusFilterChange={reg.setStatusFilter}
          counts={reg.counts}
          branchFilter={reg.branchFilter}
          onBranchFilterChange={reg.setBranchFilter}
          branches={branches}
          showBranchFilter={isTenantAdmin}
          page={reg.page}
          limit={reg.limit}
          totalItems={reg.totalItems}
          totalPages={reg.totalPages}
          onPageChange={reg.setPage}
          onPageSizeChange={(sz) => {
            reg.setLimit(sz);
            reg.setPage(1);
          }}
          onApprove={(req) => reg.setApprovingRequest(req)}
          onReject={(req) => reg.setRejectingRequest(req)}
        />
      ) : (
        <>
      {/* Metric Cards Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiStatCard
          label={t('labTechnicians.stats.totalTechnicians')}
          value={loading ? '...' : technicians.length}
          icon="groups"
          variant="blue"
          onClick={() => setStatusFilter('ALL')}
        />
        <KpiStatCard
          label={t('labTechnicians.stats.activeTechnicians')}
          value={loading ? '...' : activeCount}
          icon="check_circle"
          variant="emerald"
          onClick={() => setStatusFilter('ACTIVE')}
        />
        <KpiStatCard
          label={t('labTechnicians.stats.defaultTechnician')}
          value={
            <span
              className="text-[15px] font-bold block truncate max-w-full"
              title={defaultTechnicianDisplay}
            >
              {loading ? '...' : defaultTechnicianDisplay}
            </span>
          }
          icon="star"
          variant="amber"
        />
        <KpiStatCard
          label={t('labTechnicians.stats.branchScope')}
          value={
            <span className="text-[15px] font-bold block truncate max-w-full">
              {isLabAdmin
                ? user?.availableBranches?.[0]?.name || t('labTechnicians.stats.currentBranch', 'Current Branch')
                : t('labTechnicians.allBranches')}
            </span>
          }
          icon="apartment"
          variant="violet"
        />
      </div>

      {/* Filter and Search Bar */}
      <TableFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('labTechnicians.searchPlaceholder')}
        dropdownFilters={
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            <div className="w-full sm:w-[190px]">
              <SearchableSelect
                options={statusFilterOptions}
                value={statusFilter}
                onChange={(val) =>
                  setStatusFilter((val as 'ALL' | 'ACTIVE' | 'INACTIVE') || 'ALL')
                }
                placeholder={t('labTechnicians.filters.allStatuses')}
                icon={<Filter size={14} />}
              />
            </div>

            {isTenantAdmin && branches.length > 0 && (
              <div className="w-full sm:w-[210px]">
                <SearchableSelect
                  options={branchFilterOptions}
                  value={selectedBranchFilter}
                  onChange={(val) => setSelectedBranchFilter(val)}
                  placeholder={t('labTechnicians.filterBranch')}
                  icon={<Building2 size={14} />}
                />
              </div>
            )}
          </div>
        }
      />

      {/* Technicians Data Table (Desktop) & Stacked Cards (Mobile) */}
      <DataTableShell
        loading={loading}
        isEmpty={!loading && paginatedTechnicians.length === 0}
        tableBreakpoint="lg"
        emptyState={{
          icon: 'engineering',
          title: t('labTechnicians.table.noTechniciansTitle'),
          description: t('labTechnicians.table.noTechniciansDesc'),
          action: isLabAdmin ? (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="ui-btn-primary"
            >
              <Plus size={15} />
              <span>{t('labTechnicians.table.createFirstBtn')}</span>
            </button>
          ) : undefined,
        }}
        pagination={
          filteredTechnicians.length > 0
            ? {
                currentPage,
                totalPages,
                totalItems: filteredTechnicians.length,
                pageSize,
                pageSizeOptions: [10, 25, 50, 100],
                onPageChange: setCurrentPage,
                onPageSizeChange: (size) => {
                  setPageSize(size);
                  setCurrentPage(1);
                },
              }
            : undefined
        }
        mobileCards={paginatedTechnicians.map((tech) => {
          const initials = tech.name
            ? tech.name
                .split(' ')
                .filter(Boolean)
                .map((n) => n[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()
            : 'LT';

          return (
            <div
              key={tech.id}
              className={`p-4 flex flex-col gap-3 bg-light-surface ${
                tech.status === 'INACTIVE' ? 'opacity-75' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-[13px] shrink-0 ${
                      tech.isDefaultTechnician
                        ? 'bg-stage-amber-bg text-stage-amber-text'
                        : 'bg-stage-blue-bg text-stage-blue-text'
                    }`}
                  >
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[14px] font-bold text-light-on-surface">
                        {tech.name}
                      </span>
                      {tech.isDefaultTechnician && (
                        <StageBadge variant="amber" size="sm">
                          <span className="inline-flex items-center gap-1">
                            <Star size={10} fill="currentColor" />
                            <span>{t('labTechnicians.defaultBadge')}</span>
                          </span>
                        </StageBadge>
                      )}
                    </div>
                    <div className="text-[12px] text-light-on-surface-variant break-all mt-0.5">
                      {tech.email}
                    </div>
                  </div>
                </div>

                <StageBadge
                  variant={
                    tech.status === 'ACTIVE'
                      ? 'emerald'
                      : tech.status === 'INVITED'
                        ? 'amber'
                        : 'rose'
                  }
                  size="sm"
                  showDot
                >
                  {tech.status === 'ACTIVE'
                    ? t('common.statusActive')
                    : tech.status === 'INVITED'
                      ? t('labTechnicians.statusInvited')
                      : t('common.statusInactive')}
                </StageBadge>
              </div>

              <div className="flex flex-wrap gap-3 text-[12px] text-light-on-surface-variant">
                {isTenantAdmin && tech.branch && (
                  <span className="inline-flex items-center gap-1">
                    <Building2 size={12} /> {tech.branch.name}
                  </span>
                )}
                {tech.phone && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Phone size={12} /> {tech.phone}
                  </span>
                )}
                <span>{formatDate(tech.createdAt)}</span>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-hairline-border">
                {canManageTechnicians &&
                  tech.status === 'ACTIVE' &&
                  !tech.isDefaultTechnician && (
                    <button
                      type="button"
                      onClick={() => handleSetDefault(tech)}
                      disabled={settingDefaultId === tech.id}
                      className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-stage-amber-bg border border-stage-amber-border text-stage-amber-text text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Star size={13} />
                      <span>{t('labTechnicians.table.setDefaultShort')}</span>
                    </button>
                  )}

                {canManageTechnicians && (
                  <button
                    type="button"
                    onClick={() => handleOpenEditModal(tech)}
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-slate-well border border-hairline-border text-light-on-surface text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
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
                      className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-stage-emerald-bg border border-stage-emerald-border text-stage-emerald-text text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <UserCheck size={13} />
                      <span>{t('labTechnicians.table.reactivateShort')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleInitiateDeactivation(tech)}
                      className={`flex-1 min-h-[40px] px-3 py-2 rounded-xl border text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        tech.isDefaultTechnician
                          ? 'bg-slate-well border-hairline-border text-light-on-surface-variant'
                          : 'bg-stage-amber-bg border-stage-amber-border text-stage-amber-text'
                      }`}
                    >
                      <UserX size={13} />
                      <span>{t('labTechnicians.table.deactivateShort')}</span>
                    </button>
                  ))}

                {isLabAdmin && tech.status !== 'INACTIVE' && (
                  <ActionWellButton
                    icon={<Send size={14} />}
                    label={t('labTechnicians.table.resendTooltip')}
                    variant="blue"
                    onClick={() => handleResendInvite(tech)}
                    disabled={resendingId === tech.id}
                    className="!min-h-[40px] !min-w-[40px]"
                  />
                )}

                {isTenantAdmin && (
                  <Tooltip
                    content={t('labTechnicians.table.deleteDisabledTooltip')}
                    style={{ cursor: 'not-allowed' }}
                  >
                    <ActionWellButton
                      icon={<Trash2 size={14} />}
                      label={t('labTechnicians.table.deleteDisabledTooltip')}
                      variant="slate"
                      disabled
                      aria-disabled="true"
                      className="!min-h-[40px] !min-w-[40px] opacity-40 pointer-events-none"
                    />
                  </Tooltip>
                )}
              </div>
            </div>
          );
        })}
      >
        <table className="ui-data-table w-full min-w-[780px] border-collapse">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border text-left">
              <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                {t('labTechnicians.table.technician')}
              </th>
              {isTenantAdmin && (
                <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                  {t('labTechnicians.table.branch')}
                </th>
              )}
              <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                {t('labTechnicians.table.contact')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                {t('labTechnicians.table.status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                {t('labTechnicians.table.created')}
              </th>
              <th className="px-4 py-3 text-right font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                {t('labTechnicians.table.actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border bg-light-surface">
            {paginatedTechnicians.map((tech) => {
              const initials = tech.name
                ? tech.name
                    .split(' ')
                    .filter(Boolean)
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()
                : 'LT';

              return (
                <tr
                  key={tech.id}
                  className={`hover:bg-light-surface-container-low transition-colors ${
                    tech.status === 'INACTIVE' ? 'opacity-70' : ''
                  }`.trim()}
                >
                  <td className="px-4 py-3.5 align-middle">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-[13px] shrink-0 ${
                            tech.isDefaultTechnician
                              ? 'bg-stage-amber-bg text-stage-amber-text'
                              : 'bg-stage-blue-bg text-stage-blue-text'
                          }`}
                        >
                          {initials}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[13px] font-bold text-light-on-surface">
                              {tech.name}
                            </span>
                            {tech.isDefaultTechnician && (
                              <StageBadge variant="amber" size="sm">
                                <span className="inline-flex items-center gap-1">
                                  <Star size={10} fill="currentColor" />
                                  <span>{t('labTechnicians.defaultBadge')}</span>
                                </span>
                              </StageBadge>
                            )}
                          </div>
                          <div className="text-[12px] text-light-on-surface-variant flex items-center gap-1 mt-0.5">
                            <Mail size={12} className="opacity-65 shrink-0" />
                            <span>{tech.email}</span>
                          </div>
                        </div>
                      </div>
                    </td>

                    {isTenantAdmin && (
                      <td className="px-4 py-3.5 align-middle">
                        {tech.branch ? (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Building2 size={14} className="text-light-primary shrink-0" />
                            <span className="text-[13px] font-semibold text-light-on-surface">
                              {tech.branch.name}
                            </span>
                            {tech.branch.code && (
                              <StageBadge variant="blue" size="sm" mono>
                                {tech.branch.code}
                              </StageBadge>
                            )}
                          </div>
                        ) : (
                          <span className="text-[12px] text-light-on-surface-variant/60">—</span>
                        )}
                      </td>
                    )}

                    <td className="px-4 py-3.5 align-middle">
                      {tech.phone ? (
                        <div className="flex items-center gap-1.5 text-[13px] text-light-on-surface">
                          <Phone size={13} className="text-light-on-surface-variant shrink-0" />
                          <span className="font-mono">{tech.phone}</span>
                        </div>
                      ) : (
                        <span className="text-[12px] text-light-on-surface-variant/60">—</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-middle">
                      {tech.status === 'ACTIVE' ? (
                        <StageBadge variant="emerald" size="sm" showDot>
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 size={11} />
                            <span>{t('common.statusActive')}</span>
                          </span>
                        </StageBadge>
                      ) : tech.status === 'INVITED' ? (
                        <StageBadge variant="amber" size="sm" showDot>
                          <span className="inline-flex items-center gap-1">
                            <Clock size={11} />
                            <span>{t('labTechnicians.statusInvited')}</span>
                          </span>
                        </StageBadge>
                      ) : (
                        <StageBadge variant="rose" size="sm" showDot>
                          <span className="inline-flex items-center gap-1">
                            <AlertTriangle size={11} />
                            <span>{t('common.statusInactive')}</span>
                          </span>
                        </StageBadge>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-middle text-[12px] text-light-on-surface-variant whitespace-nowrap">
                      {formatDate(tech.createdAt)}
                    </td>

                    <td className="px-4 py-3.5 align-middle text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {canManageTechnicians &&
                          tech.status === 'ACTIVE' &&
                          !tech.isDefaultTechnician && (
                            <Tooltip content={t('labTechnicians.table.setDefaultTooltip')}>
                              <ActionWellButton
                                icon={<Star size={14} />}
                                label={t('labTechnicians.table.setDefaultTooltip')}
                                variant="amber"
                                onClick={() => handleSetDefault(tech)}
                                disabled={settingDefaultId === tech.id}
                              />
                            </Tooltip>
                          )}

                        {canManageTechnicians && (
                          <Tooltip content={t('labTechnicians.table.editTooltip')}>
                            <ActionWellButton
                              icon={<Edit2 size={14} />}
                              label={t('labTechnicians.table.editTooltip')}
                              variant="blue"
                              onClick={() => handleOpenEditModal(tech)}
                            />
                          </Tooltip>
                        )}

                        {canManageTechnicians &&
                          (tech.status === 'INACTIVE' ? (
                            <Tooltip content={t('labTechnicians.table.reactivateTooltip')}>
                              <ActionWellButton
                                icon={<UserCheck size={14} />}
                                label={t('labTechnicians.table.reactivateTooltip')}
                                variant="emerald"
                                onClick={() => handleReactivateTechnician(tech)}
                                disabled={reactivatingId === tech.id}
                              />
                            </Tooltip>
                          ) : (
                            <Tooltip
                              content={
                                tech.isDefaultTechnician
                                  ? t('labTechnicians.table.defaultTechCannotDeactivate')
                                  : t('labTechnicians.table.deactivateTooltip')
                              }
                            >
                              <ActionWellButton
                                icon={<UserX size={14} />}
                                label={t('labTechnicians.table.deactivateTooltip')}
                                variant={tech.isDefaultTechnician ? 'slate' : 'amber'}
                                onClick={() => handleInitiateDeactivation(tech)}
                              />
                            </Tooltip>
                          ))}

                        {isLabAdmin && (
                          <Tooltip content={t('labTechnicians.table.resendTooltip')}>
                            <ActionWellButton
                              icon={<Send size={14} />}
                              label={t('labTechnicians.table.resendTooltip')}
                              variant="blue"
                              onClick={() => handleResendInvite(tech)}
                              disabled={resendingId === tech.id || tech.status === 'INACTIVE'}
                              className={
                                tech.status === 'INACTIVE' ? 'opacity-45 cursor-not-allowed' : ''
                              }
                            />
                          </Tooltip>
                        )}

                        {isTenantAdmin && (
                          <Tooltip
                            content={t('labTechnicians.table.deleteDisabledTooltip')}
                            style={{ cursor: 'not-allowed' }}
                          >
                            <ActionWellButton
                              icon={<Trash2 size={14} />}
                              label={t('labTechnicians.table.deleteDisabledTooltip')}
                              variant="slate"
                              disabled
                              aria-disabled="true"
                              className="opacity-45 pointer-events-none"
                            />
                          </Tooltip>
                        )}
                      </div>
                    </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
      </DataTableShell>
        </>
      )}

      {/* ─── QR REGISTRATION MODALS ─── */}
      <UserRegistrationQrModal
        isOpen={reg.qrModalOpen}
        onClose={() => reg.setQrModalOpen(false)}
        qrInfo={reg.qrInfo}
        regenerating={reg.regeneratingQr}
        onRegenerate={reg.handleRegenerateQr}
      />

      <ApproveRegistrationModal
        isOpen={Boolean(reg.approvingRequest)}
        onClose={() => reg.setApprovingRequest(null)}
        request={reg.approvingRequest}
        branches={branches}
        submitting={reg.reviewSubmitting}
        onConfirm={reg.handleConfirmApprove}
      />

      <RejectRegistrationModal
        isOpen={Boolean(reg.rejectingRequest)}
        onClose={() => reg.setRejectingRequest(null)}
        request={reg.rejectingRequest}
        submitting={reg.reviewSubmitting}
        onConfirm={reg.handleConfirmReject}
      />

      {/* ─── CREATE TECHNICIAN MODAL ─── */}
      <ModalShell
        isOpen={showCreateModal}
        onClose={() => !submitting && setShowCreateModal(false)}
        title={t('labTechnicians.modal.title')}
        subtitle={t('labTechnicians.modal.subtitle')}
        icon="engineering"
        iconVariant="blue"
        size="sm"
        zIndex={1100}
        disableClose={submitting}
        footer={
          <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              disabled={submitting}
              className="ui-btn-secondary w-full sm:w-auto"
            >
              {t('labTechnicians.modal.cancel')}
            </button>
            <button
              type="submit"
              form="create-lab-tech-form"
              disabled={submitting}
              className="ui-btn-primary w-full sm:w-auto"
            >
              {submitting ? t('labTechnicians.modal.submitting') : t('labTechnicians.modal.submit')}
            </button>
          </div>
        }
      >
        <form
          id="create-lab-tech-form"
          onSubmit={handleCreateSubmit}
          className="flex flex-col gap-3.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex flex-col gap-1.5">
              <label className="text-[12px] font-bold text-light-on-surface">
                {t('labTechnicians.modal.firstName')}{' '}
                <span className="text-stage-rose-text">*</span>
              </label>
              <input
                type="text"
                required
                className="ui-input"
                value={createFormData.firstName}
                onChange={(e) =>
                  setCreateFormData({ ...createFormData, firstName: e.target.value })
                }
                placeholder={t('labTechnicians.modal.firstNamePlaceholder')}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[12px] font-bold text-light-on-surface">
                {t('labTechnicians.modal.lastName')}{' '}
                <span className="text-stage-rose-text">*</span>
              </label>
              <input
                type="text"
                required
                className="ui-input"
                value={createFormData.lastName}
                onChange={(e) =>
                  setCreateFormData({ ...createFormData, lastName: e.target.value })
                }
                placeholder={t('labTechnicians.modal.lastNamePlaceholder')}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-bold text-light-on-surface">
              {t('labTechnicians.modal.email')} <span className="text-stage-rose-text">*</span>
            </label>
            <input
              type="email"
              required
              className="ui-input"
              value={createFormData.email}
              onChange={(e) => setCreateFormData({ ...createFormData, email: e.target.value })}
              placeholder={t('labTechnicians.modal.emailPlaceholder')}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-bold text-light-on-surface">
              {t('labTechnicians.modal.phone')}
            </label>
            <div className="flex gap-2 items-center">
              <div className="w-[90px] shrink-0">
                <SearchableSelect
                  options={COUNTRY_DIALING_CODES}
                  value={createFormData.phoneCountryCode}
                  onChange={(val) =>
                    setCreateFormData({ ...createFormData, phoneCountryCode: val })
                  }
                  placeholder="+52"
                />
              </div>
              <input
                type="tel"
                className="ui-input flex-1 min-w-0"
                value={createFormData.phoneNumber}
                onChange={(e) =>
                  setCreateFormData({ ...createFormData, phoneNumber: e.target.value })
                }
                placeholder={t('labTechnicians.modal.phonePlaceholder')}
              />
            </div>
          </div>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-xl border ${
              isFirstTechnicianForBranch || createFormData.isDefaultTechnician
                ? 'bg-stage-amber-bg/70 border-stage-amber-border'
                : 'bg-light-surface-container-low border-hairline-border'
            } ${isFirstTechnicianForBranch ? 'cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <input
              type="checkbox"
              className="ui-checkbox mt-0.5"
              checked={isFirstTechnicianForBranch ? true : createFormData.isDefaultTechnician}
              disabled={isFirstTechnicianForBranch}
              onChange={(e) =>
                setCreateFormData({ ...createFormData, isDefaultTechnician: e.target.checked })
              }
            />
            <div className="min-w-0">
              <div className="text-[13px] font-bold text-light-on-surface flex items-center gap-1.5">
                <Star size={14} className="text-stage-amber-text shrink-0" />
                <span>{t('labTechnicians.modal.setDefaultLabel')}</span>
              </div>
              <div className="text-[12px] text-light-on-surface-variant mt-0.5 leading-snug">
                {isFirstTechnicianForBranch
                  ? t('labTechnicians.modal.firstTechAutoDefault')
                  : t('labTechnicians.modal.setDefaultDesc')}
              </div>
            </div>
          </label>
        </form>
      </ModalShell>

      {/* ─── EDIT TECHNICIAN MODAL ─── */}
      <ModalShell
        isOpen={Boolean(editingTechnician)}
        onClose={() => !submitting && setEditingTechnician(null)}
        title={t('labTechnicians.modal.editTitle')}
        subtitle={editingTechnician?.email}
        icon="engineering"
        iconVariant="blue"
        size="sm"
        zIndex={1100}
        disableClose={submitting}
        footer={
          <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setEditingTechnician(null)}
              disabled={submitting}
              className="ui-btn-secondary w-full sm:w-auto"
            >
              {t('labTechnicians.modal.cancel')}
            </button>
            <button
              type="submit"
              form="edit-lab-tech-form"
              disabled={submitting}
              className="ui-btn-primary w-full sm:w-auto"
            >
              {submitting ? t('labTechnicians.modal.saving') : t('labTechnicians.modal.saveChanges')}
            </button>
          </div>
        }
      >
        <form
          id="edit-lab-tech-form"
          onSubmit={handleEditSubmit}
          className="flex flex-col gap-3.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex flex-col gap-1.5">
              <label className="text-[12px] font-bold text-light-on-surface">
                {t('labTechnicians.modal.firstName')}
              </label>
              <input
                type="text"
                className="ui-input"
                value={editFormData.firstName}
                onChange={(e) => setEditFormData({ ...editFormData, firstName: e.target.value })}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[12px] font-bold text-light-on-surface">
                {t('labTechnicians.modal.lastName')}
              </label>
              <input
                type="text"
                className="ui-input"
                value={editFormData.lastName}
                onChange={(e) => setEditFormData({ ...editFormData, lastName: e.target.value })}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-bold text-light-on-surface">
              {t('labTechnicians.modal.phone')}
            </label>
            <div className="flex gap-2 items-center">
              <div className="w-[90px] shrink-0">
                <SearchableSelect
                  options={COUNTRY_DIALING_CODES}
                  value={editFormData.phoneCountryCode}
                  onChange={(val) =>
                    setEditFormData({ ...editFormData, phoneCountryCode: val })
                  }
                  placeholder="+52"
                />
              </div>
              <input
                type="tel"
                className="ui-input flex-1 min-w-0"
                value={editFormData.phoneNumber}
                onChange={(e) => setEditFormData({ ...editFormData, phoneNumber: e.target.value })}
              />
            </div>
          </div>

          {/* Status Toggle */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-bold text-light-on-surface">
              {t('labTechnicians.modal.status')}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setEditFormData({ ...editFormData, status: 'ACTIVE' })}
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-[12.5px] font-bold transition-all cursor-pointer ${
                  editFormData.status === 'ACTIVE'
                    ? 'border-light-primary bg-stage-blue-bg text-stage-blue-text'
                    : 'border-hairline-border bg-light-surface text-light-on-surface-variant'
                }`}
              >
                {t('common.statusActive')}
              </button>
              <button
                type="button"
                disabled={isEditingDefaultTech}
                onClick={() =>
                  !isEditingDefaultTech &&
                  setEditFormData({
                    ...editFormData,
                    status: 'INACTIVE',
                    isDefaultTechnician: false,
                  })
                }
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-[12.5px] font-bold transition-all ${
                  isEditingDefaultTech
                    ? 'border-hairline-border bg-slate-well text-light-on-surface-variant/60 opacity-55 cursor-not-allowed'
                    : editFormData.status === 'INACTIVE'
                      ? 'border-stage-rose-border bg-stage-rose-bg text-stage-rose-text cursor-pointer'
                      : 'border-hairline-border bg-light-surface text-light-on-surface-variant cursor-pointer'
                }`}
              >
                {t('common.statusInactive')}
              </button>
            </div>
            {isEditingDefaultTech && (
              <p className="text-[11.5px] text-stage-amber-text mt-1 mb-0 font-semibold">
                {t('labTechnicians.modal.defaultTechCannotDeactivateHint')}
              </p>
            )}
          </div>

          {/* Default Technician Setting in Edit Modal */}
          {editFormData.status === 'ACTIVE' && (
            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border ${
                isEditingDefaultTech || editFormData.isDefaultTechnician
                  ? 'bg-stage-amber-bg/70 border-stage-amber-border'
                  : 'bg-light-surface-container-low border-hairline-border'
              } ${isEditingDefaultTech ? 'cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <input
                type="checkbox"
                className="ui-checkbox mt-0.5"
                checked={isEditingDefaultTech ? true : editFormData.isDefaultTechnician}
                disabled={isEditingDefaultTech}
                onChange={(e) =>
                  setEditFormData({ ...editFormData, isDefaultTechnician: e.target.checked })
                }
              />
              <div className="min-w-0">
                <div className="text-[13px] font-bold text-light-on-surface flex items-center gap-1.5">
                  <Star size={14} className="text-stage-amber-text shrink-0" />
                  <span>{t('labTechnicians.modal.setDefaultLabel')}</span>
                </div>
                <div className="text-[12px] text-light-on-surface-variant mt-0.5 leading-snug">
                  {isEditingDefaultTech
                    ? t('labTechnicians.modal.currentlyDefaultHint')
                    : t('labTechnicians.modal.setDefaultDesc')}
                </div>
              </div>
            </label>
          )}
        </form>
      </ModalShell>

      {/* ─── DEACTIVATION VALIDATION & CONFIRMATION MODAL ─── */}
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
