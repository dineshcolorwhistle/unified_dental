import React from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader, BentoCard, EmptyState, IconWell } from '../../components/ui';

export const LabStaffPage: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('modulePage.labStaffTitle')}
        subtitle={t('modulePage.labStaffDesc')}
        leadingIcon={<IconWell icon="groups" variant="blue" size="md" />}
      />

      <BentoCard padding="lg" radius="xl">
        <EmptyState
          icon="schedule"
          title={t('modulePage.comingSoonTitle')}
          description={t('modulePage.comingSoonDesc')}
        />
      </BentoCard>
    </div>
  );
};
