import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { formatCurrency, formatDate, formatDateTime } from '../../core/utils/dateUtils';
import {
  ClinicBranchContact,
  ClinicReceiptMeta,
  PatientAdvancePaymentItem,
} from '../../services/clinicAdvancePaymentService';
import { ToothIcon } from '../common/ToothIcon';
import { ModalShell, StageBadge, AppIcon } from '../ui';

export interface ReceiptPatientSummary {
  id: string;
  recordNumber?: string;
  firstName: string;
  fatherLastName?: string | null;
  motherLastName?: string | null;
  phoneCountryCode?: string | null;
  phoneNumber?: string | null;
  email?: string | null;
  branch?: ClinicBranchContact | null;
}

interface AdvancePaymentReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  payment: PatientAdvancePaymentItem | null;
  patient?: ReceiptPatientSummary | null;
  clinicMeta?: ClinicReceiptMeta | null;
}

export const AdvancePaymentReceiptModal: React.FC<AdvancePaymentReceiptModalProps> = ({
  isOpen,
  onClose,
  payment,
  patient,
  clinicMeta,
}) => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();

  const currency =
    (payment?.tenant?.settings as any)?.currency ||
    clinicMeta?.currency ||
    user?.activeTenant?.settings?.currency ||
    'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';

  const fmtMoney = (val: number | string | null | undefined) =>
    formatCurrency(val, currency, currencyLocale);

  const resolvedClinic = useMemo(() => {
    const clinicName =
      payment?.tenant?.name ||
      payment?.clinic?.tenantName ||
      clinicMeta?.tenantName ||
      user?.activeTenant?.name ||
      t('common.clinic', 'Dental Clinic');

    const logoUrl =
      (payment?.tenant?.settings as any)?.logoUrl ||
      payment?.clinic?.logoUrl ||
      clinicMeta?.logoUrl ||
      (user?.activeTenant?.settings as any)?.logoUrl ||
      null;

    const branch: ClinicBranchContact | null =
      payment?.branch ||
      payment?.clinic?.defaultBranch ||
      patient?.branch ||
      clinicMeta?.defaultBranch ||
      null;

    return { clinicName, logoUrl, branch };
  }, [payment, clinicMeta, patient?.branch, user?.activeTenant, t]);

  const resolvedPatient = useMemo(() => {
    const src = payment?.patient || patient;
    if (!src) return null;
    const fullName = [src.firstName, src.fatherLastName, src.motherLastName]
      .filter(Boolean)
      .join(' ')
      .trim();
    const phone = src.phoneNumber ? `${src.phoneCountryCode || '+52'} ${src.phoneNumber}` : '';
    return {
      fullName: fullName || '—',
      recordNumber: src.recordNumber || '',
      phone,
      email: src.email || '',
    };
  }, [payment?.patient, patient]);

  if (!isOpen || !payment) return null;

  const originalAmount = Number(payment.amount || 0);
  const remainingBalance = Number(payment.balanceRemaining ?? originalAmount);
  const appliedAmount = Math.max(0, originalAmount - remainingBalance);
  const hasDoctor = Boolean(payment.doctor?.name);

  const getStatusBadgeStyle = (status: string) => {
    switch (status) {
      case 'AVAILABLE':
        return { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' };
      case 'PARTIALLY_USED':
        return { bg: '#fffbeb', color: '#b45309', border: '#fde68a' };
      case 'CONSUMED':
        return { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' };
      default:
        return { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' };
    }
  };

  const badgeStyle = getStatusBadgeStyle(payment.status);

  const receiptDocument = (
    <div
      id="printable-advance-payment-receipt"
      style={{
        backgroundColor: '#ffffff',
        color: '#0f172a',
        border: '1px solid #cbd5e1',
        borderRadius: '14px',
        padding: '28px 30px',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px',
        boxSizing: 'border-box',
        width: '100%',
      }}
    >
      {/* 1. Clinic Header & Receipt Identity */}
      <div
        style={{
          borderBottom: '2px solid #059669',
          paddingBottom: '16px',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', flex: '1 1 260px' }}>
          <div
            style={{
              width: '50px',
              height: '50px',
              borderRadius: '12px',
              backgroundColor: 'rgba(5, 150, 105, 0.1)',
              color: '#059669',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              border: '1.5px solid rgba(5, 150, 105, 0.28)',
              overflow: 'hidden',
            }}
          >
            {resolvedClinic.logoUrl ? (
              <img
                src={resolvedClinic.logoUrl}
                alt={resolvedClinic.clinicName}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            ) : (
              <ToothIcon size={26} />
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
            <div
              style={{
                fontSize: '18px',
                fontWeight: 800,
                color: '#0f172a',
                letterSpacing: '-0.02em',
                lineHeight: 1.2,
              }}
            >
              {resolvedClinic.clinicName}
            </div>
            {resolvedClinic.branch?.name && (
              <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#047857' }}>
                {t('clinicPatients.advancePaymentReceipt.branchLabel', 'Branch')}:{' '}
                {resolvedClinic.branch.name}
                {resolvedClinic.branch.code ? ` (${resolvedClinic.branch.code})` : ''}
              </div>
            )}
            <div
              style={{
                fontSize: '11.5px',
                color: '#475569',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
                marginTop: '2px',
              }}
            >
              {resolvedClinic.branch?.address && <span>{resolvedClinic.branch.address}</span>}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                {resolvedClinic.branch?.phone && (
                  <span>
                    {t('clinicPatients.advancePaymentReceipt.phone', 'Phone')}:{' '}
                    {resolvedClinic.branch.phone}
                  </span>
                )}
                {resolvedClinic.branch?.email && (
                  <span>
                    {t('clinicPatients.advancePaymentReceipt.email', 'Email')}:{' '}
                    {resolvedClinic.branch.email}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: '6px',
            minWidth: '180px',
          }}
        >
          <div
            style={{
              fontSize: '11px',
              fontWeight: 800,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#047857',
            }}
          >
            {t('clinicPatients.advancePaymentReceipt.documentTitle', 'Advance Payment Receipt')}
          </div>
          <div
            style={{
              fontSize: '17px',
              fontWeight: 900,
              fontFamily: 'monospace',
              color: '#0f172a',
              backgroundColor: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              padding: '5px 12px',
            }}
          >
            {payment.receiptNumber}
          </div>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 700,
              padding: '2px 10px',
              borderRadius: '999px',
              backgroundColor: badgeStyle.bg,
              color: badgeStyle.color,
              border: `1px solid ${badgeStyle.border}`,
            }}
          >
            {t(`clinicPatients.advancePaymentModal.status.${payment.status}`, payment.status)}
          </span>
        </div>
      </div>

      {/* 2. Patient Information & Receipt Metadata */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '12px',
        }}
      >
        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <div
            style={{
              fontSize: '10.5px',
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: '#64748b',
            }}
          >
            {t('clinicPatients.advancePaymentReceipt.patientDetails', 'Patient Information')}
          </div>
          <div style={{ fontSize: '14.5px', fontWeight: 800, color: '#0f172a' }}>
            {resolvedPatient?.fullName || '—'}
          </div>
          <div style={{ fontSize: '12px', color: '#475569', display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {resolvedPatient?.recordNumber && (
              <span>
                {t('clinicPatients.advancePaymentReceipt.recordNumber', 'Record #')}:{' '}
                <strong style={{ fontFamily: 'monospace', color: '#0f172a' }}>
                  {resolvedPatient.recordNumber}
                </strong>
              </span>
            )}
            {resolvedPatient?.phone && (
              <span>
                {t('clinicPatients.advancePaymentReceipt.phone', 'Phone')}: {resolvedPatient.phone}
              </span>
            )}
            {resolvedPatient?.email && (
              <span>
                {t('clinicPatients.advancePaymentReceipt.email', 'Email')}: {resolvedPatient.email}
              </span>
            )}
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <div
            style={{
              fontSize: '10.5px',
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: '#64748b',
            }}
          >
            {t('clinicPatients.advancePaymentReceipt.paymentDetails', 'Payment Summary & Attribution')}
          </div>
          <div style={{ fontSize: '12px', color: '#475569', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>{t('clinicPatients.advancePaymentReceipt.paymentDate', 'Payment Date')}:</span>
              <strong style={{ color: '#0f172a' }}>{formatDate(payment.paymentDate)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>{t('clinicPatients.advancePaymentReceipt.paymentMethod', 'Payment Method')}:</span>
              <strong style={{ color: '#0f172a' }}>{payment.paymentMethod || 'Cash'}</strong>
            </div>
            {payment.createdBy?.name && (
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                <span>{t('clinicPatients.advancePaymentReceipt.recordedBy', 'Recorded By')}:</span>
                <strong style={{ color: '#0f172a' }}>{payment.createdBy.name}</strong>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
              <span>{t('clinicPatients.advancePaymentReceipt.printedOn', 'Generated on')}:</span>
              <span style={{ color: '#0f172a' }}>{formatDateTime(new Date())}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Doctor Attribution or General-Purpose Description */}
      <div
        style={{
          border: '1px solid #e2e8f0',
          borderRadius: '10px',
          overflow: 'hidden',
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
          <thead>
            <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #e2e8f0' }}>
              <th style={{ padding: '10px 14px', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: '#475569' }}>
                {hasDoctor
                  ? t('clinicPatients.advancePaymentReceipt.doctorAssigned', 'Attending Doctor')
                  : t('clinicPatients.advancePaymentReceipt.paymentPurpose', 'Payment Purpose')}
              </th>
              <th style={{ padding: '10px 14px', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: '#475569', textAlign: 'right' }}>
                {t('clinicPatients.advancePaymentReceipt.advanceAmount', 'Advance Payment Amount')}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={{ padding: '14px', fontSize: '13px', verticalAlign: 'top' }}>
                {hasDoctor ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <strong style={{ fontSize: '14px', color: '#0f172a' }}>
                      Dr. {payment.doctor?.name}
                    </strong>
                    <span style={{ fontSize: '12px', color: '#475569' }}>
                      {t(
                        'clinicPatients.advancePaymentReceipt.doctorPurposeValue',
                        'Treatment Plan / Doctor-Assigned Advance',
                      )}
                    </span>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <strong style={{ fontSize: '14px', color: '#0f172a' }}>
                      {t(
                        'clinicPatients.advancePaymentReceipt.generalPurposeValue',
                        'General-Purpose Advance (Clinic Balance, Services & Products)',
                      )}
                    </strong>
                  </div>
                )}

                {payment.notes && (
                  <div
                    style={{
                      marginTop: '8px',
                      padding: '8px 10px',
                      backgroundColor: '#f8fafc',
                      borderRadius: '6px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                      color: '#334155',
                    }}
                  >
                    <strong style={{ color: '#475569' }}>
                      {t('clinicPatients.advancePaymentReceipt.notesLabel', 'Notes & Observations')}:{' '}
                    </strong>
                    {payment.notes}
                  </div>
                )}
              </td>

              <td
                style={{
                  padding: '14px',
                  fontSize: '18px',
                  fontWeight: 900,
                  color: '#047857',
                  textAlign: 'right',
                  verticalAlign: 'top',
                  fontVariantNumeric: 'tabular-nums',
                  whiteSpace: 'nowrap',
                }}
              >
                {fmtMoney(originalAmount)}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Financial Total / Remaining Balance Strip */}
        <div
          style={{
            backgroundColor: '#ecfdf5',
            borderTop: '1px solid #a7f3d0',
            padding: '12px 14px',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', fontSize: '12.5px' }}>
            {appliedAmount > 0 && (
              <>
                <span style={{ color: '#475569' }}>
                  {t('clinicPatients.advancePaymentReceipt.appliedAmount', 'Amount Applied')}:{' '}
                  <strong style={{ color: '#b45309' }}>{fmtMoney(appliedAmount)}</strong>
                </span>
                <span style={{ color: '#475569' }}>
                  {t('clinicPatients.advancePaymentReceipt.remainingBalance', 'Remaining Balance')}:{' '}
                  <strong style={{ color: '#047857' }}>{fmtMoney(remainingBalance)}</strong>
                </span>
              </>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', marginLeft: 'auto' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: '#065f46' }}>
              {t('clinicPatients.advancePaymentReceipt.advanceAmount', 'Advance Payment Amount')}:
            </span>
            <span
              style={{
                fontSize: '20px',
                fontWeight: 900,
                color: '#047857',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {fmtMoney(originalAmount)}
            </span>
          </div>
        </div>
      </div>

      {/* 4. Signatures & Footer Acknowledgment */}
      <div
        style={{
          paddingTop: '12px',
          borderTop: '1px dashed #cbd5e1',
          display: 'flex',
          flexDirection: 'column',
          gap: '22px',
        }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '24px',
            paddingTop: '18px',
          }}
        >
          <div style={{ textAlign: 'center' }}>
            <div style={{ borderTop: '1px solid #94a3b8', paddingTop: '6px', fontSize: '11.5px', color: '#475569', fontWeight: 600 }}>
              {t('clinicPatients.advancePaymentReceipt.signatureClinic', 'Authorized Clinic Signature')}
            </div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <div style={{ borderTop: '1px solid #94a3b8', paddingTop: '6px', fontSize: '11.5px', color: '#475569', fontWeight: 600 }}>
              {t('clinicPatients.advancePaymentReceipt.signaturePatient', 'Patient / Guardian Signature')}
            </div>
          </div>
        </div>

        <div style={{ textAlign: 'center', fontSize: '11.5px', color: '#64748b' }}>
          {t(
            'clinicPatients.advancePaymentReceipt.thankYouNote',
            'Thank you for your trust. Keep this receipt for future balance reference.',
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <style>{`
        .advance-receipt-print-only {
          display: none;
        }
        @media print {
          #root,
          [role="dialog"] {
            display: none !important;
          }
          .advance-receipt-print-only {
            display: block !important;
            position: static !important;
            width: 100% !important;
            background: #ffffff !important;
            color: #0f172a !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          #printable-advance-payment-receipt {
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
          }
          @page {
            size: portrait;
            margin: 12mm 14mm;
          }
        }
      `}</style>

      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        title={t('clinicPatients.advancePaymentReceipt.previewTitle', 'Receipt Preview')}
        subtitle={resolvedClinic.clinicName}
        icon={<AppIcon name="receipt_long" size="md" />}
        iconVariant="emerald"
        headerBadge={
          <StageBadge variant="emerald" size="sm" mono>
            {payment.receiptNumber}
          </StageBadge>
        }
        size="lg"
        zIndex={1250}
        bodyClassName="bg-slate-100 dark:bg-slate-900/60"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={onClose}
              className="ui-btn-secondary !min-h-[42px]"
            >
              {t('clinicPatients.advancePaymentReceipt.closeBtn', 'Close')}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="ui-btn-primary !min-h-[42px] !bg-emerald-600 hover:!bg-emerald-700"
            >
              <AppIcon name="print" size="sm" />
              <span>{t('clinicPatients.advancePaymentReceipt.printBtn', 'Print Receipt')}</span>
            </button>
          </div>
        }
      >
        {receiptDocument}
      </ModalShell>

      {typeof document !== 'undefined' &&
        createPortal(
          <div className="advance-receipt-print-only">{receiptDocument}</div>,
          document.body,
        )}
    </>
  );
};
