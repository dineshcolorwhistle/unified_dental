import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect } from '../../components/common/SearchableSelect';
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
  type StageFilterOption,
} from '../../components/ui';
import { formatDate } from '../../core/utils/dateUtils';
import { Building2, CheckCircle2, CreditCard, Edit2, Plus, Trash2, XCircle } from 'lucide-react';
import { paymentMethodService, PaymentMethodItem } from '../../services/paymentMethodService';

type PaymentStatusFilter = 'all' | 'active' | 'inactive';

export const LabPaymentMethodsPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const [methods, setMethods] = useState<PaymentMethodItem[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PaymentStatusFilter>('all');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState(
    isTenantAdmin ? 'all' : user?.activeBranchId || '',
  );

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal States
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingMethod, setEditingMethod] = useState<PaymentMethodItem | null>(null);
  const [deletingMethod, setDeletingMethod] = useState<PaymentMethodItem | null>(null);

  // Form States
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    branchId: '',
    isActive: true,
  });

  const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});

  // Fetch branches (for Tenant Admin)
  useEffect(() => {
    const fetchBranches = async () => {
      try {
        const res = await api.get('/branches', { params: { moduleKey: 'LAB' } });
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        setBranches(list);
        if (list.length > 0 && !selectedBranchFilter) {
          const initBranch = isTenantAdmin ? 'all' : user?.activeBranchId || list[0].id;
          setSelectedBranchFilter(initBranch);
        }
      } catch (err) {
        console.error('Failed to load branches', err);
      }
    };

    fetchBranches();
  }, [isTenantAdmin, user?.activeBranchId, selectedBranchFilter]);

  // Fetch Payment Methods
  const fetchMethods = async () => {
    setLoading(true);
    try {
      const activeBranch = isTenantAdmin
        ? selectedBranchFilter
        : selectedBranchFilter || user?.activeBranchId || branches[0]?.id;
      const params: any = {};
      if (activeBranch && activeBranch !== 'all') {
        params.branchId = activeBranch;
      }
      if (search.trim()) {
        params.search = search.trim();
      }

      const list = await paymentMethodService.getAll(params);
      setMethods(list);
    } catch (err: any) {
      console.error('Failed to fetch payment methods', err);
      toast.error(
        err?.response?.data?.message ||
          t('labPaymentMethods.alerts.loadFailed', 'Failed to load payment methods'),
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMethods();
  }, [selectedBranchFilter]);

  // Open Create Modal
  const handleOpenCreateModal = () => {
    setFormData({
      name: '',
      description: '',
      branchId:
        (selectedBranchFilter && selectedBranchFilter !== 'all' ? selectedBranchFilter : undefined) ||
        (!isTenantAdmin ? user?.activeBranchId : undefined) ||
        branches[0]?.id ||
        '',
      isActive: true,
    });
    setFormErrors({});
    setShowCreateModal(true);
  };

  // Open Edit Modal
  const handleOpenEditModal = (item: PaymentMethodItem) => {
    setEditingMethod(item);
    setFormData({
      name: item.name,
      description: item.description || '',
      branchId: item.branchId || '',
      isActive: item.isActive,
    });
    setFormErrors({});
  };

  // Validate form
  const validateForm = () => {
    const errors: { [key: string]: string } = {};
    if (!formData.name.trim()) {
      errors.name = t('labPaymentMethods.errors.nameRequired', 'Payment method name is required');
    }
    if (isTenantAdmin && !formData.branchId) {
      errors.branchId = t('labPaymentMethods.errors.branchRequired', 'Branch is required');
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
        isActive: formData.isActive,
      };
      if (isTenantAdmin && formData.branchId) {
        payload.branchId = formData.branchId;
      }

      await paymentMethodService.create(payload);
      toast.success(
        t('labPaymentMethods.alerts.createSuccess', {
          name: formData.name,
          defaultValue: `Payment method "${formData.name}" created successfully`,
        }),
      );
      setShowCreateModal(false);
      fetchMethods();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('labPaymentMethods.alerts.createFailed', 'Failed to create payment method'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Edit Submit
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMethod || !validateForm()) return;

    setSubmitting(true);
    try {
      const payload: any = {
        name: formData.name.trim(),
        description: formData.description.trim() || undefined,
        isActive: formData.isActive,
      };
      if (isTenantAdmin && formData.branchId) {
        payload.branchId = formData.branchId;
      }

      await paymentMethodService.update(editingMethod.id, payload);
      toast.success(
        t('labPaymentMethods.alerts.updateSuccess', {
          name: formData.name,
          defaultValue: `Payment method "${formData.name}" updated successfully`,
        }),
      );
      setEditingMethod(null);
      fetchMethods();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('labPaymentMethods.alerts.updateFailed', 'Failed to update payment method'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Delete Confirm
  const handleDelete = async () => {
    if (!deletingMethod) return;

    setSubmitting(true);
    try {
      const res = await paymentMethodService.delete(deletingMethod.id);
      toast.success(
        res.message ||
          t('labPaymentMethods.alerts.deleteSuccess', {
            name: deletingMethod.name,
            defaultValue: `Payment method "${deletingMethod.name}" deleted`,
          }),
      );
      setDeletingMethod(null);
      fetchMethods();
    } finally {
      setSubmitting(false);
    }
  };

  // Stats & Filter & Paginate
  const activeCount = useMemo(() => methods.filter((m) => m.isActive).length, [methods]);
  const inactiveCount = useMemo(() => methods.filter((m) => !m.isActive).length, [methods]);

  const filteredMethods = useMemo(() => {
    let list = methods;
    if (statusFilter === 'active') {
      list = list.filter((m) => m.isActive);
    } else if (statusFilter === 'inactive') {
      list = list.filter((m) => !m.isActive);
    }
    if (search.trim()) {
      const term = search.toLowerCase();
      list = list.filter(
        (m) =>
          m.name.toLowerCase().includes(term) ||
          (m.description && m.description.toLowerCase().includes(term)),
      );
    }
    return list;
  }, [methods, statusFilter, search]);

  const totalPages = Math.ceil(filteredMethods.length / pageSize) || 1;
  const paginatedMethods = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredMethods.slice(start, start + pageSize);
  }, [filteredMethods, currentPage, pageSize]);

  const branchOptions = useMemo(() => {
    return [
      { value: 'all', label: t('common.allBranches', 'All Branches') },
      ...branches.map((b) => ({
        value: b.id,
        label: b.code ? `${b.name} (${b.code})` : b.name,
      })),
    ];
  }, [branches, t]);

  const modalBranchOptions = useMemo(() => {
    return branches.map((b) => ({
      value: b.id,
      label: b.code ? `${b.name} (${b.code})` : b.name,
    }));
  }, [branches]);

  const stageFilterOptions: StageFilterOption<PaymentStatusFilter>[] = [
    { key: 'all', label: t('common.all', 'All'), count: methods.length, variant: 'blue' },
    {
      key: 'active',
      label: t('common.active', 'Active'),
      count: activeCount,
      variant: 'emerald',
    },
    {
      key: 'inactive',
      label: t('common.inactive', 'Inactive'),
      count: inactiveCount,
      variant: 'rose',
    },
  ];

  const isFormOpen = Boolean(showCreateModal || editingMethod);
  const closeFormModal = () => {
    if (submitting) return;
    setShowCreateModal(false);
    setEditingMethod(null);
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('labPaymentMethods.title', 'Payment Methods')}
        subtitle={t(
          'labPaymentMethods.subtitle',
          'Configure payment methods available for lab branches and transactions',
        )}
        badge={{
          label: String(filteredMethods.length),
          variant: 'blue',
          showDot: false,
        }}
        leadingIcon={<IconWell icon="payments" variant="blue" size="lg" iconSize="lg" />}
        onRefresh={fetchMethods}
        refreshing={loading}
        actions={
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="ui-btn-primary whitespace-nowrap"
          >
            <Plus size={16} />
            <span>{t('labPaymentMethods.addBtn', 'Add Payment Method')}</span>
          </button>
        }
      />

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('labPaymentMethods.stats.total', 'Total Methods')}
          value={methods.length}
          icon="payments"
          variant="blue"
          onClick={() => {
            setStatusFilter('all');
            setCurrentPage(1);
          }}
        />
        <KpiStatCard
          label={t('common.active', 'Active')}
          value={activeCount}
          icon="check_circle"
          variant="emerald"
          onClick={() => {
            setStatusFilter('active');
            setCurrentPage(1);
          }}
        />
        <KpiStatCard
          label={t('common.inactive', 'Inactive')}
          value={inactiveCount}
          icon="cancel"
          variant="rose"
          onClick={() => {
            setStatusFilter('inactive');
            setCurrentPage(1);
          }}
        />
      </section>

      {/* Filter Toolbar */}
      <TableFilterBar<PaymentStatusFilter>
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setCurrentPage(1);
        }}
        searchPlaceholder={t('labPaymentMethods.searchPlaceholder', 'Search payment methods...')}
        stageFilters={stageFilterOptions}
        activeStage={statusFilter}
        onStageChange={(val) => {
          setStatusFilter(val);
          setCurrentPage(1);
        }}
        dropdownFilters={
          isTenantAdmin ? (
            <div className="w-full sm:w-64">
              <SearchableSelect
                options={branchOptions}
                value={selectedBranchFilter}
                onChange={(val) => {
                  setSelectedBranchFilter(val);
                  setCurrentPage(1);
                }}
                placeholder={t('common.selectBranch', 'Select Branch')}
              />
            </div>
          ) : undefined
        }
      />

      {/* Responsive Table + Mobile Cards + Rule-11 Pagination */}
      <DataTableShell
        loading={loading}
        isEmpty={paginatedMethods.length === 0}
        emptyState={{
          icon: 'payments',
          title: t('labPaymentMethods.noRecords', 'No payment methods found.'),
          action: (
            <button type="button" onClick={handleOpenCreateModal} className="ui-btn-primary">
              <Plus size={16} />
              <span>{t('labPaymentMethods.addBtn', 'Add Payment Method')}</span>
            </button>
          ),
        }}
        pagination={{
          currentPage,
          totalPages,
          pageSize,
          pageSizeOptions: [10, 25, 50, 100],
          totalItems: filteredMethods.length,
          onPageChange: setCurrentPage,
          onPageSizeChange: (s) => {
            setPageSize(s);
            setCurrentPage(1);
          },
        }}
        mobileCards={
          <div className="divide-y divide-hairline-border">
            {paginatedMethods.map((m) => (
              <div key={m.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-md bg-stage-blue-bg text-stage-blue-text flex items-center justify-center shrink-0">
                      <CreditCard size={17} />
                    </div>
                    <div className="min-w-0">
                      <div className="font-body text-body-md font-semibold text-light-on-surface break-words">
                        {m.name}
                      </div>
                      <div className="font-body text-body-sm text-light-on-surface-variant line-clamp-2 mt-0.5">
                        {m.description || '—'}
                      </div>
                    </div>
                  </div>
                  <StageBadge variant={m.isActive ? 'emerald' : 'rose'} size="sm" showDot>
                    {m.isActive ? t('common.active', 'Active') : t('common.inactive', 'Inactive')}
                  </StageBadge>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline-border">
                  <div className="flex flex-wrap items-center gap-3 font-body text-body-sm text-light-on-surface-variant">
                    {m.branch && (
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 size={13} />
                        <span>
                          {m.branch.code ? `${m.branch.name} (${m.branch.code})` : m.branch.name}
                        </span>
                      </span>
                    )}
                    <span className="tabular-nums">{formatDate(m.createdAt)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <ActionWellButton
                      icon={<Edit2 size={15} />}
                      variant="slate"
                      label={t('common.edit', 'Edit')}
                      onClick={() => handleOpenEditModal(m)}
                    />
                    <ActionWellButton
                      icon={<Trash2 size={15} />}
                      variant="rose"
                      label={t('common.delete', 'Delete')}
                      onClick={() => setDeletingMethod(m)}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        }
      >
        <table className="w-full min-w-[760px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labPaymentMethods.columns.name', 'Method Name')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labPaymentMethods.columns.description', 'Description')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labPaymentMethods.columns.branch', 'Branch')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-center">
                {t('labPaymentMethods.columns.status', 'Status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('labPaymentMethods.columns.createdAt', 'Created At')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                {t('common.actions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {paginatedMethods.map((m) => (
              <tr key={m.id} className="hover:bg-slate-well/40 transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-md bg-stage-blue-bg text-stage-blue-text flex items-center justify-center shrink-0">
                      <CreditCard size={15} />
                    </div>
                    <span className="font-body text-body-md font-semibold text-light-on-surface">
                      {m.name}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant max-w-[280px] truncate">
                  {m.description || '—'}
                </td>
                <td className="px-4 py-3">
                  {m.branch ? (
                    <StageBadge variant="slate" size="sm">
                      <Building2 size={12} className="inline mr-1" />
                      {m.branch.code ? `${m.branch.name} (${m.branch.code})` : m.branch.name}
                    </StageBadge>
                  ) : (
                    <span className="font-body text-body-sm text-light-on-surface-variant">—</span>
                  )}
                </td>
                <td className="px-4 py-3 text-center">
                  <StageBadge variant={m.isActive ? 'emerald' : 'rose'} size="sm">
                    {m.isActive ? (
                      <>
                        <CheckCircle2 size={12} className="inline mr-1" />
                        {t('common.active', 'Active')}
                      </>
                    ) : (
                      <>
                        <XCircle size={12} className="inline mr-1" />
                        {t('common.inactive', 'Inactive')}
                      </>
                    )}
                  </StageBadge>
                </td>
                <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {formatDate(m.createdAt)}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <ActionWellButton
                      icon={<Edit2 size={14} />}
                      variant="slate"
                      label={t('common.edit', 'Edit')}
                      onClick={() => handleOpenEditModal(m)}
                    />
                    <ActionWellButton
                      icon={<Trash2 size={14} />}
                      variant="rose"
                      label={t('common.delete', 'Delete')}
                      onClick={() => setDeletingMethod(m)}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {/* Create / Edit Modal */}
      <ModalShell
        isOpen={isFormOpen}
        onClose={closeFormModal}
        disableClose={submitting}
        size="md"
        zIndex={1070}
        icon={<CreditCard size={18} />}
        iconVariant="blue"
        title={
          editingMethod
            ? t('labPaymentMethods.modals.editTitle', 'Edit Payment Method')
            : t('labPaymentMethods.modals.createTitle', 'Add Payment Method')
        }
        subtitle={
          editingMethod
            ? t(
                'labPaymentMethods.modals.editSubtitle',
                'Modify details and status for this payment method',
              )
            : t(
                'labPaymentMethods.modals.createSubtitle',
                'Define a payment method for transactions and expenses',
              )
        }
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary"
              onClick={closeFormModal}
              disabled={submitting}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="payment-method-form"
              className="ui-btn-primary"
              disabled={submitting}
            >
              {editingMethod
                ? t('common.saveChanges', 'Save Changes')
                : t('common.save', 'Save')}
            </button>
          </>
        }
      >
        <form
          id="payment-method-form"
          onSubmit={editingMethod ? handleEditSubmit : handleCreateSubmit}
          className="space-y-4"
        >
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('labPaymentMethods.fields.name', 'Method Name')} *
            </label>
            <input
              type="text"
              className={`ui-input ${formErrors.name ? 'border-light-error' : ''}`}
              placeholder={t(
                'labPaymentMethods.placeholders.name',
                'e.g. BBVA Transfer, Stripe, Cash',
              )}
              value={formData.name}
              onChange={(e) => {
                setFormData((p) => ({ ...p, name: e.target.value }));
                if (formErrors.name) setFormErrors((prev) => ({ ...prev, name: '' }));
              }}
              autoFocus
            />
            {formErrors.name && (
              <span className="block font-body text-body-sm text-stage-rose-text mt-1">
                {formErrors.name}
              </span>
            )}
          </div>

          {isTenantAdmin && (
            <div>
              <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
                {t('labPaymentMethods.fields.branch', 'Branch (Optional)')}
              </label>
              <SearchableSelect
                options={modalBranchOptions}
                value={formData.branchId}
                onChange={(val) => setFormData((p) => ({ ...p, branchId: val }))}
                placeholder={t(
                  'labPaymentMethods.placeholders.branch',
                  'Select branch or leave for all',
                )}
              />
              {formErrors.branchId && (
                <span className="block font-body text-body-sm text-stage-rose-text mt-1">
                  {formErrors.branchId}
                </span>
              )}
            </div>
          )}

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('labPaymentMethods.fields.description', 'Description (Optional)')}
            </label>
            <textarea
              rows={2}
              className="ui-textarea resize-y"
              placeholder={t(
                'labPaymentMethods.placeholders.description',
                'Account numbers, notes, instructions...',
              )}
              value={formData.description}
              onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
            />
          </div>

          <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none min-h-[40px]">
            <input
              type="checkbox"
              checked={formData.isActive}
              onChange={(e) => setFormData((p) => ({ ...p, isActive: e.target.checked }))}
              className="ui-checkbox cursor-pointer"
            />
            <span className="font-body text-body-sm font-semibold text-light-on-surface">
              {t(
                'labPaymentMethods.fields.isActive',
                'Active (Available for payment selection)',
              )}
            </span>
          </label>
        </form>
      </ModalShell>

      {/* Delete Confirmation Modal */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingMethod)}
        onClose={() => !submitting && setDeletingMethod(null)}
        onConfirm={handleDelete}
        title={t('labPaymentMethods.modals.deleteTitle', 'Delete Payment Method')}
        entityName={deletingMethod?.name}
        message={t('labPaymentMethods.modals.deleteConfirm', {
          name: deletingMethod?.name || '',
          defaultValue: `Are you sure you want to delete payment method "${
            deletingMethod?.name || ''
          }"? If it has linked transactions, it will be safely deactivated.`,
        })}
        confirmText={t('common.delete', 'Delete')}
        loading={submitting}
        zIndex={1070}
      />
    </div>
  );
};
