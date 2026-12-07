import React from 'react';
import {
  IconWell,
  StageBadge,
  normalizeStageVariant,
  type AlertOrStageVariant,
} from './StageBadge';

export interface KpiStatCardProps {
  label: string;
  value: React.ReactNode;
  icon: React.ReactNode;
  variant?: AlertOrStageVariant;
  pill?: {
    label: React.ReactNode;
    variant?: AlertOrStageVariant;
  };
  footerLeft?: React.ReactNode;
  footerRight?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}

/**
 * Standardized KPI metric card matching the 3-column and 4-column dashboard stat strips.
 */
export const KpiStatCard: React.FC<KpiStatCardProps> = ({
  label,
  value,
  icon,
  variant = 'blue',
  pill,
  footerLeft,
  footerRight,
  onClick,
  className = '',
}) => {
  const hasFooter = footerLeft !== undefined || footerRight !== undefined;
  const normalizedVariant = normalizeStageVariant(variant);
  const interactiveClasses = onClick
    ? 'cursor-pointer hover:border-light-primary/50 hover:shadow-md active:scale-[0.99]'
    : '';

  return (
    <article
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`bg-light-surface rounded-lg border border-hairline-border p-4 sm:p-5 shadow-bento flex flex-col justify-between gap-3.5 transition-all duration-state-change ease-state-change ${interactiveClasses} ${className}`.trim()}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider truncate">
          {label}
        </span>
        <IconWell icon={icon} variant={normalizedVariant} size="md" iconSize="md" />
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="font-display text-headline-lg sm:text-display-lg text-light-on-surface tabular-nums leading-none">
          {value}
        </span>
        {pill && (
          <StageBadge variant={pill.variant || normalizedVariant} size="md" bordered={false} mono>
            {pill.label}
          </StageBadge>
        )}
      </div>

      {hasFooter && (
        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-hairline-border font-body text-body-sm">
          <span className="text-light-on-surface-variant tabular-nums">{footerLeft}</span>
          <span className="font-semibold text-light-on-surface tabular-nums">{footerRight}</span>
        </div>
      )}
    </article>
  );
};
