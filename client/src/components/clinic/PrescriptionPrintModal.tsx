import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { formatDate, formatDateTime } from '../../core/utils/dateUtils';
import { ClinicBranchContact, ClinicReceiptMeta } from '../../services/clinicAdvancePaymentService';
import { PatientPrescriptionRecord } from '../../services/clinicPrescriptionService';
import { computeAgeYears } from './PatientFormModal';
import { ToothIcon } from '../common/ToothIcon';
import { ModalShell, StageBadge, AppIcon } from '../ui';

export interface PrescriptionPrintPatientSummary {
  id: string;
  recordNumber?: string;
  firstName: string;
  fatherLastName?: string | null;
  motherLastName?: string | null;
  phoneCountryCode?: string | null;
  phoneNumber?: string | null;
  email?: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  allergies?: string | null;
  branch?: ClinicBranchContact | null;
}

interface PrescriptionPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  prescription: PatientPrescriptionRecord | null;
  patient?: PrescriptionPrintPatientSummary | null;
  clinicMeta?: ClinicReceiptMeta | null;
}

export const PrescriptionPrintModal: React.FC<PrescriptionPrintModalProps> = ({
  isOpen,
  onClose,
  prescription,
  patient,
  clinicMeta,
}) => {
  const { t } = useTranslation();
  const { user } = useAuth();

  const resolvedClinic = useMemo(() => {
    const clinicName =
      prescription?.clinic?.tenantName ||
      clinicMeta?.tenantName ||
      user?.activeTenant?.name ||
      t('common.clinic', 'Dental Clinic');

    const logoUrl =
      prescription?.clinic?.logoUrl ||
      clinicMeta?.logoUrl ||
      (user?.activeTenant?.settings as any)?.logoUrl ||
      null;

    const branch: ClinicBranchContact | null =
      (prescription?.branch as ClinicBranchContact | null) ||
      prescription?.clinic?.defaultBranch ||
      patient?.branch ||
      clinicMeta?.defaultBranch ||
      null;

    return { clinicName, logoUrl, branch };
  }, [prescription, clinicMeta, patient?.branch, user?.activeTenant, t]);

  const resolvedPatient = useMemo(() => {
    const src = prescription?.patient || patient;
    if (!src) return null;
    const fullName = [src.firstName, src.fatherLastName, src.motherLastName]
      .filter(Boolean)
      .join(' ')
      .trim();
    const phone = src.phoneNumber ? `${src.phoneCountryCode || '+52'} ${src.phoneNumber}` : '';
    const age = computeAgeYears(src.dateOfBirth);
    return {
      fullName: fullName || '—',
      recordNumber: src.recordNumber || '',
      phone,
      email: src.email || '',
      age,
      gender: src.gender || '',
      allergies: src.allergies || '',
    };
  }, [prescription?.patient, patient]);

  if (!isOpen || !prescription) return null;

  const rxDocument = (
    <div
      id="printable-patient-prescription"
      style={{
        backgroundColor: '#ffffff',
        color: '#0f172a',
        padding: '24px 28px',
        borderRadius: '10px',
        border: '1px solid #cbd5e1',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        fontSize: '13px',
        lineHeight: 1.45,
      }}
    >
      {/* 1. Clinic Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '16px',
          paddingBottom: '16px',
          borderBottom: '2px solid #0284c7',
          marginBottom: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
          {resolvedClinic.logoUrl ? (
            <img
              src={resolvedClinic.logoUrl}
              alt={resolvedClinic.clinicName}
              style={{
                width: '52px',
                height: '52px',
                objectFit: 'contain',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
                backgroundColor: '#fff',
                padding: '4px',
              }}
            />
          ) : (
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '10px',
                backgroundColor: '#e0f2fe',
                color: '#0284c7',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid #bae6fd',
                flexShrink: 0,
              }}
            >
              <ToothIcon size={24} />
            </div>
          )}

          <div>
            <div style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>
              {resolvedClinic.clinicName}
            </div>
            {resolvedClinic.branch && (
              <div style={{ fontSize: '12px', color: '#475569', marginTop: '3px' }}>
                {resolvedClinic.branch.name}
                {resolvedClinic.branch.code ? ` (${resolvedClinic.branch.code})` : ''}
              </div>
            )}
            {(resolvedClinic.branch?.address ||
              resolvedClinic.branch?.phone ||
              resolvedClinic.branch?.email) && (
              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '4px' }}>
                {[
                  resolvedClinic.branch?.address,
                  resolvedClinic.branch?.phone,
                  resolvedClinic.branch?.email,
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </div>
            )}
          </div>
        </div>

        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: '#0284c7',
            }}
          >
            {t('clinicPatients.prescriptionPrint.documentTitle', 'Medical Prescription')}
          </div>
          <div
            style={{
              fontSize: '17px',
              fontWeight: 800,
              fontFamily: 'monospace',
              color: '#0f172a',
              marginTop: '2px',
            }}
          >
            {prescription.prescriptionNumber}
          </div>
          <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '4px' }}>
            {t('clinicPatients.prescriptionPrint.date', 'Date')}:{' '}
            <strong>{formatDate(prescription.prescriptionDate)}</strong>
          </div>
          <div style={{ fontSize: '10.5px', color: '#64748b', marginTop: '2px' }}>
            {t('clinicPatients.prescriptionPrint.printedOn', 'Generated on')}{' '}
            {formatDateTime(new Date().toISOString())}
          </div>
        </div>
      </div>

      {/* 2. Patient & Prescriber Summary */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: '12px',
          marginBottom: '14px',
        }}
      >
        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            padding: '10px 12px',
          }}
        >
          <div
            style={{
              fontSize: '10.5px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: '#64748b',
              marginBottom: '4px',
            }}
          >
            {t('clinicPatients.prescriptionPrint.patientInfo', 'Patient Information')}
          </div>
          <div style={{ fontWeight: 700, fontSize: '14px', color: '#0f172a' }}>
            {resolvedPatient?.fullName || '—'}
          </div>
          <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '2px' }}>
            {resolvedPatient?.recordNumber && (
              <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                #{resolvedPatient.recordNumber}
              </span>
            )}
            {resolvedPatient?.age !== null && resolvedPatient?.age !== undefined && (
              <span> · {resolvedPatient.age} yrs</span>
            )}
            {resolvedPatient?.gender && (
              <span style={{ textTransform: 'capitalize' }}>
                {' '}
                · {resolvedPatient.gender.toLowerCase()}
              </span>
            )}
          </div>
          {resolvedPatient?.phone && (
            <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '2px' }}>
              {resolvedPatient.phone}
            </div>
          )}
        </div>

        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            padding: '10px 12px',
          }}
        >
          <div
            style={{
              fontSize: '10.5px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: '#64748b',
              marginBottom: '4px',
            }}
          >
            {t('clinicPatients.prescriptionPrint.prescriberInfo', 'Attending Doctor & Diagnosis')}
          </div>
          <div style={{ fontWeight: 700, fontSize: '13.5px', color: '#0f172a' }}>
            {prescription.doctor?.name
              ? `Dr. ${prescription.doctor.name}`
              : prescription.createdBy?.name || '—'}
          </div>
          {(prescription.doctor?.qualification ||
            prescription.doctor?.specialization ||
            prescription.doctor?.licenseNumber) && (
            <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '2px' }}>
              {[
                prescription.doctor?.qualification,
                prescription.doctor?.specialization,
                prescription.doctor?.licenseNumber
                  ? `Lic: ${prescription.doctor.licenseNumber}`
                  : null,
              ]
                .filter(Boolean)
                .join(' • ')}
            </div>
          )}
          {prescription.diagnosis && (
            <div style={{ fontSize: '11.5px', color: '#0f172a', marginTop: '4px' }}>
              <strong>
                {t('clinicPatients.addPrescriptionModal.diagnosis', 'Diagnosis / Indication')}:
              </strong>{' '}
              {prescription.diagnosis}
            </div>
          )}
        </div>
      </div>

      {/* Allergy Notice if present */}
      {resolvedPatient?.allergies && (
        <div
          style={{
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            borderRadius: '8px',
            padding: '8px 12px',
            marginBottom: '14px',
            fontSize: '12px',
          }}
        >
          <strong>{t('clinicPatients.modal.allergies', 'Known Allergies')}:</strong>{' '}
          {resolvedPatient.allergies}
        </div>
      )}

      {/* 3. Prescribed Medications Table */}
      <div style={{ marginBottom: '16px' }}>
        <div
          style={{
            fontSize: '12px',
            fontWeight: 800,
            color: '#0284c7',
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            marginBottom: '8px',
          }}
        >
          Rx — {t('clinicPatients.prescriptionPrint.medicationsHeader', 'Prescribed Medications')} (
          {prescription.items?.length || 0})
        </div>

        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            border: '1px solid #cbd5e1',
            fontSize: '12px',
          }}
        >
          <thead>
            <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
              <th style={{ padding: '8px', textAlign: 'left', width: '28px' }}>#</th>
              <th style={{ padding: '8px', textAlign: 'left' }}>
                {t('clinicMedicines.fields.name', 'Medicine Name')}
              </th>
              <th style={{ padding: '8px', textAlign: 'left' }}>
                {t('clinicPatients.prescriptionPrint.colDosageForm', 'Dosage / Form')}
              </th>
              <th style={{ padding: '8px', textAlign: 'left' }}>
                {t('clinicPatients.prescriptionPrint.colRegimen', 'Frequency & Duration')}
              </th>
              <th style={{ padding: '8px', textAlign: 'left' }}>
                {t('clinicPatients.addPrescriptionModal.quantity', 'Quantity')}
              </th>
            </tr>
          </thead>
          <tbody>
            {(prescription.items || []).map((item, index) => (
              <tr
                key={item.id || index}
                style={{
                  borderBottom: '1px solid #e2e8f0',
                  verticalAlign: 'top',
                }}
              >
                <td style={{ padding: '8px', fontWeight: 700, color: '#64748b' }}>{index + 1}</td>
                <td style={{ padding: '8px' }}>
                  <div style={{ fontWeight: 700, color: '#0f172a' }}>{item.medicineName}</div>
                  {item.category && (
                    <div style={{ fontSize: '10.5px', color: '#64748b', marginTop: '2px' }}>
                      {item.category}
                    </div>
                  )}
                  {item.instructions && (
                    <div
                      style={{
                        marginTop: '4px',
                        fontSize: '11px',
                        color: '#0f172a',
                        backgroundColor: '#f8fafc',
                        padding: '4px 6px',
                        borderRadius: '4px',
                        borderLeft: '2px solid #0284c7',
                      }}
                    >
                      <strong>
                        {t('clinicMedicines.fields.instructions', 'Usage Instructions')}:
                      </strong>{' '}
                      {item.instructions}
                    </div>
                  )}
                  {item.description && (
                    <div style={{ marginTop: '3px', fontSize: '10.5px', color: '#64748b' }}>
                      {item.description}
                    </div>
                  )}
                </td>
                <td style={{ padding: '8px' }}>
                  <div style={{ fontWeight: 600, color: '#0f172a' }}>
                    {item.dosage || '—'}
                  </div>
                  <div style={{ fontSize: '11px', color: '#475569' }}>
                    {item.dosageForm || '—'}
                  </div>
                </td>
                <td style={{ padding: '8px' }}>
                  <div style={{ fontWeight: 600, color: '#0f172a' }}>
                    {item.frequency || '—'}
                  </div>
                  <div style={{ fontSize: '11px', color: '#475569' }}>
                    {item.duration || '—'}
                  </div>
                </td>
                <td style={{ padding: '8px', fontWeight: 600 }}>{item.quantity || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 4. Additional Notes */}
      {prescription.notes && (
        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            padding: '10px 12px',
            marginBottom: '18px',
          }}
        >
          <div
            style={{
              fontSize: '10.5px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: '#64748b',
              marginBottom: '4px',
            }}
          >
            {t('clinicPatients.addPrescriptionModal.notes', 'Additional Clinical Notes')}
          </div>
          <div style={{ fontSize: '12px', color: '#0f172a', whiteSpace: 'pre-wrap' }}>
            {prescription.notes}
          </div>
        </div>
      )}

      {/* 5. Signature & Footer */}
      <div
        style={{
          paddingTop: '14px',
          borderTop: '1px dashed #cbd5e1',
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: '24px',
          marginTop: '18px',
        }}
      >
        <div style={{ fontSize: '11px', color: '#64748b', alignSelf: 'end' }}>
          {t('clinicPatients.addPrescriptionModal.recordedBy', 'Recorded by')}:{' '}
          <strong style={{ color: '#0f172a' }}>{prescription.createdBy?.name || '—'}</strong>
        </div>
        <div style={{ textAlign: 'center', paddingTop: '24px' }}>
          <div
            style={{
              borderTop: '1px solid #64748b',
              paddingTop: '6px',
              fontSize: '11.5px',
              color: '#334155',
              fontWeight: 600,
            }}
          >
            {prescription.doctor?.name
              ? `Dr. ${prescription.doctor.name}`
              : t('clinicPatients.prescriptionPrint.doctorSignature', 'Authorized Doctor Signature')}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <style>{`
        .prescription-print-only {
          display: none;
        }
        @media print {
          #root,
          [role="dialog"] {
            display: none !important;
          }
          .prescription-print-only {
            display: block !important;
            position: static !important;
            width: 100% !important;
            background: #ffffff !important;
            color: #0f172a !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          #printable-patient-prescription {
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
        title={t('clinicPatients.prescriptionPrint.previewTitle', 'Prescription Preview')}
        subtitle={resolvedClinic.clinicName}
        icon={<AppIcon name="prescriptions" size="md" />}
        iconVariant="violet"
        headerBadge={
          <StageBadge variant="violet" size="sm" mono>
            {prescription.prescriptionNumber}
          </StageBadge>
        }
        size="lg"
        zIndex={1250}
        bodyClassName="bg-slate-100 dark:bg-slate-900/60"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2.5 w-full">
            <button type="button" onClick={onClose} className="ui-btn-secondary !min-h-[42px]">
              {t('common.close', 'Close')}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="ui-btn-primary !min-h-[42px]"
            >
              <AppIcon name="print" size="sm" />
              <span>{t('clinicPatients.prescriptionPrint.printBtn', 'Print Prescription')}</span>
            </button>
          </div>
        }
      >
        {rxDocument}
      </ModalShell>

      {typeof document !== 'undefined' &&
        createPortal(
          <div className="prescription-print-only">{rxDocument}</div>,
          document.body,
        )}
    </>
  );
};
