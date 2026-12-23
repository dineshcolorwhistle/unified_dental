import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useModule } from '../../core/context/ModuleContext';
import { useToast } from '../../core/context/ToastContext';
import api from '../../services/api';
import {
  tenantDashboardService,
  TenantAdminDashboardResponse,
  LabModuleSectionData,
} from '../../services/tenantDashboardService';
import { SubscriptionPlanCard } from '../../components/dashboard/SubscriptionPlanCard';
import { TenantAdminLabSection } from '../../components/dashboard/TenantAdminLabSection';
import { ClinicComingSoonView } from '../../components/clinic/ClinicComingSoonView';
import { Pagination } from '../../components/common/Pagination';
import {
  AppIcon,
  BentoCard,
  EmptyState,
  IconWell,
  PageHeader,
  StageBadge,
} from '../../components/ui';

export const TenantAdminDashboard: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { activeModuleMode } = useModule();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<TenantAdminDashboardResponse | null>(null);
  const [branches, setBranches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Rule 11 Pagination state for Branch Operations Matrix
  const [branchPage, setBranchPage] = useState(1);
  const [branchPageSize, setBranchPageSize] = useState(10);

  const fetchDashboard = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const [dashRes, branchesRes] = await Promise.allSettled([
          tenantDashboardService.getDashboard(activeModuleMode),
          api.get('/branches', {
            params: {
              moduleKey: activeModuleMode !== 'PLATFORM' ? activeModuleMode : undefined,
            },
          }),
        ]);

        if (dashRes.status === 'fulfilled') {
          setData(dashRes.value);
        } else {
          throw dashRes.reason;
        }

        if (branchesRes.status === 'fulfilled') {
          const list = Array.isArray(branchesRes.value.data) ? branchesRes.value.data : [];
          setBranches(list);
        }
      } catch (err: any) {
        console.error('Failed to load tenant admin dashboard:', err);
        if (!silent) {
          toast.error(err?.response?.data?.message || t('dashboard.tenantAdmin.loadFailed'));
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeModuleMode, toast, t],
  );

  useEffect(() => {
    fetchDashboard(false);
  }, [fetchDashboard]);

  const activeBranchesCount = useMemo(
    () => branches.filter((b) => b.status === 'ACTIVE').length,
    [branches],
  );

  const moduleBranchRolesTotal = useMemo(
    () =>
      branches.reduce(
        (sum, b) => sum + (b?.staffBreakdown?.total ?? b?._count?.userBranches ?? 0),
        0,
      ),
    [branches],
  );

  const getLocalizedBranchRole = useCallback(
    (role: string): string => {
      switch (role) {
        case 'Lab Admin':
          return t('dashboard.tenantAdmin.subscription.roles.labAdmin', 'Lab Admin');
        case 'Technician':
          return t('dashboard.tenantAdmin.subscription.roles.technician', 'Technician');
        case 'Clinic Admin':
          return t('dashboard.tenantAdmin.subscription.roles.clinicAdmin', 'Clinic Admin');
        case 'Doctor':
          return t('dashboard.tenantAdmin.subscription.roles.doctor', 'Doctor');
        case 'Staff':
          return t('dashboard.tenantAdmin.subscription.roles.staff', 'Staff');
        default:
          return role;
      }
    },
    [t],
  );

  const totalBranchPages = Math.max(1, Math.ceil(branches.length / branchPageSize));
  const paginatedBranches = useMemo(() => {
    const start = (branchPage - 1) * branchPageSize;
    return branches.slice(start, start + branchPageSize);
  }, [branches, branchPage, branchPageSize]);

  useEffect(() => {
    if (branchPage > totalBranchPages) setBranchPage(1);
  }, [branchPage, totalBranchPages]);

  const formatBranchModules = (branch: any): string => {
    const key = (branch?.moduleKey || branch?.settings?.moduleKey || '').toUpperCase();
    if (key === 'LAB') return t('common.moduleDentalLab');
    if (key === 'CLINIC') return t('common.moduleDentalClinic');
    if (key === 'BOTH') {
      return `${t('common.moduleDentalClinic')}, ${t('common.moduleDentalLab')}`;
    }
    const enabledMods = data?.subscription?.quotas?.modules?.enabledList || [];
    if (enabledMods.length > 0) {
      return enabledMods
        .map((m) =>
          m === 'LAB'
            ? t('common.moduleDentalLab')
            : m === 'CLINIC'
            ? t('common.moduleDentalClinic')
            : m,
        )
        .join(', ');
    }
    return '—';
  };

  if (loading && !data) {
    return (
      <div className="min-h-[340px] flex items-center justify-center gap-3 text-light-on-surface-variant font-body text-body-md">
        <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
        <span>{t('common.loading')}</span>
      </div>
    );
  }

  const isLabMode = activeModuleMode === 'LAB';
  const isClinicMode = activeModuleMode === 'CLINIC';

  return (
    <div className="flex flex-col gap-4 w-full pb-4">
      <PageHeader
        title={t('dashboard.tenantAdmin.welcomeTitle', {
          name: user?.name || 'Administrator',
        })}
        subtitle={t('dashboard.tenantAdmin.pageSubtitle')}
        leadingIcon={<IconWell icon="corporate_fare" variant="blue" size="lg" />}
        badge={{
          label: t('dashboard.tenantAdmin.orgScopeBadge'),
          variant: 'blue',
          showDot: true,
        }}
        actions={
          <button
            type="button"
            onClick={() => navigate('/branches')}
            className="ui-btn-primary"
          >
            <AppIcon name="apartment" size="md" />
            <span>{t('dashboard.tenantAdmin.branchesBtn')}</span>
          </button>
        }
        onRefresh={() => fetchDashboard(true)}
        refreshing={refreshing}
      />

      {/* Row 1: Unified Subscription & Quota Bento Banner */}
      {data?.subscription && <SubscriptionPlanCard data={data.subscription} />}

      {/* Row 2: Branch & Module Operations Matrix */}
      <BentoCard padding="none" className="overflow-hidden">
        <div className="px-5 pt-5 pb-4 flex flex-wrap items-center justify-between gap-3 border-b border-hairline-border">
          <div className="flex items-center gap-3 min-w-0">
            <IconWell
              icon={isLabMode ? 'biotech' : 'stethoscope'}
              variant="blue"
              size="md"
            />
            <div className="min-w-0">
              <h2 className="font-headline text-headline-md text-light-on-surface leading-tight">
                {isLabMode
                  ? t('dashboard.tenantAdmin.labOverviewTitle')
                  : t('dashboard.tenantAdmin.clinicOverviewTitle')}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                {isLabMode
                  ? t('dashboard.tenantAdmin.labOverviewSubtitle')
                  : t('dashboard.tenantAdmin.clinicOverviewSubtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StageBadge variant="slate" mono bordered={false} size="md">
              {t('dashboard.tenantAdmin.branchRolesCountPill', {
                count: moduleBranchRolesTotal,
                defaultValue: `${moduleBranchRolesTotal} Branch Roles`,
              })}
            </StageBadge>
            <StageBadge variant="blue" mono bordered={false} size="md">
              {t('dashboard.tenantAdmin.activeBranchesCountPill', {
                count: activeBranchesCount,
              })}
            </StageBadge>
          </div>
        </div>

        {(data?.subscription?.quotas?.members?.ownerAssignedRoles ?? 0) > 0 && (
          <div className="px-5 py-2.5 bg-slate-well/60 border-b border-hairline-border flex flex-wrap items-center justify-between gap-2 text-body-sm text-light-on-surface-variant">
            <span>
              {t('dashboard.tenantAdmin.reconciliationNote', {
                total: data?.subscription?.quotas?.members?.used ?? 0,
                unique: data?.subscription?.quotas?.members?.uniqueUsers ?? 1,
                ownerRoles: data?.subscription?.quotas?.members?.ownerAssignedRoles ?? 0,
                defaultValue: `Total Tenant Members (${data?.subscription?.quotas?.members?.used ?? 0}) includes ${data?.subscription?.quotas?.members?.uniqueUsers ?? 1} unique account(s) plus ${data?.subscription?.quotas?.members?.ownerAssignedRoles ?? 0} Owner branch role(s).`,
              })}
            </span>
          </div>
        )}

        {branches.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon="apartment"
              title={t('branches.noBranches')}
              description={t('branches.noBranchesDesc')}
            />
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-hairline-border bg-bento-input/60">
                    <th className="py-3 px-5 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                      {t('dashboard.tenantAdmin.colBranchName')}
                    </th>
                    <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                      {t('dashboard.tenantAdmin.colCode')}
                    </th>
                    <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                      {t('dashboard.tenantAdmin.colModules')}
                    </th>
                    <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                      {t('dashboard.tenantAdmin.colStaff')}
                    </th>
                    <th className="py-3 px-5 text-right font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                      {t('dashboard.tenantAdmin.colStatus')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border font-body text-body-md">
                  {paginatedBranches.map((branch) => {
                    const staffCount =
                      branch?.staffBreakdown?.total ?? branch?._count?.userBranches ?? 0;
                    const roleDetails: Array<{ role: string; count: number; ownerCount?: number }> =
                      branch?.staffBreakdown?.details || [];
                    const ownerRolesInBranch = branch?.staffBreakdown?.ownerRolesCount ?? 0;

                    return (
                      <tr
                        key={branch.id}
                        onClick={() => navigate('/branches')}
                        className="cursor-pointer hover:bg-slate-well/60 transition-colors"
                      >
                        <td className="py-3.5 px-5 font-medium text-light-on-surface">
                          <span>{branch.name}</span>
                          {branch.isDefault && (
                            <span className="ml-2 px-2 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-[10px] font-semibold">
                              {t('branches.defaultBadge')}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 font-mono text-mono-md text-light-on-surface-variant">
                          {branch.code || '—'}
                        </td>
                        <td className="py-3.5 px-3 text-light-on-surface-variant">
                          {formatBranchModules(branch)}
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StageBadge variant={staffCount > 0 ? 'blue' : 'slate'} size="sm" mono>
                              {staffCount} {t('branches.staff', { defaultValue: 'staff' })}
                            </StageBadge>
                            {roleDetails.map((item) => (
                              <span
                                key={item.role}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stage-blue-bg border border-stage-blue-border text-stage-blue-text font-label text-label-sm font-medium whitespace-nowrap"
                              >
                                <strong>{item.count}</strong> {getLocalizedBranchRole(item.role)}
                              </span>
                            ))}
                            {ownerRolesInBranch > 0 && (
                              <StageBadge variant="violet" size="sm">
                                {t('dashboard.tenantAdmin.includesOwnerBadge', {
                                  count: ownerRolesInBranch,
                                  defaultValue: `${ownerRolesInBranch} Owner`,
                                })}
                              </StageBadge>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <StageBadge
                            variant={branch.status === 'ACTIVE' ? 'emerald' : 'rose'}
                            bordered={false}
                            showDot
                            size="sm"
                            className="font-semibold"
                          >
                            {branch.status === 'ACTIVE'
                              ? t('dashboard.tenantAdmin.operationalStatus')
                              : branch.status}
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
              {paginatedBranches.map((branch) => {
                const staffCount =
                  branch?.staffBreakdown?.total ?? branch?._count?.userBranches ?? 0;
                const roleDetails: Array<{ role: string; count: number; ownerCount?: number }> =
                  branch?.staffBreakdown?.details || [];
                const ownerRolesInBranch = branch?.staffBreakdown?.ownerRolesCount ?? 0;

                return (
                  <div
                    key={branch.id}
                    onClick={() => navigate('/branches')}
                    className="p-4 space-y-2.5 cursor-pointer active:bg-slate-well"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-light-on-surface truncate">
                          {branch.name}
                        </div>
                        <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                          {branch.code || '—'}
                        </div>
                      </div>
                      <StageBadge
                        variant={branch.status === 'ACTIVE' ? 'emerald' : 'rose'}
                        bordered={false}
                        showDot
                        size="sm"
                        className="shrink-0 font-semibold"
                      >
                        {branch.status === 'ACTIVE'
                          ? t('dashboard.tenantAdmin.operationalStatus')
                          : branch.status}
                      </StageBadge>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-body-sm text-light-on-surface-variant">
                      <span>{formatBranchModules(branch)}</span>
                      <span className="font-mono text-label-sm font-semibold text-light-on-surface tabular-nums">
                        {t('dashboard.tenantAdmin.colStaff')}: {staffCount}
                      </span>
                    </div>

                    {roleDetails.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {roleDetails.map((item) => (
                          <span
                            key={item.role}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stage-blue-bg border border-stage-blue-border text-stage-blue-text font-label text-label-sm font-medium"
                          >
                            <strong>{item.count}</strong> {getLocalizedBranchRole(item.role)}
                          </span>
                        ))}
                        {ownerRolesInBranch > 0 && (
                          <StageBadge variant="violet" size="sm">
                            {t('dashboard.tenantAdmin.includesOwnerBadge', {
                              count: ownerRolesInBranch,
                              defaultValue: `${ownerRolesInBranch} Owner`,
                            })}
                          </StageBadge>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <Pagination
              currentPage={branchPage}
              totalPages={totalBranchPages}
              totalItems={branches.length}
              pageSize={branchPageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              onPageChange={(p) => setBranchPage(p)}
              onPageSizeChange={(sz) => {
                setBranchPageSize(sz);
                setBranchPage(1);
              }}
            />
          </>
        )}
      </BentoCard>

      {/* Row 3: Dynamic Module KPI & Status Section */}
      {isLabMode && data?.module && (
        <TenantAdminLabSection data={data.module as LabModuleSectionData} />
      )}

      {isClinicMode && <ClinicComingSoonView compact />}
    </div>
  );
};
