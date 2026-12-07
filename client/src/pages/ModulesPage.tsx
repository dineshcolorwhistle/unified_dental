import React, { useState, useEffect, useMemo } from 'react';
import api from '../services/api';
import { useTranslation } from 'react-i18next';
import { useToast } from '../core/context/ToastContext';
import { formatDate, formatDateTime } from '../core/utils/dateUtils';
import {
  Plus,
  Edit2,
  Trash2,
  Eye,
  Building2,
  Stethoscope,
  Save,
} from 'lucide-react';
import { ClinicTypesTab } from '../components/clinic/ClinicTypesTab';
import { Tooltip } from '../components/common/Tooltip';
import { DeleteConfirmationModal } from '../components/common/DeleteConfirmationModal';
import { Pagination } from '../components/common/Pagination';
import {
  PageHeader,
  SegmentedTabs,
  KpiStatCard,
  TableFilterBar,
  BentoCard,
  StageBadge,
  ModalShell,
  EmptyState,
  AlertBanner,
  AppIcon,
} from '../components/ui';
import type { StageFilterOption } from '../components/ui';

export interface SystemModule {
  id: string;
  name: string;
  code: string;
  description: string | null;
  isEnabled: boolean;
  tenantCount?: number;
  clinicTypesCount?: number;
  createdAt: string;
  updatedAt: string;
}

type ModuleTab = 'system' | 'clinicTypes';
type ModuleStatusFilter = 'ALL' | 'ENABLED' | 'DISABLED';

function nameToCode(name: string): string {
  return name
    .toUpperCase()
    .trim()
    .replace(/[^A-Z0-9\s_]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_');
}

export const ModulesPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<ModuleTab>('system');
  const [modules, setModules] = useState<SystemModule[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ModuleStatusFilter>('ALL');

  // Pagination State (Rule 11)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // View Details Modal State
  const [viewingModule, setViewingModule] = useState<SystemModule | null>(null);

  // Create / Edit Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingModule, setEditingModule] = useState<SystemModule | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    description: '',
    isEnabled: true,
  });
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
  const [saving, setSaving] = useState(false);

  // Delete Confirmation State
  const [deletingModule, setDeletingModule] = useState<SystemModule | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchModules = async () => {
    try {
      setLoading(true);
      const res = await api.get('/modules?all=true');
      setModules(res.data || []);
    } catch (e) {
      console.error('Failed to load system modules:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchModules();
  }, []);

  const handleOpenCreateModal = () => {
    setEditingModule(null);
    setFormData({
      name: '',
      code: '',
      description: '',
      isEnabled: true,
    });
    setCodeManuallyEdited(false);
    setShowModal(true);
  };

  const handleOpenEditModal = (mod: SystemModule) => {
    setEditingModule(mod);
    setFormData({
      name: mod.name,
      code: mod.code,
      description: mod.description || '',
      isEnabled: mod.isEnabled,
    });
    setCodeManuallyEdited(true);
    setShowModal(true);
  };

  const handleNameChange = (name: string) => {
    const newForm = { ...formData, name };
    if (!editingModule && !codeManuallyEdited) {
      newForm.code = nameToCode(name);
    }
    setFormData(newForm);
  };

  const handleCodeChange = (code: string) => {
    setCodeManuallyEdited(true);
    setFormData({
      ...formData,
      code: code.toUpperCase().replace(/[^A-Z0-9_]/g, ''),
    });
  };

  const handleSaveModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.code.trim()) {
      toast.warning(t('modules.alerts.nameCodeRequired'), 'Validation Error');
      return;
    }

    try {
      setSaving(true);
      if (editingModule) {
        await api.patch(`/modules/${editingModule.id}`, formData);
        toast.success(`Module "${formData.name}" updated successfully`, 'Module Updated');
      } else {
        await api.post('/modules', formData);
        toast.success(`Module "${formData.name}" created successfully`, 'Module Created');
      }
      setShowModal(false);
      fetchModules();
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || err.response?.data?.message || t('modules.alerts.saveFailed');
      toast.error(msg, 'Save Failed');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (mod: SystemModule) => {
    try {
      await api.patch(`/modules/${mod.id}/toggle-status`, { isEnabled: !mod.isEnabled });
      toast.success(`Module status updated`, 'Status Changed');
      fetchModules();
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || err.response?.data?.message || t('modules.alerts.toggleFailed');
      toast.error(msg, 'Status Update Failed');
    }
  };

  const handleDeleteModule = async () => {
    if (!deletingModule) return;
    try {
      setDeleting(true);
      await api.delete(`/modules/${deletingModule.id}`);
      toast.success(`Module deleted successfully`, 'Module Deleted');
      setDeletingModule(null);
      fetchModules();
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || err.response?.data?.message || t('modules.alerts.deleteFailed');
      toast.error(msg, 'Delete Failed');
    } finally {
      setDeleting(false);
    }
  };

  const activeCount = useMemo(() => modules.filter((m) => m.isEnabled).length, [modules]);
  const disabledCount = modules.length - activeCount;

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return modules.filter((m) => {
      if (statusFilter === 'ENABLED' && !m.isEnabled) return false;
      if (statusFilter === 'DISABLED' && m.isEnabled) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        (m.description && m.description.toLowerCase().includes(q))
      );
    });
  }, [modules, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredModules.length / pageSize));
  const paginatedModules = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredModules.slice(start, start + pageSize);
  }, [filteredModules, currentPage, pageSize]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const stageFilterOptions: StageFilterOption<ModuleStatusFilter>[] = [
    { key: 'ALL', label: t('common.all', 'All'), count: modules.length },
    { key: 'ENABLED', label: t('common.statusActive', 'Active'), count: activeCount },
    { key: 'DISABLED', label: t('common.statusInactive', 'Inactive'), count: disabledCount },
  ];

  // Delete block computations
  const hasTenants = (deletingModule?.tenantCount || 0) > 0;
  const hasClinicTypes =
    deletingModule?.code === 'CLINIC' && (deletingModule?.clinicTypesCount || 0) > 0;
  const isDeleteBlocked = hasTenants || hasClinicTypes;

  const deleteDependencies = useMemo(() => {
    if (!deletingModule || !isDeleteBlocked) return undefined;
    const deps: { label: string; count: number }[] = [];
    if ((deletingModule.tenantCount || 0) > 0) {
      deps.push({
        label: t('tenants.title', 'Organizations'),
        count: deletingModule.tenantCount || 0,
      });
    }
    if (deletingModule.code === 'CLINIC' && (deletingModule.clinicTypesCount || 0) > 0) {
      deps.push({
        label: t('modules.clinicTypesTab', 'Clinic Types'),
        count: deletingModule.clinicTypesCount || 0,
      });
    }
    return deps.length > 0 ? deps : undefined;
  }, [deletingModule, isDeleteBlocked, t]);

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header */}
      <PageHeader
        leadingIcon={<AppIcon name="extension" size="xl" />}
        title={t('modules.title')}
        subtitle={t('modules.subtitle')}
        actions={
          activeTab === 'system' ? (
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="ui-btn-primary inline-flex items-center gap-2 min-h-[42px] px-4 text-sm font-semibold w-full sm:w-auto justify-center"
            >
              <Plus size={16} />
              <span>{t('modules.createBtn')}</span>
            </button>
          ) : undefined
        }
      />

      {/* Top Segmented Tabs: System Modules vs Clinic Specializations */}
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedTabs<ModuleTab>
          value={activeTab}
          onChange={setActiveTab}
          items={[
            {
              key: 'system',
              label: t('modules.systemModulesTab', 'System Modules'),
              icon: <AppIcon name="extension" size="sm" />,
              count: modules.length,
              countVariant: 'blue',
            },
            {
              key: 'clinicTypes',
              label: t('modules.clinicTypesTab', 'Clinic Types & Configurable Menus'),
              icon: <AppIcon name="stethoscope" size="sm" />,
              count: 8,
              countVariant: 'emerald',
            },
          ]}
        />
      </div>

      {activeTab === 'clinicTypes' ? (
        <ClinicTypesTab />
      ) : (
        <>
          {/* KPI Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiStatCard
              label={t('modules.totalModules')}
              value={modules.length}
              variant="blue"
              icon={<AppIcon name="inventory_2" size={20} />}
            />
            <KpiStatCard
              label={t('modules.activeModules')}
              value={activeCount}
              variant="emerald"
              icon={<AppIcon name="bolt" size={20} />}
            />
            <KpiStatCard
              label={t('modules.disabledModules')}
              value={disabledCount}
              variant="rose"
              icon={<AppIcon name="cancel" size={20} />}
            />
          </div>

          {/* Search & Status Filter Bar */}
          <TableFilterBar<ModuleStatusFilter>
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t('modules.searchPlaceholder')}
            stageFilters={stageFilterOptions}
            activeStage={statusFilter}
            onStageChange={setStatusFilter}
            topRightActions={
              <StageBadge variant="slate" size="sm">
                {t('modules.showingCount', { shown: filteredModules.length, total: modules.length })}
              </StageBadge>
            }
          />

          {/* Module Grid / Loading / Empty State */}
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {[1, 2, 3].map((idx) => (
                <BentoCard key={idx} padding="lg" className="animate-pulse">
                  <div className="flex items-center justify-between mb-4">
                    <div className="h-5 w-28 bg-slate-well rounded-full" />
                    <div className="h-6 w-11 bg-slate-well rounded-full" />
                  </div>
                  <div className="h-5 w-40 bg-slate-well rounded mb-2" />
                  <div className="h-10 bg-slate-well rounded mb-4" />
                  <div className="h-8 bg-slate-well rounded" />
                </BentoCard>
              ))}
            </div>
          ) : filteredModules.length === 0 ? (
            <BentoCard padding="lg">
              <EmptyState
                icon={<AppIcon name="extension" size={28} />}
                title={t('modules.noModulesFound')}
                description={
                  search || statusFilter !== 'ALL'
                    ? t('modules.noModulesSearch')
                    : t('modules.noModulesEmpty')
                }
                action={
                  !search && statusFilter === 'ALL' ? (
                    <button
                      type="button"
                      onClick={handleOpenCreateModal}
                      className="ui-btn-primary inline-flex items-center gap-2 min-h-[42px] px-4 text-sm font-semibold"
                    >
                      <Plus size={16} />
                      <span>{t('modules.createFirst')}</span>
                    </button>
                  ) : undefined
                }
              />
            </BentoCard>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {paginatedModules.map((mod) => {
                  const cannotDelete =
                    (mod.tenantCount || 0) > 0 ||
                    (mod.code === 'CLINIC' && (mod.clinicTypesCount || 0) > 0);

                  return (
                    <BentoCard
                      key={mod.id}
                      padding="lg"
                      className={`flex flex-col justify-between gap-4 transition-all hover:shadow-bento-lg ${
                        !mod.isEnabled ? 'opacity-90 border-dashed bg-ice-canvas' : ''
                      }`}
                    >
                      <div>
                        {/* Card Top: Code badge, Status badge & Enable toggle */}
                        <div className="flex items-center justify-between gap-2 mb-3.5">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <StageBadge variant="slate" mono size="sm">
                              {mod.code}
                            </StageBadge>
                            <StageBadge
                              variant={mod.isEnabled ? 'emerald' : 'rose'}
                              showDot
                              size="sm"
                            >
                              {mod.isEnabled
                                ? t('common.statusActive')
                                : t('common.statusInactive')}
                            </StageBadge>
                          </div>

                          {/* Accessible Switch Toggle */}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={mod.isEnabled}
                            onClick={() => handleToggleStatus(mod)}
                            title={
                              mod.isEnabled
                                ? t('modules.disableTooltip', 'Click to disable module')
                                : t('modules.enableTooltip', 'Click to enable module')
                            }
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -mr-2 rounded-xl hover:bg-slate-well transition-colors cursor-pointer"
                          >
                            <span
                              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                                mod.isEnabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                  mod.isEnabled ? 'translate-x-6' : 'translate-x-1'
                                }`}
                              />
                            </span>
                          </button>
                        </div>

                        {/* Module Name & Description */}
                        <button
                          type="button"
                          onClick={() => setViewingModule(mod)}
                          className="text-left font-headline text-lg font-extrabold text-light-on-surface hover:text-light-primary transition-colors mb-1.5 block max-w-full truncate cursor-pointer"
                          title={t('modules.viewModalTitle', 'View Module Details')}
                        >
                          {mod.name}
                        </button>
                        <p className="text-xs text-light-on-surface-variant leading-relaxed m-0 line-clamp-3">
                          {mod.description || (
                            <span className="italic">
                              {t('common.noDescription', 'No description provided')}
                            </span>
                          )}
                        </p>
                      </div>

                      {/* Bottom Footer: Audit & Actions */}
                      <div className="pt-3.5 border-t border-hairline-border flex items-center justify-between gap-2">
                        <div className="flex flex-col gap-1 min-w-0">
                          <span className="text-[11px] font-medium text-light-on-surface-variant">
                            {formatDate(mod.createdAt, { locale: i18n.language })}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {mod.tenantCount !== undefined && mod.tenantCount > 0 && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-light-primary">
                                <Building2 size={11} />
                                <span>{mod.tenantCount} org(s)</span>
                              </span>
                            )}
                            {mod.code === 'CLINIC' && mod.clinicTypesCount !== undefined && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                <Stethoscope size={11} />
                                <span>{mod.clinicTypesCount} clinic types</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <Tooltip content={t('common.view', 'View')}>
                            <button
                              type="button"
                              onClick={() => setViewingModule(mod)}
                              className="ui-btn-icon ui-action-well-blue w-10 h-10"
                              aria-label={t('common.view', 'View')}
                            >
                              <Eye size={16} />
                            </button>
                          </Tooltip>
                          <Tooltip content={t('modules.editBtn', 'Edit')}>
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(mod)}
                              className="ui-btn-icon ui-action-well-slate w-10 h-10"
                              aria-label={t('modules.editBtn', 'Edit')}
                            >
                              <Edit2 size={16} />
                            </button>
                          </Tooltip>
                          <Tooltip
                            content={
                              (mod.tenantCount || 0) > 0
                                ? `Cannot delete: Used by ${mod.tenantCount} organization(s)`
                                : mod.code === 'CLINIC' && (mod.clinicTypesCount || 0) > 0
                                ? `Cannot delete: ${mod.clinicTypesCount} clinic type(s) defined`
                                : t('modules.deleteBtn', 'Delete')
                            }
                          >
                            <button
                              type="button"
                              onClick={() => setDeletingModule(mod)}
                              disabled={cannotDelete}
                              className="ui-btn-icon ui-action-well-rose w-10 h-10 disabled:opacity-40 disabled:cursor-not-allowed"
                              aria-label={t('modules.deleteBtn', 'Delete')}
                            >
                              <Trash2 size={16} />
                            </button>
                          </Tooltip>
                        </div>
                      </div>
                    </BentoCard>
                  );
                })}
              </div>

              {/* Mandatory Rule 11 Pagination */}
              <BentoCard padding="sm">
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  totalItems={filteredModules.length}
                  pageSize={pageSize}
                  pageSizeOptions={[10, 25, 50, 100]}
                  onPageChange={setCurrentPage}
                  onPageSizeChange={(sz) => {
                    setPageSize(sz);
                    setCurrentPage(1);
                  }}
                />
              </BentoCard>
            </>
          )}
        </>
      )}

      {/* View Module Details Modal */}
      <ModalShell
        isOpen={Boolean(viewingModule)}
        onClose={() => setViewingModule(null)}
        size="lg"
        icon={<AppIcon name="extension" size={20} />}
        iconVariant="blue"
        title={t('modules.viewModalTitle', 'System Module Details')}
        subtitle={t(
          'modules.viewModalSubtitle',
          'Complete configuration and operational status for this system module'
        )}
        headerBadge={
          viewingModule ? (
            <StageBadge variant={viewingModule.isEnabled ? 'emerald' : 'rose'} showDot>
              {viewingModule.isEnabled
                ? t('common.statusActive')
                : t('common.statusInactive')}
            </StageBadge>
          ) : undefined
        }
        footer={
          viewingModule ? (
            <>
              <button
                type="button"
                onClick={() => setViewingModule(null)}
                className="ui-btn-secondary min-h-[42px] px-4 text-sm font-semibold"
              >
                {t('common.close', 'Close')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const mod = viewingModule;
                  setViewingModule(null);
                  handleOpenEditModal(mod);
                }}
                className="ui-btn-primary inline-flex items-center gap-2 min-h-[42px] px-4 text-sm font-semibold"
              >
                <Edit2 size={14} />
                <span>{t('modules.editBtn', 'Edit Module')}</span>
              </button>
            </>
          ) : undefined
        }
      >
        {viewingModule && (
          <div className="flex flex-col gap-5">
            {/* Identity Header Card */}
            <div className="rounded-2xl bg-ice-canvas border border-hairline-border p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-stage-blue-bg text-stage-blue-text border border-stage-blue-border flex items-center justify-center shrink-0">
                  <AppIcon name="extension" size={20} />
                </div>
                <div className="min-w-0">
                  <h4 className="font-headline text-base font-extrabold text-light-on-surface m-0 truncate">
                    {viewingModule.name}
                  </h4>
                  <div className="flex items-center gap-2 mt-1">
                    <StageBadge variant="slate" mono size="sm">
                      {viewingModule.code}
                    </StageBadge>
                  </div>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={viewingModule.isEnabled}
                onClick={async () => {
                  await handleToggleStatus(viewingModule);
                  setViewingModule((prev) =>
                    prev ? { ...prev, isEnabled: !prev.isEnabled } : null
                  );
                }}
                title={
                  viewingModule.isEnabled
                    ? t('modules.disableTooltip', 'Click to disable module')
                    : t('modules.enableTooltip', 'Click to enable module')
                }
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-well transition-colors cursor-pointer shrink-0"
              >
                <span
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    viewingModule.isEnabled
                      ? 'bg-emerald-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      viewingModule.isEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>

            {/* Description */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant mb-1.5">
                {t('modules.description', 'Description')}
              </div>
              <div className="rounded-xl bg-slate-well border border-hairline-border px-4 py-3 text-sm text-light-on-surface leading-relaxed">
                {viewingModule.description || (
                  <span className="italic text-light-on-surface-variant">
                    {t('common.noDescription', 'No description provided')}
                  </span>
                )}
              </div>
            </div>

            {/* Provisioning Help Banner */}
            <AlertBanner
              variant="info"
              message={t(
                'modules.tenantProvisioningHelp',
                'Active modules can be provisioned and activated by tenants according to their subscription plan.'
              )}
            />

            {/* Timestamps Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-well border border-hairline-border px-4 py-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                  {t('modules.created', 'Created At')}
                </div>
                <div className="text-sm font-semibold text-light-on-surface mt-0.5">
                  {formatDateTime(viewingModule.createdAt)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                  {t('modules.updated', 'Last Updated')}
                </div>
                <div className="text-sm font-semibold text-light-on-surface mt-0.5">
                  {formatDateTime(viewingModule.updatedAt)}
                </div>
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Create / Edit Module Modal */}
      <ModalShell
        isOpen={showModal}
        onClose={() => !saving && setShowModal(false)}
        disableClose={saving}
        size="md"
        icon={<AppIcon name="extension" size={20} />}
        iconVariant="blue"
        title={editingModule ? t('modules.modalTitleEdit') : t('modules.modalTitleCreate')}
        subtitle={t('modules.subtitle')}
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="ui-btn-secondary min-h-[42px] px-4 text-sm font-semibold"
              disabled={saving}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="module-form"
              className="ui-btn-primary inline-flex items-center gap-2 min-h-[42px] px-5 text-sm font-semibold"
              disabled={saving}
            >
              <Save size={15} />
              <span>
                {saving
                  ? t('modules.saving')
                  : editingModule
                  ? t('modules.modalTitleEdit')
                  : t('modules.modalTitleCreate')}
              </span>
            </button>
          </>
        }
      >
        <form id="module-form" onSubmit={handleSaveModule} className="flex flex-col gap-4">
          <div>
            <label className="block text-xs font-bold text-light-on-surface mb-1.5">
              {t('modules.name')} <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              required
              className="ui-input min-h-[42px]"
              placeholder={t('modules.namePlaceholder')}
              value={formData.name}
              onChange={(e) => handleNameChange(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-light-on-surface mb-1.5">
              {t('modules.code')} <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              required
              disabled={!!editingModule}
              className="ui-input min-h-[42px] font-mono font-bold disabled:opacity-70"
              placeholder={t('modules.codePlaceholder')}
              value={formData.code}
              onChange={(e) => handleCodeChange(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-light-on-surface mb-1.5">
              {t('modules.description')}
            </label>
            <textarea
              rows={3}
              className="ui-textarea"
              placeholder={t('modules.descriptionPlaceholder')}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            />
          </div>

          <label className="rounded-xl bg-slate-well border border-hairline-border px-4 py-3 flex items-center justify-between gap-4 cursor-pointer min-h-[52px]">
            <div>
              <div className="text-sm font-bold text-light-on-surface">
                {t('modules.activeStatus')}
              </div>
              <div className="text-xs text-light-on-surface-variant">
                {t('modules.activeStatusHelp')}
              </div>
            </div>
            <input
              type="checkbox"
              className="ui-checkbox shrink-0"
              checked={formData.isEnabled}
              onChange={(e) => setFormData({ ...formData, isEnabled: e.target.checked })}
            />
          </label>
        </form>
      </ModalShell>

      {/* Delete Confirmation & Strict Cascade Safeguards Modal */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingModule)}
        onClose={() => !deleting && setDeletingModule(null)}
        onConfirm={handleDeleteModule}
        title={
          isDeleteBlocked
            ? t('modules.deleteBlockedTitle', 'Deletion Blocked: Dependencies Exist')
            : t('modules.deleteModalTitle')
        }
        entityName={
          deletingModule ? `${deletingModule.name} (${deletingModule.code})` : undefined
        }
        message={
          deletingModule
            ? t('modules.deleteModalConfirm', {
                name: deletingModule.name,
                code: deletingModule.code,
              })
            : ''
        }
        warning={t('modules.deleteModalWarning')}
        confirmText={t('modules.confirmDelete')}
        loading={deleting}
        isBlocked={isDeleteBlocked}
        blockedMessage={
          deletingModule && hasTenants
            ? t('modules.deleteBlockedTenants', {
                name: deletingModule.name,
                count: deletingModule.tenantCount || 0,
              })
            : deletingModule && hasClinicTypes
            ? t('modules.deleteBlockedClinicTypes', {
                name: deletingModule.name,
                count: deletingModule.clinicTypesCount || 0,
              })
            : undefined
        }
        dependencies={deleteDependencies}
      />
    </div>
  );
};
