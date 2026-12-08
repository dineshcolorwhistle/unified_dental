import React from 'react';
import { useTranslation } from 'react-i18next';
import type { PaymentDistribution } from '../../services/finance.service';
import { AppIcon, BentoCard, IconWell } from '../ui';

interface Props {
  data: PaymentDistribution;
  collectionPercentage: number;
  onFilterUnpaidAccounts?: () => void;
}

export const PaymentStatusDonut: React.FC<Props> = ({
  data,
  collectionPercentage,
  onFilterUnpaidAccounts,
}) => {
  const { t } = useTranslation();
  const size = 148;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = 64;
  const innerR = 46;

  const total = data.totalOrders || 0;
  const safeTotal = total > 0 ? total : 1;
  const paidAngle = (data.paidCount / safeTotal) * 360;
  const pendingAngle = (data.pendingCount / safeTotal) * 360;

  const polarToCartesian = (cxP: number, cyP: number, r: number, angleDeg: number) => {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return { x: cxP + r * Math.cos(rad), y: cyP + r * Math.sin(rad) };
  };

  const describeArc = (startAngle: number, endAngle: number): string => {
    const sweep = endAngle - startAngle;
    if (sweep <= 0.1) return '';
    if (sweep >= 359.9) {
      const half = startAngle + 180;
      return `${describeArc(startAngle, half)} ${describeArc(half, startAngle + 359.99)}`;
    }
    const start = polarToCartesian(cx, cy, outerR, endAngle);
    const end = polarToCartesian(cx, cy, outerR, startAngle);
    const startInner = polarToCartesian(cx, cy, innerR, endAngle);
    const endInner = polarToCartesian(cx, cy, innerR, startAngle);
    const largeArc = sweep > 180 ? 1 : 0;
    return [
      `M ${start.x.toFixed(2)} ${start.y.toFixed(2)}`,
      `A ${outerR} ${outerR} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
      `L ${endInner.x.toFixed(2)} ${endInner.y.toFixed(2)}`,
      `A ${innerR} ${innerR} 0 ${largeArc} 1 ${startInner.x.toFixed(2)} ${startInner.y.toFixed(2)}`,
      'Z',
    ].join(' ');
  };

  return (
    <BentoCard padding="md" className="flex flex-col justify-between gap-4 min-w-0 h-full">
      {/* Header */}
      <div className="flex items-center gap-2.5 min-w-0">
        <IconWell icon="donut_large" variant="violet" size="md" />
        <h2 className="font-headline text-title-md text-light-on-surface leading-snug truncate">
          {t('finance.overview.paymentDistributionTitle')}
        </h2>
      </div>

      {/* Centered Donut */}
      <div className="flex items-center justify-center py-1">
        <div className="relative w-36 h-36 flex items-center justify-center shrink-0">
          <svg
            viewBox={`0 0 ${size} ${size}`}
            role="img"
            aria-label={`${collectionPercentage}% ${t('finance.overview.totalCases')}`}
            className="w-full h-full"
          >
            <circle
              cx={cx}
              cy={cy}
              r={(outerR + innerR) / 2}
              fill="none"
              stroke="var(--ui-bg-well)"
              strokeWidth={outerR - innerR}
            />

            {total > 0 && data.paidCount > 0 && (
              <path d={describeArc(0, paidAngle)} fill="rgb(var(--ui-primary-rgb))" />
            )}

            {total > 0 && data.pendingCount > 0 && (
              <path
                d={describeArc(paidAngle, paidAngle + pendingAngle)}
                fill="rgb(var(--ui-error-rgb))"
              />
            )}
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
            <span className="font-label text-[10px] font-bold uppercase tracking-wider text-light-on-surface-variant">
              {t('finance.overview.totalCases')}
            </span>
            <span className="font-headline text-headline-md text-light-on-surface tabular-nums leading-tight">
              {data.totalOrders}
            </span>
            <span className="font-mono text-label-sm font-bold text-light-primary tabular-nums">
              {collectionPercentage}%
            </span>
          </div>
        </div>
      </div>

      {/* Breakdown Rows */}
      <div className="space-y-2 font-body text-body-sm">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-md bg-stage-slate-bg border border-hairline-border">
          <span className="flex items-center gap-2 text-light-on-surface min-w-0 truncate">
            <span className="w-2 h-2 rounded-full bg-light-error shrink-0" />
            <span className="truncate font-medium">{t('finance.overview.pendingPayment')}</span>
          </span>
          <span className="font-mono font-semibold text-light-on-surface tabular-nums shrink-0 text-label-md">
            {t('finance.overview.casesWithPercent', {
              count: data.pendingCount,
              percent: data.pendingPercentage,
            })}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-md bg-stage-slate-bg border border-hairline-border">
          <span className="flex items-center gap-2 text-light-on-surface min-w-0 truncate">
            <span className="w-2 h-2 rounded-full bg-light-primary shrink-0" />
            <span className="truncate font-medium">{t('finance.overview.paidWorkOrders')}</span>
          </span>
          <span className="font-mono font-semibold text-light-on-surface tabular-nums shrink-0 text-label-md">
            {t('finance.overview.casesWithPercent', {
              count: data.paidCount,
              percent: data.paidPercentage,
            })}
          </span>
        </div>
      </div>

      {/* Action CTA */}
      {onFilterUnpaidAccounts && (
        <button
          type="button"
          onClick={onFilterUnpaidAccounts}
          className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-stage-blue-bg border border-stage-blue-border text-stage-blue-text font-label text-label-md font-semibold hover:opacity-90 transition-opacity duration-state-change"
        >
          <AppIcon name="filter_alt" size="sm" />
          <span>{t('finance.overview.filterUnpaidAccounts')}</span>
        </button>
      )}
    </BentoCard>
  );
};
