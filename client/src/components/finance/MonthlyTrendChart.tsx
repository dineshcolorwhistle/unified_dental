import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MonthlyTrendPoint, TrendRange } from '../../services/finance.service';
import { formatCurrency } from '../../core/utils/dateUtils';
import { BentoCard, EmptyState, IconWell } from '../ui';
import {
  buildSmoothBezierPath,
  computeNiceAxisCeiling,
  formatCompactAxisValue,
} from './chartUtils';

interface Props {
  data: MonthlyTrendPoint[];
  trendRange: TrendRange;
  onTrendRangeChange: (range: TrendRange) => void;
  currency?: string;
}

export const MonthlyTrendChart: React.FC<Props> = ({
  data,
  trendRange,
  onTrendRangeChange,
  currency = 'MXN',
}) => {
  const { t, i18n } = useTranslation();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const localeCode = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const dateLocale = i18n.language?.startsWith('es') ? 'es-MX' : 'en-US';

  const width = 640;
  const height = 230;
  const padding = { top: 20, right: 24, bottom: 32, left: 52 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;
  const baselineY = padding.top + chartH;

  const { niceMax, points, xLabels } = useMemo(() => {
    if (!data.length) {
      return { niceMax: 100, points: [], xLabels: [] };
    }
    const rawMax = Math.max(...data.flatMap((d) => [d.quoted, d.collected]), 100);
    const computedMax = computeNiceAxisCeiling(rawMax, 100);

    const pts = data.map((d, i) => {
      const x =
        data.length === 1
          ? padding.left + chartW / 2
          : padding.left + (i * chartW) / (data.length - 1);
      return {
        x,
        yQ: padding.top + chartH - (d.quoted / computedMax) * chartH,
        yC: padding.top + chartH - (d.collected / computedMax) * chartH,
        ...d,
      };
    });

    const labels = data.map((d) => {
      const [y, m] = d.month.split('-');
      const dt = new Date(Date.UTC(parseInt(y, 10), parseInt(m, 10) - 1, 15));
      return new Intl.DateTimeFormat(dateLocale, {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(dt);
    });

    return { niceMax: computedMax, points: pts, xLabels: labels };
  }, [data, chartW, chartH, padding.left, padding.top, dateLocale]);

  const yTicks = 4;
  const yLabels = Array.from({ length: yTicks + 1 }, (_, i) => {
    const val = (niceMax / yTicks) * i;
    const y = baselineY - (val / niceMax) * chartH;
    return { val, y };
  });

  const quotedPath = buildSmoothBezierPath(
    points.map((p) => ({ x: p.x, y: p.yQ })),
    padding.top,
    baselineY,
  );
  const collectedPath = buildSmoothBezierPath(
    points.map((p) => ({ x: p.x, y: p.yC })),
    padding.top,
    baselineY,
  );

  const quotedArea =
    points.length > 1
      ? `${quotedPath} L ${points[points.length - 1].x.toFixed(2)} ${baselineY} L ${points[0].x.toFixed(2)} ${baselineY} Z`
      : '';
  const collectedArea =
    points.length > 1
      ? `${collectedPath} L ${points[points.length - 1].x.toFixed(2)} ${baselineY} L ${points[0].x.toFixed(2)} ${baselineY} Z`
      : '';

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current || !points.length) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = width / Math.max(rect.width, 1);
    const mouseX = (e.clientX - rect.left) * scaleX;
    let closestIdx = 0;
    let minDist = Infinity;
    points.forEach((p, idx) => {
      const d = Math.abs(p.x - mouseX);
      if (d < minDist) {
        minDist = d;
        closestIdx = idx;
      }
    });
    if (minDist < 60) {
      setHoveredIdx(closestIdx);
    } else {
      setHoveredIdx(null);
    }
  };

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;
  const activeLabel = hoveredIdx !== null ? xLabels[hoveredIdx] : '';

  return (
    <BentoCard padding="md" className="flex flex-col justify-between gap-4 min-w-0 h-full relative">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <IconWell icon="show_chart" variant="blue" size="md" />
          <div className="min-w-0">
            <h2 className="font-headline text-headline-md text-light-on-surface leading-snug truncate">
              {t('finance.overview.monthlyTrend')}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant truncate">
              {t('finance.overview.monthlyTrendSubtitle')}
            </p>
          </div>
        </div>

        {/* Range Switcher (3M | 6M | 1Y) */}
        <div
          role="group"
          aria-label={t('finance.overview.monthlyTrend')}
          className="inline-flex items-center p-1 rounded-md bg-slate-well border border-hairline-border shrink-0"
        >
          {(['3M', '6M', '1Y'] as TrendRange[]).map((rangeKey) => {
            const isActive = trendRange === rangeKey;
            const label =
              rangeKey === '3M'
                ? t('finance.overview.range3M')
                : rangeKey === '6M'
                  ? t('finance.overview.range6M')
                  : t('finance.overview.range1Y');
            return (
              <button
                key={rangeKey}
                type="button"
                onClick={() => onTrendRangeChange(rangeKey)}
                aria-pressed={isActive}
                className={`min-h-[30px] px-2.5 py-1 rounded-sm font-label text-label-sm transition-all duration-state-change ease-state-change ${
                  isActive
                    ? 'bg-light-surface text-light-on-surface shadow-bento font-semibold'
                    : 'text-light-on-surface-variant hover:text-light-on-surface font-medium'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* SVG Area Chart */}
      {!data.length ? (
        <EmptyState
          icon="show_chart"
          title={t('common.noData', 'No data available')}
          className="py-10"
        />
      ) : (
        <div className="w-full min-w-0 relative overflow-x-auto no-scrollbar">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={t('finance.overview.monthlyTrend')}
            className="w-full min-w-[440px] sm:min-w-0 h-52 sm:h-56 block overflow-visible"
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id="financeQuotedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgb(var(--ui-primary-rgb))" stopOpacity="0.22" />
                <stop offset="100%" stopColor="rgb(var(--ui-primary-rgb))" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id="financeCollectedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--ui-success)" stopOpacity="0.16" />
                <stop offset="100%" stopColor="var(--ui-success)" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {yLabels.map((yl, i) => (
              <g key={i}>
                <line
                  x1={padding.left}
                  y1={yl.y}
                  x2={width - padding.right}
                  y2={yl.y}
                  stroke="var(--ui-border-hairline)"
                  strokeWidth={1}
                />
                <text
                  x={padding.left - 8}
                  y={yl.y + 4}
                  textAnchor="end"
                  fontFamily="JetBrains Mono, monospace"
                  fontSize="11"
                  fill="var(--ui-text-muted)"
                >
                  {formatCompactAxisValue(yl.val)}
                </text>
              </g>
            ))}

            {quotedArea && <path d={quotedArea} fill="url(#financeQuotedGrad)" />}
            {collectedArea && <path d={collectedArea} fill="url(#financeCollectedGrad)" />}

            {quotedPath && (
              <path
                d={quotedPath}
                fill="none"
                stroke="rgb(var(--ui-primary-rgb))"
                strokeWidth={2.5}
                strokeLinecap="round"
              />
            )}
            {collectedPath && (
              <path
                d={collectedPath}
                fill="none"
                stroke="var(--ui-success)"
                strokeWidth={2.5}
                strokeLinecap="round"
              />
            )}

            {activePoint && (
              <g>
                <line
                  x1={activePoint.x}
                  y1={padding.top}
                  x2={activePoint.x}
                  y2={baselineY}
                  stroke="var(--ui-text-muted)"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  opacity={0.7}
                />
                <circle
                  cx={activePoint.x}
                  cy={activePoint.yQ}
                  r={4.5}
                  fill="rgb(var(--ui-primary-rgb))"
                  stroke="var(--ui-bg-surface)"
                  strokeWidth={1.75}
                />
                <circle
                  cx={activePoint.x}
                  cy={activePoint.yC}
                  r={4.5}
                  fill="var(--ui-success)"
                  stroke="var(--ui-bg-surface)"
                  strokeWidth={1.75}
                />
              </g>
            )}

            {points.length === 1 && (
              <g>
                <circle
                  cx={points[0].x}
                  cy={points[0].yQ}
                  r={4.5}
                  fill="rgb(var(--ui-primary-rgb))"
                  stroke="var(--ui-bg-surface)"
                  strokeWidth={1.75}
                />
                <circle
                  cx={points[0].x}
                  cy={points[0].yC}
                  r={4.5}
                  fill="var(--ui-success)"
                  stroke="var(--ui-bg-surface)"
                  strokeWidth={1.75}
                />
              </g>
            )}

            {points.map((p, i) => {
              if (points.length > 8 && i % 2 !== 0 && i !== points.length - 1) return null;
              return (
                <text
                  key={p.month}
                  x={p.x}
                  y={baselineY + 18}
                  textAnchor="middle"
                  fontFamily="Inter, sans-serif"
                  fontSize="11"
                  fontWeight={hoveredIdx === i ? 700 : 500}
                  fill={hoveredIdx === i ? 'var(--ui-text-primary)' : 'var(--ui-text-muted)'}
                >
                  {xLabels[i]}
                </text>
              );
            })}
          </svg>

          {/* Interactive Tooltip */}
          {activePoint && (
            <div
              style={{
                left: `${Math.min(Math.max((activePoint.x / width) * 100, 20), 75)}%`,
              }}
              className="absolute top-2 -translate-x-1/2 bg-light-surface border border-hairline-border rounded-md p-3 shadow-bento-lg pointer-events-none z-10 min-w-[195px] space-y-1.5"
            >
              <div className="font-headline text-label-lg font-bold text-light-on-surface border-b border-hairline-border pb-1">
                {activeLabel}
              </div>
              <div className="space-y-1 font-body text-body-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-light-primary font-medium">
                    {t('finance.overview.quoted')}:
                  </span>
                  <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                    {formatCurrency(activePoint.quoted, currency, localeCode)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-stage-emerald-text font-medium">
                    {t('finance.overview.collectedPaid')}:
                  </span>
                  <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                    {formatCurrency(activePoint.collected, currency, localeCode)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-5 pt-1 font-body text-body-sm text-light-on-surface-variant">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-light-primary shrink-0" />
          <span>{t('finance.overview.revenueQuoted')}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-success shrink-0" />
          <span>{t('finance.overview.collectionsPaid')}</span>
        </span>
      </div>
    </BentoCard>
  );
};
