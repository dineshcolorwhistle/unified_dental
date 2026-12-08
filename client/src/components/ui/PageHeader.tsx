import React from 'react';
import { useTranslation } from 'react-i18next';
import { AppIcon } from './AppIcon';
import { IconWell, StageBadge, type StageVariant } from './StageBadge';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  badge?: {
    label: string;
    variant?: StageVariant;
    showDot?: boolean;
  };
  leadingIcon?: React.ReactNode | string;
  iconVariant?: StageVariant;
  actions?: React.ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  refreshLabel?: string;
  elevated?: boolean;
  footer?: React.ReactNode;
  className?: string;
}

/**
 * Standardized workspace command header matching the Crisp Clinical Soft UI Bento Card specification.
 */
export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  badge,
  leadingIcon,
  iconVariant = 'blue',
  actions,
  onRefresh,
  refreshing = false,
  refreshLabel,
  elevated = true,
  footer,
  className = '',
}) => {
  const { t } = useTranslation();
  const resolvedRefreshLabel = refreshLabel || t('common.refresh', 'Refresh');

  const containerClasses = elevated
    ? 'bg-light-surface rounded-xl border border-hairline-border p-4 sm:p-5 shadow-bento'
    : 'px-1';

  const resolvedLeadingIcon = React.useMemo(() => {
    if (!leadingIcon) return null;
    if (typeof leadingIcon === 'string') {
      return <IconWell icon={leadingIcon} variant={iconVariant} size="lg" iconSize="lg" />;
    }
    if (React.isValidElement(leadingIcon) && leadingIcon.type === AppIcon) {
      return <IconWell icon={leadingIcon} variant={iconVariant} size="lg" />;
    }
    return leadingIcon;
  }, [leadingIcon, iconVariant]);

  if (footer) {
    return (
      <section className={`flex flex-col gap-4 ${containerClasses} ${className}`.trim()}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            {resolvedLeadingIcon && <div className="shrink-0">{resolvedLeadingIcon}</div>}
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
            <div className="flex flex-wrap items-center gap-2.5 shrink-0 w-full sm:w-auto justify-start sm:justify-end">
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
        </div>

        <div className="pt-3 border-t border-hairline-border flex flex-wrap items-center justify-between gap-3">
          {footer}
        </div>
      </section>
    );
  }

  return (
    <section
      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${containerClasses} ${className}`.trim()}
    >
      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
        {resolvedLeadingIcon && <div className="shrink-0">{resolvedLeadingIcon}</div>}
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
        <div className="flex flex-wrap items-center gap-2.5 shrink-0 w-full sm:w-auto justify-start sm:justify-end">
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
