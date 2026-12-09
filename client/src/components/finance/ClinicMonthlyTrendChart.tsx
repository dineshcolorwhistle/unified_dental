import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ClinicMonthlyTrendPoint, TrendRange } from '../../services/finance.service';
import { formatCurrency } from '../../core/utils/dateUtils';
import { BentoCard, EmptyState, IconWell } from '../ui';
import {
  buildSmoothBezierPath,
  computeNiceAxisCeiling,
  formatCompactAxisValue,
} from './chartUtils';

interface Props {
  data: ClinicMonthlyTrendPoint[];
  trendRange: TrendRange;
  onTrendRangeChange: (range: TrendRange) => void;
  currency?: string;
}

export const ClinicMonthlyTrendChart: React.FC<Props> = ({
  data,
  trendRange,
  onTrendRangeChange,
  currency = 'MXN',
}) => {
  const { t, i18n } = useTranslation();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(760);

  const localeCode = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const dateLocale = i18n.language?.startsWith('es') ? 'es-MX' : 'en-US';

  const hasData = data.length > 0;

  useLayoutEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;

    const measure = () => {
      const nextWidth = Math.floor(el.clientWidth);
      if (nextWidth > 0) {
        setContainerWidth((prev) => (prev === nextWidth ? prev : nextWidth));
      }
    };

    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [hasData]);

  const minChartWidth = 440;
  const width = Math.max(minChartWidth, containerWidth);
  const isScrollableMobile = containerWidth > 0 && containerWidth < minChartWidth;
  const isCompact = containerWidth > 0 && containerWidth < 640;
  const height = isCompact ? 220 : 272;
  const padding = { top: 20, right: 24, bottom: 30, left: 54 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;
  const baselineY = padding.top + chartH;

  const { niceMax, points, xLabels } = useMemo(() => {
    if (!data.length) {
      return { niceMax: 100, points: [], xLabels: [] };
    }
    const rawMax = Math.max(
      ...data.flatMap((d) => [d.quoted, d.collected, d.outflows]),
      100,
    );
    const computedMax = computeNiceAxisCeiling(rawMax, 100);

    const pts = data.map((d, i) => {
      const x =
        data.length === 1
          ? padding.left + chartW / 2
          : padding.left + (i / (data.length - 1)) * chartW;
      const qY = padding.top + chartH - (d.quoted / computedMax) * chartH;
      const cY = padding.top + chartH - (d.collected / computedMax) * chartH;
      const oY = padding.top + chartH - (d.outflows / computedMax) * chartH;

      const [yr, mo] = d.month.split('-').map((n) => parseInt(n, 10));
      const dt = new Date(yr, mo - 1, 15);
      const shortLabel = dt.toLocaleDateString(dateLocale, { month: 'short' });
      const longLabel = dt.toLocaleDateString(dateLocale, { month: 'long', year: 'numeric' });

      return {
        ...d,
        x,
        qY,
        cY,
        oY,
        shortLabel: shortLabel.charAt(0).toUpperCase() + shortLabel.slice(1).replace('.', ''),
        longLabel: longLabel.charAt(0).toUpperCase() + longLabel.slice(1),
      };
    });

    const step = data.length > 8 && width < 680 ? 2 : 1;
    const labels = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);

    return { niceMax: computedMax, points: pts, xLabels: labels };
  }, [data, width, chartW, chartH, padding.left, padding.top, dateLocale]);

  const quotedPath = useMemo(
    () =>
      buildSmoothBezierPath(
        points.map((p) => ({ x: p.x, y: p.qY })),
        padding.top,
        baselineY,
      ),
    [points, padding.top, baselineY],
  );

  const collectedPath = useMemo(
    () =>
      buildSmoothBezierPath(
        points.map((p) => ({ x: p.x, y: p.cY })),
        padding.top,
        baselineY,
      ),
    [points, padding.top, baselineY],
  );

  const outflowsPath = useMemo(
    () =>
      buildSmoothBezierPath(
        points.map((p) => ({ x: p.x, y: p.oY })),
        padding.top,
        baselineY,
      ),
    [points, padding.top, baselineY],
  );

  const quotedArea = useMemo(() => {
    if (!quotedPath || !points.length) return '';
    return `${quotedPath} L ${points[points.length - 1].x.toFixed(2)} ${baselineY} L ${points[0].x.toFixed(2)} ${baselineY} Z`;
  }, [quotedPath, points, baselineY]);

  const collectedArea = useMemo(() => {
    if (!collectedPath || !points.length) return '';
    return `${collectedPath} L ${points[points.length - 1].x.toFixed(2)} ${baselineY} L ${points[0].x.toFixed(2)} ${baselineY} Z`;
  }, [collectedPath, points, baselineY]);

  const yLabels = useMemo(
    () =>
      [0, 0.25, 0.5, 0.75, 1].map((f) => ({
        val: niceMax * f,
        y: padding.top + chartH - f * chartH,
      })),
    [niceMax, chartH, padding.top],
  );

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current || !points.length) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (!rect.width) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    let closestIdx = 0;
    let minDist = Infinity;
    points.forEach((p, idx) => {
      const dist = Math.abs(p.x - svgX);
      if (dist < minDist) {
        minDist = dist;
        closestIdx = idx;
      }
    });
    setHoveredIdx(closestIdx);
  };

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;
  const hasAnyValues = points.some((p) => p.quoted > 0 || p.collected > 0 || p.outflows > 0);

  return (
    <BentoCard
      padding="md"
      className="flex flex-col justify-between gap-4 min-w-0 h-full relative"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <IconWell icon="show_chart" variant="blue" size="md" />
          <div className="min-w-0">
            <h2 className="font-headline text-headline-md text-light-on-surface leading-snug truncate">
              {t('finance.clinic.charts.monthlyTrendTitle')}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant truncate">
              {t('finance.clinic.charts.monthlyTrendSubtitle')}
            </p>
          </div>
        </div>

        {/* Range Switcher */}
        <div
          role="group"
          aria-label={t('finance.clinic.charts.monthlyTrendTitle')}
          className="inline-flex ui-segmented-track shrink-0"
        >
          {(['3M', '6M', '1Y'] as TrendRange[]).map((rng) => {
            const isActive = trendRange === rng;
            return (
              <button
                key={rng}
                type="button"
                onClick={() => onTrendRangeChange(rng)}
                aria-pressed={isActive}
                className={`ui-segmented-btn min-h-[36px] sm:min-h-[30px] px-2.5 py-1 text-label-sm ${
                  isActive ? 'ui-segmented-btn-active' : 'ui-segmented-btn-inactive'
                }`}
              >
                {rng}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chart Area */}
      {!points.length ? (
        <EmptyState
          icon="show_chart"
          title={t('finance.clinic.charts.noTrendData')}
          className="py-10"
        />
      ) : (
        <div className="w-full min-w-0 flex-1 flex flex-col justify-center relative">
          <div
            ref={chartContainerRef}
            className="w-full min-w-0 overflow-x-auto no-scrollbar"
          >
            <svg
              ref={svgRef}
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label={t('finance.clinic.charts.monthlyTrendTitle')}
              style={{
                width: isScrollableMobile ? `${width}px` : '100%',
                height: `${height}px`,
              }}
              className="block overflow-visible"
              onMouseMove={handleMouseMove}
              onMouseLeave={() => setHoveredIdx(null)}
            >
            <defs>
              <linearGradient id="clinicQuotedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgb(var(--ui-primary-rgb))" stopOpacity="0.22" />
                <stop offset="100%" stopColor="rgb(var(--ui-primary-rgb))" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id="clinicCollectedGrad" x1="0" y1="0" x2="0" y2="1">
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

            {quotedArea && <path d={quotedArea} fill="url(#clinicQuotedGrad)" />}
            {collectedArea && <path d={collectedArea} fill="url(#clinicCollectedGrad)" />}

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
            {outflowsPath && (
              <path
                d={outflowsPath}
                fill="none"
                stroke="rgb(var(--ui-error-rgb))"
                strokeWidth={2}
                strokeDasharray="5 4"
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
                  cy={activePoint.qY}
                  r={4.5}
                  fill="rgb(var(--ui-primary-rgb))"
                  stroke="var(--ui-bg-surface)"
                  strokeWidth={1.75}
                />
                <circle
                  cx={activePoint.x}
                  cy={activePoint.cY}
                  r={4.5}
                  fill="var(--ui-success)"
                  stroke="var(--ui-bg-surface)"
                  strokeWidth={1.75}
                />
                <circle
                  cx={activePoint.x}
                  cy={activePoint.oY}
                  r={4.5}
                  fill="rgb(var(--ui-error-rgb))"
                  stroke="var(--ui-bg-surface)"
                  strokeWidth={1.75}
                />
              </g>
            )}

            {points.length === 1 && (
              <g>
                <circle
                  cx={points[0].x}
                  cy={points[0].qY}
                  r={4.5}
                  fill="rgb(var(--ui-primary-rgb))"
                  stroke="var(--ui-bg-surface)"
                  strokeWidth={1.75}
                />
                <circle
                  cx={points[0].x}
                  cy={points[0].cY}
                  r={4.5}
                  fill="var(--ui-success)"
                  stroke="var(--ui-bg-surface)"
                  strokeWidth={1.75}
                />
                <circle
                  cx={points[0].x}
                  cy={points[0].oY}
                  r={4.5}
                  fill="rgb(var(--ui-error-rgb))"
                  stroke="var(--ui-bg-surface)"
                  strokeWidth={1.75}
                />
              </g>
            )}

            {xLabels.map((xl) => {
              const isHighlighted = hoveredIdx !== null && points[hoveredIdx]?.month === xl.month;
              return (
                <text
                  key={xl.month}
                  x={xl.x}
                  y={baselineY + 18}
                  textAnchor="middle"
                  fontFamily="Inter, sans-serif"
                  fontSize="11"
                  fontWeight={isHighlighted ? 700 : 500}
                  fill={isHighlighted ? 'var(--ui-text-primary)' : 'var(--ui-text-muted)'}
                >
                  {xl.shortLabel}
                </text>
              );
            })}
          </svg>
          </div>

          {/* Interactive Tooltip */}
          {activePoint && (
            <div
              style={{
                left: `${Math.min(Math.max((activePoint.x / width) * 100, 18), 82)}%`,
              }}
              className="absolute top-2 -translate-x-1/2 bg-light-surface border border-hairline-border rounded-md p-3 shadow-bento-lg pointer-events-none z-10 min-w-[210px] space-y-1.5"
            >
              <div className="font-headline text-label-lg font-bold text-light-on-surface border-b border-hairline-border pb-1">
                {activePoint.longLabel}
              </div>
              <div className="space-y-1 font-body text-body-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-light-primary font-medium">
                    {t('finance.clinic.charts.quoted')}:
                  </span>
                  <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                    {formatCurrency(activePoint.quoted, currency, localeCode)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-stage-emerald-text font-medium">
                    {t('finance.clinic.charts.collected')}:
                  </span>
                  <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                    {formatCurrency(activePoint.collected, currency, localeCode)}
                  </span>
                </div>
                {activePoint.inventorySalesCollected > 0 && (
                  <div className="flex items-center justify-between gap-3 text-label-sm text-light-on-surface-variant">
                    <span>{t('finance.clinic.charts.directInvSalesLabel')}:</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(activePoint.inventorySalesCollected, currency, localeCode)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-light-error font-medium">
                    {t('finance.clinic.charts.outflows')}:
                  </span>
                  <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                    {formatCurrency(activePoint.outflows, currency, localeCode)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 text-label-sm text-light-on-surface-variant pt-0.5 border-t border-hairline-border">
                  <span>
                    {t('finance.clinic.charts.expensesLabel')} /{' '}
                    {t('finance.clinic.charts.inventoryCostLabel')}:
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(activePoint.expenses, currency, localeCode)} /{' '}
                    {formatCurrency(activePoint.inventoryCost, currency, localeCode)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {!hasAnyValues && (
            <p className="text-center font-body text-body-sm text-light-on-surface-variant mt-1">
              {t('finance.clinic.charts.noTrendData')}
            </p>
          )}
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-5 pt-1 font-body text-body-sm text-light-on-surface-variant">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-light-primary shrink-0" />
          <span>{t('finance.clinic.charts.quoted')}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-success shrink-0" />
          <span>{t('finance.clinic.charts.collected')}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-0.5 border-t-2 border-dashed border-light-error shrink-0" />
          <span>{t('finance.clinic.charts.outflows')}</span>
        </span>
      </div>
    </BentoCard>
  );
};
