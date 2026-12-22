import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { Tooltip } from '../../components/common/Tooltip';
import { formatDate } from '../../core/utils/dateUtils';
import {
  ActionWellButton,
  AlertBanner,
  AppIcon,
  DataTableShell,
  IconWell,
  KpiStatCard,
  ModalShell,
  PageHeader,
  SegmentedTabs,
  StageBadge,
  TableFilterBar,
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
  ShieldCheck,
  Plus,
  Building2,
  Mail,
  Phone,
  Send,
  Trash2,
  Edit2,
  Star,
  Users,
  Inbox,
} from 'lucide-react';

interface ClinicAdminRecord {
  id: string;
  email: string;
  name: string;
  phone?: string;
  status: 'ACTIVE' | 'INVITED' | 'INACTIVE';
  avatarUrl?: string;
  createdAt: string;
  branch: {
    id: string;
    name: string;
    code?: string;
  } | null;
  isDefaultAdmin: boolean;
  isOwner?: boolean;
  roles: string[];
}

export const ClinicUsersAdminPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const [admins, setAdmins] = useState<ClinicAdminRecord[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState('all');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal States
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<ClinicAdminRecord | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);

  // Create Form State
  const [createFormData, setCreateFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phoneCountryCode: DEFAULT_COUNTRY_DIALING_CODE,
    phoneNumber: '',
    branchId: '',
    isDefaultAdmin: false,
  });

  // Edit Form State
  const [editFormData, setEditFormData] = useState({
    firstName: '',
    lastName: '',
    phoneCountryCode: DEFAULT_COUNTRY_DIALING_CODE,
    phoneNumber: '',
    branchId: '',
    isDefaultAdmin: false,
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
  });

  // Parse phone helper
  const parsePhone = (rawPhone?: string) => {
    if (!rawPhone) return { code: '+52', number: '' };
    const match = rawPhone.match(/^(\+\d{1,4})\s*(.*)$/);
    if (match) {
      return { code: match[1], number: match[2] };
    }
    return { code: '+52', number: rawPhone };
  };

  // Debounced search for server sync
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // Load Data
  const loadData = async (isBackground = false) => {
    try {
      if (!isBackground) {
        setLoading(true);
      }
      const [adminsRes, branchesRes] = await Promise.allSettled([
        api.get('/clinic/users/admin', {
          params: {
            branchId: selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined,
            search: debouncedSearch.trim() || undefined,
          },
        }),
        api.get('/branches', {
          params: { moduleKey: 'CLINIC' },
        }),
      ]);

      if (adminsRes.status === 'fulfilled') {
        setAdmins(adminsRes.value.data || []);
      }
      if (branchesRes.status === 'fulfilled') {
        const branchList = branchesRes.value.data || [];
        setBranches(branchList);
        if (!createFormData.branchId && branchList.length > 0) {
          const defaultBranch = branchList.find((b: any) => b.isDefault) || branchList[0];
          setCreateFormData((prev) => ({ ...prev, branchId: defaultBranch.id }));
        }
      }
    } catch (e) {
      console.error('Failed to load clinic admins:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, [user?.activeTenant?.id, selectedBranchFilter]);

  useEffect(() => {
    loadData(true);
  }, [debouncedSearch]);

  const reg = useUserRegistrationWorkflow({
    targetRole: 'CLINIC_ADMIN',
    canViewRequests: Boolean(isTenantAdmin),
    canManageQr: Boolean(isTenantAdmin),
    onUserApproved: () => loadData(true),
  });

  // Branch Options for Dropdown
  const branchOptions: SearchableSelectOption[] = useMemo(() => {
    return branches.map((b) => ({
      value: b.id,
      label: `${b.name} ${b.code ? `(${b.code})` : ''}`,
      sublabel: b.address || undefined,
      badge: b.isDefault ? 'MAIN' : undefined,
    }));
  }, [branches]);

  const branchFilterOptions: SearchableSelectOption[] = useMemo(() => {
    return [
      { value: 'all', label: t('clinicAdmin.allBranches', 'All Branches') },
      ...branches.map((b) => ({
        value: b.id,
        label: `${b.name} ${b.code ? `(${b.code})` : ''}`,
      })),
    ];
  }, [branches, t]);

  // Check if selected branch has NO existing admin (Auto-Default Admin)
  const isFirstAdminForSelectedBranch = useMemo(() => {
    if (!createFormData.branchId) return false;
    const existingAdminsForBranch = admins.filter(
      (a) => a.branch?.id === createFormData.branchId,
    );
    return existingAdminsForBranch.length === 0;
  }, [admins, createFormData.branchId]);

  useEffect(() => {
    if (isFirstAdminForSelectedBranch) {
      setCreateFormData((prev) => ({ ...prev, isDefaultAdmin: true }));
    }
  }, [isFirstAdminForSelectedBranch]);

  // Filtered & Paginated Admins
  const filteredAdmins = useMemo(() => {
    const q = search.toLowerCase().trim();
    return admins.filter((admin) => {
      const matchesBranch =
        selectedBranchFilter === 'all' || admin.branch?.id === selectedBranchFilter;
      const matchesSearch =
        !q ||
        admin.name?.toLowerCase().includes(q) ||
        admin.email?.toLowerCase().includes(q) ||
        (admin.phone && admin.phone.toLowerCase().includes(q)) ||
        (admin.branch?.name && admin.branch.name.toLowerCase().includes(q)) ||
        (admin.branch?.code && admin.branch.code.toLowerCase().includes(q));

      return matchesBranch && matchesSearch;
    });
  }, [admins, selectedBranchFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredAdmins.length / pageSize));
  const paginatedAdmins = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredAdmins.slice(start, start + pageSize);
  }, [filteredAdmins, currentPage, pageSize]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedBranchFilter]);

  const stats = useMemo(() => {
    const total = admins.length;
    const active = admins.filter((a) => a.status === 'ACTIVE').length;
    const defaultCount = admins.filter((a) => a.isDefaultAdmin).length;
    return { total, active, defaultCount };
  }, [admins]);

  // Open Create Modal with Prerequisite Check
  const handleOpenCreateModal = () => {
    if (branches.length === 0) {
      toast.warning(
        t(
          'clinicAdmin.branchRequired.description',
          'A branch must exist before a Clinic Admin can be created. Please create a branch in organization settings first.',
        ),
        t('clinicAdmin.branchRequired.title', 'Branch Required'),
      );
      return;
    }

    const defaultBranch = branches.find((b) => b.isDefault) || branches[0];
    const initialBranchId = defaultBranch ? defaultBranch.id : '';
    const hasExisting = admins.some((a) => a.branch?.id === initialBranchId);

    setCreateFormData({
      firstName: '',
      lastName: '',
      email: '',
      phoneCountryCode: '+52',
      phoneNumber: '',
      branchId: initialBranchId,
      isDefaultAdmin: !hasExisting,
    });
    setShowCreateModal(true);
  };

  // Submit Create Clinic Admin
  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!createFormData.firstName.trim()) {
      toast.error(t('clinicAdmin.modal.firstNameRequired', 'First name is required'));
      return;
    }
    if (!createFormData.email.trim()) {
      toast.error(t('clinicAdmin.modal.emailRequired', 'Email is required'));
      return;
    }
    if (!createFormData.branchId) {
      toast.error(t('clinicAdmin.modal.branchRequired', 'Branch selection is required'));
      return;
    }

    try {
      setSubmitting(true);
      await api.post('/clinic/users/admin', createFormData);
      toast.success(
        t('clinicAdmin.alerts.createSuccess', {
          name: `${createFormData.firstName} ${createFormData.lastName}`.trim(),
          defaultValue: 'Clinic Administrator invited successfully. Welcome email dispatched.',
        }),
        t('clinicAdmin.modal.createTitle', 'Clinic Admin Created'),
      );
      setShowCreateModal(false);
      loadData(true);
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('clinicAdmin.alerts.createFailed', 'Failed to create Clinic Administrator');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  // Open Edit Modal
  const handleOpenEdit = (admin: ClinicAdminRecord) => {
    const parts = admin.name.split(' ');
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ') || '';
    const { code, number } = parsePhone(admin.phone);

    setEditingAdmin(admin);
    setEditFormData({
      firstName,
      lastName,
      phoneCountryCode: code,
      phoneNumber: number,
      branchId: admin.branch?.id || '',
      isDefaultAdmin: admin.isDefaultAdmin,
      status: admin.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    });
  };

  // Submit Edit Clinic Admin
  const handleUpdateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdmin) return;

    try {
      setSubmitting(true);
      await api.patch(`/clinic/users/admin/${editingAdmin.id}`, editFormData);
      toast.success(
        t('clinicAdmin.alerts.updateSuccess', 'Clinic Administrator updated successfully'),
      );
      setEditingAdmin(null);
      loadData(true);
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('clinicAdmin.alerts.updateFailed', 'Failed to update Clinic Administrator');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  // Resend Invite Email
  const handleResendInvite = async (admin: ClinicAdminRecord) => {
    try {
      setResendingId(admin.id);
      await api.post(`/clinic/users/admin/${admin.id}/resend-invite`);
      toast.success(
        t('clinicAdmin.alerts.resendSuccess', {
          email: admin.email,
          defaultValue: `Invitation email resent to ${admin.email}`,
        }),
      );
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('clinicAdmin.alerts.resendFailed', 'Failed to resend invitation email');
      toast.error(msg);
    } finally {
      setResendingId(null);
    }
  };

  const renderStatusBadge = (status: ClinicAdminRecord['status']) => (
    <StageBadge
      variant={status === 'ACTIVE' ? 'emerald' : status === 'INVITED' ? 'amber' : 'rose'}
      size="sm"
      showDot
    >
      {status}
    </StageBadge>
  );

  const renderRowActions = (admin: ClinicAdminRecord, isMobile = false) => {
    const dim = isMobile ? '!min-h-[40px] !min-w-[40px]' : '';
    const isOwnerAccount = Boolean(admin.isOwner);
    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        <Tooltip
          content={
            isOwnerAccount
              ? t('clinicAdmin.ownerProtectedTooltip', 'Organization Owner roles are managed in Organization Settings.')
              : t('clinicAdmin.actions.resendInvite', 'Resend Welcome Email')
          }
        >
          <span className="inline-flex">
            <ActionWellButton
              icon={
                <Send size={14} className={resendingId === admin.id ? 'animate-spin' : ''} />
              }
              variant={isOwnerAccount ? 'slate' : 'blue'}
              label={t('clinicAdmin.actions.resendInvite', 'Resend Welcome Email')}
              onClick={() => !isOwnerAccount && handleResendInvite(admin)}
              disabled={isOwnerAccount || resendingId === admin.id}
              className={`${dim} ${isOwnerAccount ? 'opacity-45 pointer-events-none' : ''}`}
            />
          </span>
        </Tooltip>

        {isTenantAdmin && (
          <Tooltip
            content={
              isOwnerAccount
                ? t('clinicAdmin.ownerProtectedTooltip', 'Organization Owner roles are managed in Organization Settings.')
                : t('clinicAdmin.actions.edit', 'Edit Administrator')
            }
          >
            <span className="inline-flex">
              <ActionWellButton
                icon={<Edit2 size={14} />}
                variant={isOwnerAccount ? 'slate' : 'amber'}
                label={t('clinicAdmin.actions.edit', 'Edit Administrator')}
                onClick={() => !isOwnerAccount && handleOpenEdit(admin)}
                disabled={isOwnerAccount}
                className={`${dim} ${isOwnerAccount ? 'opacity-45 pointer-events-none' : ''}`}
              />
            </span>
          </Tooltip>
        )}

        {isTenantAdmin && (
          <Tooltip content={t('clinicAdmin.actions.deleteDisabledTooltip')}>
            <span className="inline-flex">
              <ActionWellButton
                icon={<Trash2 size={14} />}
                variant="slate"
                label={t('clinicAdmin.actions.deleteDisabledTooltip')}
                disabled
                aria-disabled="true"
                className={`${dim} opacity-45 pointer-events-none`}
              />
            </span>
          </Tooltip>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header */}
      <PageHeader
        title={t('clinicAdmin.pageTitle', 'Clinic Administrators')}
        subtitle={t(
          'clinicAdmin.pageSubtitle',
          'Manage clinic administrators, branch assignments, and administrative access.',
        )}
        leadingIcon={<IconWell icon="verified_user" variant="blue" size="lg" />}
        onRefresh={() => {
          loadData(false);
          reg.refreshRegistrationWorkflow();
        }}
        refreshing={loading || reg.requestsLoading}
        elevated
        actions={
          isTenantAdmin ? (
            <button
              type="button"
              className="ui-btn-primary w-full sm:w-auto"
              onClick={handleOpenCreateModal}
            >
              <Plus size={16} />
              <span>{t('clinicAdmin.addAdminBtn', 'Add Clinic Admin')}</span>
            </button>
          ) : undefined
        }
      />

      {/* QR Self-Registration Banner & View Tabs (Tenant Admin) */}
      {isTenantAdmin && (
        <>
          <UserRegistrationQrBanner
            qrInfo={reg.qrInfo}
            loading={reg.qrLoading}
            pendingCount={reg.counts.pending}
            onOpenQrModal={() => reg.setQrModalOpen(true)}
            onViewIncomingRequests={() => reg.setActiveTab('incoming')}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedTabs<UserManagementTab>
              value={reg.activeTab}
              onChange={reg.setActiveTab}
              items={[
                {
                  key: 'directory',
                  label: t('userRegistration.tabs.directory'),
                  icon: <Users size={15} />,
                  count: admins.length,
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
        </>
      )}

      {isTenantAdmin && reg.activeTab === 'incoming' ? (
        <UserIncomingRequestsTab
          targetRole="CLINIC_ADMIN"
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
          showBranchFilter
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
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('clinicAdmin.pageTitle', 'Clinic Administrators')}
          value={stats.total}
          icon="groups"
          variant="blue"
        />
        <KpiStatCard
          label={t('common.active', 'Active')}
          value={stats.active}
          icon="check_circle"
          variant="emerald"
        />
        <KpiStatCard
          label={t('clinicAdmin.defaultAdminBadge', 'Default Admin')}
          value={stats.defaultCount}
          icon="star"
          variant="amber"
        />
      </div>

      {/* Search & Branch Filter */}
      <TableFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t(
          'clinicAdmin.searchPlaceholder',
          'Search administrator by name, email, phone...',
        )}
        dropdownFilters={
          <div className="w-full sm:w-[240px]">
            <SearchableSelect
              options={branchFilterOptions}
              value={selectedBranchFilter}
              onChange={(val) => setSelectedBranchFilter(val)}
              placeholder={t('clinicAdmin.filterBranch', 'Filter by Branch')}
              icon={<Building2 size={15} />}
            />
          </div>
        }
      />

      {/* Admins Table + Mobile Cards + Pagination */}
      <DataTableShell
        loading={loading}
        isEmpty={!loading && paginatedAdmins.length === 0}
        emptyState={{
          icon: 'groups',
          title: t('clinicAdmin.table.emptyTitle', 'No Clinic Administrators Found'),
          description:
            search || selectedBranchFilter !== 'all'
              ? t('clinicAdmin.table.emptyFilter', 'Try adjusting your search or branch filters.')
              : t(
                  'clinicAdmin.table.emptyHelp',
                  'Click "Add Clinic Admin" to provision your first branch administrator.',
                ),
          action:
            isTenantAdmin && !search && selectedBranchFilter === 'all' ? (
              <button
                type="button"
                className="ui-btn-primary"
                onClick={handleOpenCreateModal}
              >
                <Plus size={16} />
                <span>{t('clinicAdmin.addAdminBtn', 'Add Clinic Admin')}</span>
              </button>
            ) : undefined,
        }}
        pagination={
          filteredAdmins.length > 0
            ? {
                currentPage,
                totalPages,
                totalItems: filteredAdmins.length,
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
        mobileCards={paginatedAdmins.map((admin) => (
          <div key={admin.id} className="p-4 space-y-3 bg-light-surface">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-body-sm shrink-0 overflow-hidden ${
                    admin.isDefaultAdmin
                      ? 'bg-stage-amber-bg text-stage-amber-text border border-stage-amber-border'
                      : 'bg-stage-blue-bg text-stage-blue-text border border-stage-blue-border'
                  }`}
                >
                  {admin.avatarUrl ? (
                    <img
                      src={admin.avatarUrl}
                      alt={admin.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    admin.name.charAt(0).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-body text-body-md font-semibold text-light-on-surface truncate">
                    {admin.name}
                  </div>
                  <div className="font-body text-label-md text-light-on-surface-variant truncate">
                    {admin.isDefaultAdmin
                      ? t('clinicAdmin.rolePrimary', 'Primary Administrator')
                      : t('clinicAdmin.roleBranch', 'Branch Administrator')}
                  </div>
                </div>
              </div>
              {renderStatusBadge(admin.status)}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {admin.isOwner && (
                <StageBadge variant="violet" size="sm">
                  {t('clinicAdmin.ownerBadge', 'Owner')}
                </StageBadge>
              )}
              {admin.isDefaultAdmin ? (
                <StageBadge variant="amber" size="sm">
                  <Star size={11} className="inline shrink-0" />
                  <span>{t('clinicAdmin.defaultAdminBadge', 'Default Admin')}</span>
                </StageBadge>
              ) : (
                <StageBadge variant="blue" size="sm">
                  {t('clinicAdmin.secondaryAdminBadge', 'Clinic Admin')}
                </StageBadge>
              )}
              {admin.branch && (
                <StageBadge variant="slate" size="sm">
                  {admin.branch.name}
                  {admin.branch.code ? ` (${admin.branch.code})` : ''}
                </StageBadge>
              )}
            </div>

            <div className="space-y-1 font-body text-body-sm text-light-on-surface-variant">
              <div className="flex items-center gap-1.5 truncate">
                <Mail size={13} className="shrink-0" />
                <span className="truncate">{admin.email}</span>
              </div>
              {admin.phone && (
                <div className="flex items-center gap-1.5 font-mono">
                  <Phone size={13} className="shrink-0" />
                  <span>{admin.phone}</span>
                </div>
              )}
            </div>

            <div className="pt-2.5 border-t border-hairline-border flex items-center justify-between gap-2">
              <span className="font-mono text-label-md text-light-on-surface-variant tabular-nums">
                {formatDate(admin.createdAt)}
              </span>
              {renderRowActions(admin, true)}
            </div>
          </div>
        ))}
      >
        <table className="w-full min-w-[920px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicAdmin.table.administrator', 'Administrator')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicAdmin.table.contact', 'Contact')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicAdmin.table.branch', 'Assigned Branch')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicAdmin.table.roleType', 'Role / Level')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                {t('clinicAdmin.table.status', 'Status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicAdmin.table.created', 'Joined')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                {t('clinicAdmin.table.actions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {paginatedAdmins.map((admin) => (
              <tr
                key={admin.id}
                className="hover:bg-slate-well/60 transition-colors duration-state-change"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-body-sm shrink-0 overflow-hidden ${
                        admin.isDefaultAdmin
                          ? 'bg-stage-amber-bg text-stage-amber-text border border-stage-amber-border'
                          : 'bg-stage-blue-bg text-stage-blue-text border border-stage-blue-border'
                      }`}
                    >
                      {admin.avatarUrl ? (
                        <img
                          src={admin.avatarUrl}
                          alt={admin.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        admin.name.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-body text-body-md font-semibold text-light-on-surface">
                        {admin.name}
                      </div>
                      <div className="font-body text-label-md text-light-on-surface-variant">
                        {admin.isDefaultAdmin
                          ? t('clinicAdmin.rolePrimary', 'Primary Administrator')
                          : t('clinicAdmin.roleBranch', 'Branch Administrator')}
                      </div>
                    </div>
                  </div>
                </td>

                <td className="px-4 py-3">
                  <div className="flex flex-col gap-1 font-body text-body-sm text-light-on-surface-variant">
                    <span className="inline-flex items-center gap-1.5">
                      <Mail size={13} className="shrink-0" />
                      <span>{admin.email}</span>
                    </span>
                    {admin.phone && (
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <Phone size={13} className="shrink-0" />
                        <span>{admin.phone}</span>
                      </span>
                    )}
                  </div>
                </td>

                <td className="px-4 py-3">
                  {admin.branch ? (
                    <div className="inline-flex items-center gap-1.5 flex-wrap">
                      <Building2 size={14} className="text-light-primary shrink-0" />
                      <span className="font-body text-body-sm font-semibold text-light-on-surface">
                        {admin.branch.name}
                      </span>
                      {admin.branch.code && (
                        <StageBadge variant="slate" size="sm" mono>
                          {admin.branch.code}
                        </StageBadge>
                      )}
                    </div>
                  ) : (
                    <span className="text-light-on-surface-variant">—</span>
                  )}
                </td>

                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {admin.isOwner && (
                      <StageBadge variant="violet" size="sm">
                        {t('clinicAdmin.ownerBadge', 'Owner')}
                      </StageBadge>
                    )}
                    {admin.isDefaultAdmin ? (
                      <StageBadge variant="amber" size="sm">
                        <Star size={11} className="inline shrink-0" />
                        <span>{t('clinicAdmin.defaultAdminBadge', 'Default Admin')}</span>
                      </StageBadge>
                    ) : (
                      <StageBadge variant="blue" size="sm">
                        {t('clinicAdmin.secondaryAdminBadge', 'Clinic Admin')}
                      </StageBadge>
                    )}
                  </div>
                </td>

                <td className="px-4 py-3 text-center">{renderStatusBadge(admin.status)}</td>

                <td className="px-4 py-3">
                  <span className="font-mono text-label-md text-light-on-surface-variant tabular-nums whitespace-nowrap">
                    {formatDate(admin.createdAt)}
                  </span>
                </td>

                <td className="px-4 py-3 text-right">{renderRowActions(admin)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>
        </>
      )}

      {/* QR REGISTRATION MODALS */}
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

      {/* CREATE CLINIC ADMIN MODAL */}
      <ModalShell
        isOpen={showCreateModal}
        onClose={() => !submitting && setShowCreateModal(false)}
        disableClose={submitting}
        size="md"
        zIndex={1050}
        icon={<ShieldCheck size={18} />}
        iconVariant="blue"
        title={t('clinicAdmin.createModal.title', 'Invite Clinic Administrator')}
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => setShowCreateModal(false)}
              disabled={submitting}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="clinic-admin-create-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                  <span>{t('common.sending', 'Sending Invite...')}</span>
                </>
              ) : (
                <>
                  <Send size={15} />
                  <span>{t('clinicAdmin.modal.sendInviteBtn', 'Send Welcome Invite')}</span>
                </>
              )}
            </button>
          </>
        }
      >
        <form id="clinic-admin-create-form" onSubmit={handleCreateAdmin} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('clinicAdmin.modal.firstName', 'First Name')}{' '}
                <span className="text-light-error">*</span>
              </label>
              <input
                type="text"
                className="ui-input"
                placeholder="e.g. Maria"
                value={createFormData.firstName}
                onChange={(e) =>
                  setCreateFormData({ ...createFormData, firstName: e.target.value })
                }
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('clinicAdmin.modal.lastName', 'Last Name')}
              </label>
              <input
                type="text"
                className="ui-input"
                placeholder="e.g. Gonzalez"
                value={createFormData.lastName}
                onChange={(e) =>
                  setCreateFormData({ ...createFormData, lastName: e.target.value })
                }
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicAdmin.modal.email', 'Email Address')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <input
              type="email"
              className="ui-input"
              placeholder="maria.gonzalez@clinic.com"
              value={createFormData.email}
              onChange={(e) => setCreateFormData({ ...createFormData, email: e.target.value })}
              required
            />
            <p className="font-body text-label-md text-light-on-surface-variant">
              {t(
                'clinicAdmin.modal.emailHelp',
                'A welcome invite with password setup instructions will be dispatched to this address.',
              )}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicAdmin.modal.phone', 'Phone Number')}
            </label>
            <div className="flex items-center gap-2">
              <div className="w-[90px] shrink-0">
                <SearchableSelect
                  options={COUNTRY_DIALING_CODES}
                  value={createFormData.phoneCountryCode}
                  onChange={(val) =>
                    setCreateFormData({ ...createFormData, phoneCountryCode: val })
                  }
                />
              </div>
              <input
                type="tel"
                className="ui-input flex-1"
                placeholder="55 1234 5678"
                value={createFormData.phoneNumber}
                onChange={(e) =>
                  setCreateFormData({ ...createFormData, phoneNumber: e.target.value })
                }
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicAdmin.modal.branch', 'Assigned Branch')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <SearchableSelect
              options={branchOptions}
              value={createFormData.branchId}
              onChange={(val) => setCreateFormData({ ...createFormData, branchId: val })}
              placeholder={t('clinicAdmin.modal.selectBranch', 'Select branch...')}
            />
          </div>

          <AlertBanner
            variant={isFirstAdminForSelectedBranch ? 'amber' : 'slate'}
            icon={
              <input
                type="checkbox"
                id="isDefaultAdminCreate"
                checked={createFormData.isDefaultAdmin}
                disabled={isFirstAdminForSelectedBranch}
                onChange={(e) =>
                  setCreateFormData({ ...createFormData, isDefaultAdmin: e.target.checked })
                }
                className={`ui-checkbox mt-0.5 ${
                  isFirstAdminForSelectedBranch ? 'cursor-not-allowed' : 'cursor-pointer'
                }`}
              />
            }
            title={t('clinicAdmin.modal.defaultAdminLabel', 'Set as Default Clinic Admin')}
            message={
              <label
                htmlFor="isDefaultAdminCreate"
                className={isFirstAdminForSelectedBranch ? 'cursor-not-allowed' : 'cursor-pointer'}
              >
                {isFirstAdminForSelectedBranch
                  ? t(
                      'clinicAdmin.modal.firstAdminAutoDefaultNote',
                      'First administrator for this branch is automatically designated as the Default Admin.',
                    )
                  : t(
                      'clinicAdmin.modal.defaultAdminNote',
                      'Every branch must have one default administrator. Selecting this will assign this administrator as the primary branch head.',
                    )}
              </label>
            }
          />
        </form>
      </ModalShell>

      {/* EDIT CLINIC ADMIN MODAL */}
      <ModalShell
        isOpen={Boolean(editingAdmin)}
        onClose={() => !submitting && setEditingAdmin(null)}
        disableClose={submitting}
        size="md"
        zIndex={1050}
        icon={<Edit2 size={18} />}
        iconVariant="blue"
        title={t('clinicAdmin.editModal.title', 'Edit Clinic Administrator')}
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => setEditingAdmin(null)}
              disabled={submitting}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="clinic-admin-edit-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submitting}
            >
              {submitting ? t('common.saving', 'Saving...') : t('common.saveChanges', 'Save Changes')}
            </button>
          </>
        }
      >
        <form id="clinic-admin-edit-form" onSubmit={handleUpdateAdmin} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('clinicAdmin.modal.firstName', 'First Name')}
              </label>
              <input
                type="text"
                className="ui-input"
                value={editFormData.firstName}
                onChange={(e) =>
                  setEditFormData({ ...editFormData, firstName: e.target.value })
                }
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('clinicAdmin.modal.lastName', 'Last Name')}
              </label>
              <input
                type="text"
                className="ui-input"
                value={editFormData.lastName}
                onChange={(e) =>
                  setEditFormData({ ...editFormData, lastName: e.target.value })
                }
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicAdmin.modal.phone', 'Phone Number')}
            </label>
            <div className="flex items-center gap-2">
              <div className="w-[90px] shrink-0">
                <SearchableSelect
                  options={COUNTRY_DIALING_CODES}
                  value={editFormData.phoneCountryCode}
                  onChange={(val) =>
                    setEditFormData({ ...editFormData, phoneCountryCode: val })
                  }
                />
              </div>
              <input
                type="tel"
                className="ui-input flex-1"
                value={editFormData.phoneNumber}
                onChange={(e) =>
                  setEditFormData({ ...editFormData, phoneNumber: e.target.value })
                }
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicAdmin.modal.branch', 'Assigned Branch')}
            </label>
            <SearchableSelect
              options={branchOptions}
              value={editFormData.branchId}
              onChange={(val) => setEditFormData({ ...editFormData, branchId: val })}
            />
          </div>

          <label
            htmlFor="isDefaultAdminEdit"
            className="flex items-center gap-2.5 p-3 rounded-lg bg-light-surface-container-low border border-hairline-border cursor-pointer font-label text-label-lg font-semibold text-light-on-surface"
          >
            <input
              type="checkbox"
              id="isDefaultAdminEdit"
              checked={editFormData.isDefaultAdmin}
              onChange={(e) =>
                setEditFormData({ ...editFormData, isDefaultAdmin: e.target.checked })
              }
              className="ui-checkbox"
            />
            <span>
              {t('clinicAdmin.modal.defaultAdminLabel', 'Set as Default Clinic Admin for this Branch')}
            </span>
          </label>
        </form>
      </ModalShell>
    </div>
  );
};
