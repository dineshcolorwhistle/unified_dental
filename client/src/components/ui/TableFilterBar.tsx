import React from 'react';
import { useTranslation } from 'react-i18next';
import { AppIcon } from './AppIcon';
import { STAGE_STYLES, type StageVariant } from './StageBadge';

export interface StageFilterOption<T extends string = string> {
  key: T;
  label: string;
  count?: number;
  variant?: StageVariant;
}

export type TableDensity = 'standard' | 'compact';

export interface TableFilterBarProps<T extends string = string> {
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  topRightActions?: React.ReactNode;
  stageFilters?: StageFilterOption<T>[];
  activeStage?: T;
  onStageChange?: (stage: T) => void;
  dropdownFilters?: React.ReactNode;
  density?: TableDensity;
  onDensityChange?: (density: TableDensity) => void;
  className?: string;
}

/**
 * Standardized Filter & Stage Tabs Bar matching the Work Orders reference pattern.
 */
export function TableFilterBar<T extends string = string>({
  searchValue,
  onSearchChange,
  searchPlaceholder,
  topRightActions,
  stageFilters,
  activeStage,
  onStageChange,
  dropdownFilters,
  density,
  onDensityChange,
  className = '',
}: TableFilterBarProps<T>) {
  const { t } = useTranslation();
  const hasTopRow = onSearchChange !== undefined || Boolean(topRightActions);
  const hasStageRow = Boolean(stageFilters && stageFilters.length > 0 && onStageChange);
  const hasBottomRow = Boolean(dropdownFilters) || onDensityChange !== undefined;

  return (
    <section
      aria-label={t('common.filters', 'Filters')}
      className={`bg-light-surface rounded-lg border border-hairline-border p-4 shadow-bento space-y-3.5 ${className}`.trim()}
    >
      {hasTopRow && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {onSearchChange !== undefined ? (
            <div className="relative flex-1 max-w-xl">
              <AppIcon
                name="search"
                size="lg"
                className="text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="search"
                value={searchValue || ''}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder || t('common.search', 'Search...')}
                className="ui-input pl-10 pr-4"
              />
            </div>
          ) : (
            <div />
          )}

          {topRightActions && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">{topRightActions}</div>
          )}
        </div>
      )}

      {hasStageRow && stageFilters && onStageChange && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap pt-0.5 pb-0.5">
          {stageFilters.map((stage) => {
            const isActive = stage.key === activeStage;
            const tokens = STAGE_STYLES[stage.variant || 'slate'];

            return (
              <button
                key={stage.key}
                type="button"
                onClick={() => onStageChange(stage.key)}
                aria-pressed={isActive}
                className={`inline-flex items-center gap-2 min-h-[34px] px-3 py-1.5 rounded-full font-label text-label-md font-medium whitespace-nowrap transition-all duration-state-change ease-state-change shrink-0 ${
                  isActive
                    ? 'bg-light-primary text-light-on-primary shadow-bento border border-transparent'
                    : 'bg-stage-slate-bg border border-hairline-border text-light-on-surface-variant hover:bg-slate-well hover:text-light-on-surface'
                }`.trim()}
              >
                <span>{stage.label}</span>
                {typeof stage.count === 'number' && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full font-mono text-label-sm font-semibold leading-none tabular-nums ${
                      isActive
                        ? 'bg-white/95 text-light-primary'
                        : `${tokens.bg} ${tokens.text}`
                    }`}
                  >
                    {stage.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {hasBottomRow && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2.5 border-t border-hairline-border">
          <div className="flex flex-wrap items-center gap-3">{dropdownFilters}</div>

          {onDensityChange && density && (
            <div
              className="inline-flex items-center p-0.5 rounded-md bg-slate-well border border-hairline-border self-start md:self-auto shrink-0"
              role="group"
              aria-label={t('common.tableDensity', 'Table density')}
            >
              <button
                type="button"
                onClick={() => onDensityChange('standard')}
                aria-pressed={density === 'standard'}
                className={`inline-flex items-center gap-1.5 min-h-[32px] px-3 py-1 rounded-sm font-label text-label-md font-medium transition-all duration-state-change ${
                  density === 'standard'
                    ? 'bg-light-surface text-light-on-surface shadow-bento'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <AppIcon name="view_agenda" size="sm" />
                <span>{t('common.densityStandard', 'Standard')}</span>
              </button>
              <button
                type="button"
                onClick={() => onDensityChange('compact')}
                aria-pressed={density === 'compact'}
                className={`inline-flex items-center gap-1.5 min-h-[32px] px-3 py-1 rounded-sm font-label text-label-md font-medium transition-all duration-state-change ${
                  density === 'compact'
                    ? 'bg-light-surface text-light-on-surface shadow-bento'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <AppIcon name="view_headline" size="sm" />
                <span>{t('common.densityCompact', 'Compact')}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
