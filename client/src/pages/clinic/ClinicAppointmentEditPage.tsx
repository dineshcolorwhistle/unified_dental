import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { clinicServiceService, ClinicServiceItem } from '../../services/clinicServiceService';
import { getTodayDateString } from '../../core/utils/dateUtils';
import {
  PageHeader,
  BentoCard,
  SegmentedTabs,
  StageBadge,
  AlertBanner,
  AppIcon,
} from '../../components/ui';

interface SiblingPlanAppointment {
  id: string;
  appointmentNumber: string;
  doctorId: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  status: string;
  doctor?: {
    id: string;
    name: string;
    email?: string;
    colorCode?: string | null;
  } | null;
  appointmentServices?: Array<{
    id: string;
    serviceId: string;
    serviceName: string;
    unitPrice: number | string;
    quantity: number;
  }>;
}

interface AppointmentDetail {
  id: string;
  appointmentNumber: string;
  patientId: string;
  doctorId: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  type: string;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  reason?: string | null;
  notes?: string | null;
  expectedAmount?: number | string | null;
  patientOdontogramId?: string | null;
  treatmentPlanGroupId?: string | null;
  treatmentPlanGroupName?: string | null;
  patient?: {
    id: string;
    recordNumber: string;
    firstName: string;
    fatherLastName?: string | null;
    motherLastName?: string | null;
    phoneCountryCode?: string | null;
    phoneNumber?: string | null;
  } | null;
  doctor?: {
    id: string;
    name: string;
    email?: string;
    colorCode?: string | null;
  } | null;
  appointmentServices?: Array<{
    id: string;
    serviceId: string;
    serviceName: string;
    unitPrice: number | string;
    quantity: number;
  }>;
  siblingPlanAppointments?: SiblingPlanAppointment[];
}

interface DoctorOption {
  id: string;
  name: string;
  email?: string;
  roleName?: string;
  colorCode?: string | null;
}

interface SlotItem {
  startTime: string;
  endTime: string;
  available: boolean;
}

const APPOINTMENT_TYPES = [
  { value: 'CONSULTATION', labelEn: 'Consultation', labelEs: 'Consulta' },
  { value: 'FOLLOW_UP', labelEn: 'Follow-up', labelEs: 'Seguimiento' },
  { value: 'EMERGENCY', labelEn: 'Emergency', labelEs: 'Urgencia' },
  { value: 'CHECKUP', labelEn: 'Checkup / Evaluation', labelEs: 'Evaluación' },
  { value: 'PROCEDURE', labelEn: 'Procedure / Surgery', labelEs: 'Procedimiento' },
  { value: 'OTHER', labelEn: 'Other', labelEs: 'Otro' },
];

const STATUS_BADGE_MAP: Record<
  string,
  { labelEn: string; labelEs: string; variant: 'blue' | 'amber' | 'violet' | 'rose' }
> = {
  SCHEDULED: { labelEn: 'Scheduled', labelEs: 'Programada', variant: 'blue' },
  IN_PROGRESS: { labelEn: 'In Progress', labelEs: 'En Progreso', variant: 'amber' },
  COMPLETED: { labelEn: 'Completed', labelEs: 'Completada', variant: 'violet' },
  CANCELLED: { labelEn: 'Cancelled', labelEs: 'Cancelada', variant: 'rose' },
};

const getTodayString = () => getTodayDateString();

const calculateEndTimeString = (start: string, durationMins: number = 30): string => {
  if (!start) return '';
  const [h, m] = start.split(':').map(Number);
  const total = h * 60 + (m || 0) + durationMins;
  const eh = String(Math.floor(total / 60) % 24).padStart(2, '0');
  const em = String(total % 60).padStart(2, '0');
  return `${eh}:${em}`;
};

export const ClinicAppointmentEditPage: React.FC = () => {
  const { appointmentId } = useParams<{ appointmentId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { isClinicAdmin } = useAuth();
  const { success, error } = useToast();

  const isSpanish = i18n.language?.startsWith('es');
  const canEdit = Boolean(isClinicAdmin);
  const returnTo = searchParams.get('returnTo');
  const returnPatientId = searchParams.get('patientId');

  const [loading, setLoading] = useState<boolean>(true);
  const [appointment, setAppointment] = useState<AppointmentDetail | null>(null);
  const [originalDate, setOriginalDate] = useState<string>('');
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [doctorServices, setDoctorServices] = useState<ClinicServiceItem[]>([]);
  const [loadingDoctorServices, setLoadingDoctorServices] = useState<boolean>(false);
  const [availableSlots, setAvailableSlots] = useState<SlotItem[]>([]);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [activeMobileTab, setActiveMobileTab] = useState<'form' | 'slots'>('form');

  const [formData, setFormData] = useState({
    patientId: '',
    doctorId: '',
    date: getTodayString(),
    startTime: '',
    endTime: '',
    durationMinutes: 30,
    type: 'CONSULTATION',
    serviceIds: [] as string[],
    expectedAmount: 0,
    notes: '',
  });

  const fetchDoctorServices = useCallback(async (doctorId: string) => {
    if (!doctorId) {
      setDoctorServices([]);
      return;
    }
    try {
      setLoadingDoctorServices(true);
      const svcs = await clinicServiceService.getByDoctor(doctorId);
      setDoctorServices(svcs);
    } catch (err) {
      console.error('Failed to load doctor services:', err);
      setDoctorServices([]);
    } finally {
      setLoadingDoctorServices(false);
    }
  }, []);

  const fetchAvailableSlots = useCallback(
    async (docId: string, dateStr: string, duration: number) => {
      if (!docId || !dateStr) {
        setAvailableSlots([]);
        return;
      }
      try {
        setLoadingSlots(true);
        const query = new URLSearchParams({
          doctorId: docId,
          date: dateStr,
          durationMinutes: String(duration || 30),
        });
        if (appointmentId) query.append('excludeAppointmentId', appointmentId);

        const res = await api.get(
          `/clinic/appointments/working-hours/available-slots?${query.toString()}`,
        );
        const raw = res.data?.slots || [];
        const parsed: SlotItem[] = Array.isArray(raw)
          ? raw.map((s: any) =>
              typeof s === 'string'
                ? { startTime: s, endTime: calculateEndTimeString(s, duration), available: true }
                : { startTime: s.startTime, endTime: s.endTime, available: s.available !== false },
            )
          : [];
        setAvailableSlots(parsed);
      } catch (err) {
        console.error('Failed to load available slots:', err);
        setAvailableSlots([]);
      } finally {
        setLoadingSlots(false);
      }
    },
    [appointmentId],
  );

  const loadAppointmentData = useCallback(async (silent = false) => {
    if (!appointmentId) return;
    try {
      if (!silent) setLoading(true);
      const [aptRes, docsRes] = await Promise.all([
        api.get(`/clinic/appointments/${appointmentId}`),
        api.get('/clinic/appointments/working-hours/doctors'),
      ]);

      const apt: AppointmentDetail = aptRes.data;
      setAppointment(apt);

      const docs = Array.isArray(docsRes.data) ? docsRes.data : docsRes.data?.doctors || [];
      setDoctors(docs);

      const dStr = apt.date ? apt.date.substring(0, 10) : getTodayString();
      setOriginalDate(dStr);

      const initialServiceIds = (apt.appointmentServices || []).map((s) => s.serviceId);
      setFormData({
        patientId: apt.patientId,
        doctorId: apt.doctorId,
        date: dStr,
        startTime: apt.startTime,
        endTime: apt.endTime,
        durationMinutes: apt.durationMinutes || 30,
        type: apt.type || 'CONSULTATION',
        serviceIds: initialServiceIds,
        expectedAmount: Number(apt.expectedAmount || 0),
        notes: apt.notes || '',
      });

      if (apt.doctorId) {
        fetchDoctorServices(apt.doctorId);
        if (apt.status === 'SCHEDULED' && dStr) {
          fetchAvailableSlots(apt.doctorId, dStr, apt.durationMinutes || 30);
        }
      }
    } catch (err: any) {
      console.error('Failed to load appointment:', err);
      error(
        err?.response?.data?.message ||
          t('appointments.appointmentNotFound', 'Appointment not found.'),
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, [appointmentId, fetchDoctorServices, fetchAvailableSlots, error, t]);

  useEffect(() => {
    loadAppointmentData();
  }, [loadAppointmentData]);

  const handleBack = () => {
    const targetPatientId = returnPatientId || appointment?.patientId;
    if (returnTo === 'treatment-plan' && targetPatientId) {
      navigate(`/clinic/patients/${targetPatientId}/treatment-plan`);
      return;
    }
    navigate('/clinic/appointments');
  };

  const isSlotLocked = Boolean(
    appointment && (appointment.status === 'IN_PROGRESS' || appointment.status === 'COMPLETED'),
  );
  const isAppointmentEnded = Boolean(appointment && appointment.status === 'COMPLETED');
  const isAppointmentCancelled = Boolean(appointment && appointment.status === 'CANCELLED');
  const isFormLocked = isAppointmentEnded || isAppointmentCancelled;
  const canSubmitEdit = canEdit && !isFormLocked;

  const doctorFormOptions: SearchableSelectOption[] = useMemo(
    () =>
      doctors.map((d) => ({
        value: d.id,
        label: `Dr. ${d.name}`,
        sublabel: d.roleName || (isSpanish ? 'Doctor de Clínica' : 'Clinic Doctor'),
      })),
    [doctors, isSpanish],
  );

  const durationOptions: SearchableSelectOption[] = useMemo(
    () =>
      [15, 30, 45, 60, 90, 120].map((mins) => ({
        value: String(mins),
        label: `${mins} ${isSpanish ? 'minutos' : 'minutes'}`,
      })),
    [isSpanish],
  );

  const typeOptions: SearchableSelectOption[] = useMemo(
    () =>
      APPOINTMENT_TYPES.map((tp) => ({
        value: tp.value,
        label: isSpanish ? tp.labelEs : tp.labelEn,
      })),
    [isSpanish],
  );

  const handleDurationChange = (newDur: number) => {
    const dur = newDur || 30;
    setFormData((prev) => ({
      ...prev,
      durationMinutes: dur,
      endTime: prev.startTime ? calculateEndTimeString(prev.startTime, dur) : '',
    }));
    if (formData.doctorId && formData.date) {
      fetchAvailableSlots(formData.doctorId, formData.date, dur);
    }
  };

  const handleSelectSlot = (slot: SlotItem) => {
    if (!slot.available || !canSubmitEdit || isSlotLocked) return;
    setFormData((prev) => ({
      ...prev,
      startTime: slot.startTime,
      endTime: slot.endTime,
    }));
    setActiveMobileTab('form');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmitEdit || !appointmentId) return;

    if (!formData.doctorId) {
      error(isSpanish ? 'Por favor selecciona un doctor' : 'Please select a doctor');
      return;
    }
    if (!isSlotLocked && formData.date !== originalDate && formData.date < getTodayString()) {
      error(
        isSpanish
          ? 'No se permiten citas en fechas pasadas'
          : 'Appointments cannot be scheduled on past dates',
      );
      return;
    }
    if (!formData.startTime || !formData.endTime || formData.endTime <= formData.startTime) {
      error(isSpanish ? 'Selecciona un horario válido' : 'Please select a valid time slot');
      return;
    }
    if (!formData.serviceIds || formData.serviceIds.length === 0) {
      error(t('appointments.servicesRequired', 'Please select at least one service'));
      return;
    }

    try {
      setSubmitting(true);
      const payload = isSlotLocked
        ? {
            patientId: formData.patientId,
            doctorId: formData.doctorId,
            type: formData.type,
            serviceIds: formData.serviceIds,
            expectedAmount: formData.expectedAmount,
            notes: formData.notes,
          }
        : formData;

      await api.patch(`/clinic/appointments/${appointmentId}`, payload);
      success(t('appointments.updateSuccess', 'Appointment updated successfully'));
      await loadAppointmentData(true);
    } catch (err: any) {
      error(
        err?.response?.data?.message ||
          t('appointments.updateFailed', 'Failed to update appointment'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[360px] gap-3 text-light-on-surface-variant">
        <AppIcon name="progress_activity" size="xl" className="animate-spin text-medical-blue" />
        <span className="text-body-sm font-medium">{t('common.loading', 'Loading...')}</span>
      </div>
    );
  }

  if (!appointment) {
    return (
      <div className="flex flex-col gap-4">
        <button type="button" onClick={handleBack} className="ui-btn-secondary w-fit !min-h-[40px]">
          <AppIcon name="arrow_back" size="sm" />
          <span>
            {returnTo === 'treatment-plan'
              ? t('appointments.backToTreatmentPlan', 'Back to Treatment Plan')
              : t('appointments.backToAppointments', 'Back to Appointments')}
          </span>
        </button>
        <AlertBanner
          variant="danger"
          message={t('appointments.appointmentNotFound', 'Appointment not found.')}
        />
      </div>
    );
  }

  const stCfg = STATUS_BADGE_MAP[appointment.status] || STATUS_BADGE_MAP.SCHEDULED;
  const patientName = [
    appointment.patient?.firstName,
    appointment.patient?.fatherLastName,
    appointment.patient?.motherLastName,
  ]
    .filter(Boolean)
    .join(' ');
  const siblings = appointment.siblingPlanAppointments || [];
  const targetReturnPatientId = returnPatientId || appointment.patientId;

  return (
    <div className="flex flex-col gap-5 pb-6">
      {/* Top Page Header */}
      <PageHeader
        title={`${t('appointments.editPageTitle', 'Edit Appointment')} #${appointment.appointmentNumber}`}
        subtitle={t(
          'appointments.editPageSubtitle',
          'Modify appointment schedule, doctor, services, or clinical notes',
        )}
        badge={{
          label: isSpanish ? stCfg.labelEs : stCfg.labelEn,
          variant: stCfg.variant,
          showDot: true,
        }}
        leadingIcon={<AppIcon name="edit_calendar" size="lg" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleBack}
              className="ui-btn-secondary !min-h-[40px]"
            >
              <AppIcon name="arrow_back" size="sm" />
              <span>
                {returnTo === 'treatment-plan'
                  ? t('appointments.backToTreatmentPlan', 'Back to Treatment Plan')
                  : t('appointments.backToAppointments', 'Back to Appointments')}
              </span>
            </button>

            {(appointment.status === 'IN_PROGRESS' || appointment.status === 'COMPLETED') && (
              <button
                type="button"
                onClick={() => navigate(`/clinic/appointments/${appointment.id}/income`)}
                className="ui-btn-secondary !min-h-[40px] !text-emerald-700 dark:!text-emerald-300"
              >
                <AppIcon name="payments" size="sm" />
                <span>{t('appointments.incomeAction', 'Income & Billing')}</span>
              </button>
            )}
          </div>
        }
      />

      {/* Treatment Plan Context + Sibling Multi-Doctor Switcher */}
      {appointment.treatmentPlanGroupId && (
        <BentoCard padding="sm">
          <div className="flex flex-col gap-3 p-1">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <AppIcon name="layers" size="sm" className="text-medical-blue" />
                <span className="text-body-sm font-bold text-light-on-surface">
                  {t('appointments.linkedToPlan', 'Linked to Treatment Plan')}:
                </span>
                <StageBadge variant="blue" size="sm">
                  {appointment.treatmentPlanGroupName || appointment.treatmentPlanGroupId}
                </StageBadge>
              </div>

              <button
                type="button"
                onClick={() =>
                  navigate(`/clinic/patients/${targetReturnPatientId}/treatment-plan`)
                }
                className="ui-btn-secondary !min-h-[36px] text-label-md"
              >
                {t('appointments.backToTreatmentPlan', 'Back to Treatment Plan')}
              </button>
            </div>

            {siblings.length > 1 && (
              <div className="flex flex-col gap-2 border-t border-hairline-border pt-2.5">
                <span className="text-[11px] font-bold uppercase text-light-on-surface-variant tracking-wider">
                  {t('appointments.doctorAppointmentsSwitcher', 'Doctor Appointments in This Plan')} (
                  {siblings.length})
                </span>
                <div className="flex flex-wrap gap-2">
                  {siblings.map((sib) => {
                    const isCurrent = sib.id === appointment.id;
                    const docColor = sib.doctor?.colorCode || '#0d9488';
                    const sibSt = STATUS_BADGE_MAP[sib.status] || STATUS_BADGE_MAP.SCHEDULED;
                    return (
                      <button
                        key={sib.id}
                        type="button"
                        onClick={() => {
                          if (!isCurrent) {
                            navigate(
                              `/clinic/appointments/${sib.id}/edit?returnTo=treatment-plan&patientId=${targetReturnPatientId}`,
                            );
                          }
                        }}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 min-h-[40px] rounded-xl text-label-md border transition-colors ${
                          isCurrent
                            ? 'border-2 border-medical-blue bg-sky-500/10 text-light-on-surface font-bold cursor-default'
                            : 'border-hairline-border bg-light-surface-container-low text-light-on-surface font-medium hover:bg-slate-well cursor-pointer'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: docColor }}
                        />
                        <span>Dr. {sib.doctor?.name || 'Doctor'}</span>
                        <span className="font-mono text-[11px] text-light-on-surface-variant">
                          #{sib.appointmentNumber}
                        </span>
                        <span className="text-[11px] text-light-on-surface-variant">
                          {sib.date?.substring(0, 10)} {sib.startTime}
                        </span>
                        <StageBadge variant={sibSt.variant} size="sm">
                          {isSpanish ? sibSt.labelEs : sibSt.labelEn}
                        </StageBadge>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </BentoCard>
      )}

      {!canEdit && (
        <AlertBanner
          variant="warning"
          message={t(
            'appointments.readOnlyNotice',
            'Read-only view. Only Clinic Administrators can edit appointments.',
          )}
        />
      )}

      {isAppointmentEnded && (
        <AlertBanner
          variant="info"
          message={t(
            'appointments.appointmentLockedCompleted',
            'This appointment has been ended (Completed). No further modifications are permitted; only remaining balance payment collection is allowed on the Income & Billing page.',
          )}
        />
      )}

      {/* Main Responsive Split Editor Card */}
      <BentoCard padding="none" className="overflow-hidden">
        {/* Mobile Switcher (< md) */}
        <div className="md:hidden px-3 py-2 border-b border-hairline-border bg-light-surface-container-low">
          <SegmentedTabs<'form' | 'slots'>
            fullWidth
            value={activeMobileTab}
            onChange={setActiveMobileTab}
            items={[
              {
                key: 'form',
                label: t('appointments.tabDetails', 'Details & Services'),
                icon: <AppIcon name="description" size="sm" />,
              },
              {
                key: 'slots',
                label: t('appointments.tabSlots', 'Available Slots'),
                icon: <AppIcon name="schedule" size="sm" />,
              },
            ]}
          />
        </div>

        <div className="flex flex-col md:flex-row">
          {/* Left Pane: Form */}
          <form
            onSubmit={handleSubmit}
            className={`${
              activeMobileTab === 'form' ? 'flex' : 'hidden md:flex'
            } w-full md:w-[54%] md:border-r border-hairline-border flex-col justify-between bg-light-surface`}
          >
            <div className="p-4 sm:p-6 flex flex-col gap-4">
              {/* Patient Summary Box */}
              <div className="p-3 rounded-xl bg-light-surface-container-low border border-hairline-border flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-sky-500/10 text-medical-blue flex items-center justify-center shrink-0">
                  <AppIcon name="person" size="sm" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                    {t('appointments.patientInfo', 'Patient Information')}
                  </div>
                  <div className="text-body-md font-bold text-light-on-surface truncate">
                    {patientName || '—'}{' '}
                    {appointment.patient?.recordNumber && (
                      <span className="text-label-sm font-mono font-semibold text-light-on-surface-variant">
                        (#{appointment.patient.recordNumber})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Doctor Selector */}
              <div>
                <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                  {t('appointments.assignedDoctor', 'Assigned Doctor')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  options={doctorFormOptions}
                  value={formData.doctorId}
                  disabled={!canSubmitEdit || isSlotLocked}
                  onChange={(val) => {
                    setFormData((prev) => ({
                      ...prev,
                      doctorId: val,
                      startTime: '',
                      endTime: '',
                      serviceIds: [],
                      expectedAmount: 0,
                    }));
                    if (val) {
                      fetchDoctorServices(val);
                      if (formData.date) {
                        fetchAvailableSlots(val, formData.date, formData.durationMinutes || 30);
                      }
                    } else {
                      setDoctorServices([]);
                      setAvailableSlots([]);
                    }
                  }}
                  icon={<AppIcon name="stethoscope" size="xs" />}
                />
              </div>

              {isSlotLocked && (
                <AlertBanner
                  variant="warning"
                  message={t(
                    'appointments.slotLockedNotice',
                    'This appointment has already started. The date and time slot are locked and cannot be changed.',
                  )}
                />
              )}

              {/* Date & Duration */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                    {isSpanish ? 'Fecha' : 'Date'} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    className="ui-input !min-h-[40px]"
                    value={formData.date}
                    min={
                      !isSlotLocked && formData.date !== originalDate ? getTodayString() : undefined
                    }
                    disabled={!canSubmitEdit || isSlotLocked}
                    onChange={(e) => {
                      const newDate = e.target.value;
                      setFormData((prev) => ({
                        ...prev,
                        date: newDate,
                        startTime: '',
                        endTime: '',
                      }));
                      if (formData.doctorId && newDate) {
                        fetchAvailableSlots(
                          formData.doctorId,
                          newDate,
                          formData.durationMinutes || 30,
                        );
                      }
                    }}
                    required
                  />
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                    {isSpanish ? 'Duración' : 'Duration'}
                  </label>
                  <SearchableSelect
                    options={durationOptions}
                    value={String(formData.durationMinutes || 30)}
                    disabled={!canSubmitEdit || isSlotLocked}
                    onChange={(val) => handleDurationChange(Number(val))}
                    icon={<AppIcon name="schedule" size="xs" />}
                  />
                </div>
              </div>

              {/* Services Multi-Select */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-label-md font-semibold text-light-on-surface">
                    {t('appointments.services', 'Services')}{' '}
                    <span className="text-red-500">*</span>
                  </label>
                  <StageBadge variant="emerald" size="sm" mono>
                    $
                    {Number(formData.expectedAmount || 0).toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </StageBadge>
                </div>

                {loadingDoctorServices ? (
                  <div className="p-3 text-body-sm text-light-on-surface-variant flex items-center gap-2">
                    <AppIcon name="progress_activity" size="xs" className="animate-spin" />
                    <span>{t('common.loading', 'Loading...')}</span>
                  </div>
                ) : (
                  <div className="border border-hairline-border rounded-xl max-h-[190px] overflow-y-auto bento-thin-scroll p-1.5 flex flex-col gap-1 bg-light-surface-container-low">
                    {doctorServices.map((svc) => {
                      const isSelected = formData.serviceIds.includes(svc.id);
                      return (
                        <label
                          key={svc.id}
                          className={`flex items-center justify-between min-h-[40px] px-2.5 py-1.5 rounded-lg border transition-colors ${
                            isSelected
                              ? 'bg-emerald-500/10 border-emerald-500/30'
                              : 'bg-transparent border-transparent hover:bg-light-surface'
                          } ${canSubmitEdit ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              className="ui-checkbox"
                              checked={isSelected}
                              disabled={!canSubmitEdit}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                const newIds = checked
                                  ? [...formData.serviceIds, svc.id]
                                  : formData.serviceIds.filter((id) => id !== svc.id);
                                const newTotal = doctorServices
                                  .filter((s) => newIds.includes(s.id))
                                  .reduce((acc, s) => acc + Number(s.price), 0);
                                setFormData((prev) => ({
                                  ...prev,
                                  serviceIds: newIds,
                                  expectedAmount: newTotal,
                                }));
                              }}
                            />
                            <span
                              className={`text-body-sm ${
                                isSelected
                                  ? 'font-semibold text-light-on-surface'
                                  : 'text-light-on-surface'
                              }`}
                            >
                              {svc.name}
                            </span>
                          </div>
                          <span
                            className={`text-label-md font-semibold tabular-nums ${
                              isSelected
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            ${Number(svc.price).toFixed(2)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Start & End Time */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                    {t('appointments.startTime', 'Start Time')}{' '}
                    <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="time"
                    className="ui-input !min-h-[40px] !bg-light-surface-container-low"
                    value={formData.startTime}
                    readOnly
                  />
                </div>
                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                    {t('appointments.endTime', 'End Time')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="time"
                    className="ui-input !min-h-[40px] !bg-light-surface-container-low"
                    value={formData.endTime}
                    readOnly
                  />
                </div>
              </div>

              {/* Appointment Type & Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                    {t('appointments.appointmentType', 'Appointment Type')}
                  </label>
                  <SearchableSelect
                    options={typeOptions}
                    value={formData.type}
                    disabled={!canSubmitEdit}
                    onChange={(val) => setFormData((prev) => ({ ...prev, type: val }))}
                    icon={<AppIcon name="description" size="xs" />}
                  />
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                    {isSpanish ? 'Notas Clínicas' : 'Notes'}
                  </label>
                  <textarea
                    rows={3}
                    className="ui-textarea min-h-[80px]"
                    disabled={!canSubmitEdit}
                    value={formData.notes}
                    onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
                  />
                </div>
              </div>
            </div>

            {/* Sticky Footer */}
            <div className="px-4 sm:px-6 py-4 border-t border-hairline-border bg-light-surface-container-low flex items-center justify-end gap-2.5 flex-wrap shrink-0">
              <button
                type="button"
                onClick={handleBack}
                className="ui-btn-secondary !min-h-[42px]"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              {canSubmitEdit && (
                <button
                  type="submit"
                  disabled={submitting}
                  className="ui-btn-primary !min-h-[42px]"
                >
                  {submitting ? (
                    <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                  ) : (
                    <AppIcon name="save" size="sm" />
                  )}
                  <span>
                    {submitting
                      ? t('appointments.savingChanges', 'Saving Changes...')
                      : t('appointments.saveChanges', 'Save Changes')}
                  </span>
                </button>
              )}
            </div>
          </form>

          {/* Right Pane: Available Slots */}
          <div
            className={`${
              activeMobileTab === 'slots' ? 'flex' : 'hidden md:flex'
            } w-full md:w-[46%] bg-light-surface-container-low flex-col`}
          >
            <div className="px-4 sm:px-5 py-4 border-b border-hairline-border bg-light-surface">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AppIcon name="event_available" size="sm" className="text-medical-blue" />
                  <span className="text-body-md font-bold text-light-on-surface">
                    {t('patientTreatmentPlan.availableSlots', 'Available Slots')} (
                    {formData.durationMinutes} min)
                  </span>
                </div>
                <StageBadge variant="emerald" size="sm">
                  {availableSlots.filter((s) => s.available).length}{' '}
                  {t('patientTreatmentPlan.slotsFree', 'free')}
                </StageBadge>
              </div>
              <p className="text-label-md text-light-on-surface-variant mt-1 mb-0">
                {t(
                  'appointments.selectSlotPrompt',
                  'Click on an available slot to update the appointment time.',
                )}
              </p>
            </div>

            <div className="p-4 sm:p-5 flex-1">
              {isSlotLocked || isFormLocked ? (
                <div className="p-6 text-center rounded-xl bg-light-surface border border-hairline-border text-light-on-surface-variant text-body-sm space-y-2">
                  <AppIcon
                    name="lock"
                    size="lg"
                    className={`mx-auto ${isAppointmentEnded ? 'text-violet-600' : 'text-amber-600'}`}
                  />
                  <div>
                    {isAppointmentEnded
                      ? t(
                          'appointments.appointmentLockedCompleted',
                          'This appointment has been ended (Completed). No further modifications are permitted; only remaining balance payment collection is allowed on the Income & Billing page.',
                        )
                      : t(
                          'appointments.slotLockedNotice',
                          'This appointment has already started. The date and time slot are locked and cannot be changed.',
                        )}
                  </div>
                </div>
              ) : loadingSlots ? (
                <div className="flex flex-col items-center gap-2.5 py-10 text-light-on-surface-variant">
                  <AppIcon
                    name="progress_activity"
                    size="lg"
                    className="animate-spin text-medical-blue"
                  />
                  <span className="text-body-sm">
                    {t('patientTreatmentPlan.checkingSlots', 'Checking availability...')}
                  </span>
                </div>
              ) : availableSlots.length === 0 ? (
                <AlertBanner
                  variant="warning"
                  message={t(
                    'patientTreatmentPlan.noSlotsAvailable',
                    'No available slots for this doctor on the selected date.',
                  )}
                />
              ) : (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(135px,1fr))] gap-2.5">
                  {availableSlots.map((slot) => {
                    const isSelected = formData.startTime === slot.startTime;
                    if (!slot.available) {
                      return (
                        <div
                          key={slot.startTime}
                          className="min-h-[40px] flex items-center justify-center gap-1.5 rounded-full border border-hairline-border bg-rose-500/[0.04] text-light-on-surface-variant text-label-sm opacity-50 cursor-not-allowed tabular-nums"
                        >
                          <AppIcon name="lock" size="xs" />
                          <span>
                            {slot.startTime}–{slot.endTime}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <button
                        key={slot.startTime}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => handleSelectSlot(slot)}
                        className={`min-h-[40px] flex items-center justify-center gap-1.5 rounded-full border text-label-md transition-colors tabular-nums ${
                          isSelected
                            ? 'border-medical-blue bg-medical-blue text-white font-bold shadow-xs'
                            : 'border-medical-blue/40 bg-light-surface text-medical-blue font-medium hover:bg-sky-500/10'
                        } ${canEdit ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                      >
                        {isSelected && <AppIcon name="check" size="xs" />}
                        <span>
                          {slot.startTime}–{slot.endTime}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </BentoCard>
    </div>
  );
};
