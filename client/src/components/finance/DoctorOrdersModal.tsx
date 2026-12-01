import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Users, CreditCard, CheckCircle2 } from 'lucide-react';
import { financeService, type DoctorOrdersResponse } from '../../services/finance.service';
import { formatCurrency } from '../../core/utils/dateUtils';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';

interface Props {
  doctorId: string;
  doctorName: string;
  clinicName: string | null;
  branchId?: string;
  moduleKey?: string;
  startDate?: string;
  endDate?: string;
  onClose: () => void;
  onRefresh?: () => void;
}

export const DoctorOrdersModal: React.FC<Props> = ({
  doctorId,
  doctorName,
  clinicName,
  branchId,
  moduleKey,
  startDate,
  endDate,
  onClose,
  onRefresh,
}) => {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();
  const [data, setData] = useState<DoctorOrdersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'pending' | 'completedPending' | 'all'>('pending');
  const [markingId, setMarkingId] = useState<string | null>(null);

  const currency = user?.activeTenant?.settings?.currency || 'MXN';
  const localeCode = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const fmtMoney = (v: number) => formatCurrency(v, currency, localeCode);

  const fetchOrders = async (filterVal: 'pending' | 'completedPending' | 'all') => {
    try {
      setLoading(true);
      const result = await financeService.getDoctorOrders(doctorId, {
        filter: filterVal,
        branchId,
        moduleKey,
        startDate,
        endDate,
      });
      setData(result);
    } catch {
      toast.error(t('finance.doctorOrders.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders(filter);
  }, [doctorId, filter]);

  const handleMarkAsPaid = async (orderId: string) => {
    try {
      setMarkingId(orderId);
      await financeService.markOrderAsPaid(orderId);
      toast.success(t('finance.doctorOrders.markSuccess'));
      await fetchOrders(filter);
      onRefresh?.();
    } catch {
      toast.error(t('finance.doctorOrders.markFailed'));
    } finally {
      setMarkingId(null);
    }
  };

  const renderWoStatusBadge = (woStatus: string) => {
    const isCompleted = woStatus === 'COMPLETED';
    const isInProgress = woStatus === 'IN_PROGRESS';
    const isVerif = woStatus === 'INTERNAL_VERIFICATION' || woStatus === 'EXTERNAL_VERIFICATION';
    const bg = isCompleted
      ? 'rgba(16, 185, 129, 0.12)'
      : isInProgress
        ? 'rgba(245, 158, 11, 0.12)'
        : isVerif
          ? 'rgba(139, 92, 246, 0.12)'
          : 'rgba(100, 116, 139, 0.12)';
    const color = isCompleted
      ? '#059669'
      : isInProgress
        ? '#d97706'
        : isVerif
          ? '#7c3aed'
          : 'var(--text-muted)';

    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          padding: '3px 8px',
          borderRadius: '999px',
          fontSize: '11px',
          fontWeight: 700,
          backgroundColor: bg,
          color,
        }}
      >
        <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: color, flexShrink: 0 }} />
        <span>{t(`enums.workOrderStatus.${woStatus}`, woStatus)}</span>
      </span>
    );
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1050,
        padding: '16px',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: '900px',
          padding: 0,
          overflow: 'hidden',
          borderRadius: '16px',
          border: '1px solid var(--border-color)',
          backgroundColor: 'var(--bg-modal, var(--bg-card))',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.25)',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                backgroundColor: 'rgba(37, 99, 235, 0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563eb',
                flexShrink: 0,
              }}
            >
              <Users size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-heading)', wordBreak: 'break-word' }}>
                {doctorName}
              </div>
              <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '2px' }}>
                {clinicName || '—'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-icon"
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-card)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* 4-Card Summary Banner */}
        {data && (
          <div
            className="rg-4"
            style={{
              margin: '16px 24px 0',
              padding: '14px 18px',
              borderRadius: '12px',
              backgroundColor: 'var(--bg-surface-muted, var(--bg-app))',
              border: '1px solid var(--border-subtle, var(--border-color))',
              gap: '12px',
            }}
          >
            <div>
              <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                {t('finance.doctorOrders.quotedRevenue')}
              </div>
              <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-heading)', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>
                {fmtMoney(data.summary.quoted)}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                {t('finance.doctorOrders.totalCollected')}
              </div>
              <div style={{ fontSize: '18px', fontWeight: 800, color: '#059669', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>
                {fmtMoney(data.summary.collected)}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                {t('finance.doctorOrders.totalOutstandingBalance')}
              </div>
              <div style={{ fontSize: '18px', fontWeight: 800, color: data.summary.outstanding > 0 ? '#dc2626' : '#059669', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>
                {fmtMoney(data.summary.outstanding)}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                {t('finance.doctorOrders.completedWoOutstanding')}
              </div>
              <div style={{ fontSize: '18px', fontWeight: 800, color: data.summary.completedWoOutstanding > 0 ? '#d97706' : 'var(--text-muted)', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }}>
                {fmtMoney(data.summary.completedWoOutstanding)}
              </div>
            </div>
          </div>
        )}

        {/* Filter Pills */}
        {data && (
          <div style={{ padding: '14px 24px 0', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setFilter('pending')}
              style={{
                padding: '7px 14px',
                minHeight: '36px',
                borderRadius: '20px',
                fontSize: '12px',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                backgroundColor: filter === 'pending' ? '#2563eb' : 'var(--bg-surface-muted, #f1f5f9)',
                color: filter === 'pending' ? '#fff' : 'var(--text-muted)',
                transition: 'all 0.15s ease',
              }}
            >
              {t('finance.doctorOrders.pending')} ({data.counts.pending})
            </button>
            <button
              type="button"
              onClick={() => setFilter('completedPending')}
              style={{
                padding: '7px 14px',
                minHeight: '36px',
                borderRadius: '20px',
                fontSize: '12px',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                backgroundColor: filter === 'completedPending' ? '#d97706' : 'var(--bg-surface-muted, #f1f5f9)',
                color: filter === 'completedPending' ? '#fff' : 'var(--text-muted)',
                transition: 'all 0.15s ease',
              }}
            >
              {t('finance.doctorOrders.completedPending')} ({data.counts.completedPending})
            </button>
            <button
              type="button"
              onClick={() => setFilter('all')}
              style={{
                padding: '7px 14px',
                minHeight: '36px',
                borderRadius: '20px',
                fontSize: '12px',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                backgroundColor: filter === 'all' ? '#2563eb' : 'var(--bg-surface-muted, #f1f5f9)',
                color: filter === 'all' ? '#fff' : 'var(--text-muted)',
                transition: 'all 0.15s ease',
              }}
            >
              {t('finance.doctorOrders.all')} ({data.counts.all})
            </button>
          </div>
        )}

        {/* Orders List (Desktop Fixed Table >= 768px / Stacked Cards < 768px — Zero Horizontal Scroll) */}
        <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '16px 24px' }}>
          <div className="view-wo-desktop-table">
            <table className="finance-table">
              <colgroup>
                <col style={{ width: '13%' }} />
                <col style={{ width: '19%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '12%' }} />
                <col style={{ width: '12%' }} />
                <col style={{ width: '13%' }} />
                <col style={{ width: '16%' }} />
              </colgroup>
              <thead>
                <tr style={{ backgroundColor: 'var(--table-th-bg)', borderBottom: '1px solid var(--border-color)' }}>
                  <th>{t('finance.doctorOrders.folio')}</th>
                  <th>{t('finance.doctorOrders.patient')}</th>
                  <th>{t('finance.doctorOrders.workOrderStatus')}</th>
                  <th>{t('finance.doctorOrders.quoted')}</th>
                  <th>{t('finance.doctorOrders.collected')}</th>
                  <th>{t('finance.doctorOrders.outstanding')}</th>
                  <th style={{ textAlign: 'right' }}>{t('finance.doctorOrders.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
                      {t('common.loading')}
                    </td>
                  </tr>
                ) : !data || data.orders.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
                      {t('common.noData', 'No data available')}
                    </td>
                  </tr>
                ) : (
                  data.orders.map((order) => (
                    <tr key={order.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ fontWeight: 700, fontFamily: 'monospace' }}>{order.folioNumber}</td>
                      <td>{order.patient}</td>
                      <td>{renderWoStatusBadge(order.workOrderStatus)}</td>
                      <td style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(order.quoted)}</td>
                      <td style={{ color: '#059669', fontVariantNumeric: 'tabular-nums' }}>{fmtMoney(order.collected)}</td>
                      <td
                        style={{
                          color:
                            order.completedWoOutstanding > 0
                              ? '#d97706'
                              : order.outstanding > 0
                                ? '#dc2626'
                                : '#059669',
                          fontWeight: 700,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {fmtMoney(order.outstanding)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {order.status === 'PENDING' ? (
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={markingId === order.id}
                            onClick={() => handleMarkAsPaid(order.id)}
                            style={{
                              padding: '6px 10px',
                              fontSize: '11px',
                              fontWeight: 600,
                              borderRadius: '8px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              opacity: markingId === order.id ? 0.6 : 1,
                            }}
                          >
                            <CreditCard size={12} />
                            <span>{t('finance.doctorOrders.markAsPaid')}</span>
                          </button>
                        ) : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '12px', fontWeight: 600, color: '#059669' }}>
                            <CheckCircle2 size={14} />
                            {t('finance.doctorOrders.settled')}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards (< 768px) */}
          <div className="view-wo-mobile-cards">
            {loading ? (
              <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                {t('common.loading')}
              </div>
            ) : !data || data.orders.length === 0 ? (
              <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                {t('common.noData', 'No data available')}
              </div>
            ) : (
              data.orders.map((order) => (
                <div
                  key={`m-order-${order.id}`}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--bg-surface)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '13.5px', color: 'var(--text-heading)' }}>
                      {order.folioNumber}
                    </span>
                    {renderWoStatusBadge(order.workOrderStatus)}
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>{order.patient}</div>
                  <div className="rg-3" style={{ gap: '8px', fontSize: '12px' }}>
                    <div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorOrders.quoted')}</div>
                      <div style={{ fontWeight: 700 }}>{fmtMoney(order.quoted)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorOrders.collected')}</div>
                      <div style={{ fontWeight: 700, color: '#059669' }}>{fmtMoney(order.collected)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('finance.doctorOrders.outstanding')}</div>
                      <div style={{ fontWeight: 700, color: order.completedWoOutstanding > 0 ? '#d97706' : order.outstanding > 0 ? '#dc2626' : '#059669' }}>
                        {fmtMoney(order.outstanding)}
                      </div>
                    </div>
                  </div>
                  <div>
                    {order.status === 'PENDING' ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={markingId === order.id}
                        onClick={() => handleMarkAsPaid(order.id)}
                        style={{ width: '100%', minHeight: '40px', fontSize: '12.5px', fontWeight: 600, justifyContent: 'center' }}
                      >
                        <CreditCard size={14} />
                        <span>{t('finance.doctorOrders.markAsPaid')}</span>
                      </button>
                    ) : (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12.5px', fontWeight: 600, color: '#059669' }}>
                        <CheckCircle2 size={14} />
                        <span>{t('finance.doctorOrders.settled')}</span>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 24px',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <button type="button" className="btn btn-secondary" style={{ minHeight: '40px' }} onClick={onClose}>
            {t('finance.doctorOrders.close')}
          </button>
        </div>
      </div>
    </div>
  );
};
