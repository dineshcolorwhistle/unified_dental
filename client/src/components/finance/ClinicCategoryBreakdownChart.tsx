import React from 'react';
import { formatCurrency } from '../../core/utils/dateUtils';
import { BentoCard, EmptyState, IconWell, type AlertOrStageVariant } from '../ui';

export interface BreakdownBarItem {
  key: string;
  label: string;
  amount: number;
  percentage: number;
  sublabel?: string;
  caption?: string;
  barClass?: string;
}

interface Props {
  title: string;
  iconName: string;
  iconVariant?: AlertOrStageVariant;
  headerRight?: React.ReactNode;
  items: BreakdownBarItem[];
  emptyMessage: string;
  currency: string;
  locale: string;
}

export const ClinicCategoryBreakdownChart: React.FC<Props> = ({
  title,
  iconName,
  iconVariant = 'blue',
  headerRight,
  items,
  emptyMessage,
  currency,
  locale,
}) => {
  return (
    <BentoCard padding="md" className="flex flex-col gap-3.5 min-w-0 h-full">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <IconWell icon={iconName} variant={iconVariant} size="sm" iconSize="md" />
          <h3 className="font-headline text-title-md text-light-on-surface truncate">
            {title}
          </h3>
        </div>
        {headerRight}
      </div>

      {!items.length ? (
        <div className="flex-1 flex items-center">
          <EmptyState
            icon={iconName}
            title={emptyMessage}
            className="w-full py-6"
          />
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const barWidth = Math.max(3, Math.min(100, item.percentage || 0));
            return (
              <div key={item.key} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 font-body text-body-sm">
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-light-on-surface break-words">
                      {item.label}
                    </span>
                    {item.sublabel && (
                      <span className="ml-1.5 text-light-on-surface-variant text-label-sm">
                        ({item.sublabel})
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-light-on-surface tabular-nums shrink-0 font-semibold">
                    {formatCurrency(item.amount, currency, locale)}{' '}
                    <span className="text-light-on-surface-variant font-normal">
                      ({item.percentage}%)
                    </span>
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-slate-well overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      item.barClass || 'bg-light-primary'
                    }`}
                    style={{ width: `${item.amount > 0 ? barWidth : 0}%` }}
                  />
                </div>

                {item.caption && (
                  <p className="font-body text-label-sm text-light-on-surface-variant tabular-nums">
                    {item.caption}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </BentoCard>
  );
};
