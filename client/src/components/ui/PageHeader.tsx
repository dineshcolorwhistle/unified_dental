import React from 'react';
import { useTranslation } from 'react-i18next';
import { AppIcon } from './AppIcon';
import { StageBadge, type StageVariant } from './StageBadge';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  badge?: {
    label: string;
    variant?: StageVariant;
    showDot?: boolean;
  };
  leadingIcon?: React.ReactNode;
  actions?: React.ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  refreshLabel?: string;
  elevated?: boolean;
  className?: string;
}

/**
 * Standardized workspace command header matching the Super Admin, Lab Admin, Clinic Admin, and Work Orders layouts.
 */
export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  badge,
  leadingIcon,
  actions,
  onRefresh,
  refreshing = false,
  refreshLabel,
  elevated = false,
  className = '',
}) => {
  const { t } = useTranslation();
  const resolvedRefreshLabel = refreshLabel || t('common.refresh', 'Refresh');

  const containerClasses = elevated
    ? 'bg-light-surface rounded-xl border border-hairline-border p-4 sm:p-5 shadow-bento'
    : 'px-1';

  return (
    <section
      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${containerClasses} ${className}`.trim()}
    >
      <div className="flex items-start gap-3.5 min-w-0">
        {leadingIcon && <div className="shrink-0 mt-0.5">{leadingIcon}</div>}
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-headline text-headline-md sm:text-headline-lg text-light-on-surface leading-tight break-words">
              {title}
            </h1>
            {badge && (
              <StageBadge variant={badge.variant || 'blue'} showDot={badge.showDot ?? true}>
                {badge.label}
              </StageBadge>
            )}
          </div>
          {subtitle && (
            <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {(actions || onRefresh) && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {actions}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label={resolvedRefreshLabel}
              title={resolvedRefreshLabel}
              className="ui-btn-icon shrink-0"
            >
              <AppIcon
                name="refresh"
                size="lg"
                className={refreshing ? 'animate-spin' : ''}
              />
            </button>
          )}
        </div>
      )}
    </section>
  );
};
