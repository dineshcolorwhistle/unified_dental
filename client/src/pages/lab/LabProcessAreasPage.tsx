import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import {
  ActionWellButton,
  DataTableShell,
  IconWell,
  KpiStatCard,
  ModalShell,
  PageHeader,
  StageBadge,
  TableFilterBar,
} from '../../components/ui';
import { formatDate } from '../../core/utils/dateUtils';
import { Building2, Edit2, Layers, Plus, Trash2, Workflow } from 'lucide-react';

interface ProcessAreaRecord {
  id: string;
  name: string;
  description?: string | null;
  branchId?: string | null;
  createdAt: string;
  branch: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
  _count: {
    processes: number;
  };
}

export const LabProcessAreasPage: React.FC = () => {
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

  const [areas, setAreas] = useState<ProcessAreaRecord[]>([]);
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
  const [editingArea, setEditingArea] = useState<ProcessAreaRecord | null>(null);
  const [deletingArea, setDeletingArea] = useState<ProcessAreaRecord | null>(null);

  // Form States
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    branchId: '',
  });

  const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});

  // Fetch branches (for Tenant Admin)
  useEffect(() => {
    const fetchBranches = async () => {
      try {
        const res = await api.get('/branches', { params: { moduleKey: 'LAB' } });
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        setBranches(list);
      } catch (err) {
        console.error('Failed to load branches', err);
      }
    };

    fetchBranches();
  }, []);

  // Fetch Process Areas
  const fetchAreas = async () => {
    setLoading(true);
    try {
      const params: any = {};
      if (selectedBranchFilter && selectedBranchFilter !== 'all') {
        params.branchId = selectedBranchFilter;
      }
      if (search.trim()) {
        params.search = search.trim();
      }

      const res = await api.get('/lab/process-areas', { params });
      const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
      setAreas(list);
    } catch (err: any) {
      console.error('Failed to fetch process areas', err);
      toast.error(err?.response?.data?.message || t('labProcessAreas.alerts.createFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAreas();
  }, [selectedBranchFilter]);

  // Branch Options for Select
  const branchOptions: SearchableSelectOption[] = useMemo(() => {
    const options: SearchableSelectOption[] = [
      { value: 'all', label: t('labProcessAreas.allBranches') },
    ];
    branches.forEach((b) => {
      options.push({ value: b.id, label: b.name });
    });
    return options;
  }, [branches, t]);

  const modalBranchOptions: SearchableSelectOption[] = useMemo(() => {
    return branches.map((b) => ({ value: b.id, label: b.name }));
  }, [branches]);

  // Client-side filtering & pagination
  const filteredAreas = useMemo(() => {
    let result = areas;
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      result = result.filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          (a.description && a.description.toLowerCase().includes(q)),
      );
    }
    return result;
  }, [areas, search]);

  const totalPages = Math.ceil(filteredAreas.length / pageSize) || 1;
  const paginatedAreas = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredAreas.slice(start, start + pageSize);
  }, [filteredAreas, currentPage, pageSize]);

  // Open Create Modal
  const openCreateModal = () => {
    setFormData({
      name: '',
      description: '',
      branchId: branches[0]?.id || '',
    });
    setFormErrors({});
    setShowCreateModal(true);
  };

  // Open Edit Modal
  const openEditModal = (area: ProcessAreaRecord) => {
    setEditingArea(area);
    setFormData({
      name: area.name,
      description: area.description || '',
      branchId: area.branchId || branches[0]?.id || '',
    });
    setFormErrors({});
  };

  // Validate form
  const validateForm = () => {
    const errors: { [key: string]: string } = {};
    if (!formData.name.trim()) {
      errors.name = t('labProcessAreas.errors.nameRequired', 'Area name is required');
    }
    if (isTenantAdmin && !formData.branchId) {
      errors.branchId = t('labProcessAreas.errors.branchRequired', 'Branch selection is required');
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Handle Create Submit
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      const payload: any = {
        name: formData.name.trim(),
        description: formData.description.trim() || undefined,
      };
      if (isTenantAdmin && formData.branchId) {
        payload.branchId = formData.branchId;
      }

      await api.post('/lab/process-areas', payload);
      toast.success(t('labProcessAreas.alerts.createSuccess', { name: formData.name }));
      setShowCreateModal(false);
      fetchAreas();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('labProcessAreas.alerts.createFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Edit Submit
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingArea || !validateForm()) return;

    setSubmitting(true);
    try {
      const payload: any = {
        name: formData.name.trim(),
        description: formData.description.trim() || undefined,
      };
      if (isTenantAdmin && formData.branchId) {
        payload.branchId = formData.branchId;
      }

      await api.patch(`/lab/process-areas/${editingArea.id}`, payload);
      toast.success(t('labProcessAreas.alerts.updateSuccess', { name: formData.name }));
      setEditingArea(null);
      fetchAreas();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('labProcessAreas.alerts.updateFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Delete Confirm
  const handleDelete = async () => {
    if (!deletingArea) return;

    setSubmitting(true);
    try {
      await api.delete(`/lab/process-areas/${deletingArea.id}`);
      toast.success(t('labProcessAreas.alerts.deleteSuccess', { name: deletingArea.name }));
      setDeletingArea(null);
      fetchAreas();
    } finally {
      setSubmitting(false);
    }
  };

  // Summary stats
  const totalLinkedProcesses = useMemo(() => {
    return areas.reduce((sum, a) => sum + (a._count?.processes || 0), 0);
  }, [areas]);

  const branchScopeDisplay = isLabAdmin
    ? areas[0]?.branch?.name || t('labProcessAreas.assignedBranch', 'Assigned Branch')
    : selectedBranchFilter === 'all'
    ? t('labProcessAreas.allBranches')
    : branches.find((b) => b.id === selectedBranchFilter)?.name ||
      t('labProcessAreas.branchFallback', 'Branch');

  const closeFormModal = () => {
    if (submitting) return;
    setShowCreateModal(false);
    setEditingArea(null);
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('labProcessAreas.pageTitle')}
        subtitle={t('labProcessAreas.pageDesc')}
        leadingIcon={<IconWell icon="layers" variant="blue" size="lg" iconSize="lg" />}
        onRefresh={fetchAreas}
        refreshing={loading}
        actions={
          <button
            type="button"
            onClick={openCreateModal}
            className="ui-btn-primary whitespace-nowrap"
          >
            <Plus size={16} />
            <span>{t('labProcessAreas.createBtn')}</span>
          </button>
        }
      />

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('labProcessAreas.stats.totalAreas')}
          value={areas.length}
          icon="layers"
          variant="blue"
        />
        <KpiStatCard
          label={t('labProcessAreas.stats.activeProcesses')}
          value={totalLinkedProcesses}
          icon="account_tree"
          variant="emerald"
        />
        <KpiStatCard
          label={t('labProcessAreas.stats.branchScope')}
          value={
            <span className="font-headline text-headline-sm sm:text-headline-md leading-tight break-words">
              {branchScopeDisplay}
            </span>
          }
          icon="domain"
          variant="amber"
        />
      </section>

      {/* Filter Toolbar */}
      <TableFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setCurrentPage(1);
        }}
        searchPlaceholder={t('labProcessAreas.searchPlaceholder')}
        dropdownFilters={
          isTenantAdmin && branches.length > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
              <span className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                {t('labProcessAreas.filterBranch')}:
              </span>
              <div className="w-full sm:w-64">
                <SearchableSelect
                  options={branchOptions}
                  value={selectedBranchFilter}
                  onChange={(val) => {
                    setSelectedBranchFilter(val);
                    setCurrentPage(1);
                  }}
                />
              </div>
            </div>
          ) : undefined
        }
      />

      {/* Responsive Table + Mobile Cards + Rule-11 Pagination */}
      <DataTableShell
        loading={loading}
        isEmpty={paginatedAreas.length === 0}
        emptyState={{
          icon: 'layers',
          title: t('labProcessAreas.table.noAreasTitle'),
          description: t('labProcessAreas.table.noAreasDesc'),
          action: (
            <button type="button" onClick={openCreateModal} className="ui-btn-primary">
              <Plus size={16} />
              <span>{t('labProcessAreas.table.createFirstBtn')}</span>
            </button>
          ),
        }}
        pagination={{
          currentPage,
          totalPages,
          pageSize,
          pageSizeOptions: [10, 25, 50, 100],
          totalItems: filteredAreas.length,
          onPageChange: setCurrentPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setCurrentPage(1);
          },
        }}
        mobileCards={
          <div className="divide-y divide-hairline-border">
            {paginatedAreas.map((area) => (
              <div key={area.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-md bg-stage-blue-bg text-stage-blue-text flex items-center justify-center font-label text-label-lg font-bold shrink-0">
                      {area.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-body text-body-md font-semibold text-light-on-surface break-words">
                        {area.name}
                      </div>
                      <div className="font-body text-body-sm text-light-on-surface-variant line-clamp-2 mt-0.5">
                        {area.description || '—'}
                      </div>
                    </div>
                  </div>
                  <StageBadge
                    variant={area._count.processes > 0 ? 'blue' : 'slate'}
                    size="sm"
                    mono
                  >
                    <Workflow size={11} className="inline mr-1" />
                    {area._count.processes}
                  </StageBadge>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline-border">
                  <div className="flex flex-wrap items-center gap-3 font-body text-body-sm text-light-on-surface-variant">
                    {isTenantAdmin && (
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 size={13} />
                        <span>{area.branch?.name || '—'}</span>
                      </span>
                    )}
                    <span>{formatDate(area.createdAt)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <ActionWellButton
                      icon={<Edit2 size={15} />}
                      variant="slate"
                      label={t('labProcessAreas.table.editTooltip')}
                      onClick={() => openEditModal(area)}
                    />
                    {isTenantAdmin && (
                      <ActionWellButton
                        icon={<Trash2 size={15} />}
                        variant="rose"
                        label={t('labProcessAreas.table.deleteTooltip')}
                        onClick={() => setDeletingArea(area)}
                      />
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        }
      >
        <table className="w-full min-w-[720px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labProcessAreas.table.name')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labProcessAreas.table.description')}
              </th>
              {isTenantAdmin && (
                <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  {t('labProcessAreas.table.branch')}
                </th>
              )}
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labProcessAreas.table.processesCount')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labProcessAreas.table.created')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                {t('labProcessAreas.table.actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {paginatedAreas.map((area) => (
              <tr key={area.id} className="hover:bg-slate-well/40 transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-md bg-stage-blue-bg text-stage-blue-text flex items-center justify-center font-label text-label-md font-bold shrink-0">
                      {area.name.charAt(0).toUpperCase()}
                    </div>
                    <span className="font-body text-body-md font-semibold text-light-on-surface">
                      {area.name}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant max-w-[280px] truncate">
                  {area.description || '—'}
                </td>
                {isTenantAdmin && (
                  <td className="px-4 py-3 font-body text-body-sm text-light-on-surface">
                    <div className="inline-flex items-center gap-1.5">
                      <Building2 size={14} className="text-light-on-surface-variant shrink-0" />
                      <span>{area.branch?.name || '—'}</span>
                    </div>
                  </td>
                )}
                <td className="px-4 py-3">
                  <StageBadge
                    variant={area._count.processes > 0 ? 'blue' : 'slate'}
                    size="sm"
                    mono
                  >
                    <Workflow size={12} className="inline mr-1" />
                    {area._count.processes}
                  </StageBadge>
                </td>
                <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {formatDate(area.createdAt)}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <ActionWellButton
                      icon={<Edit2 size={14} />}
                      variant="slate"
                      label={t('labProcessAreas.table.editTooltip')}
                      onClick={() => openEditModal(area)}
                    />
                    {isTenantAdmin && (
                      <ActionWellButton
                        icon={<Trash2 size={14} />}
                        variant="rose"
                        label={t('labProcessAreas.table.deleteTooltip')}
                        onClick={() => setDeletingArea(area)}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {/* Create / Edit Modal */}
      <ModalShell
        isOpen={Boolean(showCreateModal || editingArea)}
        onClose={closeFormModal}
        disableClose={submitting}
        size="md"
        icon={<Layers size={18} />}
        iconVariant="blue"
        title={
          editingArea
            ? t('labProcessAreas.modal.editTitle')
            : t('labProcessAreas.modal.createTitle')
        }
        subtitle={
          editingArea
            ? t('labProcessAreas.modal.editSubtitle')
            : t('labProcessAreas.modal.createSubtitle')
        }
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary"
              onClick={closeFormModal}
              disabled={submitting}
            >
              {t('labProcessAreas.modal.cancel')}
            </button>
            <button
              type="submit"
              form="process-area-form"
              className="ui-btn-primary min-w-[120px]"
              disabled={submitting}
            >
              {submitting
                ? t('labProcessAreas.modal.submitting')
                : editingArea
                ? t('labProcessAreas.modal.submitEdit')
                : t('labProcessAreas.modal.submitCreate')}
            </button>
          </>
        }
      >
        <form
          id="process-area-form"
          onSubmit={editingArea ? handleEditSubmit : handleCreateSubmit}
          className="space-y-4"
        >
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('labProcessAreas.modal.name')} *
            </label>
            <input
              type="text"
              className={`ui-input ${formErrors.name ? 'border-light-error' : ''}`}
              value={formData.name}
              onChange={(e) => {
                setFormData({ ...formData, name: e.target.value });
                if (formErrors.name) setFormErrors({ ...formErrors, name: '' });
              }}
              placeholder={t('labProcessAreas.modal.namePlaceholder')}
            />
            {formErrors.name && (
              <span className="block font-body text-body-sm text-stage-rose-text mt-1">
                {formErrors.name}
              </span>
            )}
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('labProcessAreas.modal.description')}
            </label>
            <textarea
              className="ui-textarea resize-y"
              rows={3}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder={t('labProcessAreas.modal.descriptionPlaceholder')}
            />
          </div>

          {isTenantAdmin && (
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {t('labProcessAreas.modal.branch')} *
              </label>
              <SearchableSelect
                options={modalBranchOptions}
                value={formData.branchId}
                onChange={(val) => {
                  setFormData({ ...formData, branchId: val });
                  if (formErrors.branchId) setFormErrors({ ...formErrors, branchId: '' });
                }}
                placeholder={t('labProcessAreas.modal.branchPlaceholder')}
              />
              {formErrors.branchId && (
                <span className="block font-body text-body-sm text-stage-rose-text mt-1">
                  {formErrors.branchId}
                </span>
              )}
            </div>
          )}
        </form>
      </ModalShell>

      {/* Delete Confirmation & Restriction Modal (Tenant Admin Only) */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingArea)}
        onClose={() => !submitting && setDeletingArea(null)}
        onConfirm={handleDelete}
        title={t('labProcessAreas.deleteModal.title')}
        entityName={deletingArea?.name}
        message={t('labProcessAreas.deleteModal.confirm', { name: deletingArea?.name || '' })}
        warning={t('labProcessAreas.deleteModal.warning')}
        confirmText={t('labProcessAreas.deleteModal.confirmBtn')}
        loading={submitting}
        isBlocked={Boolean(deletingArea && (deletingArea._count?.processes || 0) > 0)}
        blockedMessage={
          deletingArea
            ? t('common.deleteBlocked.labProcessArea', {
                name: deletingArea.name,
                count: deletingArea._count?.processes || 0,
              })
            : undefined
        }
        dependencies={
          deletingArea && (deletingArea._count?.processes || 0) > 0
            ? [
                {
                  label: t('common.deleteBlocked.labProcessAreaDepLabel'),
                  count: deletingArea._count?.processes || 0,
                },
              ]
            : undefined
        }
      />
    </div>
  );
};
