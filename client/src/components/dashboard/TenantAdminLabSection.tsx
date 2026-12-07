import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { LabModuleSectionData } from '../../services/tenantDashboardService';
import { AppIcon, BentoCard, IconWell, StageBadge, type StageVariant } from '../ui';

interface TenantAdminLabSectionProps {
  data: LabModuleSectionData;
}

export const TenantAdminLabSection: React.FC<TenantAdminLabSectionProps> = ({ data }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { branches, kpis } = data;

  const kpiCards: Array<{
    label: string;
    value: number;
    icon: string;
    variant: StageVariant;
    pillLabel: string;
    onClick: () => void;
  }> = [
    {
      label: t('dashboard.tenantAdmin.lab.activeWorkOrders'),
      value: kpis.activeOrders,
      icon: 'monitoring',
      variant: 'blue',
      pillLabel: t('dashboard.tenantAdmin.lab.pipelineTag'),
      onClick: () => navigate('/lab/work-orders?status=ACTIVE'),
    },
    {
      label: t('dashboard.tenantAdmin.lab.inProgressPipeline'),
      value: kpis.inProgressOrders,
      icon: 'schedule',
      variant: 'blue',
      pillLabel: t('enums.workOrderStatus.IN_PROGRESS'),
      onClick: () => navigate('/lab/work-orders?status=IN_PROGRESS'),
    },
    {
      label: t('dashboard.tenantAdmin.lab.pendingVerifications'),
      value: kpis.pendingVerifications,
      icon: 'verified_user',
      variant: 'amber',
      pillLabel: t('dashboard.tenantAdmin.lab.actionReqTag'),
      onClick: () => navigate('/lab/work-orders?status=INTERNAL_VERIFICATION'),
    },
    {
      label: t('dashboard.tenantAdmin.lab.completedOrders'),
      value: kpis.completedOrders,
      icon: 'fact_check',
      variant: 'emerald',
      pillLabel: t('enums.workOrderStatus.COMPLETED'),
      onClick: () => navigate('/lab/work-orders?status=COMPLETED'),
    },
    {
      label: t('dashboard.tenantAdmin.lab.totalTechnicians'),
      value: kpis.totalTechnicians,
      icon: 'engineering',
      variant: 'violet',
      pillLabel: t('nav.technician'),
      onClick: () => navigate('/lab/users/technicians'),
    },
  ];

  return (
    <BentoCard padding="md" className="space-y-4">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <IconWell icon="biotech" variant="blue" size="md" />
          <div className="min-w-0">
            <h3 className="font-headline text-headline-md text-light-on-surface leading-tight">
              {t('dashboard.tenantAdmin.lab.sectionTitle')}
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              {t('dashboard.tenantAdmin.lab.sectionSubtitle')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate('/branches')}
          className="ui-btn-secondary min-h-[38px] text-label-md"
        >
          <AppIcon name="apartment" size="sm" className="text-light-primary" />
          <span>{t('dashboard.tenantAdmin.lab.viewBranches')}</span>
          <AppIcon name="chevron_right" size="sm" />
        </button>
      </div>

      {/* Lab Branch Highlight Summary Strip */}
      <div className="rounded-lg border border-hairline-border bg-slate-well px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <IconWell icon="apartment" variant="blue" size="lg" />
          <div className="min-w-0">
            <div className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
              {t('dashboard.tenantAdmin.lab.labBranchesCountTitle')}
            </div>
            <div className="flex items-baseline gap-2.5 mt-0.5">
              <span className="font-display text-headline-lg text-light-on-surface tabular-nums">
                {branches.totalLabBranches}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                ({branches.activeLabBranches} {t('dashboard.tenantAdmin.lab.activeBranches')})
              </span>
            </div>
          </div>
        </div>

        <StageBadge variant="emerald" showDot size="md" mono>
          {t('dashboard.tenantAdmin.operationalStatus')}
        </StageBadge>
      </div>

      {/* 5-Column Lab Production KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {kpiCards.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            className="text-left rounded-lg border border-hairline-border bg-slate-well p-4 flex flex-col justify-between gap-3 hover:border-light-primary/40 hover:bg-light-primary-container/20 transition-all"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider truncate">
                {kpi.label}
              </span>
              <IconWell icon={kpi.icon} variant={kpi.variant} size="sm" iconSize="sm" />
            </div>

            <div className="flex items-center justify-between gap-2 w-full">
              <span className="font-display text-headline-lg text-light-on-surface tabular-nums leading-none">
                {kpi.value}
              </span>
              <StageBadge variant={kpi.variant} size="sm" bordered={false}>
                {kpi.pillLabel}
              </StageBadge>
            </div>
          </button>
        ))}
      </div>
    </BentoCard>
  );
};
