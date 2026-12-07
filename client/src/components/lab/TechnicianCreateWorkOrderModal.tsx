import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  AlertCircle,
  Loader2,
  ClipboardPlus,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect } from '../common/SearchableSelect';
import api from '../../services/api';
import { workOrderService } from '../../services/workOrderService';
import { doctorService, DoctorListItem } from '../../services/doctor.service';
import { formatCurrency } from '../../core/utils/dateUtils';
import {
  ModalShell,
  StageBadge,
  AlertBanner,
} from '../ui';

interface TechnicianCreateWorkOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const TechnicianCreateWorkOrderModal: React.FC<TechnicianCreateWorkOrderModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();

  // Reference data
  const [doctors, setDoctors] = useState<DoctorListItem[]>([]);
  const [prosthesisTypes, setProsthesisTypes] = useState<any[]>([]);
  const [folioPreview, setFolioPreview] = useState<string>('---');
  const [loadingRefs, setLoadingRefs] = useState(false);

  // Form Fields (General Info only)
  const [doctorId, setDoctorId] = useState('');
  const [patient, setPatient] = useState('');
  const [fileNumber, setFileNumber] = useState('');
  const [boxNumber, setBoxNumber] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [prosthesisTypeId, setProsthesisTypeId] = useState('');
  const [specification, setSpecification] = useState('');
  const [color, setColor] = useState('');
  const [notes, setNotes] = useState('');

  // Validation & Submission
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const loadReferenceData = useCallback(async () => {
    try {
      setLoadingRefs(true);
      const [doctorsRes, ptRes, folioRes] = await Promise.all([
        doctorService.getAll().catch(() => []),
        api.get('/lab/prosthesis-types').catch(() => ({ data: [] })),
        workOrderService.getNextFolio().catch(() => ({ folioNumber: '---' })),
      ]);

      const activeDocs = Array.isArray(doctorsRes) ? doctorsRes.filter((d) => d.isActive) : [];
      setDoctors(activeDocs);

      const rawPt = Array.isArray(ptRes.data) ? ptRes.data : (ptRes.data as any)?.data || [];
      setProsthesisTypes(rawPt);

      if (folioRes?.folioNumber) {
        setFolioPreview(folioRes.folioNumber);
      }
    } catch (err) {
      console.error('Failed to load reference data for requested order', err);
    } finally {
      setLoadingRefs(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setDoctorId('');
      setPatient('');
      setFileNumber('');
      setBoxNumber('');
      setDeliveryDate('');
      setProsthesisTypeId('');
      setSpecification('');
      setColor('');
      setNotes('');
      setErrors({});
      loadReferenceData();
    }
  }, [isOpen, loadReferenceData]);

  // Options for searchable selects
  const doctorOptions = useMemo(
    () =>
      doctors.map((d) => ({
        value: d.id,
        label: d.clinicName ? `${d.name} (${d.clinicName})` : d.name,
      })),
    [doctors],
  );

  const prosthesisOptions = useMemo(
    () =>
      prosthesisTypes.map((pt) => ({
        value: pt.id,
        label: pt.name,
        badge: pt.price !== undefined && pt.price !== null ? formatCurrency(Number(pt.price)) : undefined,
      })),
    [prosthesisTypes],
  );

  // Validate form
  const validate = (): boolean => {
    const errs: Record<string, string> = {};

    if (!doctorId) {
      errs.doctorId = t(
        'technician.createRequestModal.validation.doctorRequired',
        'Please select a doctor',
      );
    }
    if (!patient.trim()) {
      errs.patient = t(
        'technician.createRequestModal.validation.patientRequired',
        'Patient name is required',
      );
    }
    if (!prosthesisTypeId) {
      errs.prosthesisTypeId = t(
        'technician.createRequestModal.validation.prosthesisRequired',
        'Please select a prosthesis type',
      );
    }
    if (!deliveryDate) {
      errs.deliveryDate = t(
        'technician.createRequestModal.validation.deliveryDateRequired',
        'Delivery date is required',
      );
    }
    if (!specification.trim()) {
      errs.specification = t(
        'technician.createRequestModal.validation.specificationRequired',
        'Specification is required',
      );
    }
    if (!color.trim()) {
      errs.color = t(
        'technician.createRequestModal.validation.colorRequired',
        'Shade / color is required',
      );
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // Submit handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    try {
      setSubmitting(true);

      const payload = {
        doctorId,
        patient: patient.trim(),
        fileNumber: fileNumber.trim() || undefined,
        boxNumber: boxNumber.trim() || undefined,
        deliveryDate: deliveryDate || undefined,
        prosthesisTypeId,
        specification: specification.trim(),
        color: color.trim(),
        notes: notes.trim() || undefined,
        action: 'create' as const,
        processes: [],
      };

      await workOrderService.create(payload);

      toast.success(
        t(
          'technician.createRequestModal.alerts.requestSuccess',
          'Work order requested successfully!',
        ),
      );
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Failed to create work order request', err);
      toast.error(
        err?.response?.data?.message ||
          t(
            'technician.createRequestModal.alerts.requestFailed',
            'Failed to submit work order request. Please try again.',
          ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={t('technician.createRequestModal.title', 'New Work Order Request')}
      subtitle={t(
        'technician.createRequestModal.subtitle',
        'Fill in general specifications to request work order creation',
      )}
      icon={<ClipboardPlus size={19} />}
      iconVariant="blue"
      headerBadge={
        <StageBadge variant="blue" size="sm" mono>
          {folioPreview}
        </StageBadge>
      }
      size="lg"
      zIndex={1060}
      disableClose={submitting}
      footer={
        <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="ui-btn-secondary w-full sm:w-auto"
          >
            {t('technician.createRequestModal.cancelBtn', 'Cancel')}
          </button>
          <button
            type="submit"
            form="tech-create-wo-form"
            disabled={submitting}
            className="ui-btn-primary w-full sm:w-auto"
          >
            {submitting ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                <span>{t('technician.createRequestModal.submittingBtn', 'Submitting...')}</span>
              </>
            ) : (
              <span>{t('technician.createRequestModal.submitBtn', 'Submit Request')}</span>
            )}
          </button>
        </div>
      }
    >
      <form id="tech-create-wo-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
        {/* Info Notice Banner */}
        <AlertBanner
          variant="info"
          description={t(
            'technician.createRequestModal.notice',
            'This request will be created with status "Created". Standard recipe process steps will be auto-generated. Lab administration will review pricing, adjust assignees, and proceed.',
          )}
        />

        {/* Row 1: Doctor & Patient */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Doctor */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-200">
              {t('technician.createRequestModal.doctorLabel', 'Doctor / Clinic')}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <SearchableSelect
              options={doctorOptions}
              value={doctorId}
              onChange={(val) => {
                setDoctorId(val);
                if (errors.doctorId) {
                  setErrors((prev) => {
                    const copy = { ...prev };
                    delete copy.doctorId;
                    return copy;
                  });
                }
              }}
              placeholder={t(
                'technician.createRequestModal.doctorPlaceholder',
                'Select doctor...',
              )}
              disabled={loadingRefs}
            />
            {errors.doctorId && (
              <div className="flex items-center gap-1 text-rose-500 text-[12px]">
                <AlertCircle size={12} />
                <span>{errors.doctorId}</span>
              </div>
            )}
          </div>

          {/* Patient */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-200">
              {t('technician.createRequestModal.patientLabel', 'Patient Name')}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={patient}
              onChange={(e) => {
                setPatient(e.target.value);
                if (errors.patient) {
                  setErrors((prev) => {
                    const copy = { ...prev };
                    delete copy.patient;
                    return copy;
                  });
                }
              }}
              placeholder={t(
                'technician.createRequestModal.patientPlaceholder',
                'e.g. John Smith',
              )}
              className={`ui-input ${errors.patient ? '!border-rose-500' : ''}`}
            />
            {errors.patient && (
              <div className="flex items-center gap-1 text-rose-500 text-[12px]">
                <AlertCircle size={12} />
                <span>{errors.patient}</span>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: File Number, Box Number, Delivery Date */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* File Number */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-200">
              {t('technician.createRequestModal.fileNumberLabel', 'File Number (Optional)')}
            </label>
            <input
              type="text"
              value={fileNumber}
              onChange={(e) => setFileNumber(e.target.value)}
              placeholder={t(
                'technician.createRequestModal.fileNumberPlaceholder',
                'e.g. F-1029',
              )}
              className="ui-input"
            />
          </div>

          {/* Box Number */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-200">
              {t('technician.createRequestModal.boxNumberLabel', 'Box Number (Optional)')}
            </label>
            <input
              type="text"
              value={boxNumber}
              onChange={(e) => setBoxNumber(e.target.value)}
              placeholder={t(
                'technician.createRequestModal.boxNumberPlaceholder',
                'e.g. B-04',
              )}
              className="ui-input"
            />
          </div>

          {/* Delivery Date */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-200">
              {t('technician.createRequestModal.deliveryDateLabel', 'Delivery Date')}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              value={deliveryDate}
              onChange={(e) => {
                setDeliveryDate(e.target.value);
                if (errors.deliveryDate) {
                  setErrors((prev) => {
                    const copy = { ...prev };
                    delete copy.deliveryDate;
                    return copy;
                  });
                }
              }}
              className={`ui-input ${errors.deliveryDate ? '!border-rose-500' : ''}`}
            />
            {errors.deliveryDate && (
              <div className="flex items-center gap-1 text-rose-500 text-[12px]">
                <AlertCircle size={12} />
                <span>{errors.deliveryDate}</span>
              </div>
            )}
          </div>
        </div>

        {/* Row 3: Prosthesis Type & Color */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Prosthesis Type */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-200">
              {t('technician.createRequestModal.prosthesisTypeLabel', 'Prosthesis Type')}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <SearchableSelect
              options={prosthesisOptions}
              value={prosthesisTypeId}
              onChange={(val) => {
                setProsthesisTypeId(val);
                if (errors.prosthesisTypeId) {
                  setErrors((prev) => {
                    const copy = { ...prev };
                    delete copy.prosthesisTypeId;
                    return copy;
                  });
                }
              }}
              placeholder={t(
                'technician.createRequestModal.prosthesisTypePlaceholder',
                'Select prosthesis type...',
              )}
              disabled={loadingRefs}
            />
            {errors.prosthesisTypeId && (
              <div className="flex items-center gap-1 text-rose-500 text-[12px]">
                <AlertCircle size={12} />
                <span>{errors.prosthesisTypeId}</span>
              </div>
            )}
          </div>

          {/* Color / Shade */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-200">
              {t('technician.createRequestModal.colorLabel', 'Shade / Color')}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={color}
              onChange={(e) => {
                setColor(e.target.value);
                if (errors.color) {
                  setErrors((prev) => {
                    const copy = { ...prev };
                    delete copy.color;
                    return copy;
                  });
                }
              }}
              placeholder={t(
                'technician.createRequestModal.colorPlaceholder',
                'e.g. A2, 3D Master, BL3...',
              )}
              className={`ui-input ${errors.color ? '!border-rose-500' : ''}`}
            />
            {errors.color && (
              <div className="flex items-center gap-1 text-rose-500 text-[12px]">
                <AlertCircle size={12} />
                <span>{errors.color}</span>
              </div>
            )}
          </div>
        </div>

        {/* Specification */}
        <div className="flex flex-col gap-1.5">
          <label className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-200">
            {t('technician.createRequestModal.specificationLabel', 'Dental Specifications')}{' '}
            <span className="text-rose-500">*</span>
          </label>
          <textarea
            rows={3}
            value={specification}
            onChange={(e) => {
              setSpecification(e.target.value);
              if (errors.specification) {
                setErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.specification;
                  return copy;
                });
              }
            }}
            placeholder={t(
              'technician.createRequestModal.specificationPlaceholder',
              'Enter detailed clinical specs or preparation notes...',
            )}
            className={`ui-textarea min-h-[82px] ${errors.specification ? '!border-rose-500' : ''}`}
          />
          {errors.specification && (
            <div className="flex items-center gap-1 text-rose-500 text-[12px]">
              <AlertCircle size={12} />
              <span>{errors.specification}</span>
            </div>
          )}
        </div>

        {/* Special Notes / Instructions */}
        <div className="flex flex-col gap-1.5">
          <label className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-200">
            {t('technician.createRequestModal.notesLabel', 'Special Notes / Instructions (Optional)')}
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t(
              'technician.createRequestModal.notesPlaceholder',
              'Any additional notes for the lab administration...',
            )}
            className="ui-textarea min-h-[64px]"
          />
        </div>
      </form>
    </ModalShell>
  );
};
