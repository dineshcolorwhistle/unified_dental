import React from 'react';
import { useTranslation } from 'react-i18next';
import { Filter, Percent } from 'lucide-react';
import type { PaymentDistribution } from '../../services/finance.service';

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
  const size = 166;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = 72;
  const innerR = 51;

  const total = data.totalOrders || 0;
  const safeTotal = total > 0 ? total : 1;
  const paidAngle = (data.paidCount / safeTotal) * 360;
  const pendingAngle = (data.pendingCount / safeTotal) * 360;

  const polarToCartesian = (cxP: number, cyP: number, r: number, angleDeg: number) => {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return { x: cxP + r * Math.cos(rad), y: cyP + r * Math.sin(rad) };
  };

  const describeArc = (startAngle: number, endAngle: number) => {
    const sweep = endAngle - startAngle;
    if (sweep <= 0.1) return '';
    if (sweep >= 359.9) {
      const half = startAngle + 180;
      return describeArc(startAngle, half) + ' ' + describeArc(half, startAngle + 359.99);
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

  const paidColor = '#2563eb';
  const pendingColor = '#ef4444';
  const bgRing = 'var(--border-subtle, #f1f5f9)';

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
      {/* Card Header */}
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
          {t('finance.overview.paymentDistributionTitle')}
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
              stroke={bgRing}
              strokeWidth={outerR - innerR}
            />

            {total > 0 && data.paidCount > 0 && (
              <path d={describeArc(0, paidAngle)} fill={paidColor} />
            )}

            {total > 0 && data.pendingCount > 0 && (
              <path d={describeArc(paidAngle, paidAngle + pendingAngle)} fill={pendingColor} />
            )}
          </svg>

          {/* Center Readout */}
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              textAlign: 'center',
              width: '92px',
            }}
          >
            <div
              style={{
                fontSize: '9px',
                fontWeight: 700,
                color: 'var(--text-muted)',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              {t('finance.overview.totalCases')}
            </div>
            <div
              style={{
                fontSize: '23px',
                fontWeight: 800,
                color: 'var(--text-heading)',
                lineHeight: 1.15,
                marginTop: '1px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {data.totalOrders}
            </div>
            <div
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#2563eb',
                marginTop: '1px',
              }}
            >
              {collectionPercentage}%
            </div>
          </div>
        </div>
      </div>

      {/* Breakdown Rows */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            padding: '10px 12px',
            borderRadius: '10px',
            backgroundColor: 'var(--bg-surface-muted, var(--bg-app))',
            border: '1px solid var(--border-subtle, var(--border-color))',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: pendingColor, flexShrink: 0 }} />
            <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)' }}>
              {t('finance.overview.pendingPayment')}
            </span>
          </div>
          <span style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text-heading)', whiteSpace: 'nowrap' }}>
            {t('finance.overview.casesWithPercent', {
              count: data.pendingCount,
              percent: data.pendingPercentage,
            })}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            padding: '10px 12px',
            borderRadius: '10px',
            backgroundColor: 'var(--bg-surface-muted, var(--bg-app))',
            border: '1px solid var(--border-subtle, var(--border-color))',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: paidColor, flexShrink: 0 }} />
            <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)' }}>
              {t('finance.overview.paidWorkOrders')}
            </span>
          </div>
          <span style={{ fontSize: '12.5px', fontWeight: 700, color: 'var(--text-heading)', whiteSpace: 'nowrap' }}>
            {t('finance.overview.casesWithPercent', {
              count: data.paidCount,
              percent: data.paidPercentage,
            })}
          </span>
        </div>
      </div>

      {/* Bottom Filter Unpaid Accounts Button */}
      {onFilterUnpaidAccounts && (
        <button
          type="button"
          onClick={onFilterUnpaidAccounts}
          style={{
            width: '100%',
            minHeight: '40px',
            padding: '8px 14px',
            borderRadius: '10px',
            border: '1px solid var(--border-color)',
            backgroundColor: 'var(--bg-surface)',
            color: '#2563eb',
            fontSize: '12.5px',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '7px',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <Filter size={14} />
          <span>{t('finance.overview.filterUnpaidAccounts')}</span>
        </button>
      )}
    </div>
  );
};
