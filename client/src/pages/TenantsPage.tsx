import React, { useState, useEffect, useMemo } from 'react';
import api from '../services/api';
import { useTranslation } from 'react-i18next';
import { useToast } from '../core/context/ToastContext';
import { DeleteConfirmationModal } from '../components/common/DeleteConfirmationModal';
import {
  formatDate,
  formatCurrency,
  getTodayDateString,
  toInputDateString,
} from '../core/utils/dateUtils';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { Tooltip } from '../components/common/Tooltip';
import {
  Plus,
  Edit2,
  Trash2,
  Copy,
  ExternalLink,
  Layers,
  Save,
  CreditCard,
  Sliders,
  Check,
  Users,
  User,
  Globe,
  HardDrive,
  MapPin,
  Loader2,
} from 'lucide-react';
import {
  PageHeader,
  KpiStatCard,
  CountSummaryPill,
  TableFilterBar,
  DataTableShell,
  BentoCard,
  StageBadge,
  ModalShell,
  AlertBanner,
  AppIcon,
} from '../components/ui';
import type { StageFilterOption } from '../components/ui';

type TenantStatusFilter = 'ALL' | 'ACTIVE' | 'PENDING' | 'SUSPENDED';

function nameToSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export const TenantsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();

  const [tenants, setTenants] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [systemModules, setSystemModules] = useState<any[]>([]);
  const [clinicTypes, setClinicTypes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<TenantStatusFilter>('ALL');
  const [showModal, setShowModal] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // Pagination State (Rule 11)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Edit Tenant Modal State
  const [editingTenant, setEditingTenant] = useState<any | null>(null);
  const [editName, setEditName] = useState('');
  const [editStatus, setEditStatus] = useState('ACTIVE');
  const [editPlanId, setEditPlanId] = useState('');
  const [editClinicTypeId, setEditClinicTypeId] = useState<string>('');
  const [editPrice, setEditPrice] = useState<number | string>('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editSelectedModules, setEditSelectedModules] = useState<string[]>([]);
  const [editOverrideLimits, setEditOverrideLimits] = useState(false);
  const [editMaxModules, setEditMaxModules] = useState<number | string>('');
  const [editMaxBranches, setEditMaxBranches] = useState<number | string>('');
  const [editMaxMembers, setEditMaxMembers] = useState<number | string>('');
  const [editMaxUploadFileSizeMb, setEditMaxUploadFileSizeMb] = useState<number | string>('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete State
  const [deletingTenant, setDeletingTenant] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Portal Impersonation State
  const [openingPortalTenantId, setOpeningPortalTenantId] = useState<string | null>(null);

  // Create Tenant Modal State
  const [creatingTenant, setCreatingTenant] = useState(false);
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    slug: '',
    planId: '',
    clinicTypeId: '',
    price: '' as number | string,
    startDate: getTodayDateString(),
    endDate: '',
    modules: [] as string[],
    adminEmail: '',
    adminName: '',
    overrideLimits: false,
    maxModules: '' as number | string,
    maxBranches: '' as number | string,
    maxMembers: '' as number | string,
    maxUploadFileSizeMb: '' as number | string,
  });

  const fetchTenantsAndPlans = async () => {
    try {
      setLoading(true);
      const [tenantsRes, plansRes, modulesRes, clinicTypesRes] = await Promise.allSettled([
        api.get('/tenants'),
        api.get('/plans'),
        api.get('/modules?all=true'),
        api.get('/clinic-types?all=true'),
      ]);

      if (tenantsRes.status === 'fulfilled') {
        setTenants(tenantsRes.value.data || []);
      }
      if (plansRes.status === 'fulfilled') {
        setPlans(plansRes.value.data || []);
      }
      if (modulesRes.status === 'fulfilled') {
        setSystemModules(modulesRes.value.data || []);
      }
      if (clinicTypesRes.status === 'fulfilled') {
        setClinicTypes(clinicTypesRes.value.data || []);
      }
    } catch (e) {
      console.error('Failed to load tenants data:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTenantsAndPlans();
  }, []);

  const getEffectiveModuleLimit = (
    planId: string,
    overrideLimits: boolean,
    maxModules: number | string
  ) => {
    if (overrideLimits && maxModules !== '' && maxModules !== null && maxModules !== undefined) {
      return Number(maxModules);
    }
    const plan = plans.find((p) => p.id === planId);
    return plan?.moduleCount || 1;
  };

  const handlePlanChange = (planId: string) => {
    const selected = plans.find((p) => p.id === planId);
    const maxAllowed = getEffectiveModuleLimit(
      planId,
      formData.overrideLimits,
      formData.maxModules
    );

    let defaultMods: string[] = [];
    if (selected && selected.modules && selected.modules.length > 0) {
      defaultMods = selected.modules.slice(0, maxAllowed);
    } else if (systemModules.length > 0) {
      defaultMods = systemModules.slice(0, maxAllowed).map((m) => m.code);
    }

    setFormData({
      ...formData,
      planId,
      price:
        selected?.price !== undefined && selected?.price !== null
          ? selected.price
          : formData.price,
      modules: defaultMods,
    });
  };

  const handleNameChange = (name: string) => {
    const newForm = { ...formData, name };
    if (!slugManuallyEdited) {
      newForm.slug = nameToSlug(name);
    }
    setFormData(newForm);
  };

  const handleSlugChange = (slug: string) => {
    setSlugManuallyEdited(true);
    setFormData({
      ...formData,
      slug: slug.toLowerCase().replace(/[^a-z0-9-]/g, ''),
    });
  };

  const handleToggleModuleSelection = (moduleCode: string) => {
    const maxAllowed = getEffectiveModuleLimit(
      formData.planId,
      formData.overrideLimits,
      formData.maxModules
    );
    const isChecked = formData.modules.includes(moduleCode);

    if (isChecked) {
      setFormData({
        ...formData,
        modules: formData.modules.filter((m) => m !== moduleCode),
      });
    } else {
      if (formData.modules.length >= maxAllowed) {
        toast.warning(
          t('tenants.alerts.planLimitAlert', { max: maxAllowed }),
          'Plan Limit Reached'
        );
        return;
      }
      setFormData({
        ...formData,
        modules: [...formData.modules, moduleCode],
      });
    }
  };

  const handleEditPlanChange = (planId: string) => {
    const selected = plans.find((p) => p.id === planId);
    const maxAllowed = getEffectiveModuleLimit(planId, editOverrideLimits, editMaxModules);
    setEditPlanId(planId);
    if (selected && (editPrice === '' || editPrice === null || editPrice === undefined)) {
      setEditPrice(selected.price !== undefined ? selected.price : '');
    }
    setEditSelectedModules((prev) => prev.slice(0, maxAllowed));
  };

  const handleToggleEditModuleSelection = (moduleCode: string) => {
    const maxAllowed = getEffectiveModuleLimit(
      editPlanId,
      editOverrideLimits,
      editMaxModules
    );
    const isChecked = editSelectedModules.includes(moduleCode);

    if (isChecked) {
      setEditSelectedModules((prev) => prev.filter((m) => m !== moduleCode));
    } else {
      if (editSelectedModules.length >= maxAllowed) {
        toast.warning(
          t('tenants.alerts.planLimitAlert', { max: maxAllowed }),
          'Plan Limit Reached'
        );
        return;
      }
      setEditSelectedModules((prev) => [...prev, moduleCode]);
    }
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingTenant) return;

    if (formData.planId && formData.modules.length === 0) {
      toast.warning(t('tenants.alerts.selectAtLeastOne'), 'Validation Error');
      return;
    }

    if (!formData.adminEmail?.trim() || !formData.adminName?.trim()) {
      toast.warning(t('tenants.alerts.adminDetailsRequired'), 'Validation Error');
      return;
    }

    if (!formData.startDate || !formData.endDate) {
      toast.warning(t('tenants.alerts.datesRequired'), 'Validation Error');
      return;
    }

    if (formData.endDate < formData.startDate) {
      toast.warning(t('tenants.alerts.invalidDateRange'), 'Validation Error');
      return;
    }

    try {
      setCreatingTenant(true);
      const defaultClinicType = clinicTypes.find((c) => c.isDefault) || clinicTypes[0];
      await api.post('/tenants', {
        name: formData.name,
        slug: formData.slug,
        planId: formData.planId || undefined,
        clinicTypeId: formData.modules.includes('CLINIC')
          ? formData.clinicTypeId || defaultClinicType?.id || undefined
          : undefined,
        price: formData.price !== '' ? Number(formData.price) : null,
        startDate: formData.startDate,
        endDate: formData.endDate,
        modules: formData.modules,
        adminEmail: formData.adminEmail.trim(),
        adminName: formData.adminName.trim(),
        maxModules:
          formData.overrideLimits && formData.maxModules !== ''
            ? Number(formData.maxModules)
            : null,
        maxBranches:
          formData.overrideLimits && formData.maxBranches !== ''
            ? Number(formData.maxBranches)
            : null,
        maxMembers:
          formData.overrideLimits && formData.maxMembers !== ''
            ? Number(formData.maxMembers)
            : null,
        maxUploadFileSizeMb:
          formData.overrideLimits && formData.maxUploadFileSizeMb !== ''
            ? Number(formData.maxUploadFileSizeMb)
            : null,
        locale: i18n.language,
      });
      toast.success(`Organization "${formData.name}" created successfully!`, 'Organization Created');
      setShowModal(false);
      setFormData({
        name: '',
        slug: '',
        planId: '',
        clinicTypeId: '',
        price: '',
        startDate: getTodayDateString(),
        endDate: '',
        modules: [],
        adminEmail: '',
        adminName: '',
        overrideLimits: false,
        maxModules: '',
        maxBranches: '',
        maxMembers: '',
        maxUploadFileSizeMb: '',
      });
      setSlugManuallyEdited(false);
      await fetchTenantsAndPlans();
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('tenants.alerts.createFailed');
      toast.error(msg, 'Creation Failed');
    } finally {
      setCreatingTenant(false);
    }
  };

  const handleToggleModule = async (
    tenantId: string,
    moduleKey: string,
    currentStatus: boolean
  ) => {
    try {
      await api.post('/modules/toggle', {
        tenantId,
        moduleKey,
        isEnabled: !currentStatus,
      });
      toast.success('Module access updated', 'Success');
      fetchTenantsAndPlans();
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('tenants.alerts.toggleFailed');
      toast.error(msg, 'Toggle Failed');
    }
  };

  const handleOpenEditModal = (tenant: any) => {
    setEditingTenant(tenant);
    setEditName(tenant.name || '');
    setEditStatus(tenant.status || 'ACTIVE');
    setEditPlanId(tenant.planId || '');
    setEditClinicTypeId(tenant.clinicTypeId || tenant.clinicType?.id || '');
    setEditPrice(
      tenant.price !== null && tenant.price !== undefined
        ? tenant.price
        : tenant.plan?.price !== undefined
        ? tenant.plan.price
        : ''
    );
    setEditStartDate(toInputDateString(tenant.startDate));
    setEditEndDate(toInputDateString(tenant.endDate));
    const enabledMods = (tenant.modules || [])
      .filter((m: any) => m.isEnabled)
      .map((m: any) => m.moduleKey);
    setEditSelectedModules(enabledMods);

    const hasOverrides =
      (tenant.maxModules !== null && tenant.maxModules !== undefined) ||
      (tenant.maxBranches !== null && tenant.maxBranches !== undefined) ||
      (tenant.maxMembers !== null && tenant.maxMembers !== undefined) ||
      (tenant.maxUploadFileSizeMb !== null && tenant.maxUploadFileSizeMb !== undefined);

    setEditOverrideLimits(hasOverrides);
    setEditMaxModules(
      tenant.maxModules !== null && tenant.maxModules !== undefined ? tenant.maxModules : ''
    );
    setEditMaxBranches(
      tenant.maxBranches !== null && tenant.maxBranches !== undefined ? tenant.maxBranches : ''
    );
    setEditMaxMembers(
      tenant.maxMembers !== null && tenant.maxMembers !== undefined ? tenant.maxMembers : ''
    );
    setEditMaxUploadFileSizeMb(
      tenant.maxUploadFileSizeMb !== null && tenant.maxUploadFileSizeMb !== undefined
        ? tenant.maxUploadFileSizeMb
        : ''
    );
  };

  const handleUpdateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTenant) return;

    if (editPlanId && editSelectedModules.length === 0) {
      toast.warning(t('tenants.alerts.selectAtLeastOne'), 'Validation Error');
      return;
    }

    if (editStartDate && editEndDate && editEndDate < editStartDate) {
      toast.warning(t('tenants.alerts.invalidDateRange'), 'Validation Error');
      return;
    }

    try {
      setSavingEdit(true);
      const defaultClinicType = clinicTypes.find((c) => c.isDefault) || clinicTypes[0];
      await api.patch(`/tenants/${editingTenant.id}`, {
        name: editName,
        status: editStatus,
        planId: editPlanId || null,
        clinicTypeId: editSelectedModules.includes('CLINIC')
          ? editClinicTypeId || defaultClinicType?.id || null
          : null,
        price: editPrice !== '' ? Number(editPrice) : null,
        startDate: editStartDate || undefined,
        endDate: editEndDate || undefined,
        modules: editSelectedModules,
        maxModules:
          editOverrideLimits && editMaxModules !== '' ? Number(editMaxModules) : null,
        maxBranches:
          editOverrideLimits && editMaxBranches !== '' ? Number(editMaxBranches) : null,
        maxMembers:
          editOverrideLimits && editMaxMembers !== '' ? Number(editMaxMembers) : null,
        maxUploadFileSizeMb:
          editOverrideLimits && editMaxUploadFileSizeMb !== ''
            ? Number(editMaxUploadFileSizeMb)
            : null,
      });
      toast.success(`Organization "${editName}" updated successfully`, 'Organization Updated');
      setEditingTenant(null);
      fetchTenantsAndPlans();
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('tenants.alerts.updateFailed');
      toast.error(msg, 'Update Failed');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteTenant = async () => {
    if (!deletingTenant) return;

    try {
      setDeleting(true);
      await api.delete(`/tenants/${deletingTenant.id}`);
      toast.success(
        `Organization "${deletingTenant.name}" deleted successfully`,
        'Organization Deleted'
      );
      setDeletingTenant(null);
      fetchTenantsAndPlans();
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        t('common.error', 'Delete failed');
      toast.error(msg, 'Delete Failed');
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyUrl = (slug: string) => {
    const { protocol, host } = window.location;
    const url = `${protocol}//${slug}.${host}/login`;
    navigator.clipboard.writeText(url);
    setCopiedSlug(slug);
    toast.info(`Organization URL copied to clipboard: ${url}`, 'URL Copied');
    setTimeout(() => setCopiedSlug(null), 2500);
  };

  const handleOpenPortal = async (tenant: any) => {
    try {
      setOpeningPortalTenantId(tenant.id);
      const res = await api.post('/auth/portal-token', {
        tenantId: tenant.id,
        origin: window.location.origin,
      });
      const { redirectUrl } = res.data;
      if (redirectUrl) {
        window.open(redirectUrl, '_blank');
      }
    } catch (err: any) {
      const errorMsg = err.response?.data?.message || t('tenants.portalExchangeFailed');
      toast.error(errorMsg);
    } finally {
      setOpeningPortalTenantId(null);
    }
  };

  const getPreviewUrl = (slug: string) => {
    const { protocol, host } = window.location;
    return `${protocol}//${slug || '<slug>'}.${host}`;
  };

  const getModuleName = (code: string) => {
    const found = systemModules.find((m) => m.code === code);
    return found ? found.name : code;
  };

  const selectedPlan = plans.find((p) => p.id === formData.planId);
  const selectedEditPlan = plans.find((p) => p.id === editPlanId);

  const getEffectiveLimits = (tenant: any) => {
    const plan = tenant.plan;
    const maxModules =
      tenant.maxModules !== null && tenant.maxModules !== undefined
        ? tenant.maxModules
        : plan?.moduleCount || 1;
    const maxBranches =
      tenant.maxBranches !== null && tenant.maxBranches !== undefined
        ? tenant.maxBranches
        : plan?.branchCount || 3;
    const maxMembers =
      tenant.maxMembers !== null && tenant.maxMembers !== undefined
        ? tenant.maxMembers
        : plan?.memberCount || 10;
    const maxUploadFileSizeMb =
      tenant.maxUploadFileSizeMb !== null && tenant.maxUploadFileSizeMb !== undefined
        ? tenant.maxUploadFileSizeMb
        : plan?.maxUploadFileSizeMb || 25;
    const hasOverride =
      (tenant.maxModules !== null && tenant.maxModules !== undefined) ||
      (tenant.maxBranches !== null && tenant.maxBranches !== undefined) ||
      (tenant.maxMembers !== null && tenant.maxMembers !== undefined) ||
      (tenant.maxUploadFileSizeMb !== null && tenant.maxUploadFileSizeMb !== undefined);

    return { maxModules, maxBranches, maxMembers, maxUploadFileSizeMb, hasOverride };
  };

  // KPI Aggregates
  const activeCount = useMemo(
    () => tenants.filter((item) => item.status === 'ACTIVE').length,
    [tenants]
  );
  const pendingCount = useMemo(
    () => tenants.filter((item) => item.status === 'PENDING').length,
    [tenants]
  );
  const suspendedCount = useMemo(
    () => tenants.filter((item) => item.status === 'SUSPENDED').length,
    [tenants]
  );
  const totalMemberSeats = useMemo(
    () => tenants.reduce((sum, item) => sum + (item._count?.memberships || 0), 0),
    [tenants]
  );

  // Filtered + Paginated Tenants
  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenants.filter((tItem) => {
      if (statusFilter !== 'ALL' && tItem.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(tItem.name || '').toLowerCase().includes(q) ||
        String(tItem.slug || '').toLowerCase().includes(q) ||
        String(tItem.plan?.name || '').toLowerCase().includes(q)
      );
    });
  }, [tenants, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredTenants.length / pageSize));
  const paginatedTenants = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTenants.slice(start, start + pageSize);
  }, [filteredTenants, currentPage, pageSize]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const stageFilterOptions: StageFilterOption<TenantStatusFilter>[] = [
    { key: 'ALL', label: t('common.all', 'All'), count: tenants.length },
    { key: 'ACTIVE', label: t('common.statusActive', 'Active'), count: activeCount },
    { key: 'PENDING', label: t('tenants.statusPending', 'Pending'), count: pendingCount },
    { key: 'SUSPENDED', label: t('tenants.statusSuspended', 'Suspended'), count: suspendedCount },
  ];

  const handleOpenCreateModal = () => {
    const initialPlan = plans.find((p) => p.isActive) || plans[0];
    const defaultClinic = clinicTypes.find((ct) => ct.isDefault) || clinicTypes[0];
    setFormData({
      name: '',
      slug: '',
      planId: initialPlan ? initialPlan.id : '',
      clinicTypeId: defaultClinic ? defaultClinic.id : '',
      price:
        initialPlan?.price !== undefined && initialPlan?.price !== null ? initialPlan.price : '',
      startDate: getTodayDateString(),
      endDate: '',
      modules: [],
      adminEmail: '',
      adminName: '',
      overrideLimits: false,
      maxModules: '',
      maxBranches: '',
      maxMembers: '',
      maxUploadFileSizeMb: '',
    });
    setSlugManuallyEdited(false);
    setShowModal(true);
  };

  const renderStatusBadge = (status: string) => {
    const variant =
      status === 'ACTIVE' ? 'emerald' : status === 'PENDING' ? 'amber' : 'rose';
    const label =
      status === 'ACTIVE'
        ? t('common.statusActive', 'ACTIVE')
        : status === 'PENDING'
        ? t('tenants.statusPending', 'PENDING')
        : status === 'SUSPENDED'
        ? t('tenants.statusSuspended', 'SUSPENDED')
        : String(status || 'INACTIVE');
    return (
      <StageBadge variant={variant} showDot size="sm">
        {label}
      </StageBadge>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header */}
      <PageHeader
        leadingIcon={<AppIcon name="apartment" size="xl" />}
        title={t('tenants.title')}
        subtitle={t('tenants.subtitle')}
        actions={
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="ui-btn-primary inline-flex items-center gap-2 min-h-[42px] px-4 text-sm font-semibold w-full sm:w-auto justify-center"
          >
            <Plus size={16} />
            <span>{t('tenants.createBtn')}</span>
          </button>
        }
      />

      {/* Compact KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiStatCard
          label={t('tenants.totalOrganizations')}
          value={tenants.length}
          variant="blue"
          icon={<AppIcon name="apartment" size={20} />}
        />
        <KpiStatCard
          label={t('tenants.kpiActiveOrganizations', 'Active Organizations')}
          value={activeCount}
          variant="emerald"
          icon={<AppIcon name="check_circle" size={20} />}
        />
        <KpiStatCard
          label={t('tenants.kpiSuspendedPending', 'Pending / Suspended')}
          value={pendingCount + suspendedCount}
          variant="amber"
          icon={<AppIcon name="hourglass_top" size={20} />}
        />
        <KpiStatCard
          label={t('tenants.kpiTotalMembers', 'Provisioned Members')}
          value={totalMemberSeats}
          variant="violet"
          icon={<AppIcon name="group" size={20} />}
        />
      </div>

      {/* Search & Status Filter Bar */}
      <TableFilterBar<TenantStatusFilter>
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('tenants.searchPlaceholder')}
        stageFilters={stageFilterOptions}
        activeStage={statusFilter}
        onStageChange={setStatusFilter}
        topRightActions={
          <CountSummaryPill
            icon="apartment"
            label={t('tenants.totalOrganizations')}
            count={
              filteredTenants.length !== tenants.length
                ? `${filteredTenants.length} / ${tenants.length}`
                : filteredTenants.length
            }
          />
        }
      />

      {/* Tenants DataTableShell */}
      <DataTableShell
        loading={loading}
        isEmpty={!loading && filteredTenants.length === 0}
        emptyState={{
          icon: 'apartment',
          title: t('tenants.noTenants'),
          description: t('tenants.subtitle'),
          action:
            !search && statusFilter === 'ALL' ? (
              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="ui-btn-primary inline-flex items-center gap-2 min-h-[42px] px-4 text-sm font-semibold"
              >
                <Plus size={16} />
                <span>{t('tenants.createBtn')}</span>
              </button>
            ) : undefined,
        }}
        mobileCards={
          <div className="flex flex-col gap-3 p-3">
            {paginatedTenants.map((tItem) => {
              const plan = tItem.plan;
              const limits = getEffectiveLimits(tItem);
              const branchCount = tItem._count?.branches || tItem.branches?.length || 0;
              const memberCount = tItem.effectiveMemberCount ?? tItem._count?.memberships ?? 0;

              return (
                <BentoCard key={tItem.id} padding="md" className="flex flex-col gap-3">
                  {/* Top Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-headline text-base font-bold text-light-on-surface truncate">
                        {tItem.name}
                      </div>
                      <div className="text-[11px] text-light-on-surface-variant mt-0.5">
                        {formatDate(tItem.createdAt, { locale: i18n.language })}
                      </div>
                    </div>
                    {renderStatusBadge(String(tItem.status || 'INACTIVE'))}
                  </div>

                  {/* Slug + Copy URL */}
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-ice-canvas border border-hairline-border px-3 py-2">
                    <span className="font-mono text-xs font-bold text-light-primary truncate">
                      {tItem.slug}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyUrl(tItem.slug)}
                      className="ui-btn-icon w-8 h-8 shrink-0"
                      title={t('tenants.copyUrlTooltip')}
                      aria-label={t('tenants.copyUrlTooltip')}
                    >
                      {copiedSlug === tItem.slug ? (
                        <Check size={14} className="text-emerald-600" />
                      ) : (
                        <Copy size={14} className="text-light-on-surface-variant" />
                      )}
                    </button>
                  </div>

                  {/* Plan & Quotas */}
                  <div className="rounded-xl bg-slate-well border border-hairline-border p-3 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      {plan ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StageBadge variant="blue" size="sm">
                            {plan.name}
                          </StageBadge>
                          {limits.hasOverride && (
                            <StageBadge variant="violet" size="sm">
                              {t('tenants.customOverride')}
                            </StageBadge>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(tItem)}
                          className="ui-btn-secondary text-xs px-2.5 py-1"
                        >
                          {t('tenants.assignPlan')}
                        </button>
                      )}
                      {plan && (
                        <span className="text-xs font-extrabold text-light-on-surface tabular-nums">
                          {formatCurrency(tItem.price ?? plan.price, undefined, i18n.language)}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-hairline-border">
                      <div>
                        <span className="text-light-on-surface-variant">
                          {t('tenants.branchesCount')}:{' '}
                        </span>
                        <span
                          className={`font-bold tabular-nums ${
                            branchCount >= limits.maxBranches
                              ? 'text-light-error'
                              : 'text-light-on-surface'
                          }`}
                        >
                          {branchCount} / {limits.maxBranches}
                        </span>
                      </div>
                      <div>
                        <span className="text-light-on-surface-variant">
                          {t('tenants.membersCount')}:{' '}
                        </span>
                        <span
                          className={`font-bold tabular-nums ${
                            memberCount >= limits.maxMembers
                              ? 'text-light-error'
                              : 'text-light-on-surface'
                          }`}
                        >
                          {memberCount} / {limits.maxMembers}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Active Modules */}
                  <div className="flex flex-wrap gap-1.5">
                    {tItem.modules && tItem.modules.length > 0 ? (
                      tItem.modules.map((tm: any) => {
                        const isClinic = tm.moduleKey === 'CLINIC';
                        const clinicName = tItem.clinicType?.name;
                        const label =
                          isClinic && clinicName && tm.isEnabled
                            ? `${getModuleName(tm.moduleKey)} (${clinicName}): ON`
                            : `${getModuleName(tm.moduleKey)}: ${tm.isEnabled ? 'ON' : 'OFF'}`;
                        return (
                          <button
                            key={tm.id || tm.moduleKey}
                            type="button"
                            onClick={() =>
                              handleToggleModule(tItem.id, tm.moduleKey, tm.isEnabled)
                            }
                            className="cursor-pointer"
                            title={`Click to toggle ${getModuleName(tm.moduleKey)}`}
                          >
                            <StageBadge variant={tm.isEnabled ? 'emerald' : 'rose'} size="sm">
                              {label}
                            </StageBadge>
                          </button>
                        );
                      })
                    ) : (
                      <span className="text-xs italic text-light-on-surface-variant">
                        {t('tenants.noActiveModules')}
                      </span>
                    )}
                  </div>

                  {/* Mobile Actions */}
                  <div className="pt-2.5 border-t border-hairline-border flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenPortal(tItem)}
                      disabled={openingPortalTenantId === tItem.id}
                      className="ui-btn-secondary flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] text-xs font-semibold"
                    >
                      {openingPortalTenantId === tItem.id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <ExternalLink size={13} />
                      )}
                      <span>
                        {openingPortalTenantId === tItem.id
                          ? t('tenants.openPortalLoading')
                          : t('tenants.openPortal')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenEditModal(tItem)}
                      className="ui-btn-icon ui-action-well-blue w-10 h-10 shrink-0"
                      aria-label={t('common.edit')}
                    >
                      <Edit2 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingTenant(tItem)}
                      className="ui-btn-icon ui-action-well-rose w-10 h-10 shrink-0"
                      aria-label={t('common.delete')}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </BentoCard>
              );
            })}
          </div>
        }
        pagination={
          filteredTenants.length > 0
            ? {
                currentPage,
                totalPages,
                totalItems: filteredTenants.length,
                pageSize,
                pageSizeOptions: [10, 25, 50, 100],
                onPageChange: setCurrentPage,
                onPageSizeChange: (sz) => {
                  setPageSize(sz);
                  setCurrentPage(1);
                },
              }
            : null
        }
      >
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
              <th className="py-3.5 px-4">{t('tenants.name')}</th>
              <th className="py-3.5 px-4">{t('tenants.subdomainUrl')}</th>
              <th className="py-3.5 px-4">{t('tenants.subscriptionPlan')}</th>
              <th className="py-3.5 px-4">{t('tenants.modules')}</th>
              <th className="py-3.5 px-4">{t('tenants.branchesCount')}</th>
              <th className="py-3.5 px-4">{t('tenants.membersCount')}</th>
              <th className="py-3.5 px-4">{t('tenants.status')}</th>
              <th className="py-3.5 px-4 text-right">{t('tenants.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border text-sm">
            {paginatedTenants.map((tItem) => {
              const plan = tItem.plan;
              const limits = getEffectiveLimits(tItem);
              const branchCount = tItem._count?.branches || tItem.branches?.length || 0;
              const memberCount = tItem.effectiveMemberCount ?? tItem._count?.memberships ?? 0;

              return (
                <tr key={tItem.id} className="hover:bg-slate-well transition-colors">
                  <td className="py-3.5 px-4 align-top">
                    <div className="font-bold text-light-on-surface">{tItem.name}</div>
                    <div className="text-[11px] text-light-on-surface-variant mt-0.5">
                      {formatDate(tItem.createdAt, { locale: i18n.language })}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 align-top">
                    <div className="inline-flex items-center gap-1.5">
                      <StageBadge variant="slate" mono size="sm">
                        {tItem.slug}
                      </StageBadge>
                      <Tooltip content={t('tenants.copyUrlTooltip')}>
                        <button
                          type="button"
                          onClick={() => handleCopyUrl(tItem.slug)}
                          className="ui-btn-icon w-7 h-7"
                          aria-label={t('tenants.copyUrlTooltip')}
                        >
                          {copiedSlug === tItem.slug ? (
                            <Check size={13} className="text-emerald-600" />
                          ) : (
                            <Copy size={13} className="text-light-on-surface-variant" />
                          )}
                        </button>
                      </Tooltip>
                    </div>
                  </td>

                  <td className="py-3.5 px-4 align-top">
                    {plan ? (
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StageBadge variant="blue" size="sm">
                            {plan.name}
                          </StageBadge>
                          {limits.hasOverride && (
                            <StageBadge variant="violet" size="sm">
                              {t('tenants.customOverride')}
                            </StageBadge>
                          )}
                        </div>
                        <div className="text-xs font-extrabold text-light-on-surface tabular-nums">
                          {formatCurrency(tItem.price ?? plan.price, undefined, i18n.language)}
                        </div>
                        {(tItem.startDate || tItem.endDate) && (
                          <div className="text-[11px] text-light-on-surface-variant flex items-center gap-1">
                            <span>{formatDate(tItem.startDate, { locale: i18n.language })}</span>
                            <span>→</span>
                            <span>{formatDate(tItem.endDate, { locale: i18n.language })}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(tItem)}
                        className="ui-btn-secondary text-xs px-2.5 py-1.5"
                      >
                        {t('tenants.assignPlan')}
                      </button>
                    )}
                  </td>

                  <td className="py-3.5 px-4 align-top">
                    <div className="flex flex-wrap gap-1.5">
                      {tItem.modules && tItem.modules.length > 0 ? (
                        tItem.modules.map((tm: any) => {
                          const isClinic = tm.moduleKey === 'CLINIC';
                          const clinicName = tItem.clinicType?.name;
                          const label =
                            isClinic && clinicName && tm.isEnabled
                              ? `${getModuleName(tm.moduleKey)} (${clinicName}): ON`
                              : `${getModuleName(tm.moduleKey)}: ${tm.isEnabled ? 'ON' : 'OFF'}`;

                          return (
                            <button
                              key={tm.id || tm.moduleKey}
                              type="button"
                              onClick={() =>
                                handleToggleModule(tItem.id, tm.moduleKey, tm.isEnabled)
                              }
                              className="cursor-pointer"
                              title={`Click to toggle ${getModuleName(tm.moduleKey)}`}
                            >
                              <StageBadge variant={tm.isEnabled ? 'emerald' : 'rose'} size="sm">
                                {label}
                              </StageBadge>
                            </button>
                          );
                        })
                      ) : (
                        <span className="text-xs italic text-light-on-surface-variant">
                          {t('tenants.noActiveModules')}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant mt-1">
                      {tItem.modules?.filter((m: any) => m.isEnabled).length || 0} / {limits.maxModules} max
                    </div>
                  </td>

                  <td className="py-3.5 px-4 align-top">
                    <div
                      className={`font-bold tabular-nums ${
                        branchCount >= limits.maxBranches
                          ? 'text-light-error'
                          : 'text-light-on-surface'
                      }`}
                    >
                      {branchCount} / {limits.maxBranches}
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      {limits.maxBranches - branchCount > 0
                        ? `${limits.maxBranches - branchCount} remaining`
                        : t('tenants.limitReached', 'Limit reached')}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 align-top">
                    <div
                      className={`font-bold tabular-nums ${
                        memberCount >= limits.maxMembers
                          ? 'text-light-error'
                          : 'text-light-on-surface'
                      }`}
                    >
                      {memberCount} / {limits.maxMembers}
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      {limits.maxMembers - memberCount > 0
                        ? `${limits.maxMembers - memberCount} remaining`
                        : t('tenants.limitReached', 'Limit reached')}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 align-top">
                    {renderStatusBadge(String(tItem.status || 'INACTIVE'))}
                  </td>

                  <td className="py-3.5 px-4 align-top">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenPortal(tItem)}
                        disabled={openingPortalTenantId === tItem.id}
                        className="ui-btn-secondary inline-flex items-center gap-1.5 px-2.5 min-h-[36px] text-xs font-semibold whitespace-nowrap"
                        title={t('tenants.openPortal')}
                      >
                        {openingPortalTenantId === tItem.id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <ExternalLink size={13} />
                        )}
                        <span>
                          {openingPortalTenantId === tItem.id
                            ? t('tenants.openPortalLoading')
                            : t('tenants.openPortal')}
                        </span>
                      </button>

                      <Tooltip content={t('tenants.editBtn')}>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(tItem)}
                          className="ui-btn-icon ui-action-well-blue w-9 h-9"
                          aria-label={t('common.edit')}
                        >
                          <Edit2 size={14} />
                        </button>
                      </Tooltip>

                      <Tooltip content={t('tenants.deleteBtn')}>
                        <button
                          type="button"
                          onClick={() => setDeletingTenant(tItem)}
                          className="ui-btn-icon ui-action-well-rose w-9 h-9"
                          aria-label={t('common.delete')}
                        >
                          <Trash2 size={14} />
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

      {/* Provision Tenant Modal */}
      <ModalShell
        isOpen={showModal}
        onClose={() => {
          if (!creatingTenant) {
            setShowModal(false);
            setSlugManuallyEdited(false);
          }
        }}
        disableClose={creatingTenant}
        size="2xl"
        icon={<AppIcon name="apartment" size={20} />}
        iconVariant="blue"
        title={t('tenants.modalTitle')}
        subtitle={t('tenants.subtitle')}
        footer={
          <>
            <button
              type="button"
              disabled={creatingTenant}
              onClick={() => {
                setShowModal(false);
                setSlugManuallyEdited(false);
              }}
              className="ui-btn-secondary min-h-[42px] px-4 text-sm font-semibold"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="create-tenant-form"
              disabled={creatingTenant}
              className="ui-btn-primary inline-flex items-center gap-2 min-h-[42px] px-5 text-sm font-semibold"
            >
              {creatingTenant ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>{t('tenants.provisioning')}</span>
                </>
              ) : (
                <>
                  <Plus size={15} />
                  <span>{t('tenants.createBtn')}</span>
                </>
              )}
            </button>
          </>
        }
      >
        <form id="create-tenant-form" onSubmit={handleCreateTenant} className="flex flex-col gap-4">
          <div>
            <label className="block text-xs font-bold text-light-on-surface mb-1.5">
              {t('tenants.name')} <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              className="ui-input min-h-[42px]"
              required
              placeholder="e.g. Precision Dental & Milling"
              value={formData.name}
              onChange={(e) => handleNameChange(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-light-on-surface mb-1.5">
              {t('tenants.slug')} <span className="text-light-error">*</span>
            </label>
            <input
              type="text"
              className="ui-input min-h-[42px] font-mono font-bold"
              required
              placeholder="e.g. precision-dental"
              value={formData.slug}
              onChange={(e) => handleSlugChange(e.target.value)}
            />
            {formData.slug && (
              <div className="mt-2 rounded-xl bg-stage-blue-bg border border-stage-blue-border px-3 py-2 text-xs text-stage-blue-text flex items-center gap-2">
                <Globe size={14} className="shrink-0" />
                <span className="truncate">
                  {t('tenants.accessUrl')}:{' '}
                  <strong className="font-mono">{getPreviewUrl(formData.slug)}</strong>
                </span>
              </div>
            )}
            <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
              {t('tenants.slugHelp')}
            </p>
          </div>

          {/* Subscription Plan Dropdown */}
          <div>
            <label className="block text-xs font-bold text-light-on-surface mb-1.5">
              {t('tenants.subscriptionPlan')} <span className="text-light-error">*</span>
            </label>
            <SearchableSelect
              options={plans
                .filter((p) => p.isActive)
                .map((p) => ({
                  value: p.id,
                  label: `${p.name} (${p.code})`,
                  sublabel: `${p.moduleCount || 1} Mod, ${p.branchCount || 3} Br, ${p.memberCount || 10} Mem · ${formatCurrency(p.price, undefined, i18n.language)}`,
                  badge: formatCurrency(p.price, undefined, i18n.language),
                }))}
              value={formData.planId}
              onChange={(val) => handlePlanChange(val)}
              placeholder={t('tenants.selectPlan')}
            />
          </div>

          {/* Plan Limits Summary */}
          {selectedPlan && (
            <div className="rounded-2xl bg-slate-well border border-hairline-border p-3.5">
              <div className="text-xs font-bold text-light-on-surface mb-2.5 flex items-center gap-1.5">
                <Layers size={14} className="text-light-primary" />
                <span>
                  {t('tenants.planLimitsSummary')} ({selectedPlan.name})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs text-light-on-surface-variant">
                <div className="flex items-center gap-1.5">
                  <CreditCard size={13} className="text-light-primary shrink-0" />
                  <span>
                    <strong className="text-light-on-surface">{t('plans.price')}:</strong>{' '}
                    {formatCurrency(selectedPlan.price, undefined, i18n.language)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Layers size={13} className="text-light-primary shrink-0" />
                  <span>
                    <strong className="text-light-on-surface">{t('tenants.moduleLimit')}:</strong>{' '}
                    {selectedPlan.moduleCount || 1}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <MapPin size={13} className="text-light-primary shrink-0" />
                  <span>
                    <strong className="text-light-on-surface">{t('tenants.branchLimit')}:</strong>{' '}
                    {selectedPlan.branchCount || 3}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Users size={13} className="text-light-primary shrink-0" />
                  <span>
                    <strong className="text-light-on-surface">{t('tenants.memberLimit')}:</strong>{' '}
                    {selectedPlan.memberCount || 10}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <HardDrive size={13} className="text-light-primary shrink-0" />
                  <span>
                    <strong className="text-light-on-surface">{t('tenants.uploadLimit')}:</strong>{' '}
                    {selectedPlan.maxUploadFileSizeMb || 25} MB
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Subscription Price */}
          <div>
            <label className="block text-xs font-bold text-light-on-surface mb-1.5">
              {t('tenants.subscriptionPrice')}
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant font-bold text-sm pointer-events-none">
                $
              </span>
              <input
                type="number"
                step="0.01"
                min={0}
                className="ui-input min-h-[42px] pl-8 font-bold tabular-nums"
                placeholder={selectedPlan ? String(selectedPlan.price || 0) : '0.00'}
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
              {t('tenants.subscriptionPriceHelp')}
            </p>
          </div>

          {/* Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-light-on-surface mb-1.5">
                {t('tenants.startDate')} <span className="text-light-error">*</span>
              </label>
              <input
                type="date"
                required
                className="ui-input min-h-[42px] font-semibold"
                value={formData.startDate}
                onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
              />
              <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
                {t('tenants.startDateHelp')}
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-light-on-surface mb-1.5">
                {t('tenants.endDate')} <span className="text-light-error">*</span>
              </label>
              <input
                type="date"
                required
                min={formData.startDate}
                className="ui-input min-h-[42px] font-semibold"
                value={formData.endDate}
                onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
              />
              <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
                {t('tenants.endDateHelp')}
              </p>
            </div>
          </div>

          {/* Limit Overrides */}
          <div
            className={`rounded-2xl border p-3.5 transition-colors ${
              formData.overrideLimits
                ? 'bg-stage-blue-bg border-stage-blue-border'
                : 'bg-slate-well border-hairline-border'
            }`}
          >
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-2.5 min-w-0">
                <Sliders size={16} className="text-light-primary shrink-0" />
                <div>
                  <div className="text-xs font-bold text-light-on-surface">
                    {t('tenants.limitOverridesTitle')}
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant">
                    {t('tenants.limitOverridesDesc')}
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                className="ui-checkbox shrink-0"
                checked={formData.overrideLimits}
                onChange={(e) =>
                  setFormData({ ...formData, overrideLimits: e.target.checked })
                }
              />
            </label>

            {formData.overrideLimits && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 pt-3 border-t border-hairline-border">
                <div>
                  <label className="block text-[11px] font-bold text-light-on-surface mb-1">
                    {t('tenants.overrideModuleCount')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    className="ui-input min-h-[40px]"
                    placeholder={selectedPlan ? String(selectedPlan.moduleCount || 1) : '1'}
                    value={formData.maxModules}
                    onChange={(e) =>
                      setFormData({ ...formData, maxModules: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-light-on-surface mb-1">
                    {t('tenants.overrideBranchCount')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    className="ui-input min-h-[40px]"
                    placeholder={selectedPlan ? String(selectedPlan.branchCount || 3) : '3'}
                    value={formData.maxBranches}
                    onChange={(e) =>
                      setFormData({ ...formData, maxBranches: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-light-on-surface mb-1">
                    {t('tenants.overrideMemberCount')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    className="ui-input min-h-[40px]"
                    placeholder={selectedPlan ? String(selectedPlan.memberCount || 10) : '10'}
                    value={formData.maxMembers}
                    onChange={(e) =>
                      setFormData({ ...formData, maxMembers: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-light-on-surface mb-1">
                    {t('tenants.overrideUploadSize')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    className="ui-input min-h-[40px]"
                    placeholder={
                      selectedPlan ? String(selectedPlan.maxUploadFileSizeMb || 25) : '25'
                    }
                    value={formData.maxUploadFileSizeMb}
                    onChange={(e) =>
                      setFormData({ ...formData, maxUploadFileSizeMb: e.target.value })
                    }
                  />
                </div>
              </div>
            )}
          </div>

          {/* Dynamic Module Selection */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label className="text-xs font-bold text-light-on-surface flex items-center gap-1.5">
                <Layers size={14} className="text-light-primary" />
                <span>{t('tenants.selectModulesTitle')}</span>
                <span className="text-light-error">*</span>
              </label>
              {selectedPlan && (
                <StageBadge
                  variant={
                    formData.modules.length ===
                    getEffectiveModuleLimit(
                      formData.planId,
                      formData.overrideLimits,
                      formData.maxModules
                    )
                      ? 'emerald'
                      : formData.modules.length >
                        getEffectiveModuleLimit(
                          formData.planId,
                          formData.overrideLimits,
                          formData.maxModules
                        )
                      ? 'rose'
                      : 'slate'
                  }
                  size="sm"
                >
                  {t('tenants.selectedModulesCount', {
                    count: formData.modules.length,
                    max: getEffectiveModuleLimit(
                      formData.planId,
                      formData.overrideLimits,
                      formData.maxModules
                    ),
                  })}
                </StageBadge>
              )}
            </div>

            {!formData.planId ? (
              <div className="rounded-xl bg-slate-well border border-dashed border-hairline-border p-4 text-center text-xs text-light-on-surface-variant">
                {t('tenants.selectPlanFirst')}
              </div>
            ) : systemModules.filter((m) => m.isEnabled).length === 0 ? (
              <AlertBanner variant="warning" message={t('tenants.noActiveModules')} />
            ) : (
              <div className="flex flex-col gap-2.5">
                {systemModules
                  .filter((mod) => mod.isEnabled)
                  .map((mod) => {
                    const isChecked = formData.modules.includes(mod.code);
                    const maxAllowed = getEffectiveModuleLimit(
                      formData.planId,
                      formData.overrideLimits,
                      formData.maxModules
                    );
                    const isLimitReached = !isChecked && formData.modules.length >= maxAllowed;

                    return (
                      <div
                        key={mod.id}
                        onClick={() => !isLimitReached && handleToggleModuleSelection(mod.code)}
                        className={`flex items-start gap-3 p-3 rounded-xl border transition-all ${
                          isChecked
                            ? 'border-light-primary bg-stage-blue-bg cursor-pointer'
                            : isLimitReached
                            ? 'border-hairline-border bg-slate-well opacity-60 cursor-not-allowed'
                            : 'border-hairline-border bg-pure-surface hover:border-light-primary/50 cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="ui-checkbox mt-0.5 shrink-0"
                          checked={isChecked}
                          disabled={isLimitReached}
                          onChange={() => {}}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-light-on-surface">
                                {mod.name}
                              </span>
                              <StageBadge variant="slate" mono size="sm">
                                {mod.code}
                              </StageBadge>
                            </div>
                            {isLimitReached && (
                              <span className="text-[11px] font-semibold text-light-on-surface-variant">
                                {t('tenants.limitReached')}
                              </span>
                            )}
                          </div>
                          {mod.description && (
                            <p className="text-xs text-light-on-surface-variant mt-1 mb-0">
                              {mod.description}
                            </p>
                          )}

                          {/* Contextual Clinic Specialization Selector */}
                          {mod.code === 'CLINIC' && isChecked && clinicTypes.length > 0 && (
                            <div
                              className="mt-2.5 p-3 rounded-xl bg-pure-surface border border-hairline-border"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <label className="text-xs font-bold text-light-on-surface">
                                  {t('clinicTypes.specializationLabel', 'Clinic Specialization Type')}
                                </label>
                                {(() => {
                                  const selectedCT = clinicTypes.find(
                                    (c) =>
                                      c.id ===
                                      (formData.clinicTypeId ||
                                        clinicTypes.find((x) => x.isDefault)?.id)
                                  );
                                  return selectedCT ? (
                                    <span className="text-[11px] font-semibold text-light-primary">
                                      {selectedCT.features?.length || 0} menus active
                                    </span>
                                  ) : null;
                                })()}
                              </div>
                              <select
                                className="ui-select min-h-[38px] text-xs mb-1.5"
                                value={
                                  formData.clinicTypeId ||
                                  clinicTypes.find((c) => c.isDefault)?.id ||
                                  ''
                                }
                                onChange={(e) =>
                                  setFormData({ ...formData, clinicTypeId: e.target.value })
                                }
                              >
                                {clinicTypes.map((ct) => (
                                  <option key={ct.id} value={ct.id}>
                                    {ct.name} {ct.isDefault ? '(Default)' : ''}
                                  </option>
                                ))}
                              </select>
                              {(() => {
                                const selectedCT = clinicTypes.find(
                                  (c) =>
                                    c.id ===
                                    (formData.clinicTypeId ||
                                      clinicTypes.find((x) => x.isDefault)?.id)
                                );
                                if (!selectedCT) return null;
                                return (
                                  <div className="text-[11px] text-light-on-surface-variant leading-relaxed">
                                    <span className="font-semibold text-light-on-surface">
                                      Included:{' '}
                                    </span>
                                    {(selectedCT.features || []).slice(0, 6).join(', ')}
                                    {(selectedCT.features || []).length > 6
                                      ? ` +${selectedCT.features.length - 6} more`
                                      : ''}
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Initial Tenant Admin */}
          <div className="rounded-2xl bg-slate-well border border-hairline-border p-4">
            <div className="text-xs font-bold text-light-on-surface mb-3 flex items-center gap-1.5">
              <User size={15} className="text-light-primary" />
              <span>{t('tenants.initialAdminTitle')}</span>
              <span className="text-light-error">*</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-bold text-light-on-surface mb-1">
                  {t('tenants.adminName')} <span className="text-light-error">*</span>
                </label>
                <input
                  type="text"
                  className="ui-input min-h-[42px]"
                  required
                  placeholder={t('tenants.adminNamePlaceholder')}
                  value={formData.adminName}
                  onChange={(e) => setFormData({ ...formData, adminName: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-light-on-surface mb-1">
                  {t('tenants.adminEmail')} <span className="text-light-error">*</span>
                </label>
                <input
                  type="email"
                  className="ui-input min-h-[42px]"
                  required
                  placeholder={t('tenants.adminEmailPlaceholder')}
                  value={formData.adminEmail}
                  onChange={(e) => setFormData({ ...formData, adminEmail: e.target.value })}
                />
              </div>
            </div>
          </div>

          {/* Setup Notice */}
          <AlertBanner variant="info" message={t('tenants.initialSetupNotice')} />
        </form>
      </ModalShell>

      {/* Edit Tenant Modal */}
      <ModalShell
        isOpen={Boolean(editingTenant)}
        onClose={() => !savingEdit && setEditingTenant(null)}
        disableClose={savingEdit}
        size="2xl"
        icon={<AppIcon name="edit" size={20} />}
        iconVariant="blue"
        title={
          editingTenant
            ? t('tenants.editModalTitle', { name: String(editingTenant.name || '') })
            : ''
        }
        subtitle={t('tenants.subtitle')}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditingTenant(null)}
              className="ui-btn-secondary min-h-[42px] px-4 text-sm font-semibold"
              disabled={savingEdit}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="edit-tenant-form"
              className="ui-btn-primary inline-flex items-center gap-2 min-h-[42px] px-5 text-sm font-semibold"
              disabled={savingEdit}
            >
              <Save size={15} />
              <span>{savingEdit ? t('tenants.saving') : t('tenants.saveChanges')}</span>
            </button>
          </>
        }
      >
        {editingTenant && (
          <form id="edit-tenant-form" onSubmit={handleUpdateTenant} className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-light-on-surface mb-1.5">
                  {t('tenants.name')}
                </label>
                <input
                  type="text"
                  className="ui-input min-h-[42px]"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-light-on-surface mb-1.5">
                  {t('tenants.status')}
                </label>
                <select
                  className="ui-select min-h-[42px]"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                >
                  <option value="ACTIVE">{t('common.statusActive')} (ACTIVE)</option>
                  <option value="SUSPENDED">
                    {t('tenants.statusSuspended', 'Suspended')} (SUSPENDED)
                  </option>
                  <option value="PENDING">
                    {t('tenants.statusPending', 'Pending')} (PENDING)
                  </option>
                </select>
              </div>
            </div>

            {/* Subscription Plan */}
            <div>
              <label className="block text-xs font-bold text-light-on-surface mb-1.5">
                {t('tenants.subscriptionPlan')}
              </label>
              <SearchableSelect
                options={[
                  { value: '', label: t('tenants.noPlanAssigned') },
                  ...plans
                    .filter((p) => p.isActive || p.id === editPlanId)
                    .map((p) => ({
                      value: p.id,
                      label: `${p.name} (${p.code})`,
                      sublabel: `${p.moduleCount || 1} Mod, ${p.branchCount || 3} Br, ${p.memberCount || 10} Mem · ${formatCurrency(p.price, undefined, i18n.language)} ${!p.isActive ? '(Inactive)' : ''}`,
                      badge: formatCurrency(p.price, undefined, i18n.language),
                    })),
                ]}
                value={editPlanId}
                onChange={(val) => handleEditPlanChange(val)}
                placeholder={t('tenants.selectPlan')}
              />
            </div>

            {/* Plan Limits Summary Box */}
            {selectedEditPlan && (
              <div className="rounded-2xl bg-slate-well border border-hairline-border p-3.5">
                <div className="text-xs font-bold text-light-on-surface mb-2.5 flex items-center gap-1.5">
                  <Layers size={14} className="text-light-primary" />
                  <span>
                    {t('tenants.planLimitsSummary')} ({selectedEditPlan.name})
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs text-light-on-surface-variant">
                  <div className="flex items-center gap-1.5">
                    <CreditCard size={13} className="text-light-primary shrink-0" />
                    <span>
                      <strong className="text-light-on-surface">{t('plans.price')}:</strong>{' '}
                      {formatCurrency(selectedEditPlan.price, undefined, i18n.language)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Layers size={13} className="text-light-primary shrink-0" />
                    <span>
                      <strong className="text-light-on-surface">{t('tenants.moduleLimit')}:</strong>{' '}
                      {selectedEditPlan.moduleCount || 1}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <MapPin size={13} className="text-light-primary shrink-0" />
                    <span>
                      <strong className="text-light-on-surface">{t('tenants.branchLimit')}:</strong>{' '}
                      {selectedEditPlan.branchCount || 3}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Users size={13} className="text-light-primary shrink-0" />
                    <span>
                      <strong className="text-light-on-surface">{t('tenants.memberLimit')}:</strong>{' '}
                      {selectedEditPlan.memberCount || 10}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <HardDrive size={13} className="text-light-primary shrink-0" />
                    <span>
                      <strong className="text-light-on-surface">{t('tenants.uploadLimit')}:</strong>{' '}
                      {selectedEditPlan.maxUploadFileSizeMb || 25} MB
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Subscription Price */}
            <div>
              <label className="block text-xs font-bold text-light-on-surface mb-1.5">
                {t('tenants.subscriptionPrice')}
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant font-bold text-sm pointer-events-none">
                  $
                </span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  className="ui-input min-h-[42px] pl-8 font-bold tabular-nums"
                  placeholder={
                    selectedEditPlan ? String(selectedEditPlan.price || 0) : '0.00'
                  }
                  value={editPrice}
                  onChange={(e) =>
                    setEditPrice(e.target.value === '' ? '' : parseFloat(e.target.value) || 0)
                  }
                />
              </div>
              <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
                {t('tenants.subscriptionPriceHelp')}
              </p>
            </div>

            {/* Edit Dates */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-light-on-surface mb-1.5">
                  {t('tenants.startDate')}
                </label>
                <input
                  type="date"
                  className="ui-input min-h-[42px] font-semibold"
                  value={editStartDate}
                  onChange={(e) => setEditStartDate(e.target.value)}
                />
                <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
                  {t('tenants.startDateHelp')}
                </p>
              </div>
              <div>
                <label className="block text-xs font-bold text-light-on-surface mb-1.5">
                  {t('tenants.endDate')}
                </label>
                <input
                  type="date"
                  min={editStartDate}
                  className="ui-input min-h-[42px] font-semibold"
                  value={editEndDate}
                  onChange={(e) => setEditEndDate(e.target.value)}
                />
                <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
                  {t('tenants.endDateHelp')}
                </p>
              </div>
            </div>

            {/* Limit Overrides */}
            <div
              className={`rounded-2xl border p-3.5 transition-colors ${
                editOverrideLimits
                  ? 'bg-stage-blue-bg border-stage-blue-border'
                  : 'bg-slate-well border-hairline-border'
              }`}
            >
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Sliders size={16} className="text-light-primary shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-light-on-surface">
                      {t('tenants.limitOverridesTitle')}
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant">
                      {t('tenants.limitOverridesDesc')}
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  className="ui-checkbox shrink-0"
                  checked={editOverrideLimits}
                  onChange={(e) => setEditOverrideLimits(e.target.checked)}
                />
              </label>

              {editOverrideLimits && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 pt-3 border-t border-hairline-border">
                  <div>
                    <label className="block text-[11px] font-bold text-light-on-surface mb-1">
                      {t('tenants.overrideModuleCount')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      className="ui-input min-h-[40px]"
                      placeholder={
                        selectedEditPlan ? String(selectedEditPlan.moduleCount || 1) : '1'
                      }
                      value={editMaxModules}
                      onChange={(e) => setEditMaxModules(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-light-on-surface mb-1">
                      {t('tenants.overrideBranchCount')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      className="ui-input min-h-[40px]"
                      placeholder={
                        selectedEditPlan ? String(selectedEditPlan.branchCount || 3) : '3'
                      }
                      value={editMaxBranches}
                      onChange={(e) => setEditMaxBranches(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-light-on-surface mb-1">
                      {t('tenants.overrideMemberCount')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      className="ui-input min-h-[40px]"
                      placeholder={
                        selectedEditPlan ? String(selectedEditPlan.memberCount || 10) : '10'
                      }
                      value={editMaxMembers}
                      onChange={(e) => setEditMaxMembers(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-light-on-surface mb-1">
                      {t('tenants.overrideUploadSize')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      className="ui-input min-h-[40px]"
                      placeholder={
                        selectedEditPlan
                          ? String(selectedEditPlan.maxUploadFileSizeMb || 25)
                          : '25'
                      }
                      value={editMaxUploadFileSizeMb}
                      onChange={(e) => setEditMaxUploadFileSizeMb(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Dynamic Modules Selection */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label className="text-xs font-bold text-light-on-surface flex items-center gap-1.5">
                  <Layers size={14} className="text-light-primary" />
                  <span>{t('tenants.enabledModulesTitle')}</span>
                </label>
                {selectedEditPlan && (
                  <StageBadge
                    variant={
                      editSelectedModules.length ===
                      getEffectiveModuleLimit(
                        editPlanId,
                        editOverrideLimits,
                        editMaxModules
                      )
                        ? 'emerald'
                        : editSelectedModules.length >
                          getEffectiveModuleLimit(
                            editPlanId,
                            editOverrideLimits,
                            editMaxModules
                          )
                        ? 'rose'
                        : 'slate'
                    }
                    size="sm"
                  >
                    {t('tenants.selectedModulesCount', {
                      count: editSelectedModules.length,
                      max: getEffectiveModuleLimit(
                        editPlanId,
                        editOverrideLimits,
                        editMaxModules
                      ),
                    })}
                  </StageBadge>
                )}
              </div>

              <div className="flex flex-col gap-2.5">
                {systemModules
                  .filter((mod) => mod.isEnabled || editSelectedModules.includes(mod.code))
                  .map((mod) => {
                    const isChecked = editSelectedModules.includes(mod.code);
                    const maxAllowed = getEffectiveModuleLimit(
                      editPlanId,
                      editOverrideLimits,
                      editMaxModules
                    );
                    const isLimitReached = !isChecked && editSelectedModules.length >= maxAllowed;

                    return (
                      <div
                        key={mod.id}
                        onClick={() =>
                          !isLimitReached && handleToggleEditModuleSelection(mod.code)
                        }
                        className={`flex items-start gap-3 p-3 rounded-xl border transition-all ${
                          isChecked
                            ? 'border-light-primary bg-stage-blue-bg cursor-pointer'
                            : isLimitReached
                            ? 'border-hairline-border bg-slate-well opacity-60 cursor-not-allowed'
                            : 'border-hairline-border bg-pure-surface hover:border-light-primary/50 cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="ui-checkbox mt-0.5 shrink-0"
                          checked={isChecked}
                          disabled={isLimitReached}
                          onChange={() => {}}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-light-on-surface">
                              {mod.name}
                            </span>
                            <StageBadge variant="slate" mono size="sm">
                              {mod.code}
                            </StageBadge>
                          </div>
                          {mod.description && (
                            <p className="text-xs text-light-on-surface-variant mt-1 mb-0">
                              {mod.description}
                            </p>
                          )}

                          {/* Contextual Clinic Specialization Selector */}
                          {mod.code === 'CLINIC' && isChecked && clinicTypes.length > 0 && (
                            <div
                              className="mt-2.5 p-3 rounded-xl bg-pure-surface border border-hairline-border"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <label className="text-xs font-bold text-light-on-surface">
                                  {t('clinicTypes.specializationLabel', 'Clinic Specialization Type')}
                                </label>
                                {(() => {
                                  const selectedCT = clinicTypes.find(
                                    (c) =>
                                      c.id ===
                                      (editClinicTypeId ||
                                        clinicTypes.find((x) => x.isDefault)?.id)
                                  );
                                  return selectedCT ? (
                                    <span className="text-[11px] font-semibold text-light-primary">
                                      {selectedCT.features?.length || 0} menus active
                                    </span>
                                  ) : null;
                                })()}
                              </div>
                              <select
                                className="ui-select min-h-[38px] text-xs mb-1.5"
                                value={
                                  editClinicTypeId ||
                                  clinicTypes.find((c) => c.isDefault)?.id ||
                                  ''
                                }
                                onChange={(e) => setEditClinicTypeId(e.target.value)}
                              >
                                {clinicTypes.map((ct) => (
                                  <option key={ct.id} value={ct.id}>
                                    {ct.name} {ct.isDefault ? '(Default)' : ''}
                                  </option>
                                ))}
                              </select>
                              {(() => {
                                const selectedCT = clinicTypes.find(
                                  (c) =>
                                    c.id ===
                                    (editClinicTypeId ||
                                      clinicTypes.find((x) => x.isDefault)?.id)
                                );
                                if (!selectedCT) return null;
                                return (
                                  <div className="text-[11px] text-light-on-surface-variant leading-relaxed">
                                    <span className="font-semibold text-light-on-surface">
                                      Included:{' '}
                                    </span>
                                    {(selectedCT.features || []).slice(0, 6).join(', ')}
                                    {(selectedCT.features || []).length > 6
                                      ? ` +${selectedCT.features.length - 6} more`
                                      : ''}
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </form>
        )}
      </ModalShell>

      {/* Delete Tenant Modal */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingTenant)}
        onClose={() => !deleting && setDeletingTenant(null)}
        onConfirm={handleDeleteTenant}
        title={t('tenants.deleteModalTitle')}
        entityName={
          deletingTenant ? `${deletingTenant.name} (${deletingTenant.slug})` : undefined
        }
        message={t('tenants.deleteModalConfirm', {
          name: String(deletingTenant?.name || ''),
          slug: String(deletingTenant?.slug || ''),
        })}
        warning={t('tenants.deleteModalWarning')}
        confirmText={t('tenants.confirmDelete')}
        loading={deleting}
      />
    </div>
  );
};
