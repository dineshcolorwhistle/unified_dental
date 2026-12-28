import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../core/context/AuthContext';
import { useModule } from '../core/context/ModuleContext';
import api from '../services/api';
import { supportService } from '../services/supportService';
import { TechnicianDashboardPage } from './lab/TechnicianDashboardPage';
import { LabAdminDashboard } from './lab/LabAdminDashboard';
import { TenantAdminDashboard } from './tenant/TenantAdminDashboard';
import { ClinicAdminDashboard } from './clinic/ClinicAdminDashboard';
import { ClinicDoctorDashboard } from './clinic/ClinicDoctorDashboard';
import { ClinicComingSoonView } from '../components/clinic/ClinicComingSoonView';
import { Pagination } from '../components/common/Pagination';
import {
  AppIcon,
  BentoCard,
  CountSummaryPill,
  EmptyState,
  IconWell,
  PageHeader,
  StageBadge,
  type StageVariant,
} from '../components/ui';

const SuperAdminDashboardView: React.FC = () => {
  const { user } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [tenants, setTenants] = useState<any[]>([]);
  const [plansCount, setPlansCount] = useState<number>(0);
  const [qrNewCount, setQrNewCount] = useState<number>(0);
  const [supportOpenCount, setSupportOpenCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Rule 11 Pagination state for Active Tenant Organizations table
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const loadDashboardData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);

    try {
      const [tenantsRes, plansRes, qrRes, supportRes] = await Promise.allSettled([
        api.get('/tenants'),
        api.get('/plans'),
        api.get('/platform/qr-inquiries', { params: { page: 1, limit: 1, status: 'NEW' } }),
        supportService.getMetrics(),
      ]);

      if (tenantsRes.status === 'fulfilled') {
        const raw = tenantsRes.value.data;
        const list = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
        setTenants(list);
      }

      if (plansRes.status === 'fulfilled') {
        const rawPlans = plansRes.value.data;
        const planList = Array.isArray(rawPlans)
          ? rawPlans
          : Array.isArray(rawPlans?.items)
          ? rawPlans.items
          : [];
        setPlansCount(planList.filter((p: any) => p.isActive !== false).length || planList.length);
      }

      if (qrRes.status === 'fulfilled') {
        const rawQr = qrRes.value.data;
        const meta = (qrRes.value as any).meta || rawQr?.meta || {};
        const totalQr =
          meta.total !== undefined
            ? Number(meta.total)
            : rawQr?.total !== undefined
            ? Number(rawQr.total)
            : Array.isArray(rawQr?.data)
            ? rawQr.data.length
            : Array.isArray(rawQr)
            ? rawQr.length
            : 0;
        setQrNewCount(totalQr);
      }

      if (supportRes.status === 'fulfilled') {
        const m = supportRes.value;
        setSupportOpenCount((m?.createdCount || 0) + (m?.inProgressCount || 0));
      }
    } catch (e) {
      console.error('Failed to load platform dashboard stats:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData(false);
  }, [loadDashboardData]);

  const activeTenantsCount = useMemo(
    () => tenants.filter((item) => item.status === 'ACTIVE').length,
    [tenants],
  );
  const trialTenantsCount = useMemo(
    () => tenants.filter((item) => item.status === 'TRIAL').length,
    [tenants],
  );
  const activePct =
    tenants.length > 0 ? Math.round((activeTenantsCount / tenants.length) * 100) : 0;

  const totalPages = Math.max(1, Math.ceil(tenants.length / pageSize));
  const paginatedTenants = useMemo(() => {
    const start = (page - 1) * pageSize;
    return tenants.slice(start, start + pageSize);
  }, [tenants, page, pageSize]);

  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [page, totalPages]);

  const getPlanVariant = (planName?: string): StageVariant => {
    const normalized = (planName || '').toLowerCase();
    if (normalized.includes('enterprise')) return 'violet';
    if (normalized.includes('pro')) return 'blue';
    return 'slate';
  };

  const getStatusVariant = (status?: string): StageVariant => {
    switch (status) {
      case 'ACTIVE':
        return 'emerald';
      case 'TRIAL':
        return 'amber';
      case 'SUSPENDED':
      case 'INACTIVE':
        return 'rose';
      default:
        return 'slate';
    }
  };

  const formatModulesList = (item: any): string => {
    const enabled = (item?.modules || []).filter((m: any) => m.isEnabled);
    if (enabled.length === 0) return '—';
    return enabled
      .map((m: any) => {
        if (m.moduleKey === 'CLINIC') return t('common.moduleDentalClinic');
        if (m.moduleKey === 'LAB') return t('common.moduleDentalLab');
        return m.moduleKey;
      })
      .join(', ');
  };

  return (
    <div className="flex flex-col gap-4 w-full pb-4">
      <PageHeader
        title={t('dashboard.welcomeTitle', { name: user?.name || 'Administrator' })}
        subtitle={t('dashboard.superAdminSubtitle')}
        leadingIcon={<IconWell icon="space_dashboard" variant="blue" size="lg" />}
        badge={{
          label: t('dashboard.superAdmin.platformAdminBadge'),
          variant: 'blue',
          showDot: true,
        }}
        actions={
          <button
            type="button"
            onClick={() => navigate('/tenants')}
            className="ui-btn-primary"
          >
            <AppIcon name="corporate_fare" size="md" />
            <span>{t('dashboard.superAdmin.manageTenants')}</span>
          </button>
        }
        onRefresh={() => loadDashboardData(true)}
        refreshing={refreshing}
      />

      {/* Asymmetric 12-Column Platform Grid */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Main Column (8 cols): 3 KPI Cards + Tenant Organizations Directory */}
        <div className="lg:col-span-8 space-y-4 min-w-0">
          {/* 3-Column Platform KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <article className="bg-light-surface rounded-lg border border-hairline-border p-3.5 sm:p-4 shadow-bento space-y-1.5 transition-colors hover:border-stage-emerald-border">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  {t('dashboard.totalTenants')}
                </span>
                <IconWell icon="apartment" variant="emerald" size="sm" iconSize="sm" />
              </div>
              <div className="font-display text-headline-lg sm:text-display-lg text-light-on-surface tabular-nums leading-tight">
                {loading ? '—' : tenants.length}
              </div>
              <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                {t('dashboard.superAdmin.activeVsTrial', {
                  active: activeTenantsCount,
                  trial: trialTenantsCount,
                })}
              </div>
            </article>

            <article className="bg-light-surface rounded-lg border border-hairline-border p-3.5 sm:p-4 shadow-bento space-y-1.5 transition-colors hover:border-stage-blue-border">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  {t('dashboard.activeTenants')}
                </span>
                <IconWell icon="check_circle" variant="blue" size="sm" iconSize="sm" />
              </div>
              <div className="font-display text-headline-lg sm:text-display-lg text-light-on-surface tabular-nums leading-tight">
                {loading ? '—' : activeTenantsCount}
              </div>
              <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                {t('dashboard.superAdmin.activePercentage', { pct: activePct })}
              </div>
            </article>

            <article className="bg-light-surface rounded-lg border border-hairline-border p-3.5 sm:p-4 shadow-bento space-y-1.5 transition-colors hover:border-stage-amber-border">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                  {t('dashboard.platformRole')}
                </span>
                <IconWell icon="verified_user" variant="amber" size="sm" iconSize="sm" />
              </div>
              <div className="font-headline text-title-md text-light-on-surface pt-0.5 leading-snug">
                {t('dashboard.platformSuperAdmin')}
              </div>
              <div className="font-body text-body-sm text-light-on-surface-variant">
                {t('nav.globalScope')} • {t('dashboard.superAdmin.platformAccessLabel')}
              </div>
            </article>
          </div>

          {/* Active Tenant Organizations Card */}
          <BentoCard padding="none" className="overflow-hidden">
            <div className="px-5 pt-4 pb-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-hairline-border">
              <div className="flex items-center gap-2.5 min-w-0">
                <IconWell icon="corporate_fare" variant="blue" size="md" />
                <div className="min-w-0">
                  <h2 className="font-headline text-headline-md text-light-on-surface leading-tight">
                    {t('dashboard.superAdmin.activeOrgsTitle')}
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                    {t('dashboard.superAdmin.activeOrgsSubtitle')}
                  </p>
                </div>
              </div>

              <CountSummaryPill
                icon="apartment"
                label={t('tenants.totalOrganizations')}
                count={tenants.length}
              />
            </div>

            {loading ? (
              <div className="py-12 px-4 flex flex-col items-center justify-center gap-2.5 text-light-on-surface-variant">
                <AppIcon
                  name="progress_activity"
                  size="xl"
                  className="animate-spin text-light-primary"
                />
                <span className="font-body text-body-sm">{t('common.loading')}</span>
              </div>
            ) : tenants.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon="corporate_fare"
                  title={t('dashboard.superAdmin.noTenantsTitle')}
                  description={t('dashboard.superAdmin.noTenantsDesc')}
                />
              </div>
            ) : (
              <>
                {/* Desktop Table View */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-hairline-border bg-bento-input/60">
                        <th className="py-3 px-5 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.superAdmin.colOrganization')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.superAdmin.colPlan')}
                        </th>
                        <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.superAdmin.colModules')}
                        </th>
                        <th className="py-3 px-3 text-center font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.superAdmin.colBranches')}
                        </th>
                        <th className="py-3 px-5 text-right font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                          {t('dashboard.superAdmin.colStatus')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline-border font-body text-body-md">
                      {paginatedTenants.map((tenant) => {
                        const branchCount =
                          tenant?._count?.branches ??
                          (Array.isArray(tenant?.branches) ? tenant.branches.length : 0);
                        const branchMax =
                          tenant?.maxBranches ?? tenant?.plan?.branchCount ?? tenant?.plan?.maxBranches ?? '∞';
                        const planName =
                          tenant?.plan?.name || t('dashboard.superAdmin.customPlan');

                        return (
                          <tr
                            key={tenant.id}
                            onClick={() => navigate('/tenants')}
                            className="cursor-pointer hover:bg-slate-well/60 transition-colors"
                          >
                            <td className="py-3.5 px-5">
                              <div className="font-medium text-light-on-surface">
                                {tenant.name}
                              </div>
                              {tenant.slug && (
                                <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                                  {tenant.slug}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-3">
                              <StageBadge
                                variant={getPlanVariant(planName)}
                                bordered={false}
                                size="sm"
                                className="font-semibold"
                              >
                                {planName}
                              </StageBadge>
                            </td>
                            <td className="py-3.5 px-3 text-light-on-surface-variant">
                              {formatModulesList(tenant)}
                            </td>
                            <td className="py-3.5 px-3 text-center font-mono text-mono-md text-light-on-surface tabular-nums">
                              {branchCount} / {branchMax}
                            </td>
                            <td className="py-3.5 px-5 text-right">
                              <StageBadge
                                variant={getStatusVariant(tenant.status)}
                                showDot
                                bordered={false}
                                size="sm"
                                className="font-semibold"
                              >
                                {tenant.status || 'ACTIVE'}
                              </StageBadge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked Card View (< md) */}
                <div className="md:hidden divide-y divide-hairline-border">
                  {paginatedTenants.map((tenant) => {
                    const branchCount =
                      tenant?._count?.branches ??
                      (Array.isArray(tenant?.branches) ? tenant.branches.length : 0);
                    const branchMax =
                      tenant?.maxBranches ?? tenant?.plan?.branchCount ?? tenant?.plan?.maxBranches ?? '∞';
                    const planName =
                      tenant?.plan?.name || t('dashboard.superAdmin.customPlan');

                    return (
                      <div
                        key={tenant.id}
                        onClick={() => navigate('/tenants')}
                        className="p-4 space-y-2.5 active:bg-slate-well cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-medium text-light-on-surface truncate">
                              {tenant.name}
                            </div>
                            {tenant.slug && (
                              <div className="font-mono text-label-sm text-light-on-surface-variant">
                                {tenant.slug}
                              </div>
                            )}
                          </div>
                          <StageBadge
                            variant={getStatusVariant(tenant.status)}
                            showDot
                            bordered={false}
                            size="sm"
                            className="font-semibold shrink-0"
                          >
                            {tenant.status || 'ACTIVE'}
                          </StageBadge>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm text-light-on-surface-variant">
                          <StageBadge
                            variant={getPlanVariant(planName)}
                            bordered={false}
                            size="sm"
                            className="font-semibold"
                          >
                            {planName}
                          </StageBadge>
                          <span className="font-mono text-label-sm tabular-nums text-light-on-surface">
                            {t('dashboard.superAdmin.colBranches')}: {branchCount} / {branchMax}
                          </span>
                        </div>

                        <div className="font-body text-body-sm text-light-on-surface-variant">
                          {formatModulesList(tenant)}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <Pagination
                  currentPage={page}
                  totalPages={totalPages}
                  totalItems={tenants.length}
                  pageSize={pageSize}
                  pageSizeOptions={[10, 25, 50, 100]}
                  onPageChange={(p) => setPage(p)}
                  onPageSizeChange={(sz) => {
                    setPageSize(sz);
                    setPage(1);
                  }}
                />
              </>
            )}
          </BentoCard>
        </div>

        {/* Right Platform Queues Rail (4 cols) */}
        <BentoCard padding="md" className="lg:col-span-4 space-y-4">
          <div className="flex items-center gap-2.5">
            <IconWell icon="hub" variant="violet" size="md" />
            <h2 className="font-headline text-headline-md text-light-on-surface">
              {t('dashboard.superAdmin.platformQueuesTitle')}
            </h2>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => navigate('/qr-inquiries')}
              className="w-full text-left rounded-md border border-hairline-border bg-slate-well p-3.5 flex items-center justify-between gap-3 hover:border-light-primary/40 hover:bg-light-primary-container/20 transition-colors min-h-[64px]"
            >
              <div className="min-w-0">
                <div className="font-label text-label-lg font-semibold text-light-on-surface">
                  {t('nav.qrInquiries')}
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant">
                  {t('dashboard.superAdmin.qrInquiriesDesc')}
                </div>
              </div>
              <StageBadge variant="amber" mono bordered={false} size="md" className="shrink-0 font-semibold">
                {qrNewCount}
              </StageBadge>
            </button>

            <button
              type="button"
              onClick={() => navigate('/support-portal')}
              className="w-full text-left rounded-md border border-hairline-border bg-slate-well p-3.5 flex items-center justify-between gap-3 hover:border-light-primary/40 hover:bg-light-primary-container/20 transition-colors min-h-[64px]"
            >
              <div className="min-w-0">
                <div className="font-label text-label-lg font-semibold text-light-on-surface">
                  {t('nav.supportPortal')}
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant">
                  {t('dashboard.superAdmin.supportPortalDesc')}
                </div>
              </div>
              <StageBadge variant="blue" mono bordered={false} size="md" className="shrink-0 font-semibold">
                {supportOpenCount}
              </StageBadge>
            </button>

            <button
              type="button"
              onClick={() => navigate('/plans')}
              className="w-full text-left rounded-md border border-hairline-border bg-slate-well p-3.5 flex items-center justify-between gap-3 hover:border-light-primary/40 hover:bg-light-primary-container/20 transition-colors min-h-[64px]"
            >
              <div className="min-w-0">
                <div className="font-label text-label-lg font-semibold text-light-on-surface">
                  {t('nav.subscriptionPlans')}
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant">
                  {t('dashboard.superAdmin.plansDesc')}
                </div>
              </div>
              <StageBadge variant="emerald" mono bordered={false} size="md" className="shrink-0 font-semibold">
                {plansCount}
              </StageBadge>
            </button>

            <button
              type="button"
              onClick={() => navigate('/onboarding')}
              className="w-full text-left rounded-md border border-hairline-border bg-slate-well p-3.5 flex items-center justify-between gap-3 hover:border-light-primary/40 hover:bg-light-primary-container/20 transition-colors min-h-[64px]"
            >
              <div className="min-w-0">
                <div className="font-label text-label-lg font-semibold text-light-on-surface">
                  {t('nav.onboardingGuide')}
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant">
                  {t('dashboard.superAdmin.onboardingDesc')}
                </div>
              </div>
              <AppIcon name="arrow_forward" size="md" className="text-light-primary shrink-0" />
            </button>
          </div>
        </BentoCard>
      </section>
    </div>
  );
};

export const DashboardPage: React.FC = () => {
  const { user, isLabTechnician, isTenantAdmin, isClinicAdmin, isClinicDoctor } = useAuth();
  const { activeModuleMode } = useModule();

  if (isLabTechnician) {
    return <TechnicianDashboardPage />;
  }

  const isTenantContext = Boolean(user?.activeTenant);

  if (isTenantContext && isTenantAdmin) {
    return <TenantAdminDashboard />;
  }

  const isLabMode = activeModuleMode === 'LAB';
  const isClinicMode = activeModuleMode === 'CLINIC';

  if (isTenantContext && isLabMode) {
    return <LabAdminDashboard />;
  }

  if (isTenantContext && isClinicMode) {
    if (isClinicAdmin) return <ClinicAdminDashboard />;
    if (isClinicDoctor) return <ClinicDoctorDashboard />;
    return <ClinicComingSoonView />;
  }

  return <SuperAdminDashboardView />;
};
