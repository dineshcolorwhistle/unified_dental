import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import {
  PageHeader,
  BentoCard,
  KpiStatCard,
  SegmentedTabs,
  StageBadge,
  AlertBanner,
  EmptyState,
  AppIcon,
} from '../../components/ui';

interface DaySchedule {
  dayOfWeek: number;
  isOpen?: boolean;
  isWorking?: boolean;
  startTime: string;
  endTime: string;
  hasLunchBreak: boolean;
  lunchStartTime: string;
  lunchEndTime: string;
  slotDurationMinutes?: number;
}

interface DoctorSummary {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  roleName?: string;
  daysConfigured: number;
}

const DAYS_OF_WEEK = [
  { day: 1, nameEn: 'Monday', nameEs: 'Lunes' },
  { day: 2, nameEn: 'Tuesday', nameEs: 'Martes' },
  { day: 3, nameEn: 'Wednesday', nameEs: 'Miércoles' },
  { day: 4, nameEn: 'Thursday', nameEs: 'Jueves' },
  { day: 5, nameEn: 'Friday', nameEs: 'Viernes' },
  { day: 6, nameEn: 'Saturday', nameEs: 'Sábado' },
  { day: 7, nameEn: 'Sunday', nameEs: 'Domingo' },
];

const DEFAULT_SCHEDULE: DaySchedule[] = DAYS_OF_WEEK.map((d) => ({
  dayOfWeek: d.day,
  isOpen: d.day <= 5,
  isWorking: d.day <= 5,
  startTime: '09:00',
  endTime: '18:00',
  hasLunchBreak: true,
  lunchStartTime: '13:00',
  lunchEndTime: '14:00',
  slotDurationMinutes: 30,
}));

const computeDailyHours = (
  isActive: boolean,
  start: string,
  end: string,
  hasLunch: boolean,
  lunchStart?: string,
  lunchEnd?: string,
): { label: string; minutes: number } => {
  if (!isActive) return { label: '0h', minutes: 0 };
  const [sh, sm] = (start || '09:00').split(':').map(Number);
  const [eh, em] = (end || '18:00').split(':').map(Number);
  let total = eh * 60 + (em || 0) - (sh * 60 + (sm || 0));
  if (total < 0) total = 0;

  if (hasLunch && lunchStart && lunchEnd) {
    const [lsh, lsm] = lunchStart.split(':').map(Number);
    const [leh, lem] = lunchEnd.split(':').map(Number);
    const lTotal = leh * 60 + (lem || 0) - (lsh * 60 + (lsm || 0));
    if (lTotal > 0 && lTotal < total) {
      total -= lTotal;
    }
  }

  const h = Math.floor(total / 60);
  const m = total % 60;
  const label = m > 0 ? `${h}h ${m}m` : `${h}h`;
  return { label, minutes: total };
};

export const ClinicWorkingHoursPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { isClinicAdmin, isTenantAdmin, isClinicDoctor, user } = useAuth();
  const { success, error } = useToast();

  const isSpanish = i18n.language?.startsWith('es');
  const canEdit = Boolean(isClinicAdmin && !isClinicDoctor);

  const [activeTab, setActiveTab] = useState<'clinic' | 'doctors'>(
    isClinicDoctor ? 'doctors' : 'clinic',
  );
  const [loading, setLoading] = useState<boolean>(!isClinicDoctor);
  const [saving, setSaving] = useState<boolean>(false);
  const [branches, setBranches] = useState<
    Array<{ id: string; name: string; code?: string | null; isDefault?: boolean }>
  >([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');

  // Clinic Hours State
  const [clinicSchedule, setClinicSchedule] = useState<DaySchedule[]>(DEFAULT_SCHEDULE);
  const [slotDuration, setSlotDuration] = useState<number>(30);

  // Doctors & Doctor Schedule State
  const [doctors, setDoctors] = useState<DoctorSummary[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>(
    isClinicDoctor && user?.id ? user.id : '',
  );
  const [doctorSchedule, setDoctorSchedule] = useState<DaySchedule[]>(DEFAULT_SCHEDULE);
  const [doctorLoading, setDoctorLoading] = useState<boolean>(false);

  useEffect(() => {
    if (isClinicDoctor) {
      setActiveTab('doctors');
      if (user?.id) {
        setSelectedDoctorId(user.id);
      }
    }
  }, [isClinicDoctor, user?.id]);

  useEffect(() => {
    if (!isTenantAdmin) {
      setBranches([]);
      setSelectedBranchId('');
      return;
    }
    api
      .get('/branches', { params: { moduleKey: 'CLINIC' } })
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        const activeList = list.filter((b: any) => !b.status || b.status === 'ACTIVE');
        setBranches(activeList);
        if (activeList.length > 0) {
          const def = activeList.find((b: any) => b.isDefault)?.id || activeList[0].id;
          setSelectedBranchId((prev) => (prev && activeList.some((b: any) => b.id === prev) ? prev : def));
        }
      })
      .catch(() => setBranches([]));
  }, [isTenantAdmin]);

  // Fetch Clinic Schedule
  const fetchClinicSchedule = useCallback(async () => {
    if (isClinicDoctor) {
      setLoading(false);
      return;
    }
    if (isTenantAdmin && !selectedBranchId) return;
    try {
      setLoading(true);
      const res = await api.get('/clinic/appointments/working-hours/clinic', {
        params: isTenantAdmin && selectedBranchId ? { branchId: selectedBranchId } : undefined,
      });
      const raw = res.data;
      const data = Array.isArray(raw) ? raw : raw?.schedule || [];

      if (Array.isArray(data) && data.length > 0) {
        const merged = DAYS_OF_WEEK.map((d) => {
          const found = data.find((item: any) => item.dayOfWeek === d.day);
          return (
            found || {
              dayOfWeek: d.day,
              isOpen: false,
              startTime: '09:00',
              endTime: '18:00',
              hasLunchBreak: true,
              lunchStartTime: '13:00',
              lunchEndTime: '14:00',
              slotDurationMinutes: 30,
            }
          );
        });
        setClinicSchedule(merged);
        if (data[0]?.slotDurationMinutes) {
          setSlotDuration(data[0].slotDurationMinutes);
        }
      } else {
        setClinicSchedule(DEFAULT_SCHEDULE);
      }
    } catch (err: any) {
      console.error('Failed to load clinic working hours:', err);
    } finally {
      setLoading(false);
    }
  }, [isClinicDoctor, isTenantAdmin, selectedBranchId]);

  // Fetch Doctors List
  const fetchDoctors = useCallback(async () => {
    if (isTenantAdmin && !selectedBranchId) return;
    try {
      const res = await api.get('/clinic/appointments/working-hours/doctors', {
        params: isTenantAdmin && selectedBranchId ? { branchId: selectedBranchId } : undefined,
      });
      const raw = res.data;
      const docs = Array.isArray(raw) ? raw : raw?.doctors || [];
      setDoctors(docs);
      setSelectedDoctorId((prev) => {
        if (prev && docs.some((d: any) => d.id === prev)) return prev;
        return docs[0]?.id || '';
      });
    } catch (err: any) {
      console.error('Failed to load doctors list:', err);
    }
  }, [isTenantAdmin, selectedBranchId]);

  // Fetch Specific Doctor Schedule
  const fetchDoctorSchedule = useCallback(async (docId: string) => {
    if (!docId) return;
    try {
      setDoctorLoading(true);
      const res = await api.get(`/clinic/appointments/working-hours/doctors/${docId}`, {
        params: isTenantAdmin && selectedBranchId ? { branchId: selectedBranchId } : undefined,
      });
      const raw = res.data;
      const data = Array.isArray(raw) ? raw : raw?.schedule || [];

      if (Array.isArray(data) && data.length > 0) {
        const merged = DAYS_OF_WEEK.map((d) => {
          const found = data.find((item: any) => item.dayOfWeek === d.day);
          return (
            found || {
              dayOfWeek: d.day,
              isWorking: false,
              startTime: '09:00',
              endTime: '17:00',
              hasLunchBreak: true,
              lunchStartTime: '13:00',
              lunchEndTime: '14:00',
            }
          );
        });
        setDoctorSchedule(merged);
      }
    } catch (err: any) {
      console.error('Failed to load doctor working hours:', err);
    } finally {
      setDoctorLoading(false);
    }
  }, [isTenantAdmin, selectedBranchId]);

  useEffect(() => {
    if (!isClinicDoctor) {
      fetchClinicSchedule();
    }
    fetchDoctors();
  }, [isClinicDoctor, fetchClinicSchedule, fetchDoctors]);

  useEffect(() => {
    if (selectedDoctorId) {
      fetchDoctorSchedule(selectedDoctorId);
    }
  }, [selectedDoctorId, fetchDoctorSchedule]);

  // Clinic Schedule Handlers
  const handleClinicChange = (dayOfWeek: number, field: keyof DaySchedule, value: any) => {
    if (!canEdit) return;
    setClinicSchedule((prev) =>
      prev.map((day) => (day.dayOfWeek === dayOfWeek ? { ...day, [field]: value } : day)),
    );
  };

  const handleSaveClinicSchedule = async () => {
    if (!canEdit) return;
    try {
      setSaving(true);
      const payload = {
        schedule: clinicSchedule.map((d) => ({
          dayOfWeek: d.dayOfWeek,
          isOpen: Boolean(d.isOpen),
          startTime: d.startTime,
          endTime: d.endTime,
          hasLunchBreak: Boolean(d.hasLunchBreak),
          lunchStartTime: d.hasLunchBreak ? d.lunchStartTime : null,
          lunchEndTime: d.hasLunchBreak ? d.lunchEndTime : null,
          slotDurationMinutes: Number(slotDuration) || 30,
        })),
      };
      await api.put('/clinic/appointments/working-hours/clinic', payload);
      success(
        isSpanish
          ? 'Horario de la clínica guardado exitosamente'
          : 'Clinic working hours saved successfully',
      );
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Failed to save clinic hours';
      error(msg);
    } finally {
      setSaving(false);
    }
  };

  // Doctor Schedule Handlers
  const handleDoctorChange = (dayOfWeek: number, field: keyof DaySchedule, value: any) => {
    if (!canEdit) return;
    setDoctorSchedule((prev) =>
      prev.map((day) => (day.dayOfWeek === dayOfWeek ? { ...day, [field]: value } : day)),
    );
  };

  const handleSaveDoctorSchedule = async () => {
    if (!canEdit || !selectedDoctorId) return;
    try {
      setSaving(true);
      const payload = {
        doctorId: selectedDoctorId,
        schedule: doctorSchedule.map((d) => ({
          dayOfWeek: d.dayOfWeek,
          isWorking: Boolean(d.isWorking),
          startTime: d.startTime,
          endTime: d.endTime,
          hasLunchBreak: Boolean(d.hasLunchBreak),
          lunchStartTime: d.hasLunchBreak ? d.lunchStartTime : null,
          lunchEndTime: d.hasLunchBreak ? d.lunchEndTime : null,
        })),
      };
      await api.put(`/clinic/appointments/working-hours/doctors/${selectedDoctorId}`, payload);
      success(
        isSpanish
          ? 'Horario del doctor guardado exitosamente'
          : 'Doctor working hours saved successfully',
      );
      fetchDoctors();
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Failed to save doctor schedule';
      error(msg);
    } finally {
      setSaving(false);
    }
  };

  const branchOptions: SearchableSelectOption[] = useMemo(
    () =>
      branches.map((b) => ({
        value: b.id,
        label: b.code ? `${b.name} (${b.code})` : b.name,
      })),
    [branches],
  );

  const doctorOptions: SearchableSelectOption[] = useMemo(() => {
    return doctors.map((doc) => ({
      value: doc.id,
      label: `Dr. ${doc.name}`,
      sublabel: `${doc.roleName || (isSpanish ? 'Doctor de Clínica' : 'Clinic Doctor')} • ${
        doc.daysConfigured || 0
      } ${isSpanish ? 'días' : 'days'}`,
      badge: `${doc.daysConfigured || 0}d`,
    }));
  }, [doctors, isSpanish]);

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.id === selectedDoctorId),
    [doctors, selectedDoctorId],
  );

  // Clinic Weekly KPI Stats
  const clinicWeeklyStats = useMemo(() => {
    let openDays = 0;
    let totalMinutes = 0;
    clinicSchedule.forEach((d) => {
      if (d.isOpen) {
        openDays++;
        const { minutes } = computeDailyHours(
          true,
          d.startTime,
          d.endTime,
          d.hasLunchBreak,
          d.lunchStartTime,
          d.lunchEndTime,
        );
        totalMinutes += minutes;
      }
    });
    const totalHours = (totalMinutes / 60).toFixed(1);
    return { openDays, totalHours };
  }, [clinicSchedule]);

  // Doctor Weekly KPI Stats
  const doctorWeeklyStats = useMemo(() => {
    let activeDays = 0;
    let totalMinutes = 0;
    doctorSchedule.forEach((d) => {
      if (d.isWorking) {
        activeDays++;
        const { minutes } = computeDailyHours(
          true,
          d.startTime,
          d.endTime,
          d.hasLunchBreak,
          d.lunchStartTime,
          d.lunchEndTime,
        );
        totalMinutes += minutes;
      }
    });
    const totalHours = (totalMinutes / 60).toFixed(1);
    return { activeDays, totalHours };
  }, [doctorSchedule]);

  return (
    <div className="flex flex-col gap-5 pb-6">
      {/* Page Header */}
      <PageHeader
        title={
          isClinicDoctor
            ? t('clinicWorkingHours.doctorTitle', 'My Working Hours')
            : isSpanish
              ? 'Horarios de Trabajo'
              : 'Working Hours'
        }
        subtitle={
          isClinicDoctor
            ? t(
                'clinicWorkingHours.doctorSubtitle',
                'View your assigned weekly clinical schedule and break times (Read-Only)',
              )
            : isSpanish
              ? 'Configura los horarios operativos de la clínica y las jornadas de los especialistas.'
              : 'Configure clinic operating schedule, break periods, and individual specialist working hours.'
        }
        leadingIcon={<AppIcon name="schedule" size="lg" />}
        onRefresh={() => {
          if (!isClinicDoctor) {
            fetchClinicSchedule();
          }
          if (selectedDoctorId) fetchDoctorSchedule(selectedDoctorId);
        }}
        refreshing={loading || doctorLoading}
        actions={
          canEdit ? (
            activeTab === 'clinic' ? (
              <button
                type="button"
                onClick={handleSaveClinicSchedule}
                disabled={saving}
                className="ui-btn-primary !min-h-[42px]"
              >
                <AppIcon name="save" size="sm" />
                <span>
                  {saving
                    ? isSpanish
                      ? 'Guardando...'
                      : 'Saving...'
                    : isSpanish
                      ? 'Guardar Horario'
                      : 'Save Operating Hours'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSaveDoctorSchedule}
                disabled={saving || !selectedDoctorId}
                className="ui-btn-primary !min-h-[42px]"
              >
                <AppIcon name="save" size="sm" />
                <span>
                  {saving
                    ? isSpanish
                      ? 'Guardando Horario...'
                      : 'Saving Schedule...'
                    : isSpanish
                      ? 'Guardar Horario del Doctor'
                      : 'Save Doctor Hours'}
                </span>
              </button>
            )
          ) : undefined
        }
      />

      {!canEdit && (
        <AlertBanner
          variant={isClinicDoctor ? 'info' : 'warning'}
          message={
            isClinicDoctor
              ? t(
                  'clinicWorkingHours.readOnlyNotice',
                  'Your weekly working hours are managed by your Clinic Administrator. Contact an administrator if you need a schedule adjustment.',
                )
              : isSpanish
                ? 'Vista de solo lectura: Solo los Administradores de Clínica pueden modificar horarios'
                : 'Read-only view: Only Clinic Administrators can configure working hours'
          }
        />
      )}

      {/* Navigation Tabs + Tenant Admin Branch Selector (Hidden for Clinic Doctor) */}
      {!isClinicDoctor && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <SegmentedTabs<'clinic' | 'doctors'>
            value={activeTab}
            onChange={setActiveTab}
            items={[
              {
                key: 'clinic',
                label: isSpanish ? 'Horario de la Clínica' : 'Clinic Operating Hours',
                icon: <AppIcon name="apartment" size="sm" />,
              },
              {
                key: 'doctors',
                label: isSpanish ? 'Horarios por Doctor' : 'Doctor Working Hours',
                icon: <AppIcon name="person" size="sm" />,
                count: doctors.length > 0 ? doctors.length : undefined,
                countVariant: 'blue',
              },
            ]}
          />

          {isTenantAdmin && branches.length > 0 && (
            <div className="w-full sm:w-64">
              <SearchableSelect
                options={branchOptions}
                value={selectedBranchId}
                onChange={(val) => {
                  setSelectedBranchId(val);
                  setSelectedDoctorId('');
                }}
                placeholder={t('clinicAppointments.workingHoursSelectBranch')}
                icon={<AppIcon name="apartment" size="xs" />}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 1: CLINIC OPERATING HOURS (Hidden for Clinic Doctor) */}
      {!isClinicDoctor && activeTab === 'clinic' && (
        <div className="flex flex-col gap-5">
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiStatCard
              label={isSpanish ? 'Días Operativos' : 'Operating Days'}
              value={
                <>
                  {clinicWeeklyStats.openDays}{' '}
                  <span className="text-body-sm font-medium text-light-on-surface-variant">
                    / 7 {isSpanish ? 'días' : 'days'}
                  </span>
                </>
              }
              icon={<AppIcon name="calendar_today" size="md" />}
              variant="emerald"
            />
            <KpiStatCard
              label={isSpanish ? 'Horas Semanales' : 'Weekly Capacity'}
              value={
                <>
                  {clinicWeeklyStats.totalHours}{' '}
                  <span className="text-body-sm font-medium text-light-on-surface-variant">
                    {isSpanish ? 'hrs netas' : 'hrs net'}
                  </span>
                </>
              }
              icon={<AppIcon name="schedule" size="md" />}
              variant="blue"
            />
            <KpiStatCard
              label={isSpanish ? 'Receso de Almuerzo' : 'Lunch Break'}
              value={
                <span className="text-title-lg">
                  13:00 — 14:00{' '}
                  <span className="text-body-sm font-medium text-light-on-surface-variant">
                    (1h)
                  </span>
                </span>
              }
              icon={<AppIcon name="coffee" size="md" />}
              variant="amber"
            />
          </div>

          {/* 7-Day Schedule Matrix */}
          <div className="flex flex-col gap-3">
            {DAYS_OF_WEEK.map((d) => {
              const dayConfig = clinicSchedule.find((item) => item.dayOfWeek === d.day) || {
                dayOfWeek: d.day,
                isOpen: false,
                startTime: '09:00',
                endTime: '18:00',
                hasLunchBreak: true,
                lunchStartTime: '13:00',
                lunchEndTime: '14:00',
              };

              const dailyHours = computeDailyHours(
                Boolean(dayConfig.isOpen),
                dayConfig.startTime,
                dayConfig.endTime,
                dayConfig.hasLunchBreak,
                dayConfig.lunchStartTime,
                dayConfig.lunchEndTime,
              );

              return (
                <BentoCard
                  key={d.day}
                  padding="sm"
                  className={
                    dayConfig.isOpen
                      ? ''
                      : 'opacity-80 !bg-light-surface-container-low/70 border-dashed'
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-4 p-1">
                    {/* Left Column: Switch + Day Name + Status */}
                    <div className="flex items-center gap-3.5 min-w-[190px]">
                      <label
                        className={`relative inline-block w-11 h-6 shrink-0 ${
                          canEdit ? 'cursor-pointer' : 'cursor-not-allowed'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(dayConfig.isOpen)}
                          disabled={!canEdit}
                          onChange={(e) => handleClinicChange(d.day, 'isOpen', e.target.checked)}
                          className="opacity-0 w-0 h-0"
                        />
                        <span
                          className={`absolute inset-0 rounded-full transition-colors duration-200 ${
                            dayConfig.isOpen
                              ? 'bg-medical-blue'
                              : 'bg-slate-300 dark:bg-slate-600'
                          }`}
                        >
                          <span
                            className={`absolute h-[18px] w-[18px] bottom-[3px] bg-white rounded-full shadow transition-all duration-200 ${
                              dayConfig.isOpen ? 'left-[22px]' : 'left-[3px]'
                            }`}
                          />
                        </span>
                      </label>

                      <div>
                        <div
                          className={`text-body-md font-bold ${
                            dayConfig.isOpen
                              ? 'text-light-on-surface'
                              : 'text-light-on-surface-variant'
                          }`}
                        >
                          {isSpanish ? d.nameEs : d.nameEn}
                        </div>
                        <StageBadge
                          variant={dayConfig.isOpen ? 'emerald' : 'slate'}
                          showDot={Boolean(dayConfig.isOpen)}
                          size="sm"
                        >
                          {dayConfig.isOpen
                            ? isSpanish
                              ? 'Abierto'
                              : 'Open'
                            : isSpanish
                              ? 'Cerrado'
                              : 'Closed'}
                        </StageBadge>
                      </div>
                    </div>

                    {/* Middle Column: Operational Hours */}
                    {dayConfig.isOpen ? (
                      <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-label-sm font-semibold text-light-on-surface-variant">
                            {isSpanish ? 'Apertura' : 'Open'}
                          </span>
                          <input
                            type="time"
                            className="ui-input !w-auto !min-h-[40px] !py-1.5 font-semibold"
                            disabled={!canEdit}
                            value={dayConfig.startTime || '09:00'}
                            onChange={(e) => handleClinicChange(d.day, 'startTime', e.target.value)}
                          />
                          <span className="text-label-sm text-light-on-surface-variant">—</span>
                          <span className="text-label-sm font-semibold text-light-on-surface-variant">
                            {isSpanish ? 'Cierre' : 'Close'}
                          </span>
                          <input
                            type="time"
                            className="ui-input !w-auto !min-h-[40px] !py-1.5 font-semibold"
                            disabled={!canEdit}
                            value={dayConfig.endTime || '18:00'}
                            onChange={(e) => handleClinicChange(d.day, 'endTime', e.target.value)}
                          />
                        </div>

                        <StageBadge variant="blue" size="sm">
                          {dailyHours.label} {isSpanish ? 'netas' : 'net'}
                        </StageBadge>
                      </div>
                    ) : (
                      <div className="flex-1 min-w-[220px] text-light-on-surface-variant text-body-sm italic flex items-center gap-1.5">
                        <AppIcon name="coffee" size="xs" className="opacity-70" />
                        <span>{isSpanish ? 'Cerrado todo el día' : 'Closed all day'}</span>
                      </div>
                    )}

                    {/* Right Column: Lunch Break */}
                    {dayConfig.isOpen && (
                      <div className="flex flex-wrap items-center gap-2.5 pt-2 sm:pt-0 sm:pl-4 border-t sm:border-t-0 sm:border-l border-hairline-border flex-1 min-w-[240px]">
                        <label
                          className={`inline-flex items-center gap-1.5 text-label-md font-semibold ${
                            canEdit ? 'cursor-pointer' : 'cursor-default'
                          } ${
                            dayConfig.hasLunchBreak
                              ? 'text-light-on-surface'
                              : 'text-light-on-surface-variant'
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="ui-checkbox"
                            checked={Boolean(dayConfig.hasLunchBreak)}
                            disabled={!canEdit}
                            onChange={(e) =>
                              handleClinicChange(d.day, 'hasLunchBreak', e.target.checked)
                            }
                          />
                          <AppIcon name="coffee" size="xs" className="text-amber-600" />
                          <span>{isSpanish ? 'Almuerzo' : 'Lunch Break'}</span>
                        </label>

                        {dayConfig.hasLunchBreak ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="time"
                              className="ui-input !w-auto !min-h-[38px] !py-1 !text-body-sm"
                              disabled={!canEdit}
                              value={dayConfig.lunchStartTime || '13:00'}
                              onChange={(e) =>
                                handleClinicChange(d.day, 'lunchStartTime', e.target.value)
                              }
                            />
                            <span className="text-label-sm text-light-on-surface-variant">—</span>
                            <input
                              type="time"
                              className="ui-input !w-auto !min-h-[38px] !py-1 !text-body-sm"
                              disabled={!canEdit}
                              value={dayConfig.lunchEndTime || '14:00'}
                              onChange={(e) =>
                                handleClinicChange(d.day, 'lunchEndTime', e.target.value)
                              }
                            />
                          </div>
                        ) : (
                          <span className="text-label-sm text-light-on-surface-variant italic">
                            {isSpanish ? 'Sin receso programado' : 'No lunch break'}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </BentoCard>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: DOCTOR WORKING HOURS */}
      {(isClinicDoctor || activeTab === 'doctors') && (
        <div className="flex flex-col gap-5">
          {/* Doctor Selector Bar (Hidden for Clinic Doctor) */}
          {!isClinicDoctor ? (
            <BentoCard padding="md">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-col gap-1.5 flex-1 min-w-[240px] max-w-[520px]">
                  <label className="text-label-sm font-bold text-light-on-surface-variant uppercase tracking-wider">
                    {isSpanish ? 'Seleccionar Especialista / Doctor *' : 'Select Specialist / Doctor *'}
                  </label>
                  <SearchableSelect
                    options={doctorOptions}
                    value={selectedDoctorId}
                    onChange={(val) => setSelectedDoctorId(val)}
                    placeholder={isSpanish ? 'Seleccionar doctor...' : 'Select doctor...'}
                    searchPlaceholder={
                      isSpanish ? 'Buscar especialista por nombre...' : 'Search doctor by name...'
                    }
                    icon={<AppIcon name="person" size="xs" />}
                  />
                </div>

                {selectedDoctor && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <StageBadge variant="emerald" size="md">
                      <AppIcon name="calendar_today" size="xs" />
                      <span>
                        {doctorWeeklyStats.activeDays}{' '}
                        {isSpanish ? 'días laborables' : 'working days'}
                      </span>
                    </StageBadge>
                    <StageBadge variant="blue" size="md">
                      <AppIcon name="schedule" size="xs" />
                      <span>
                        {doctorWeeklyStats.totalHours}{' '}
                        {isSpanish ? 'hrs semanales' : 'hrs / week'}
                      </span>
                    </StageBadge>
                  </div>
                )}
              </div>
            </BentoCard>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <KpiStatCard
                label={t('clinicWorkingHours.workingDaysCount', 'Working Days')}
                value={
                  <>
                    {doctorWeeklyStats.activeDays}{' '}
                    <span className="text-body-sm font-medium text-light-on-surface-variant">
                      / 7
                    </span>
                  </>
                }
                icon={<AppIcon name="calendar_today" size="md" />}
                variant="emerald"
              />
              <KpiStatCard
                label={t('clinicWorkingHours.weeklyHoursTotal', 'Weekly Clinical Hours')}
                value={
                  <>
                    {doctorWeeklyStats.totalHours}{' '}
                    <span className="text-body-sm font-medium text-light-on-surface-variant">
                      hrs
                    </span>
                  </>
                }
                icon={<AppIcon name="schedule" size="md" />}
                variant="blue"
              />
            </div>
          )}

          {/* Selected Doctor Summary Card */}
          {selectedDoctor && (
            <BentoCard padding="sm" className="!bg-sky-500/[0.04] !border-sky-500/20">
              <div className="flex flex-wrap items-center justify-between gap-3 p-1">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-sky-500/15 text-medical-blue flex items-center justify-center font-bold text-body-md shrink-0">
                    {selectedDoctor.name.substring(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-body-lg font-bold text-light-on-surface">
                      Dr. {selectedDoctor.name}
                    </div>
                    <div className="text-body-sm text-light-on-surface-variant">
                      {selectedDoctor.email} •{' '}
                      {selectedDoctor.roleName ||
                        (isSpanish ? 'Doctor de Clínica' : 'Clinic Doctor')}
                    </div>
                  </div>
                </div>
              </div>
            </BentoCard>
          )}

          {/* Doctor Schedule Matrix */}
          {doctorLoading ? (
            <BentoCard padding="lg">
              <div className="py-10 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
                <AppIcon name="progress_activity" size="lg" className="animate-spin text-medical-blue" />
                <div className="text-body-sm">
                  {isSpanish ? 'Cargando horario del doctor...' : 'Loading doctor schedule...'}
                </div>
              </div>
            </BentoCard>
          ) : !selectedDoctorId ? (
            <BentoCard padding="lg">
              <EmptyState
                icon={<AppIcon name="person" size="lg" />}
                title={
                  isSpanish
                    ? 'Por favor selecciona un doctor para ver su horario.'
                    : 'Please select a doctor to configure their schedule.'
                }
              />
            </BentoCard>
          ) : (
            <div className="flex flex-col gap-3">
              {DAYS_OF_WEEK.map((d) => {
                const dayConfig = doctorSchedule.find((item) => item.dayOfWeek === d.day) || {
                  dayOfWeek: d.day,
                  isWorking: false,
                  startTime: '09:00',
                  endTime: '17:00',
                  hasLunchBreak: true,
                  lunchStartTime: '13:00',
                  lunchEndTime: '14:00',
                };

                const dailyHours = computeDailyHours(
                  Boolean(dayConfig.isWorking),
                  dayConfig.startTime,
                  dayConfig.endTime,
                  dayConfig.hasLunchBreak,
                  dayConfig.lunchStartTime,
                  dayConfig.lunchEndTime,
                );

                return (
                  <BentoCard
                    key={d.day}
                    padding="sm"
                    className={
                      dayConfig.isWorking
                        ? ''
                        : 'opacity-80 !bg-light-surface-container-low/70 border-dashed'
                    }
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4 p-1">
                      {/* Left Column: Toggle + Day Name */}
                      <div className="flex items-center gap-3.5 min-w-[190px]">
                        <label
                          className={`relative inline-block w-11 h-6 shrink-0 ${
                            canEdit ? 'cursor-pointer' : 'cursor-not-allowed'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(dayConfig.isWorking)}
                            disabled={!canEdit}
                            onChange={(e) =>
                              handleDoctorChange(d.day, 'isWorking', e.target.checked)
                            }
                            className="opacity-0 w-0 h-0"
                          />
                          <span
                            className={`absolute inset-0 rounded-full transition-colors duration-200 ${
                              dayConfig.isWorking
                                ? 'bg-medical-blue'
                                : 'bg-slate-300 dark:bg-slate-600'
                            }`}
                          >
                            <span
                              className={`absolute h-[18px] w-[18px] bottom-[3px] bg-white rounded-full shadow transition-all duration-200 ${
                                dayConfig.isWorking ? 'left-[22px]' : 'left-[3px]'
                              }`}
                            />
                          </span>
                        </label>

                        <div>
                          <div
                            className={`text-body-md font-bold ${
                              dayConfig.isWorking
                                ? 'text-light-on-surface'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            {isSpanish ? d.nameEs : d.nameEn}
                          </div>
                          <StageBadge
                            variant={dayConfig.isWorking ? 'emerald' : 'slate'}
                            showDot={Boolean(dayConfig.isWorking)}
                            size="sm"
                          >
                            {dayConfig.isWorking
                              ? isSpanish
                                ? 'Laborable'
                                : 'Working Day'
                              : isSpanish
                                ? 'Descanso'
                                : 'Day Off'}
                          </StageBadge>
                        </div>
                      </div>

                      {/* Middle Column: Operational Hours */}
                      {dayConfig.isWorking ? (
                        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-label-sm font-semibold text-light-on-surface-variant">
                              {isSpanish ? 'Entrada' : 'Start'}
                            </span>
                            <input
                              type="time"
                              className="ui-input !w-auto !min-h-[40px] !py-1.5 font-semibold"
                              disabled={!canEdit}
                              value={dayConfig.startTime || '09:00'}
                              onChange={(e) =>
                                handleDoctorChange(d.day, 'startTime', e.target.value)
                              }
                            />
                            <span className="text-label-sm text-light-on-surface-variant">—</span>
                            <span className="text-label-sm font-semibold text-light-on-surface-variant">
                              {isSpanish ? 'Salida' : 'End'}
                            </span>
                            <input
                              type="time"
                              className="ui-input !w-auto !min-h-[40px] !py-1.5 font-semibold"
                              disabled={!canEdit}
                              value={dayConfig.endTime || '17:00'}
                              onChange={(e) => handleDoctorChange(d.day, 'endTime', e.target.value)}
                            />
                          </div>

                          <StageBadge variant="blue" size="sm">
                            {dailyHours.label}
                          </StageBadge>
                        </div>
                      ) : (
                        <div className="flex-1 min-w-[220px] text-light-on-surface-variant text-body-sm italic flex items-center gap-1.5">
                          <AppIcon name="coffee" size="xs" className="opacity-70" />
                          <span>{isSpanish ? 'No labora este día' : 'Day off'}</span>
                        </div>
                      )}

                      {/* Right Column: Lunch Break */}
                      {dayConfig.isWorking && (
                        <div className="flex flex-wrap items-center gap-2.5 pt-2 sm:pt-0 sm:pl-4 border-t sm:border-t-0 sm:border-l border-hairline-border flex-1 min-w-[240px]">
                          <label
                            className={`inline-flex items-center gap-1.5 text-label-md font-semibold ${
                              canEdit ? 'cursor-pointer' : 'cursor-default'
                            } ${
                              dayConfig.hasLunchBreak
                                ? 'text-light-on-surface'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            <input
                              type="checkbox"
                              className="ui-checkbox"
                              checked={Boolean(dayConfig.hasLunchBreak)}
                              disabled={!canEdit}
                              onChange={(e) =>
                                handleDoctorChange(d.day, 'hasLunchBreak', e.target.checked)
                              }
                            />
                            <AppIcon name="coffee" size="xs" className="text-amber-600" />
                            <span>{isSpanish ? 'Almuerzo' : 'Lunch Break'}</span>
                          </label>

                          {dayConfig.hasLunchBreak ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="time"
                                className="ui-input !w-auto !min-h-[38px] !py-1 !text-body-sm"
                                disabled={!canEdit}
                                value={dayConfig.lunchStartTime || '13:00'}
                                onChange={(e) =>
                                  handleDoctorChange(d.day, 'lunchStartTime', e.target.value)
                                }
                              />
                              <span className="text-label-sm text-light-on-surface-variant">—</span>
                              <input
                                type="time"
                                className="ui-input !w-auto !min-h-[38px] !py-1 !text-body-sm"
                                disabled={!canEdit}
                                value={dayConfig.lunchEndTime || '14:00'}
                                onChange={(e) =>
                                  handleDoctorChange(d.day, 'lunchEndTime', e.target.value)
                                }
                              />
                            </div>
                          ) : (
                            <span className="text-label-sm text-light-on-surface-variant italic">
                              {isSpanish ? 'Sin receso de almuerzo' : 'No lunch break'}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </BentoCard>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
