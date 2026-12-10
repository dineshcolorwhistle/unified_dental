import React from 'react';
import { AppIcon, type AppIconSize } from './AppIcon';

export type StageVariant = 'blue' | 'amber' | 'violet' | 'emerald' | 'rose' | 'slate';
export type AlertOrStageVariant = StageVariant | 'info' | 'warning' | 'danger' | 'success';

const VARIANT_ALIAS_MAP: Record<AlertOrStageVariant, StageVariant> = {
  blue: 'blue',
  amber: 'amber',
  violet: 'violet',
  emerald: 'emerald',
  rose: 'rose',
  slate: 'slate',
  info: 'blue',
  warning: 'amber',
  danger: 'rose',
  success: 'emerald',
};

export function normalizeStageVariant(variant: AlertOrStageVariant = 'slate'): StageVariant {
  return VARIANT_ALIAS_MAP[variant] || 'slate';
}

interface StageTokenStyle {
  bg: string;
  border: string;
  text: string;
  dot: string;
  actionWell: string;
}

/**
 * Single source of truth for Crisp Clinical Soft UI semantic stage and status styling.
 */
export const STAGE_STYLES: Record<StageVariant, StageTokenStyle> = {
  blue: {
    bg: 'bg-stage-blue-bg',
    border: 'border-stage-blue-border',
    text: 'text-stage-blue-text',
    dot: 'bg-light-primary',
    actionWell: 'ui-action-well-blue',
  },
  amber: {
    bg: 'bg-stage-amber-bg',
    border: 'border-stage-amber-border',
    text: 'text-stage-amber-text',
    dot: 'bg-warning',
    actionWell: 'ui-action-well-amber',
  },
  violet: {
    bg: 'bg-stage-violet-bg',
    border: 'border-stage-violet-border',
    text: 'text-stage-violet-text',
    dot: 'bg-light-secondary',
    actionWell: 'ui-action-well-violet',
  },
  emerald: {
    bg: 'bg-stage-emerald-bg',
    border: 'border-stage-emerald-border',
    text: 'text-stage-emerald-text',
    dot: 'bg-success',
    actionWell: 'ui-action-well-emerald',
  },
  rose: {
    bg: 'bg-stage-rose-bg',
    border: 'border-stage-rose-border',
    text: 'text-stage-rose-text',
    dot: 'bg-light-error',
    actionWell: 'ui-action-well-rose',
  },
  slate: {
    bg: 'bg-stage-slate-bg',
    border: 'border-stage-slate-border',
    text: 'text-stage-slate-text',
    dot: 'bg-light-on-surface-variant',
    actionWell: 'ui-action-well-slate',
  },
};

export interface StageBadgeProps {
  variant?: AlertOrStageVariant;
  children: React.ReactNode;
  showDot?: boolean;
  bordered?: boolean;
  size?: 'sm' | 'md';
  mono?: boolean;
  className?: string;
}

/**
 * Semantic pill badge used for workflow stages, role tags, and status indicators.
 */
export const StageBadge: React.FC<StageBadgeProps> = ({
  variant = 'slate',
  children,
  showDot = false,
  bordered = true,
  size = 'md',
  mono = false,
  className = '',
}) => {
  const tokens = STAGE_STYLES[normalizeStageVariant(variant)];
  const sizeClass =
    size === 'sm' ? 'px-2 py-0.5 text-label-sm' : 'px-2.5 py-1 text-label-md font-medium';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full whitespace-nowrap ${tokens.bg} ${tokens.text} ${
        bordered ? `border ${tokens.border}` : ''
      } ${mono ? 'font-mono tabular-nums' : 'font-label'} ${sizeClass} ${className}`.trim()}
    >
      {showDot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${tokens.dot}`} />}
      <span>{children}</span>
    </span>
  );
};

export interface IconWellProps {
  icon: React.ReactNode;
  variant?: AlertOrStageVariant;
  size?: 'sm' | 'md' | 'lg';
  iconSize?: AppIconSize;
  filled?: boolean;
  className?: string;
}

const WELL_SIZES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-8 h-8 rounded-md',
  md: 'w-9 h-9 rounded-md',
  lg: 'w-11 h-11 rounded-md',
};

/**
 * Tinted rounded square icon container matching KPI cards, section headers, and modal headers.
 */
export const IconWell: React.FC<IconWellProps> = ({
  icon,
  variant = 'blue',
  size = 'md',
  iconSize = 'md',
  filled = false,
  className = '',
}) => {
  const tokens = STAGE_STYLES[normalizeStageVariant(variant)];
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 ${WELL_SIZES[size]} ${tokens.bg} ${tokens.text} ${className}`.trim()}
    >
      {typeof icon === 'string' ? (
        <AppIcon name={icon} size={iconSize} filled={filled} />
      ) : (
        icon
      )}
    </span>
  );
};

export interface ActionWellButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: React.ReactNode;
  variant?: AlertOrStageVariant;
  label: string;
}

/**
 * Compact tinted action button for table row actions (view, edit, odontogram, QR, delete).
 */
export const ActionWellButton: React.FC<ActionWellButtonProps> = ({
  icon,
  variant = 'blue',
  label,
  className = '',
  type = 'button',
  ...rest
}) => {
  const tokens = STAGE_STYLES[normalizeStageVariant(variant)];
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`${tokens.actionWell} cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed min-h-[36px] min-w-[36px] sm:min-h-[32px] sm:min-w-[32px] ${className}`.trim()}
      {...rest}
    >
      {typeof icon === 'string' ? <AppIcon name={icon} size="md" /> : icon}
    </button>
  );
};

export interface CountSummaryPillProps {
  icon?: string | React.ReactNode;
  label: React.ReactNode;
  count: React.ReactNode;
  variant?: AlertOrStageVariant;
  className?: string;
}

const COUNT_PILL_ACCENT: Record<StageVariant, { container: string; icon: string; badge: string }> = {
  blue: {
    container: 'bg-stage-blue-bg/75 border-stage-blue-border',
    icon: 'text-light-primary',
    badge: 'bg-light-primary text-light-on-primary',
  },
  emerald: {
    container: 'bg-stage-emerald-bg/75 border-stage-emerald-border',
    icon: 'text-stage-emerald-text',
    badge: 'bg-success text-on-success',
  },
  violet: {
    container: 'bg-stage-violet-bg/75 border-stage-violet-border',
    icon: 'text-stage-violet-text',
    badge: 'bg-light-secondary text-light-on-secondary',
  },
  amber: {
    container: 'bg-stage-amber-bg/75 border-stage-amber-border',
    icon: 'text-stage-amber-text',
    badge: 'bg-warning text-on-warning',
  },
  rose: {
    container: 'bg-stage-rose-bg/75 border-stage-rose-border',
    icon: 'text-stage-rose-text',
    badge: 'bg-light-error text-light-on-error',
  },
  slate: {
    container: 'bg-stage-slate-bg border-stage-slate-border',
    icon: 'text-light-on-surface-variant',
    badge: 'bg-light-inverse-surface text-light-inverse-on-surface',
  },
};

/**
 * Compact modern pill displaying a label with an optional leading icon and high-contrast count badge.
 */
export const CountSummaryPill: React.FC<CountSummaryPillProps> = ({
  icon,
  label,
  count,
  variant = 'blue',
  className = '',
}) => {
  const palette = COUNT_PILL_ACCENT[normalizeStageVariant(variant)];

  return (
    <div
      className={`inline-flex items-center gap-2 min-h-[36px] px-3 py-1 rounded-full border text-light-on-surface ${palette.container} ${className}`.trim()}
    >
      {icon && (
        <span className={`inline-flex items-center justify-center shrink-0 ${palette.icon}`}>
          {typeof icon === 'string' ? <AppIcon name={icon} size="sm" /> : icon}
        </span>
      )}
      <span className="font-label text-label-md font-semibold text-light-on-surface-variant whitespace-nowrap">
        {label}
      </span>
      <span
        className={`px-2 py-0.5 rounded-full font-mono text-label-sm font-bold tabular-nums leading-none ${palette.badge}`}
      >
        {count}
      </span>
    </div>
  );
};
