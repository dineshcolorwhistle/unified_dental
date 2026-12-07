import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useModule } from '../../core/context/ModuleContext';
import { AppIcon, BentoCard, IconWell, PageHeader, StageBadge } from '../ui';

interface ClinicComingSoonViewProps {
  compact?: boolean;
}

export const ClinicComingSoonView: React.FC<ClinicComingSoonViewProps> = ({
  compact = false,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, isClinicDoctor, isTenantAdmin } = useAuth();
  const { hasClinicFeature } = useModule();

  const shortcuts: Array<{
    key: string;
    label: string;
    to: string;
    icon: string;
    visible: boolean;
  }> = [
    {
      key: 'appointments',
      label: t('nav.appointment'),
      to: '/clinic/appointments',
      icon: 'event_available',
      visible: !isTenantAdmin && hasClinicFeature('appointments'),
    },
    {
      key: 'patients',
      label: t('nav.patient'),
      to: '/clinic/patients',
      icon: 'person',
      visible: !isTenantAdmin && !isClinicDoctor && hasClinicFeature('patients'),
    },
    {
      key: 'income',
      label: t('nav.income'),
      to: '/clinic/income',
      icon: 'attach_money',
      visible: !isTenantAdmin && !isClinicDoctor && hasClinicFeature('income'),
    },
    {
      key: 'reminders',
      label: t('nav.reminder'),
      to: '/reminders',
      icon: 'notifications',
      visible: !isTenantAdmin && hasClinicFeature('reminders'),
    },
  ].filter((s) => s.visible);

  return (
    <div className="flex flex-col gap-4 w-full">
      {!compact && (
        <PageHeader
          elevated
          leadingIcon={<IconWell icon="stethoscope" variant="blue" size="lg" />}
          title={t('dashboard.welcomeTitle', { name: user?.name || 'User' })}
          subtitle={t('dashboard.clinicDashboardSubtitle')}
        />
      )}

      <BentoCard
        padding="lg"
        className={`flex flex-col items-center justify-center text-center gap-3.5 ${
          compact ? 'py-10 px-6' : 'py-14 px-6'
        }`}
      >
        <IconWell icon="schedule" variant="amber" size="lg" iconSize="xl" />

        <StageBadge variant="blue" size="sm" className="uppercase tracking-wider font-semibold">
          {t('dashboard.clinicComingSoon.badge')}
        </StageBadge>

        <h2 className="font-headline text-headline-md text-light-on-surface">
          {t('dashboard.clinicComingSoon.title')}
        </h2>

        <p className="font-body text-body-md text-light-on-surface-variant max-w-lg leading-relaxed">
          {t('dashboard.comingSoon')}
        </p>

        {shortcuts.length > 0 && (
          <div className="pt-3 flex flex-col items-center gap-2.5 w-full">
            <span className="font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
              {t('dashboard.clinicComingSoon.quickLinksTitle')}
            </span>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {shortcuts.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => navigate(s.to)}
                  className="ui-btn-secondary min-h-[42px]"
                >
                  <AppIcon name={s.icon} size="md" className="text-light-primary" />
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </BentoCard>
    </div>
  );
};
