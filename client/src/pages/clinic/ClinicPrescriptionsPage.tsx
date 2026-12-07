import React from 'react';
import { useTranslation } from 'react-i18next';
import { AppIcon, BentoCard, IconWell, PageHeader, StageBadge } from '../../components/ui';

export const ClinicPrescriptionsPage: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('modulePage.clinicPrescriptionsTitle')}
        subtitle={t('modulePage.clinicPrescriptionsDesc')}
        leadingIcon={<IconWell icon="medication" variant="blue" size="lg" />}
        elevated
      />

      <BentoCard padding="lg" className="flex flex-col items-center justify-center text-center gap-3.5 py-14 px-6">
        <IconWell icon="schedule" variant="amber" size="lg" iconSize="xl" />
        <StageBadge variant="blue" size="sm" className="uppercase tracking-wider font-semibold">
          {t('dashboard.clinicComingSoon.badge')}
        </StageBadge>
        <h2 className="font-headline text-headline-md text-light-on-surface">
          {t('modulePage.comingSoonTitle')}
        </h2>
        <p className="font-body text-body-md text-light-on-surface-variant max-w-md leading-relaxed">
          {t('modulePage.comingSoonDesc')}
        </p>
        <div className="inline-flex items-center gap-1.5 text-label-md text-light-on-surface-variant mt-1">
          <AppIcon name="info" size="sm" className="text-light-primary" />
          <span>{t('dashboard.clinicComingSoon.title')}</span>
        </div>
      </BentoCard>
    </div>
  );
};
