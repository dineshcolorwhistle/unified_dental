import React from 'react';
import { AppIcon } from './AppIcon';
import { type AlertOrStageVariant } from './StageBadge';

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
      } ui-segmented-track ${className}`.trim()}
      style={fullWidth ? { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` } : undefined}
    >
      {items.map((item) => {
        const isActive = item.key === value;
        const badgeValue = item.count !== undefined ? item.count : item.badge;

        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.key)}
            className={`ui-segmented-btn min-h-[40px] sm:min-h-[36px] px-3 py-1.5 text-label-md ${
              isActive ? 'ui-segmented-btn-active' : 'ui-segmented-btn-inactive'
            }`.trim()}
          >
            {item.icon && (
              typeof item.icon === 'string' ? (
                <AppIcon
                  name={item.icon}
                  size="sm"
                  className={isActive ? 'text-light-on-primary' : 'text-light-on-surface-variant'}
                />
              ) : (
                <span
                  className={`inline-flex items-center justify-center shrink-0 ${
                    isActive ? 'text-light-on-primary' : 'text-light-on-surface-variant'
                  }`}
                >
                  {item.icon}
                </span>
              )
            )}
            <span>{item.label}</span>
            {badgeValue !== undefined && badgeValue !== null && (
              <span
                className={`px-1.5 py-0.5 rounded-full font-mono text-label-sm font-semibold leading-none tabular-nums ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-light-surface-container-high text-light-on-surface-variant dark:text-slate-300'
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
