import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { Tooltip } from '../../components/common/Tooltip';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import {
  ActionWellButton,
  DataTableShell,
  EmptyState,
  IconWell,
  KpiStatCard,
  ModalShell,
  PageHeader,
  StageBadge,
  TableFilterBar,
} from '../../components/ui';
import { formatDate, formatCurrency } from '../../core/utils/dateUtils';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Edit2,
  ListOrdered,
  Plus,
  Shapes,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';

interface ProcessAssignment {
  id: string;
  sequence: number;
  process: {
    id: string;
    name: string;
    type: string;
    processArea?: {
      id: string;
      name: string;
    } | null;
  };
}

interface ProsthesisTypeRecord {
  id: string;
  name: string;
  description?: string | null;
  price: number | string;
  branchId?: string | null;
  createdAt: string;
  branch: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
  processAssignments: ProcessAssignment[];
}

export const LabProsthesisPage: React.FC = () => {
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

  const [types, setTypes] = useState<ProsthesisTypeRecord[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [availableProcesses, setAvailableProcesses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState('all');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingType, setEditingType] = useState<ProsthesisTypeRecord | null>(null);
  const [reorderingType, setReorderingType] = useState<ProsthesisTypeRecord | null>(null);
  const [deletingType, setDeletingType] = useState<ProsthesisTypeRecord | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    price: 0,
    branchId: '',
    processIds: [] as string[],
  });

  const [selectedProcessToAdd, setSelectedProcessToAdd] = useState('');
  const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});

  // Reorder Modal State
  const [reorderStepIds, setReorderStepIds] = useState<string[]>([]);

  // Fetch branches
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

  // Fetch available processes for active branch
  const activeBranchId = isTenantAdmin
    ? formData.branchId || (selectedBranchFilter !== 'all' ? selectedBranchFilter : branches[0]?.id)
    : user?.activeBranchId || user?.availableBranches?.[0]?.id;

  useEffect(() => {
    const fetchProcesses = async () => {
      try {
        const res = await api.get('/lab/processes', {
          params: activeBranchId ? { branchId: activeBranchId } : {},
        });
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        setAvailableProcesses(list);
      } catch (err) {
        console.error('Failed to load processes for branch', err);
      }
    };
    if (activeBranchId || showCreateModal || editingType) {
      fetchProcesses();
    }
  }, [activeBranchId, showCreateModal, editingType]);

  // Fetch Prosthesis Types
  const fetchTypes = async () => {
    setLoading(true);
    try {
      const params: any = {};
      if (selectedBranchFilter && selectedBranchFilter !== 'all') {
        params.branchId = selectedBranchFilter;
      }
      if (search.trim()) {
        params.search = search.trim();
      }

      const res = await api.get('/lab/prosthesis-types', { params });
      const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
      setTypes(list);
    } catch (err: any) {
      console.error('Failed to fetch prosthesis types', err);
      toast.error(err?.response?.data?.message || t('labProsthesisTypes.alerts.createFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTypes();
  }, [selectedBranchFilter]);

  // Branch Options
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

  // Process Select Options for Recipe Builder
  const processSelectOptions: SearchableSelectOption[] = useMemo(() => {
    return availableProcesses.map((p) => ({
      value: p.id,
      label: `${p.name} (${p.processArea?.name || p.type})`,
    }));
  }, [availableProcesses]);

  // Client-side filtering & pagination
  const filteredTypes = useMemo(() => {
    let result = types;
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      result = result.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          (item.description && item.description.toLowerCase().includes(q)),
      );
    }
    return result;
  }, [types, search]);

  const totalPages = Math.ceil(filteredTypes.length / pageSize) || 1;
  const paginatedTypes = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTypes.slice(start, start + pageSize);
  }, [filteredTypes, currentPage, pageSize]);

  // Open Create
  const openCreateModal = () => {
    setFormData({
      name: '',
      description: '',
      price: 0,
      branchId: branches[0]?.id || '',
      processIds: [],
    });
    setSelectedProcessToAdd('');
    setFormErrors({});
    setShowCreateModal(true);
  };

  // Open Edit
  const openEditModal = (item: ProsthesisTypeRecord) => {
    setEditingType(item);
    setFormData({
      name: item.name,
      description: item.description || '',
      price: Number(item.price) || 0,
      branchId: item.branchId || branches[0]?.id || '',
      processIds: item.processAssignments.map((a) => a.process.id),
    });
    setSelectedProcessToAdd('');
    setFormErrors({});
  };

  // Open Reorder Modal
  const openReorderModal = (item: ProsthesisTypeRecord) => {
    setReorderingType(item);
    setReorderStepIds(item.processAssignments.map((a) => a.process.id));
  };

  // Add process step
  const handleAddStep = () => {
    if (!selectedProcessToAdd) return;
    setFormData((prev) => ({
      ...prev,
      processIds: [...prev.processIds, selectedProcessToAdd],
    }));
    setSelectedProcessToAdd('');
  };

  // Remove step
  const handleRemoveStep = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      processIds: prev.processIds.filter((_, i) => i !== index),
    }));
  };

  // Move step up in form
  const handleMoveStepUp = (index: number) => {
    if (index === 0) return;
    setFormData((prev) => {
      const copy = [...prev.processIds];
      const temp = copy[index - 1];
      copy[index - 1] = copy[index];
      copy[index] = temp;
      return { ...prev, processIds: copy };
    });
  };

  // Move step down in form
  const handleMoveStepDown = (index: number) => {
    setFormData((prev) => {
      if (index >= prev.processIds.length - 1) return prev;
      const copy = [...prev.processIds];
      const temp = copy[index + 1];
      copy[index + 1] = copy[index];
      copy[index] = temp;
      return { ...prev, processIds: copy };
    });
  };

  // Validate form
  const validateForm = () => {
    const errors: { [key: string]: string } = {};
    if (!formData.name.trim()) {
      errors.name = t('labProsthesisTypes.modal.nameRequired', 'Prosthesis name is required');
    }
    if (formData.price < 0) {
      errors.price = t('labProsthesisTypes.errors.priceNegative', 'Price cannot be negative');
    }
    if (isTenantAdmin && !formData.branchId) {
      errors.branchId = t(
        'labProsthesisTypes.errors.branchRequired',
        'Branch selection is required',
      );
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Create Submit
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      const payload: any = {
        name: formData.name.trim(),
        description: formData.description.trim() || undefined,
        price: Number(formData.price) || 0,
        processIds: formData.processIds,
      };
      if (isTenantAdmin && formData.branchId) {
        payload.branchId = formData.branchId;
      }

      await api.post('/lab/prosthesis-types', payload);
      toast.success(t('labProsthesisTypes.alerts.createSuccess', { name: formData.name }));
      setShowCreateModal(false);
      fetchTypes();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('labProsthesisTypes.alerts.createFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  // Edit Submit
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingType || !validateForm()) return;

    setSubmitting(true);
    try {
      const payload: any = {
        name: formData.name.trim(),
        description: formData.description.trim() || undefined,
        price: Number(formData.price) || 0,
        processIds: formData.processIds,
      };
      if (isTenantAdmin && formData.branchId) {
        payload.branchId = formData.branchId;
      }

      await api.patch(`/lab/prosthesis-types/${editingType.id}`, payload);
      toast.success(t('labProsthesisTypes.alerts.updateSuccess', { name: formData.name }));
      setEditingType(null);
      fetchTypes();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('labProsthesisTypes.alerts.updateFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  // Reorder Submit
  const handleReorderSubmit = async () => {
    if (!reorderingType) return;

    setSubmitting(true);
    try {
      await api.put(`/lab/prosthesis-types/${reorderingType.id}/reorder`, {
        processIds: reorderStepIds,
      });
      toast.success(t('labProsthesisTypes.reorderModal.reorderSuccess'));
      setReorderingType(null);
      fetchTypes();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('labProsthesisTypes.reorderModal.reorderFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  // Delete Confirm
  const handleDelete = async () => {
    if (!deletingType) return;

    setSubmitting(true);
    try {
      await api.delete(`/lab/prosthesis-types/${deletingType.id}`);
      toast.success(t('labProsthesisTypes.alerts.deleteSuccess', { name: deletingType.name }));
      setDeletingType(null);
      fetchTypes();
    } finally {
      setSubmitting(false);
    }
  };

  // Helper to get process by ID
  const getProcessById = (id: string) => {
    return availableProcesses.find((p) => p.id === id);
  };

  // Stats calculation
  const stats = useMemo(() => {
    const total = types.length;
    const configuredCount = types.filter((item) => (item.processAssignments?.length || 0) > 0).length;
    return { total, configuredCount };
  }, [types]);

  const branchScopeDisplay = isLabAdmin
    ? types[0]?.branch?.name || t('labProcessAreas.assignedBranch', 'Assigned Branch')
    : selectedBranchFilter === 'all'
    ? t('labProcessAreas.allBranches')
    : branches.find((b) => b.id === selectedBranchFilter)?.name ||
      t('labProcessAreas.branchFallback', 'Branch');

  const closeFormModal = () => {
    if (submitting) return;
    setShowCreateModal(false);
    setEditingType(null);
  };

  const renderWorkflowBadge = (item: ProsthesisTypeRecord) => {
    if (item.processAssignments.length === 0) {
      return (
        <span className="font-body text-body-sm text-light-on-surface-variant italic">
          {t('labProsthesisTypes.table.noStepsConfigured')}
        </span>
      );
    }

    return (
      <Tooltip
        position="top"
        content={
          <div className="p-1 min-w-[170px] max-w-[280px] whitespace-normal">
            <div className="font-label text-[11px] font-bold uppercase tracking-wider text-sky-300 border-b border-white/15 pb-1 mb-1.5">
              {t('labProsthesisTypes.table.assignedProcesses')} ({item.processAssignments.length})
            </div>
            <div className="flex flex-col gap-1">
              {item.processAssignments.map((assignment, idx) => (
                <div key={assignment.id} className="flex items-start gap-1.5 text-xs leading-snug">
                  <span className="text-sky-400 font-bold min-w-[16px]">{idx + 1}.</span>
                  <span className="text-slate-50">{assignment.process.name}</span>
                </div>
              ))}
            </div>
          </div>
        }
      >
        <span className="cursor-pointer inline-flex">
          <StageBadge variant="blue" size="sm" mono>
            <Workflow size={12} className="inline mr-1" />
            {item.processAssignments.length}{' '}
            {t(
              item.processAssignments.length === 1
                ? 'labProsthesisTypes.table.step'
                : 'labProsthesisTypes.table.steps',
            )}
          </StageBadge>
        </span>
      </Tooltip>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('labProsthesisTypes.pageTitle')}
        subtitle={t('labProsthesisTypes.pageDesc')}
        leadingIcon={<IconWell icon="category" variant="blue" size="lg" iconSize="lg" />}
        onRefresh={fetchTypes}
        refreshing={loading}
        actions={
          <button
            type="button"
            onClick={openCreateModal}
            className="ui-btn-primary whitespace-nowrap"
          >
            <Plus size={16} />
            <span>{t('labProsthesisTypes.createBtn')}</span>
          </button>
        }
      />

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('labProsthesisTypes.stats.totalTypes')}
          value={stats.total}
          icon="category"
          variant="blue"
        />
        <KpiStatCard
          label={t('labProsthesisTypes.stats.configuredRecipes')}
          value={
            <>
              {stats.configuredCount}{' '}
              <span className="font-body text-body-md font-medium text-light-on-surface-variant">
                / {stats.total}
              </span>
            </>
          }
          icon="account_tree"
          variant="emerald"
        />
        <KpiStatCard
          label={t('labProsthesisTypes.stats.branchScope')}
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
        searchPlaceholder={t('labProsthesisTypes.searchPlaceholder')}
        dropdownFilters={
          isTenantAdmin && branches.length > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
              <span className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                {t('labProsthesisTypes.filterBranch')}:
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
        isEmpty={paginatedTypes.length === 0}
        emptyState={{
          icon: 'category',
          title: t('labProsthesisTypes.table.noTypesTitle'),
          description: t('labProsthesisTypes.table.noTypesDesc'),
          action: (
            <button type="button" onClick={openCreateModal} className="ui-btn-primary">
              <Plus size={16} />
              <span>{t('labProsthesisTypes.table.createFirstBtn')}</span>
            </button>
          ),
        }}
        pagination={{
          currentPage,
          totalPages,
          pageSize,
          pageSizeOptions: [10, 25, 50, 100],
          totalItems: filteredTypes.length,
          onPageChange: setCurrentPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setCurrentPage(1);
          },
        }}
        mobileCards={
          <div className="divide-y divide-hairline-border">
            {paginatedTypes.map((item) => (
              <div key={item.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-body text-body-md font-semibold text-light-on-surface break-words">
                      {item.name}
                    </div>
                    {item.description && (
                      <div className="font-body text-body-sm text-light-on-surface-variant mt-0.5 line-clamp-2">
                        {item.description}
                      </div>
                    )}
                  </div>
                  <span className="font-display text-body-md font-bold text-light-on-surface tabular-nums shrink-0">
                    {formatCurrency(Number(item.price))}
                  </span>
                </div>

                <div>{renderWorkflowBadge(item)}</div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline-border">
                  <div className="flex flex-wrap items-center gap-3 font-body text-body-sm text-light-on-surface-variant">
                    {isTenantAdmin && (
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 size={13} />
                        <span>{item.branch?.name || '—'}</span>
                      </span>
                    )}
                    <span className="tabular-nums">{formatDate(item.createdAt)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <ActionWellButton
                      icon={<Edit2 size={15} />}
                      variant="slate"
                      label={t('labProsthesisTypes.table.editTooltip')}
                      onClick={() => openEditModal(item)}
                    />
                    {item.processAssignments.length > 1 && (
                      <ActionWellButton
                        icon={<ListOrdered size={15} />}
                        variant="blue"
                        label={t('labProsthesisTypes.table.reorderTooltip')}
                        onClick={() => openReorderModal(item)}
                      />
                    )}
                    {isTenantAdmin && (
                      <ActionWellButton
                        icon={<Trash2 size={15} />}
                        variant="rose"
                        label={t('labProsthesisTypes.table.deleteTooltip')}
                        onClick={() => setDeletingType(item)}
                      />
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        }
      >
        <table className="w-full min-w-[820px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labProsthesisTypes.table.name')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labProsthesisTypes.table.price')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labProsthesisTypes.table.workflowSequence')}
              </th>
              {isTenantAdmin && (
                <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  {t('labProsthesisTypes.table.branch')}
                </th>
              )}
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labProsthesisTypes.table.created')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                {t('labProsthesisTypes.table.actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {paginatedTypes.map((item) => (
              <tr key={item.id} className="hover:bg-slate-well/40 transition-colors">
                <td className="px-4 py-3">
                  <div className="font-body text-body-md font-semibold text-light-on-surface">
                    {item.name}
                  </div>
                  {item.description && (
                    <div className="font-body text-body-sm text-light-on-surface-variant mt-0.5 max-w-[300px] truncate">
                      {item.description}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 font-display text-body-md font-bold text-light-on-surface tabular-nums">
                  {formatCurrency(Number(item.price))}
                </td>
                <td className="px-4 py-3">{renderWorkflowBadge(item)}</td>
                {isTenantAdmin && (
                  <td className="px-4 py-3 font-body text-body-sm text-light-on-surface">
                    <div className="inline-flex items-center gap-1.5">
                      <Building2 size={14} className="text-light-on-surface-variant shrink-0" />
                      <span>{item.branch?.name || '—'}</span>
                    </div>
                  </td>
                )}
                <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {formatDate(item.createdAt)}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <ActionWellButton
                      icon={<Edit2 size={14} />}
                      variant="slate"
                      label={t('labProsthesisTypes.table.editTooltip')}
                      onClick={() => openEditModal(item)}
                    />
                    {item.processAssignments.length > 1 && (
                      <ActionWellButton
                        icon={<ListOrdered size={14} />}
                        variant="blue"
                        label={t('labProsthesisTypes.table.reorderTooltip')}
                        onClick={() => openReorderModal(item)}
                      />
                    )}
                    {isTenantAdmin && (
                      <ActionWellButton
                        icon={<Trash2 size={14} />}
                        variant="rose"
                        label={t('labProsthesisTypes.table.deleteTooltip')}
                        onClick={() => setDeletingType(item)}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {/* Create / Edit Modal with Recipe Builder */}
      <ModalShell
        isOpen={Boolean(showCreateModal || editingType)}
        onClose={closeFormModal}
        disableClose={submitting}
        size="lg"
        icon={<Shapes size={18} />}
        iconVariant="blue"
        title={
          editingType
            ? t('labProsthesisTypes.modal.editTitle')
            : t('labProsthesisTypes.modal.createTitle')
        }
        subtitle={
          editingType
            ? t('labProsthesisTypes.modal.editSubtitle')
            : t('labProsthesisTypes.modal.createSubtitle')
        }
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary"
              onClick={closeFormModal}
              disabled={submitting}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="prosthesis-type-form"
              className="ui-btn-primary min-w-[130px]"
              disabled={submitting}
            >
              {submitting
                ? t('labProsthesisTypes.modal.submitting')
                : editingType
                ? t('labProsthesisTypes.modal.submitEdit')
                : t('labProsthesisTypes.modal.submitCreate')}
            </button>
          </>
        }
      >
        <form
          id="prosthesis-type-form"
          onSubmit={editingType ? handleEditSubmit : handleCreateSubmit}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Name */}
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {t('labProsthesisTypes.modal.name')} *
              </label>
              <input
                type="text"
                className={`ui-input ${formErrors.name ? 'border-light-error' : ''}`}
                value={formData.name}
                onChange={(e) => {
                  setFormData({ ...formData, name: e.target.value });
                  if (formErrors.name) setFormErrors({ ...formErrors, name: '' });
                }}
                placeholder={t('labProsthesisTypes.modal.namePlaceholder')}
              />
              {formErrors.name && (
                <span className="block font-body text-body-sm text-stage-rose-text mt-1">
                  {formErrors.name}
                </span>
              )}
            </div>

            {/* Price */}
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {t('labProsthesisTypes.modal.price')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                className={`ui-input tabular-nums ${formErrors.price ? 'border-light-error' : ''}`}
                value={formData.price}
                onChange={(e) =>
                  setFormData({ ...formData, price: parseFloat(e.target.value) || 0 })
                }
                placeholder={t('labProsthesisTypes.modal.pricePlaceholder')}
              />
              {formErrors.price && (
                <span className="block font-body text-body-sm text-stage-rose-text mt-1">
                  {formErrors.price}
                </span>
              )}
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('labProsthesisTypes.modal.description')}
            </label>
            <textarea
              className="ui-textarea resize-y"
              rows={2}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder={t('labProsthesisTypes.modal.descriptionPlaceholder')}
            />
          </div>

          {/* Branch Selection (Tenant Admin) */}
          {isTenantAdmin && (
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {t('labProsthesisTypes.modal.branch')} *
              </label>
              <SearchableSelect
                options={modalBranchOptions}
                value={formData.branchId}
                onChange={(val) => {
                  setFormData({ ...formData, branchId: val });
                  if (formErrors.branchId) setFormErrors({ ...formErrors, branchId: '' });
                }}
                placeholder={t('labProsthesisTypes.modal.branchPlaceholder')}
              />
              {formErrors.branchId && (
                <span className="block font-body text-body-sm text-stage-rose-text mt-1">
                  {formErrors.branchId}
                </span>
              )}
            </div>
          )}

          {/* Workflow Recipe Builder Section */}
          <div className="border-t border-hairline-border pt-4 space-y-3">
            <div>
              <h3 className="font-headline text-headline-sm text-light-on-surface">
                {t('labProsthesisTypes.modal.workflowRecipeTitle')}
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {t('labProsthesisTypes.modal.workflowRecipeSubtitle')}
              </p>
            </div>

            {/* Add Step Picker Row */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="flex-1 min-w-0">
                <SearchableSelect
                  options={processSelectOptions}
                  value={selectedProcessToAdd}
                  onChange={(val) => setSelectedProcessToAdd(val)}
                  placeholder={t('labProsthesisTypes.modal.selectProcessPlaceholder')}
                />
              </div>
              <button
                type="button"
                onClick={handleAddStep}
                disabled={!selectedProcessToAdd}
                className="ui-btn-primary whitespace-nowrap shrink-0"
              >
                <Plus size={16} />
                <span>{t('labProsthesisTypes.modal.addStepBtn')}</span>
              </button>
            </div>

            {/* Step List */}
            {formData.processIds.length === 0 ? (
              <EmptyState
                icon="account_tree"
                title={t('labProsthesisTypes.modal.noStepsAdded')}
                className="py-6"
              />
            ) : (
              <div className="space-y-2">
                {formData.processIds.map((procId, idx) => {
                  const proc = getProcessById(procId);
                  return (
                    <div
                      key={`${procId}-${idx}`}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-md bg-light-surface border border-hairline-border"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-sm bg-stage-blue-bg text-stage-blue-text flex items-center justify-center font-label text-label-sm font-bold shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <span className="font-body text-body-sm font-semibold text-light-on-surface break-words">
                            {proc?.name || procId}
                          </span>
                          {proc?.processArea && (
                            <span className="font-body text-body-sm text-light-on-surface-variant ml-2">
                              • {proc.processArea.name}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMoveStepUp(idx)}
                          disabled={idx === 0}
                          aria-label={t('common.moveUp', 'Move up')}
                          className="w-9 h-9 rounded-md inline-flex items-center justify-center border border-hairline-border text-light-on-surface-variant hover:bg-slate-well disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <ArrowUp size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveStepDown(idx)}
                          disabled={idx === formData.processIds.length - 1}
                          aria-label={t('common.moveDown', 'Move down')}
                          className="w-9 h-9 rounded-md inline-flex items-center justify-center border border-hairline-border text-light-on-surface-variant hover:bg-slate-well disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <ArrowDown size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveStep(idx)}
                          aria-label={t('common.remove', 'Remove')}
                          className="w-9 h-9 rounded-md inline-flex items-center justify-center border border-stage-rose-border bg-stage-rose-bg text-stage-rose-text hover:opacity-85 ml-1"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </form>
      </ModalShell>

      {/* Dedicated Reorder Modal */}
      <ModalShell
        isOpen={Boolean(reorderingType)}
        onClose={() => !submitting && setReorderingType(null)}
        disableClose={submitting}
        size="md"
        icon={<ListOrdered size={18} />}
        iconVariant="blue"
        title={t('labProsthesisTypes.reorderModal.title')}
        subtitle={
          reorderingType
            ? t('labProsthesisTypes.reorderModal.subtitle', { name: reorderingType.name })
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary"
              onClick={() => setReorderingType(null)}
              disabled={submitting}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={handleReorderSubmit}
              disabled={submitting}
              className="ui-btn-primary min-w-[140px]"
            >
              {submitting
                ? t('labProsthesisTypes.reorderModal.reorderingBtn')
                : t('labProsthesisTypes.reorderModal.saveReorderBtn')}
            </button>
          </>
        }
      >
        {reorderingType && (
          <div className="space-y-2">
            {reorderStepIds.map((procId, idx) => {
              const proc =
                getProcessById(procId) ||
                reorderingType.processAssignments.find((a) => a.process.id === procId)?.process;
              return (
                <div
                  key={`reorder-${procId}-${idx}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-md bg-light-surface border border-hairline-border"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 h-7 rounded-sm bg-stage-blue-bg text-stage-blue-text flex items-center justify-center font-label text-label-md font-bold shrink-0">
                      {idx + 1}
                    </span>
                    <span className="font-body text-body-md font-semibold text-light-on-surface break-words">
                      {proc?.name || procId}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (idx === 0) return;
                        const copy = [...reorderStepIds];
                        const temp = copy[idx - 1];
                        copy[idx - 1] = copy[idx];
                        copy[idx] = temp;
                        setReorderStepIds(copy);
                      }}
                      disabled={idx === 0}
                      aria-label={t('common.moveUp', 'Move up')}
                      className="w-9 h-9 rounded-md inline-flex items-center justify-center border border-hairline-border text-light-on-surface-variant hover:bg-slate-well disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (idx >= reorderStepIds.length - 1) return;
                        const copy = [...reorderStepIds];
                        const temp = copy[idx + 1];
                        copy[idx + 1] = copy[idx];
                        copy[idx] = temp;
                        setReorderStepIds(copy);
                      }}
                      disabled={idx === reorderStepIds.length - 1}
                      aria-label={t('common.moveDown', 'Move down')}
                      className="w-9 h-9 rounded-md inline-flex items-center justify-center border border-hairline-border text-light-on-surface-variant hover:bg-slate-well disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <ArrowDown size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </ModalShell>

      {/* Delete Confirmation & Restriction Modal (Tenant Admin Only) */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingType)}
        onClose={() => !submitting && setDeletingType(null)}
        onConfirm={handleDelete}
        title={t('labProsthesisTypes.deleteModal.title')}
        entityName={deletingType?.name}
        message={t('labProsthesisTypes.deleteModal.confirm', {
          name: deletingType?.name || '',
        })}
        warning={t('labProsthesisTypes.deleteModal.warning')}
        confirmText={t('labProsthesisTypes.deleteModal.confirmBtn')}
        loading={submitting}
        isBlocked={Boolean(deletingType && ((deletingType as any)._count?.workOrders || 0) > 0)}
        blockedMessage={
          deletingType
            ? t('common.deleteBlocked.labProsthesis', {
                name: deletingType.name,
                count: (deletingType as any)._count?.workOrders || 0,
              })
            : undefined
        }
        dependencies={
          deletingType && ((deletingType as any)._count?.workOrders || 0) > 0
            ? [
                {
                  label: t('common.deleteBlocked.labProsthesisDepLabel'),
                  count: (deletingType as any)._count?.workOrders || 0,
                },
              ]
            : undefined
        }
      />
    </div>
  );
};
