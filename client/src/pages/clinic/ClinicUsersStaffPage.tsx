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
  UserCheck,
  Plus,
  Building2,
  Mail,
  Phone,
  Send,
  Trash2,
  Edit2,
  ShieldAlert,
  Users,
  Inbox,
} from 'lucide-react';

interface ClinicStaffRecord {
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
  roles: string[];
}

export const ClinicUsersStaffPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const isClinicAdmin = Boolean(
    !isTenantAdmin &&
      user?.roles?.some((r) => {
        const lower = r.toLowerCase();
        return lower === 'clinic admin' || lower === 'clinic-admin';
      }),
  );

  const [staffList, setStaffList] = useState<ClinicStaffRecord[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState('all');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingStaff, setEditingStaff] = useState<ClinicStaffRecord | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);

  // Create Form State
  const [createFormData, setCreateFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phoneCountryCode: DEFAULT_COUNTRY_DIALING_CODE,
    phoneNumber: '',
    roleTitle: '',
  });

  // Edit Form State
  const [editFormData, setEditFormData] = useState({
    firstName: '',
    lastName: '',
    phoneCountryCode: DEFAULT_COUNTRY_DIALING_CODE,
    phoneNumber: '',
    roleTitle: '',
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
  });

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

  const loadData = async (isBackground = false) => {
    try {
      if (!isBackground) {
        setLoading(true);
      }
      const [staffRes, branchesRes] = await Promise.allSettled([
        api.get('/clinic/users/staff', {
          params: {
            branchId:
              isTenantAdmin && selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined,
            search: debouncedSearch.trim() || undefined,
          },
        }),
        api.get('/branches', {
          params: { moduleKey: 'CLINIC' },
        }),
      ]);

      if (staffRes.status === 'fulfilled') {
        setStaffList(staffRes.value.data || []);
      }
      if (branchesRes.status === 'fulfilled') {
        setBranches(branchesRes.value.data || []);
      }
    } catch (e) {
      console.error('Failed to load clinic staff:', e);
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

  const canViewStaffRequests = Boolean(isClinicAdmin || isTenantAdmin || user?.isSuperAdmin);

  const reg = useUserRegistrationWorkflow({
    targetRole: 'CLINIC_STAFF',
    canViewRequests: canViewStaffRequests,
    canManageQr: isClinicAdmin,
    onUserApproved: () => loadData(true),
  });

  const branchFilterOptions: SearchableSelectOption[] = useMemo(() => {
    return [
      { value: 'all', label: t('clinicStaff.allBranches', 'All Branches') },
      ...branches.map((b) => ({
        value: b.id,
        label: `${b.name} ${b.code ? `(${b.code})` : ''}`,
      })),
    ];
  }, [branches, t]);

  // Filtered & Paginated Staff
  const filteredStaff = useMemo(() => {
    const q = search.toLowerCase().trim();
    return staffList.filter((s) => {
      const matchesBranch =
        selectedBranchFilter === 'all' || s.branch?.id === selectedBranchFilter;
      const matchesSearch =
        !q ||
        s.name?.toLowerCase().includes(q) ||
        s.email?.toLowerCase().includes(q) ||
        (s.phone && s.phone.toLowerCase().includes(q)) ||
        (s.branch?.name && s.branch.name.toLowerCase().includes(q)) ||
        (s.branch?.code && s.branch.code.toLowerCase().includes(q));

      return matchesBranch && matchesSearch;
    });
  }, [staffList, selectedBranchFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredStaff.length / pageSize));
  const paginatedStaff = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredStaff.slice(start, start + pageSize);
  }, [filteredStaff, currentPage, pageSize]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedBranchFilter]);

  const stats = useMemo(() => {
    const total = staffList.length;
    const active = staffList.filter((s) => s.status === 'ACTIVE').length;
    const invited = staffList.filter((s) => s.status === 'INVITED').length;
    return { total, active, invited };
  }, [staffList]);

  const handleOpenCreateModal = () => {
    setCreateFormData({
      firstName: '',
      lastName: '',
      email: '',
      phoneCountryCode: '+52',
      phoneNumber: '',
      roleTitle: '',
    });
    setShowCreateModal(true);
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!createFormData.firstName.trim()) {
      toast.error(t('clinicStaff.modal.firstNameRequired', 'First name is required'));
      return;
    }
    if (!createFormData.lastName.trim()) {
      toast.error(t('clinicStaff.modal.lastNameRequired', 'Last name is required'));
      return;
    }
    if (!createFormData.email.trim()) {
      toast.error(t('clinicStaff.modal.emailRequired', 'Email is required'));
      return;
    }

    try {
      setSubmitting(true);
      await api.post('/clinic/users/staff', createFormData);
      toast.success(
        t('clinicStaff.alerts.createSuccess', {
          name: `${createFormData.firstName} ${createFormData.lastName}`.trim(),
          defaultValue: 'Clinic Staff member added successfully. Welcome email dispatched.',
        }),
        t('clinicStaff.modal.createTitle', 'Staff Member Added'),
      );
      setShowCreateModal(false);
      loadData(true);
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('clinicStaff.alerts.createFailed', 'Failed to create Staff member');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenEdit = (staff: ClinicStaffRecord) => {
    const parts = staff.name.split(' ');
    const firstName = parts[0] || '';
    const lastName = parts.slice(1).join(' ') || '';
    const { code, number } = parsePhone(staff.phone);

    setEditingStaff(staff);
    setEditFormData({
      firstName,
      lastName,
      phoneCountryCode: code,
      phoneNumber: number,
      roleTitle: '',
      status: staff.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    });
  };

  const handleUpdateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;

    try {
      setSubmitting(true);
      await api.patch(`/clinic/users/staff/${editingStaff.id}`, editFormData);
      toast.success(
        t('clinicStaff.alerts.updateSuccess', 'Clinic Staff profile updated successfully'),
      );
      setEditingStaff(null);
      loadData(true);
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('clinicStaff.alerts.updateFailed', 'Failed to update Staff member');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendInvite = async (staff: ClinicStaffRecord) => {
    try {
      setResendingId(staff.id);
      await api.post(`/clinic/users/staff/${staff.id}/resend-invite`);
      toast.success(
        t('clinicStaff.alerts.resendSuccess', {
          email: staff.email,
          defaultValue: `Invitation email resent to ${staff.email}`,
        }),
      );
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('clinicStaff.alerts.resendFailed', 'Failed to resend invitation email');
      toast.error(msg);
    } finally {
      setResendingId(null);
    }
  };

  const renderStatusBadge = (status: ClinicStaffRecord['status']) => (
    <StageBadge
      variant={status === 'ACTIVE' ? 'emerald' : status === 'INVITED' ? 'amber' : 'rose'}
      size="sm"
      showDot
    >
      {status}
    </StageBadge>
  );

  const renderRowActions = (staff: ClinicStaffRecord, isMobile = false) => {
    const dim = isMobile ? '!min-h-[40px] !min-w-[40px]' : '';
    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        <Tooltip content={t('clinicStaff.actions.resendInvite', 'Resend Welcome Email')}>
          <ActionWellButton
            icon={
              <Send size={14} className={resendingId === staff.id ? 'animate-spin' : ''} />
            }
            variant="blue"
            label={t('clinicStaff.actions.resendInvite', 'Resend Welcome Email')}
            onClick={() => handleResendInvite(staff)}
            disabled={resendingId === staff.id}
            className={dim}
          />
        </Tooltip>

        {(isClinicAdmin || isTenantAdmin) && (
          <Tooltip content={t('clinicStaff.actions.edit', 'Edit Profile')}>
            <ActionWellButton
              icon={<Edit2 size={14} />}
              variant="amber"
              label={t('clinicStaff.actions.edit', 'Edit Profile')}
              onClick={() => handleOpenEdit(staff)}
              className={dim}
            />
          </Tooltip>
        )}

        {(isClinicAdmin || isTenantAdmin) && (
          <Tooltip content={t('clinicStaff.actions.deleteDisabledTooltip')}>
            <span className="inline-flex">
              <ActionWellButton
                icon={<Trash2 size={14} />}
                variant="slate"
                label={t('clinicStaff.actions.deleteDisabledTooltip')}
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
        title={t('clinicStaff.pageTitle', 'Clinic Staff Members')}
        subtitle={t(
          'clinicStaff.pageSubtitle',
          'Manage dental assistants, hygienists, receptionists, and frontline personnel.',
        )}
        leadingIcon={<IconWell icon="badge" variant="blue" size="lg" />}
        onRefresh={() => {
          loadData(false);
          reg.refreshRegistrationWorkflow();
        }}
        refreshing={loading || reg.requestsLoading}
        elevated
        actions={
          isTenantAdmin ? (
            <Tooltip
              content={t(
                'clinicStaff.rule1Notice',
                'Tenant Admins cannot create Staff users. Staff must be created by the branch Clinic Admin.',
              )}
            >
              <span className="inline-block w-full sm:w-auto">
                <button
                  type="button"
                  className="ui-btn-secondary w-full sm:w-auto opacity-60 cursor-not-allowed"
                  disabled
                >
                  <ShieldAlert size={16} />
                  <span>{t('clinicStaff.addStaffBtn', 'Add Staff Member')}</span>
                </button>
              </span>
            </Tooltip>
          ) : (
            <button
              type="button"
              className="ui-btn-primary w-full sm:w-auto"
              onClick={handleOpenCreateModal}
            >
              <Plus size={16} />
              <span>{t('clinicStaff.addStaffBtn', 'Add Staff Member')}</span>
            </button>
          )
        }
      />

      {/* QR Self-Registration Banner & View Tabs */}
      {isClinicAdmin && (
        <UserRegistrationQrBanner
          qrInfo={reg.qrInfo}
          loading={reg.qrLoading}
          pendingCount={reg.counts.pending}
          onOpenQrModal={() => reg.setQrModalOpen(true)}
          onViewIncomingRequests={() => reg.setActiveTab('incoming')}
        />
      )}

      {canViewStaffRequests && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs<UserManagementTab>
            value={reg.activeTab}
            onChange={reg.setActiveTab}
            items={[
              {
                key: 'directory',
                label: t('userRegistration.tabs.directory'),
                icon: <Users size={15} />,
                count: staffList.length,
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

      {canViewStaffRequests && reg.activeTab === 'incoming' ? (
        <UserIncomingRequestsTab
          targetRole="CLINIC_STAFF"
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
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('clinicStaff.pageTitle', 'Clinic Staff Members')}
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
          label={t('common.invited', 'Invited')}
          value={stats.invited}
          icon="mail"
          variant="amber"
        />
      </div>

      {/* Control Bar */}
      <TableFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t(
          'clinicStaff.searchPlaceholder',
          'Search staff by name, email, phone...',
        )}
        dropdownFilters={
          isTenantAdmin ? (
            <div className="w-full sm:w-[240px]">
              <SearchableSelect
                options={branchFilterOptions}
                value={selectedBranchFilter}
                onChange={(val) => setSelectedBranchFilter(val)}
                placeholder={t('clinicStaff.filterBranch', 'Filter by Branch')}
                icon={<Building2 size={15} />}
              />
            </div>
          ) : user?.availableBranches && user.availableBranches.length > 0 ? (
            <StageBadge variant="blue" size="md">
              <Building2 size={14} className="shrink-0" />
              <span>{user.availableBranches[0]?.name}</span>
            </StageBadge>
          ) : undefined
        }
      />

      {/* Staff Table + Mobile Cards + Pagination */}
      <DataTableShell
        loading={loading}
        isEmpty={!loading && paginatedStaff.length === 0}
        emptyState={{
          icon: 'groups',
          title: t('clinicStaff.table.emptyTitle', 'No Clinic Staff Found'),
          description: isClinicAdmin
            ? t(
                'clinicStaff.table.emptyAdminHelp',
                'Click "+ Add Staff Member" to invite your first dental team member.',
              )
            : t(
                'clinicStaff.table.emptyTenantHelp',
                'Staff members are created and managed by the Clinic Admin of each branch.',
              ),
          action:
            !isTenantAdmin && !search ? (
              <button
                type="button"
                className="ui-btn-primary"
                onClick={handleOpenCreateModal}
              >
                <Plus size={16} />
                <span>{t('clinicStaff.addStaffBtn', 'Add Staff Member')}</span>
              </button>
            ) : undefined,
        }}
        pagination={
          filteredStaff.length > 0
            ? {
                currentPage,
                totalPages,
                totalItems: filteredStaff.length,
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
        mobileCards={paginatedStaff.map((staff) => (
          <div key={staff.id} className="p-4 space-y-3 bg-light-surface">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-stage-blue-bg text-stage-blue-text border border-stage-blue-border flex items-center justify-center font-bold text-body-sm shrink-0 overflow-hidden">
                  {staff.avatarUrl ? (
                    <img
                      src={staff.avatarUrl}
                      alt={staff.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    staff.name.charAt(0).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-body text-body-md font-semibold text-light-on-surface truncate">
                    {staff.name}
                  </div>
                  <div className="font-body text-label-md text-light-on-surface-variant truncate">
                    {staff.roles?.[0] || t('clinicStaff.roleStaff', 'Staff Member')}
                  </div>
                </div>
              </div>
              {renderStatusBadge(staff.status)}
            </div>

            <div className="space-y-1 font-body text-body-sm text-light-on-surface-variant">
              <div className="flex items-center gap-1.5 truncate">
                <Mail size={13} className="shrink-0" />
                <span className="truncate">{staff.email}</span>
              </div>
              {staff.phone && (
                <div className="flex items-center gap-1.5 font-mono">
                  <Phone size={13} className="shrink-0" />
                  <span>{staff.phone}</span>
                </div>
              )}
              {staff.branch && (
                <div className="pt-1">
                  <StageBadge variant="slate" size="sm">
                    <Building2 size={12} className="shrink-0" />
                    <span>{staff.branch.name}</span>
                  </StageBadge>
                </div>
              )}
            </div>

            <div className="pt-2.5 border-t border-hairline-border flex items-center justify-between gap-2">
              <span className="font-mono text-label-md text-light-on-surface-variant tabular-nums">
                {formatDate(staff.createdAt)}
              </span>
              {renderRowActions(staff, true)}
            </div>
          </div>
        ))}
      >
        <table className="w-full min-w-[820px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicStaff.table.staffMember', 'Staff Member')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicStaff.table.contact', 'Contact')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicStaff.table.branch', 'Branch')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                {t('clinicStaff.table.status', 'Status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicStaff.table.joined', 'Joined')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                {t('clinicStaff.table.actions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {paginatedStaff.map((staff) => (
              <tr
                key={staff.id}
                className="hover:bg-slate-well/60 transition-colors duration-state-change"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-stage-blue-bg text-stage-blue-text border border-stage-blue-border flex items-center justify-center font-bold text-body-sm shrink-0 overflow-hidden">
                      {staff.avatarUrl ? (
                        <img
                          src={staff.avatarUrl}
                          alt={staff.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        staff.name.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-body text-body-md font-semibold text-light-on-surface">
                        {staff.name}
                      </div>
                      <div className="font-body text-label-md text-light-on-surface-variant">
                        {staff.roles?.[0] || t('clinicStaff.roleStaff', 'Staff Member')}
                      </div>
                    </div>
                  </div>
                </td>

                <td className="px-4 py-3">
                  <div className="flex flex-col gap-1 font-body text-body-sm text-light-on-surface-variant">
                    <span className="inline-flex items-center gap-1.5">
                      <Mail size={13} className="shrink-0" />
                      <span>{staff.email}</span>
                    </span>
                    {staff.phone && (
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <Phone size={13} className="shrink-0" />
                        <span>{staff.phone}</span>
                      </span>
                    )}
                  </div>
                </td>

                <td className="px-4 py-3">
                  {staff.branch ? (
                    <div className="inline-flex items-center gap-1.5">
                      <Building2 size={14} className="text-light-primary shrink-0" />
                      <span className="font-body text-body-sm font-semibold text-light-on-surface">
                        {staff.branch.name}
                      </span>
                    </div>
                  ) : (
                    <span className="text-light-on-surface-variant">—</span>
                  )}
                </td>

                <td className="px-4 py-3 text-center">{renderStatusBadge(staff.status)}</td>

                <td className="px-4 py-3">
                  <span className="font-mono text-label-md text-light-on-surface-variant tabular-nums whitespace-nowrap">
                    {formatDate(staff.createdAt)}
                  </span>
                </td>

                <td className="px-4 py-3 text-right">{renderRowActions(staff)}</td>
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

      {/* CREATE STAFF MODAL */}
      <ModalShell
        isOpen={showCreateModal}
        onClose={() => !submitting && setShowCreateModal(false)}
        disableClose={submitting}
        size="md"
        zIndex={1050}
        icon={<UserCheck size={18} />}
        iconVariant="blue"
        title={t('clinicStaff.createModal.title', 'Add Clinic Staff Member')}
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
              form="clinic-staff-create-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                  <span>{t('common.saving', 'Adding...')}</span>
                </>
              ) : (
                <>
                  <Send size={15} />
                  <span>{t('clinicStaff.modal.sendInviteBtn', 'Add & Send Invite')}</span>
                </>
              )}
            </button>
          </>
        }
      >
        <form id="clinic-staff-create-form" onSubmit={handleCreateStaff} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('clinicStaff.modal.firstName', 'First Name')}{' '}
                <span className="text-light-error">*</span>
              </label>
              <input
                type="text"
                className="ui-input"
                placeholder="e.g. Carlos"
                value={createFormData.firstName}
                onChange={(e) =>
                  setCreateFormData({ ...createFormData, firstName: e.target.value })
                }
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('clinicStaff.modal.lastName', 'Last Name')}{' '}
                <span className="text-light-error">*</span>
              </label>
              <input
                type="text"
                className="ui-input"
                placeholder="e.g. Ramirez"
                value={createFormData.lastName}
                onChange={(e) =>
                  setCreateFormData({ ...createFormData, lastName: e.target.value })
                }
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicStaff.modal.email', 'Email Address')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <input
              type="email"
              className="ui-input"
              placeholder="carlos.ramirez@clinic.com"
              value={createFormData.email}
              onChange={(e) => setCreateFormData({ ...createFormData, email: e.target.value })}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicStaff.modal.phone', 'Phone Number')}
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
                placeholder="55 9876 5432"
                value={createFormData.phoneNumber}
                onChange={(e) =>
                  setCreateFormData({ ...createFormData, phoneNumber: e.target.value })
                }
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicStaff.modal.roleTitle', 'Position / Department')}
            </label>
            <input
              type="text"
              className="ui-input"
              placeholder={t(
                'clinicStaff.modal.roleTitlePlaceholder',
                'e.g. Dental Assistant, Receptionist, Hygienist',
              )}
              value={createFormData.roleTitle}
              onChange={(e) =>
                setCreateFormData({ ...createFormData, roleTitle: e.target.value })
              }
            />
          </div>
        </form>
      </ModalShell>

      {/* EDIT STAFF MODAL */}
      <ModalShell
        isOpen={Boolean(editingStaff)}
        onClose={() => !submitting && setEditingStaff(null)}
        disableClose={submitting}
        size="md"
        zIndex={1050}
        icon={<Edit2 size={18} />}
        iconVariant="blue"
        title={t('clinicStaff.editModal.title', 'Edit Staff Profile')}
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => setEditingStaff(null)}
              disabled={submitting}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="clinic-staff-edit-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submitting}
            >
              {submitting ? t('common.saving', 'Saving...') : t('common.saveChanges', 'Save Changes')}
            </button>
          </>
        }
      >
        <form id="clinic-staff-edit-form" onSubmit={handleUpdateStaff} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('clinicStaff.modal.firstName', 'First Name')}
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
                {t('clinicStaff.modal.lastName', 'Last Name')}
              </label>
              <input
                type="text"
                className="ui-input"
                value={editFormData.lastName}
                onChange={(e) =>
                  setEditFormData({ ...editFormData, lastName: e.target.value })
                }
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicStaff.modal.phone', 'Phone Number')}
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
              {t('clinicStaff.modal.status', 'Status')}
            </label>
            <select
              className="ui-select w-full"
              value={editFormData.status}
              onChange={(e) =>
                setEditFormData({ ...editFormData, status: e.target.value as 'ACTIVE' | 'INACTIVE' })
              }
            >
              <option value="ACTIVE">{t('common.active', 'Active')}</option>
              <option value="INACTIVE">{t('common.inactive', 'Inactive')}</option>
            </select>
          </div>
        </form>
      </ModalShell>
    </div>
  );
};
