import React from 'react';
import { useTranslation } from 'react-i18next';
import type { ClinicPaymentDistribution } from '../../services/finance.service';
import { AppIcon, BentoCard, IconWell } from '../ui';

interface Props {
  data: ClinicPaymentDistribution;
  collectionRate: number;
  completedPendingCount: number;
  onJumpToCompletedPending?: () => void;
}

export const ClinicPaymentDonut: React.FC<Props> = ({
  data,
  collectionRate,
  completedPendingCount,
  onJumpToCompletedPending,
}) => {
  const { t } = useTranslation();
  const size = 176;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = 78;
  const innerR = 58;

  const total = data.totalAppointments || 0;
  const safeTotal = total > 0 ? total : 1;

  const segments = [
    {
      key: 'paid',
      count: data.paidCount,
      pct: data.paidPercentage,
      svgColor: 'var(--ui-success)',
      dotClass: 'bg-success',
      label: t('finance.clinic.charts.paidSettled'),
    },
    {
      key: 'partial',
      count: data.partialCount,
      pct: data.partialPercentage,
      svgColor: 'var(--ui-warning)',
      dotClass: 'bg-warning',
      label: t('finance.clinic.charts.partiallyPaid'),
    },
    {
      key: 'unpaid',
      count: data.pendingUnpaidCount,
      pct: data.pendingUnpaidPercentage,
      svgColor: 'rgb(var(--ui-error-rgb))',
      dotClass: 'bg-light-error',
      label: t('finance.clinic.charts.completedUnpaid'),
    },
    {
      key: 'scheduled',
      count: data.scheduledOrActiveCount,
      pct: data.scheduledPercentage,
      svgColor: 'rgb(var(--ui-secondary-rgb))',
      dotClass: 'bg-light-secondary',
      label: t('finance.clinic.charts.scheduledOrActive'),
    },
  ];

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

  let runningAngle = 0;
  const arcPaths = segments.map((seg) => {
    const angle = (seg.count / safeTotal) * 360;
    const d = describeArc(runningAngle, runningAngle + angle);
    runningAngle += angle;
    return { ...seg, d };
  });

  return (
    <BentoCard
      padding="md"
      className="flex flex-col justify-between gap-4 min-w-0 h-full"
    >
      {/* Header */}
      <div className="flex items-center gap-2.5 min-w-0">
        <IconWell icon="donut_large" variant="violet" size="md" />
        <h2 className="font-headline text-title-md text-light-on-surface leading-snug truncate">
          {t('finance.clinic.charts.paymentDistributionTitle')}
        </h2>
      </div>

      {/* Centered Ring Donut */}
      <div className="flex-1 flex flex-col items-center justify-center py-2">
        <div className="relative w-40 h-40 sm:w-44 sm:h-44 flex items-center justify-center shrink-0">
          <svg
            viewBox={`0 0 ${size} ${size}`}
            role="img"
            aria-label={`${collectionRate}% ${t('finance.clinic.charts.collectionRate')}`}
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
            {total > 0 &&
              arcPaths.map((seg) =>
                seg.d ? <path key={seg.key} d={seg.d} fill={seg.svgColor} /> : null,
              )}
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-6">
            <span className="font-headline text-xl sm:text-[22px] font-bold text-light-on-surface tabular-nums leading-none">
              {collectionRate}%
            </span>
            <span className="font-label text-[11px] font-semibold tracking-normal leading-tight text-light-on-surface-variant mt-1.5 max-w-[96px]">
              {t('finance.clinic.charts.collectionRate')}
            </span>
          </div>
        </div>
      </div>

      {/* Breakdown Rows */}
      <div className="space-y-2.5 font-body text-body-sm">
        {segments.map((seg) => (
          <div key={seg.key} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-light-on-surface min-w-0 truncate">
              <span className={`w-2 h-2 rounded-full ${seg.dotClass} shrink-0`} />
              <span className="truncate">{seg.label}</span>
            </span>
            <span className="font-mono text-light-on-surface-variant tabular-nums shrink-0">
              <strong className="text-light-on-surface font-semibold">{seg.count}</strong> ({seg.pct}%)
            </span>
          </div>
        ))}
      </div>

      {/* Filter Pending CTA */}
      {onJumpToCompletedPending && (
        <button
          type="button"
          onClick={onJumpToCompletedPending}
          className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-stage-rose-bg border border-stage-rose-border text-light-on-error-container font-label text-label-md font-semibold hover:opacity-90 transition-opacity duration-state-change"
        >
          <AppIcon name="filter_alt" size="sm" />
          <span>{t('finance.clinic.charts.filterCompletedPending')}</span>
          {completedPendingCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-light-error text-light-on-error font-mono text-label-sm font-bold leading-none tabular-nums">
              {completedPendingCount}
            </span>
          )}
        </button>
      )}
    </BentoCard>
  );
};
