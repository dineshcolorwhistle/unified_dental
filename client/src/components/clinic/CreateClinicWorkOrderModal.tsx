import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
  type ClinicWorkOrderConnectedLabOption,
  type ClinicWorkOrderCreateContext,
  type ClinicWorkOrderDoctorOption,
  type ClinicWorkOrderItem,
  type ClinicWorkOrderPatientOption,
} from '../../services/clinicWorkOrderService';
import {
  SearchableSelect,
  type SearchableSelectOption,
} from '../common/SearchableSelect';
import { ModalShell, AlertBanner } from '../ui';

interface CreateClinicWorkOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  lab?: ClinicLabItem | null;
  onCreated?: (workOrder: ClinicWorkOrderItem) => void;
}

export const CreateClinicWorkOrderModal: React.FC<
  CreateClinicWorkOrderModalProps
> = ({ isOpen, onClose, lab, onCreated }) => {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const tRef = useRef(t);
  tRef.current = t;

  const [initLoading, setInitLoading] = useState(false);
  const [labContextLoading, setLabContextLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [connectedLabs, setConnectedLabs] = useState<
    ClinicWorkOrderConnectedLabOption[]
  >([]);
  const [patients, setPatients] = useState<ClinicWorkOrderPatientOption[]>([]);
  const [doctors, setDoctors] = useState<ClinicWorkOrderDoctorOption[]>([]);
  const [labContext, setLabContext] =
    useState<ClinicWorkOrderCreateContext | null>(null);

  const [selectedLabId, setSelectedLabId] = useState('');
  const [prosthesisTypeId, setProsthesisTypeId] = useState('');
  const [patientId, setPatientId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [color, setColor] = useState('');
  const [specification, setSpecification] = useState('');
  const [notes, setNotes] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');

  const labRequestSeqRef = useRef(0);

  // Initialize connected labs, patients, and doctors when modal opens
  useEffect(() => {
    if (!isOpen) {
      labRequestSeqRef.current += 1;
      setInitLoading(false);
      setLabContextLoading(false);
      setConnectedLabs([]);
      setPatients([]);
      setDoctors([]);
      setLabContext(null);
      setSelectedLabId('');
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
    setSelectedLabId(lab?.id || '');
    setProsthesisTypeId('');
    setLabContext(null);
    setErrorMsg('');
    setInitLoading(true);

    clinicWorkOrderService
      .getCreateInit()
      .then((res) => {
        if (cancelled) return;
        setConnectedLabs(res.labs || []);
        setPatients(res.patients || []);
        setDoctors(res.doctors || []);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(
            getApiErrorMessage(err, tRef.current('clinicLabs.createWoModal.loadFailed')),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setInitLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, lab?.id]);

  // Fetch lab-specific folio number and assigned prosthesis types whenever selectedLabId changes
  useEffect(() => {
    if (!isOpen || !selectedLabId) {
      setLabContext(null);
      setLabContextLoading(false);
      return;
    }

    let cancelled = false;
    const reqSeq = ++labRequestSeqRef.current;
    setLabContextLoading(true);

    clinicWorkOrderService
      .getCreateContext(selectedLabId)
      .then((res) => {
        if (cancelled || reqSeq !== labRequestSeqRef.current) return;
        setLabContext(res);
        if (res.patients?.length) {
          setPatients((prev) => (prev.length > 0 ? prev : res.patients));
        }
        if (res.doctors?.length) {
          setDoctors((prev) => (prev.length > 0 ? prev : res.doctors));
        }
      })
      .catch((err) => {
        if (!cancelled && reqSeq === labRequestSeqRef.current) {
          setLabContext(null);
          setErrorMsg(
            getApiErrorMessage(err, tRef.current('clinicLabs.createWoModal.loadFailed')),
          );
        }
      })
      .finally(() => {
        if (!cancelled && reqSeq === labRequestSeqRef.current) {
          setLabContextLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedLabId]);

  const handleLabChange = (nextLabId: string) => {
    if (nextLabId === selectedLabId) return;
    setSelectedLabId(nextLabId);
    setProsthesisTypeId('');
    setLabContext(null);
    setErrorMsg('');
  };

  const effectiveLabs = useMemo<ClinicWorkOrderConnectedLabOption[]>(() => {
    if (connectedLabs.length > 0) return connectedLabs;
    if (lab && lab.connectionStatus === 'CONNECTED') {
      return [
        {
          id: lab.id,
          name: lab.name,
          partnerCode: lab.partnerCode,
          isSameTenant: lab.isSameTenant,
          labTenantName: lab.remoteTenantName,
          labBranchName: lab.remoteBranchName,
        },
      ];
    }
    return [];
  }, [connectedLabs, lab]);

  const selectedLabMeta = useMemo(
    () => effectiveLabs.find((item) => item.id === selectedLabId) || null,
    [effectiveLabs, selectedLabId],
  );

  const currency = labContext?.lab?.currency || 'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const fmtMoney = useCallback(
    (val: number | string | null | undefined) =>
      formatCurrency(val, currency, currencyLocale),
    [currency, currencyLocale],
  );

  const selectedProsthesis = useMemo(
    () =>
      labContext?.prosthesisTypes.find((p) => p.id === prosthesisTypeId) ||
      null,
    [labContext?.prosthesisTypes, prosthesisTypeId],
  );

  const labOptions: SearchableSelectOption[] = useMemo(() => {
    return effectiveLabs.map((item) => ({
      value: item.id,
      label: item.name,
      sublabel:
        [item.labTenantName, item.labBranchName]
          .filter(Boolean)
          .join(' · ') ||
        item.partnerCode ||
        undefined,
      badge: item.partnerCode || undefined,
    }));
  }, [effectiveLabs]);

  const prosthesisOptions: SearchableSelectOption[] = useMemo(() => {
    return (labContext?.prosthesisTypes || []).map((pt) => ({
      value: pt.id,
      label: pt.name,
      sublabel: pt.description || undefined,
      badge: fmtMoney(pt.price),
      badgeBg: 'rgba(14, 165, 233, 0.12)',
      badgeColor: '#0284C7',
    }));
  }, [labContext?.prosthesisTypes, fmtMoney]);

  const patientOptions: SearchableSelectOption[] = useMemo(() => {
    const sourcePatients =
      patients.length > 0 ? patients : labContext?.patients || [];
    return sourcePatients.map((p) => ({
      value: p.id,
      label: `${p.fullName} (${p.recordNumber})`,
      sublabel: p.phone || p.recordNumber,
    }));
  }, [patients, labContext?.patients]);

  const doctorOptions: SearchableSelectOption[] = useMemo(() => {
    const sourceDoctors =
      doctors.length > 0 ? doctors : labContext?.doctors || [];
    return sourceDoctors.map((d) => ({
      value: d.id,
      label: d.name,
      sublabel: [d.specialization, d.email].filter(Boolean).join(' · '),
    }));
  }, [doctors, labContext?.doctors]);

  const hasConnectedLabs = effectiveLabs.length > 0;
  const hasAssignedProstheses = (labContext?.prosthesisTypes.length || 0) > 0;

  const modalSubtitle =
    selectedLabMeta?.name || labContext?.lab?.name
      ? t('clinicLabs.createWoModal.subtitle', {
          lab: labContext?.lab?.name || selectedLabMeta?.name || '',
        })
      : t('clinicLabs.createWoModal.subtitleSelectLab');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLabId) {
      setErrorMsg(t('clinicLabs.createWoModal.validationSelectLab'));
      return;
    }
    if (!labContext || labContextLoading) return;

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
        clinicLabId: selectedLabId,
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
      subtitle={modalSubtitle}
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
            disabled={
              initLoading ||
              labContextLoading ||
              submitting ||
              !selectedLabId ||
              !hasAssignedProstheses
            }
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
      {initLoading ? (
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

          {!hasConnectedLabs && (
            <AlertBanner
              variant="warning"
              message={t('clinicLabs.createWoModal.noConnectedLabs')}
            />
          )}

          {selectedLabId &&
            !labContextLoading &&
            labContext &&
            !hasAssignedProstheses && (
              <AlertBanner
                variant="warning"
                message={t('clinicLabs.createWoModal.noAssignedProstheses')}
              />
            )}

          {/* Row 1: Connected Lab Dropdown + Auto-Generated Folio Number */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-bold text-light-on-surface mb-1.5">
                {t('clinicLabs.createWoModal.labLabel')}{' '}
                <span className="text-stage-rose-text">*</span>
              </label>
              <SearchableSelect
                options={labOptions}
                value={selectedLabId}
                onChange={handleLabChange}
                placeholder={
                  hasConnectedLabs
                    ? t('clinicLabs.createWoModal.selectLab')
                    : t('clinicLabs.createWoModal.noConnectedLabs')
                }
                searchPlaceholder={t('clinicLabs.createWoModal.searchLab')}
                disabled={submitting || !hasConnectedLabs}
                icon={<FlaskConical size={14} className="text-light-primary" />}
              />
            </div>

            <div>
              <label className="block text-[12px] font-bold text-light-on-surface mb-1.5">
                {t('clinicLabs.createWoModal.folioLabel')}
              </label>
              <div className="relative flex items-center">
                {labContextLoading ? (
                  <Loader2
                    size={15}
                    className="absolute left-3 text-stage-blue-text animate-spin pointer-events-none"
                  />
                ) : (
                  <Hash
                    size={15}
                    className="absolute left-3 text-stage-blue-text pointer-events-none"
                  />
                )}
                <input
                  type="text"
                  readOnly
                  value={
                    labContextLoading
                      ? '...'
                      : labContext?.folioNumber || '—'
                  }
                  className="ui-input pl-9 min-h-[42px] bg-slate-well/70 font-mono font-bold text-stage-blue-text cursor-default"
                />
              </div>
              <p className="text-[11px] text-light-on-surface-variant mt-1 mb-0">
                {labContextLoading
                  ? t('clinicLabs.createWoModal.fetchingLabData')
                  : selectedLabId
                  ? t('clinicLabs.createWoModal.folioAutoHint')
                  : t('clinicLabs.createWoModal.folioSelectLabHint')}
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
                placeholder={
                  !selectedLabId
                    ? t('clinicLabs.createWoModal.selectLabFirst')
                    : labContextLoading
                    ? t('clinicLabs.createWoModal.fetchingLabData')
                    : t('clinicLabs.createWoModal.selectProsthesis')
                }
                searchPlaceholder={t(
                  'clinicLabs.createWoModal.searchProsthesis',
                )}
                disabled={
                  submitting ||
                  !selectedLabId ||
                  labContextLoading ||
                  !hasAssignedProstheses
                }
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
