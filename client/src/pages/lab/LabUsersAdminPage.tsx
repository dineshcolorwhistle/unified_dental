import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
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
  StageBadge,
  IconWell,
  ActionWellButton,
  AlertBanner,
} from '../../components/ui';
import {
  Plus,
  Building2,
  Mail,
  Phone,
  Send,
  Trash2,
  Star,
  Clock,
} from 'lucide-react';

interface LabAdminRecord {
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

export const LabUsersAdminPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const [admins, setAdmins] = useState<LabAdminRecord[]>([]);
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
  const [resendingId, setResendingId] = useState<string | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phoneCountryCode: '+52',
    phoneNumber: '',
    branchId: '',
    isDefaultAdmin: false,
  });

  // Load Data
  const loadData = async () => {
    try {
      setLoading(true);
      const [adminsRes, branchesRes] = await Promise.allSettled([
        api.get('/lab/users/admin', {
          params: {
            branchId: selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined,
            search: search || undefined,
          },
        }),
        api.get('/branches', {
          params: { moduleKey: 'LAB' },
        }),
      ]);

      if (adminsRes.status === 'fulfilled') {
        setAdmins(adminsRes.value.data || []);
      }
      if (branchesRes.status === 'fulfilled') {
        const branchList = branchesRes.value.data || [];
        setBranches(branchList);
        if (!formData.branchId && branchList.length > 0) {
          const defaultBranch = branchList.find((b: any) => b.isDefault) || branchList[0];
          setFormData((prev) => ({ ...prev, branchId: defaultBranch.id }));
        }
      }
    } catch (e) {
      console.error('Failed to load lab admins:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.activeTenant?.id, selectedBranchFilter, search]);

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
      { value: 'all', label: t('labAdmin.allBranches') },
      ...branches.map((b) => ({
        value: b.id,
        label: `${b.name} ${b.code ? `(${b.code})` : ''}`,
      })),
    ];
  }, [branches, t]);

  // Filtered & Paginated Admins
  const filteredAdmins = useMemo(() => {
    return admins.filter((admin) => {
      const matchesBranch =
        selectedBranchFilter === 'all' || admin.branch?.id === selectedBranchFilter;
      const q = search.toLowerCase().trim();
      const matchesSearch =
        !q ||
        admin.name.toLowerCase().includes(q) ||
        admin.email.toLowerCase().includes(q) ||
        (admin.phone && admin.phone.toLowerCase().includes(q)) ||
        (admin.branch?.name && admin.branch.name.toLowerCase().includes(q));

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

  // Handle open modal with prerequisite verification
  const handleOpenCreateModal = () => {
    if (branches.length === 0) {
      toast.warning(t('labAdmin.branchRequired.description'), t('labAdmin.branchRequired.title'));
      return;
    }

    const defaultBranch = branches.find((b) => b.isDefault) || branches[0];
    setFormData({
      firstName: '',
      lastName: '',
      email: '',
      phoneCountryCode: '+52',
      phoneNumber: '',
      branchId: defaultBranch ? defaultBranch.id : '',
      isDefaultAdmin: false,
    });
    setShowCreateModal(true);
  };

  // Submit Handler for Create Admin
  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.firstName.trim()) {
      toast.error(t('labAdmin.alerts.firstNameRequired', 'First name is required'));
      return;
    }
    if (!formData.email.trim()) {
      toast.error(t('labAdmin.alerts.emailRequired', 'Email address is required'));
      return;
    }
    if (!formData.branchId) {
      toast.error(t('labAdmin.alerts.branchRequired', 'Branch selection is required'));
      return;
    }

    try {
      setSubmitting(true);
      await api.post('/lab/users/admin', formData);
      toast.success(
        t('labAdmin.alerts.createSuccess', {
          name: `${formData.firstName} ${formData.lastName}`.trim(),
        }),
        t('labAdmin.modal.title'),
      );
      setShowCreateModal(false);
      loadData();
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('labAdmin.alerts.createFailed');
      toast.error(msg, t('labAdmin.alerts.createFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  // Resend Invite Email
  const handleResendInvite = async (admin: LabAdminRecord) => {
    try {
      setResendingId(admin.id);
      await api.post(`/lab/users/admin/${admin.id}/resend-invite`);
      toast.success(
        t('labAdmin.alerts.resendSuccess', { email: admin.email }),
        t('labAdmin.table.resendTooltip'),
      );
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('labAdmin.alerts.resendFailed');
      toast.error(msg);
    } finally {
      setResendingId(null);
    }
  };

  // Stats Calculations
  const stats = useMemo(() => {
    const total = admins.length;
    const coveredBranches = new Set(admins.map((a) => a.branch?.id).filter(Boolean)).size;
    const defaultAdminsCount = admins.filter((a) => a.isDefaultAdmin).length;
    return { total, coveredBranches, defaultAdminsCount };
  }, [admins]);

  return (
    <div className="flex flex-col gap-5">
      {/* ───── Page Header ───── */}
      <PageHeader
        title={t('labAdmin.pageTitle')}
        subtitle={t('labAdmin.pageDesc')}
        leadingIcon={<IconWell icon="verified_user" variant="emerald" size="md" />}
        onRefresh={loadData}
        refreshing={loading}
        actions={
          isTenantAdmin ? (
            <button
              type="button"
              className="ui-btn-primary w-full sm:w-auto"
              onClick={handleOpenCreateModal}
            >
              <Plus size={16} />
              <span>{t('labAdmin.createBtn')}</span>
            </button>
          ) : (
            <Tooltip content={t('labAdmin.alerts.tenantAdminOnlyWarning')}>
              <button
                type="button"
                className="ui-btn-secondary opacity-55 cursor-not-allowed w-full sm:w-auto"
                disabled
              >
                <Plus size={16} />
                <span>{t('labAdmin.createBtn')}</span>
              </button>
            </Tooltip>
          )
        }
      />

      {/* ───── Branch Prerequisite Warning Banner (If 0 Branches) ───── */}
      {branches.length === 0 && !loading && (
        <AlertBanner
          variant="amber"
          icon="warning"
          title={t('labAdmin.branchRequired.title')}
          message={t('labAdmin.branchRequired.description')}
          action={
            <button
              type="button"
              className="ui-btn-primary shrink-0"
              onClick={() => navigate('/branches')}
            >
              <Building2 size={15} />
              <span>{t('labAdmin.branchRequired.createBranchBtn')}</span>
            </button>
          }
        />
      )}

      {/* ───── Summary Stats Cards ───── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('labAdmin.stats.totalAdmins')}
          value={stats.total}
          icon="groups"
          variant="emerald"
        />
        <KpiStatCard
          label={t('labAdmin.stats.assignedBranches')}
          value={`${stats.coveredBranches} / ${branches.length}`}
          icon="apartment"
          variant="blue"
        />
        <KpiStatCard
          label={t('labAdmin.stats.defaultAdmins')}
          value={stats.defaultAdminsCount}
          icon="star"
          variant="amber"
        />
      </div>

      {/* ───── Search & Filter Controls ───── */}
      <TableFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('labAdmin.searchPlaceholder')}
        dropdownFilters={
          <div className="w-full sm:w-[240px]">
            <SearchableSelect
              options={branchFilterOptions}
              value={selectedBranchFilter}
              onChange={(val) => setSelectedBranchFilter(val)}
              placeholder={t('labAdmin.filterBranch')}
              icon={<Building2 size={15} />}
            />
          </div>
        }
      />

      {/* ───── Lab Admins Data Table ───── */}
      <DataTableShell
        loading={loading}
        isEmpty={!loading && filteredAdmins.length === 0}
        emptyState={{
          icon: 'groups',
          title: t('labAdmin.table.noAdminsTitle'),
          description: t('labAdmin.table.noAdminsDesc'),
          action:
            isTenantAdmin && branches.length > 0 ? (
              <button
                type="button"
                className="ui-btn-primary"
                onClick={handleOpenCreateModal}
              >
                <Plus size={16} />
                <span>{t('labAdmin.table.createFirstBtn')}</span>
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
        mobileCards={paginatedAdmins.map((admin) => {
          const initials = admin.name
            ? admin.name
                .split(' ')
                .filter(Boolean)
                .map((n) => n[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()
            : 'LA';

          return (
            <div
              key={admin.id}
              className="rounded-xl border border-hairline-border bg-light-surface p-4 flex flex-col gap-3 shadow-bento"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-stage-emerald-bg text-stage-emerald-text flex items-center justify-center font-bold text-[13px] shrink-0">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-[14px] text-light-on-surface truncate">
                      {admin.name}
                    </div>
                    <div className="text-[12px] text-light-on-surface-variant truncate">
                      {admin.email}
                    </div>
                  </div>
                </div>
                <StageBadge
                  variant={
                    admin.status === 'ACTIVE'
                      ? 'emerald'
                      : admin.status === 'INVITED'
                        ? 'amber'
                        : 'rose'
                  }
                  size="sm"
                  showDot
                >
                  {admin.status === 'ACTIVE'
                    ? t('common.statusActive')
                    : admin.status === 'INVITED'
                      ? t('common.invited', 'Invited')
                      : t('common.statusInactive')}
                </StageBadge>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <StageBadge variant="emerald" size="sm">
                  {t('labUsers.labAdmin', 'Lab Admin')}
                </StageBadge>
                {admin.isDefaultAdmin && (
                  <StageBadge variant="amber" size="sm">
                    <span className="inline-flex items-center gap-1">
                      <Star size={10} />
                      <span>{t('labAdmin.table.defaultBadge')}</span>
                    </span>
                  </StageBadge>
                )}
                {admin.branch ? (
                  <StageBadge variant="slate" size="sm">
                    {admin.branch.name}
                    {admin.branch.code ? ` (${admin.branch.code})` : ''}
                  </StageBadge>
                ) : (
                  <span className="text-[12px] text-light-on-surface-variant">
                    {t('labAdmin.table.unassigned')}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap justify-between gap-2 text-[12px] text-light-on-surface-variant">
                <span>{admin.phone || '—'}</span>
                <span>{formatDate(admin.createdAt, { locale: user?.locale || 'en' })}</span>
              </div>

              {isTenantAdmin && (
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline-border">
                  <ActionWellButton
                    icon={<Send size={14} />}
                    label={t('labAdmin.table.resendTooltip')}
                    variant="blue"
                    onClick={() => handleResendInvite(admin)}
                    disabled={resendingId === admin.id}
                    className="!min-h-[40px] !min-w-[40px]"
                  />
                  <ActionWellButton
                    icon={<Trash2 size={14} />}
                    label={t('labAdmin.table.deleteDisabledTooltip')}
                    variant="slate"
                    disabled
                    aria-disabled="true"
                    className="!min-h-[40px] !min-w-[40px] opacity-40 pointer-events-none"
                  />
                </div>
              )}
            </div>
          );
        })}
      >
        <div className="overflow-x-auto">
          <table className="ui-data-table w-full min-w-[820px]">
            <thead>
              <tr>
                <th>{t('labAdmin.table.admin')}</th>
                <th>{t('labAdmin.table.contact')}</th>
                <th>{t('labAdmin.table.branch')}</th>
                <th>{t('labAdmin.table.role')}</th>
                <th>{t('labAdmin.table.status')}</th>
                <th>{t('labAdmin.table.created')}</th>
                <th className="text-right">{t('labAdmin.table.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {paginatedAdmins.map((admin) => {
                const initials = admin.name
                  ? admin.name
                      .split(' ')
                      .filter(Boolean)
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase()
                  : 'LA';

                return (
                  <tr key={admin.id}>
                    {/* Name & Avatar */}
                    <td>
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-stage-emerald-bg text-stage-emerald-text flex items-center justify-center font-bold text-[13px] shrink-0">
                          {initials}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-[13.5px] text-light-on-surface">
                            {admin.name}
                          </div>
                          <div className="text-[12px] text-light-on-surface-variant">
                            {admin.email}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Phone */}
                    <td className="text-[13px] text-light-on-surface">
                      {admin.phone ? (
                        <div className="flex items-center gap-1.5">
                          <Phone size={13} className="text-light-on-surface-variant shrink-0" />
                          <span className="font-mono">{admin.phone}</span>
                        </div>
                      ) : (
                        <span className="text-light-on-surface-variant/60">—</span>
                      )}
                    </td>

                    {/* Branch */}
                    <td>
                      {admin.branch ? (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Building2 size={14} className="text-light-primary shrink-0" />
                          <span className="font-medium text-[13px] text-light-on-surface">
                            {admin.branch.name}
                          </span>
                          {admin.branch.code && (
                            <StageBadge variant="slate" size="sm" mono>
                              {admin.branch.code}
                            </StageBadge>
                          )}
                        </div>
                      ) : (
                        <span className="text-light-on-surface-variant/60 text-[13px]">
                          {t('labAdmin.table.unassigned')}
                        </span>
                      )}
                    </td>

                    {/* Role & Default Badge */}
                    <td>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <StageBadge variant="emerald" size="sm">
                          {t('labUsers.labAdmin', 'Lab Admin')}
                        </StageBadge>
                        {admin.isDefaultAdmin && (
                          <StageBadge variant="amber" size="sm">
                            <span className="inline-flex items-center gap-1">
                              <Star size={10} />
                              <span>{t('labAdmin.table.defaultBadge')}</span>
                            </span>
                          </StageBadge>
                        )}
                      </div>
                    </td>

                    {/* Status */}
                    <td>
                      <StageBadge
                        variant={
                          admin.status === 'ACTIVE'
                            ? 'emerald'
                            : admin.status === 'INVITED'
                              ? 'amber'
                              : 'rose'
                        }
                        size="sm"
                        showDot
                      >
                        {admin.status === 'ACTIVE'
                          ? t('common.statusActive')
                          : admin.status === 'INVITED'
                            ? t('common.invited', 'Invited')
                            : t('common.statusInactive')}
                      </StageBadge>
                    </td>

                    {/* Created Date */}
                    <td className="text-[13px] text-light-on-surface-variant">
                      {formatDate(admin.createdAt, { locale: user?.locale || 'en' })}
                    </td>

                    {/* Actions */}
                    <td className="text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {isTenantAdmin && (
                          <Tooltip content={t('labAdmin.table.resendTooltip')}>
                            <ActionWellButton
                              icon={<Send size={14} />}
                              label={t('labAdmin.table.resendTooltip')}
                              variant="blue"
                              onClick={() => handleResendInvite(admin)}
                              disabled={resendingId === admin.id}
                            />
                          </Tooltip>
                        )}

                        {isTenantAdmin && (
                          <Tooltip
                            content={t('labAdmin.table.deleteDisabledTooltip')}
                            style={{ cursor: 'not-allowed' }}
                          >
                            <ActionWellButton
                              icon={<Trash2 size={14} />}
                              label={t('labAdmin.table.deleteDisabledTooltip')}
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
        </div>
      </DataTableShell>

      {/* ───── CREATE ADMIN MODAL ───── */}
      <ModalShell
        isOpen={showCreateModal}
        onClose={() => !submitting && setShowCreateModal(false)}
        title={t('labAdmin.modal.title')}
        subtitle={t('labAdmin.modal.subtitle')}
        icon="verified_user"
        iconVariant="emerald"
        size="sm"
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
              {t('labAdmin.modal.cancel')}
            </button>
            <button
              type="submit"
              form="create-lab-admin-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submitting || branches.length === 0}
            >
              {submitting ? (
                <>
                  <Clock size={15} className="animate-spin" />
                  <span>{t('labAdmin.modal.submitting')}</span>
                </>
              ) : (
                <>
                  <Plus size={15} />
                  <span>{t('labAdmin.modal.submit')}</span>
                </>
              )}
            </button>
          </div>
        }
      >
        <form
          id="create-lab-admin-form"
          onSubmit={handleCreateAdmin}
          className="flex flex-col gap-3.5"
        >
          {/* Row 1: First Name & Last Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex flex-col gap-1.5">
              <label className="text-[12.5px] font-semibold text-light-on-surface">
                {t('labAdmin.modal.firstName')} <span className="text-stage-rose-text">*</span>
              </label>
              <input
                type="text"
                required
                className="ui-input"
                value={formData.firstName}
                onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                placeholder={t('labAdmin.modal.firstNamePlaceholder')}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[12.5px] font-semibold text-light-on-surface">
                {t('labAdmin.modal.lastName')}
              </label>
              <input
                type="text"
                className="ui-input"
                value={formData.lastName}
                onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                placeholder={t('labAdmin.modal.lastNamePlaceholder')}
              />
            </div>
          </div>

          {/* Row 2: Email */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labAdmin.modal.email')} <span className="text-stage-rose-text">*</span>
            </label>
            <input
              type="email"
              required
              className="ui-input"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              placeholder={t('labAdmin.modal.emailPlaceholder')}
            />
            <div className="flex items-center gap-1.5 text-[12px] text-light-on-surface-variant">
              <Mail size={13} className="shrink-0 opacity-80" />
              <span>{t('labAdmin.modal.emailHelp')}</span>
            </div>
          </div>

          {/* Row 3: Phone (+52 compact 90px SearchableSelect per Rule 6) */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labAdmin.modal.phone')}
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
                value={formData.phoneNumber}
                onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
                placeholder={t('labAdmin.modal.phonePlaceholder')}
              />
            </div>
          </div>

          {/* Row 4: Branch */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-light-on-surface">
              {t('labAdmin.modal.allBranch')} <span className="text-stage-rose-text">*</span>
            </label>
            {branches.length > 0 ? (
              <SearchableSelect
                options={branchOptions}
                value={formData.branchId}
                onChange={(val) => setFormData({ ...formData, branchId: val })}
                placeholder={t('labAdmin.modal.branchPlaceholder')}
                icon={<Building2 size={15} />}
              />
            ) : (
              <AlertBanner
                variant="amber"
                message={t('labAdmin.branchRequired.emptyBranchHint')}
              />
            )}
          </div>

          {/* Row 5: Default Admin Checkbox */}
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-light-surface-container-low border border-hairline-border cursor-pointer select-none">
            <input
              type="checkbox"
              className="ui-checkbox mt-0.5"
              checked={formData.isDefaultAdmin}
              onChange={(e) => setFormData({ ...formData, isDefaultAdmin: e.target.checked })}
            />
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-light-on-surface">
                {t('labAdmin.modal.defaultAdminCheckbox')}
              </div>
              <div className="text-[12px] text-light-on-surface-variant mt-0.5 leading-snug">
                {t('labAdmin.modal.defaultAdminHelp')}
              </div>
            </div>
          </label>
        </form>
      </ModalShell>
    </div>
  );
};
