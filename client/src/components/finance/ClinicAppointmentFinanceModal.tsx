import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { incomeService, type IncomeRecordDetail } from '../../services/incomeService';
import { useNotifications } from '../../core/context/NotificationContext';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import { formatCurrency, formatDate } from '../../core/utils/dateUtils';
import { AppIcon, EmptyState, IconWell, ModalShell, StageBadge } from '../ui';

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

  const { socket } = useNotifications();
  const [detail, setDetail] = useState<IncomeRecordDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const detailRef = useRef<IncomeRecordDetail | null>(null);
  detailRef.current = detail;

  const fetchModalDetail = useCallback(
    async (appointmentId: string, silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await incomeService.getByAppointment(appointmentId);
        setDetail(res);
      } catch {
        if (!silent) setDetail(null);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [],
  );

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

  useRealtimeSync({
    socket,
    events: ['clinic:income_updated', 'clinic:dashboard_updated'],
    enabled: Boolean(preview),
    shouldHandle: (payload, eventName) => {
      if (!preview) return false;
      if (eventName === 'socket:reconnect' || eventName === 'visibility:visible') {
        return true;
      }
      const matchesApt = Boolean(
        payload?.appointmentId && payload.appointmentId === preview.appointmentId,
      );
      const matchesRec = Boolean(
        payload?.incomeRecordId &&
          detailRef.current?.id &&
          payload.incomeRecordId === detailRef.current.id,
      );
      return matchesApt || matchesRec;
    },
    onSync: async () => {
      if (preview?.appointmentId) {
        await fetchModalDetail(preview.appointmentId, true);
      }
    },
  });

  const grandTotal = detail ? Number(detail.grandTotal || 0) : preview?.quoted || 0;
  const totalPaid = detail ? Number(detail.totalPaid || 0) : preview?.collected || 0;
  const balanceDue = detail ? Number(detail.balanceDue || 0) : preview?.pending || 0;
  const totalDiscount = detail ? Number(detail.totalDiscount || 0) : 0;

  const fmt = (val: number | string) => formatCurrency(val, currency, currencyLocale);

  return (
    <ModalShell
      isOpen={Boolean(preview)}
      onClose={onClose}
      title={t('finance.clinic.modal.title')}
      subtitle={
        preview
          ? `${preview.patientName} • Dr. ${preview.doctorName} • ${formatDate(preview.date, { locale })}`
          : undefined
      }
      icon={<AppIcon name="receipt_long" size="md" />}
      iconVariant="blue"
      headerBadge={
        preview ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <StageBadge variant="blue" size="sm" className="font-mono">
              {preview.appointmentNumber}
            </StageBadge>
            {detail?.incomeNumber && (
              <StageBadge variant="slate" size="sm" className="font-mono">
                {detail.incomeNumber}
              </StageBadge>
            )}
          </div>
        ) : undefined
      }
      size="xl"
      zIndex={1050}
      footer={
        preview ? (
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={onClose}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('common.close', 'Close')}
            </button>
            <button
              type="button"
              onClick={() => onOpenIncomePage(preview.appointmentId)}
              className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
            >
              <span>{t('finance.clinic.modal.openIncomePage')}</span>
              <AppIcon name="open_in_new" size="sm" />
            </button>
          </div>
        ) : undefined
      }
    >
      {preview && (
        <div className="flex flex-col gap-5">
          {/* Totals Ledger Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border">
              <div className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                {t('finance.clinic.modal.grandTotal')}
              </div>
              <div className="font-mono text-title-md font-bold text-light-on-surface tabular-nums mt-1">
                {fmt(grandTotal)}
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border">
              <div className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                {t('finance.clinic.modal.discount')}
              </div>
              <div className="font-mono text-title-md font-bold text-light-on-surface-variant tabular-nums mt-1">
                {fmt(totalDiscount)}
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-stage-emerald-bg border border-stage-emerald-border">
              <div className="font-label text-label-sm uppercase tracking-wider text-stage-emerald-text">
                {t('finance.clinic.modal.totalPaid')}
              </div>
              <div className="font-mono text-title-md font-bold text-stage-emerald-text tabular-nums mt-1">
                {fmt(totalPaid)}
              </div>
            </div>

            <div
              className={`p-3.5 rounded-lg border ${
                balanceDue > 0.009
                  ? 'bg-stage-rose-bg border-stage-rose-border'
                  : 'bg-light-surface-container-low border-hairline-border'
              }`}
            >
              <div
                className={`font-label text-label-sm uppercase tracking-wider ${
                  balanceDue > 0.009 ? 'text-stage-rose-text' : 'text-light-on-surface-variant'
                }`}
              >
                {t('finance.clinic.modal.balanceDue')}
              </div>
              <div
                className={`font-mono text-title-md font-bold tabular-nums mt-1 ${
                  balanceDue > 0.009 ? 'text-stage-rose-text' : 'text-light-on-surface'
                }`}
              >
                {fmt(balanceDue)}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-light-on-surface-variant">
              <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
              <span className="font-body text-body-sm">{t('common.loading', 'Loading...')}</span>
            </div>
          ) : (
            <>
              {/* Service Lines */}
              <div className="rounded-lg border border-hairline-border bg-light-surface overflow-hidden">
                <div className="px-4 py-3 bg-stage-slate-bg border-b border-hairline-border flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <IconWell icon="medical_services" variant="blue" size="sm" iconSize="sm" />
                    <span className="font-headline text-body-md font-semibold text-light-on-surface">
                      {t('finance.clinic.modal.services')}
                    </span>
                  </div>
                  <StageBadge variant="slate" size="sm">
                    {detail?.serviceLines?.length || 0}
                  </StageBadge>
                </div>

                {!detail?.serviceLines?.length ? (
                  <div className="p-4">
                    <EmptyState
                      icon="medical_services"
                      title={t('finance.clinic.modal.noServices')}
                      className="py-4"
                    />
                  </div>
                ) : (
                  <div className="divide-y divide-hairline-border">
                    {detail.serviceLines.map((srv) => (
                      <div
                        key={srv.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 font-body text-body-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-light-on-surface break-words">
                            {srv.serviceName} × {srv.quantity}
                          </div>
                          <div className="mt-1">
                            <StageBadge
                              variant={srv.isCompleted ? 'emerald' : 'amber'}
                              size="sm"
                              showDot
                            >
                              {srv.isCompleted
                                ? t('finance.clinic.modal.completedTag')
                                : t('finance.clinic.modal.pendingTag')}
                            </StageBadge>
                          </div>
                        </div>
                        <span className="font-mono font-semibold text-light-on-surface tabular-nums shrink-0">
                          {fmt(srv.lineTotal)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Product Lines */}
              <div className="rounded-lg border border-hairline-border bg-light-surface overflow-hidden">
                <div className="px-4 py-3 bg-stage-slate-bg border-b border-hairline-border flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <IconWell icon="inventory_2" variant="amber" size="sm" iconSize="sm" />
                    <span className="font-headline text-body-md font-semibold text-light-on-surface">
                      {t('finance.clinic.modal.products')}
                    </span>
                  </div>
                  <StageBadge variant="slate" size="sm">
                    {detail?.productLines?.length || 0}
                  </StageBadge>
                </div>

                {!detail?.productLines?.length ? (
                  <div className="p-4">
                    <EmptyState
                      icon="inventory_2"
                      title={t('finance.clinic.modal.noProducts')}
                      className="py-4"
                    />
                  </div>
                ) : (
                  <div className="divide-y divide-hairline-border">
                    {detail.productLines.map((prod) => (
                      <div
                        key={prod.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 font-body text-body-sm"
                      >
                        <span className="font-semibold text-light-on-surface break-words min-w-0">
                          {prod.productName} × {prod.quantity}
                        </span>
                        <span className="font-mono font-semibold text-light-on-surface tabular-nums shrink-0">
                          {fmt(prod.lineTotal)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Payment History */}
              <div className="rounded-lg border border-hairline-border bg-light-surface overflow-hidden">
                <div className="px-4 py-3 bg-stage-slate-bg border-b border-hairline-border flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <IconWell icon="credit_card" variant="emerald" size="sm" iconSize="sm" />
                    <span className="font-headline text-body-md font-semibold text-light-on-surface">
                      {t('finance.clinic.modal.payments')}
                    </span>
                  </div>
                  <StageBadge variant="slate" size="sm">
                    {detail?.payments?.length || 0}
                  </StageBadge>
                </div>

                {!detail?.payments?.length ? (
                  <div className="p-4">
                    <EmptyState
                      icon="credit_card"
                      title={t('finance.clinic.modal.noPayments')}
                      className="py-4"
                    />
                  </div>
                ) : (
                  <div className="divide-y divide-hairline-border">
                    {detail.payments.map((pay) => {
                      const directAmt = Number(pay.amount || 0);
                      const advAmt = Number(pay.advanceUsed || 0);
                      return (
                        <div
                          key={pay.id}
                          className="px-4 py-3 flex items-center justify-between gap-3 flex-wrap font-body text-body-sm"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-light-on-surface">
                              {pay.paymentMethodName}
                            </div>
                            <div className="text-label-sm text-light-on-surface-variant mt-0.5">
                              {formatDate(pay.paymentDate, { locale })}
                              {advAmt > 0 &&
                                ` • ${t('finance.clinic.appointments.advanceLabel')}: ${fmt(advAmt)}`}
                            </div>
                          </div>
                          <span className="font-mono font-bold text-stage-emerald-text tabular-nums shrink-0">
                            {fmt(directAmt + advAmt)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </ModalShell>
  );
};
