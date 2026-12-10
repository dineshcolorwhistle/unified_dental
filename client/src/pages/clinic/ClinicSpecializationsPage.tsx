import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { Tooltip } from '../../components/common/Tooltip';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import {
  ActionWellButton,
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
  Award,
  Plus,
  Trash2,
  Edit2,
  Eye,
} from 'lucide-react';
import {
  specializationService,
  SpecializationItem,
  SpecializationStatus,
} from '../../services/specializationService';
import { formatDate } from '../../core/utils/dateUtils';

export const ClinicSpecializationsPage: React.FC = () => {
  const { t } = useTranslation();
  const { isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const [specializations, setSpecializations] = useState<SpecializationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SpecializationStatus>('ALL');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal States
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingItem, setEditingItem] = useState<SpecializationItem | null>(null);
  const [viewingItem, setViewingItem] = useState<SpecializationItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<SpecializationItem | null>(null);

  // Form States
  const [formData, setFormData] = useState<{
    name: string;
    description: string;
    status: SpecializationStatus;
  }>({
    name: '',
    description: '',
    status: 'ACTIVE',
  });

  const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});

  const fetchSpecializations = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params: any = {};
      if (statusFilter !== 'ALL') params.status = statusFilter;

      const list = await specializationService.getAll(params);
      setSpecializations(list);
    } catch (err: any) {
      console.error('Failed to fetch specializations', err);
      toast.error(
        err?.response?.data?.message ||
          t('clinicSpecializations.alerts.loadFailed', 'Failed to load specializations'),
      );
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchSpecializations();
  }, [statusFilter]);

  const statusFilterOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ALL', label: t('common.allStatuses', 'All Statuses') },
      { value: 'ACTIVE', label: t('common.active', 'Active') },
      { value: 'INACTIVE', label: t('common.inactive', 'Inactive') },
    ],
    [t],
  );

  const statusFormOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: 'ACTIVE', label: t('common.active', 'Active') },
      { value: 'INACTIVE', label: t('common.inactive', 'Inactive') },
    ],
    [t],
  );

  const handleOpenCreateModal = () => {
    setEditingItem(null);
    setFormData({
      name: '',
      description: '',
      status: 'ACTIVE',
    });
    setFormErrors({});
    setShowModal(true);
  };

  const handleOpenEditModal = (item: SpecializationItem) => {
    setEditingItem(item);
    setFormData({
      name: item.name,
      description: item.description || '',
      status: item.status,
    });
    setFormErrors({});
    setShowModal(true);
  };

  const validateForm = () => {
    const errors: { [key: string]: string } = {};
    if (!formData.name.trim()) {
      errors.name = t(
        'clinicSpecializations.validation.nameRequired',
        'Specialization name is required.',
      );
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      if (editingItem) {
        await specializationService.update(editingItem.id, {
          name: formData.name.trim(),
          description: formData.description.trim() || undefined,
          status: formData.status,
        });
        toast.success(
          t('clinicSpecializations.alerts.updateSuccess', 'Specialization updated successfully.'),
        );
      } else {
        await specializationService.create({
          name: formData.name.trim(),
          description: formData.description.trim() || undefined,
        });
        toast.success(
          t('clinicSpecializations.alerts.createSuccess', 'Specialization created successfully.'),
        );
      }
      setShowModal(false);
      fetchSpecializations(true);
    } catch (err: any) {
      console.error('Failed to save specialization', err);
      const msg =
        err?.response?.data?.message ||
        t('clinicSpecializations.alerts.saveFailed', 'Failed to save specialization.');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingItem) return;
    setSubmitting(true);
    try {
      await specializationService.delete(deletingItem.id);
      toast.success(
        t('clinicSpecializations.alerts.deleteSuccess', 'Specialization removed successfully.'),
      );
      setDeletingItem(null);
      fetchSpecializations(true);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredSpecializations = useMemo(() => {
    return specializations.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          (item.description && item.description.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [specializations, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredSpecializations.length / pageSize));
  const paginatedSpecializations = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredSpecializations.slice(start, start + pageSize);
  }, [filteredSpecializations, currentPage, pageSize]);

  const stats = useMemo(() => {
    const total = specializations.length;
    const active = specializations.filter((s) => s.status === 'ACTIVE').length;
    const inactive = specializations.filter((s) => s.status === 'INACTIVE').length;
    return { total, active, inactive };
  }, [specializations]);

  const renderStatusBadge = (status: SpecializationStatus) => (
    <StageBadge variant={status === 'ACTIVE' ? 'emerald' : 'rose'} size="sm" showDot>
      {status === 'ACTIVE' ? t('common.active', 'Active') : t('common.inactive', 'Inactive')}
    </StageBadge>
  );

  const renderRowActions = (item: SpecializationItem, isMobile = false) => {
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

        {!isTenantAdmin && (
          <Tooltip content={t('common.edit', 'Edit')}>
            <ActionWellButton
              icon={<Edit2 size={14} />}
              variant="amber"
              label={t('common.edit', 'Edit')}
              onClick={() => handleOpenEditModal(item)}
              className={dim}
            />
          </Tooltip>
        )}

        {isTenantAdmin && (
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
        title={t('clinicSpecializations.title', 'Specializations')}
        subtitle={t(
          'clinicSpecializations.subtitle',
          'Manage clinical dental specializations for practitioners and services',
        )}
        leadingIcon={<IconWell icon="workspace_premium" variant="blue" size="lg" />}
        onRefresh={fetchSpecializations}
        refreshing={loading}
        elevated
        actions={
          !isTenantAdmin ? (
            <button
              type="button"
              className="ui-btn-primary w-full sm:w-auto"
              onClick={handleOpenCreateModal}
            >
              <Plus size={16} />
              <span>{t('clinicSpecializations.addBtn', 'Add Specialization')}</span>
            </button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('clinicSpecializations.title', 'Specializations')}
          value={stats.total}
          icon="workspace_premium"
          variant="blue"
          onClick={() => {
            setStatusFilter('ALL');
            setCurrentPage(1);
          }}
        />
        <KpiStatCard
          label={t('common.active', 'Active')}
          value={stats.active}
          icon="check_circle"
          variant="emerald"
          onClick={() => {
            setStatusFilter('ACTIVE');
            setCurrentPage(1);
          }}
        />
        <KpiStatCard
          label={t('common.inactive', 'Inactive')}
          value={stats.inactive}
          icon="cancel"
          variant="rose"
          onClick={() => {
            setStatusFilter('INACTIVE');
            setCurrentPage(1);
          }}
        />
      </div>

      <TableFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setCurrentPage(1);
        }}
        searchPlaceholder={t(
          'clinicSpecializations.searchPlaceholder',
          'Search specialization by name or description...',
        )}
        dropdownFilters={
          <div className="w-full sm:w-[200px]">
            <SearchableSelect
              options={statusFilterOptions}
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val as any);
                setCurrentPage(1);
              }}
              placeholder={t('common.status', 'Status')}
            />
          </div>
        }
      />

      <DataTableShell
        loading={loading}
        isEmpty={!loading && paginatedSpecializations.length === 0}
        emptyState={{
          icon: 'workspace_premium',
          title: t('clinicSpecializations.noRecords', 'No specializations found'),
          description: search
            ? t(
                'clinicSpecializations.empty.searchDesc',
                'No specializations matched your search criteria.',
              )
            : t(
                'clinicSpecializations.noRecordsDesc',
                'Create your first dental specialization using the button above.',
              ),
          action:
            !isTenantAdmin && !search ? (
              <button
                type="button"
                className="ui-btn-primary"
                onClick={handleOpenCreateModal}
              >
                <Plus size={16} />
                <span>{t('clinicSpecializations.addBtn', 'Add Specialization')}</span>
              </button>
            ) : undefined,
        }}
        pagination={
          filteredSpecializations.length > 0
            ? {
                currentPage,
                totalPages,
                totalItems: filteredSpecializations.length,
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
        mobileCards={paginatedSpecializations.map((item) => (
          <div key={item.id} className="p-4 space-y-3 bg-light-surface">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <IconWell
                  icon={<Award size={16} />}
                  variant={item.status === 'ACTIVE' ? 'blue' : 'slate'}
                  size="sm"
                />
                <span className="font-body text-body-md font-semibold text-light-on-surface truncate">
                  {item.name}
                </span>
              </div>
              {renderStatusBadge(item.status)}
            </div>

            {item.description && (
              <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed">
                {item.description}
              </p>
            )}

            <div className="pt-2.5 border-t border-hairline-border flex items-center justify-end">
              {renderRowActions(item, true)}
            </div>
          </div>
        ))}
      >
        <table className="w-full min-w-[720px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicSpecializations.fields.name', 'Specialization Name')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicSpecializations.fields.description', 'Description')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                {t('common.status', 'Status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                {t('common.actions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {paginatedSpecializations.map((item) => (
              <tr
                key={item.id}
                className="hover:bg-slate-well/60 transition-colors duration-state-change"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <IconWell
                      icon={<Award size={15} />}
                      variant={item.status === 'ACTIVE' ? 'blue' : 'slate'}
                      size="sm"
                    />
                    <span className="font-body text-body-md font-semibold text-light-on-surface">
                      {item.name}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant max-w-[400px]">
                  {item.description || '—'}
                </td>
                <td className="px-4 py-3 text-center">{renderStatusBadge(item.status)}</td>
                <td className="px-4 py-3 text-right">{renderRowActions(item)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {/* VIEW DETAILS MODAL */}
      <ModalShell
        isOpen={Boolean(viewingItem)}
        onClose={() => setViewingItem(null)}
        size="md"
        zIndex={1070}
        icon={<Award size={18} />}
        iconVariant="blue"
        title={viewingItem?.name || ''}
        subtitle={t('clinicSpecializations.viewModal.subtitle', 'Specialization Details')}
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
              {!isTenantAdmin && (
                <button
                  type="button"
                  className="ui-btn-primary w-full sm:w-auto"
                  onClick={() => {
                    const item = viewingItem;
                    setViewingItem(null);
                    handleOpenEditModal(item);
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
            <div>
              <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                {t('common.status', 'Status')}
              </span>
              {renderStatusBadge(viewingItem.status)}
            </div>

            <div>
              <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                {t('clinicSpecializations.fields.description', 'Description')}
              </span>
              <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border font-body text-body-sm text-light-on-surface leading-relaxed">
                {viewingItem.description || t('common.noDescription', 'No description provided.')}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-hairline-border">
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                  {t('common.created', 'Created')}
                </span>
                <span className="font-mono text-body-sm text-light-on-surface tabular-nums">
                  {formatDate(viewingItem.createdAt, { format: 'medium' })}
                </span>
              </div>
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                  {t('common.updated', 'Last Updated')}
                </span>
                <span className="font-mono text-body-sm text-light-on-surface tabular-nums">
                  {formatDate(viewingItem.updatedAt, { format: 'medium' })}
                </span>
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* CREATE / EDIT MODAL */}
      <ModalShell
        isOpen={showModal}
        onClose={() => !submitting && setShowModal(false)}
        disableClose={submitting}
        size="md"
        zIndex={1070}
        icon={<Award size={18} />}
        iconVariant="blue"
        title={
          editingItem
            ? t('clinicSpecializations.modal.editTitle', 'Edit Specialization')
            : t('clinicSpecializations.modal.createTitle', 'Add New Specialization')
        }
        subtitle={
          editingItem
            ? t('clinicSpecializations.modal.editSubtitle', 'Update specialization details and status')
            : t(
                'clinicSpecializations.modal.createSubtitle',
                'Enter details for the new clinical specialization',
              )
        }
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => setShowModal(false)}
              disabled={submitting}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="clinic-specialization-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submitting}
            >
              {submitting && (
                <AppIcon name="progress_activity" size="sm" className="animate-spin" />
              )}
              <span>
                {editingItem
                  ? t('common.saveChanges', 'Save Changes')
                  : t('clinicSpecializations.modal.createBtn', 'Create Specialization')}
              </span>
            </button>
          </>
        }
      >
        <form id="clinic-specialization-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicSpecializations.fields.name', 'Specialization Name')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              className={`ui-input ${formErrors.name ? 'border-light-error' : ''}`}
              value={formData.name}
              onChange={(e) => {
                setFormData({ ...formData, name: e.target.value });
                if (formErrors.name) setFormErrors({ ...formErrors, name: '' });
              }}
              placeholder={t(
                'clinicSpecializations.fields.namePlaceholder',
                'e.g., Orthodontics, Endodontics, Periodontics',
              )}
              autoFocus
              required
            />
            {formErrors.name && (
              <p className="font-body text-label-md text-light-error">{formErrors.name}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicSpecializations.fields.description', 'Description')}
            </label>
            <textarea
              rows={2}
              className="ui-textarea resize-y"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder={t(
                'clinicSpecializations.fields.descPlaceholder',
                'Optional summary or details for this dental specialization...',
              )}
            />
          </div>

          {editingItem && (
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('common.status', 'Status')}
              </label>
              <SearchableSelect
                options={statusFormOptions}
                value={formData.status}
                onChange={(val) =>
                  setFormData({ ...formData, status: val as SpecializationStatus })
                }
                placeholder={t('common.selectStatus', 'Select Status')}
              />
              <p className="font-body text-label-md text-light-on-surface-variant">
                {t(
                  'clinicSpecializations.modal.statusNotice',
                  'Status can only be modified for existing records.',
                )}
              </p>
            </div>
          )}
        </form>
      </ModalShell>

      {/* DELETE CONFIRMATION MODAL */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingItem)}
        onClose={() => !submitting && setDeletingItem(null)}
        onConfirm={handleDeleteConfirm}
        title={t('clinicSpecializations.deleteModal.title', 'Delete Specialization')}
        entityName={deletingItem?.name}
        message={t(
          'clinicSpecializations.deleteModal.confirmPrompt',
          'Are you sure you want to permanently delete "{{name}}"?',
          { name: deletingItem?.name || '' },
        )}
        warning={t('clinicSpecializations.deleteModal.warning', 'This action cannot be undone.')}
        confirmText={t('common.delete', 'Delete')}
        loading={submitting}
        zIndex={1080}
      />
    </div>
  );
};

export default ClinicSpecializationsPage;
