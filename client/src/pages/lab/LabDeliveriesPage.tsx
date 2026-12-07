import React from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader, BentoCard, IconWell } from '../../components/ui';

export const LabDeliveriesPage: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        leadingIcon="local_shipping"
        title={t('modulePage.labDeliveriesTitle')}
        subtitle={t('modulePage.labDeliveriesDesc')}
        badge={{
          label: t('modulePage.comingSoonTitle'),
          variant: 'amber',
          showDot: true,
        }}
        elevated
      />

      <BentoCard padding="lg" className="flex flex-col items-center justify-center text-center py-16">
        <IconWell icon="schedule" variant="amber" size="lg" iconSize="xl" className="mb-4" />
        <h2 className="font-display text-title-lg font-bold text-light-on-surface m-0 mb-1.5">
          {t('modulePage.comingSoonTitle')}
        </h2>
        <p className="font-body text-body-md text-light-on-surface-variant m-0 max-w-md">
          {t('modulePage.comingSoonDesc')}
        </p>
      </BentoCard>
    </div>
  );
};
