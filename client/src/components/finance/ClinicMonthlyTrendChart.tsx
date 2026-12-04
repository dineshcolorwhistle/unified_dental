import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TrendingUp } from 'lucide-react';
import type { ClinicMonthlyTrendPoint, TrendRange } from '../../services/finance.service';
import { formatCurrency } from '../../core/utils/dateUtils';

interface Props {
  data: ClinicMonthlyTrendPoint[];
  trendRange: TrendRange;
  onTrendRangeChange: (range: TrendRange) => void;
  currency?: string;
}

function formatCompactAxisValue(val: number): string {
  if (val === 0) return '$0';
  if (val >= 1_000_000) {
    const m = val / 1_000_000;
    return `$${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (val >= 1_000) {
    const k = val / 1_000;
    return `$${k >= 10 || k % 1 === 0 ? Math.round(k) : k.toFixed(1)}k`;
  }
  return `$${Math.round(val)}`;
}

function buildSmoothBezierPath(
  pts: Array<{ x: number; y: number }>,
  minY: number,
  maxY: number,
): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;

  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;

  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const tension = 0.22;
    const cp1x = p1.x + (p2.x - p0.x) * tension;
    const cp1y = clampY(p1.y + (p2.y - p0.y) * tension);
    const cp2x = p2.x - (p3.x - p1.x) * tension;
    const cp2y = clampY(p2.y - (p3.y - p1.y) * tension);

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  return d;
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

  const localeCode = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const dateLocale = i18n.language?.startsWith('es') ? 'es-MX' : 'en-US';

  const width = 640;
  const height = 240;
  const padding = { top: 20, right: 24, bottom: 32, left: 54 };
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
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
    const normalized = rawMax / magnitude;
    let roundedTop = 1;
    if (normalized <= 1.2) roundedTop = 1.2;
    else if (normalized <= 1.5) roundedTop = 1.5;
    else if (normalized <= 2) roundedTop = 2;
    else if (normalized <= 2.5) roundedTop = 2.5;
    else if (normalized <= 3) roundedTop = 3;
    else if (normalized <= 4) roundedTop = 4;
    else if (normalized <= 5) roundedTop = 5;
    else if (normalized <= 6) roundedTop = 6;
    else if (normalized <= 8) roundedTop = 8;
    else roundedTop = 10;

    const computedMax = Math.max(roundedTop * magnitude, rawMax * 1.08);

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

    const step = data.length > 8 ? 2 : 1;
    const labels = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);

    return { niceMax: computedMax, points: pts, xLabels: labels };
  }, [data, chartW, chartH, padding.left, padding.top, dateLocale]);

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
    () => [0, 0.25, 0.5, 0.75, 1].map((f) => ({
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
    <div
      className="card chart-card-responsive"
      style={{
        padding: '20px 22px',
        borderRadius: '16px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '12px',
        minWidth: 0,
        position: 'relative',
      }}
    >
      {/* Header Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '9px',
              backgroundColor: 'rgba(37, 99, 235, 0.1)',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <TrendingUp size={16} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
              {t('finance.clinic.charts.monthlyTrendTitle')}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
              {t('finance.clinic.charts.monthlyTrendSubtitle')}
            </div>
          </div>
        </div>

        {/* Window Pills */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            backgroundColor: 'var(--bg-surface-muted, var(--bg-app))',
            padding: '3px',
            borderRadius: '10px',
            border: '1px solid var(--border-subtle, var(--border-color))',
          }}
        >
          {(['3M', '6M', '1Y'] as TrendRange[]).map((rng) => {
            const isActive = trendRange === rng;
            return (
              <button
                key={rng}
                type="button"
                onClick={() => onTrendRangeChange(rng)}
                style={{
                  padding: '5px 11px',
                  borderRadius: '7px',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                  backgroundColor: isActive ? 'var(--bg-card)' : 'transparent',
                  color: isActive ? '#2563eb' : 'var(--text-muted)',
                  boxShadow: isActive ? 'var(--shadow-sm)' : 'none',
                  transition: 'all 0.15s ease',
                  minHeight: '30px',
                }}
              >
                {rng}
              </button>
            );
          })}
        </div>
      </div>

      {/* Chart SVG */}
      {!points.length ? (
        <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
          {t('finance.clinic.charts.noTrendData')}
        </div>
      ) : (
        <div style={{ width: '100%', minWidth: 0, position: 'relative' }}>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id="clinicQuotedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563eb" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id="clinicCollectedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {yLabels.map((yl, i) => (
              <g key={i}>
                <line
                  x1={padding.left}
                  y1={yl.y}
                  x2={width - padding.right}
                  y2={yl.y}
                  stroke="var(--border-color, #e2e8f0)"
                  strokeWidth={0.75}
                  strokeDasharray={i === 0 ? undefined : '3,3'}
                  opacity={0.7}
                />
                <text
                  x={padding.left - 8}
                  y={yl.y + 3.5}
                  textAnchor="end"
                  fontSize="10"
                  fontWeight={500}
                  fill="var(--text-muted)"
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
                stroke="#2563eb"
                strokeWidth={2.25}
                strokeLinecap="round"
              />
            )}
            {collectedPath && (
              <path
                d={collectedPath}
                fill="none"
                stroke="#10b981"
                strokeWidth={2.25}
                strokeLinecap="round"
              />
            )}
            {outflowsPath && (
              <path
                d={outflowsPath}
                fill="none"
                stroke="#ef4444"
                strokeWidth={2}
                strokeDasharray="5,4"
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
                  stroke="var(--text-subtle, #94a3b8)"
                  strokeWidth={1}
                  strokeDasharray="3,3"
                />
                <circle cx={activePoint.x} cy={activePoint.qY} r={4.5} fill="#2563eb" stroke="#fff" strokeWidth={1.5} />
                <circle cx={activePoint.x} cy={activePoint.cY} r={4.5} fill="#10b981" stroke="#fff" strokeWidth={1.5} />
                <circle cx={activePoint.x} cy={activePoint.oY} r={4.5} fill="#ef4444" stroke="#fff" strokeWidth={1.5} />
              </g>
            )}

            {xLabels.map((xl) => (
              <text
                key={xl.month}
                x={xl.x}
                y={baselineY + 18}
                textAnchor="middle"
                fontSize="10.5"
                fontWeight={hoveredIdx !== null && points[hoveredIdx]?.month === xl.month ? 700 : 500}
                fill={hoveredIdx !== null && points[hoveredIdx]?.month === xl.month ? 'var(--text-heading)' : 'var(--text-muted)'}
              >
                {xl.shortLabel}
              </text>
            ))}
          </svg>

          {/* Interactive Hover Tooltip */}
          {activePoint && (
            <div
              style={{
                position: 'absolute',
                top: '8px',
                left: `${Math.min(Math.max((activePoint.x / width) * 100, 18), 72)}%`,
                transform: 'translateX(-50%)',
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                borderRadius: '10px',
                padding: '10px 12px',
                boxShadow: 'var(--shadow-lg, 0 10px 25px rgba(0,0,0,0.12))',
                pointerEvents: 'none',
                zIndex: 10,
                minWidth: '205px',
                fontSize: '12px',
              }}
            >
              <div style={{ fontWeight: 800, color: 'var(--text-heading)', marginBottom: '6px' }}>
                {activePoint.longLabel}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                  <span style={{ color: '#2563eb', fontWeight: 600 }}>{t('finance.clinic.charts.quoted')}:</span>
                  <strong style={{ color: 'var(--text-heading)' }}>
                    {formatCurrency(activePoint.quoted, currency, localeCode)}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                  <span style={{ color: '#10b981', fontWeight: 600 }}>{t('finance.clinic.charts.collected')}:</span>
                  <strong style={{ color: 'var(--text-heading)' }}>
                    {formatCurrency(activePoint.collected, currency, localeCode)}
                  </strong>
                </div>
                {activePoint.inventorySalesCollected > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '11px', color: 'var(--text-muted)' }}>
                    <span>{t('finance.clinic.charts.directInvSalesLabel')}:</span>
                    <span>{formatCurrency(activePoint.inventorySalesCollected, currency, localeCode)}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                  <span style={{ color: '#ef4444', fontWeight: 600 }}>{t('finance.clinic.charts.outflows')}:</span>
                  <strong style={{ color: 'var(--text-heading)' }}>
                    {formatCurrency(activePoint.outflows, currency, localeCode)}
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '11px', color: 'var(--text-muted)' }}>
                  <span>
                    {t('finance.clinic.charts.expensesLabel')} / {t('finance.clinic.charts.inventoryCostLabel')}:
                  </span>
                  <span>
                    {formatCurrency(activePoint.expenses, currency, localeCode)} /{' '}
                    {formatCurrency(activePoint.inventoryCost, currency, localeCode)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {!hasAnyValues && (
            <div style={{ textAlign: 'center', fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
              {t('finance.clinic.charts.noTrendData')}
            </div>
          )}
        </div>
      )}

      {/* Legend */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '20px', flexWrap: 'wrap', paddingTop: '4px' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#2563eb' }} />
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
            {t('finance.clinic.charts.quoted')}
          </span>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#10b981' }} />
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
            {t('finance.clinic.charts.collected')}
          </span>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '12px', height: '2px', borderTop: '2px dashed #ef4444' }} />
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
            {t('finance.clinic.charts.outflows')}
          </span>
        </div>
      </div>
    </div>
  );
};
