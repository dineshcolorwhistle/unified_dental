import React from 'react';
import { useTranslation } from 'react-i18next';
import { Filter, Percent } from 'lucide-react';
import type { ClinicPaymentDistribution } from '../../services/finance.service';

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
  const size = 166;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = 72;
  const innerR = 51;

  const total = data.totalAppointments || 0;
  const safeTotal = total > 0 ? total : 1;

  const segments = [
    {
      key: 'paid',
      count: data.paidCount,
      pct: data.paidPercentage,
      color: '#10b981',
      label: t('finance.clinic.charts.paidSettled'),
    },
    {
      key: 'partial',
      count: data.partialCount,
      pct: data.partialPercentage,
      color: '#f59e0b',
      label: t('finance.clinic.charts.partiallyPaid'),
    },
    {
      key: 'unpaid',
      count: data.pendingUnpaidCount,
      pct: data.pendingUnpaidPercentage,
      color: '#ef4444',
      label: t('finance.clinic.charts.completedUnpaid'),
    },
    {
      key: 'scheduled',
      count: data.scheduledOrActiveCount,
      pct: data.scheduledPercentage,
      color: '#6366f1',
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
    <div
      className="card chart-card-responsive"
      style={{
        padding: '20px 22px',
        borderRadius: '16px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '14px',
        minWidth: 0,
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <div
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '9px',
            backgroundColor: 'rgba(139, 92, 246, 0.12)',
            color: '#7c3aed',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Percent size={15} />
        </div>
        <span style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
          {t('finance.clinic.charts.paymentDistributionTitle')}
        </span>
      </div>

      {/* Centered Donut */}
      <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0' }}>
        <div style={{ position: 'relative', width: `${size}px`, height: `${size}px`, flexShrink: 0 }}>
          <svg viewBox={`0 0 ${size} ${size}`} style={{ width: '100%', height: '100%' }}>
            <circle
              cx={cx}
              cy={cy}
              r={(outerR + innerR) / 2}
              fill="none"
              stroke="var(--border-subtle, #f1f5f9)"
              strokeWidth={outerR - innerR}
            />
            {total > 0 &&
              arcPaths.map((seg) =>
                seg.d ? <path key={seg.key} d={seg.d} fill={seg.color} /> : null,
              )}
          </svg>

          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              pointerEvents: 'none',
            }}
          >
            <span style={{ fontSize: '21px', fontWeight: 800, color: 'var(--text-heading)', lineHeight: 1.1 }}>
              {collectionRate}%
            </span>
            <span style={{ fontSize: '10.5px', fontWeight: 600, color: 'var(--text-muted)', marginTop: '2px' }}>
              {t('finance.clinic.charts.collectionRate')}
            </span>
          </div>
        </div>
      </div>

      {/* Segment Legend */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {segments.map((seg) => (
          <div
            key={seg.key}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '12.5px',
              gap: '8px',
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
              <span
                style={{
                  width: '9px',
                  height: '9px',
                  borderRadius: '50%',
                  backgroundColor: seg.color,
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  color: 'var(--text-main)',
                  fontWeight: 600,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {seg.label}
              </span>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
              <strong style={{ color: 'var(--text-heading)' }}>{seg.count}</strong>
              <span style={{ color: 'var(--text-muted)', fontSize: '11.5px' }}>({seg.pct}%)</span>
            </div>
          </div>
        ))}
      </div>

      {/* Action Footer */}
      {onJumpToCompletedPending && (
        <button
          type="button"
          onClick={onJumpToCompletedPending}
          style={{
            width: '100%',
            minHeight: '40px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            padding: '8px 12px',
            borderRadius: '10px',
            border: '1px solid rgba(239, 68, 68, 0.28)',
            backgroundColor: 'rgba(239, 68, 68, 0.08)',
            color: '#ef4444',
            fontSize: '12.5px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <Filter size={13} />
          <span>{t('finance.clinic.charts.filterCompletedPending')}</span>
          {completedPendingCount > 0 && (
            <span
              style={{
                padding: '1px 7px',
                borderRadius: '999px',
                backgroundColor: '#ef4444',
                color: '#fff',
                fontSize: '11px',
                fontWeight: 800,
              }}
            >
              {completedPendingCount}
            </span>
          )}
        </button>
      )}
    </div>
  );
};
