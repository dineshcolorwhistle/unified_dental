import React from 'react';

export interface MiniSparklineProps {
  values: number[];
  color: string;
}

export const MiniSparkline: React.FC<MiniSparklineProps> = ({ values, color }) => {
  const w = 52;
  const h = 18;
  const pad = 2;

  const series = values.length >= 2 ? values : [0, ...(values.length ? values : [0])];
  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min || 1;

  const pts = series.map((v, i) => {
    const x = pad + (i / Math.max(series.length - 1, 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return { x, y };
  });

  const path = pts
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: 'block', flexShrink: 0 }} aria-hidden="true">
      <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

export interface MiniProgressRingProps {
  percentage: number;
  color?: string;
}

export const MiniProgressRing: React.FC<MiniProgressRingProps> = ({
  percentage,
  color = '#2563eb',
}) => {
  const size = 22;
  const stroke = 3;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, percentage || 0));
  const offset = c - (clamped / 100) * c;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ display: 'block', flexShrink: 0 }} aria-hidden="true">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--border-color, #e2e8f0)"
        strokeWidth={stroke}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeDasharray={c}
        strokeDashoffset={offset}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
};

export interface KpiStatCardProps {
  label: string;
  value: string | number;
  valueColor?: string;
  icon: React.ReactNode;
  iconColor: string;
  iconBg: string;
  footerLeft: React.ReactNode;
  footerRight?: React.ReactNode;
  onClick?: () => void;
  title?: string;
}

export const KpiStatCard: React.FC<KpiStatCardProps> = ({
  label,
  value,
  valueColor,
  icon,
  iconColor,
  iconBg,
  footerLeft,
  footerRight,
  onClick,
  title,
}) => {
  return (
    <div
      className="card finance-kpi-card"
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      title={title}
      style={{
        padding: '16px 18px',
        borderRadius: '14px',
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-color)',
        boxShadow: 'var(--shadow-sm)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        minWidth: 0,
        cursor: onClick ? 'pointer' : 'default',
        transition: 'transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease',
      }}
    >
      <div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <span
            style={{
              fontSize: '10.5px',
              fontWeight: 700,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              lineHeight: 1.3,
            }}
          >
            {label}
          </span>
          <div
            style={{
              width: '30px',
              height: '30px',
              borderRadius: '8px',
              backgroundColor: iconBg,
              color: iconColor,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {icon}
          </div>
        </div>

        <div
          style={{
            fontSize: '22px',
            fontWeight: 800,
            color: valueColor || 'var(--text-heading)',
            marginTop: '10px',
            lineHeight: 1.2,
            fontVariantNumeric: 'tabular-nums',
            wordBreak: 'break-word',
          }}
        >
          {value}
        </div>
      </div>

      <div
        style={{
          marginTop: '12px',
          paddingTop: '10px',
          borderTop: '1px dashed var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          fontSize: '11.5px',
          minHeight: '24px',
        }}
      >
        <div style={{ minWidth: 0 }}>{footerLeft}</div>
        {footerRight !== undefined && <div style={{ flexShrink: 0 }}>{footerRight}</div>}
      </div>
    </div>
  );
};
