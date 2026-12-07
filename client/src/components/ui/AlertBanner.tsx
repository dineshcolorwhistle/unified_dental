import React from 'react';
import { useTranslation } from 'react-i18next';
import { AppIcon } from './AppIcon';
import {
  STAGE_STYLES,
  normalizeStageVariant,
  type AlertOrStageVariant,
} from './StageBadge';

export interface AlertBannerProps {
  variant?: AlertOrStageVariant;
  title?: string;
  message?: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  actions?: React.ReactNode;
  onDismiss?: () => void;
  className?: string;
}

const DEFAULT_ICONS: Record<ReturnType<typeof normalizeStageVariant>, string> = {
  blue: 'info',
  amber: 'warning',
  violet: 'notifications_active',
  emerald: 'check_circle',
  rose: 'error',
  slate: 'info',
};

/**
 * Semantic inline alert banner for form errors, warnings, blockers, and status notices.
 */
export const AlertBanner: React.FC<AlertBannerProps> = ({
  variant = 'blue',
  title,
  message,
  description,
  icon,
  action,
  actions,
  onDismiss,
  className = '',
}) => {
  const { t } = useTranslation();
  const normalizedVariant = normalizeStageVariant(variant);
  const tokens = STAGE_STYLES[normalizedVariant];
  const resolvedIcon = icon || DEFAULT_ICONS[normalizedVariant];
  const bodyContent = message ?? description;
  const resolvedAction = action ?? actions;

  return (
    <div
      role={normalizedVariant === 'rose' || normalizedVariant === 'amber' ? 'alert' : 'status'}
      className={`rounded-md border ${tokens.border} ${tokens.bg} p-3.5 flex items-start gap-3 ${className}`.trim()}
    >
      {typeof resolvedIcon === 'string' ? (
        <AppIcon name={resolvedIcon} size="lg" className={`${tokens.text} mt-0.5`} />
      ) : (
        <span className={`${tokens.text} mt-0.5 shrink-0 inline-flex items-center justify-center`}>
          {resolvedIcon}
        </span>
      )}
      <div className="flex-1 min-w-0 space-y-0.5">
        {title && (
          <div className={`font-label text-label-lg font-semibold ${tokens.text}`}>{title}</div>
        )}
        {bodyContent && (
          <div className="font-body text-body-sm text-light-on-surface leading-relaxed break-words">
            {bodyContent}
          </div>
        )}
      </div>
      {resolvedAction && <div className="shrink-0">{resolvedAction}</div>}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t('common.dismiss', 'Dismiss')}
          className={`w-7 h-7 rounded-sm inline-flex items-center justify-center ${tokens.text} hover:bg-black/5 dark:hover:bg-white/10 shrink-0`}
        >
          <AppIcon name="close" size="sm" />
        </button>
      )}
    </div>
  );
};

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

/**
 * Standardized dashed empty state matching the Lab Admin and Clinic Admin dashboard layouts.
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon = 'inbox',
  title,
  description,
  action,
  className = '',
}) => {
  return (
    <div
      className={`rounded-md border border-dashed border-hairline-border bg-stage-slate-bg py-10 px-4 text-center flex flex-col items-center justify-center ${className}`.trim()}
    >
      <div className="w-11 h-11 rounded-full bg-light-surface border border-hairline-border flex items-center justify-center text-light-on-surface-variant mb-3 shadow-bento">
        {typeof icon === 'string' ? <AppIcon name={icon} size="xl" /> : icon}
      </div>
      <h3 className="font-headline text-title-md text-light-on-surface">{title}</h3>
      {description && (
        <p className="font-body text-body-sm text-light-on-surface-variant mt-1 max-w-md">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};
