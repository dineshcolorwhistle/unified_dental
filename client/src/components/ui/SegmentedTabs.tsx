import React from 'react';
import { AppIcon } from './AppIcon';
import { STAGE_STYLES, normalizeStageVariant, type AlertOrStageVariant } from './StageBadge';

export interface SegmentedTabItem<T extends string = string> {
  key: T;
  label: string;
  icon?: React.ReactNode;
  count?: number;
  badge?: React.ReactNode;
  countVariant?: AlertOrStageVariant;
}

export interface SegmentedTabsProps<T extends string = string> {
  items: SegmentedTabItem<T>[];
  value: T;
  onChange: (key: T) => void;
  fullWidth?: boolean;
  ariaLabel?: string;
  className?: string;
}

/**
 * Segmented control track for view/queue/module switching (e.g. Production/Verification, Clinic/Lab).
 */
export function SegmentedTabs<T extends string = string>({
  items,
  value,
  onChange,
  fullWidth = false,
  ariaLabel,
  className = '',
}: SegmentedTabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`${
        fullWidth ? 'grid w-full' : 'inline-flex max-w-full overflow-x-auto no-scrollbar'
      } items-center gap-1 p-1 rounded-md bg-slate-well border border-hairline-border ${className}`.trim()}
      style={fullWidth ? { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` } : undefined}
    >
      {items.map((item) => {
        const isActive = item.key === value;
        const badgeTokens = STAGE_STYLES[normalizeStageVariant(item.countVariant || 'slate')];
        const badgeValue = item.count !== undefined ? item.count : item.badge;

        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.key)}
            className={`inline-flex items-center justify-center gap-2 min-h-[34px] px-3 py-1.5 rounded-sm font-label text-label-md whitespace-nowrap transition-all duration-state-change ease-state-change ${
              isActive
                ? 'bg-light-surface text-light-on-surface shadow-bento font-semibold border border-hairline-border'
                : 'text-light-on-surface-variant hover:text-light-on-surface border border-transparent font-medium'
            }`.trim()}
          >
            {item.icon && (
              typeof item.icon === 'string' ? (
                <AppIcon
                  name={item.icon}
                  size="sm"
                  className={isActive ? 'text-light-primary' : 'text-light-on-surface-variant'}
                />
              ) : (
                <span
                  className={`inline-flex items-center justify-center shrink-0 ${
                    isActive ? 'text-light-primary' : 'text-light-on-surface-variant'
                  }`}
                >
                  {item.icon}
                </span>
              )
            )}
            <span>{item.label}</span>
            {badgeValue !== undefined && badgeValue !== null && (
              <span
                className={`px-1.5 py-0.5 rounded-full font-mono text-label-sm leading-none tabular-nums ${
                  isActive && item.countVariant
                    ? `${badgeTokens.bg} ${badgeTokens.text}`
                    : 'bg-light-surface-container-low text-light-on-surface-variant'
                }`}
              >
                {badgeValue}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
