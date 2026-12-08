import React from 'react';
import {
  IconWell,
  StageBadge,
  normalizeStageVariant,
  type AlertOrStageVariant,
  type StageVariant,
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
  layout?: 'auto' | 'compact' | 'expanded';
  onClick?: () => void;
  className?: string;
}

const VARIANT_HOVER_BORDER: Record<StageVariant, string> = {
  blue: 'hover:border-stage-blue-border',
  emerald: 'hover:border-stage-emerald-border',
  violet: 'hover:border-stage-violet-border',
  amber: 'hover:border-stage-amber-border',
  rose: 'hover:border-stage-rose-border',
  slate: 'hover:border-stage-slate-border',
};

/**
 * Standardized KPI metric card supporting compact horizontal summary strips and rich dashboard footers.
 */
export const KpiStatCard: React.FC<KpiStatCardProps> = ({
  label,
  value,
  icon,
  variant = 'blue',
  pill,
  footerLeft,
  footerRight,
  layout = 'auto',
  onClick,
  className = '',
}) => {
  const hasFooter = footerLeft !== undefined || footerRight !== undefined;
  const normalizedVariant = normalizeStageVariant(variant);
  const isCompact = layout === 'compact' || (layout === 'auto' && !hasFooter && !pill);
  const hoverBorderClass = VARIANT_HOVER_BORDER[normalizedVariant];
  const interactiveClasses = onClick
    ? 'cursor-pointer hover:border-light-primary/50 hover:shadow-md active:scale-[0.99]'
    : hoverBorderClass;

  const interactiveProps = onClick
    ? {
        onClick,
        role: 'button' as const,
        tabIndex: 0,
        onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        },
      }
    : {};

  if (isCompact) {
    return (
      <article
        {...interactiveProps}
        className={`bg-light-surface rounded-lg border border-hairline-border px-3.5 py-3 shadow-bento flex items-center gap-3 min-w-0 transition-all duration-state-change ease-state-change ${interactiveClasses} ${className}`.trim()}
      >
        <IconWell icon={icon} variant={normalizedVariant} size="md" iconSize="md" />
        <div className="min-w-0 flex-1">
          <div className="font-display text-xl sm:text-2xl font-bold text-light-on-surface tabular-nums leading-tight min-w-0">
            {value}
          </div>
          <div
            className="font-label text-[11px] font-semibold text-light-on-surface-variant uppercase tracking-wider truncate mt-0.5"
            title={label}
          >
            {label}
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      {...interactiveProps}
      className={`bg-light-surface rounded-lg border border-hairline-border p-4 shadow-bento flex flex-col justify-between gap-2.5 transition-all duration-state-change ease-state-change ${interactiveClasses} ${className}`.trim()}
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
