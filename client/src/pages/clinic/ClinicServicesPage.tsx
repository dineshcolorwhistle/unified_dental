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
  Wrench,
  Plus,
  Building2,
  Trash2,
  Edit2,
  Eye,
  DollarSign,
  UserCheck,
} from 'lucide-react';
import {
  clinicServiceService,
  ClinicServiceItem,
  ServiceStatus,
} from '../../services/clinicServiceService';
import { formatDate } from '../../core/utils/dateUtils';

export const ClinicServicesPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, isTenantAdmin } = useAuth();
  const { toast } = useToast();

  const [services, setServices] = useState<ClinicServiceItem[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ServiceStatus>('ALL');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState(
    isTenantAdmin ? 'all' : user?.activeBranchId || '',
  );

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal States
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [editingItem, setEditingItem] = useState<ClinicServiceItem | null>(null);
  const [viewingItem, setViewingItem] = useState<ClinicServiceItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<ClinicServiceItem | null>(null);

  // Form States
  const [formData, setFormData] = useState<{
    name: string;
    description: string;
    price: string;
    status: ServiceStatus;
    branchId: string;
  }>({
    name: '',
    description: '',
    price: '',
    status: 'ACTIVE',
    branchId: '',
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

  const fetchServices = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const activeBranch = isTenantAdmin
        ? selectedBranchFilter
        : selectedBranchFilter || user?.activeBranchId || branches[0]?.id;
      const params: any = {};
      if (activeBranch && activeBranch !== 'all') {
        params.branchId = activeBranch;
      }
      if (statusFilter !== 'ALL') {
        params.status = statusFilter;
      }

      const list = await clinicServiceService.getAll(params);
      setServices(list);
    } catch (err: any) {
      console.error('Failed to fetch services', err);
      toast.error(
        err?.response?.data?.message ||
          t('clinicServices.alerts.loadFailed', 'Failed to load clinic services'),
      );
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchServices();
  }, [selectedBranchFilter, statusFilter]);

  const branchFilterOptions: SearchableSelectOption[] = useMemo(() => {
    const opts: SearchableSelectOption[] = [
      { value: 'all', label: t('common.allBranches', 'All Branches') },
    ];
    branches.forEach((b) => {
      opts.push({ value: b.id, label: b.name });
    });
    return opts;
  }, [branches, t]);

  const branchFormOptions: SearchableSelectOption[] = useMemo(() => {
    return branches.map((b) => ({ value: b.id, label: b.name }));
  }, [branches]);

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
      price: '',
      status: 'ACTIVE',
      branchId: selectedBranchFilter !== 'all' ? selectedBranchFilter : branches[0]?.id || '',
    });
    setFormErrors({});
    setShowModal(true);
  };

  const handleOpenEditModal = (item: ClinicServiceItem) => {
    setEditingItem(item);
    setFormData({
      name: item.name,
      description: item.description || '',
      price: String(item.price),
      status: item.status,
      branchId: item.branchId || branches[0]?.id || '',
    });
    setFormErrors({});
    setShowModal(true);
  };

  const validateForm = () => {
    const errors: { [key: string]: string } = {};
    if (!formData.name.trim()) {
      errors.name = t('clinicServices.validation.nameRequired', 'Service name is required.');
    }
    const numPrice = parseFloat(formData.price);
    if (!formData.price.trim() || isNaN(numPrice) || numPrice < 0) {
      errors.price = t(
        'clinicServices.validation.priceInvalid',
        'A valid non-negative price is required.',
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
      const numPrice = parseFloat(formData.price);
      if (editingItem) {
        await clinicServiceService.update(editingItem.id, {
          name: formData.name.trim(),
          description: formData.description.trim() || undefined,
          price: numPrice,
          status: formData.status,
          branchId: formData.branchId || undefined,
        });
        toast.success(
          t('clinicServices.alerts.updateSuccess', 'Service updated successfully.'),
        );
      } else {
        await clinicServiceService.create({
          name: formData.name.trim(),
          description: formData.description.trim() || undefined,
          price: numPrice,
          branchId: formData.branchId || undefined,
        });
        toast.success(
          t('clinicServices.alerts.createSuccess', 'Service created successfully.'),
        );
      }
      setShowModal(false);
      fetchServices(true);
    } catch (err: any) {
      console.error('Failed to save service', err);
      const msg =
        err?.response?.data?.message ||
        t('clinicServices.alerts.saveFailed', 'Failed to save service.');
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingItem) return;
    setSubmitting(true);
    try {
      await clinicServiceService.delete(deletingItem.id);
      toast.success(t('clinicServices.alerts.deleteSuccess', 'Service removed successfully.'));
      setDeletingItem(null);
      fetchServices(true);
    } finally {
      setSubmitting(false);
    }
  };

  const formatPrice = (val: number | string) => {
    const num = Number(val);
    if (isNaN(num)) return '$0.00';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(num);
  };

  const filteredServices = useMemo(() => {
    return services.filter((item) => {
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
  }, [services, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredServices.length / pageSize));
  const paginatedServices = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredServices.slice(start, start + pageSize);
  }, [filteredServices, currentPage, pageSize]);

  const stats = useMemo(() => {
    const total = services.length;
    const active = services.filter((s) => s.status === 'ACTIVE').length;
    const linkedDoctors = services.filter((s) => (s.doctorCount || 0) > 0).length;
    return { total, active, linkedDoctors };
  }, [services]);

  const renderStatusBadge = (status: ServiceStatus) => (
    <StageBadge variant={status === 'ACTIVE' ? 'emerald' : 'rose'} size="sm" showDot>
      {status === 'ACTIVE' ? t('common.active', 'Active') : t('common.inactive', 'Inactive')}
    </StageBadge>
  );

  const renderRowActions = (item: ClinicServiceItem, isMobile = false) => {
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
              variant="slate"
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
        title={t('clinicServices.title', 'Services')}
        subtitle={t(
          'clinicServices.subtitle',
          'Manage clinic service offerings, treatment procedures, and pricing',
        )}
        leadingIcon={<IconWell icon="medical_services" variant="blue" size="lg" />}
        onRefresh={fetchServices}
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
              <span>{t('clinicServices.addBtn', 'Add Service')}</span>
            </button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiStatCard
          label={t('clinicServices.title', 'Services')}
          value={stats.total}
          icon="medical_services"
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
          label={t('clinicServices.fields.doctorCount', 'Doctor Count')}
          value={stats.linkedDoctors}
          icon="stethoscope"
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
          'clinicServices.searchPlaceholder',
          'Search service by name or description...',
        )}
        dropdownFilters={
          <>
            {branches.length > 1 && (
              <div className="w-full sm:w-[220px]">
                <SearchableSelect
                  options={branchFilterOptions}
                  value={selectedBranchFilter}
                  onChange={(val) => {
                    setSelectedBranchFilter(val);
                    setCurrentPage(1);
                  }}
                  icon={<Building2 size={15} />}
                  placeholder={t('common.selectBranch', 'Filter Branch')}
                />
              </div>
            )}
            <div className="w-full sm:w-[190px]">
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
          </>
        }
      />

      <DataTableShell
        loading={loading}
        isEmpty={!loading && paginatedServices.length === 0}
        emptyState={{
          icon: 'medical_services',
          title: t('clinicServices.noRecords', 'No services found'),
          description: search
            ? t('clinicServices.empty.searchDesc', 'No services matched your search criteria.')
            : t('clinicServices.noRecordsDesc', 'Create your first clinic service using the button above.'),
          action:
            !isTenantAdmin && !search ? (
              <button
                type="button"
                className="ui-btn-primary"
                onClick={handleOpenCreateModal}
              >
                <Plus size={16} />
                <span>{t('clinicServices.addBtn', 'Add Service')}</span>
              </button>
            ) : undefined,
        }}
        pagination={
          filteredServices.length > 0
            ? {
                currentPage,
                totalPages,
                totalItems: filteredServices.length,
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
        mobileCards={paginatedServices.map((item) => (
          <div key={item.id} className="p-4 space-y-3 bg-light-surface">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <IconWell
                  icon={<Wrench size={16} />}
                  variant={item.status === 'ACTIVE' ? 'blue' : 'slate'}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="font-body text-body-md font-semibold text-light-on-surface truncate">
                    {item.name}
                  </div>
                  <div className="font-mono text-body-sm font-bold text-light-primary tabular-nums">
                    {formatPrice(item.price)}
                  </div>
                </div>
              </div>
              {renderStatusBadge(item.status)}
            </div>

            {item.description && (
              <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed">
                {item.description}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <StageBadge variant={(item.doctorCount || 0) > 0 ? 'blue' : 'slate'} size="sm">
                <UserCheck size={12} className="shrink-0" />
                <span>
                  {t('clinicServices.doctorCountBadge', {
                    count: item.doctorCount ?? 0,
                    defaultValue: `${item.doctorCount ?? 0} ${
                      (item.doctorCount ?? 0) === 1 ? 'Doctor' : 'Doctors'
                    }`,
                  })}
                </span>
              </StageBadge>
              {branches.length > 1 && (
                <StageBadge variant="slate" size="sm">
                  <Building2 size={12} className="shrink-0" />
                  <span>{item.branch?.name || t('common.allBranches', 'All Branches')}</span>
                </StageBadge>
              )}
            </div>

            <div className="pt-2.5 border-t border-hairline-border flex items-center justify-end">
              {renderRowActions(item, true)}
            </div>
          </div>
        ))}
      >
        <table className="w-full min-w-[780px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicServices.fields.name', 'Service Name')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicServices.fields.description', 'Description')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicServices.fields.price', 'Price')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                {t('clinicServices.fields.doctorCount', 'Doctor Count')}
              </th>
              {branches.length > 1 && (
                <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                  {t('clinicServices.fields.branch', 'Branch')}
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
            {paginatedServices.map((item) => (
              <tr
                key={item.id}
                className="hover:bg-slate-well/60 transition-colors duration-state-change"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <IconWell
                      icon={<Wrench size={15} />}
                      variant={item.status === 'ACTIVE' ? 'blue' : 'slate'}
                      size="sm"
                    />
                    <span className="font-body text-body-md font-semibold text-light-on-surface">
                      {item.name}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant max-w-[320px]">
                  {item.description || '—'}
                </td>
                <td className="px-4 py-3">
                  <span className="font-mono text-body-md font-bold text-light-on-surface tabular-nums whitespace-nowrap">
                    {formatPrice(item.price)}
                  </span>
                </td>
                <td className="px-4 py-3 text-center whitespace-nowrap">
                  <StageBadge
                    variant={(item.doctorCount || 0) > 0 ? 'blue' : 'slate'}
                    size="sm"
                  >
                    <UserCheck size={12} className="shrink-0" />
                    <span>
                      {t('clinicServices.doctorCountBadge', {
                        count: item.doctorCount ?? 0,
                        defaultValue: `${item.doctorCount ?? 0} ${
                          (item.doctorCount ?? 0) === 1 ? 'Doctor' : 'Doctors'
                        }`,
                      })}
                    </span>
                  </StageBadge>
                </td>
                {branches.length > 1 && (
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 font-body text-body-sm text-light-on-surface">
                      <Building2 size={14} className="text-light-primary shrink-0" />
                      <span>{item.branch?.name || t('common.allBranches', 'All Branches')}</span>
                    </span>
                  </td>
                )}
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
        icon={<Wrench size={18} />}
        iconVariant="blue"
        title={viewingItem?.name || ''}
        subtitle={t('clinicServices.viewModal.subtitle', 'Service Procedure Details')}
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border">
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                  {t('clinicServices.fields.price', 'Price')}
                </span>
                <span className="font-mono text-headline-md font-bold text-light-primary tabular-nums">
                  {formatPrice(viewingItem.price)}
                </span>
              </div>
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                  {t('clinicServices.fields.doctorCount', 'Doctor Count')}
                </span>
                <StageBadge
                  variant={(viewingItem.doctorCount || 0) > 0 ? 'blue' : 'slate'}
                  size="sm"
                >
                  <UserCheck size={12} className="shrink-0" />
                  <span>
                    {t('clinicServices.doctorCountBadge', {
                      count: viewingItem.doctorCount ?? 0,
                      defaultValue: `${viewingItem.doctorCount ?? 0} ${
                        (viewingItem.doctorCount ?? 0) === 1 ? 'Doctor' : 'Doctors'
                      }`,
                    })}
                  </span>
                </StageBadge>
              </div>
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                  {t('common.status', 'Status')}
                </span>
                {renderStatusBadge(viewingItem.status)}
              </div>
            </div>

            {viewingItem.branch && (
              <div>
                <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                  {t('clinicServices.fields.branch', 'Clinic Branch')}
                </span>
                <div className="inline-flex items-center gap-1.5 font-body text-body-sm font-semibold text-light-on-surface">
                  <Building2 size={14} className="text-light-primary shrink-0" />
                  <span>{viewingItem.branch.name}</span>
                </div>
              </div>
            )}

            <div>
              <span className="block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant mb-1">
                {t('clinicServices.fields.description', 'Description')}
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
        icon={<Wrench size={18} />}
        iconVariant="blue"
        title={
          editingItem
            ? t('clinicServices.modal.editTitle', 'Edit Service')
            : t('clinicServices.modal.createTitle', 'Add New Service')
        }
        subtitle={
          editingItem
            ? t('clinicServices.modal.editSubtitle', 'Update service details, price, and status')
            : t(
                'clinicServices.modal.createSubtitle',
                'Enter details for the new clinical dental service',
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
              form="clinic-service-form"
              className="ui-btn-primary w-full sm:w-auto"
              disabled={submitting}
            >
              {submitting && (
                <AppIcon name="progress_activity" size="sm" className="animate-spin" />
              )}
              <span>
                {editingItem
                  ? t('common.saveChanges', 'Save Changes')
                  : t('clinicServices.modal.createBtn', 'Create Service')}
              </span>
            </button>
          </>
        }
      >
        <form id="clinic-service-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicServices.fields.name', 'Service Name')}{' '}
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
                'clinicServices.fields.namePlaceholder',
                'e.g., Dental Cleaning, Root Canal, Composite Filling',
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
              {t('clinicServices.fields.description', 'Description')}
            </label>
            <textarea
              rows={2}
              className="ui-textarea resize-y"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder={t(
                'clinicServices.fields.descPlaceholder',
                'Optional summary or details of the procedure...',
              )}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block font-label text-label-md font-semibold text-light-on-surface">
              {t('clinicServices.fields.price', 'Price')} ($){' '}
              <span className="text-light-error">*</span>
            </label>
            <div className="relative">
              <DollarSign
                size={16}
                className="text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="number"
                step="0.01"
                min="0"
                className={`ui-input pl-9 font-mono tabular-nums ${
                  formErrors.price ? 'border-light-error' : ''
                }`}
                value={formData.price}
                onChange={(e) => {
                  setFormData({ ...formData, price: e.target.value });
                  if (formErrors.price) setFormErrors({ ...formErrors, price: '' });
                }}
                placeholder="0.00"
                required
              />
            </div>
            {formErrors.price && (
              <p className="font-body text-label-md text-light-error">{formErrors.price}</p>
            )}
          </div>

          {branches.length > 1 && (
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('clinicServices.fields.branch', 'Clinic Branch')}
              </label>
              <SearchableSelect
                options={branchFormOptions}
                value={formData.branchId}
                onChange={(val) => setFormData({ ...formData, branchId: val })}
                placeholder={t('common.selectBranch', 'Select Branch')}
                icon={<Building2 size={15} />}
              />
            </div>
          )}

          {editingItem && (
            <div className="space-y-1.5">
              <label className="block font-label text-label-md font-semibold text-light-on-surface">
                {t('common.status', 'Status')}
              </label>
              <SearchableSelect
                options={statusFormOptions}
                value={formData.status}
                onChange={(val) => setFormData({ ...formData, status: val as ServiceStatus })}
                placeholder={t('common.selectStatus', 'Select Status')}
              />
              <p className="font-body text-label-md text-light-on-surface-variant">
                {t(
                  'clinicServices.modal.statusNotice',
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
        title={t('clinicServices.deleteModal.title', 'Delete Service')}
        entityName={deletingItem?.name}
        message={t(
          'clinicServices.deleteModal.confirmPrompt',
          'Are you sure you want to permanently delete "{{name}}"?',
          { name: deletingItem?.name || '' },
        )}
        warning={t('clinicServices.deleteModal.warning', 'This action cannot be undone.')}
        confirmText={t('common.delete', 'Delete')}
        loading={submitting}
        zIndex={1080}
      />
    </div>
  );
};

export default ClinicServicesPage;
