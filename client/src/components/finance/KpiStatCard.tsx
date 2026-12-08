import React from 'react';
import { IconWell, normalizeStageVariant, type AlertOrStageVariant } from '../ui';

export interface MiniSparklineProps {
  values: number[];
  color?: string;
}

export const MiniSparkline: React.FC<MiniSparklineProps> = ({
  values,
  color = 'rgb(var(--ui-primary-rgb))',
}) => {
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
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="block shrink-0"
      aria-hidden="true"
    >
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export interface MiniProgressRingProps {
  percentage: number;
  color?: string;
}

export const MiniProgressRing: React.FC<MiniProgressRingProps> = ({
  percentage,
  color = 'rgb(var(--ui-primary-rgb))',
}) => {
  const size = 24;
  const stroke = 3;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, percentage || 0));
  const offset = c - (clamped / 100) * c;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="block shrink-0"
      aria-hidden="true"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--ui-border-hairline)"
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
  valueClassName?: string;
  icon: React.ReactNode;
  iconColor?: string;
  iconBg?: string;
  iconVariant?: AlertOrStageVariant;
  footerLeft: React.ReactNode;
  footerRight?: React.ReactNode;
  onClick?: () => void;
  title?: string;
}

export const KpiStatCard: React.FC<KpiStatCardProps> = ({
  label,
  value,
  valueColor,
  valueClassName = '',
  icon,
  iconColor,
  iconBg,
  iconVariant = 'blue',
  footerLeft,
  footerRight,
  onClick,
  title,
}) => {
  const interactiveClasses = onClick
    ? 'cursor-pointer hover:border-light-primary/50 hover:shadow-md active:scale-[0.99]'
    : '';

  return (
    <article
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
      className={`bg-light-surface rounded-lg border border-hairline-border p-4 shadow-bento flex flex-col justify-between gap-3 min-w-0 transition-all duration-state-change ease-state-change ${interactiveClasses}`.trim()}
    >
      <div className="space-y-2.5 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider font-semibold leading-tight truncate">
            {label}
          </span>

          {iconColor || iconBg ? (
            <span
              className="w-9 h-9 rounded-md flex items-center justify-center shrink-0"
              style={{
                backgroundColor: iconBg,
                color: iconColor,
              }}
            >
              {icon}
            </span>
          ) : (
            <IconWell
              icon={icon}
              variant={normalizeStageVariant(iconVariant)}
              size="md"
            />
          )}
        </div>

        <div
          className={`font-display text-2xl sm:text-[26px] font-bold tabular-nums leading-tight break-words ${
            valueClassName || 'text-light-on-surface'
          }`}
          style={valueColor ? { color: valueColor } : undefined}
        >
          {value}
        </div>
      </div>

      <div className="pt-2.5 border-t border-hairline-border flex items-center justify-between gap-2 font-body text-body-sm min-h-[26px]">
        <div className="min-w-0">{footerLeft}</div>
        {footerRight !== undefined && <div className="shrink-0">{footerRight}</div>}
      </div>
    </article>
  );
};
