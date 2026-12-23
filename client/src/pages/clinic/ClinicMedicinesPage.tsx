import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { Tooltip } from '../../components/common/Tooltip';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import {
  ActionWellButton,
  AlertBanner,
  AppIcon,
  DataTableShell,
  IconWell,
  KpiStatCard,
  ModalShell,
  PageHeader,
  StageBadge,
  TableFilterBar,
} from '../../components/ui';
import {
  Pill,
  Plus,
  Building2,
  Trash2,
  Edit2,
  Eye,
  CheckCircle2,
  PauseCircle,
  Tags,
} from 'lucide-react';
import {
  clinicMedicineService,
  ClinicMedicineItem,
  MedicineStatsResponse,
  MedicineStatus,
  MEDICINE_CATEGORIES,
  MEDICINE_DOSAGE_FORMS,
  MEDICINE_FREQUENCIES,
  MEDICINE_DURATIONS,
} from '../../services/clinicMedicineService';
import { formatDate } from '../../core/utils/dateUtils';

export const ClinicMedicinesPage: React.FC = () => {
  const { t } = useTranslation();
  const { isTenantAdmin, isClinicAdmin } = useAuth();
  const { toast } = useToast();

  // Strict authorization per Clinic Medicine spec:
  // Clinic Admin only -> Create, View, Edit, Update
  // Tenant Admin only -> View, Delete
  const canManageMedicines = Boolean(isClinicAdmin && !isTenantAdmin);
  const canDeleteMedicines = Boolean(isTenantAdmin);

  const [medicines, setMedicines] = useState<ClinicMedicineItem[]>([]);
  const [stats, setStats] = useState<MedicineStatsResponse>({
    total: 0,
    active: 0,
    inactive: 0,
    categoriesCount: 0,
    categories: [],
  });
  const [branches, setBranches] = useState<Array<{ id: string; name: string; code?: string | null }>>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Filters & Pagination
  const [search, setSearch] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | MedicineStatus>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(10);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);

  // Modals
  const [showModal, setShowModal] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [editingItem, setEditingItem] = useState<ClinicMedicineItem | null>(null);
  const [viewingItem, setViewingItem] = useState<ClinicMedicineItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<ClinicMedicineItem | null>(null);

  const [formData, setFormData] = useState<{
    name: string;
    category: string;
    dosageForm: string;
    dosage: string;
    defaultFrequency: string;
    defaultDuration: string;
    instructions: string;
    description: string;
    status: MedicineStatus;
  }>({
    name: '',
    category: '',
    dosageForm: '',
    dosage: '',
    defaultFrequency: '',
    defaultDuration: '',
    instructions: '',
    description: '',
    status: 'ACTIVE',
  });

  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 280);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!isTenantAdmin) {
      setBranches([]);
      return;
    }
    api
      .get('/branches', { params: { moduleKey: 'CLINIC' } })
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        setBranches(list.filter((b: any) => !b.status || b.status === 'ACTIVE'));
      })
      .catch(() => setBranches([]));
  }, [isTenantAdmin]);

  const fetchStats = useCallback(async () => {
    try {
      const data = await clinicMedicineService.getStats(
        isTenantAdmin && branchFilter !== 'ALL' ? branchFilter : undefined,
      );
      setStats(data);
    } catch {
      // ignore stats failure
    }
  }, [isTenantAdmin, branchFilter]);

  const fetchMedicines = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await clinicMedicineService.getAll({
          page,
          limit,
          search: debouncedSearch,
          status: statusFilter,
          category: categoryFilter,
          branchId: isTenantAdmin && branchFilter !== 'ALL' ? branchFilter : undefined,
        });
        setMedicines(res.medicines || []);
        setTotalCount(res.total || 0);
        setTotalPages(res.totalPages || 1);
      } catch (err: any) {
        toast.error(
          err?.response?.data?.message ||
            t('clinicMedicines.alerts.loadFailed', 'Failed to load medicines.'),
        );
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [page, limit, debouncedSearch, statusFilter, categoryFilter, isTenantAdmin, branchFilter, toast, t],
  );

  useEffect(() => {
    fetchMedicines();
  }, [fetchMedicines]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const categoryOptions: SearchableSelectOption[] = useMemo(() => {
    const base = MEDICINE_CATEGORIES.map((c) => ({
      value: c.value,
      label: t(c.labelKey, c.value),
    }));
    const existingSet = new Set(base.map((b) => b.value.toLowerCase()));
    stats.categories.forEach((cat) => {
      if (!existingSet.has(cat.toLowerCase())) {
        base.push({ value: cat, label: cat });
        existingSet.add(cat.toLowerCase());
      }
    });
    if (formData.category && !existingSet.has(formData.category.toLowerCase())) {
      base.push({ value: formData.category, label: formData.category });
    }
    return base;
  }, [t, stats.categories, formData.category]);

  const categoryFilterOptions: SearchableSelectOption[] = useMemo(() => {
    return [
      { value: 'ALL', label: t('clinicMedicines.filters.allCategories', 'All Categories') },
      ...categoryOptions,
    ];
  }, [categoryOptions, t]);

  const dosageFormOptions: SearchableSelectOption[] = useMemo(() => {
    const base = MEDICINE_DOSAGE_FORMS.map((f) => ({
      value: f.value,
      label: t(f.labelKey, f.value),
    }));
    if (
      formData.dosageForm &&
      !base.some((b) => b.value.toLowerCase() === formData.dosageForm.toLowerCase())
    ) {
      base.push({ value: formData.dosageForm, label: formData.dosageForm });
    }
    return base;
  }, [t, formData.dosageForm]);

  const frequencyOptions: SearchableSelectOption[] = useMemo(() => {
    const base = MEDICINE_FREQUENCIES.map((fr) => ({
      value: fr.value,
      label: t(fr.labelKey, fr.value),
    }));
    if (
      formData.defaultFrequency &&
      !base.some((b) => b.value.toLowerCase() === formData.defaultFrequency.toLowerCase())
    ) {
      base.push({ value: formData.defaultFrequency, label: formData.defaultFrequency });
    }
    return base;
  }, [t, formData.defaultFrequency]);

  const durationOptions: SearchableSelectOption[] = useMemo(() => {
    const base = MEDICINE_DURATIONS.map((du) => ({
      value: du.value,
      label: t(du.labelKey, du.value),
    }));
    if (
      formData.defaultDuration &&
      !base.some((b) => b.value.toLowerCase() === formData.defaultDuration.toLowerCase())
    ) {
      base.push({ value: formData.defaultDuration, label: formData.defaultDuration });
    }
    return base;
  }, [t, formData.defaultDuration]);

  const branchFilterOptions: SearchableSelectOption[] = useMemo(() => {
    const opts: SearchableSelectOption[] = [
      { value: 'ALL', label: t('clinicPatients.allBranches', 'All Branches') },
    ];
    branches.forEach((b) => opts.push({ value: b.id, label: b.name }));
    return opts;
  }, [branches, t]);

  const statusFormOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ACTIVE', label: t('common.active', 'Active') },
      { value: 'INACTIVE', label: t('common.inactive', 'Inactive') },
    ],
    [t],
  );

  const handleOpenCreate = () => {
    if (!canManageMedicines) return;
    setEditingItem(null);
    setFormData({
      name: '',
      category: '',
      dosageForm: '',
      dosage: '',
      defaultFrequency: '',
      defaultDuration: '',
      instructions: '',
      description: '',
      status: 'ACTIVE',
    });
    setFormErrors({});
    setShowModal(true);
  };

  const handleOpenEdit = (item: ClinicMedicineItem) => {
    if (!canManageMedicines) return;
    setEditingItem(item);
    setFormData({
      name: item.name || '',
      category: item.category || '',
      dosageForm: item.dosageForm || '',
      dosage: item.dosage || '',
      defaultFrequency: item.defaultFrequency || '',
      defaultDuration: item.defaultDuration || '',
      instructions: item.instructions || '',
      description: item.description || '',
      status: item.status,
    });
    setFormErrors({});
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageMedicines) return;

    const errors: Record<string, string> = {};
    if (!formData.name.trim()) {
      errors.name = t('clinicMedicines.validation.nameRequired', 'Medicine name is required.');
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: formData.name.trim(),
        category: formData.category.trim() || undefined,
        dosageForm: formData.dosageForm.trim() || undefined,
        dosage: formData.dosage.trim() || undefined,
        defaultFrequency: formData.defaultFrequency.trim() || undefined,
        defaultDuration: formData.defaultDuration.trim() || undefined,
        instructions: formData.instructions.trim() || undefined,
        description: formData.description.trim() || undefined,
      };

      if (editingItem) {
        await clinicMedicineService.update(editingItem.id, {
          ...payload,
          status: formData.status,
        });
        toast.success(t('clinicMedicines.alerts.updateSuccess', 'Medicine updated successfully.'));
      } else {
        await clinicMedicineService.create(payload);
        toast.success(t('clinicMedicines.alerts.createSuccess', 'Medicine created successfully.'));
      }

      setShowModal(false);
      fetchMedicines(true);
      fetchStats();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('clinicMedicines.alerts.saveFailed', 'Failed to save medicine.'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingItem || !canDeleteMedicines) return;
    setSubmitting(true);
    try {
      await clinicMedicineService.delete(deletingItem.id);
      toast.success(t('clinicMedicines.alerts.deleteSuccess', 'Medicine deleted successfully.'));
      setDeletingItem(null);
      fetchMedicines(true);
      fetchStats();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('clinicMedicines.alerts.deleteFailed', 'Failed to delete medicine.'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const renderStatusBadge = (status: MedicineStatus) => (
    <StageBadge variant={status === 'ACTIVE' ? 'emerald' : 'rose'} size="sm" showDot>
      {status === 'ACTIVE' ? t('common.active', 'Active') : t('common.inactive', 'Inactive')}
    </StageBadge>
  );

  const renderRowActions = (item: ClinicMedicineItem, isMobile = false) => {
    const dim = isMobile ? '!min-h-[40px] !min-w-[40px]' : '';
    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        <Tooltip content={t('common.view', 'View Details')}>
          <ActionWellButton
            icon={<Eye size={14} />}
            variant="blue"
            label={t('common.view', 'View Details')}
            onClick={() => setViewingItem(item)}
            className={dim}
          />
        </Tooltip>

        {canManageMedicines && (
          <Tooltip content={t('common.edit', 'Edit')}>
            <ActionWellButton
              icon={<Edit2 size={14} />}
              variant="amber"
              label={t('common.edit', 'Edit')}
              onClick={() => handleOpenEdit(item)}
              className={dim}
            />
          </Tooltip>
        )}

        {canDeleteMedicines && (
          <Tooltip content={t('common.delete', 'Delete')}>
            <ActionWellButton
              icon={<Trash2 size={14} />}
              variant="rose"
              label={t('common.delete', 'Delete')}
              onClick={() => setDeletingItem(item)}
              className={dim}
            />
          </Tooltip>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('clinicMedicines.title', 'Medicines')}
        subtitle={t(
          'clinicMedicines.subtitle',
          'Manage clinic medicine catalog, dosages, dosage forms, routes, and usage instructions.',
        )}
        leadingIcon={<IconWell icon={<Pill size={20} />} variant="blue" size="lg" />}
        onRefresh={() => {
          fetchMedicines();
          fetchStats();
        }}
        refreshing={loading}
        elevated
        actions={
          canManageMedicines ? (
            <button
              type="button"
              className="ui-btn-primary w-full sm:w-auto !min-h-[42px]"
              onClick={handleOpenCreate}
            >
              <Plus size={16} />
              <span>{t('clinicMedicines.addBtn', 'Add Medicine')}</span>
            </button>
          ) : undefined
        }
      />

      {isTenantAdmin && (
        <AlertBanner
          variant="info"
          message={t(
            'clinicMedicines.tenantAdminReadOnlyNotice',
            'Organization oversight mode: Tenant Administrators can inspect medicine catalogs across branches and delete entries. Only Clinic Administrators can create or edit medicines.',
          )}
        />
      )}

      {/* KPI Strip (4 Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiStatCard
          label={t('clinicMedicines.stats.total', 'Total Medicines')}
          value={stats.total}
          icon={<Pill size={18} />}
          variant="blue"
          onClick={() => {
            setStatusFilter('ALL');
            setPage(1);
          }}
        />
        <KpiStatCard
          label={t('clinicMedicines.stats.active', 'Active Medicines')}
          value={stats.active}
          icon={<CheckCircle2 size={18} />}
          variant="emerald"
          onClick={() => {
            setStatusFilter('ACTIVE');
            setPage(1);
          }}
        />
        <KpiStatCard
          label={t('clinicMedicines.stats.inactive', 'Inactive Medicines')}
          value={stats.inactive}
          icon={<PauseCircle size={18} />}
          variant="rose"
          onClick={() => {
            setStatusFilter('INACTIVE');
            setPage(1);
          }}
        />
        <KpiStatCard
          label={t('clinicMedicines.stats.categories', 'Categories')}
          value={stats.categoriesCount}
          icon={<Tags size={18} />}
          variant="violet"
        />
      </div>

      {/* Filters */}
      <TableFilterBar<'ALL' | MedicineStatus>
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder={t(
          'clinicMedicines.searchPlaceholder',
          'Search by medicine name, category, dosage form, dosage, or instructions...',
        )}
        stageFilters={[
          { key: 'ALL', label: t('common.allStatuses', 'All Statuses'), variant: 'slate' },
          { key: 'ACTIVE', label: t('common.active', 'Active'), variant: 'emerald' },
          { key: 'INACTIVE', label: t('common.inactive', 'Inactive'), variant: 'rose' },
        ]}
        activeStage={statusFilter}
        onStageChange={(val) => {
          setStatusFilter(val);
          setPage(1);
        }}
        dropdownFilters={
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            <div className="w-full sm:w-[200px]">
              <SearchableSelect
                options={categoryFilterOptions}
                value={categoryFilter}
                onChange={(val) => {
                  setCategoryFilter(val || 'ALL');
                  setPage(1);
                }}
                placeholder={t('clinicMedicines.filters.allCategories', 'All Categories')}
              />
            </div>

            {isTenantAdmin && branches.length > 0 && (
              <div className="w-full sm:w-[210px]">
                <SearchableSelect
                  options={branchFilterOptions}
                  value={branchFilter}
                  onChange={(val) => {
                    setBranchFilter(val || 'ALL');
                    setPage(1);
                  }}
                  icon={<Building2 size={15} />}
                  placeholder={t('clinicPatients.allBranches', 'All Branches')}
                />
              </div>
            )}
          </div>
        }
      />

      {/* Table & Mobile Cards (Rule 11 Pagination always rendered when totalCount > 0) */}
      <DataTableShell
        loading={loading}
        isEmpty={!loading && medicines.length === 0}
        emptyState={{
          icon: <Pill size={24} />,
          title: t('clinicMedicines.noRecords', 'No medicines found'),
          description: search
            ? t('clinicMedicines.emptySearchDesc', 'Try adjusting your search or filter criteria.')
            : canManageMedicines
              ? t(
                  'clinicMedicines.noRecordsDesc',
                  'Add your first medicine to build your clinic prescription catalog.',
                )
              : t(
                  'clinicMedicines.noRecordsReadOnly',
                  'No medicines have been added by Clinic Administrators yet.',
                ),
          action:
            canManageMedicines && !search ? (
              <button type="button" className="ui-btn-primary !min-h-[42px]" onClick={handleOpenCreate}>
                <Plus size={16} />
                <span>{t('clinicMedicines.addBtn', 'Add Medicine')}</span>
              </button>
            ) : undefined,
        }}
        pagination={
          totalCount > 0
            ? {
                currentPage: page,
                totalPages,
                totalItems: totalCount,
                pageSize: limit,
                pageSizeOptions: [10, 25, 50, 100],
                onPageChange: (p) => setPage(p),
                onPageSizeChange: (sz) => {
                  setLimit(sz);
                  setPage(1);
                },
              }
            : null
        }
        mobileCards={medicines.map((item) => (
          <div key={item.id} className="p-4 space-y-3 bg-light-surface">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <IconWell
                  icon={<Pill size={16} />}
                  variant={item.status === 'ACTIVE' ? 'blue' : 'slate'}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="font-body text-body-md font-bold text-light-on-surface truncate">
                    {item.name}
                  </div>
                </div>
              </div>
              {renderStatusBadge(item.status)}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {item.dosage && (
                <StageBadge variant="blue" size="sm" mono>
                  {item.dosage}
                </StageBadge>
              )}
              {item.dosageForm && (
                <StageBadge variant="violet" size="sm">
                  {item.dosageForm}
                </StageBadge>
              )}
              {item.category && (
                <StageBadge variant="slate" size="sm">
                  {item.category}
                </StageBadge>
              )}
            </div>

            {(item.defaultFrequency || item.defaultDuration || item.instructions) && (
              <div className="bg-light-surface-container-low rounded-lg p-2.5 border border-hairline-border space-y-1 text-label-sm">
                {(item.defaultFrequency || item.defaultDuration) && (
                  <div className="font-semibold text-light-on-surface">
                    {[item.defaultFrequency, item.defaultDuration].filter(Boolean).join(' · ')}
                  </div>
                )}
                {item.instructions && (
                  <p className="text-light-on-surface-variant m-0 line-clamp-2">
                    {item.instructions}
                  </p>
                )}
              </div>
            )}

            {isTenantAdmin && item.branch?.name && (
              <div className="inline-flex items-center gap-1.5 text-label-sm text-light-on-surface-variant">
                <Building2 size={13} className="text-light-primary" />
                <span>{item.branch.name}</span>
              </div>
            )}

            <div className="pt-2.5 border-t border-hairline-border flex items-center justify-end">
              {renderRowActions(item, true)}
            </div>
          </div>
        ))}
      >
        <div className="overflow-x-auto bento-thin-scroll">
          <table className="w-full min-w-[960px] border-collapse text-left">
            <thead>
              <tr className="bg-slate-well border-b border-hairline-border">
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                  {t('clinicMedicines.table.medicine', 'Medicine')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                  {t('clinicMedicines.table.category', 'Category')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                  {t('clinicMedicines.table.dosageForm', 'Dosage & Form')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                  {t('clinicMedicines.table.schedule', 'Default Schedule')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                  {t('clinicMedicines.table.instructions', 'Instructions')}
                </th>
                {isTenantAdmin && (
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('clinicMedicines.table.branch', 'Branch')}
                  </th>
                )}
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                  {t('common.status', 'Status')}
                </th>
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                  {t('common.actions', 'Actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline-border">
              {medicines.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-slate-well/60 transition-colors duration-state-change"
                >
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <IconWell
                        icon={<Pill size={15} />}
                        variant={item.status === 'ACTIVE' ? 'blue' : 'slate'}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="font-body text-body-md font-bold text-light-on-surface">
                          {item.name}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3.5">
                    {item.category ? (
                      <StageBadge variant="slate" size="sm">
                        {item.category}
                      </StageBadge>
                    ) : (
                      <span className="text-light-on-surface-variant text-body-sm">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.dosage && (
                        <StageBadge variant="blue" size="sm" mono>
                          {item.dosage}
                        </StageBadge>
                      )}
                      {item.dosageForm && (
                        <StageBadge variant="violet" size="sm">
                          {item.dosageForm}
                        </StageBadge>
                      )}
                      {!item.dosage && !item.dosageForm && (
                        <span className="text-light-on-surface-variant text-body-sm">—</span>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3.5">
                    {item.defaultFrequency || item.defaultDuration ? (
                      <div className="space-y-0.5 text-body-sm">
                        {item.defaultFrequency && (
                          <div className="font-semibold text-light-on-surface">
                            {item.defaultFrequency}
                          </div>
                        )}
                        {item.defaultDuration && (
                          <div className="text-label-sm text-light-on-surface-variant">
                            {item.defaultDuration}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-light-on-surface-variant text-body-sm">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-body-sm text-light-on-surface-variant max-w-[240px]">
                    <div className="line-clamp-2">{item.instructions || item.description || '—'}</div>
                  </td>

                  {isTenantAdmin && (
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center gap-1.5 font-body text-body-sm text-light-on-surface">
                        <Building2 size={14} className="text-light-primary shrink-0" />
                        <span>{item.branch?.name || '—'}</span>
                      </span>
                    </td>
                  )}

                  <td className="px-4 py-3.5 text-center">{renderStatusBadge(item.status)}</td>
                  <td className="px-4 py-3.5 text-right">{renderRowActions(item)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DataTableShell>

      {/* VIEW DETAILS MODAL */}
      <ModalShell
        isOpen={Boolean(viewingItem)}
        onClose={() => setViewingItem(null)}
        size="lg"
        zIndex={1070}
        icon={<Pill size={18} />}
        iconVariant="blue"
        title={viewingItem?.name || ''}
        subtitle={
          viewingItem?.category ||
          t('clinicMedicines.viewModal.subtitle', 'Medicine Catalog Specifications')
        }
        headerBadge={viewingItem ? renderStatusBadge(viewingItem.status) : undefined}
        footer={
          viewingItem ? (
            <>
              <button
                type="button"
                className="ui-btn-secondary w-full sm:w-auto"
                onClick={() => setViewingItem(null)}
              >
                {t('common.close', 'Close')}
              </button>
              {canManageMedicines && (
                <button
                  type="button"
                  className="ui-btn-primary w-full sm:w-auto"
                  onClick={() => {
                    const item = viewingItem;
                    setViewingItem(null);
                    handleOpenEdit(item);
                  }}
                >
                  <Edit2 size={14} />
                  <span>{t('common.edit', 'Edit')}</span>
                </button>
              )}
            </>
          ) : undefined
        }
      >
        {viewingItem && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border">
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                  {t('clinicMedicines.fields.dosage', 'Dosage / Strength')}
                </span>
                <span className="font-mono text-body-md font-bold text-light-primary">
                  {viewingItem.dosage || '—'}
                </span>
              </div>
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                  {t('clinicMedicines.fields.dosageForm', 'Dosage Form')}
                </span>
                <span className="font-body text-body-sm font-semibold text-light-on-surface">
                  {viewingItem.dosageForm || '—'}
                </span>
              </div>
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                  {t('clinicMedicines.fields.category', 'Category')}
                </span>
                <span className="font-body text-body-sm font-semibold text-light-on-surface">
                  {viewingItem.category || '—'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border">
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                  {t('clinicMedicines.fields.defaultFrequency', 'Default Frequency')}
                </span>
                <span className="font-body text-body-sm font-semibold text-light-on-surface">
                  {viewingItem.defaultFrequency || '—'}
                </span>
              </div>
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                  {t('clinicMedicines.fields.defaultDuration', 'Default Duration')}
                </span>
                <span className="font-body text-body-sm font-semibold text-light-on-surface">
                  {viewingItem.defaultDuration || '—'}
                </span>
              </div>
            </div>

            <div>
              <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                {t('clinicMedicines.fields.instructions', 'Usage Instructions')}
              </span>
              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border font-body text-body-sm text-light-on-surface whitespace-pre-wrap">
                {viewingItem.instructions ||
                  t('clinicMedicines.viewModal.noInstructions', 'No usage instructions recorded.')}
              </div>
            </div>

            <div>
              <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                {t('clinicMedicines.fields.description', 'Description / Clinical Notes')}
              </span>
              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border font-body text-body-sm text-light-on-surface whitespace-pre-wrap">
                {viewingItem.description || t('common.noDescription', 'No description provided.')}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-hairline-border text-label-sm">
              {viewingItem.branch && (
                <div>
                  <span className="block uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                    {t('clinicMedicines.table.branch', 'Branch')}
                  </span>
                  <span className="font-semibold text-light-on-surface">
                    {viewingItem.branch.name}
                  </span>
                </div>
              )}
              <div>
                <span className="block uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                  {t('common.created', 'Created')}
                </span>
                <span className="font-mono text-light-on-surface tabular-nums">
                  {formatDate(viewingItem.createdAt, { format: 'medium' })}
                </span>
              </div>
              <div>
                <span className="block uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                  {t('common.updated', 'Last Updated')}
                </span>
                <span className="font-mono text-light-on-surface tabular-nums">
                  {formatDate(viewingItem.updatedAt, { format: 'medium' })}
                </span>
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* CREATE / EDIT MODAL (Clinic Admin Only) */}
      {canManageMedicines && (
        <ModalShell
          isOpen={showModal}
          onClose={() => !submitting && setShowModal(false)}
          disableClose={submitting}
          size="xl"
          zIndex={1070}
          icon={<Pill size={18} />}
          iconVariant="blue"
          title={
            editingItem
              ? t('clinicMedicines.modal.editTitle', 'Edit Medicine')
              : t('clinicMedicines.modal.createTitle', 'Add New Medicine')
          }
          subtitle={
            editingItem
              ? t('clinicMedicines.modal.editSubtitle', 'Update medicine specifications, dosage, and instructions.')
              : t('clinicMedicines.modal.createSubtitle', 'Register general medical details for clinic prescriptions.')
          }
          footer={
            <>
              <button
                type="button"
                className="ui-btn-secondary w-full sm:w-auto !min-h-[42px]"
                onClick={() => setShowModal(false)}
                disabled={submitting}
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="submit"
                form="clinic-medicine-form"
                className="ui-btn-primary w-full sm:w-auto !min-h-[42px]"
                disabled={submitting}
              >
                {submitting && (
                  <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                )}
                <span>
                  {editingItem
                    ? t('common.saveChanges', 'Save Changes')
                    : t('clinicMedicines.modal.createBtn', 'Save Medicine')}
                </span>
              </button>
            </>
          }
        >
          <form id="clinic-medicine-form" onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1">
                  {t('clinicMedicines.fields.name', 'Medicine Name')}{' '}
                  <span className="text-light-error">*</span>
                </label>
                <input
                  type="text"
                  className={`ui-input !min-h-[40px] ${formErrors.name ? 'border-light-error' : ''}`}
                  value={formData.name}
                  onChange={(e) => {
                    setFormData((prev) => ({ ...prev, name: e.target.value }));
                    if (formErrors.name) setFormErrors((prev) => ({ ...prev, name: '' }));
                  }}
                  placeholder={t(
                    'clinicMedicines.fields.namePlaceholder',
                    'e.g., Amoxicillin, Ibuprofen, Chlorhexidine',
                  )}
                  maxLength={150}
                  autoFocus
                  required
                />
                {formErrors.name && (
                  <p className="font-body text-label-sm text-light-error mt-1">{formErrors.name}</p>
                )}
              </div>

              <div>
                <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1">
                  {t('clinicMedicines.fields.category', 'Therapeutic Category')}
                </label>
                <SearchableSelect
                  options={categoryOptions}
                  value={formData.category}
                  onChange={(val) => setFormData((prev) => ({ ...prev, category: val }))}
                  placeholder={t('clinicMedicines.fields.categoryPlaceholder', 'Select category...')}
                />
              </div>

              <div>
                <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1">
                  {t('clinicMedicines.fields.dosageForm', 'Dosage Form')}
                </label>
                <SearchableSelect
                  options={dosageFormOptions}
                  value={formData.dosageForm}
                  onChange={(val) => setFormData((prev) => ({ ...prev, dosageForm: val }))}
                  placeholder={t('clinicMedicines.fields.dosageFormPlaceholder', 'e.g., Capsule, Tablet...')}
                />
              </div>

              <div>
                <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1">
                  {t('clinicMedicines.fields.dosage', 'Dosage / Strength')}
                </label>
                <input
                  type="text"
                  className="ui-input !min-h-[40px]"
                  value={formData.dosage}
                  onChange={(e) => setFormData((prev) => ({ ...prev, dosage: e.target.value }))}
                  placeholder={t(
                    'clinicMedicines.fields.dosagePlaceholder',
                    'e.g., 500 mg, 400 mg, 0.12%',
                  )}
                  maxLength={100}
                />
              </div>

              <div>
                <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1">
                  {t('clinicMedicines.fields.defaultFrequency', 'Default Frequency')}
                </label>
                <datalist id="med-frequency-presets">
                  {frequencyOptions.map((opt) => (
                    <option key={opt.value} value={opt.label} />
                  ))}
                </datalist>
                <input
                  type="text"
                  list="med-frequency-presets"
                  className="ui-input !min-h-[40px]"
                  value={formData.defaultFrequency}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, defaultFrequency: e.target.value }))
                  }
                  placeholder={t(
                    'clinicMedicines.fields.frequencyPlaceholder',
                    'e.g., Every 8 hours...',
                  )}
                  maxLength={150}
                />
              </div>

              <div>
                <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1">
                  {t('clinicMedicines.fields.defaultDuration', 'Default Duration')}
                </label>
                <datalist id="med-duration-presets">
                  {durationOptions.map((opt) => (
                    <option key={opt.value} value={opt.label} />
                  ))}
                </datalist>
                <input
                  type="text"
                  list="med-duration-presets"
                  className="ui-input !min-h-[40px]"
                  value={formData.defaultDuration}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, defaultDuration: e.target.value }))
                  }
                  placeholder={t('clinicMedicines.fields.durationPlaceholder', 'e.g., 7 days...')}
                  maxLength={100}
                />
              </div>

              {editingItem && (
                <div className="sm:col-span-2">
                  <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1">
                    {t('common.status', 'Status')}
                  </label>
                  <SearchableSelect
                    options={statusFormOptions}
                    value={formData.status}
                    onChange={(val) =>
                      setFormData((prev) => ({ ...prev, status: val as MedicineStatus }))
                    }
                    placeholder={t('common.selectStatus', 'Select Status')}
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1">
                {t('clinicMedicines.fields.instructions', 'Usage Instructions')}
              </label>
              <textarea
                rows={2}
                className="ui-textarea resize-y"
                value={formData.instructions}
                onChange={(e) => setFormData((prev) => ({ ...prev, instructions: e.target.value }))}
                placeholder={t(
                  'clinicMedicines.fields.instructionsPlaceholder',
                  'e.g., Take after meals with a full glass of water. Complete the full course.',
                )}
              />
            </div>

            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1">
                {t('clinicMedicines.fields.description', 'Description / Clinical Notes')}
              </label>
              <textarea
                rows={2}
                className="ui-textarea resize-y"
                value={formData.description}
                onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                placeholder={t(
                  'clinicMedicines.fields.descPlaceholder',
                  'Optional clinical indications, contraindications, or storage notes...',
                )}
              />
            </div>
          </form>
        </ModalShell>
      )}

      {/* DELETE CONFIRMATION MODAL (Tenant Admin Only) */}
      {canDeleteMedicines && (
        <DeleteConfirmationModal
          isOpen={Boolean(deletingItem)}
          onClose={() => !submitting && setDeletingItem(null)}
          onConfirm={handleDeleteConfirm}
          title={t('clinicMedicines.deleteModal.title', 'Delete Medicine')}
          entityName={
            deletingItem
              ? deletingItem.dosage
                ? `${deletingItem.name} (${deletingItem.dosage})`
                : deletingItem.name
              : undefined
          }
          message={t(
            'clinicMedicines.deleteModal.confirmPrompt',
            'Are you sure you want to permanently delete "{{name}}"? Existing patient prescriptions will preserve their snapshot details.',
            { name: deletingItem?.name || '' },
          )}
          warning={t('clinicMedicines.deleteModal.warning', 'This action cannot be undone.')}
          confirmText={t('common.delete', 'Delete')}
          loading={submitting}
          zIndex={1080}
        />
      )}
    </div>
  );
};

export default ClinicMedicinesPage;
