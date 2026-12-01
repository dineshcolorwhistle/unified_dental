import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TrendingUp } from 'lucide-react';
import type { MonthlyTrendPoint, TrendRange } from '../../services/finance.service';
import { formatCurrency } from '../../core/utils/dateUtils';

interface Props {
  data: MonthlyTrendPoint[];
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
  const height = 240;
  const padding = { top: 20, right: 24, bottom: 32, left: 52 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;
  const baselineY = padding.top + chartH;

  const { niceMax, points, xLabels } = useMemo(() => {
    if (!data.length) {
      return { niceMax: 100, points: [], xLabels: [] };
    }
    const rawMax = Math.max(...data.flatMap((d) => [d.quoted, d.collected]), 100);
    // Compute a clean 4-step ceiling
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

  const quotedPts = points.map((p) => ({ x: p.x, y: p.yQ }));
  const collectedPts = points.map((p) => ({ x: p.x, y: p.yC }));

  const quotedPath = buildSmoothBezierPath(quotedPts, padding.top, baselineY);
  const collectedPath = buildSmoothBezierPath(collectedPts, padding.top, baselineY);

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
    <div
      className="card chart-card-responsive"
      style={{
        padding: '20px 22px',
        borderRadius: '16px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        minWidth: 0,
      }}
    >
      {/* Header Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
          marginBottom: '12px',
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
            <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)', lineHeight: 1.25 }}>
              {t('finance.overview.monthlyTrend')}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {t('finance.overview.monthlyTrendSubtitle')}
            </div>
          </div>
        </div>

        {/* Range Switcher (3M | 6M | 1Y) */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            backgroundColor: 'var(--bg-surface-muted, var(--bg-app))',
            border: '1px solid var(--border-color)',
            borderRadius: '9px',
            padding: '3px',
            gap: '2px',
          }}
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
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                  backgroundColor: isActive ? 'var(--bg-card)' : 'transparent',
                  color: isActive ? '#2563eb' : 'var(--text-muted)',
                  boxShadow: isActive ? 'var(--shadow-sm)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* SVG Area Chart */}
      {!data.length ? (
        <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
          {t('common.noData', 'No data available')}
        </div>
      ) : (
        <div style={{ width: '100%', minWidth: 0 }}>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id="financeQuotedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563eb" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id="financeCollectedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal dashed grid lines + Y-axis labels */}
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

            {/* Area fills */}
            {quotedArea && <path d={quotedArea} fill="url(#financeQuotedGrad)" />}
            {collectedArea && <path d={collectedArea} fill="url(#financeCollectedGrad)" />}

            {/* Lines */}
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

            {/* Hovered vertical guide + dots */}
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
                <circle cx={activePoint.x} cy={activePoint.yQ} r={4.5} fill="#2563eb" stroke="#ffffff" strokeWidth={2} />
                <circle cx={activePoint.x} cy={activePoint.yC} r={4.5} fill="#10b981" stroke="#ffffff" strokeWidth={2} />
              </g>
            )}

            {/* Single data point fallback dots */}
            {points.length === 1 && (
              <g>
                <circle cx={points[0].x} cy={points[0].yQ} r={4.5} fill="#2563eb" stroke="#ffffff" strokeWidth={2} />
                <circle cx={points[0].x} cy={points[0].yC} r={4.5} fill="#10b981" stroke="#ffffff" strokeWidth={2} />
              </g>
            )}

            {/* X-axis labels */}
            {points.map((p, i) => {
              // When 12 months are shown (1Y), show every other month label to avoid crowding
              if (points.length > 8 && i % 2 !== 0 && i !== points.length - 1) return null;
              return (
                <text
                  key={p.month}
                  x={p.x}
                  y={baselineY + 18}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight={500}
                  fill="var(--text-muted)"
                >
                  {xLabels[i]}
                </text>
              );
            })}

            {/* Hover Tooltip */}
            {activePoint && (
              <g>
                <rect
                  x={Math.max(padding.left, Math.min(width - 178, activePoint.x - 86))}
                  y={Math.max(8, Math.min(baselineY - 64, activePoint.yQ - 58))}
                  width={172}
                  height={54}
                  rx={8}
                  fill="var(--bg-card)"
                  stroke="var(--border-color)"
                  strokeWidth={1}
                  filter="drop-shadow(0 6px 12px rgba(0,0,0,0.12))"
                />
                <text
                  x={Math.max(padding.left + 10, Math.min(width - 168, activePoint.x - 76))}
                  y={Math.max(24, Math.min(baselineY - 48, activePoint.yQ - 42))}
                  fontSize="10"
                  fontWeight={700}
                  fill="var(--text-heading)"
                >
                  {activeLabel}
                </text>
                <text
                  x={Math.max(padding.left + 10, Math.min(width - 168, activePoint.x - 76))}
                  y={Math.max(38, Math.min(baselineY - 34, activePoint.yQ - 28))}
                  fontSize="10"
                  fontWeight={600}
                  fill="#2563eb"
                >
                  {t('finance.overview.quoted') || 'Quoted'}: {formatCurrency(activePoint.quoted, currency, localeCode)}
                </text>
                <text
                  x={Math.max(padding.left + 10, Math.min(width - 168, activePoint.x - 76))}
                  y={Math.max(52, Math.min(baselineY - 20, activePoint.yQ - 14))}
                  fontSize="10"
                  fontWeight={600}
                  fill="#10b981"
                >
                  {t('finance.overview.collectedPaid') || 'Collected'}: {formatCurrency(activePoint.collected, currency, localeCode)}
                </text>
              </g>
            )}
          </svg>
        </div>
      )}

      {/* Bottom-left circular dot legend */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
          gap: '18px',
          marginTop: '10px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#2563eb', display: 'inline-block' }} />
          <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>
            {t('finance.overview.revenueQuoted')}
          </span>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#10b981', display: 'inline-block' }} />
          <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>
            {t('finance.overview.collectionsPaid')}
          </span>
        </div>
      </div>
    </div>
  );
};
