import React, { useState, useEffect, useMemo, useCallback } from 'react';
import api from '../services/api';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../core/context/AuthContext';
import { useToast } from '../core/context/ToastContext';
import { Tooltip } from '../components/common/Tooltip';
import { DeleteConfirmationModal } from '../components/common/DeleteConfirmationModal';
import { SearchableSelect, SearchableSelectOption } from '../components/common/SearchableSelect';
import { getApiErrorMessage } from '../core/utils/apiError';
import {
  AppIcon,
  PageHeader,
  TableFilterBar,
  DataTableShell,
  StageBadge,
  ModalShell,
} from '../components/ui';

const PROTECTED_DELETE_ROLES = new Set([
  'lab-admin',
  'lab-technician',
  'clinic-admin',
  'clinic-staff',
]);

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

export const UsersPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deletingUser, setDeletingUser] = useState<any | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const canDeleteUser = Boolean(isTenantAdmin || user?.isSuperAdmin);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phoneCountryCode: '+52',
    phoneNumber: '',
    password: '',
    roleId: '',
    branchId: '',
    moduleKeys: ['CLINIC', 'LAB'],
  });

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [usersRes, rolesRes, branchesRes] = await Promise.allSettled([
        api.get('/users', { params: { search: search || undefined } }),
        api.get('/rbac/roles'),
        api.get('/branches'),
      ]);

      if (usersRes.status === 'fulfilled') setUsers(usersRes.value.data || []);
      if (rolesRes.status === 'fulfilled') setRoles(rolesRes.value.data || []);
      if (branchesRes.status === 'fulfilled') setBranches(branchesRes.value.data || []);
    } catch (e) {
      console.error('Failed to load users data:', e);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadData();
  }, [user?.activeTenant?.id, loadData]);

  const totalPages = Math.max(1, Math.ceil(users.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedUsers = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return users.slice(start, start + pageSize);
  }, [users, safePage, pageSize]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  const roleOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: '', label: t('users.selectRoleDefault', 'Select Role (Default: Staff)') },
      ...roles.map((r) => ({
        value: r.id,
        label: r.moduleKey ? `${r.name} (${r.moduleKey})` : r.name,
      })),
    ],
    [roles, t],
  );

  const branchOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: '', label: t('common.defaultBranch', 'Default Branch') },
      ...branches.map((b) => ({
        value: b.id,
        label: b.name,
      })),
    ],
    [branches, t],
  );

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const phone = formData.phoneNumber.trim()
        ? `${formData.phoneCountryCode} ${formData.phoneNumber.trim()}`
        : '';
      await api.post('/users', {
        name: formData.name,
        email: formData.email,
        phone,
        password: formData.password,
        roleId: formData.roleId,
        branchId: formData.branchId,
        moduleKeys: formData.moduleKeys,
      });
      toast.success(
        t('users.toastCreated', {
          name: formData.name,
          defaultValue: `User "${formData.name}" created and invited successfully`,
        }),
        t('users.toastCreatedTitle', 'User Created'),
      );
      setShowModal(false);
      setFormData({
        name: '',
        email: '',
        phoneCountryCode: '+52',
        phoneNumber: '',
        password: '',
        roleId: '',
        branchId: '',
        moduleKeys: ['CLINIC', 'LAB'],
      });
      loadData();
    } catch (err: any) {
      toast.error(
        getApiErrorMessage(err, t('users.toastCreateFailed', 'Failed to create/invite user')),
        t('users.toastCreateFailedTitle', 'User Creation Failed'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingUser) return;
    try {
      setDeleteLoading(true);
      await api.delete(`/users/${deletingUser.id}`);
      toast.success(
        t('users.removeSuccess', {
          name: deletingUser.name || deletingUser.email,
          defaultValue: `User "${deletingUser.name || deletingUser.email}" removed from organization`,
        }),
        t('users.toastRemovedTitle', 'User Removed'),
      );
      setDeletingUser(null);
      loadData();
    } finally {
      setDeleteLoading(false);
    }
  };

  const isProtectedRole = (u: any) =>
    Boolean(
      u.userRoles?.some(
        (ur: any) =>
          ur.role?.slug && PROTECTED_DELETE_ROLES.has(String(ur.role.slug).toLowerCase()),
      ),
    );

  return (
    <div className="flex flex-col gap-5 pb-8">
      <PageHeader
        title={t('users.title')}
        subtitle={t('users.subtitle')}
        leadingIcon={<AppIcon name="group" size="lg" />}
        badge={{
          label: String(users.length),
          variant: 'blue',
        }}
        onRefresh={loadData}
        refreshing={loading}
        actions={
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
          >
            <AppIcon name="add" size="md" />
            <span>{t('users.createBtn')}</span>
          </button>
        }
      />

      <TableFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('common.search')}
      />

      <DataTableShell
        loading={loading}
        isEmpty={paginatedUsers.length === 0}
        emptyState={{
          icon: 'group',
          title: t('users.emptyTitle', 'No users found in this organization.'),
        }}
        pagination={{
          currentPage: safePage,
          totalPages,
          totalItems: users.length,
          pageSize,
          pageSizeOptions: [10, 25, 50, 100],
          onPageChange: setCurrentPage,
          onPageSizeChange: (sz) => {
            setPageSize(sz);
            setCurrentPage(1);
          },
        }}
        mobileCards={paginatedUsers.map((u) => {
          const assignedRoles = u.userRoles?.map((ur: any) => ur.role?.name).join(', ') || 'Staff';
          const assignedBranches =
            u.userBranches?.map((ub: any) => ub.branch?.name).join(', ') ||
            t('common.all', 'All');
          const modules =
            u.moduleAccess?.filter((ma: any) => ma.isActive).map((ma: any) => ma.moduleKey) || [];

          return (
            <div key={u.id} className="p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center font-headline font-bold text-body-md shrink-0">
                    {u.name?.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="font-headline font-bold text-title-md text-light-on-surface truncate">
                      {u.name}
                    </div>
                    {u.phone && (
                      <div className="font-mono text-label-sm text-light-on-surface-variant">
                        {u.phone}
                      </div>
                    )}
                  </div>
                </div>
                <StageBadge variant={u.status === 'ACTIVE' ? 'emerald' : 'amber'} showDot size="sm">
                  {String(u.status || 'ACTIVE')}
                </StageBadge>
              </div>

              <div className="flex flex-col gap-1.5 text-body-sm text-light-on-surface-variant">
                <div className="flex items-center gap-2">
                  <AppIcon name="mail" size="sm" className="shrink-0" />
                  <span className="truncate">{u.email}</span>
                </div>
                <div className="flex items-center gap-2">
                  <AppIcon name="apartment" size="sm" className="shrink-0" />
                  <span className="truncate">{assignedBranches}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <StageBadge variant="blue" size="sm">
                  <AppIcon name="shield" size="xs" />
                  <span>{assignedRoles}</span>
                </StageBadge>
                {modules.map((m: string) => (
                  <StageBadge key={m} variant="violet" size="sm" mono>
                    {m}
                  </StageBadge>
                ))}
              </div>

              {canDeleteUser && (
                <div className="pt-2.5 border-t border-hairline-border flex items-center justify-end">
                  {u.memberships?.[0]?.isOwner ? (
                    <StageBadge variant="slate" size="sm">
                      {t('users.ownerBadge', { defaultValue: 'Owner' })}
                    </StageBadge>
                  ) : u.id === user?.id ? (
                    <StageBadge variant="slate" size="sm">
                      {t('users.youBadge', { defaultValue: 'You' })}
                    </StageBadge>
                  ) : isProtectedRole(u) ? (
                    <Tooltip content={t('users.protectedRoleDeleteTooltip')}>
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        aria-label={t('users.protectedRoleDeleteTooltip')}
                        className="ui-btn-icon !w-10 !h-10 opacity-45 cursor-not-allowed"
                      >
                        <AppIcon name="delete" size="md" />
                      </button>
                    </Tooltip>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDeletingUser(u)}
                      aria-label={t('users.removeBtn')}
                      className="ui-btn-secondary !min-h-[38px] !px-3 !py-1.5 text-light-error border-stage-rose-border hover:bg-stage-rose-bg"
                    >
                      <AppIcon name="delete" size="sm" />
                      <span>{t('common.remove', 'Remove')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      >
        <table className="w-full min-w-[860px] border-collapse text-left text-body-sm">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('users.name')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('users.email')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('users.roles')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('users.branch')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('users.modules')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('users.status')}
              </th>
              {canDeleteUser && (
                <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right">
                  {t('common.actions', { defaultValue: 'Actions' })}
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {paginatedUsers.map((u) => {
              const assignedRoles = u.userRoles?.map((ur: any) => ur.role?.name).join(', ') || 'Staff';
              const assignedBranches =
                u.userBranches?.map((ub: any) => ub.branch?.name).join(', ') ||
                t('common.all', 'All');
              const modules =
                u.moduleAccess?.filter((ma: any) => ma.isActive).map((ma: any) => ma.moduleKey) || [];

              return (
                <tr key={u.id} className="hover:bg-light-surface-container-low transition-colors">
                  <td className="px-4 py-3.5 align-middle">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center font-headline text-label-md font-bold shrink-0">
                        {u.name?.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-body-md text-light-on-surface">
                          {u.name}
                        </div>
                        {u.phone && (
                          <div className="font-mono text-label-sm text-light-on-surface-variant">
                            {u.phone}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <div className="flex items-center gap-1.5 text-light-on-surface">
                      <AppIcon name="mail" size="xs" className="text-light-on-surface-variant shrink-0" />
                      <span>{u.email}</span>
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <StageBadge variant="blue" size="sm">
                      <AppIcon name="shield" size="xs" />
                      <span>{assignedRoles}</span>
                    </StageBadge>
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <div className="flex items-center gap-1.5 text-light-on-surface">
                      <AppIcon name="apartment" size="xs" className="text-light-on-surface-variant shrink-0" />
                      <span>{assignedBranches}</span>
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <div className="flex flex-wrap gap-1">
                      {modules.map((m: string) => (
                        <StageBadge key={m} variant="violet" size="sm" mono>
                          {m}
                        </StageBadge>
                      ))}
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <StageBadge variant={u.status === 'ACTIVE' ? 'emerald' : 'amber'} showDot size="sm">
                      {String(u.status || 'ACTIVE')}
                    </StageBadge>
                  </td>

                  {canDeleteUser && (
                    <td className="px-4 py-3.5 align-middle text-right">
                      {u.memberships?.[0]?.isOwner ? (
                        <span className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                          {t('users.ownerBadge', { defaultValue: 'Owner' })}
                        </span>
                      ) : u.id === user?.id ? (
                        <span className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                          {t('users.youBadge', { defaultValue: 'You' })}
                        </span>
                      ) : isProtectedRole(u) ? (
                        <Tooltip content={t('users.protectedRoleDeleteTooltip')}>
                          <button
                            type="button"
                            disabled
                            aria-disabled="true"
                            aria-label={t('users.protectedRoleDeleteTooltip')}
                            className="ui-btn-icon !w-9 !h-9 opacity-45 cursor-not-allowed"
                          >
                            <AppIcon name="delete" size="sm" />
                          </button>
                        </Tooltip>
                      ) : (
                        <Tooltip content={t('users.removeBtn')}>
                          <button
                            type="button"
                            onClick={() => setDeletingUser(u)}
                            aria-label={t('users.removeBtn')}
                            className="ui-btn-icon !w-9 !h-9 text-light-error hover:bg-stage-rose-bg hover:border-stage-rose-border"
                          >
                            <AppIcon name="delete" size="sm" />
                          </button>
                        </Tooltip>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </DataTableShell>

      {/* Invite User Modal */}
      <ModalShell
        isOpen={showModal}
        onClose={() => !submitting && setShowModal(false)}
        title={t('users.modalTitle')}
        icon={<AppIcon name="person_add" size="md" />}
        iconVariant="blue"
        size="lg"
        disableClose={submitting}
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              disabled={submitting}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="invite-user-form"
              disabled={submitting}
              className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {submitting ? t('common.loading') : t('users.createBtn')}
            </button>
          </div>
        }
      >
        <form id="invite-user-form" onSubmit={handleCreateUser} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('users.name')} <span className="text-light-error">*</span>
              </label>
              <input
                type="text"
                className="ui-input min-h-[42px]"
                required
                placeholder="e.g. Dr. Sarah Jenkins"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('users.email')} <span className="text-light-error">*</span>
              </label>
              <input
                type="email"
                className="ui-input min-h-[42px]"
                required
                placeholder="sarah@organization.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('users.phone')}
              </label>
              <div className="grid grid-cols-[90px_1fr] gap-2">
                <SearchableSelect
                  compact
                  options={COUNTRY_DIALING_CODES}
                  value={formData.phoneCountryCode}
                  onChange={(val) => setFormData({ ...formData, phoneCountryCode: val })}
                />
                <input
                  type="tel"
                  className="ui-input min-h-[42px] font-mono"
                  placeholder="55 1234 5678"
                  value={formData.phoneNumber}
                  onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('users.initialPassword', 'Initial Password')}
              </label>
              <input
                type="password"
                className="ui-input min-h-[42px]"
                placeholder="Welcome@123456"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('users.assignRoleLabel', 'Assign Role')}
              </label>
              <SearchableSelect
                options={roleOptions}
                value={formData.roleId}
                onChange={(val) => setFormData({ ...formData, roleId: val })}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('users.assignBranchLabel', 'Assign Branch')}
              </label>
              <SearchableSelect
                options={branchOptions}
                value={formData.branchId}
                onChange={(val) => setFormData({ ...formData, branchId: val })}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('users.modules')}
            </label>
            <div className="flex flex-wrap gap-4 p-3 rounded-lg bg-light-surface-container-low border border-hairline-border">
              <label className="inline-flex items-center gap-2 font-body text-body-sm text-light-on-surface cursor-pointer min-h-[36px]">
                <input
                  type="checkbox"
                  className="ui-checkbox"
                  checked={formData.moduleKeys.includes('CLINIC')}
                  onChange={(e) => {
                    const next = e.target.checked
                      ? [...formData.moduleKeys, 'CLINIC']
                      : formData.moduleKeys.filter((m) => m !== 'CLINIC');
                    setFormData({ ...formData, moduleKeys: next });
                  }}
                />
                <span>{t('users.clinicAccessLabel', 'Clinic Access')}</span>
              </label>

              <label className="inline-flex items-center gap-2 font-body text-body-sm text-light-on-surface cursor-pointer min-h-[36px]">
                <input
                  type="checkbox"
                  className="ui-checkbox"
                  checked={formData.moduleKeys.includes('LAB')}
                  onChange={(e) => {
                    const next = e.target.checked
                      ? [...formData.moduleKeys, 'LAB']
                      : formData.moduleKeys.filter((m) => m !== 'LAB');
                    setFormData({ ...formData, moduleKeys: next });
                  }}
                />
                <span>{t('users.labAccessLabel', 'Lab Access')}</span>
              </label>
            </div>
          </div>
        </form>
      </ModalShell>

      {/* Delete User Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingUser)}
        onClose={() => !deleteLoading && setDeletingUser(null)}
        onConfirm={handleDeleteConfirm}
        title={t('users.removeModalTitle')}
        entityName={
          deletingUser
            ? `${deletingUser.name || ''}${deletingUser.email ? ` (${deletingUser.email})` : ''}`.trim()
            : undefined
        }
        message={t('users.removeModalPrompt')}
        confirmText={t('users.confirmRemoveBtn')}
        loading={deleteLoading}
      />
    </div>
  );
};
