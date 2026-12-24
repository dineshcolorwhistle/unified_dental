import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FilePlus2,
  Loader2,
  Stethoscope,
  Calendar,
  DollarSign,
  FlaskConical,
  Hash,
  Info,
} from 'lucide-react';
import { useToast } from '../../core/context/ToastContext';
import { formatCurrency } from '../../core/utils/dateUtils';
import { getApiErrorMessage } from '../../core/utils/apiError';
import type { ClinicLabItem } from '../../services/clinicLabService';
import {
  clinicWorkOrderService,
  type ClinicWorkOrderCreateContext,
  type ClinicWorkOrderItem,
} from '../../services/clinicWorkOrderService';
import {
  SearchableSelect,
  type SearchableSelectOption,
} from '../common/SearchableSelect';
import { ModalShell, AlertBanner } from '../ui';

interface CreateClinicWorkOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  lab: ClinicLabItem | null;
  onCreated?: (workOrder: ClinicWorkOrderItem) => void;
}

export const CreateClinicWorkOrderModal: React.FC<
  CreateClinicWorkOrderModalProps
> = ({ isOpen, onClose, lab, onCreated }) => {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const toastRef = React.useRef(toast);
  toastRef.current = toast;

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [context, setContext] = useState<ClinicWorkOrderCreateContext | null>(null);

  const [prosthesisTypeId, setProsthesisTypeId] = useState('');
  const [patientId, setPatientId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [color, setColor] = useState('');
  const [specification, setSpecification] = useState('');
  const [notes, setNotes] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');

  useEffect(() => {
    if (!isOpen || !lab?.id) {
      setContext(null);
      setProsthesisTypeId('');
      setPatientId('');
      setDoctorId('');
      setColor('');
      setSpecification('');
      setNotes('');
      setDeliveryDate('');
      setErrorMsg('');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg('');

    clinicWorkOrderService
      .getCreateContext(lab.id)
      .then((res) => {
        if (cancelled) return;
        setContext(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(
            getApiErrorMessage(err, t('clinicLabs.createWoModal.loadFailed')),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, lab?.id, t]);

  const currency = context?.lab?.currency || 'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const fmtMoney = useCallback(
    (val: number | string | null | undefined) =>
      formatCurrency(val, currency, currencyLocale),
    [currency, currencyLocale],
  );

  const selectedProsthesis = useMemo(
    () =>
      context?.prosthesisTypes.find((p) => p.id === prosthesisTypeId) || null,
    [context?.prosthesisTypes, prosthesisTypeId],
  );

  const prosthesisOptions: SearchableSelectOption[] = useMemo(() => {
    return (context?.prosthesisTypes || []).map((pt) => ({
      value: pt.id,
      label: pt.name,
      sublabel: pt.description || undefined,
      badge: fmtMoney(pt.price),
      badgeBg: 'rgba(14, 165, 233, 0.12)',
      badgeColor: '#0284C7',
    }));
  }, [context?.prosthesisTypes, fmtMoney]);

  const patientOptions: SearchableSelectOption[] = useMemo(() => {
    return (context?.patients || []).map((p) => ({
      value: p.id,
      label: `${p.fullName} (${p.recordNumber})`,
      sublabel: p.phone || p.recordNumber,
    }));
  }, [context?.patients]);

  const doctorOptions: SearchableSelectOption[] = useMemo(() => {
    return (context?.doctors || []).map((d) => ({
      value: d.id,
      label: d.name,
      sublabel: [d.specialization, d.email].filter(Boolean).join(' · '),
    }));
  }, [context?.doctors]);

  const hasAssignedProstheses = (context?.prosthesisTypes.length || 0) > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lab?.id || !context) return;

    if (!prosthesisTypeId) {
      setErrorMsg(t('clinicLabs.createWoModal.validationSelectProsthesis'));
      return;
    }
    if (!patientId) {
      setErrorMsg(t('clinicLabs.createWoModal.validationSelectPatient'));
      return;
    }
    if (!doctorId) {
      setErrorMsg(t('clinicLabs.createWoModal.validationSelectDoctor'));
      return;
    }
    if (!color.trim()) {
      setErrorMsg(t('clinicLabs.createWoModal.validationColor'));
      return;
    }
    if (!specification.trim()) {
      setErrorMsg(t('clinicLabs.createWoModal.validationSpecification'));
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const created = await clinicWorkOrderService.createWorkOrder({
        clinicLabId: lab.id,
        prosthesisTypeId,
        patientId,
        doctorId,
        color: color.trim(),
        specification: specification.trim(),
        notes: notes.trim() || undefined,
        deliveryDate: deliveryDate || undefined,
      });

      toastRef.current.success(
        t('clinicLabs.createWoModal.saveSuccess', {
          folio: created.folioNumber,
        }),
      );
      onCreated?.(created);
      onClose();
    } catch (err) {
      const msg = getApiErrorMessage(
        err,
        t('clinicLabs.createWoModal.saveFailed'),
      );
      setErrorMsg(msg);
      toastRef.current.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={t('clinicLabs.createWoModal.title')}
      subtitle={t('clinicLabs.createWoModal.subtitle', {
        lab: lab?.name || '',
      })}
      icon={<FilePlus2 size={20} />}
      iconVariant="blue"
      size="lg"
      zIndex={1120}
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 w-full">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="ui-btn-secondary w-full sm:w-auto min-h-[42px]"
          >
            {t('clinicLabs.createWoModal.cancelBtn')}
          </button>
          <button
            type="submit"
            form="create-clinic-wo-form"
            disabled={loading || submitting || !hasAssignedProstheses}
            className="ui-btn-primary w-full sm:w-auto min-h-[42px]"
          >
            {submitting ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <FilePlus2 size={16} />
            )}
            <span>
              {submitting
                ? t('clinicLabs.createWoModal.submittingBtn')
                : t('clinicLabs.createWoModal.submitBtn')}
            </span>
          </button>
        </div>
      }
    >
      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2.5 text-light-on-surface-variant text-body-md">
          <Loader2 size={18} className="animate-spin text-light-primary" />
          <span>{t('common.loading', 'Loading...')}</span>
        </div>
      ) : (
        <form
          id="create-clinic-wo-form"
          onSubmit={handleSubmit}
          className="flex flex-col gap-4"
        >
          {errorMsg && (
            <AlertBanner
              variant="danger"
              onDismiss={() => setErrorMsg('')}
              message={errorMsg}
            />
          )}

          {context && !hasAssignedProstheses && (
            <AlertBanner
              variant="warning"
              message={t('clinicLabs.createWoModal.noAssignedProstheses')}
            />
          )}

          {/* Row 1: Preselected Connected Lab + Auto-Generated Folio Number */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-bold text-light-on-surface mb-1.5">
                {t('clinicLabs.createWoModal.labLabel')}
              </label>
              <div className="relative flex items-center">
                <FlaskConical
                  size={15}
                  className="absolute left-3 text-light-primary pointer-events-none"
                />
                <input
                  type="text"
                  readOnly
                  value={
                    context?.lab?.labBranchName
                      ? `${lab?.name || context.lab.name} (${context.lab.labBranchName})`
                      : lab?.name || context?.lab?.name || ''
                  }
                  className="ui-input pl-9 min-h-[42px] bg-slate-well/70 font-semibold cursor-default"
                />
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-bold text-light-on-surface mb-1.5">
                {t('clinicLabs.createWoModal.folioLabel')}
              </label>
              <div className="relative flex items-center">
                <Hash
                  size={15}
                  className="absolute left-3 text-stage-blue-text pointer-events-none"
                />
                <input
                  type="text"
                  readOnly
                  value={context?.folioNumber || '—'}
                  className="ui-input pl-9 min-h-[42px] bg-slate-well/70 font-mono font-bold text-stage-blue-text cursor-default"
                />
              </div>
              <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
                {t('clinicLabs.createWoModal.folioAutoHint')}
              </p>
            </div>
          </div>

          {/* Row 2: Prosthesis Type + Read-only Price */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
            <div className="sm:col-span-8">
              <label className="block text-[12px] font-bold text-light-on-surface mb-1.5">
                {t('clinicLabs.createWoModal.prosthesisLabel')}{' '}
                <span className="text-stage-rose-text">*</span>
              </label>
              <SearchableSelect
                options={prosthesisOptions}
                value={prosthesisTypeId}
                onChange={setProsthesisTypeId}
                placeholder={t('clinicLabs.createWoModal.selectProsthesis')}
                searchPlaceholder={t(
                  'clinicLabs.createWoModal.searchProsthesis',
                )}
                disabled={submitting || !hasAssignedProstheses}
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-[12px] font-bold text-light-on-surface mb-1.5">
                {t('clinicLabs.createWoModal.priceLabel')}
              </label>
              <div className="relative flex items-center">
                <DollarSign
                  size={15}
                  className="absolute left-3 text-stage-emerald-text pointer-events-none"
                />
                <input
                  type="text"
                  readOnly
                  value={
                    selectedProsthesis ? fmtMoney(selectedProsthesis.price) : '—'
                  }
                  className="ui-input pl-9 min-h-[42px] bg-slate-well/70 font-mono font-bold text-stage-emerald-text cursor-default"
                />
              </div>
              <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
                {t('clinicLabs.createWoModal.priceReadOnlyHint')}
              </p>
            </div>
          </div>

          {/* Row 3: Patient + Doctor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-bold text-light-on-surface mb-1.5">
                {t('clinicLabs.createWoModal.patientLabel')}{' '}
                <span className="text-stage-rose-text">*</span>
              </label>
              <SearchableSelect
                options={patientOptions}
                value={patientId}
                onChange={setPatientId}
                placeholder={
                  patientOptions.length > 0
                    ? t('clinicLabs.createWoModal.selectPatient')
                    : t('clinicLabs.createWoModal.noPatients')
                }
                searchPlaceholder={t('clinicLabs.createWoModal.searchPatient')}
                disabled={submitting || patientOptions.length === 0}
              />
            </div>

            <div>
              <label className="block text-[12px] font-bold text-light-on-surface mb-1.5">
                {t('clinicLabs.createWoModal.doctorLabel')}{' '}
                <span className="text-stage-rose-text">*</span>
              </label>
              <SearchableSelect
                options={doctorOptions}
                value={doctorId}
                onChange={setDoctorId}
                placeholder={
                  doctorOptions.length > 0
                    ? t('clinicLabs.createWoModal.selectDoctor')
                    : t('clinicLabs.createWoModal.noDoctors')
                }
                searchPlaceholder={t('clinicLabs.createWoModal.searchDoctor')}
                disabled={submitting || doctorOptions.length === 0}
                icon={<Stethoscope size={14} />}
              />
            </div>
          </div>

          <div className="rounded-lg border border-stage-blue-border/60 bg-stage-blue-bg/30 px-3 py-2 flex items-start gap-2 text-[12px] text-light-on-surface-variant">
            <Info size={15} className="text-stage-blue-text shrink-0 mt-0.5" />
            <span>{t('clinicLabs.createWoModal.doctorValidationNote')}</span>
          </div>

          {/* Row 4: Colour + Delivery Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="clinic-wo-color"
                className="block text-[12px] font-bold text-light-on-surface mb-1.5"
              >
                {t('clinicLabs.createWoModal.colorLabel')}{' '}
                <span className="text-stage-rose-text">*</span>
              </label>
              <input
                id="clinic-wo-color"
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                disabled={submitting}
                placeholder={t('clinicLabs.createWoModal.colorPlaceholder')}
                className="ui-input min-h-[42px]"
                required
              />
            </div>

            <div>
              <label
                htmlFor="clinic-wo-delivery-date"
                className="block text-[12px] font-bold text-light-on-surface mb-1.5"
              >
                {t('clinicLabs.createWoModal.deliveryDateLabel')}
              </label>
              <div className="relative flex items-center">
                <Calendar
                  size={15}
                  className="absolute left-3 text-light-on-surface-variant pointer-events-none"
                />
                <input
                  id="clinic-wo-delivery-date"
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  disabled={submitting}
                  className="ui-input pl-9 min-h-[42px]"
                />
              </div>
            </div>
          </div>

          {/* Row 5: Specification */}
          <div>
            <label
              htmlFor="clinic-wo-specification"
              className="block text-[12px] font-bold text-light-on-surface mb-1.5"
            >
              {t('clinicLabs.createWoModal.specificationLabel')}{' '}
              <span className="text-stage-rose-text">*</span>
            </label>
            <textarea
              id="clinic-wo-specification"
              rows={2}
              value={specification}
              onChange={(e) => setSpecification(e.target.value)}
              disabled={submitting}
              placeholder={t('clinicLabs.createWoModal.specificationPlaceholder')}
              className="ui-textarea min-h-[72px]"
              required
            />
          </div>

          {/* Row 6: Notes */}
          <div>
            <label
              htmlFor="clinic-wo-notes"
              className="block text-[12px] font-bold text-light-on-surface mb-1.5"
            >
              {t('clinicLabs.createWoModal.notesLabel')}
            </label>
            <textarea
              id="clinic-wo-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={submitting}
              placeholder={t('clinicLabs.createWoModal.notesPlaceholder')}
              className="ui-textarea min-h-[68px]"
            />
          </div>
        </form>
      )}
    </ModalShell>
  );
};
