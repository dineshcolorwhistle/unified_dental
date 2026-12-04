import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X,
  Stethoscope,
  Package,
  CreditCard,
  ExternalLink,
  CheckCircle2,
  Clock,
  Calendar,
  User,
} from 'lucide-react';
import { incomeService, type IncomeRecordDetail } from '../../services/incomeService';
import { formatCurrency, formatDate } from '../../core/utils/dateUtils';

export interface AppointmentFinanceSummaryPreview {
  appointmentId: string;
  appointmentNumber: string;
  patientName: string;
  doctorName: string;
  date: string;
  quoted: number;
  collected: number;
  pending: number;
}

interface Props {
  preview: AppointmentFinanceSummaryPreview | null;
  currency: string;
  onClose: () => void;
  onOpenIncomePage: (appointmentId: string) => void;
}

export const ClinicAppointmentFinanceModal: React.FC<Props> = ({
  preview,
  currency,
  onClose,
  onOpenIncomePage,
}) => {
  const { t, i18n } = useTranslation();
  const locale = i18n.language?.startsWith('es') ? 'es-MX' : 'en-US';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';

  const [detail, setDetail] = useState<IncomeRecordDetail | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!preview) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    incomeService
      .getByAppointment(preview.appointmentId)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [preview]);

  if (!preview) return null;

  const grandTotal = detail ? Number(detail.grandTotal || 0) : preview.quoted;
  const totalPaid = detail ? Number(detail.totalPaid || 0) : preview.collected;
  const balanceDue = detail ? Number(detail.balanceDue || 0) : preview.pending;
  const totalDiscount = detail ? Number(detail.totalDiscount || 0) : 0;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1050,
        backgroundColor: 'rgba(15, 23, 42, 0.56)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '780px',
          maxHeight: '90vh',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          borderRadius: '18px',
          boxShadow: 'var(--shadow-lg, 0 20px 50px rgba(0,0,0,0.25))',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '18px 22px',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontFamily: 'monospace',
                  fontSize: '12px',
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: '6px',
                  backgroundColor: 'rgba(37, 99, 235, 0.1)',
                  color: '#2563eb',
                }}
              >
                {preview.appointmentNumber}
              </span>
              {detail?.incomeNumber && (
                <span
                  style={{
                    fontFamily: 'monospace',
                    fontSize: '11.5px',
                    fontWeight: 600,
                    padding: '3px 8px',
                    borderRadius: '6px',
                    backgroundColor: 'var(--bg-surface-muted)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {detail.incomeNumber}
                </span>
              )}
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-heading)' }}>
                {t('finance.clinic.modal.title')}
              </h3>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                flexWrap: 'wrap',
                marginTop: '6px',
                fontSize: '12.5px',
                color: 'var(--text-muted)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <User size={13} /> {preview.patientName}
              </span>
              <span>•</span>
              <span>Dr. {preview.doctorName}</span>
              <span>•</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Calendar size={13} /> {formatDate(preview.date, { locale })}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-surface-muted, var(--bg-app))',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '20px 22px',
            display: 'flex',
            flexDirection: 'column',
            gap: '18px',
          }}
        >
          {/* Financial Totals Strip */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
              gap: '10px',
            }}
          >
            <div style={{ padding: '12px 14px', borderRadius: '12px', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                {t('finance.clinic.modal.grandTotal')}
              </div>
              <div style={{ fontSize: '17px', fontWeight: 800, color: 'var(--text-heading)', marginTop: '4px' }}>
                {formatCurrency(grandTotal, currency, currencyLocale)}
              </div>
            </div>
            <div style={{ padding: '12px 14px', borderRadius: '12px', backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-color)' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                {t('finance.clinic.modal.discount')}
              </div>
              <div style={{ fontSize: '17px', fontWeight: 800, color: 'var(--text-muted)', marginTop: '4px' }}>
                {formatCurrency(totalDiscount, currency, currencyLocale)}
              </div>
            </div>
            <div style={{ padding: '12px 14px', borderRadius: '12px', backgroundColor: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#059669', textTransform: 'uppercase' }}>
                {t('finance.clinic.modal.totalPaid')}
              </div>
              <div style={{ fontSize: '17px', fontWeight: 800, color: '#10b981', marginTop: '4px' }}>
                {formatCurrency(totalPaid, currency, currencyLocale)}
              </div>
            </div>
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '12px',
                backgroundColor: balanceDue > 0.009 ? 'rgba(239, 68, 68, 0.08)' : 'var(--bg-app)',
                border: balanceDue > 0.009 ? '1px solid rgba(239, 68, 68, 0.28)' : '1px solid var(--border-color)',
              }}
            >
              <div style={{ fontSize: '11px', fontWeight: 700, color: balanceDue > 0.009 ? '#ef4444' : 'var(--text-muted)', textTransform: 'uppercase' }}>
                {t('finance.clinic.modal.balanceDue')}
              </div>
              <div style={{ fontSize: '17px', fontWeight: 800, color: balanceDue > 0.009 ? '#ef4444' : 'var(--text-heading)', marginTop: '4px' }}>
                {formatCurrency(balanceDue, currency, currencyLocale)}
              </div>
            </div>
          </div>

          {loading ? (
            <div style={{ padding: '28px', textAlign: 'center', fontSize: '13px', color: 'var(--text-muted)' }}>
              {t('common.loading', 'Loading...')}
            </div>
          ) : (
            <>
              {/* Service Lines */}
              <div style={{ border: '1px solid var(--border-color)', borderRadius: '12px', overflow: 'hidden' }}>
                <div
                  style={{
                    padding: '10px 14px',
                    backgroundColor: 'var(--bg-surface-muted, var(--bg-app))',
                    borderBottom: '1px solid var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: 'var(--text-heading)',
                  }}
                >
                  <Stethoscope size={15} style={{ color: '#2563eb' }} />
                  <span>{t('finance.clinic.modal.services')}</span>
                </div>
                {!detail?.serviceLines?.length ? (
                  <div style={{ padding: '14px', fontSize: '12.5px', color: 'var(--text-muted)' }}>
                    {t('finance.clinic.modal.noServices')}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {detail.serviceLines.map((srv) => (
                      <div
                        key={srv.id}
                        style={{
                          padding: '10px 14px',
                          borderBottom: '1px solid var(--border-subtle, var(--border-color))',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          fontSize: '13px',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, color: 'var(--text-heading)' }}>
                            {srv.serviceName} × {srv.quantity}
                          </div>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', marginTop: '2px', color: srv.isCompleted ? '#10b981' : '#d97706' }}>
                            {srv.isCompleted ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                            <span>{srv.isCompleted ? t('finance.clinic.modal.completedTag') : t('finance.clinic.modal.pendingTag')}</span>
                          </div>
                        </div>
                        <strong style={{ color: 'var(--text-heading)', flexShrink: 0 }}>
                          {formatCurrency(srv.lineTotal, currency, currencyLocale)}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Product Lines */}
              <div style={{ border: '1px solid var(--border-color)', borderRadius: '12px', overflow: 'hidden' }}>
                <div
                  style={{
                    padding: '10px 14px',
                    backgroundColor: 'var(--bg-surface-muted, var(--bg-app))',
                    borderBottom: '1px solid var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: 'var(--text-heading)',
                  }}
                >
                  <Package size={15} style={{ color: '#f59e0b' }} />
                  <span>{t('finance.clinic.modal.products')}</span>
                </div>
                {!detail?.productLines?.length ? (
                  <div style={{ padding: '14px', fontSize: '12.5px', color: 'var(--text-muted)' }}>
                    {t('finance.clinic.modal.noProducts')}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {detail.productLines.map((prod) => (
                      <div
                        key={prod.id}
                        style={{
                          padding: '10px 14px',
                          borderBottom: '1px solid var(--border-subtle, var(--border-color))',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          fontSize: '13px',
                        }}
                      >
                        <div style={{ fontWeight: 600, color: 'var(--text-heading)' }}>
                          {prod.productName} × {prod.quantity}
                        </div>
                        <strong style={{ color: 'var(--text-heading)', flexShrink: 0 }}>
                          {formatCurrency(prod.lineTotal, currency, currencyLocale)}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Payments History */}
              <div style={{ border: '1px solid var(--border-color)', borderRadius: '12px', overflow: 'hidden' }}>
                <div
                  style={{
                    padding: '10px 14px',
                    backgroundColor: 'var(--bg-surface-muted, var(--bg-app))',
                    borderBottom: '1px solid var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: 'var(--text-heading)',
                  }}
                >
                  <CreditCard size={15} style={{ color: '#10b981' }} />
                  <span>{t('finance.clinic.modal.payments')}</span>
                </div>
                {!detail?.payments?.length ? (
                  <div style={{ padding: '14px', fontSize: '12.5px', color: 'var(--text-muted)' }}>
                    {t('finance.clinic.modal.noPayments')}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {detail.payments.map((pay) => {
                      const directAmt = Number(pay.amount || 0);
                      const advAmt = Number(pay.advanceUsed || 0);
                      return (
                        <div
                          key={pay.id}
                          style={{
                            padding: '10px 14px',
                            borderBottom: '1px solid var(--border-subtle, var(--border-color))',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            fontSize: '12.5px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 700, color: 'var(--text-heading)' }}>
                              {pay.paymentMethodName}
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              {formatDate(pay.paymentDate, { locale })}
                              {advAmt > 0 && ` • ${t('finance.clinic.appointments.advanceLabel')}: ${formatCurrency(advAmt, currency, currencyLocale)}`}
                            </div>
                          </div>
                          <strong style={{ color: '#10b981', fontSize: '13.5px' }}>
                            {formatCurrency(directAmt + advAmt, currency, currencyLocale)}
                          </strong>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 22px',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary"
            style={{ minHeight: '40px', padding: '0 16px', fontSize: '13px', fontWeight: 600 }}
          >
            {t('common.close', 'Close')}
          </button>
          <button
            type="button"
            onClick={() => onOpenIncomePage(preview.appointmentId)}
            className="btn btn-primary"
            style={{
              minHeight: '40px',
              padding: '0 16px',
              fontSize: '13px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <span>{t('finance.clinic.modal.openIncomePage')}</span>
            <ExternalLink size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
