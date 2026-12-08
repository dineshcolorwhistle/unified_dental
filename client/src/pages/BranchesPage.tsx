import React, { useState, useEffect, useMemo, useCallback } from 'react';
import api from '../services/api';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../core/context/AuthContext';
import { useModule } from '../core/context/ModuleContext';
import { useToast } from '../core/context/ToastContext';
import { DeleteConfirmationModal } from '../components/common/DeleteConfirmationModal';
import { SearchableSelect, SearchableSelectOption } from '../components/common/SearchableSelect';
import { Tooltip } from '../components/common/Tooltip';
import {
  AppIcon,
  PageHeader,
  KpiStatCard,
  TableFilterBar,
  DataTableShell,
  StageBadge,
  ModalShell,
} from '../components/ui';
import type { StageFilterOption } from '../components/ui/TableFilterBar';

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

type BranchStatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

interface BranchFormState {
  name: string;
  code: string;
  address: string;
  phoneCountryCode: string;
  phoneNumber: string;
  email: string;
  isDefault: boolean;
  status: string;
}

const INITIAL_FORM_STATE: BranchFormState = {
  name: '',
  code: '',
  address: '',
  phoneCountryCode: '+52',
  phoneNumber: '',
  email: '',
  isDefault: false,
  status: 'ACTIVE',
};

export const BranchesPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, refreshProfile } = useAuth();
  const { activeModuleMode } = useModule();
  const { toast } = useToast();

  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<BranchStatusFilter>('ALL');

  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal states
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingBranch, setEditingBranch] = useState<any | null>(null);
  const [deletingBranch, setDeletingBranch] = useState<any | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const [formData, setFormData] = useState<BranchFormState>(INITIAL_FORM_STATE);

  const parsePhone = (rawPhone?: string) => {
    if (!rawPhone) return { code: '+52', number: '' };
    const match = rawPhone.match(/^(\+\d{1,4})\s*(.*)$/);
    if (match) {
      return { code: match[1], number: match[2] };
    }
    return { code: '+52', number: rawPhone };
  };

  const fetchBranches = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/branches', {
        params: {
          moduleKey: activeModuleMode !== 'PLATFORM' ? activeModuleMode : undefined,
        },
      });
      setBranches(res.data || []);
    } catch (e) {
      console.error('Failed to load branches:', e);
    } finally {
      setLoading(false);
    }
  }, [activeModuleMode]);

  useEffect(() => {
    fetchBranches();
  }, [user?.activeTenant?.id, fetchBranches]);

  const activeCount = useMemo(
    () => branches.filter((b) => b.status === 'ACTIVE').length,
    [branches],
  );
  const inactiveCount = useMemo(
    () => branches.filter((b) => b.status !== 'ACTIVE').length,
    [branches],
  );
  const totalStaffCount = useMemo(
    () =>
      branches.reduce(
        (sum, b) => sum + ((b as any).staffBreakdown?.total ?? b._count?.userBranches ?? 0),
        0,
      ),
    [branches],
  );

  // Filtered branches by search query & status filter
  const filteredBranches = useMemo(() => {
    return branches.filter((b) => {
      if (statusFilter === 'ACTIVE' && b.status !== 'ACTIVE') return false;
      if (statusFilter === 'INACTIVE' && b.status === 'ACTIVE') return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        b.name?.toLowerCase().includes(q) ||
        b.code?.toLowerCase().includes(q) ||
        b.address?.toLowerCase().includes(q) ||
        b.phone?.toLowerCase().includes(q) ||
        b.email?.toLowerCase().includes(q)
      );
    });
  }, [branches, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredBranches.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedBranches = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredBranches.slice(start, start + pageSize);
  }, [filteredBranches, safePage, pageSize]);

  // Reset page to 1 when filters or active module change
  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, activeModuleMode]);

  const stageFilters: StageFilterOption<BranchStatusFilter>[] = useMemo(
    () => [
      { key: 'ALL', label: t('common.all', 'All'), count: branches.length, variant: 'slate' },
      { key: 'ACTIVE', label: t('common.statusActive', 'Active'), count: activeCount, variant: 'emerald' },
      { key: 'INACTIVE', label: t('common.statusInactive', 'Inactive'), count: inactiveCount, variant: 'rose' },
    ],
    [t, branches.length, activeCount, inactiveCount],
  );

  const isEditMode = Boolean(editingBranch);
  const isFormModalOpen = showCreateModal || isEditMode;

  const closeFormModal = () => {
    if (actionLoading) return;
    setShowCreateModal(false);
    setEditingBranch(null);
  };

  const openCreateModal = () => {
    setFormData({
      ...INITIAL_FORM_STATE,
      isDefault: branches.length === 0,
    });
    setEditingBranch(null);
    setShowCreateModal(true);
  };

  const openEditModal = (branch: any) => {
    const parsed = parsePhone(branch.phone);
    setFormData({
      name: branch.name || '',
      code: branch.code || '',
      address: branch.address || '',
      phoneCountryCode: parsed.code,
      phoneNumber: parsed.number,
      email: branch.email || '',
      isDefault: Boolean(branch.isDefault),
      status: branch.status || 'ACTIVE',
    });
    setShowCreateModal(false);
    setEditingBranch(branch);
  };

  const handleSubmitBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    const phoneVal = formData.phoneNumber.trim()
      ? `${formData.phoneCountryCode} ${formData.phoneNumber.trim()}`
      : undefined;

    if (editingBranch) {
      try {
        setActionLoading(true);
        const payload = {
          name: formData.name.trim(),
          code: formData.code.trim() || undefined,
          address: formData.address.trim() || undefined,
          phone: phoneVal,
          email: formData.email.trim() || undefined,
          isDefault: Boolean(formData.isDefault),
          status: formData.status || 'ACTIVE',
        };
        await api.patch(`/branches/${editingBranch.id}`, payload);
        toast.success(
          t('branches.toastUpdated', {
            name: formData.name,
            defaultValue: `Branch "${formData.name}" updated successfully`,
          }),
          t('branches.toastUpdatedTitle', 'Branch Updated'),
        );
        setEditingBranch(null);
        fetchBranches();
        refreshProfile();
      } catch (err: any) {
        const errMsg =
          err.response?.data?.error?.message ||
          err.response?.data?.message ||
          t('branches.toastUpdateFailed', 'Failed to update branch');
        toast.error(errMsg, t('branches.toastUpdateFailedTitle', 'Branch Update Failed'));
      } finally {
        setActionLoading(false);
      }
      return;
    }

    try {
      setActionLoading(true);
      const payload = {
        name: formData.name.trim(),
        code: formData.code.trim() || undefined,
        address: formData.address.trim() || undefined,
        phone: phoneVal,
        email: formData.email.trim() || undefined,
        isDefault: Boolean(formData.isDefault),
        status: formData.status || 'ACTIVE',
        moduleKey: activeModuleMode !== 'PLATFORM' ? activeModuleMode : 'CLINIC',
      };
      await api.post('/branches', payload);
      toast.success(
        t('branches.toastCreated', {
          name: formData.name,
          defaultValue: `Branch "${formData.name}" created successfully`,
        }),
        t('branches.toastCreatedTitle', 'Branch Created'),
      );
      setShowCreateModal(false);
      setFormData(INITIAL_FORM_STATE);
      fetchBranches();
      refreshProfile();
    } catch (err: any) {
      const errMsg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('branches.toastCreateFailed', 'Failed to create branch');
      toast.error(errMsg, t('branches.toastCreateFailedTitle', 'Branch Creation Failed'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteBranch = async () => {
    if (!deletingBranch) return;
    try {
      setActionLoading(true);
      await api.delete(`/branches/${deletingBranch.id}`);
      toast.success(
        t('branches.toastDeleted', {
          name: deletingBranch.name,
          defaultValue: `Branch "${deletingBranch.name}" deleted successfully`,
        }),
        t('branches.toastDeletedTitle', 'Branch Deleted'),
      );
      setDeletingBranch(null);
      fetchBranches();
      refreshProfile();
    } finally {
      setActionLoading(false);
    }
  };

  const handleSetDefault = async (branchId: string) => {
    try {
      await api.patch(`/branches/${branchId}`, { isDefault: true });
      toast.success(
        t('branches.toastDefaultUpdated', 'Default branch updated'),
        t('common.success', 'Success'),
      );
      fetchBranches();
      refreshProfile();
    } catch {
      toast.error(
        t('branches.toastDefaultFailed', 'Failed to set default branch'),
        t('common.error', 'Error'),
      );
    }
  };

  const isLabMode = activeModuleMode === 'LAB';
  const moduleTitle = isLabMode
    ? t('branches.labTitle', 'Dental Laboratory Branches')
    : t('branches.clinicTitle', 'Dental Clinic Branches');
  const moduleSubtitle = isLabMode
    ? t('branches.labSubtitle', 'Manage locations and work order routing for your dental laboratory network.')
    : t('branches.clinicSubtitle', 'Manage clinic facilities, locations, and patient service points.');

  const getStaffCount = (b: any) => b.staffBreakdown?.total ?? b._count?.userBranches ?? 0;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={moduleTitle}
        subtitle={moduleSubtitle}
        leadingIcon={<AppIcon name={isLabMode ? 'biotech' : 'stethoscope'} size="lg" />}
        iconVariant={isLabMode ? 'violet' : 'blue'}
        badge={{
          label: t('branches.countBadge', { count: branches.length, defaultValue: `${branches.length} branches` }),
          variant: isLabMode ? 'violet' : 'blue',
        }}
        onRefresh={fetchBranches}
        refreshing={loading}
        actions={
          <button
            type="button"
            onClick={openCreateModal}
            className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
          >
            <AppIcon name="add" size="md" />
            <span>{t('branches.createBtn')}</span>
          </button>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('branches.kpiTotal', 'Total Branches')}
          value={branches.length}
          icon={<AppIcon name="apartment" size="md" />}
          variant={isLabMode ? 'violet' : 'blue'}
        />
        <KpiStatCard
          label={t('branches.kpiActive', 'Active Locations')}
          value={activeCount}
          icon={<AppIcon name="check_circle" size="md" />}
          variant="emerald"
        />
        <KpiStatCard
          label={t('branches.kpiStaff', 'Assigned Staff')}
          value={totalStaffCount}
          icon={<AppIcon name="groups" size="md" />}
          variant="slate"
        />
      </div>

      {/* Filter & Search Bar */}
      <TableFilterBar<BranchStatusFilter>
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('branches.searchPlaceholder', 'Search branches by name, code, address, phone or email...')}
        stageFilters={stageFilters}
        activeStage={statusFilter}
        onStageChange={setStatusFilter}
      />

      {/* Branches Table & Mobile Cards */}
      <DataTableShell
        loading={loading}
        isEmpty={paginatedBranches.length === 0}
        emptyState={{
          icon: 'apartment',
          title: t('branches.noBranches'),
          description: t('branches.noBranchesDesc'),
          action: (
            <button type="button" onClick={openCreateModal} className="ui-btn-primary min-h-[40px]">
              <AppIcon name="add" size="md" />
              <span>{t('branches.createBtn')}</span>
            </button>
          ),
        }}
        pagination={{
          currentPage: safePage,
          totalPages,
          totalItems: filteredBranches.length,
          pageSize,
          pageSizeOptions: [10, 25, 50, 100],
          onPageChange: setCurrentPage,
          onPageSizeChange: (sz) => {
            setPageSize(sz);
            setCurrentPage(1);
          },
        }}
        mobileCards={paginatedBranches.map((b) => {
          const staffTotal = getStaffCount(b);
          const isLabBranch = (b.moduleKey || b.settings?.moduleKey || '').toUpperCase() === 'LAB';

          return (
            <div key={b.id} className="p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`${isLabMode ? 'ui-action-well-violet' : 'ui-action-well-blue'} w-10 h-10 rounded-md flex items-center justify-center shrink-0`}
                  >
                    <AppIcon name="apartment" size="lg" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-headline font-bold text-title-md text-light-on-surface truncate">
                      {b.name}
                    </div>
                    {b.code && (
                      <div className="mt-1">
                        <StageBadge variant="blue" size="sm" mono bordered={false}>
                          {b.code}
                        </StageBadge>
                      </div>
                    )}
                  </div>
                </div>
                <StageBadge variant={b.status === 'ACTIVE' ? 'emerald' : 'rose'} showDot size="sm">
                  {b.status === 'ACTIVE'
                    ? t('common.statusActive', 'ACTIVE')
                    : t('common.statusInactive', String(b.status || 'INACTIVE'))}
                </StageBadge>
              </div>

              <div className="flex flex-col gap-1.5 text-body-sm text-light-on-surface-variant">
                {b.address && (
                  <div className="flex items-start gap-2">
                    <AppIcon name="location_on" size="sm" className="text-light-on-surface-variant shrink-0 mt-0.5" />
                    <span className="break-words">{b.address}</span>
                  </div>
                )}
                {b.phone && (
                  <div className="flex items-center gap-2">
                    <AppIcon name="call" size="sm" className="text-light-on-surface-variant shrink-0" />
                    <span className="font-mono">{b.phone}</span>
                  </div>
                )}
                {b.email && (
                  <div className="flex items-center gap-2">
                    <AppIcon name="mail" size="sm" className="text-light-on-surface-variant shrink-0" />
                    <span className="truncate">{b.email}</span>
                  </div>
                )}
              </div>

              {/* Staff Breakdown */}
              <div className="flex flex-wrap items-center gap-1.5">
                <StageBadge variant={staffTotal > 0 ? 'blue' : 'slate'} size="sm" mono>
                  {staffTotal} {t('branches.staff', { defaultValue: 'staff' })}
                </StageBadge>
                {b.staffBreakdown?.details?.map((item: any) => (
                  <span
                    key={item.role}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stage-blue-bg border border-stage-blue-border text-stage-blue-text font-label text-label-sm font-medium"
                  >
                    <strong>{item.count}</strong> {item.role}
                  </span>
                ))}
                {isLabBranch && b.defaultTechnician && (
                  <StageBadge variant="amber" size="sm">
                    <AppIcon name="star" size="xs" filled />
                    <span>{t('branches.defaultTechnicianLabel', { name: b.defaultTechnician.name })}</span>
                  </StageBadge>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-hairline-border">
                <div>
                  {b.isDefault ? (
                    <StageBadge variant="blue" size="sm">
                      <AppIcon name="check_circle" size="xs" />
                      <span>{t('branches.defaultBadge')}</span>
                    </StageBadge>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSetDefault(b.id)}
                      className="ui-btn-secondary !min-h-[38px] !px-3 !py-1.5 text-label-md"
                    >
                      {t('branches.setDefault')}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(b)}
                    aria-label={t('branches.editBtn')}
                    className="ui-btn-icon !w-10 !h-10"
                  >
                    <AppIcon name="edit" size="md" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingBranch(b)}
                    aria-label={t('branches.deleteBtn')}
                    className="ui-btn-icon !w-10 !h-10 text-light-error hover:bg-stage-rose-bg hover:border-stage-rose-border"
                  >
                    <AppIcon name="delete" size="md" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      >
        <table className="w-full min-w-[820px] border-collapse text-left text-body-sm">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('branches.name')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('branches.address')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('branches.phone')} / {t('branches.email')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('branches.status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('branches.defaultBadge')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('branches.staffCount')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right">
                {t('branches.actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {paginatedBranches.map((b) => {
              const staffTotal = getStaffCount(b);
              const isLabBranch = (b.moduleKey || b.settings?.moduleKey || '').toUpperCase() === 'LAB';

              return (
                <tr key={b.id} className="hover:bg-light-surface-container-low/70 transition-colors">
                  {/* Name & Code */}
                  <td className="px-4 py-3.5 align-middle">
                    <div className="flex items-center gap-3">
                      <div
                        className={`${isLabMode ? 'ui-action-well-violet' : 'ui-action-well-blue'} w-9 h-9 rounded-md flex items-center justify-center shrink-0`}
                      >
                        <AppIcon name="apartment" size="md" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-body-md text-light-on-surface">{b.name}</div>
                        {b.code && (
                          <div className="mt-0.5">
                            <StageBadge variant="blue" size="sm" mono bordered={false}>
                              {b.code}
                            </StageBadge>
                          </div>
                        )}
                      </div>
                    </div>
                  </td>

                  {/* Address */}
                  <td className="px-4 py-3.5 align-middle max-w-[240px]">
                    {b.address ? (
                      <div className="flex items-center gap-1.5 text-light-on-surface" title={b.address}>
                        <AppIcon name="location_on" size="sm" className="text-light-on-surface-variant shrink-0" />
                        <span className="truncate">{b.address}</span>
                      </div>
                    ) : (
                      <span className="text-light-on-surface-variant/60">—</span>
                    )}
                  </td>

                  {/* Contact */}
                  <td className="px-4 py-3.5 align-middle text-body-sm text-light-on-surface-variant">
                    <div className="flex flex-col gap-1">
                      {b.phone && (
                        <div className="flex items-center gap-1.5 font-mono text-label-md">
                          <AppIcon name="call" size="xs" className="shrink-0" />
                          <span>{b.phone}</span>
                        </div>
                      )}
                      {b.email && (
                        <div className="flex items-center gap-1.5">
                          <AppIcon name="mail" size="xs" className="shrink-0" />
                          <span className="truncate max-w-[200px]">{b.email}</span>
                        </div>
                      )}
                      {!b.phone && !b.email && <span className="text-light-on-surface-variant/60">—</span>}
                    </div>
                  </td>

                  {/* Status */}
                  <td className="px-4 py-3.5 align-middle">
                    <StageBadge variant={b.status === 'ACTIVE' ? 'emerald' : 'rose'} showDot size="sm">
                      {b.status === 'ACTIVE'
                        ? t('common.statusActive', 'ACTIVE')
                        : t('common.statusInactive', String(b.status || 'INACTIVE'))}
                    </StageBadge>
                  </td>

                  {/* Default */}
                  <td className="px-4 py-3.5 align-middle">
                    {b.isDefault ? (
                      <StageBadge variant="blue" size="sm">
                        <AppIcon name="check_circle" size="xs" />
                        <span>{t('branches.defaultBadge')}</span>
                      </StageBadge>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSetDefault(b.id)}
                        className="ui-btn-secondary !min-h-[34px] !px-2.5 !py-1 text-label-md"
                      >
                        {t('branches.setDefault')}
                      </button>
                    )}
                  </td>

                  {/* Staff Count & Role Breakdown */}
                  <td className="px-4 py-3.5 align-middle">
                    <div className="flex flex-col items-start gap-1.5">
                      <StageBadge variant={staffTotal > 0 ? 'blue' : 'slate'} size="sm" mono>
                        {staffTotal} {t('branches.staff', { defaultValue: 'staff' })}
                      </StageBadge>

                      {b.staffBreakdown?.details && b.staffBreakdown.details.length > 0 && (
                        <div className="flex flex-wrap gap-1 max-w-[240px]">
                          {b.staffBreakdown.details.map((item: any) => (
                            <span
                              key={item.role}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-stage-blue-bg border border-stage-blue-border text-stage-blue-text font-label text-label-sm font-medium whitespace-nowrap"
                            >
                              <strong>{item.count}</strong> {item.role}
                            </span>
                          ))}
                        </div>
                      )}

                      {isLabBranch && b.defaultTechnician && (
                        <StageBadge variant="amber" size="sm">
                          <AppIcon name="star" size="xs" filled />
                          <span>
                            {t('branches.defaultTechnicianLabel', {
                              name: b.defaultTechnician.name,
                            })}
                          </span>
                        </StageBadge>
                      )}
                    </div>
                  </td>

                  {/* Actions */}
                  <td className="px-4 py-3.5 align-middle text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <Tooltip content={t('branches.editBtn')}>
                        <button
                          type="button"
                          onClick={() => openEditModal(b)}
                          className="ui-btn-icon !w-9 !h-9"
                          aria-label={t('branches.editBtn')}
                        >
                          <AppIcon name="edit" size="sm" />
                        </button>
                      </Tooltip>
                      <Tooltip content={t('branches.deleteBtn')}>
                        <button
                          type="button"
                          onClick={() => setDeletingBranch(b)}
                          className="ui-btn-icon !w-9 !h-9 text-light-error hover:bg-stage-rose-bg hover:border-stage-rose-border"
                          aria-label={t('branches.deleteBtn')}
                        >
                          <AppIcon name="delete" size="sm" />
                        </button>
                      </Tooltip>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </DataTableShell>

      {/* Shared Create / Edit Branch Modal */}
      <ModalShell
        isOpen={isFormModalOpen}
        onClose={closeFormModal}
        title={isEditMode ? t('branches.editModalTitle') : t('branches.modalTitle')}
        subtitle={moduleTitle}
        icon={<AppIcon name="apartment" size="md" />}
        iconVariant={isLabMode ? 'violet' : 'blue'}
        size="lg"
        disableClose={actionLoading}
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={closeFormModal}
              disabled={actionLoading}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="branch-form"
              disabled={actionLoading}
              className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {actionLoading
                ? t('common.loading')
                : isEditMode
                  ? t('common.save')
                  : t('branches.createBtn')}
            </button>
          </div>
        }
      >
        <form id="branch-form" onSubmit={handleSubmitBranch} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-[1.5fr_1fr] gap-3.5">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('branches.name')} <span className="text-light-error">*</span>
              </label>
              <input
                type="text"
                className="ui-input min-h-[42px]"
                required
                placeholder={t('branches.namePlaceholder', 'e.g. Westside Clinic & Lab Branch')}
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('branches.code')}
              </label>
              <input
                type="text"
                className="ui-input min-h-[42px] font-mono"
                placeholder={t('branches.codePlaceholder', 'e.g. WEST-01')}
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value })}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('branches.address')}
            </label>
            <input
              type="text"
              className="ui-input min-h-[42px]"
              placeholder={t('branches.addressPlaceholder', 'Physical street address')}
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr] gap-3.5">
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('branches.phone')}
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
                {t('branches.email')}
              </label>
              <input
                type="email"
                className="ui-input min-h-[42px]"
                placeholder="branch@organization.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              />
            </div>
          </div>

          {isEditMode && (
            <div className="flex flex-col gap-1.5">
              <label className="font-label text-label-md font-semibold text-light-on-surface">
                {t('branches.status')} <span className="text-light-error">*</span>
              </label>
              <SearchableSelect
                options={[
                  { value: 'ACTIVE', label: t('common.statusActive') },
                  { value: 'INACTIVE', label: t('common.statusInactive') },
                ]}
                value={formData.status}
                onChange={(val) => setFormData({ ...formData, status: val })}
              />
            </div>
          )}

          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-light-surface-container-low border border-hairline-border cursor-pointer min-h-[44px]">
            <input
              type="checkbox"
              className="ui-checkbox shrink-0"
              checked={formData.isDefault}
              onChange={(e) => setFormData({ ...formData, isDefault: e.target.checked })}
            />
            <span className="font-body text-body-sm text-light-on-surface">
              {t('branches.isDefaultHelp')}
            </span>
          </label>
        </form>
      </ModalShell>

      {/* Delete Branch Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingBranch)}
        onClose={() => !actionLoading && setDeletingBranch(null)}
        onConfirm={handleDeleteBranch}
        title={t('branches.deleteModalTitle')}
        entityName={deletingBranch?.name}
        message={t('branches.deleteModalConfirm', { name: deletingBranch?.name || '' })}
        warning={t('branches.deleteModalWarning')}
        confirmText={t('common.delete')}
        loading={actionLoading}
      />
    </div>
  );
};
