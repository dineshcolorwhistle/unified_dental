import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  CalendarCheck,
  Clock,
  DollarSign,
  Stethoscope,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../../core/context/AuthContext';
import { useModule } from '../../core/context/ModuleContext';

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
    icon: React.ReactNode;
    visible: boolean;
  }> = [
    {
      key: 'appointments',
      label: t('nav.appointment'),
      to: '/clinic/appointments',
      icon: <CalendarCheck size={16} />,
      visible: !isTenantAdmin && hasClinicFeature('appointments'),
    },
    {
      key: 'patients',
      label: t('nav.patient'),
      to: '/clinic/patients',
      icon: <UserRound size={16} />,
      visible: !isTenantAdmin && !isClinicDoctor && hasClinicFeature('patients'),
    },
    {
      key: 'income',
      label: t('nav.income'),
      to: '/clinic/income',
      icon: <DollarSign size={16} />,
      visible: !isTenantAdmin && !isClinicDoctor && hasClinicFeature('income'),
    },
    {
      key: 'reminders',
      label: t('nav.reminder'),
      to: '/reminders',
      icon: <Bell size={16} />,
      visible: !isTenantAdmin && hasClinicFeature('reminders'),
    },
  ].filter((s) => s.visible);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {!compact && (
        <div
          style={{
            borderRadius: '18px',
            padding: '22px 26px',
            background:
              'linear-gradient(135deg, rgba(13, 148, 136, 0.09) 0%, rgba(2, 132, 199, 0.05) 55%, var(--bg-card) 100%)',
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            boxShadow: 'var(--shadow-sm)',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            flexWrap: 'wrap',
          }}
        >
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #0d9488, #0f766e)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              boxShadow: '0 4px 12px rgba(13, 148, 136, 0.25)',
            }}
          >
            <Stethoscope size={22} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h1
              className="text-xl sm:text-2xl"
              style={{ margin: 0, fontWeight: 800, color: 'var(--text-heading)' }}
            >
              {t('dashboard.welcomeTitle', { name: user?.name || 'User' })}
            </h1>
            <p
              className="text-xs sm:text-sm"
              style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}
            >
              {t('dashboard.clinicDashboardSubtitle')}
            </p>
          </div>
        </div>
      )}

      <div
        className="card"
        style={{
          position: 'relative',
          overflow: 'hidden',
          borderRadius: '18px',
          padding: compact ? '42px 24px' : '56px 28px',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          gap: '14px',
        }}
      >
        <div
          style={{
            width: '62px',
            height: '62px',
            borderRadius: '16px',
            backgroundColor: 'var(--badge-warning-bg)',
            color: 'var(--amber-500)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 6px 18px rgba(245, 158, 11, 0.16)',
          }}
        >
          <Clock size={30} />
        </div>

        <span
          style={{
            fontSize: '11px',
            fontWeight: 800,
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            padding: '3px 10px',
            borderRadius: '999px',
            backgroundColor: 'var(--badge-primary-bg)',
            color: 'var(--badge-primary-text)',
          }}
        >
          {t('dashboard.clinicComingSoon.badge')}
        </span>

        <h2
          className="text-lg sm:text-xl"
          style={{ margin: 0, fontWeight: 800, color: 'var(--text-heading)' }}
        >
          {t('dashboard.clinicComingSoon.title')}
        </h2>

        <p
          style={{
            margin: 0,
            fontSize: '13.5px',
            color: 'var(--text-muted)',
            maxWidth: '480px',
            lineHeight: 1.55,
          }}
        >
          {t('dashboard.comingSoon')}
        </p>

        {shortcuts.length > 0 && (
          <div
            style={{
              marginTop: '10px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '10px',
              width: '100%',
            }}
          >
            <span
              style={{
                fontSize: '11.5px',
                fontWeight: 700,
                color: 'var(--text-muted)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              {t('dashboard.clinicComingSoon.quickLinksTitle')}
            </span>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
                flexWrap: 'wrap',
              }}
            >
              {shortcuts.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => navigate(s.to)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    minHeight: '42px',
                    padding: '8px 16px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-heading)',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ color: 'var(--primary-600)', display: 'flex' }}>{s.icon}</span>
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
