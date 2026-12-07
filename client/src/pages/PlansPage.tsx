import React, { useState, useEffect, useMemo } from 'react';
import api from '../services/api';
import { useTranslation } from 'react-i18next';
import { useToast } from '../core/context/ToastContext';
import { formatDate, formatDateTime, formatCurrency } from '../core/utils/dateUtils';
import {
  CreditCard,
  Plus,
  Edit2,
  Trash2,
  Layers,
  MapPin,
  Users,
  HardDrive,
  Eye,
  Save,
} from 'lucide-react';
import { Tooltip } from '../components/common/Tooltip';
import { DeleteConfirmationModal } from '../components/common/DeleteConfirmationModal';
import { Pagination } from '../components/common/Pagination';
import {
  PageHeader,
  KpiStatCard,
  TableFilterBar,
  BentoCard,
  StageBadge,
  ModalShell,
  EmptyState,
  AppIcon,
} from '../components/ui';
import type { StageFilterOption } from '../components/ui';

interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  description: string | null;
  price: number;
  moduleCount: number;
  branchCount: number;
  memberCount: number;
  maxUploadFileSizeMb: number;
  modules?: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
  _count?: {
    tenants: number;
  };
}

type PlanStatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

function nameToCode(name: string): string {
  return name
    .toUpperCase()
    .trim()
    .replace(/[^A-Z0-9\s_]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_');
}

export const PlansPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();

  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PlanStatusFilter>('ALL');

  // Pagination State (Rule 11)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // View Details Modal State
  const [viewingPlan, setViewingPlan] = useState<SubscriptionPlan | null>(null);

  // Create / Edit Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    description: '',
    price: '' as number | string,
    moduleCount: 1,
    branchCount: 3,
    memberCount: 10,
    maxUploadFileSizeMb: 25,
    isActive: true,
  });
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
  const [saving, setSaving] = useState(false);

  // Delete State
  const [deletingPlan, setDeletingPlan] = useState<SubscriptionPlan | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      const plansRes = await api.get('/plans');
      setPlans(plansRes.data || []);
    } catch (e) {
      console.error('Failed to load plans:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleOpenCreateModal = () => {
    setEditingPlan(null);
    setFormData({
      name: '',
      code: '',
      description: '',
      price: '',
      moduleCount: 1,
      branchCount: 3,
      memberCount: 10,
      maxUploadFileSizeMb: 25,
      isActive: true,
    });
    setCodeManuallyEdited(false);
    setShowModal(true);
  };

  const handleOpenEditModal = (plan: SubscriptionPlan) => {
    setEditingPlan(plan);
    setFormData({
      name: plan.name,
      code: plan.code,
      description: plan.description || '',
      price: plan.price !== undefined && plan.price !== null ? plan.price : 0,
      moduleCount: plan.moduleCount,
      branchCount: plan.branchCount,
      memberCount: plan.memberCount,
      maxUploadFileSizeMb: plan.maxUploadFileSizeMb || 25,
      isActive: plan.isActive,
    });
    setCodeManuallyEdited(true);
    setShowModal(true);
  };

  const handleNameChange = (name: string) => {
    const newForm = { ...formData, name };
    if (!editingPlan && !codeManuallyEdited) {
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

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.code) {
      toast.warning(t('plans.alerts.nameCodeRequired'), 'Validation Error');
      return;
    }

    if (formData.price === '' || isNaN(Number(formData.price)) || Number(formData.price) < 0) {
      toast.warning(t('plans.alerts.priceRequired'), 'Validation Error');
      return;
    }

    const payload = {
      ...formData,
      price: Number(formData.price),
    };

    try {
      setSaving(true);
      if (editingPlan) {
        await api.patch(`/plans/${editingPlan.id}`, payload);
        toast.success(`Plan "${formData.name}" updated successfully`, 'Plan Updated');
      } else {
        await api.post('/plans', payload);
        toast.success(`Plan "${formData.name}" created successfully`, 'Plan Created');
      }
      setShowModal(false);
      fetchData();
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || err.response?.data?.message || t('plans.alerts.saveFailed');
      toast.error(msg, 'Save Failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePlan = async () => {
    if (!deletingPlan) return;
    try {
      setDeleting(true);
      await api.delete(`/plans/${deletingPlan.id}`);
      toast.success(`Plan deleted successfully`, 'Plan Deleted');
      setDeletingPlan(null);
      fetchData();
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || err.response?.data?.message || t('common.error', 'Failed to delete plan');
      toast.error(msg, 'Delete Failed');
    } finally {
      setDeleting(false);
    }
  };

  // KPI aggregates
  const activeCount = useMemo(() => plans.filter((p) => p.isActive).length, [plans]);
  const inactiveCount = plans.length - activeCount;
  const totalSubscribedTenants = useMemo(
    () => plans.reduce((sum, p) => sum + (p._count?.tenants || 0), 0),
    [plans]
  );

  // Filtered plans
  const filteredPlans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plans.filter((p) => {
      if (statusFilter === 'ACTIVE' && !p.isActive) return false;
      if (statusFilter === 'INACTIVE' && p.isActive) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.description && p.description.toLowerCase().includes(q))
      );
    });
  }, [plans, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPlans.length / pageSize));
  const paginatedPlans = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredPlans.slice(start, start + pageSize);
  }, [filteredPlans, currentPage, pageSize]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const stageFilterOptions: StageFilterOption<PlanStatusFilter>[] = [
    { key: 'ALL', label: t('common.all', 'All'), count: plans.length },
    { key: 'ACTIVE', label: t('common.statusActive', 'Active'), count: activeCount },
    { key: 'INACTIVE', label: t('common.statusInactive', 'Inactive'), count: inactiveCount },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header */}
      <PageHeader
        leadingIcon={<AppIcon name="credit_card" size="xl" />}
        title={t('plans.title')}
        subtitle={t('plans.subtitle')}
        actions={
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="ui-btn-primary inline-flex items-center gap-2 min-h-[42px] px-4 text-sm font-semibold w-full sm:w-auto justify-center"
          >
            <Plus size={16} />
            <span>{t('plans.createBtn')}</span>
          </button>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiStatCard
          label={t('plans.kpiTotalPlans', 'Total Plans')}
          value={plans.length}
          variant="blue"
          icon={<AppIcon name="credit_card" size={20} />}
        />
        <KpiStatCard
          label={t('plans.kpiActivePlans', 'Active Tiers')}
          value={activeCount}
          variant="emerald"
          icon={<AppIcon name="check_circle" size={20} />}
        />
        <KpiStatCard
          label={t('plans.kpiInactivePlans', 'Inactive Tiers')}
          value={inactiveCount}
          variant="rose"
          icon={<AppIcon name="cancel" size={20} />}
        />
        <KpiStatCard
          label={t('plans.kpiSubscribedTenants', 'Subscribed Orgs')}
          value={totalSubscribedTenants}
          variant="violet"
          icon={<AppIcon name="apartment" size={20} />}
        />
      </div>

      {/* Filter & Search Bar */}
      <TableFilterBar<PlanStatusFilter>
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('plans.searchPlaceholder')}
        stageFilters={stageFilterOptions}
        activeStage={statusFilter}
        onStageChange={setStatusFilter}
        topRightActions={
          <StageBadge variant="slate" size="sm">
            {t('plans.showingCount', { shown: filteredPlans.length, total: plans.length })}
          </StageBadge>
        }
      />

      {/* Plans Grid / States */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3].map((idx) => (
            <BentoCard key={idx} padding="lg" className="animate-pulse">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-11 h-11 rounded-2xl bg-slate-well" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-32 bg-slate-well rounded" />
                  <div className="h-3 w-20 bg-slate-well rounded" />
                </div>
              </div>
              <div className="h-12 bg-slate-well rounded-xl mb-4" />
              <div className="grid grid-cols-2 gap-2.5">
                <div className="h-10 bg-slate-well rounded-xl" />
                <div className="h-10 bg-slate-well rounded-xl" />
                <div className="h-10 bg-slate-well rounded-xl" />
                <div className="h-10 bg-slate-well rounded-xl" />
              </div>
            </BentoCard>
          ))}
        </div>
      ) : filteredPlans.length === 0 ? (
        <BentoCard padding="lg">
          <EmptyState
            icon={<AppIcon name="credit_card" size={28} />}
            title={t('plans.noPlansFound')}
            description={search || statusFilter !== 'ALL' ? t('plans.noPlansSearch') : t('plans.noPlansEmpty')}
            action={
              !search && statusFilter === 'ALL' ? (
                <button
                  type="button"
                  onClick={handleOpenCreateModal}
                  className="ui-btn-primary inline-flex items-center gap-2 min-h-[42px] px-4 text-sm font-semibold"
                >
                  <Plus size={16} />
                  <span>{t('plans.createFirst')}</span>
                </button>
              ) : undefined
            }
          />
        </BentoCard>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {paginatedPlans.map((plan) => (
              <BentoCard
                key={plan.id}
                padding="lg"
                className="flex flex-col justify-between gap-4 transition-all hover:shadow-bento-lg"
              >
                <div className="flex flex-col gap-4">
                  {/* Card Top Identity */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-stage-blue-bg text-stage-blue-text flex items-center justify-center shrink-0 border border-stage-blue-border">
                        <CreditCard size={20} />
                      </div>
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => setViewingPlan(plan)}
                          className="text-left font-headline text-base font-bold text-light-on-surface hover:text-light-primary transition-colors truncate block max-w-full cursor-pointer"
                          title={t('plans.viewModalTitle', 'View Subscription Plan Details')}
                        >
                          {plan.name}
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <StageBadge variant="slate" mono size="sm">
                            {plan.code}
                          </StageBadge>
                          <StageBadge
                            variant={plan.isActive ? 'emerald' : 'rose'}
                            showDot
                            size="sm"
                          >
                            {plan.isActive ? t('common.statusActive') : t('common.statusInactive')}
                          </StageBadge>
                        </div>
                      </div>
                    </div>

                    <StageBadge variant="blue" size="sm" className="shrink-0">
                      {(plan._count?.tenants || 0) === 1
                        ? t('plans.tenantsCount', { count: plan._count?.tenants || 0 })
                        : t('plans.tenantsCountPlural', { count: plan._count?.tenants || 0 })}
                    </StageBadge>
                  </div>

                  {/* Description */}
                  {plan.description && (
                    <p className="text-xs text-light-on-surface-variant leading-relaxed line-clamp-2 m-0">
                      {plan.description}
                    </p>
                  )}

                  {/* Pricing Strip */}
                  <div className="rounded-2xl bg-ice-canvas border border-hairline-border px-4 py-3 flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                      {t('plans.price', 'Price')}
                    </span>
                    <span className="font-headline text-2xl font-extrabold text-light-on-surface tabular-nums tracking-tight">
                      {formatCurrency(plan.price, undefined, i18n.language)}
                    </span>
                  </div>

                  {/* Plan Limits 2x2 Grid */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-slate-well border border-hairline-border px-3 py-2.5 flex items-center gap-2 min-w-0">
                      <Layers size={15} className="text-light-primary shrink-0" />
                      <span className="text-xs font-semibold text-light-on-surface truncate">
                        {plan.moduleCount === 1
                          ? t('plans.modulesAllowed', { count: 1 })
                          : t('plans.modulesAllowedPlural', { count: plan.moduleCount })}
                      </span>
                    </div>
                    <div className="rounded-xl bg-slate-well border border-hairline-border px-3 py-2.5 flex items-center gap-2 min-w-0">
                      <MapPin size={15} className="text-light-primary shrink-0" />
                      <span className="text-xs font-semibold text-light-on-surface truncate">
                        {plan.branchCount === 1
                          ? t('plans.branchesAllowed', { count: 1 })
                          : t('plans.branchesAllowedPlural', { count: plan.branchCount })}
                      </span>
                    </div>
                    <div className="rounded-xl bg-slate-well border border-hairline-border px-3 py-2.5 flex items-center gap-2 min-w-0">
                      <Users size={15} className="text-light-primary shrink-0" />
                      <span className="text-xs font-semibold text-light-on-surface truncate">
                        {plan.memberCount === 1
                          ? t('plans.membersAllowed', { count: 1 })
                          : t('plans.membersAllowedPlural', { count: plan.memberCount })}
                      </span>
                    </div>
                    <div className="rounded-xl bg-slate-well border border-hairline-border px-3 py-2.5 flex items-center gap-2 min-w-0">
                      <HardDrive size={15} className="text-light-primary shrink-0" />
                      <span className="text-xs font-semibold text-light-on-surface truncate">
                        {plan.maxUploadFileSizeMb} MB
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="pt-3.5 border-t border-hairline-border flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-light-on-surface-variant">
                    {formatDate(plan.createdAt, { locale: i18n.language })}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Tooltip content={t('common.view', 'View')}>
                      <button
                        type="button"
                        onClick={() => setViewingPlan(plan)}
                        className="ui-btn-icon ui-action-well-blue w-10 h-10"
                        aria-label={t('common.view', 'View')}
                      >
                        <Eye size={16} />
                      </button>
                    </Tooltip>
                    <Tooltip content={t('plans.editBtn', 'Edit')}>
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(plan)}
                        className="ui-btn-icon ui-action-well-slate w-10 h-10"
                        aria-label={t('plans.editBtn', 'Edit')}
                      >
                        <Edit2 size={16} />
                      </button>
                    </Tooltip>
                    <Tooltip content={t('plans.deleteBtn', 'Delete')}>
                      <button
                        type="button"
                        onClick={() => setDeletingPlan(plan)}
                        className="ui-btn-icon ui-action-well-rose w-10 h-10"
                        aria-label={t('plans.deleteBtn', 'Delete')}
                      >
                        <Trash2 size={16} />
                      </button>
                    </Tooltip>
                  </div>
                </div>
              </BentoCard>
            ))}
          </div>

          {/* Mandatory Rule 11 Pagination */}
          <BentoCard padding="sm">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={filteredPlans.length}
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

      {/* View Subscription Plan Details Modal */}
      <ModalShell
        isOpen={Boolean(viewingPlan)}
        onClose={() => setViewingPlan(null)}
        size="lg"
        icon={<AppIcon name="credit_card" size={20} />}
        iconVariant="blue"
        title={t('plans.viewModalTitle', 'Subscription Plan Details')}
        subtitle={t('plans.viewModalSubtitle', 'Comprehensive tier limits, pricing specifications, and tenant utilization')}
        headerBadge={
          viewingPlan ? (
            <StageBadge variant={viewingPlan.isActive ? 'emerald' : 'rose'} showDot>
              {viewingPlan.isActive ? t('common.statusActive') : t('common.statusInactive')}
            </StageBadge>
          ) : undefined
        }
        footer={
          viewingPlan ? (
            <>
              <button
                type="button"
                onClick={() => setViewingPlan(null)}
                className="ui-btn-secondary min-h-[42px] px-4 text-sm font-semibold"
              >
                {t('common.close', 'Close')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const plan = viewingPlan;
                  setViewingPlan(null);
                  handleOpenEditModal(plan);
                }}
                className="ui-btn-primary inline-flex items-center gap-2 min-h-[42px] px-4 text-sm font-semibold"
              >
                <Edit2 size={14} />
                <span>{t('plans.editBtn', 'Edit Plan')}</span>
              </button>
            </>
          ) : undefined
        }
      >
        {viewingPlan && (
          <div className="flex flex-col gap-5">
            {/* Identity & Pricing Card */}
            <div className="rounded-2xl bg-ice-canvas border border-hairline-border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-stage-blue-bg text-stage-blue-text border border-stage-blue-border flex items-center justify-center shrink-0">
                  <CreditCard size={22} />
                </div>
                <div className="min-w-0">
                  <h4 className="font-headline text-lg font-extrabold text-light-on-surface m-0 truncate">
                    {viewingPlan.name}
                  </h4>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <StageBadge variant="slate" mono size="sm">
                      {viewingPlan.code}
                    </StageBadge>
                    <StageBadge variant="blue" size="sm">
                      {(viewingPlan._count?.tenants || 0) === 1
                        ? t('plans.tenantsCount', { count: viewingPlan._count?.tenants || 0 })
                        : t('plans.tenantsCountPlural', { count: viewingPlan._count?.tenants || 0 })}
                    </StageBadge>
                  </div>
                </div>
              </div>

              <div className="sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-hairline-border">
                <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                  {t('plans.price', 'Price')}
                </div>
                <div className="font-headline text-2xl font-extrabold text-light-on-surface tabular-nums">
                  {formatCurrency(viewingPlan.price, undefined, i18n.language)}
                </div>
              </div>
            </div>

            {/* Description */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant mb-1.5">
                {t('plans.description', 'Description')}
              </div>
              <div className="rounded-xl bg-slate-well border border-hairline-border px-4 py-3 text-sm text-light-on-surface leading-relaxed">
                {viewingPlan.description || (
                  <span className="italic text-light-on-surface-variant">
                    {t('common.noDescription', 'No description provided')}
                  </span>
                )}
              </div>
            </div>

            {/* Capacity & Limits Grid */}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant mb-2">
                {t('plans.tierLimits', 'Capacity & Operational Limits')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-ice-canvas border border-hairline-border p-3 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-stage-blue-bg text-stage-blue-text flex items-center justify-center shrink-0">
                    <Layers size={16} />
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-light-on-surface-variant">
                      {t('plans.moduleCount', 'Allowed Modules')}
                    </div>
                    <div className="text-sm font-bold text-light-on-surface">
                      {viewingPlan.moduleCount === 1
                        ? t('plans.modulesAllowed', { count: 1 })
                        : t('plans.modulesAllowedPlural', { count: viewingPlan.moduleCount })}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-ice-canvas border border-hairline-border p-3 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-stage-blue-bg text-stage-blue-text flex items-center justify-center shrink-0">
                    <MapPin size={16} />
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-light-on-surface-variant">
                      {t('plans.branchCount', 'Allowed Branches')}
                    </div>
                    <div className="text-sm font-bold text-light-on-surface">
                      {viewingPlan.branchCount === 1
                        ? t('plans.branchesAllowed', { count: 1 })
                        : t('plans.branchesAllowedPlural', { count: viewingPlan.branchCount })}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-ice-canvas border border-hairline-border p-3 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-stage-blue-bg text-stage-blue-text flex items-center justify-center shrink-0">
                    <Users size={16} />
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-light-on-surface-variant">
                      {t('plans.memberCount', 'Allowed Members')}
                    </div>
                    <div className="text-sm font-bold text-light-on-surface">
                      {viewingPlan.memberCount === 1
                        ? t('plans.membersAllowed', { count: 1 })
                        : t('plans.membersAllowedPlural', { count: viewingPlan.memberCount })}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-ice-canvas border border-hairline-border p-3 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-stage-blue-bg text-stage-blue-text flex items-center justify-center shrink-0">
                    <HardDrive size={16} />
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-light-on-surface-variant">
                      {t('plans.maxUploadFileSizeMb', 'Upload Size Limit')}
                    </div>
                    <div className="text-sm font-bold text-light-on-surface">
                      {viewingPlan.maxUploadFileSizeMb} MB
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Timestamps & Audit Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-well border border-hairline-border px-4 py-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                  {t('plans.created', 'Created At')}
                </div>
                <div className="text-sm font-semibold text-light-on-surface mt-0.5">
                  {formatDateTime(viewingPlan.createdAt)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                  {t('plans.activeTenants', 'Active Subscribed Tenants')}
                </div>
                <div className="text-sm font-bold text-light-primary mt-0.5">
                  {(viewingPlan._count?.tenants || 0) === 1
                    ? t('plans.tenantsCount', { count: viewingPlan._count?.tenants || 0 })
                    : t('plans.tenantsCountPlural', { count: viewingPlan._count?.tenants || 0 })}
                </div>
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Create / Edit Plan Modal */}
      <ModalShell
        isOpen={showModal}
        onClose={() => !saving && setShowModal(false)}
        disableClose={saving}
        size="lg"
        icon={<AppIcon name="credit_card" size={20} />}
        iconVariant="blue"
        title={editingPlan ? t('plans.modalTitleEdit') : t('plans.modalTitleCreate')}
        subtitle={t('plans.subtitle')}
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
              form="plan-form"
              className="ui-btn-primary inline-flex items-center gap-2 min-h-[42px] px-5 text-sm font-semibold"
              disabled={saving}
            >
              <Save size={15} />
              <span>
                {saving
                  ? t('plans.saving')
                  : editingPlan
                  ? t('plans.modalTitleEdit')
                  : t('plans.modalTitleCreate')}
              </span>
            </button>
          </>
        }
      >
        <form id="plan-form" onSubmit={handleSavePlan} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-light-on-surface mb-1.5">
                {t('plans.name')} <span className="text-light-error">*</span>
              </label>
              <input
                type="text"
                required
                className="ui-input min-h-[42px]"
                placeholder={t('plans.namePlaceholder')}
                value={formData.name}
                onChange={(e) => handleNameChange(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-light-on-surface mb-1.5">
                {t('plans.code')} <span className="text-light-error">*</span>
              </label>
              <input
                type="text"
                required
                disabled={!!editingPlan}
                className="ui-input min-h-[42px] font-mono font-bold disabled:opacity-70"
                placeholder={t('plans.codePlaceholder')}
                value={formData.code}
                onChange={(e) => handleCodeChange(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-light-on-surface mb-1.5">
              {t('plans.description')}
            </label>
            <textarea
              rows={2}
              className="ui-textarea"
              placeholder={t('plans.descriptionPlaceholder')}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-light-on-surface mb-1.5">
              {t('plans.price')} <span className="text-light-error">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant font-bold text-sm pointer-events-none">
                $
              </span>
              <input
                type="number"
                step="0.01"
                min={0}
                required
                className="ui-input min-h-[42px] pl-8 font-bold tabular-nums"
                placeholder={t('plans.pricePlaceholder')}
                value={formData.price}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    price: e.target.value === '' ? '' : parseFloat(e.target.value) || 0,
                  })
                }
              />
            </div>
            <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
              {t('plans.priceHelp')}
            </p>
          </div>

          {/* Limits Config Section */}
          <div className="rounded-2xl bg-slate-well border border-hairline-border p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-light-on-surface mb-3 flex items-center gap-2">
              <Layers size={15} className="text-light-primary" />
              <span>{t('plans.limitsTitle')}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-light-on-surface mb-1">
                  {t('plans.moduleCount')} <span className="text-light-error">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  required
                  className="ui-input min-h-[42px] font-bold tabular-nums"
                  value={formData.moduleCount}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      moduleCount: Math.max(1, parseInt(e.target.value) || 1),
                    })
                  }
                />
                <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
                  {t('plans.moduleCountHelp')}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-light-on-surface mb-1">
                  {t('plans.branchCount')} <span className="text-light-error">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  className="ui-input min-h-[42px] font-bold tabular-nums"
                  value={formData.branchCount}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      branchCount: Math.max(1, parseInt(e.target.value) || 1),
                    })
                  }
                />
                <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
                  {t('plans.branchCountHelp')}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-light-on-surface mb-1">
                  {t('plans.memberCount')} <span className="text-light-error">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  required
                  className="ui-input min-h-[42px] font-bold tabular-nums"
                  value={formData.memberCount}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      memberCount: Math.max(1, parseInt(e.target.value) || 1),
                    })
                  }
                />
                <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
                  {t('plans.memberCountHelp')}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-light-on-surface mb-1">
                  {t('plans.maxUploadFileSizeMb')} <span className="text-light-error">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  required
                  className="ui-input min-h-[42px] font-bold tabular-nums"
                  value={formData.maxUploadFileSizeMb}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      maxUploadFileSizeMb: Math.max(1, parseInt(e.target.value) || 1),
                    })
                  }
                />
                <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
                  {t('plans.maxUploadFileSizeMbHelp')}
                </p>
              </div>
            </div>
          </div>

          {/* Active Status Toggle */}
          <label className="rounded-xl bg-slate-well border border-hairline-border px-4 py-3 flex items-center justify-between gap-4 cursor-pointer min-h-[52px]">
            <div>
              <div className="text-sm font-bold text-light-on-surface">
                {t('plans.activeStatus')}
              </div>
              <div className="text-xs text-light-on-surface-variant">
                {t('plans.activeStatusHelp')}
              </div>
            </div>
            <input
              type="checkbox"
              className="ui-checkbox shrink-0"
              checked={formData.isActive}
              onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
            />
          </label>
        </form>
      </ModalShell>

      {/* Delete Confirmation & Restriction Modal */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingPlan)}
        onClose={() => !deleting && setDeletingPlan(null)}
        onConfirm={handleDeletePlan}
        title={t('plans.deleteModalTitle')}
        entityName={deletingPlan ? `${deletingPlan.name} (${deletingPlan.code})` : undefined}
        message={t('plans.deleteModalConfirm', {
          name: deletingPlan?.name || '',
          code: deletingPlan?.code || '',
        })}
        warning={t('plans.deleteModalWarning')}
        confirmText={t('plans.confirmDelete')}
        loading={deleting}
        isBlocked={Boolean(deletingPlan && (deletingPlan._count?.tenants || 0) > 0)}
        blockedMessage={
          deletingPlan
            ? t('common.deleteBlocked.plan', {
                name: deletingPlan.name,
                count: deletingPlan._count?.tenants || 0,
              })
            : undefined
        }
        dependencies={
          deletingPlan && (deletingPlan._count?.tenants || 0) > 0
            ? [
                {
                  label: t('common.deleteBlocked.planDepLabel'),
                  count: deletingPlan._count?.tenants || 0,
                },
              ]
            : undefined
        }
      />
    </div>
  );
};
