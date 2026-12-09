import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect } from '../../components/common/SearchableSelect';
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
  CreditCard,
  Plus,
  Building2,
  Trash2,
  Edit2,
  Eye,
} from 'lucide-react';
import {
  paymentMethodService,
  PaymentMethodItem,
  PaymentMethodType,
} from '../../services/paymentMethodService';
import { formatDate } from '../../core/utils/dateUtils';

export const ClinicPaymentMethodsPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const [methods, setMethods] = useState<PaymentMethodItem[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState(
    isTenantAdmin ? 'all' : user?.activeBranchId || '',
  );
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<'ALL' | PaymentMethodType>('ALL');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal States
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingMethod, setEditingMethod] = useState<PaymentMethodItem | null>(null);
  const [viewingMethod, setViewingMethod] = useState<PaymentMethodItem | null>(null);
  const [deletingMethod, setDeletingMethod] = useState<PaymentMethodItem | null>(null);

  // Form States
  const [formData, setFormData] = useState<{
    name: string;
    description: string;
    isIncome: boolean;
    isExpense: boolean;
    branchId: string;
    isActive: boolean;
  }>({
    name: '',
    description: '',
    isIncome: true,
    isExpense: true,
    branchId: '',
    isActive: true,
  });

  const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});

  useEffect(() => {
    const fetchBranches = async () => {
      try {
        const res = await api.get('/branches', { params: { moduleKey: 'CLINIC' } });
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        const activeBranches = list.filter((b: any) => b.status === 'ACTIVE');
        setBranches(activeBranches);
        if (activeBranches.length > 0 && !selectedBranchFilter) {
          const initBranch = isTenantAdmin ? 'all' : user?.activeBranchId || activeBranches[0].id;
          setSelectedBranchFilter(initBranch);
        }
      } catch (err) {
        console.error('Failed to load clinic branches', err);
      }
    };

    fetchBranches();
  }, [isTenantAdmin, user?.activeBranchId, selectedBranchFilter]);

  const fetchMethods = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const activeBranch = isTenantAdmin
        ? selectedBranchFilter
        : selectedBranchFilter || user?.activeBranchId || branches[0]?.id;
      const params: any = {
        moduleKey: 'CLINIC',
      };
      if (activeBranch && activeBranch !== 'all') {
        params.branchId = activeBranch;
      }
      if (search.trim()) {
        params.search = search.trim();
      }

      const list = await paymentMethodService.getAll(params);
      setMethods(list);
    } catch (err: any) {
      console.error('Failed to fetch clinic payment methods', err);
      toast.error(
        err?.response?.data?.message ||
          t('clinicPaymentMethods.alerts.loadFailed', 'Failed to load clinic payment methods'),
      );
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchMethods();
  }, [selectedBranchFilter]);

  const handleOpenCreateModal = () => {
    setFormData({
      name: '',
      description: '',
      isIncome: true,
      isExpense: true,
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

  const handleOpenEditModal = (item: PaymentMethodItem) => {
    setEditingMethod(item);
    const itemType = item.type || 'BOTH';
    setFormData({
      name: item.name,
      description: item.description || '',
      isIncome: itemType === 'INCOME' || itemType === 'BOTH',
      isExpense: itemType === 'EXPENSE' || itemType === 'BOTH',
      branchId: item.branchId || '',
      isActive: item.isActive,
    });
    setFormErrors({});
  };

  const resolvePaymentMethodType = (): PaymentMethodType => {
    if (formData.isIncome && formData.isExpense) return 'BOTH';
    if (formData.isIncome) return 'INCOME';
    return 'EXPENSE';
  };

  const validateForm = () => {
    const errors: { [key: string]: string } = {};
    if (!formData.name.trim()) {
      errors.name = t('clinicPaymentMethods.errors.nameRequired', 'Payment method name is required');
    }
    if (!formData.isIncome && !formData.isExpense) {
      errors.type = t(
        'clinicPaymentMethods.errors.typeRequired',
        'Please select at least one type (Income or Expense)',
      );
    }
    if (isTenantAdmin && !formData.branchId) {
      errors.branchId = t(
        'clinicPaymentMethods.errors.branchRequired',
        'Clinic branch is required',
      );
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      const payload: any = {
        name: formData.name.trim(),
        description: formData.description.trim() || undefined,
        type: resolvePaymentMethodType(),
        isActive: formData.isActive,
      };

      if (isTenantAdmin && formData.branchId) {
        payload.branchId = formData.branchId;
      }

      await paymentMethodService.create(payload, 'CLINIC');
      toast.success(
        t('clinicPaymentMethods.alerts.createSuccess', 'Clinic payment method created successfully'),
      );
      setShowCreateModal(false);
      fetchMethods(true);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t(
            'clinicPaymentMethods.alerts.createFailed',
            'Failed to create clinic payment method',
          ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMethod || !validateForm()) return;

    setSubmitting(true);
    try {
      const payload: any = {
        name: formData.name.trim(),
        description: formData.description.trim() || undefined,
        type: resolvePaymentMethodType(),
        isActive: formData.isActive,
      };

      if (isTenantAdmin && formData.branchId) {
        payload.branchId = formData.branchId;
      }

      await paymentMethodService.update(editingMethod.id, payload, 'CLINIC');
      toast.success(
        t('clinicPaymentMethods.alerts.updateSuccess', 'Clinic payment method updated successfully'),
      );
      setEditingMethod(null);
      fetchMethods(true);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t(
            'clinicPaymentMethods.alerts.updateFailed',
            'Failed to update clinic payment method',
          ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingMethod) return;

    setSubmitting(true);
    try {
      const res = await paymentMethodService.delete(deletingMethod.id, 'CLINIC');
      toast.success(
        res.message ||
          t('clinicPaymentMethods.alerts.deleteSuccess', 'Payment method removed successfully'),
      );
      setDeletingMethod(null);
      fetchMethods(true);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredMethods = useMemo(() => {
    return methods.filter((m) => {
      const matchSearch =
        search === '' ||
        m.name.toLowerCase().includes(search.toLowerCase()) ||
        (m.description && m.description.toLowerCase().includes(search.toLowerCase()));
      const matchType =
        selectedTypeFilter === 'ALL' || (m.type || 'BOTH') === selectedTypeFilter;
      return matchSearch && matchType;
    });
  }, [methods, search, selectedTypeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredMethods.length / pageSize));
  const paginatedMethods = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredMethods.slice(start, start + pageSize);
  }, [filteredMethods, currentPage, pageSize]);

  const stats = useMemo(() => {
    const total = methods.length;
    const active = methods.filter((m) => m.isActive).length;
    const incomeCapable = methods.filter(
      (m) => (m.type || 'BOTH') === 'INCOME' || (m.type || 'BOTH') === 'BOTH',
    ).length;
    return { total, active, incomeCapable };
  }, [methods]);

  const renderTypeBadge = (type?: PaymentMethodType) => {
    const resolved = type || 'BOTH';
    if (resolved === 'INCOME') {
      return (
        <StageBadge variant="emerald" size="sm">
          {t('clinicPaymentMethods.types.income', 'Income')}
        </StageBadge>
      );
    }
    if (resolved === 'EXPENSE') {
      return (
        <StageBadge variant="amber" size="sm">
          {t('clinicPaymentMethods.types.expense', 'Expense')}
        </StageBadge>
      );
    }
    return (
      <StageBadge variant="blue" size="sm">
        {t('clinicPaymentMethods.types.both', 'Both')}
      </StageBadge>
    );
  };

  const renderStatusBadge = (isActive: boolean) => (
    <StageBadge variant={isActive ? 'emerald' : 'rose'} size="sm" showDot>
      {isActive ? t('common.active', 'Active') : t('common.inactive', 'Inactive')}
    </StageBadge>
  );

  const renderRowActions = (pm: PaymentMethodItem, isMobile = false) => {
    const dim = isMobile ? '!min-h-[40px] !min-w-[40px]' : '';
    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        <Tooltip content={t('common.view', 'View Details')}>
          <ActionWellButton
            icon={<Eye size={14} />}
            variant="blue"
            label={t('common.view', 'View Details')}
            onClick={() => setViewingMethod(pm)}
            className={dim}
          />
        </Tooltip>

        {!isTenantAdmin && (
          <Tooltip content={t('common.edit', 'Edit')}>
            <ActionWellButton
              icon={<Edit2 size={14} />}
              variant="slate"
              label={t('common.edit', 'Edit')}
              onClick={() => handleOpenEditModal(pm)}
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
              onClick={() => setDeletingMethod(pm)}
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
        title={t('clinicPaymentMethods.title', 'Clinic Payment Methods')}
        subtitle={t(
          'clinicPaymentMethods.subtitle',
          'Configure accepted clinic payment methods (Cash, Cards, Transfers) used across expenses and patient billing.',
        )}
        leadingIcon={<IconWell icon="credit_card" variant="blue" size="lg" />}
        onRefresh={fetchMethods}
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
              <span>{t('clinicPaymentMethods.actions.addMethod', 'Add Payment Method')}</span>
            </button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('clinicPaymentMethods.title', 'Clinic Payment Methods')}
          value={stats.total}
          icon="credit_card"
          variant="blue"
        />
        <KpiStatCard
          label={t('common.active', 'Active')}
          value={stats.active}
          icon="check_circle"
          variant="emerald"
        />
        <KpiStatCard
          label={t('clinicPaymentMethods.types.income', 'Income')}
          value={stats.incomeCapable}
          icon="payments"
          variant="violet"
        />
      </div>

      <TableFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setCurrentPage(1);
        }}
        searchPlaceholder={t(
          'clinicPaymentMethods.filters.searchPlaceholder',
          'Search by name or description...',
        )}
        dropdownFilters={
          <>
            {isTenantAdmin && branches.length > 0 && (
              <div className="w-full sm:w-[220px]">
                <SearchableSelect
                  options={[
                    { value: 'all', label: t('common.allBranches', 'All Branches') },
                    ...branches.map((b) => ({ value: b.id, label: b.name })),
                  ]}
                  value={selectedBranchFilter}
                  onChange={(val) => {
                    setSelectedBranchFilter(val);
                    setCurrentPage(1);
                  }}
                  icon={<Building2 size={15} />}
                  placeholder={t('clinicPaymentMethods.filters.selectBranch', 'Filter by branch')}
                />
              </div>
            )}
            <div className="w-full sm:w-[220px]">
              <SearchableSelect
                options={[
                  { value: 'ALL', label: t('clinicPaymentMethods.filters.allTypes', 'All Types') },
                  {
                    value: 'BOTH',
                    label: t('clinicPaymentMethods.types.both', 'Both (Income & Expense)'),
                  },
                  { value: 'INCOME', label: t('clinicPaymentMethods.types.income', 'Income') },
                  { value: 'EXPENSE', label: t('clinicPaymentMethods.types.expense', 'Expense') },
                ]}
                value={selectedTypeFilter}
                onChange={(val) => {
                  setSelectedTypeFilter(val as any);
                  setCurrentPage(1);
                }}
                placeholder={t('clinicPaymentMethods.filters.filterByType', 'Filter by type')}
              />
            </div>
          </>
        }
      />

      <DataTableShell
        loading={loading}
        isEmpty={!loading && paginatedMethods.length === 0}
        emptyState={{
          icon: 'credit_card',
          title: t('clinicPaymentMethods.empty.title', 'No payment methods found'),
          description: search
            ? t(
                'clinicPaymentMethods.empty.searchDesc',
                'No payment methods matched your search criteria.',
              )
            : t(
                'clinicPaymentMethods.empty.desc',
                'Click "Add Payment Method" to configure acceptable payment options for this clinic branch.',
              ),
          action:
            !isTenantAdmin && !search ? (
              <button
                type="button"
                className="ui-btn-primary"
                onClick={handleOpenCreateModal}
              >
                <Plus size={16} />
                <span>{t('clinicPaymentMethods.actions.addMethod', 'Add Payment Method')}</span>
              </button>
            ) : undefined,
        }}
        pagination={
          filteredMethods.length > 0
            ? {
                currentPage,
                totalPages,
                totalItems: filteredMethods.length,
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
        mobileCards={paginatedMethods.map((pm) => (
          <div key={pm.id} className="p-4 space-y-3 bg-light-surface">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <IconWell
                  icon={<CreditCard size={16} />}
                  variant={pm.isActive ? 'blue' : 'slate'}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="font-body text-body-md font-semibold text-light-on-surface truncate">
                    {pm.name}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {renderTypeBadge(pm.type)}
                    <StageBadge variant="slate" size="sm">
                      <Building2 size={11} className="shrink-0" />
                      <span>
                        {pm.branch?.name ||
                          t('clinicPaymentMethods.table.allBranches', 'Clinic Branch')}
                      </span>
                    </StageBadge>
                  </div>
                </div>
              </div>
              {renderStatusBadge(pm.isActive)}
            </div>

            {pm.description && (
              <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed">
                {pm.description}
              </p>
            )}

            <div className="pt-2.5 border-t border-hairline-border flex items-center justify-end">
              {renderRowActions(pm, true)}
            </div>
          </div>
        ))}
      >
        <table className="w-full min-w-[780px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicPaymentMethods.table.methodName', 'Method Name')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicPaymentMethods.table.type', 'Type')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicPaymentMethods.table.description', 'Description')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicPaymentMethods.table.branch', 'Clinic Branch')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                {t('clinicPaymentMethods.table.status', 'Status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                {t('clinicPaymentMethods.table.actions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {paginatedMethods.map((pm) => (
              <tr
                key={pm.id}
                className="hover:bg-slate-well/60 transition-colors duration-state-change"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <IconWell
                      icon={<CreditCard size={15} />}
                      variant={pm.isActive ? 'blue' : 'slate'}
                      size="sm"
                    />
                    <span className="font-body text-body-md font-semibold text-light-on-surface">
                      {pm.name}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">{renderTypeBadge(pm.type)}</td>
                <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant max-w-[320px]">
                  {pm.description || '—'}
                </td>
                <td className="px-4 py-3">
                  <span className="inline-flex items-center gap-1.5 font-body text-body-sm text-light-on-surface">
                    <Building2 size={14} className="text-light-primary shrink-0" />
                    <span>
                      {pm.branch?.name ||
                        t('clinicPaymentMethods.table.allBranches', 'Clinic Branch')}
                    </span>
                  </span>
                </td>
                <td className="px-4 py-3 text-center">{renderStatusBadge(pm.isActive)}</td>
                <td className="px-4 py-3 text-right">{renderRowActions(pm)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {/* VIEW DETAILS MODAL */}
      <ModalShell
        isOpen={Boolean(viewingMethod)}
        onClose={() => setViewingMethod(null)}
        size="md"
        zIndex={1070}
        icon={<CreditCard size={18} />}
        iconVariant="blue"
        title={viewingMethod?.name || ''}
        subtitle={t('clinicPaymentMethods.viewModal.subtitle', 'Payment Method Details')}
        footer={
          viewingMethod ? (
            <>
              <button
                type="button"
                className="ui-btn-secondary w-full sm:w-auto"
                onClick={() => setViewingMethod(null)}
              >
                {t('common.close', 'Close')}
              </button>
              {!isTenantAdmin && (
                <button
                  type="button"
                  className="ui-btn-primary w-full sm:w-auto"
                  onClick={() => {
                    const pm = viewingMethod;
                    setViewingMethod(null);
                    handleOpenEditModal(pm);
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
        {viewingMethod && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                  {t('clinicPaymentMethods.fields.type', 'Usage Type')}
                </span>
                {renderTypeBadge(viewingMethod.type)}
              </div>
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                  {t('common.status', 'Status')}
                </span>
                {renderStatusBadge(viewingMethod.isActive)}
              </div>
            </div>

            <div>
              <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                {t('clinicPaymentMethods.fields.branch', 'Clinic Branch')}
              </span>
              <div className="inline-flex items-center gap-1.5 font-body text-body-sm font-semibold text-light-on-surface">
                <Building2 size={14} className="text-light-primary shrink-0" />
                <span>
                  {viewingMethod.branch?.name ||
                    t('clinicPaymentMethods.table.allBranches', 'All Branches')}
                </span>
              </div>
            </div>

            <div>
              <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                {t('clinicPaymentMethods.fields.description', 'Description')}
              </span>
              <div
                className={`p-3 rounded-lg bg-light-surface-container-low border border-hairline-border font-body text-body-sm ${
                  viewingMethod.description
                    ? 'text-light-on-surface'
                    : 'text-light-on-surface-variant italic'
                }`}
              >
                {viewingMethod.description || t('common.noDescription', 'No description provided.')}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-hairline-border">
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                  {t('common.created', 'Created')}
                </span>
                <span className="font-mono text-body-sm text-light-on-surface tabular-nums">
                  {formatDate(viewingMethod.createdAt, { format: 'medium' })}
                </span>
              </div>
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-0.5">
                  {t('common.updated', 'Updated')}
                </span>
                <span className="font-mono text-body-sm text-light-on-surface tabular-nums">
                  {formatDate(viewingMethod.updatedAt, { format: 'medium' })}
                </span>
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* CREATE / EDIT MODAL */}
      <ModalShell
        isOpen={showCreateModal || Boolean(editingMethod)}
        onClose={() => {
          if (!submitting) {
            setShowCreateModal(false);
            setEditingMethod(null);
          }
        }}
        disableClose={submitting}
        size="md"
        zIndex={1070}
        icon={<CreditCard size={18} />}
        iconVariant="blue"
        title={
          editingMethod
            ? t('clinicPaymentMethods.modals.editTitle', 'Edit Clinic Payment Method')
            : t('clinicPaymentMethods.modals.addTitle', 'New Clinic Payment Method')
        }
        subtitle={
          editingMethod
            ? t('clinicPaymentMethods.modals.editSubtitle', 'Modify payment method details or status')
            : t(
                'clinicPaymentMethods.modals.addSubtitle',
                'Define accepted payment option for clinic operations',
              )
        }
        footer={
          <>
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto"
              onClick={() => {
                setShowCreateModal(false);
                setEditingMethod(null);
              }}
              disabled={submitting}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="clinic-pm-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submitting}
            >
              {submitting && (
                <AppIcon name="progress_activity" size="sm" className="animate-spin" />
              )}
              <span>{submitting ? t('common.saving', 'Saving...') : t('common.save', 'Save')}</span>
            </button>
          </>
        }
      >
        <form
          id="clinic-pm-form"
          onSubmit={editingMethod ? handleEditSubmit : handleCreateSubmit}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicPaymentMethods.form.nameLabel', 'Payment Method Name')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              className={`ui-input ${formErrors.name ? 'border-light-error' : ''}`}
              placeholder={t(
                'clinicPaymentMethods.form.namePlaceholder',
                'e.g. Cash, Credit Card, SPEI',
              )}
              value={formData.name}
              onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
              autoFocus={!editingMethod}
              required
            />
            {formErrors.name && (
              <p className="font-body text-label-md text-light-error">{formErrors.name}</p>
            )}
          </div>

          {isTenantAdmin && (
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('clinicPaymentMethods.form.branchLabel', 'Clinic Branch')}{' '}
                {!editingMethod && <span className="text-light-error">*</span>}
              </label>
              <SearchableSelect
                options={branches.map((b) => ({ value: b.id, label: b.name }))}
                value={formData.branchId}
                onChange={(val) => setFormData((p) => ({ ...p, branchId: val }))}
                placeholder={t('clinicPaymentMethods.form.selectBranch', 'Select Clinic Branch')}
                icon={<Building2 size={15} />}
              />
              {formErrors.branchId && (
                <p className="font-body text-label-md text-light-error">{formErrors.branchId}</p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicPaymentMethods.form.typeLabel', 'Type')}{' '}
              <span className="text-light-error">*</span>
            </label>
            <div className="flex flex-wrap items-center gap-5 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer font-body text-body-sm font-semibold text-light-on-surface">
                <input
                  type="checkbox"
                  checked={formData.isIncome}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setFormData((p) => ({ ...p, isIncome: checked }));
                    if (checked && formErrors.type) {
                      setFormErrors((p) => {
                        const updated = { ...p };
                        delete updated.type;
                        return updated;
                      });
                    }
                  }}
                  className="ui-checkbox cursor-pointer"
                />
                <span>{t('clinicPaymentMethods.types.income', 'Income')}</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer font-body text-body-sm font-semibold text-light-on-surface">
                <input
                  type="checkbox"
                  checked={formData.isExpense}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setFormData((p) => ({ ...p, isExpense: checked }));
                    if (checked && formErrors.type) {
                      setFormErrors((p) => {
                        const updated = { ...p };
                        delete updated.type;
                        return updated;
                      });
                    }
                  }}
                  className="ui-checkbox cursor-pointer"
                />
                <span>{t('clinicPaymentMethods.types.expense', 'Expense')}</span>
              </label>
            </div>
            {formErrors.type && (
              <p className="font-body text-label-md text-light-error">{formErrors.type}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicPaymentMethods.form.descriptionLabel', 'Description / Instructions')}
            </label>
            <textarea
              rows={2}
              className="ui-textarea resize-y"
              placeholder={t(
                'clinicPaymentMethods.form.descriptionPlaceholder',
                'Terminal details, bank account, or cashier instructions...',
              )}
              value={formData.description}
              onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
            />
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-light-surface-container-low border border-hairline-border cursor-pointer font-body text-body-sm font-semibold text-light-on-surface">
            <input
              type="checkbox"
              checked={formData.isActive}
              onChange={(e) => setFormData((p) => ({ ...p, isActive: e.target.checked }))}
              className="ui-checkbox cursor-pointer"
            />
            <span>
              {t('clinicPaymentMethods.form.activeLabel', 'Active (Available for payment selection)')}
            </span>
          </label>
        </form>
      </ModalShell>

      {/* DELETE CONFIRMATION MODAL */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingMethod)}
        onClose={() => !submitting && setDeletingMethod(null)}
        onConfirm={handleDeleteConfirm}
        title={t('clinicPaymentMethods.modals.deleteTitle', 'Remove Payment Method')}
        entityName={deletingMethod?.name}
        message={t(
          'clinicPaymentMethods.modals.deleteConfirm',
          'Are you sure you want to remove "{{name}}"? If this payment method has existing records in expenses or invoices, it will be deactivated safely instead of permanently deleted.',
          { name: deletingMethod?.name || '' },
        )}
        confirmText={t('common.delete', 'Remove Method')}
        loading={submitting}
        zIndex={1070}
      />
    </div>
  );
};
