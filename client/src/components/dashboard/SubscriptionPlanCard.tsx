import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SubscriptionSectionData } from '../../services/tenantDashboardService';
import { formatDate } from '../../core/utils/dateUtils';
import { AppIcon, BentoCard, IconWell, StageBadge } from '../ui';

interface SubscriptionPlanCardProps {
  data: SubscriptionSectionData;
}

export const SubscriptionPlanCard: React.FC<SubscriptionPlanCardProps> = ({ data }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { plan, quotas } = data;

  const getProgressBarClass = (pct: number) => {
    if (pct >= 90) return 'bg-light-error';
    if (pct >= 75) return 'bg-warning';
    return 'bg-light-primary';
  };

  const getLocalizedMemberRole = (role: string): string => {
    switch (role) {
      case 'Tenant Owner':
        return t('dashboard.tenantAdmin.subscription.roles.tenantOwner', 'Tenant Owner');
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
  };

  return (
    <BentoCard radius="xl" padding="md" className="space-y-5">
      {/* Top Row: Plan Identity, Renewal Date, and Enabled Modules */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-hairline-border">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shrink-0 shadow-bento">
            <AppIcon name="credit_card" size="lg" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-headline text-headline-md text-light-on-surface leading-tight truncate">
                {plan.name || t('dashboard.tenantAdmin.subscription.defaultPlanName')}
              </h2>
              <StageBadge
                variant={plan.status === 'ACTIVE' ? 'emerald' : 'amber'}
                bordered={false}
                size="sm"
                className="font-semibold uppercase tracking-wider"
              >
                {plan.status === 'ACTIVE'
                  ? t('dashboard.tenantAdmin.subscription.activeStatus')
                  : plan.status}
              </StageBadge>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              {t('dashboard.tenantAdmin.subscription.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {plan.endDate && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-hairline-border bg-slate-well font-body text-body-sm text-light-on-surface-variant">
              <AppIcon name="verified_user" size="sm" className="text-stage-emerald-text" />
              <span>
                {t('dashboard.tenantAdmin.subscription.renewalDate')}:{' '}
                <strong className="font-mono text-light-on-surface tabular-nums">
                  {formatDate(plan.endDate)}
                </strong>
              </span>
            </div>
          )}

          {quotas.modules.enabledList.map((modKey) => (
            <StageBadge
              key={modKey}
              variant={modKey === 'CLINIC' ? 'emerald' : 'blue'}
              size="md"
              className="font-semibold"
            >
              {modKey === 'LAB'
                ? t('common.moduleDentalLab')
                : modKey === 'CLINIC'
                ? t('common.moduleDentalClinic')
                : modKey}
            </StageBadge>
          ))}
        </div>
      </div>

      {/* 3-Column Resource Allocation Quotas */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        {/* Quota 1: Branches Allocation */}
        <article className="rounded-lg border border-hairline-border bg-slate-well p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <IconWell icon="apartment" variant="blue" size="md" />
              <div className="min-w-0">
                <div className="font-headline text-title-md text-light-on-surface leading-tight truncate">
                  {t('dashboard.tenantAdmin.subscription.branchesQuota')}
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant truncate">
                  {t('dashboard.tenantAdmin.subscription.branchesSubtitle')}
                </div>
              </div>
            </div>

            <div className="font-headline text-headline-md text-light-on-surface tabular-nums shrink-0">
              {quotas.branches.used}{' '}
              <span className="text-body-sm text-light-on-surface-variant font-normal">
                / {quotas.branches.allocated}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="w-full h-2 rounded-full bg-hairline-border overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${getProgressBarClass(
                  quotas.branches.percentage,
                )}`}
                style={{ width: `${Math.min(100, Math.max(0, quotas.branches.percentage))}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 font-body text-body-sm text-light-on-surface-variant tabular-nums">
              <span>
                {quotas.branches.percentage}% {t('dashboard.tenantAdmin.subscription.used')}
              </span>
              <span
                className={`font-semibold ${
                  quotas.branches.remaining === 0
                    ? 'text-stage-rose-text'
                    : 'text-light-on-surface'
                }`}
              >
                {quotas.branches.remaining} {t('dashboard.tenantAdmin.subscription.remaining')}
              </span>
            </div>
          </div>
        </article>

        {/* Quota 2: Team Members */}
        <article className="rounded-lg border border-hairline-border bg-slate-well p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <IconWell icon="group" variant="violet" size="md" />
              <div className="min-w-0">
                <div className="font-headline text-title-md text-light-on-surface leading-tight truncate">
                  {t('dashboard.tenantAdmin.subscription.membersQuota')}
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant truncate">
                  {t('dashboard.tenantAdmin.subscription.membersSubtitle')}
                </div>
              </div>
            </div>

            <div className="font-headline text-headline-md text-light-on-surface tabular-nums shrink-0">
              {quotas.members.used}{' '}
              <span className="text-body-sm text-light-on-surface-variant font-normal">
                / {quotas.members.allocated}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="w-full h-2 rounded-full bg-hairline-border overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${getProgressBarClass(
                  quotas.members.percentage,
                )}`}
                style={{ width: `${Math.min(100, Math.max(0, quotas.members.percentage))}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 font-body text-body-sm text-light-on-surface-variant tabular-nums">
              <span>
                {quotas.members.percentage}% {t('dashboard.tenantAdmin.subscription.used')}
              </span>
              <span
                className={`font-semibold ${
                  quotas.members.remaining === 0
                    ? 'text-stage-rose-text'
                    : 'text-light-on-surface'
                }`}
              >
                {quotas.members.remaining} {t('dashboard.tenantAdmin.subscription.remaining')}
              </span>
            </div>

            {(quotas.members.ownerAssignedRoles ?? 0) > 0 && (
              <div className="text-[11.5px] font-body text-light-on-surface-variant">
                {t('dashboard.tenantAdmin.subscription.uniqueUsersAndOwnerRoles', {
                  unique: quotas.members.uniqueUsers ?? quotas.members.used,
                  extra: quotas.members.ownerAssignedRoles,
                  defaultValue: `${quotas.members.uniqueUsers ?? quotas.members.used} unique user(s) • +${quotas.members.ownerAssignedRoles} Owner branch role(s)`,
                })}
              </div>
            )}

            {quotas.members.breakdown && quotas.members.breakdown.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {quotas.members.breakdown.map((item) => (
                  <span
                    key={item.role}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-surface border border-hairline-border font-label text-label-sm text-light-on-surface tabular-nums"
                  >
                    <strong className="text-light-primary">{item.count}</strong>
                    <span>{getLocalizedMemberRole(item.role)}</span>
                    {(item.ownerCount ?? 0) > 0 && (
                      <span className="text-[10px] font-semibold text-stage-violet-text">
                        ({t('dashboard.tenantAdmin.subscription.includesOwnerShort', {
                          count: item.ownerCount,
                          defaultValue: `${item.ownerCount} Owner`,
                        })})
                      </span>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>
        </article>

        {/* Quota 3: Enabled Modules & Quick Settings Link */}
        <article className="rounded-lg border border-hairline-border bg-slate-well p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <IconWell icon="layers" variant="amber" size="md" />
              <div className="min-w-0">
                <div className="font-headline text-title-md text-light-on-surface leading-tight truncate">
                  {t('dashboard.tenantAdmin.subscription.modulesQuota')}
                </div>
                <div className="font-body text-body-sm text-light-on-surface-variant truncate">
                  {t('dashboard.tenantAdmin.subscription.modulesSubtitle')}
                </div>
              </div>
            </div>

            <div className="font-headline text-headline-md text-light-on-surface tabular-nums shrink-0">
              {quotas.modules.used}{' '}
              <span className="text-body-sm text-light-on-surface-variant font-normal">
                / {quotas.modules.allocated}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-hairline-border">
            <span className="font-body text-body-sm text-light-on-surface-variant">
              {t('dashboard.tenantAdmin.subscription.manageBranchesHint')}
            </span>
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="inline-flex items-center gap-1 min-h-[34px] px-3 py-1.5 rounded-md bg-light-surface border border-hairline-border text-light-primary font-label text-label-md font-semibold hover:bg-light-primary-container transition-colors shrink-0"
            >
              <span>{t('dashboard.tenantAdmin.subscription.manageSettingsBtn')}</span>
              <AppIcon name="arrow_forward" size="xs" />
            </button>
          </div>
        </article>
      </div>
    </BentoCard>
  );
};
