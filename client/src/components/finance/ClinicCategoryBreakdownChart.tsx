import React from 'react';
import { formatCurrency } from '../../core/utils/dateUtils';

export interface BreakdownBarItem {
  key: string;
  label: string;
  amount: number;
  percentage: number;
  sublabel?: string;
  color: string;
}

interface Props {
  title: string;
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  headerRight?: React.ReactNode;
  items: BreakdownBarItem[];
  emptyMessage: string;
  currency: string;
  locale: string;
}

export const ClinicCategoryBreakdownChart: React.FC<Props> = ({
  title,
  icon,
  iconBg,
  iconColor,
  headerRight,
  items,
  emptyMessage,
  currency,
  locale,
}) => {
  return (
    <div
      className="card chart-card-responsive"
      style={{
        padding: '20px 22px',
        borderRadius: '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '9px',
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
          <span style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
            {title}
          </span>
        </div>
        {headerRight}
      </div>

      {!items.length ? (
        <div
          style={{
            padding: '32px 12px',
            textAlign: 'center',
            fontSize: '13px',
            color: 'var(--text-muted)',
          }}
        >
          {emptyMessage}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {items.map((item) => {
            const barWidth = Math.max(3, Math.min(100, item.percentage || 0));
            return (
              <div key={item.key} style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    justifyContent: 'space-between',
                    gap: '10px',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: '13px',
                        fontWeight: 700,
                        color: 'var(--text-heading)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.label}
                    </div>
                    {item.sublabel && (
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>
                        {item.sublabel}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'baseline', gap: '6px', flexShrink: 0 }}>
                    <strong style={{ fontSize: '13px', color: 'var(--text-heading)' }}>
                      {formatCurrency(item.amount, currency, locale)}
                    </strong>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                      ({item.percentage}%)
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    width: '100%',
                    height: '7px',
                    borderRadius: '999px',
                    backgroundColor: 'var(--bg-surface-muted, rgba(148,163,184,0.16))',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${item.amount > 0 ? barWidth : 0}%`,
                      height: '100%',
                      borderRadius: '999px',
                      backgroundColor: item.color,
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
