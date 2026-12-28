import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../services/api';
import { useAuth } from '../../core/context/AuthContext';
import { useModule } from '../../core/context/ModuleContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { useRealtimeSync } from '../../hooks/useRealtimeSync';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { DateRangePicker, DateRange } from '../../components/common/DateRangePicker';
import { Tooltip } from '../../components/common/Tooltip';
import { clinicServiceService, ClinicServiceItem } from '../../services/clinicServiceService';
import { getTodayDateString, formatDate } from '../../core/utils/dateUtils';
import {
  PageHeader,
  BentoCard,
  KpiStatCard,
  TableFilterBar,
  DataTableShell,
  ModalShell,
  SegmentedTabs,
  StageBadge,
  ActionWellButton,
  AlertBanner,
  EmptyState,
  AppIcon,
} from '../../components/ui';

interface PatientOption {
  id: string;
  recordNumber: string;
  firstName: string;
  fatherLastName?: string | null;
  motherLastName?: string | null;
  phoneNumber?: string | null;
}

interface DoctorOption {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  roleName?: string;
  colorCode?: string | null;
}

interface AppointmentItem {
  id: string;
  appointmentNumber: string;
  tenantId: string;
  branchId?: string | null;
  patientId: string;
  doctorId: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  actualStartTime?: string | null;
  actualEndTime?: string | null;
  startedById?: string | null;
  endedById?: string | null;
  startedBy?: { id: string; name: string } | null;
  endedBy?: { id: string; name: string } | null;
  type: string;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  reason?: string | null;
  notes?: string | null;
  cancellationReason?: string | null;
  patient?: {
    id: string;
    recordNumber: string;
    firstName: string;
    fatherLastName?: string | null;
    motherLastName?: string | null;
    phoneNumber?: string | null;
    phoneCountryCode?: string | null;
  } | null;
  doctor?: {
    id: string;
    name: string;
    email: string;
    colorCode?: string | null;
  } | null;
  branch?: {
    id: string;
    name: string;
  } | null;
  expectedAmount?: number | string | null;
  appointmentServices?: Array<{
    id: string;
    serviceId: string;
    serviceName: string;
    unitPrice: number | string;
    quantity: number;
  }>;
  incomeRecord?: {
    id: string;
    status: string;
    grandTotal: number | string;
    totalPaid: number | string;
    balanceDue: number | string;
    totalServices?: number | string;
    totalProducts?: number | string;
    serviceLines?: Array<{ id: string; isCompleted: boolean }>;
    productLines?: Array<{ id: string }>;
  } | null;
  createdAt?: string;
}

interface AppointmentStats {
  total: number;
  todayTotal?: number;
  scheduled: number;
  inProgress: number;
  completed: number;
  cancelled: number;
}

const APPOINTMENT_TYPES = [
  { value: 'CONSULTATION', labelEn: 'Consultation', labelEs: 'Consulta' },
  { value: 'FOLLOW_UP', labelEn: 'Follow-up', labelEs: 'Seguimiento' },
  { value: 'EMERGENCY', labelEn: 'Emergency', labelEs: 'Urgencia' },
  { value: 'CHECKUP', labelEn: 'Checkup / Evaluation', labelEs: 'Evaluación' },
  { value: 'PROCEDURE', labelEn: 'Procedure / Surgery', labelEs: 'Procedimiento' },
  { value: 'OTHER', labelEn: 'Other', labelEs: 'Otro' },
];

const getAppointmentTypeLabel = (type: string | null | undefined, isSpanish: boolean): string => {
  if (!type) return isSpanish ? 'Consulta' : 'Consultation';
  const found = APPOINTMENT_TYPES.find((t) => t.value === type);
  if (found) return isSpanish ? found.labelEs : found.labelEn;
  if (type === 'CLEANING') return isSpanish ? 'Limpieza' : 'Cleaning';
  return type.replace(/_/g, ' ');
};

const STATUS_CONFIG: Record<
  string,
  {
    labelEn: string;
    labelEs: string;
    variant: 'blue' | 'amber' | 'violet' | 'rose';
    accentHex: string;
    tintClass: string;
  }
> = {
  SCHEDULED: {
    labelEn: 'Scheduled',
    labelEs: 'Programada',
    variant: 'blue',
    accentHex: '#0284c7',
    tintClass: 'bg-sky-500/10 border-sky-500/30 text-sky-700 dark:text-sky-300',
  },
  IN_PROGRESS: {
    labelEn: 'In Progress',
    labelEs: 'En Progreso',
    variant: 'amber',
    accentHex: '#d97706',
    tintClass: 'bg-amber-500/10 border-amber-500/35 text-amber-700 dark:text-amber-300',
  },
  COMPLETED: {
    labelEn: 'Completed',
    labelEs: 'Completada',
    variant: 'violet',
    accentHex: '#4f46e5',
    tintClass: 'bg-violet-500/10 border-violet-500/30 text-violet-700 dark:text-violet-300',
  },
  CANCELLED: {
    labelEn: 'Cancelled',
    labelEs: 'Cancelada',
    variant: 'rose',
    accentHex: '#dc2626',
    tintClass: 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300',
  },
};

const getTodayString = () => getTodayDateString();

interface StartDateAlertState {
  appointment: AppointmentItem;
  reason: 'EARLY' | 'LATE';
  scheduledDate: string;
  currentDate: string;
}

const COUNTRY_DIALING_CODES: SearchableSelectOption[] = [
  { value: '+52', label: '+52' },
  { value: '+1', label: '+1' },
  { value: '+51', label: '+51' },
  { value: '+34', label: '+34' },
  { value: '+57', label: '+57' },
  { value: '+54', label: '+54' },
  { value: '+56', label: '+56' },
  { value: '+44', label: '+44' },
];

export const ClinicAppointmentsPage: React.FC = () => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { isClinicAdmin, isTenantAdmin, isClinicDoctor, user } = useAuth();
  const { hasClinicFeature } = useModule();
  const { success, error } = useToast();
  const { socket } = useNotifications();

  const isSpanish = i18n.language?.startsWith('es');
  const canIncomeFeature = hasClinicFeature('income');

  // RBAC standard: Clinic Admin creates/updates, Tenant Admin deletes
  const canAddOrUpdate = Boolean(isClinicAdmin);
  const canDelete = Boolean(isTenantAdmin);

  const formatTimeOnly = (dateStr: string | Date | null | undefined): string => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const h = String(d.getHours()).padStart(2, '0');
    const m = String(d.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  };

  const formatDateOnly = (dateStr: string | Date | null | undefined): string => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const calculateActualDuration = (startStr?: string | null, endStr?: string | null): number => {
    if (!startStr || !endStr) return 0;
    const s = new Date(startStr).getTime();
    const e = new Date(endStr).getTime();
    if (isNaN(s) || isNaN(e)) return 0;
    return Math.max(0, Math.round((e - s) / 60000));
  };

  // View mode
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [calendarSubMode, setCalendarSubMode] = useState<'day' | 'week' | 'month'>('week');
  const [currentDate, setCurrentDate] = useState<Date>(new Date());

  // Data & loading
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [calendarAppointments, setCalendarAppointments] = useState<AppointmentItem[]>([]);
  const [stats, setStats] = useState<AppointmentStats>({
    total: 0,
    todayTotal: 0,
    scheduled: 0,
    inProgress: 0,
    completed: 0,
    cancelled: 0,
  });
  const [loading, setLoading] = useState<boolean>(true);

  // Pagination & Filters
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(10);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);

  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [doctorFilter, setDoctorFilter] = useState<string>('ALL');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [branches, setBranches] = useState<Array<{ id: string; name: string; code?: string | null }>>([]);

  const [dateRange, setDateRange] = useState<DateRange>({
    startDate: '',
    endDate: '',
    preset: 'all',
  });

  // Options
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [patients, setPatients] = useState<PatientOption[]>([]);

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState<boolean>(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingAppointment, setEditingAppointment] = useState<AppointmentItem | null>(null);

  const [viewingAppointment, setViewingAppointment] = useState<AppointmentItem | null>(null);
  const [deletingAppointment, setDeletingAppointment] = useState<AppointmentItem | null>(null);
  const [cancellingAppointment, setCancellingAppointment] = useState<AppointmentItem | null>(null);
  const [endingAppointment, setEndingAppointment] = useState<AppointmentItem | null>(null);
  const [startDateAlert, setStartDateAlert] = useState<StartDateAlertState | null>(null);
  const [isEndingAppointment, setIsEndingAppointment] = useState<boolean>(false);
  const [cancellationReasonInput, setCancellationReasonInput] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const [activeApptMobileTab, setActiveApptMobileTab] = useState<'form' | 'slots'>('form');

  // Form State
  const initialFormState = {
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
  };
  interface SlotItem {
    startTime: string;
    endTime: string;
    available: boolean;
  }
  const [formData, setFormData] = useState(initialFormState);
  const [doctorServices, setDoctorServices] = useState<ClinicServiceItem[]>([]);
  const [loadingDoctorServices, setLoadingDoctorServices] = useState<boolean>(false);
  const [availableSlots, setAvailableSlots] = useState<SlotItem[]>([]);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);

  // Quick Create Patient Modal State
  const [isQuickPatientModalOpen, setIsQuickPatientModalOpen] = useState<boolean>(false);
  const [quickPatientData, setQuickPatientData] = useState({
    firstName: '',
    fatherLastName: '',
    motherLastName: '',
    phoneCountryCode: '+52',
    phoneNumber: '',
    email: '',
    gender: '',
    notes: '',
  });
  const [quickPatientSubmitting, setQuickPatientSubmitting] = useState<boolean>(false);

  const fetchStats = useCallback(async () => {
    try {
      const res = await api.get('/clinic/appointments/stats', {
        params: isTenantAdmin && branchFilter !== 'ALL' ? { branchId: branchFilter } : undefined,
      });
      if (res.data) {
        setStats(res.data);
      }
    } catch (err) {
      // Non-blocking
    }
  }, [isTenantAdmin, branchFilter]);

  const fetchDoctors = useCallback(async () => {
    if (isClinicDoctor) {
      setDoctors([]);
      return;
    }
    try {
      const res = await api.get('/clinic/appointments/working-hours/doctors', {
        params: isTenantAdmin && branchFilter !== 'ALL' ? { branchId: branchFilter } : undefined,
      });
      const docs = Array.isArray(res.data) ? res.data : res.data?.doctors || [];
      setDoctors(docs);
    } catch (err) {
      console.error('Failed to load doctors:', err);
    }
  }, [isClinicDoctor, isTenantAdmin, branchFilter]);

  useEffect(() => {
    if (!isTenantAdmin) {
      setBranches([]);
      return;
    }
    api
      .get('/branches', { params: { moduleKey: 'CLINIC' } })
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
        setBranches(list.filter((b: any) => !b.status || b.status === 'ACTIVE'));
      })
      .catch(() => setBranches([]));
  }, [isTenantAdmin]);

  const fetchPatients = useCallback(async (query: string = '') => {
    try {
      const res = await api.get(`/clinic/patients?limit=50&search=${encodeURIComponent(query)}`);
      const list = res.data?.patients || [];
      setPatients(list);
    } catch (err) {
      console.error('Failed to load patients:', err);
    }
  }, []);

  const patientOptions: SearchableSelectOption[] = useMemo(() => {
    return patients.map((p) => {
      const fullName = `${p.firstName} ${p.fatherLastName || ''}`.trim();
      const phone = p.phoneNumber ? ` • ${p.phoneNumber}` : '';
      return {
        value: p.id,
        label: fullName,
        sublabel: `Rec: ${p.recordNumber || 'N/A'}${phone}`,
      };
    });
  }, [patients]);

  const doctorFormOptions: SearchableSelectOption[] = useMemo(() => {
    return doctors.map((d) => ({
      value: d.id,
      label: `Dr. ${d.name}`,
      sublabel: d.roleName || (isSpanish ? 'Doctor de Clínica' : 'Clinic Doctor'),
    }));
  }, [doctors, isSpanish]);

  const doctorFilterOptions: SearchableSelectOption[] = useMemo(() => {
    return [
      { value: 'ALL', label: isSpanish ? 'Todos los doctores' : 'All Doctors' },
      ...doctors.map((d) => ({
        value: d.id,
        label: `Dr. ${d.name}`,
        badge: d.colorCode || undefined,
      })),
    ];
  }, [doctors, isSpanish]);

  const branchFilterOptions: SearchableSelectOption[] = useMemo(() => {
    return [
      { value: 'ALL', label: t('clinicAppointments.allBranches') },
      ...branches.map((b) => ({
        value: b.id,
        label: b.code ? `${b.name} (${b.code})` : b.name,
      })),
    ];
  }, [branches, t]);

  const durationOptions: SearchableSelectOption[] = useMemo(() => {
    return [15, 30, 45, 60, 90].map((m) => ({
      value: String(m),
      label: `${m} ${isSpanish ? 'minutos' : 'minutes'}`,
    }));
  }, [isSpanish]);

  const typeOptions: SearchableSelectOption[] = useMemo(() => {
    return APPOINTMENT_TYPES.map((tp) => ({
      value: tp.value,
      label: isSpanish ? tp.labelEs : tp.labelEn,
    }));
  }, [isSpanish]);

  const fetchListAppointments = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const params = new URLSearchParams();
      params.append('page', String(page));
      params.append('limit', String(limit));
      if (search.trim()) params.append('search', search.trim());
      if (statusFilter !== 'ALL') params.append('status', statusFilter);
      if (doctorFilter !== 'ALL') params.append('doctorId', doctorFilter);
      if (isTenantAdmin && branchFilter !== 'ALL') params.append('branchId', branchFilter);
      if (dateRange.startDate) params.append('startDate', dateRange.startDate);
      if (dateRange.endDate) params.append('endDate', dateRange.endDate);

      const res = await api.get(`/clinic/appointments?${params.toString()}`);
      setAppointments(res.data?.appointments || []);
      setTotalPages(res.data?.totalPages || 1);
      setTotalCount(res.data?.total || 0);
    } catch (err: any) {
      console.error('Failed to load appointments:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [page, limit, search, statusFilter, doctorFilter, isTenantAdmin, branchFilter, dateRange]);

  const fetchCalendarAppointments = useCallback(async () => {
    try {
      const curr = new Date(currentDate);
      let startDateStr = '';
      let endDateStr = '';

      if (calendarSubMode === 'day') {
        const dStr = curr.toISOString().split('T')[0];
        startDateStr = dStr;
        endDateStr = dStr;
      } else if (calendarSubMode === 'week') {
        const dayOfWeek = curr.getDay() === 0 ? 7 : curr.getDay();
        const mon = new Date(curr);
        mon.setDate(curr.getDate() - (dayOfWeek - 1));
        const sun = new Date(mon);
        sun.setDate(mon.getDate() + 6);
        startDateStr = mon.toISOString().split('T')[0];
        endDateStr = sun.toISOString().split('T')[0];
      } else {
        const firstDay = new Date(curr.getFullYear(), curr.getMonth(), 1);
        const lastDay = new Date(curr.getFullYear(), curr.getMonth() + 1, 0);
        startDateStr = firstDay.toISOString().split('T')[0];
        endDateStr = lastDay.toISOString().split('T')[0];
      }

      const params = new URLSearchParams();
      params.append('startDate', startDateStr);
      params.append('endDate', endDateStr);
      params.append('limit', '500');
      params.append('sortBy', 'date');
      params.append('sortOrder', 'asc');
      if (doctorFilter !== 'ALL') params.append('doctorId', doctorFilter);
      if (isTenantAdmin && branchFilter !== 'ALL') params.append('branchId', branchFilter);

      const res = await api.get(`/clinic/appointments?${params.toString()}`);
      setCalendarAppointments(res.data?.appointments || []);
    } catch (err) {
      console.error('Failed to load calendar appointments:', err);
    }
  }, [currentDate, calendarSubMode, doctorFilter, isTenantAdmin, branchFilter]);

  useEffect(() => {
    fetchStats();
    fetchDoctors();
    fetchPatients();
  }, [fetchStats, fetchDoctors, fetchPatients]);

  const handleResetFilters = () => {
    setSearch('');
    setDoctorFilter('ALL');
    setStatusFilter('ALL');
    setBranchFilter('ALL');
    setDateRange({ startDate: '', endDate: '', preset: 'all' });
    setPage(1);
  };

  const viewingAppointmentRef = useRef<AppointmentItem | null>(null);
  viewingAppointmentRef.current = viewingAppointment;

  useEffect(() => {
    if (viewMode === 'list') {
      fetchListAppointments();
    } else {
      fetchCalendarAppointments();
    }
  }, [viewMode, fetchListAppointments, fetchCalendarAppointments]);

  // Real-time synchronization for Clinic Admin & Doctor Appointments lists / calendar
  useRealtimeSync({
    socket,
    events: [
      'clinic:appointment_updated',
      'clinic:appointment_assigned',
      'clinic:income_updated',
      'clinic:dashboard_updated',
    ],
    shouldHandle: (payload, eventName) => {
      if (eventName === 'socket:reconnect' || eventName === 'visibility:visible') {
        return true;
      }
      if (isClinicDoctor && user?.id && payload?.doctorId) {
        return payload.doctorId === user.id || payload.previousDoctorId === user.id;
      }
      return true;
    },
    onSync: async () => {
      await fetchStats();
      if (viewMode === 'list') {
        await fetchListAppointments(true);
      } else {
        await fetchCalendarAppointments();
      }
      const openApt = viewingAppointmentRef.current;
      if (openApt?.id) {
        try {
          const res = await api.get(`/clinic/appointments/${openApt.id}`);
          if (res.data && viewingAppointmentRef.current?.id === openApt.id) {
            setViewingAppointment(res.data);
          }
        } catch (err: any) {
          if (err?.response?.status === 404 || err?.response?.status === 403) {
            setViewingAppointment(null);
          }
        }
      }
    },
  });

  const calculateEndTimeString = (start: string, durationMins: number = 30): string => {
    if (!start) return '';
    const [h, m] = start.split(':').map(Number);
    const total = h * 60 + (m || 0) + durationMins;
    const eh = String(Math.floor(total / 60) % 24).padStart(2, '0');
    const em = String(total % 60).padStart(2, '0');
    return `${eh}:${em}`;
  };

  const fetchAvailableSlots = useCallback(
    async (docId: string, dateStr: string, duration: number) => {
      if (!docId || !dateStr) {
        setAvailableSlots([]);
        return;
      }
      try {
        setLoadingSlots(true);
        const res = await api.get(
          `/clinic/appointments/working-hours/available-slots?doctorId=${docId}&date=${dateStr}&durationMinutes=${duration}`,
        );
        const raw = res.data?.slots || [];
        const parsedSlots: SlotItem[] = Array.isArray(raw)
          ? raw.map((s: any) =>
              typeof s === 'string'
                ? { startTime: s, endTime: calculateEndTimeString(s, duration), available: true }
                : { startTime: s.startTime, endTime: s.endTime, available: s.available !== false },
            )
          : [];
        setAvailableSlots(parsedSlots);
      } catch (err) {
        console.error('Failed to fetch available slots:', err);
        setAvailableSlots([]);
      } finally {
        setLoadingSlots(false);
      }
    },
    [],
  );

  const handleSelectSlot = (slot: SlotItem) => {
    if (!slot.available) return;
    setFormData((prev) => ({
      ...prev,
      startTime: slot.startTime,
      endTime: slot.endTime,
    }));
    setActiveApptMobileTab('form');
  };

  const handleDurationChange = (newDuration: number) => {
    const dur = newDuration || 30;
    setFormData((prev) => {
      const updated = { ...prev, durationMinutes: dur };
      if (prev.startTime) {
        updated.endTime = calculateEndTimeString(prev.startTime, dur);
      }
      return updated;
    });
    if (formData.doctorId && formData.date) {
      fetchAvailableSlots(formData.doctorId, formData.date, dur);
    }
  };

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
      console.error('Failed to load services for doctor', err);
      setDoctorServices([]);
    } finally {
      setLoadingDoctorServices(false);
    }
  }, []);

  const openCreateModal = (prefillDate?: string, _prefillTime?: string) => {
    if (!canAddOrUpdate) return;
    const dateVal = prefillDate && prefillDate >= getTodayString() ? prefillDate : getTodayString();
    setFormData({
      patientId: '',
      doctorId: '',
      date: dateVal,
      startTime: '',
      endTime: '',
      durationMinutes: 30,
      type: 'CONSULTATION',
      serviceIds: [],
      expectedAmount: 0,
      notes: '',
    });
    setDoctorServices([]);
    setAvailableSlots([]);
    setFormMode('create');
    setEditingId(null);
    setEditingAppointment(null);
    setActiveApptMobileTab('form');
    setIsFormModalOpen(true);
  };

  const openEditModal = (apt: AppointmentItem) => {
    if (!canAddOrUpdate || apt.status === 'COMPLETED') return;
    const dStr = apt.date ? apt.date.substring(0, 10) : getTodayString();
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
    } else {
      setDoctorServices([]);
    }
    setFormMode('edit');
    setEditingId(apt.id);
    setEditingAppointment(apt);
    setActiveApptMobileTab('form');
    setIsFormModalOpen(true);
    if (apt.doctorId && dStr && apt.status === 'SCHEDULED') {
      fetchAvailableSlots(apt.doctorId, dStr, apt.durationMinutes || 30);
    }
  };

  const isSlotLocked = Boolean(
    formMode === 'edit' &&
      editingAppointment &&
      (editingAppointment.status === 'IN_PROGRESS' || editingAppointment.status === 'COMPLETED'),
  );

  const handleQuickPatientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPatientData.firstName.trim()) {
      error(isSpanish ? 'El nombre es obligatorio' : 'First name is required');
      return;
    }
    try {
      setQuickPatientSubmitting(true);
      const res = await api.post('/clinic/patients', {
        firstName: quickPatientData.firstName.trim(),
        fatherLastName: quickPatientData.fatherLastName.trim() || undefined,
        motherLastName: quickPatientData.motherLastName.trim() || undefined,
        phoneCountryCode: quickPatientData.phoneCountryCode || '+52',
        phoneNumber: quickPatientData.phoneNumber.trim() || undefined,
        email: quickPatientData.email.trim() || undefined,
        gender: quickPatientData.gender || undefined,
        notes: quickPatientData.notes.trim() || undefined,
        branchId: isTenantAdmin
          ? branchFilter !== 'ALL'
            ? branchFilter
            : undefined
          : user?.activeBranchId && user.activeBranchId !== 'all'
            ? user.activeBranchId
            : undefined,
      });
      const newPatient = res.data;
      if (newPatient && newPatient.id) {
        setPatients((prev) => [newPatient, ...prev]);
        setFormData((prev) => ({ ...prev, patientId: newPatient.id }));
        success(
          isSpanish
            ? 'Paciente registrado y seleccionado exitosamente'
            : 'Patient created and selected successfully',
        );
        setIsQuickPatientModalOpen(false);
        setQuickPatientData({
          firstName: '',
          fatherLastName: '',
          motherLastName: '',
          phoneCountryCode: '+52',
          phoneNumber: '',
          email: '',
          gender: '',
          notes: '',
        });
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Error creating patient';
      error(msg);
    } finally {
      setQuickPatientSubmitting(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAddOrUpdate) return;
    if (formMode === 'edit' && editingAppointment?.status === 'COMPLETED') {
      error(
        t(
          'appointments.editDisabledCompleted',
          'Completed appointments cannot be edited. Only remaining balance collection is permitted.',
        ),
      );
      return;
    }
    if (!formData.patientId) {
      error(isSpanish ? 'Por favor selecciona un paciente' : 'Please select a patient');
      return;
    }
    if (!formData.doctorId) {
      error(isSpanish ? 'Por favor selecciona un doctor' : 'Please select a doctor');
      return;
    }
    if (formData.date < getTodayString()) {
      error(
        isSpanish
          ? 'No se permiten citas en fechas pasadas'
          : 'Appointments cannot be scheduled on past dates',
      );
      return;
    }
    if (!formData.startTime) {
      error(isSpanish ? 'Por favor ingresa la hora de inicio' : 'Please select a start time');
      return;
    }
    if (!formData.endTime) {
      error(isSpanish ? 'Por favor ingresa la hora de fin' : 'Please select an end time');
      return;
    }
    if (formData.endTime <= formData.startTime) {
      error(
        isSpanish
          ? 'La hora de fin debe ser posterior a la de inicio'
          : 'End time must be after start time',
      );
      return;
    }
    if (!formData.serviceIds || formData.serviceIds.length === 0) {
      error(
        isSpanish
          ? 'Por favor selecciona al menos un servicio'
          : 'Please select at least one service',
      );
      return;
    }

    try {
      setIsSubmitting(true);
      if (formMode === 'create') {
        await api.post('/clinic/appointments', formData);
        success(isSpanish ? 'Cita programada exitosamente' : 'Appointment scheduled successfully');
      } else if (editingId) {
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
        await api.patch(`/clinic/appointments/${editingId}`, payload);
        success(isSpanish ? 'Cita actualizada exitosamente' : 'Appointment updated successfully');
      }
      setIsFormModalOpen(false);
      fetchStats();
      if (viewMode === 'list') {
        fetchListAppointments(true);
      } else {
        fetchCalendarAppointments();
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Error saving appointment';
      error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStatusChange = async (
    appointmentId: string,
    newStatus: string,
    cancellationReason?: string,
  ) => {
    if (!canAddOrUpdate) return false;
    try {
      const payload: any = { status: newStatus };
      if (newStatus === 'CANCELLED' && cancellationReason) {
        payload.cancellationReason = cancellationReason;
      }
      const res = await api.patch(`/clinic/appointments/${appointmentId}/status`, payload);
      const msg =
        newStatus === 'IN_PROGRESS'
          ? isSpanish
            ? 'Cita iniciada exitosamente'
            : 'Appointment started successfully'
          : newStatus === 'COMPLETED'
            ? isSpanish
              ? 'Cita finalizada exitosamente'
              : 'Appointment completed successfully'
            : newStatus === 'CANCELLED'
              ? isSpanish
                ? 'Cita cancelada'
                : 'Appointment cancelled'
              : isSpanish
                ? 'Estado actualizado'
                : 'Status updated';
      success(msg);
      fetchStats();
      if (viewMode === 'list') {
        fetchListAppointments(true);
      } else {
        fetchCalendarAppointments();
      }
      if (viewingAppointment?.id === appointmentId) {
        setViewingAppointment((prev) =>
          prev ? { ...prev, ...(res.data || {}), status: newStatus as any } : null,
        );
      }
      if (newStatus === 'IN_PROGRESS') {
        navigate(`/clinic/appointments/${appointmentId}/income`);
      }
      return true;
    } catch (err: any) {
      const errData = err?.response?.data;
      const errCode = errData?.error?.code;
      const errDetails = errData?.error?.details;
      if (
        newStatus === 'IN_PROGRESS' &&
        (errCode === 'APPOINTMENT_START_TOO_EARLY' || errCode === 'APPOINTMENT_START_TOO_LATE')
      ) {
        const targetApt =
          appointments.find((a) => a.id === appointmentId) ||
          calendarAppointments.find((a) => a.id === appointmentId) ||
          (viewingAppointment?.id === appointmentId ? viewingAppointment : null);
        if (targetApt) {
          setStartDateAlert({
            appointment: targetApt,
            reason: errCode === 'APPOINTMENT_START_TOO_EARLY' ? 'EARLY' : 'LATE',
            scheduledDate:
              errDetails?.scheduledDate || (targetApt.date ? targetApt.date.substring(0, 10) : ''),
            currentDate: errDetails?.currentDate || getTodayDateString(),
          });
          return false;
        }
      }
      const msg = errData?.error?.message || errData?.message || 'Failed to update status';
      error(msg);
      return false;
    }
  };

  const handleAttemptStartAppointment = (apt: AppointmentItem) => {
    if (!canAddOrUpdate) return;
    const scheduledDate = apt.date ? apt.date.substring(0, 10) : '';
    const currentDateStr = getTodayDateString();

    if (scheduledDate && currentDateStr < scheduledDate) {
      setStartDateAlert({
        appointment: apt,
        reason: 'EARLY',
        scheduledDate,
        currentDate: currentDateStr,
      });
      return;
    }

    if (scheduledDate && currentDateStr > scheduledDate) {
      setStartDateAlert({
        appointment: apt,
        reason: 'LATE',
        scheduledDate,
        currentDate: currentDateStr,
      });
      return;
    }

    handleStatusChange(apt.id, 'IN_PROGRESS');
  };

  const handleConfirmEndAppointment = async () => {
    if (!endingAppointment || !canAddOrUpdate) return;
    try {
      setIsEndingAppointment(true);
      const ok = await handleStatusChange(endingAppointment.id, 'COMPLETED');
      if (ok) {
        setEndingAppointment(null);
      }
    } finally {
      setIsEndingAppointment(false);
    }
  };

  const handlePromptCancel = (apt: AppointmentItem) => {
    setCancellingAppointment(apt);
    setCancellationReasonInput('');
  };

  const handleDeleteAppointment = async () => {
    if (!canDelete || !deletingAppointment) return;
    try {
      setIsDeleting(true);
      await api.delete(`/clinic/appointments/${deletingAppointment.id}`);
      success(isSpanish ? 'Cita eliminada permanentemente' : 'Appointment deleted successfully');
      setDeletingAppointment(null);
      setViewingAppointment(null);
      fetchStats();
      if (viewMode === 'list') {
        fetchListAppointments(true);
      } else {
        fetchCalendarAppointments();
      }
    } finally {
      setIsDeleting(false);
    }
  };

  // Calendar Navigation
  const handlePrevDate = () => {
    const next = new Date(currentDate);
    if (calendarSubMode === 'day') next.setDate(next.getDate() - 1);
    else if (calendarSubMode === 'week') next.setDate(next.getDate() - 7);
    else next.setMonth(next.getMonth() - 1);
    setCurrentDate(next);
  };

  const handleNextDate = () => {
    const next = new Date(currentDate);
    if (calendarSubMode === 'day') next.setDate(next.getDate() + 1);
    else if (calendarSubMode === 'week') next.setDate(next.getDate() + 7);
    else next.setMonth(next.getMonth() + 1);
    setCurrentDate(next);
  };

  const handleTodayDate = () => {
    setCurrentDate(new Date());
  };

  const getCalendarHeaderLabel = () => {
    const curr = currentDate;
    const monthNamesEn = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    const monthNamesEs = [
      'Ene',
      'Feb',
      'Mar',
      'Abr',
      'May',
      'Jun',
      'Jul',
      'Ago',
      'Sep',
      'Oct',
      'Nov',
      'Dic',
    ];
    const mNames = isSpanish ? monthNamesEs : monthNamesEn;

    if (calendarSubMode === 'day') {
      const daysEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const daysEs = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
      const dName = (isSpanish ? daysEs : daysEn)[curr.getDay()];
      return `${dName}, ${curr.getDate()} ${mNames[curr.getMonth()]} ${curr.getFullYear()}`;
    }

    if (calendarSubMode === 'week') {
      const dayOfWeek = curr.getDay() === 0 ? 7 : curr.getDay();
      const mon = new Date(curr);
      mon.setDate(curr.getDate() - (dayOfWeek - 1));
      const sun = new Date(mon);
      sun.setDate(mon.getDate() + 6);
      return `${mon.getDate()} ${mNames[mon.getMonth()]} — ${sun.getDate()} ${mNames[sun.getMonth()]} ${sun.getFullYear()}`;
    }

    return `${mNames[curr.getMonth()]} ${curr.getFullYear()}`;
  };

  const weekDays = useMemo(() => {
    const dayOfWeek = currentDate.getDay() === 0 ? 7 : currentDate.getDay();
    const mon = new Date(currentDate);
    mon.setDate(currentDate.getDate() - (dayOfWeek - 1));

    const days = [];
    const daysEn = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const daysEs = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

    for (let i = 0; i < 7; i++) {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      const dStr = d.toISOString().split('T')[0];
      const isToday = dStr === getTodayString();
      days.push({
        date: d,
        dateString: dStr,
        dayName: isSpanish ? daysEs[i] : daysEn[i],
        dayNum: d.getDate(),
        isToday,
      });
    }
    return days;
  }, [currentDate, isSpanish]);

  const timelineHours = [
    '08:00',
    '09:00',
    '10:00',
    '11:00',
    '12:00',
    '13:00',
    '14:00',
    '15:00',
    '16:00',
    '17:00',
    '18:00',
    '19:00',
  ];

  const getIncomeBadgeInfo = (apt: AppointmentItem) => {
    if (!apt.incomeRecord) return null;
    const isScheduled = apt.status === 'SCHEDULED';
    const inc = apt.incomeRecord;
    const balDue = Number(inc.balanceDue || 0);
    const totPaid = Number(inc.totalPaid || 0);
    const grTotal = Number(inc.grandTotal || 0);
    const hasCompletedService = Boolean(
      inc.serviceLines?.some((s) => s.isCompleted) || Number(inc.totalServices || 0) > 0,
    );
    const hasProduct = Boolean(
      (inc.productLines && inc.productLines.length > 0) || Number(inc.totalProducts || 0) > 0,
    );
    const hasServiceOrProduct = hasCompletedService || hasProduct || grTotal > 0;

    const isIncomeInProgress = !isScheduled && !hasServiceOrProduct;
    const isPaid = hasServiceOrProduct && balDue <= 0 && (totPaid > 0 || grTotal > 0);
    const isPartial = hasServiceOrProduct && totPaid > 0 && balDue > 0;

    if (isScheduled) {
      return {
        variant: 'slate' as const,
        label: isSpanish ? 'No iniciada' : 'Not Started',
        balDue,
      };
    }
    if (isIncomeInProgress) {
      return {
        variant: 'blue' as const,
        label: isSpanish ? 'En progreso' : 'In Progress',
        balDue,
      };
    }
    if (isPaid) {
      return {
        variant: 'emerald' as const,
        label: isSpanish ? 'Pagado' : 'Paid',
        balDue,
      };
    }
    if (isPartial) {
      return {
        variant: 'blue' as const,
        label: isSpanish ? 'Pago Parcial' : 'Partially Paid',
        balDue,
      };
    }
    return {
      variant: 'amber' as const,
      label: isSpanish ? 'Pendiente' : 'Pending',
      balDue,
    };
  };

  return (
    <div className="flex flex-col gap-5 pb-8">
      {/* Page Header */}
      <PageHeader
        title={isSpanish ? 'Citas de Clínica' : 'Appointments'}
        subtitle={
          isClinicDoctor
            ? t(
                'clinicAppointments.doctorSubtitle',
                'View your assigned patient appointments, statuses, and clinical execution progress',
              )
            : isSpanish
              ? 'Gestión de agenda médica, citas de pacientes y vistas interactivas de calendario.'
              : 'Manage clinic schedule, patient appointments, and interactive calendar views.'
        }
        badge={
          isClinicDoctor
            ? {
                label: t('clinicAppointments.assignedScheduleBadge', 'My Assigned Schedule'),
                variant: 'blue',
                showDot: true,
              }
            : undefined
        }
        leadingIcon={<AppIcon name="event_available" size="lg" />}
        onRefresh={() => {
          fetchStats();
          if (viewMode === 'list') fetchListAppointments();
          else fetchCalendarAppointments();
        }}
        refreshing={loading}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <SegmentedTabs<'list' | 'calendar'>
              value={viewMode}
              onChange={setViewMode}
              items={[
                {
                  key: 'list',
                  label: isSpanish ? 'Lista' : 'List',
                  icon: <AppIcon name="view_list" size="sm" />,
                },
                {
                  key: 'calendar',
                  label: isSpanish ? 'Calendario' : 'Calendar',
                  icon: <AppIcon name="calendar_month" size="sm" />,
                },
              ]}
            />
            {canAddOrUpdate && (
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="ui-btn-primary !min-h-[42px]"
              >
                <AppIcon name="add" size="sm" />
                <span>{isSpanish ? 'Nueva Cita' : 'Add Appointment'}</span>
              </button>
            )}
          </div>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <KpiStatCard
          label={isSpanish ? 'Total de Citas' : 'Total Appointments'}
          value={stats.total ?? stats.todayTotal ?? 0}
          icon={<AppIcon name="event_note" size="md" />}
          variant="slate"
        />
        <KpiStatCard
          label={isSpanish ? 'Programadas' : 'Scheduled'}
          value={stats.scheduled}
          icon={<AppIcon name="schedule" size="md" />}
          variant="blue"
        />
        <KpiStatCard
          label={isSpanish ? 'En Progreso' : 'In Progress'}
          value={stats.inProgress || 0}
          icon={<AppIcon name="play_circle" size="md" />}
          variant="amber"
        />
        <KpiStatCard
          label={isSpanish ? 'Completadas' : 'Completed'}
          value={stats.completed}
          icon={<AppIcon name="check_circle" size="md" />}
          variant="violet"
        />
        <KpiStatCard
          label={isSpanish ? 'Canceladas' : 'Cancelled'}
          value={stats.cancelled}
          icon={<AppIcon name="cancel" size="md" />}
          variant="rose"
          className="col-span-2 sm:col-span-1"
        />
      </div>

      {/* Filter Toolbar */}
      {viewMode === 'list' ? (
        <TableFilterBar
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder={
            isSpanish
              ? 'Buscar por # cita, paciente o doctor...'
              : 'Search by # apt, patient, doctor...'
          }
          stageFilters={[
            {
              key: 'ALL',
              label: isSpanish ? 'Todos los estados' : 'All Statuses',
              variant: 'slate',
            },
            {
              key: 'SCHEDULED',
              label: isSpanish ? 'Programada' : 'Scheduled',
              variant: 'blue',
            },
            {
              key: 'IN_PROGRESS',
              label: isSpanish ? 'En Progreso' : 'In Progress',
              variant: 'amber',
            },
            {
              key: 'COMPLETED',
              label: isSpanish ? 'Completada' : 'Completed',
              variant: 'violet',
            },
            {
              key: 'CANCELLED',
              label: isSpanish ? 'Cancelada' : 'Cancelled',
              variant: 'rose',
            },
          ]}
          activeStage={statusFilter}
          onStageChange={(val) => {
            setStatusFilter(val);
            setPage(1);
          }}
          dropdownFilters={
            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              {isTenantAdmin && (
                <div className="w-full sm:w-[210px]">
                  <SearchableSelect
                    options={branchFilterOptions}
                    value={branchFilter}
                    onChange={(val) => {
                      setBranchFilter(val);
                      setDoctorFilter('ALL');
                      setPage(1);
                    }}
                    placeholder={t('clinicAppointments.selectBranch')}
                    icon={<AppIcon name="apartment" size="xs" />}
                  />
                </div>
              )}

              {!isClinicDoctor && (
                <div className="w-full sm:w-[210px]">
                  <SearchableSelect
                    options={doctorFilterOptions}
                    value={doctorFilter}
                    onChange={(val) => {
                      setDoctorFilter(val);
                      setPage(1);
                    }}
                    placeholder={isSpanish ? 'Filtrar por doctor...' : 'Filter doctor...'}
                    searchPlaceholder={isSpanish ? 'Buscar doctor...' : 'Search doctor...'}
                    icon={<AppIcon name="person" size="xs" />}
                  />
                </div>
              )}

              <DateRangePicker
                value={dateRange}
                onChange={(newRange) => {
                  setDateRange(newRange);
                  setPage(1);
                }}
              />

              <button
                type="button"
                onClick={handleResetFilters}
                className="ui-btn-secondary !min-h-[40px]"
                aria-label={isSpanish ? 'Restablecer todos los filtros' : 'Reset all filters'}
              >
                <AppIcon name="restart_alt" size="sm" />
                <span>{isSpanish ? 'Restablecer' : 'Reset'}</span>
              </button>
            </div>
          }
        />
      ) : (
        <BentoCard padding="sm">
          <div className="flex flex-wrap items-center justify-between gap-3 p-1">
            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              {isTenantAdmin && (
                <div className="w-full sm:w-[210px]">
                  <SearchableSelect
                    options={branchFilterOptions}
                    value={branchFilter}
                    onChange={(val) => {
                      setBranchFilter(val);
                      setDoctorFilter('ALL');
                      setPage(1);
                    }}
                    placeholder={t('clinicAppointments.selectBranch')}
                    icon={<AppIcon name="apartment" size="xs" />}
                  />
                </div>
              )}

              {!isClinicDoctor && (
                <div className="w-full sm:w-[230px]">
                  <SearchableSelect
                    options={doctorFilterOptions}
                    value={doctorFilter}
                    onChange={(val) => {
                      setDoctorFilter(val);
                      setPage(1);
                    }}
                    placeholder={isSpanish ? 'Filtrar por doctor...' : 'Filter doctor...'}
                    searchPlaceholder={isSpanish ? 'Buscar doctor...' : 'Search doctor...'}
                    icon={<AppIcon name="person" size="xs" />}
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <SegmentedTabs<'day' | 'week' | 'month'>
                value={calendarSubMode}
                onChange={setCalendarSubMode}
                items={[
                  { key: 'day', label: isSpanish ? 'Día' : 'Day' },
                  { key: 'week', label: isSpanish ? 'Semana' : 'Week' },
                  { key: 'month', label: isSpanish ? 'Mes' : 'Month' },
                ]}
              />

              <div className="flex items-center gap-1.5">
                <Tooltip content={isSpanish ? 'Anterior' : 'Previous'}>
                  <button
                    type="button"
                    onClick={handlePrevDate}
                    className="ui-btn-icon !w-9 !h-9"
                    aria-label={isSpanish ? 'Anterior' : 'Previous'}
                  >
                    <AppIcon name="chevron_left" size="sm" />
                  </button>
                </Tooltip>

                <button
                  type="button"
                  onClick={handleTodayDate}
                  className="ui-btn-secondary !min-h-[36px] !px-3 text-label-md"
                >
                  {isSpanish ? 'Hoy' : 'Today'}
                </button>

                <Tooltip content={isSpanish ? 'Siguiente' : 'Next'}>
                  <button
                    type="button"
                    onClick={handleNextDate}
                    className="ui-btn-icon !w-9 !h-9"
                    aria-label={isSpanish ? 'Siguiente' : 'Next'}
                  >
                    <AppIcon name="chevron_right" size="sm" />
                  </button>
                </Tooltip>

                <span className="text-body-sm font-bold text-light-on-surface ml-1.5 min-w-[140px]">
                  {getCalendarHeaderLabel()}
                </span>
              </div>
            </div>
          </div>
        </BentoCard>
      )}

      {/* VIEW MODE 1: LIST VIEW */}
      {viewMode === 'list' && (
        <DataTableShell
          loading={loading}
          isEmpty={appointments.length === 0}
          emptyState={{
            icon: <AppIcon name="event_available" size="lg" />,
            title: isSpanish ? 'No se encontraron citas' : 'No appointments found',
            description: isSpanish
              ? 'Intenta cambiar los filtros de búsqueda o programa una nueva cita.'
              : 'Try modifying your search filters or schedule a new appointment.',
          }}
          pagination={
            totalCount > 0
              ? {
                  currentPage: page,
                  totalPages,
                  totalItems: totalCount,
                  pageSize: limit,
                  pageSizeOptions: [10, 25, 50, 100],
                  onPageChange: (p) => setPage(p),
                  onPageSizeChange: (sz) => {
                    setLimit(sz);
                    setPage(1);
                  },
                }
              : null
          }
          mobileCards={appointments.map((apt) => {
            const st = STATUS_CONFIG[apt.status] || STATUS_CONFIG.SCHEDULED;
            const dateFormatted = apt.date ? apt.date.substring(0, 10) : '';
            const incInfo = getIncomeBadgeInfo(apt);
            const expectedAmt = Number(apt.expectedAmount || 0);
            const paidAmt = Number(
              apt.incomeRecord?.totalPaid ?? apt.incomeRecord?.totalServices ?? 0,
            );
            const hasDifference = Math.abs(expectedAmt - paidAmt) > 0.01;
            const isFlagActive = apt.status === 'COMPLETED' && hasDifference;
            const isIncomeAvailable = apt.status === 'IN_PROGRESS' || apt.status === 'COMPLETED';

            return (
              <div key={apt.id} className="p-4 space-y-3 bg-light-surface">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-body-md text-light-on-surface">
                        {apt.patient?.firstName} {apt.patient?.fatherLastName || ''}
                      </span>
                      <StageBadge variant="blue" size="sm" mono>
                        {apt.appointmentNumber}
                      </StageBadge>
                    </div>
                    <div className="text-label-sm text-light-on-surface-variant mt-0.5">
                      Rec: {apt.patient?.recordNumber || 'N/A'}
                      {apt.patient?.phoneNumber &&
                        ` • ${apt.patient?.phoneCountryCode || '+52'} ${apt.patient.phoneNumber}`}
                    </div>
                  </div>

                  <StageBadge variant={st.variant} showDot size="sm">
                    {isSpanish ? st.labelEs : st.labelEn}
                  </StageBadge>
                </div>

                <div className="grid grid-cols-2 gap-2 text-label-sm bg-light-surface-container-low rounded-lg p-2.5 border border-hairline-border">
                  <div>
                    <span className="text-light-on-surface-variant block">Doctor</span>
                    <span className="font-semibold text-light-on-surface">
                      Dr. {apt.doctor?.name || 'Assigned Doctor'}
                    </span>
                  </div>
                  <div>
                    <span className="text-light-on-surface-variant block">
                      {isSpanish ? 'Programada' : 'Scheduled'}
                    </span>
                    <span className="font-semibold text-light-on-surface tabular-nums">
                      {dateFormatted} · {apt.startTime}–{apt.endTime}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    {incInfo ? (
                      <>
                        <StageBadge variant={incInfo.variant} size="sm">
                          {incInfo.label}
                        </StageBadge>
                        {incInfo.balDue > 0 && (
                          <span className="text-label-sm font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                            {isSpanish ? 'Pend:' : 'Due:'} ${incInfo.balDue.toFixed(2)}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-label-sm text-light-on-surface-variant">
                        {isSpanish ? 'Sin cobro' : 'No income'}
                      </span>
                    )}
                    {isFlagActive && (
                      <StageBadge variant="amber" size="sm">
                        <AppIcon name="flag" size="xs" filled />
                        <span>{isSpanish ? 'Variación' : 'Variance'}</span>
                      </StageBadge>
                    )}
                  </div>
                </div>

                {/* Mobile Clinical + Row Actions */}
                <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-hairline-border">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {canAddOrUpdate && apt.status === 'SCHEDULED' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleAttemptStartAppointment(apt)}
                          className="min-h-[38px] px-3 rounded-lg inline-flex items-center gap-1 text-label-md font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 cursor-pointer"
                        >
                          <AppIcon name="play_arrow" size="xs" filled />
                          <span>{isSpanish ? 'Iniciar' : 'Start'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePromptCancel(apt)}
                          className="min-h-[38px] px-2.5 rounded-lg inline-flex items-center gap-1 text-label-md font-medium bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25 cursor-pointer"
                        >
                          <AppIcon name="cancel" size="xs" />
                          <span>{isSpanish ? 'Cancelar' : 'Cancel'}</span>
                        </button>
                      </>
                    )}
                    {canAddOrUpdate && apt.status === 'IN_PROGRESS' && (
                      <button
                        type="button"
                        onClick={() => setEndingAppointment(apt)}
                        className="min-h-[38px] px-3 rounded-lg inline-flex items-center gap-1 text-label-md font-semibold bg-violet-600 text-white border border-violet-600 cursor-pointer"
                      >
                        <AppIcon name="check_circle" size="xs" />
                        <span>{isSpanish ? 'Finalizar' : 'End'}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    {canAddOrUpdate && isIncomeAvailable && (
                      <button
                        type="button"
                        onClick={() => navigate(`/clinic/appointments/${apt.id}/income`)}
                        className="w-10 h-10 rounded-lg inline-flex items-center justify-center bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 cursor-pointer"
                        aria-label={isSpanish ? 'Ingresos y Facturación' : 'Income & Billing'}
                      >
                        <AppIcon name="attach_money" size="sm" />
                      </button>
                    )}
                    {isClinicDoctor &&
                      (apt.status === 'IN_PROGRESS' ||
                        (apt.status === 'COMPLETED' && canIncomeFeature)) && (
                        <button
                          type="button"
                          onClick={() => navigate(`/clinic/appointments/${apt.id}/income`)}
                          className="min-h-[40px] px-3 rounded-lg inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-label-md font-semibold cursor-pointer"
                          aria-label={
                            apt.status === 'IN_PROGRESS'
                              ? t('clinicAppointments.manageServicesInventoryTooltip')
                              : t('clinicAppointments.viewIncomeTooltip')
                          }
                        >
                          <AppIcon
                            name={apt.status === 'IN_PROGRESS' ? 'medical_services' : 'receipt_long'}
                            size="sm"
                          />
                          <span>
                            {apt.status === 'IN_PROGRESS'
                              ? t('clinicAppointments.clinicalExecutionBtn')
                              : t('income.viewIncomeDetails')}
                          </span>
                        </button>
                      )}
                    <ActionWellButton
                      variant="blue"
                      icon={<AppIcon name="visibility" size="sm" />}
                      label={isSpanish ? 'Ver detalles' : 'View details'}
                      onClick={() => setViewingAppointment(apt)}
                      className="!w-10 !h-10 !min-w-[40px] !min-h-[40px]"
                    />
                    {canAddOrUpdate && apt.status !== 'COMPLETED' && (
                      <ActionWellButton
                        variant="amber"
                        icon={<AppIcon name="edit" size="sm" />}
                        label={isSpanish ? 'Editar cita' : 'Edit appointment'}
                        onClick={() => openEditModal(apt)}
                        className="!w-10 !h-10 !min-w-[40px] !min-h-[40px]"
                      />
                    )}
                    {canDelete && (
                      <ActionWellButton
                        variant="rose"
                        icon={<AppIcon name="delete" size="sm" />}
                        label={isSpanish ? 'Eliminar cita' : 'Delete appointment'}
                        onClick={() => setDeletingAppointment(apt)}
                        className="!w-10 !h-10 !min-w-[40px] !min-h-[40px]"
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        >
          <div className="overflow-x-auto bento-thin-scroll">
            <table className="w-full min-w-[1060px] border-collapse text-left">
              <thead>
                <tr className="bg-slate-well border-b border-hairline-border">
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {isSpanish ? 'Paciente' : 'Patient'}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {isSpanish ? 'Doctor' : 'Doctor'}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t(
                      'appointments.scheduledDateTime',
                      isSpanish ? 'Fecha y Hora Programada' : 'Scheduled Date & Time',
                    )}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t(
                      'appointments.actualStartEndTime',
                      isSpanish ? 'Hora de Inicio y Fin Real' : 'Actual Start & End Time',
                    )}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {isSpanish ? 'Estado' : 'Status'}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {isSpanish ? 'Estado de Cobro' : 'Income Status'}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                    {isSpanish ? 'Acción Clínica' : 'Clinical Action'}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                    {isSpanish ? 'Acciones' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline-border">
                {appointments.map((apt) => {
                  const st = STATUS_CONFIG[apt.status] || STATUS_CONFIG.SCHEDULED;
                  const dateFormatted = apt.date ? apt.date.substring(0, 10) : '';
                  const incInfo = getIncomeBadgeInfo(apt);

                  return (
                    <tr
                      key={apt.id}
                      className="hover:bg-slate-well/60 transition-colors duration-state-change"
                    >
                      {/* Patient */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-body-md text-light-on-surface">
                            {apt.patient?.firstName} {apt.patient?.fatherLastName || ''}
                          </span>
                          <span className="text-[11px] font-mono font-semibold text-medical-blue bg-sky-500/10 px-1.5 py-0.5 rounded">
                            {apt.appointmentNumber}
                          </span>
                        </div>
                        <div className="text-label-sm text-light-on-surface-variant flex items-center gap-1.5 mt-0.5">
                          <span>Rec: {apt.patient?.recordNumber || 'N/A'}</span>
                          {apt.patient?.phoneNumber && (
                            <span>
                              • {apt.patient?.phoneCountryCode || '+52'} {apt.patient.phoneNumber}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Doctor */}
                      <td className="px-4 py-3.5 text-body-sm font-medium text-light-on-surface">
                        Dr. {apt.doctor?.name || 'Assigned Doctor'}
                      </td>

                      {/* Scheduled */}
                      <td className="px-4 py-3.5">
                        <div className="text-body-sm font-semibold text-light-on-surface tabular-nums">
                          {dateFormatted}
                        </div>
                        <div className="text-label-sm text-light-on-surface-variant flex items-center gap-1 tabular-nums">
                          <AppIcon name="schedule" size="xs" />
                          <span>
                            {apt.startTime} - {apt.endTime} ({apt.durationMinutes}m)
                          </span>
                        </div>
                      </td>

                      {/* Actual Execution */}
                      <td className="px-4 py-3.5">
                        {apt.actualStartTime && apt.actualEndTime ? (
                          <>
                            <div className="text-body-sm font-semibold text-light-on-surface tabular-nums">
                              {formatDateOnly(apt.actualStartTime)}
                            </div>
                            <div className="text-label-sm text-light-on-surface-variant flex items-center gap-1 tabular-nums">
                              <AppIcon name="schedule" size="xs" />
                              <span>
                                {formatTimeOnly(apt.actualStartTime)} -{' '}
                                {formatTimeOnly(apt.actualEndTime)} (
                                {calculateActualDuration(apt.actualStartTime, apt.actualEndTime)}m)
                              </span>
                            </div>
                            {(apt.startedBy?.name || apt.endedBy?.name) && (
                              <div className="text-[11px] text-light-on-surface-variant mt-0.5 leading-tight">
                                {apt.startedBy?.name &&
                                apt.endedBy?.name &&
                                apt.startedBy.name === apt.endedBy.name ? (
                                  <span>
                                    {t('appointments.by', isSpanish ? 'Por' : 'By')}:{' '}
                                    {apt.startedBy.name}
                                  </span>
                                ) : (
                                  <span>
                                    {apt.startedBy?.name && (
                                      <span>
                                        {t('appointments.startedBy', isSpanish ? 'Inicio' : 'Start')}:{' '}
                                        {apt.startedBy.name}
                                      </span>
                                    )}
                                    {apt.startedBy?.name && apt.endedBy?.name && ' • '}
                                    {apt.endedBy?.name && (
                                      <span>
                                        {t('appointments.endedBy', isSpanish ? 'Fin' : 'End')}:{' '}
                                        {apt.endedBy.name}
                                      </span>
                                    )}
                                  </span>
                                )}
                              </div>
                            )}
                          </>
                        ) : apt.actualStartTime ? (
                          <>
                            <div className="text-body-sm font-semibold text-light-on-surface tabular-nums">
                              {formatDateOnly(apt.actualStartTime)}
                            </div>
                            <div className="text-label-sm text-amber-600 dark:text-amber-400 flex items-center gap-1 font-semibold tabular-nums">
                              <AppIcon name="schedule" size="xs" />
                              <span>
                                {formatTimeOnly(apt.actualStartTime)} -{' '}
                                {t(
                                  'appointments.inProgress',
                                  isSpanish ? 'En curso' : 'In Progress',
                                )}
                              </span>
                            </div>
                            {apt.startedBy?.name && (
                              <div className="text-[11px] text-light-on-surface-variant mt-0.5 leading-tight">
                                {t('appointments.startedBy', isSpanish ? 'Iniciada por' : 'Started by')}
                                : {apt.startedBy.name}
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="text-body-sm text-light-on-surface-variant">—</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5">
                        <StageBadge variant={st.variant} showDot size="sm">
                          {isSpanish ? st.labelEs : st.labelEn}
                        </StageBadge>
                      </td>

                      {/* Income Status */}
                      <td className="px-4 py-3.5">
                        {incInfo ? (
                          <div className="flex flex-col gap-0.5 items-start">
                            <StageBadge variant={incInfo.variant} size="sm">
                              {incInfo.label}
                            </StageBadge>
                            {incInfo.balDue > 0 && (
                              <span className="text-[11px] text-amber-600 dark:text-amber-400 font-bold pl-0.5 tabular-nums">
                                {isSpanish ? 'Pend:' : 'Due:'} $
                                {incInfo.balDue.toLocaleString('en-US', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-label-md text-light-on-surface-variant">
                            {isSpanish ? 'Sin cobro' : 'No income'}
                          </span>
                        )}
                      </td>

                      {/* Clinical Action */}
                      <td className="px-4 py-3.5 text-center">
                        {canAddOrUpdate && apt.status === 'SCHEDULED' && (
                          <div className="inline-flex items-center gap-1.5">
                            <Tooltip content={isSpanish ? 'Iniciar cita' : 'Start appointment'}>
                              <button
                                type="button"
                                onClick={() => handleAttemptStartAppointment(apt)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[32px] rounded-lg text-label-sm font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/20 cursor-pointer transition-colors"
                                aria-label={isSpanish ? 'Iniciar cita' : 'Start appointment'}
                              >
                                <AppIcon name="play_arrow" size="xs" filled />
                                <span>{isSpanish ? 'Iniciar' : 'Start'}</span>
                              </button>
                            </Tooltip>
                            <Tooltip content={isSpanish ? 'Cancelar cita' : 'Cancel appointment'}>
                              <button
                                type="button"
                                onClick={() => handlePromptCancel(apt)}
                                className="inline-flex items-center gap-1 px-2 py-1.5 min-h-[32px] rounded-lg text-label-sm font-medium bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25 hover:bg-rose-500/20 cursor-pointer transition-colors"
                                aria-label={isSpanish ? 'Cancelar cita' : 'Cancel appointment'}
                              >
                                <AppIcon name="cancel" size="xs" />
                                <span>{isSpanish ? 'Cancelar' : 'Cancel'}</span>
                              </button>
                            </Tooltip>
                          </div>
                        )}

                        {canAddOrUpdate && apt.status === 'IN_PROGRESS' && (
                          <Tooltip content={isSpanish ? 'Finalizar cita' : 'End appointment'}>
                            <button
                              type="button"
                              onClick={() => setEndingAppointment(apt)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[32px] rounded-lg text-label-sm font-semibold bg-violet-600 text-white border border-violet-600 hover:bg-violet-700 shadow-xs cursor-pointer transition-colors"
                              aria-label={isSpanish ? 'Finalizar cita' : 'End appointment'}
                            >
                              <AppIcon name="check_circle" size="xs" />
                              <span>{isSpanish ? 'Finalizar' : 'End'}</span>
                            </button>
                          </Tooltip>
                        )}

                        {(apt.status === 'COMPLETED' || apt.status === 'CANCELLED') && (
                          <span className="text-label-md text-light-on-surface-variant">—</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {/* Variance Flag */}
                          {(() => {
                            const expectedAmt = Number(apt.expectedAmount || 0);
                            const paidAmt = Number(
                              apt.incomeRecord?.totalPaid ?? apt.incomeRecord?.totalServices ?? 0,
                            );
                            const hasDifference = Math.abs(expectedAmt - paidAmt) > 0.01;
                            const isFlagActive = apt.status === 'COMPLETED' && hasDifference;

                            if (isFlagActive) {
                              const diffVal = paidAmt - expectedAmt;
                              const tooltipText = isSpanish
                                ? `Variación en monto: Inicial $${expectedAmt.toFixed(2)} vs Pagado $${paidAmt.toFixed(2)} (${diffVal >= 0 ? '+' : ''}$${diffVal.toFixed(2)})`
                                : `Amount variance: Expected $${expectedAmt.toFixed(2)} vs Paid $${paidAmt.toFixed(2)} (${diffVal >= 0 ? '+' : ''}$${diffVal.toFixed(2)})`;

                              return (
                                <Tooltip content={tooltipText}>
                                  <span
                                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/35 cursor-help shrink-0"
                                    aria-label={tooltipText}
                                  >
                                    <AppIcon name="flag" size="xs" filled />
                                  </span>
                                </Tooltip>
                              );
                            }

                            const unavailableTooltip =
                              apt.status === 'SCHEDULED'
                                ? t(
                                    'appointments.flagUnavailableScheduled',
                                    'Amount variance flag is unavailable until the appointment is completed.',
                                  )
                                : apt.status === 'IN_PROGRESS'
                                  ? t(
                                      'appointments.flagUnavailableInProgress',
                                      'Amount variance flag will be evaluated after the appointment is ended (Completed).',
                                    )
                                  : apt.status === 'CANCELLED'
                                    ? t(
                                        'appointments.flagUnavailableCancelled',
                                        'Amount variance flag is unavailable for cancelled appointments.',
                                      )
                                    : t(
                                        'appointments.flagNoVariance',
                                        'No amount variance — paid amount matches the expected amount ({{amount}}).',
                                        { amount: `$${expectedAmt.toFixed(2)}` },
                                      );

                            return (
                              <Tooltip content={unavailableTooltip}>
                                <span
                                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-light-surface-container-low text-light-on-surface-variant border border-hairline-border opacity-40 cursor-not-allowed shrink-0"
                                  aria-label={unavailableTooltip}
                                >
                                  <AppIcon name="flag" size="xs" />
                                </span>
                              </Tooltip>
                            );
                          })()}

                          {/* Income Page Action */}
                          {(canAddOrUpdate || isClinicDoctor) &&
                            (() => {
                              const isInProgress = apt.status === 'IN_PROGRESS';
                              const isCompleted = apt.status === 'COMPLETED';
                              const isIncomeAvailable = isClinicDoctor
                                ? isInProgress || (isCompleted && canIncomeFeature)
                                : isInProgress || isCompleted;

                              if (isIncomeAvailable) {
                                const actionTitle = isClinicDoctor
                                  ? isInProgress
                                    ? t(
                                        'clinicAppointments.manageServicesInventoryTooltip',
                                        'Manage Services & Inventory',
                                      )
                                    : t(
                                        'clinicAppointments.viewIncomeTooltip',
                                        'View Appointment Income',
                                      )
                                  : isSpanish
                                    ? 'Ingresos y Facturación'
                                    : 'Income & Billing';

                                return (
                                  <Tooltip content={actionTitle}>
                                    <button
                                      type="button"
                                      onClick={() => navigate(`/clinic/appointments/${apt.id}/income`)}
                                      className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 hover:bg-emerald-500/20 cursor-pointer transition-colors"
                                      aria-label={actionTitle}
                                    >
                                      <AppIcon
                                        name={
                                          isClinicDoctor && isInProgress
                                            ? 'medical_services'
                                            : isClinicDoctor
                                              ? 'receipt_long'
                                              : 'attach_money'
                                        }
                                        size="xs"
                                      />
                                    </button>
                                  </Tooltip>
                                );
                              }

                              const incomeUnavailableTooltip =
                                apt.status === 'CANCELLED'
                                  ? t(
                                      'appointments.incomeUnavailableCancelled',
                                      'Income & Billing is unavailable for cancelled appointments.',
                                    )
                                  : t(
                                      'appointments.incomeUnavailableScheduled',
                                      'Income & Billing is unavailable until the appointment is started.',
                                    );

                              return (
                                <Tooltip content={incomeUnavailableTooltip}>
                                  <span className="inline-flex cursor-not-allowed">
                                    <button
                                      type="button"
                                      disabled
                                      className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-light-on-surface-variant bg-light-surface-container-low border border-hairline-border opacity-40 pointer-events-none"
                                      aria-label={incomeUnavailableTooltip}
                                    >
                                      <AppIcon
                                        name={isClinicDoctor ? 'medical_services' : 'attach_money'}
                                        size="xs"
                                      />
                                    </button>
                                  </span>
                                </Tooltip>
                              );
                            })()}

                          {/* View Details */}
                          <Tooltip content={isSpanish ? 'Ver detalles' : 'View details'}>
                            <ActionWellButton
                              variant="blue"
                              icon={<AppIcon name="visibility" size="xs" />}
                              label={isSpanish ? 'Ver detalles' : 'View details'}
                              onClick={() => setViewingAppointment(apt)}
                            />
                          </Tooltip>

                          {/* Edit */}
                          {canAddOrUpdate &&
                            (apt.status === 'COMPLETED' ? (
                              <Tooltip
                                content={t(
                                  'appointments.editDisabledCompleted',
                                  'Completed appointments cannot be edited. Only remaining balance collection is permitted.',
                                )}
                              >
                                <span className="inline-flex cursor-not-allowed">
                                  <ActionWellButton
                                    variant="slate"
                                    disabled
                                    icon={<AppIcon name="edit" size="xs" />}
                                    label={t(
                                      'appointments.editDisabledCompleted',
                                      'Completed appointments cannot be edited. Only remaining balance collection is permitted.',
                                    )}
                                    className="opacity-40 pointer-events-none"
                                  />
                                </span>
                              </Tooltip>
                            ) : (
                              <Tooltip content={isSpanish ? 'Editar cita' : 'Edit appointment'}>
                                <ActionWellButton
                                  variant="amber"
                                  icon={<AppIcon name="edit" size="xs" />}
                                  label={isSpanish ? 'Editar cita' : 'Edit appointment'}
                                  onClick={() => openEditModal(apt)}
                                />
                              </Tooltip>
                            ))}

                          {/* Delete */}
                          {canDelete && (
                            <Tooltip content={isSpanish ? 'Eliminar cita' : 'Delete appointment'}>
                              <ActionWellButton
                                variant="rose"
                                icon={<AppIcon name="delete" size="xs" />}
                                label={isSpanish ? 'Eliminar cita' : 'Delete appointment'}
                                onClick={() => setDeletingAppointment(apt)}
                              />
                            </Tooltip>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </DataTableShell>
      )}

      {/* VIEW MODE 2: INTERACTIVE CALENDAR */}
      {viewMode === 'calendar' && (
        <BentoCard padding="md" className="overflow-x-auto bento-thin-scroll">
          {/* Doctor Color Legend (Hidden for single-doctor view) */}
          {!isClinicDoctor && doctors.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap px-3.5 py-2.5 bg-light-surface-container-low rounded-xl border border-hairline-border mb-4">
              <span className="text-label-sm font-semibold text-light-on-surface-variant">
                {isSpanish ? 'Doctores de Clínica:' : 'Attending Doctors:'}
              </span>
              {doctors.map((d) => (
                <div
                  key={d.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-surface border border-hairline-border text-label-sm font-medium text-light-on-surface"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: d.colorCode || '#0EA5E9' }}
                  />
                  <span>Dr. {d.name}</span>
                </div>
              ))}
            </div>
          )}

          {/* Week View */}
          {calendarSubMode === 'week' && (
            <div className="min-w-[760px]">
              <div className="grid grid-cols-[70px_repeat(7,1fr)] border-b border-hairline-border pb-2">
                <div className="text-[11px] text-light-on-surface-variant font-semibold">
                  {isSpanish ? 'HORA' : 'TIME'}
                </div>
                {weekDays.map((wd) => (
                  <div
                    key={wd.dateString}
                    className={`text-center p-1 rounded-md ${
                      wd.isToday ? 'bg-sky-500/10' : ''
                    }`}
                  >
                    <div className="text-[11.5px] text-light-on-surface-variant font-medium">
                      {wd.dayName}
                    </div>
                    <div
                      className={`text-body-md font-bold ${
                        wd.isToday ? 'text-medical-blue' : 'text-light-on-surface'
                      }`}
                    >
                      {wd.dayNum}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-col">
                {timelineHours.map((hour) => (
                  <div
                    key={hour}
                    className="grid grid-cols-[70px_repeat(7,1fr)] min-h-[62px] border-b border-hairline-border/70"
                  >
                    <div className="text-[11px] text-light-on-surface-variant pt-1.5 font-medium tabular-nums">
                      {hour}
                    </div>

                    {weekDays.map((wd) => {
                      const hourPrefix = hour.substring(0, 2);
                      const matchingApts = calendarAppointments.filter((apt) => {
                        const aptDate = apt.date ? apt.date.substring(0, 10) : '';
                        return aptDate === wd.dateString && apt.startTime.startsWith(hourPrefix);
                      });

                      const isLunch = hour === '13:00';

                      return (
                        <div
                          key={wd.dateString}
                          onClick={() => {
                            if (canAddOrUpdate && matchingApts.length === 0) {
                              openCreateModal(wd.dateString, hour);
                            }
                          }}
                          className={`border-l border-hairline-border/60 p-1 relative transition-colors ${
                            isLunch ? 'bg-light-surface-container-low/60' : ''
                          } ${
                            canAddOrUpdate && matchingApts.length === 0
                              ? 'cursor-pointer hover:bg-sky-500/[0.04]'
                              : ''
                          }`}
                        >
                          {isLunch && matchingApts.length === 0 && (
                            <div className="text-[10px] text-light-on-surface-variant text-center pt-1 opacity-60 flex items-center justify-center gap-0.5">
                              <AppIcon name="coffee" size="xs" />
                              <span>{isSpanish ? 'Almuerzo' : 'Lunch'}</span>
                            </div>
                          )}

                          {matchingApts.map((apt) => {
                            const st = STATUS_CONFIG[apt.status] || STATUS_CONFIG.SCHEDULED;
                            const docColor = apt.doctor?.colorCode || st.accentHex;
                            return (
                              <div
                                key={apt.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setViewingAppointment(apt);
                                }}
                                style={{ borderLeft: `4px solid ${docColor}` }}
                                className={`px-1.5 py-1 rounded border text-[11px] mb-1 cursor-pointer overflow-hidden ${st.tintClass}`}
                              >
                                <div className="font-semibold truncate">
                                  {apt.startTime} {apt.patient?.firstName}
                                </div>
                                <div className="text-[10px] text-light-on-surface-variant whitespace-nowrap flex items-center gap-1">
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ backgroundColor: docColor }}
                                  />
                                  <span className="truncate">
                                    Dr. {apt.doctor?.name?.split(' ')[0]}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Day View */}
          {calendarSubMode === 'day' && (
            <div className="max-w-[900px] mx-auto w-full flex flex-col gap-2">
              {timelineHours.map((hour) => {
                const hourPrefix = hour.substring(0, 2);
                const currStr = currentDate.toISOString().split('T')[0];
                const matchingApts = calendarAppointments.filter((apt) => {
                  const aptDate = apt.date ? apt.date.substring(0, 10) : '';
                  return aptDate === currStr && apt.startTime.startsWith(hourPrefix);
                });
                const isLunch = hour === '13:00';

                return (
                  <div
                    key={hour}
                    className="grid grid-cols-[72px_1fr] border-b border-hairline-border pb-2.5 min-h-[60px] gap-3"
                  >
                    <div className="text-body-sm font-semibold text-light-on-surface-variant pt-1 tabular-nums">
                      {hour}
                    </div>

                    <div
                      onClick={() => {
                        if (canAddOrUpdate && matchingApts.length === 0) {
                          openCreateModal(currStr, hour);
                        }
                      }}
                      className={`rounded-lg border border-dashed border-hairline-border px-3 py-1.5 ${
                        isLunch
                          ? 'bg-light-surface-container-low'
                          : 'bg-light-surface-container-low/40'
                      } ${
                        canAddOrUpdate && matchingApts.length === 0
                          ? 'cursor-pointer hover:bg-sky-500/[0.04]'
                          : ''
                      }`}
                    >
                      {matchingApts.length === 0 ? (
                        <div className="text-label-md text-light-on-surface-variant italic pt-1">
                          {isLunch
                            ? isSpanish
                              ? 'Pausa de Almuerzo'
                              : 'Lunch Break'
                            : canAddOrUpdate
                              ? isSpanish
                                ? '+ Clic para agendar cita'
                                : '+ Click slot to schedule'
                              : isSpanish
                                ? 'Disponible'
                                : 'Available'}
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {matchingApts.map((apt) => {
                            const st = STATUS_CONFIG[apt.status] || STATUS_CONFIG.SCHEDULED;
                            const docColor = apt.doctor?.colorCode || st.accentHex;
                            return (
                              <div
                                key={apt.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setViewingAppointment(apt);
                                }}
                                style={{ borderLeft: `4px solid ${docColor}` }}
                                className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border cursor-pointer ${st.tintClass}`}
                              >
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-body-sm text-light-on-surface">
                                    {apt.patient?.firstName} {apt.patient?.fatherLastName || ''}
                                  </span>
                                  <span
                                    className="inline-flex items-center gap-1.5 text-label-sm text-light-on-surface px-2 py-0.5 rounded-full border"
                                    style={{
                                      backgroundColor: `${docColor}18`,
                                      borderColor: `${docColor}35`,
                                    }}
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full"
                                      style={{ backgroundColor: docColor }}
                                    />
                                    <span>Dr. {apt.doctor?.name}</span>
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="text-label-md font-bold tabular-nums">
                                    {apt.startTime} - {apt.endTime}
                                  </span>
                                  <StageBadge variant={st.variant} size="sm">
                                    {isSpanish ? st.labelEs : st.labelEn}
                                  </StageBadge>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Month View */}
          {calendarSubMode === 'month' && (
            <div className="min-w-[640px]">
              <div className="grid grid-cols-7 border-b border-hairline-border pb-2 text-center font-semibold text-label-md text-light-on-surface-variant">
                <div>{isSpanish ? 'Lunes' : 'Monday'}</div>
                <div>{isSpanish ? 'Martes' : 'Tuesday'}</div>
                <div>{isSpanish ? 'Miércoles' : 'Wednesday'}</div>
                <div>{isSpanish ? 'Jueves' : 'Thursday'}</div>
                <div>{isSpanish ? 'Viernes' : 'Friday'}</div>
                <div>{isSpanish ? 'Sábado' : 'Saturday'}</div>
                <div>{isSpanish ? 'Domingo' : 'Sunday'}</div>
              </div>

              <div className="grid grid-cols-7 border-l border-t border-hairline-border">
                {Array.from({ length: 35 }).map((_, idx) => {
                  const firstDayOfMonth = new Date(
                    currentDate.getFullYear(),
                    currentDate.getMonth(),
                    1,
                  );
                  const startingDay =
                    firstDayOfMonth.getDay() === 0 ? 6 : firstDayOfMonth.getDay() - 1;
                  const dayDate = new Date(
                    currentDate.getFullYear(),
                    currentDate.getMonth(),
                    idx - startingDay + 1,
                  );
                  const isCurrentMonth = dayDate.getMonth() === currentDate.getMonth();
                  const dStr = dayDate.toISOString().split('T')[0];
                  const isToday = dStr === getTodayString();

                  const dayApts = calendarAppointments.filter((apt) => {
                    const aptDate = apt.date ? apt.date.substring(0, 10) : '';
                    return aptDate === dStr;
                  });

                  return (
                    <div
                      key={idx}
                      onClick={() => {
                        if (canAddOrUpdate) {
                          openCreateModal(dStr, '09:00');
                        }
                      }}
                      className={`min-h-[92px] p-1.5 border-r border-b border-hairline-border flex flex-col gap-1 ${
                        isToday
                          ? 'bg-sky-500/[0.08]'
                          : isCurrentMonth
                            ? ''
                            : 'bg-light-surface-container-low/60 opacity-45'
                      } ${canAddOrUpdate ? 'cursor-pointer hover:bg-sky-500/[0.04]' : ''}`}
                    >
                      <div
                        className={`text-label-md text-right tabular-nums ${
                          isToday ? 'font-bold text-medical-blue' : 'font-medium text-light-on-surface'
                        }`}
                      >
                        {dayDate.getDate()}
                      </div>

                      {dayApts.slice(0, 3).map((apt) => {
                        const st = STATUS_CONFIG[apt.status] || STATUS_CONFIG.SCHEDULED;
                        const docColor = apt.doctor?.colorCode || st.accentHex;
                        return (
                          <div
                            key={apt.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewingAppointment(apt);
                            }}
                            style={{ borderLeft: `2px solid ${docColor}` }}
                            className={`text-[10.5px] px-1.5 py-0.5 rounded font-semibold truncate cursor-pointer flex items-center gap-1 ${st.tintClass}`}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: docColor }}
                            />
                            <span className="truncate">
                              {apt.startTime} {apt.patient?.firstName}
                            </span>
                          </div>
                        );
                      })}

                      {dayApts.length > 3 && (
                        <div className="text-[10px] text-light-on-surface-variant text-center font-medium">
                          +{dayApts.length - 3} {isSpanish ? 'más' : 'more'}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </BentoCard>
      )}

      {/* MODAL 1: ADD / EDIT APPOINTMENT */}
      <ModalShell
        isOpen={isFormModalOpen && canAddOrUpdate}
        onClose={() => !isSubmitting && setIsFormModalOpen(false)}
        title={
          formMode === 'create'
            ? isSpanish
              ? 'Nueva Cita Médica'
              : 'Schedule New Appointment'
            : isSpanish
              ? 'Editar Cita'
              : 'Edit Appointment'
        }
        subtitle={
          isSpanish
            ? 'Completa los detalles de la cita a la izquierda y selecciona un horario a la derecha.'
            : 'Fill in appointment details on the left and select an available time slot on the right.'
        }
        icon={<AppIcon name="event_available" size="md" />}
        iconVariant="blue"
        size="4xl"
        zIndex={1060}
        disableClose={isSubmitting}
        bodyClassName="!p-0 !overflow-hidden flex flex-col"
      >
        {/* Mobile Switcher (< md) */}
        <div className="md:hidden px-3 py-2 border-b border-hairline-border bg-light-surface-container-low shrink-0">
          <SegmentedTabs<'form' | 'slots'>
            fullWidth
            value={activeApptMobileTab}
            onChange={setActiveApptMobileTab}
            items={[
              {
                key: 'form',
                label: isSpanish ? 'Detalles y Notas' : 'Details & Notes',
                icon: <AppIcon name="description" size="sm" />,
              },
              {
                key: 'slots',
                label: isSpanish ? 'Horarios Disponibles' : 'Available Slots',
                icon: <AppIcon name="schedule" size="sm" />,
                count:
                  availableSlots.filter((s) => s.available).length > 0
                    ? availableSlots.filter((s) => s.available).length
                    : undefined,
                countVariant: 'emerald',
              },
            ]}
          />
        </div>

        {/* Split Content Area */}
        <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden">
          {/* Left Pane: Form */}
          <form
            onSubmit={handleFormSubmit}
            className={`${
              activeApptMobileTab === 'form' ? 'flex' : 'hidden md:flex'
            } w-full md:w-[52%] md:border-r border-hairline-border flex-col min-h-0 bg-light-surface justify-between`}
          >
            <div className="p-4 sm:p-6 flex flex-col gap-3.5 overflow-y-auto bento-thin-scroll flex-1">
              {/* Patient Selector + New Patient */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-label-md font-semibold text-light-on-surface">
                    {isSpanish ? 'Paciente *' : 'Patient *'}
                  </label>
                  {canAddOrUpdate && (
                    <button
                      type="button"
                      onClick={() => setIsQuickPatientModalOpen(true)}
                      className="inline-flex items-center gap-1 border-0 bg-transparent text-medical-blue text-label-sm font-semibold cursor-pointer px-1.5 py-0.5 rounded hover:bg-sky-500/10"
                    >
                      <AppIcon name="add" size="xs" />
                      <span>{isSpanish ? 'Nuevo Paciente' : 'New Patient'}</span>
                    </button>
                  )}
                </div>
                <SearchableSelect
                  options={patientOptions}
                  value={formData.patientId}
                  onChange={(val) => setFormData({ ...formData, patientId: val })}
                  placeholder={isSpanish ? '-- Selecciona un paciente --' : '-- Select Patient --'}
                  searchPlaceholder={
                    isSpanish
                      ? 'Buscar por nombre o expediente...'
                      : 'Search by patient name or record #...'
                  }
                  icon={<AppIcon name="person" size="xs" />}
                />
              </div>

              {/* Doctor Selector */}
              <div>
                <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                  {isSpanish ? 'Doctor *' : 'Doctor *'}
                </label>
                <SearchableSelect
                  options={doctorFormOptions}
                  value={formData.doctorId}
                  onChange={(val) => {
                    setFormData({
                      ...formData,
                      doctorId: val,
                      startTime: '',
                      endTime: '',
                      serviceIds: [],
                      expectedAmount: 0,
                    });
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
                  placeholder={isSpanish ? '-- Selecciona un doctor --' : '-- Select Doctor --'}
                  searchPlaceholder={isSpanish ? 'Buscar doctor...' : 'Search doctor...'}
                  icon={<AppIcon name="stethoscope" size="xs" />}
                />
              </div>

              {isSlotLocked && (
                <AlertBanner
                  variant="warning"
                  message={
                    isSpanish
                      ? 'Esta cita ya ha comenzado. La fecha y el horario están bloqueados y no se pueden modificar.'
                      : 'This appointment has already started. The date and time slot are locked and cannot be changed.'
                  }
                />
              )}

              {/* Date & Duration Row */}
              <div
                className={`grid gap-3 ${isSlotLocked ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}
              >
                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                    {isSpanish ? 'Fecha *' : 'Date *'}
                    {isSlotLocked && (
                      <span className="ml-1.5 text-label-sm text-amber-600 dark:text-amber-400">
                        ({isSpanish ? 'Bloqueada' : 'Locked'})
                      </span>
                    )}
                  </label>
                  <input
                    type="date"
                    className="ui-input !min-h-[40px]"
                    min={getTodayString()}
                    value={formData.date}
                    disabled={isSlotLocked}
                    onChange={(e) => {
                      const newDate = e.target.value;
                      if (newDate && newDate < getTodayString()) return;
                      setFormData({ ...formData, date: newDate, startTime: '', endTime: '' });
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

                {!isSlotLocked && (
                  <div>
                    <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                      {isSpanish ? 'Duración *' : 'Duration *'}
                    </label>
                    <SearchableSelect
                      options={durationOptions}
                      value={String(formData.durationMinutes || 30)}
                      onChange={(val) => handleDurationChange(Number(val))}
                      placeholder={isSpanish ? 'Seleccionar duración...' : 'Select duration...'}
                      icon={<AppIcon name="schedule" size="xs" />}
                    />
                  </div>
                )}
              </div>

              {/* Services Multi-Select */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-label-md font-semibold text-light-on-surface">
                    {isSpanish ? 'Servicios' : 'Services'}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-label-sm text-light-on-surface-variant">
                      {isSpanish ? 'Total Estimado:' : 'Total Amount:'}
                    </span>
                    <StageBadge variant="emerald" size="sm" mono>
                      $
                      {Number(formData.expectedAmount || 0).toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </StageBadge>
                  </div>
                </div>

                {!formData.doctorId ? (
                  <div className="p-3 rounded-xl bg-light-surface-container-low border border-dashed border-hairline-border text-light-on-surface-variant text-body-sm flex items-center gap-2">
                    <AppIcon name="info" size="sm" className="text-medical-blue shrink-0" />
                    <span>
                      {isSpanish
                        ? 'Selecciona un doctor para cargar los servicios disponibles.'
                        : 'Select a doctor to view available services.'}
                    </span>
                  </div>
                ) : loadingDoctorServices ? (
                  <div className="p-3 text-body-sm text-light-on-surface-variant flex items-center gap-2">
                    <AppIcon name="progress_activity" size="xs" className="animate-spin" />
                    <span>{isSpanish ? 'Cargando servicios...' : 'Loading services...'}</span>
                  </div>
                ) : doctorServices.length === 0 ? (
                  <AlertBanner
                    variant="warning"
                    message={
                      isSpanish
                        ? 'No hay servicios activos registrados para este doctor o clínica.'
                        : 'No active services found for this doctor or clinic.'
                    }
                  />
                ) : (
                  <div className="border border-hairline-border rounded-xl bg-light-surface-container-low max-h-[160px] overflow-y-auto bento-thin-scroll p-1.5 flex flex-col gap-1">
                    {doctorServices.map((svc) => {
                      const isSelected = formData.serviceIds.includes(svc.id);
                      const priceNum = Number(svc.price);
                      return (
                        <label
                          key={svc.id}
                          className={`flex items-center justify-between min-h-[38px] px-2.5 py-1.5 rounded-lg border cursor-pointer select-none transition-colors ${
                            isSelected
                              ? 'bg-violet-500/10 border-violet-500/30'
                              : 'border-transparent hover:bg-light-surface'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              className="ui-checkbox"
                              checked={isSelected}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                const newIds = checked
                                  ? [...formData.serviceIds, svc.id]
                                  : formData.serviceIds.filter((id) => id !== svc.id);
                                const newTotal = doctorServices
                                  .filter((s) => newIds.includes(s.id))
                                  .reduce((acc, s) => acc + Number(s.price), 0);

                                setFormData({
                                  ...formData,
                                  serviceIds: newIds,
                                  expectedAmount: newTotal,
                                });
                              }}
                            />
                            <span
                              className={`text-body-sm ${
                                isSelected ? 'font-semibold' : ''
                              } text-light-on-surface`}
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
                            $
                            {priceNum.toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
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
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {isSpanish ? 'Hora de Inicio *' : 'Start Time *'}
                    {!isSlotLocked && (
                      <span className="ml-1.5 text-[11px] font-normal text-light-on-surface-variant">
                        ({isSpanish ? 'Seleccionar a la derecha' : 'Select on right'})
                      </span>
                    )}
                  </label>
                  <input
                    type="time"
                    className={`ui-input !min-h-[40px] !bg-light-surface-container-low ${
                      formData.startTime ? '!border-medical-blue' : ''
                    }`}
                    value={formData.startTime}
                    readOnly
                    tabIndex={-1}
                    required
                  />
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                    {isSpanish ? 'Hora de Fin *' : 'End Time *'}
                    {!isSlotLocked && (
                      <span className="ml-1.5 text-[11px] font-normal text-light-on-surface-variant">
                        ({isSpanish ? 'Calculada auto' : 'Auto computed'})
                      </span>
                    )}
                  </label>
                  <input
                    type="time"
                    className={`ui-input !min-h-[40px] !bg-light-surface-container-low ${
                      formData.endTime ? '!border-medical-blue' : ''
                    }`}
                    value={formData.endTime}
                    readOnly
                    tabIndex={-1}
                    required
                  />
                </div>
              </div>

              {/* Mobile helper prompt if slot not selected yet */}
              {!formData.startTime && !isSlotLocked && (
                <div
                  onClick={() => setActiveApptMobileTab('slots')}
                  className="md:hidden px-3 py-2.5 rounded-lg bg-teal-500/10 border border-teal-500/30 flex items-center justify-between cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-teal-700 dark:text-teal-300 text-label-md font-semibold">
                    <AppIcon name="schedule" size="sm" />
                    <span>
                      {isSpanish
                        ? 'Elige un horario disponible en la pestaña Horarios'
                        : 'Choose an available slot in the Slots tab'}
                    </span>
                  </div>
                  <AppIcon name="arrow_forward" size="sm" className="text-teal-600" />
                </div>
              )}

              {/* Type & Internal Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                    {isSpanish ? 'Tipo de Cita' : 'Appointment Type'}
                  </label>
                  <SearchableSelect
                    options={typeOptions}
                    value={formData.type}
                    onChange={(val) => setFormData({ ...formData, type: val })}
                    placeholder={isSpanish ? 'Seleccionar tipo...' : 'Select type...'}
                    icon={<AppIcon name="description" size="xs" />}
                  />
                </div>

                <div>
                  <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                    {isSpanish ? 'Notas Internas' : 'Internal Notes'}
                  </label>
                  <textarea
                    rows={1}
                    className="ui-textarea !min-h-[40px] resize-none"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder={isSpanish ? 'Comentarios adicionales...' : 'Additional notes...'}
                  />
                </div>
              </div>
            </div>

            {/* Sticky Footer */}
            <div className="px-4 sm:px-6 py-3.5 border-t border-hairline-border bg-light-surface-container-low flex justify-end items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsFormModalOpen(false)}
                className="ui-btn-secondary !min-h-[40px]"
                disabled={isSubmitting}
              >
                {isSpanish ? 'Cancelar' : 'Cancel'}
              </button>
              <button type="submit" className="ui-btn-primary !min-h-[40px]" disabled={isSubmitting}>
                {isSubmitting
                  ? isSpanish
                    ? 'Guardando...'
                    : 'Saving...'
                  : formMode === 'create'
                    ? isSpanish
                      ? 'Programar Cita'
                      : 'Schedule Appointment'
                    : isSpanish
                      ? 'Guardar Cambios'
                      : 'Save Changes'}
              </button>
            </div>
          </form>

          {/* Right Pane: Available Slots Picker */}
          <div
            className={`${
              activeApptMobileTab === 'slots' ? 'flex' : 'hidden md:flex'
            } w-full md:w-[48%] bg-light-surface-container-low flex-col min-h-0 overflow-hidden`}
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-hairline-border bg-light-surface flex flex-col gap-2 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AppIcon name="schedule" size="sm" className="text-medical-blue" />
                  <span className="text-body-md font-bold text-light-on-surface">
                    {isSpanish
                      ? `Horarios Disponibles (${formData.durationMinutes || 30} min)`
                      : `Available Slots (${formData.durationMinutes || 30} min)`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {availableSlots.length > 0 && (
                    <StageBadge variant="emerald" size="sm">
                      {availableSlots.filter((s) => s.available).length}{' '}
                      {isSpanish ? 'libres' : 'free'}
                    </StageBadge>
                  )}
                  {availableSlots.some((s) => !s.available) && (
                    <span className="flex items-center gap-1 text-label-sm text-rose-600 font-semibold">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                      <span>{isSpanish ? 'Ocupado' : 'Booked'}</span>
                    </span>
                  )}
                </div>
              </div>

              {formData.startTime && (
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-teal-500/10 border border-teal-500/25">
                  <div className="flex items-center gap-1.5 text-label-md font-semibold text-teal-700 dark:text-teal-300">
                    <AppIcon name="event_available" size="xs" />
                    <span>
                      {isSpanish ? 'Horario Seleccionado:' : 'Selected Slot:'}{' '}
                      <strong className="tabular-nums">
                        {formData.startTime} – {formData.endTime}
                      </strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveApptMobileTab('form')}
                    className="md:hidden border-0 bg-transparent text-label-sm font-bold text-teal-700 dark:text-teal-300 underline cursor-pointer p-0"
                  >
                    {isSpanish ? 'Volver →' : 'Back →'}
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto bento-thin-scroll p-4 sm:p-5 flex flex-col gap-3">
              {isSlotLocked ? (
                <BentoCard padding="md" className="text-center">
                  <div className="flex flex-col items-center gap-2.5">
                    <div className="w-11 h-11 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center">
                      <AppIcon name="lock" size="md" />
                    </div>
                    <h4 className="text-body-md font-bold m-0 text-amber-700 dark:text-amber-300">
                      {isSpanish ? 'Horario Bloqueado' : 'Locked Slot'}
                    </h4>
                    <p className="text-body-sm text-light-on-surface-variant m-0 max-w-[280px]">
                      {isSpanish
                        ? 'Esta cita ya ha comenzado. El horario seleccionado está fijado y no puede modificarse.'
                        : 'This appointment has already started. The scheduled slot is fixed and cannot be changed.'}
                    </p>
                    <StageBadge variant="slate" size="md" mono>
                      {formData.startTime} – {formData.endTime} ({formData.durationMinutes} min)
                    </StageBadge>
                  </div>
                </BentoCard>
              ) : !formData.doctorId ? (
                <EmptyState
                  icon={<AppIcon name="person" size="lg" />}
                  title={isSpanish ? 'Selecciona Doctor y Fecha' : 'Select Doctor & Date'}
                  description={
                    isSpanish
                      ? 'Elige un doctor y una fecha en el panel izquierdo para consultar los horarios disponibles.'
                      : 'Choose a doctor and date on the left pane to check live slot availability.'
                  }
                />
              ) : loadingSlots ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-light-on-surface-variant">
                  <AppIcon
                    name="progress_activity"
                    size="lg"
                    className="animate-spin text-medical-blue"
                  />
                  <span className="text-body-sm font-medium">
                    {isSpanish ? 'Consultando disponibilidad...' : 'Checking doctor schedule...'}
                  </span>
                </div>
              ) : availableSlots.length === 0 ? (
                <BentoCard padding="md">
                  <div className="flex flex-col gap-3.5">
                    <AlertBanner
                      variant="warning"
                      title={isSpanish ? 'No Hay Turnos Disponibles' : 'No Available Slots'}
                      message={
                        isSpanish
                          ? 'El doctor no tiene disponibilidad en esta fecha o todos los horarios están ocupados. Puedes seleccionar un horario manualmente abajo:'
                          : 'The doctor has no open slots on this date. You may specify a manual time below:'
                      }
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-label-sm font-semibold text-light-on-surface mb-1">
                          {isSpanish ? 'Hora Inicio' : 'Manual Start'}
                        </label>
                        <input
                          type="time"
                          className="ui-input !min-h-[40px]"
                          value={formData.startTime}
                          onChange={(e) => {
                            const st = e.target.value;
                            const dur = formData.durationMinutes || 30;
                            const computedEnd = st ? calculateEndTimeString(st, dur) : '';
                            setFormData({ ...formData, startTime: st, endTime: computedEnd });
                          }}
                        />
                      </div>
                      <div>
                        <label className="block text-label-sm font-semibold text-light-on-surface mb-1">
                          {isSpanish ? 'Hora Fin' : 'Manual End'}
                        </label>
                        <input
                          type="time"
                          className="ui-input !min-h-[40px]"
                          value={formData.endTime}
                          onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                </BentoCard>
              ) : (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(126px,1fr))] gap-2">
                  {availableSlots.map((slot) => {
                    const isSelected = formData.startTime === slot.startTime;
                    const isBooked = !slot.available;
                    const label = `${slot.startTime} – ${slot.endTime}`;

                    if (isBooked) {
                      return (
                        <div
                          key={slot.startTime}
                          title={isSpanish ? 'Horario ya ocupado' : 'Slot already booked'}
                          className="min-h-[40px] flex items-center justify-center gap-1.5 px-2.5 rounded-lg border border-hairline-border bg-rose-500/[0.04] text-light-on-surface-variant text-label-sm opacity-50 cursor-not-allowed select-none tabular-nums"
                        >
                          <AppIcon name="lock" size="xs" />
                          <span>{label}</span>
                        </div>
                      );
                    }

                    return (
                      <button
                        key={slot.startTime}
                        type="button"
                        onClick={() => handleSelectSlot(slot)}
                        className={`min-h-[40px] flex items-center justify-center gap-1.5 px-2.5 rounded-lg border text-label-sm font-semibold cursor-pointer transition-colors tabular-nums ${
                          isSelected
                            ? 'border-medical-blue bg-medical-blue text-white font-bold shadow-xs'
                            : 'border-medical-blue/35 bg-light-surface text-medical-blue hover:bg-sky-500/10 hover:border-medical-blue'
                        }`}
                      >
                        {isSelected && <AppIcon name="check" size="xs" />}
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </ModalShell>

      {/* MODAL 2: VIEW DETAILS MODAL */}
      <ModalShell
        isOpen={Boolean(viewingAppointment)}
        onClose={() => setViewingAppointment(null)}
        title={viewingAppointment ? `#${viewingAppointment.appointmentNumber}` : ''}
        subtitle={
          viewingAppointment
            ? `${getAppointmentTypeLabel(viewingAppointment.type, isSpanish)} • ${viewingAppointment.date?.substring(0, 10)}`
            : undefined
        }
        icon={<AppIcon name="event_available" size="md" />}
        iconVariant="blue"
        headerBadge={
          viewingAppointment ? (
            <StageBadge
              variant={(STATUS_CONFIG[viewingAppointment.status] || STATUS_CONFIG.SCHEDULED).variant}
              size="sm"
              showDot
            >
              {isSpanish
                ? (STATUS_CONFIG[viewingAppointment.status] || STATUS_CONFIG.SCHEDULED).labelEs
                : (STATUS_CONFIG[viewingAppointment.status] || STATUS_CONFIG.SCHEDULED).labelEn}
            </StageBadge>
          ) : undefined
        }
        size="lg"
        zIndex={1055}
        footer={
          viewingAppointment ? (
            <div className="flex items-center justify-between flex-wrap gap-2 w-full">
              {canDelete ? (
                <button
                  type="button"
                  onClick={() => setDeletingAppointment(viewingAppointment)}
                  className="ui-btn-danger !min-h-[40px]"
                >
                  <AppIcon name="delete" size="sm" />
                  <span>{isSpanish ? 'Eliminar Cita' : 'Delete Appointment'}</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                {isClinicDoctor &&
                  (viewingAppointment.status === 'IN_PROGRESS' ||
                    (viewingAppointment.status === 'COMPLETED' && canIncomeFeature)) && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = viewingAppointment.id;
                        setViewingAppointment(null);
                        navigate(`/clinic/appointments/${targetId}/income`);
                      }}
                      className="ui-btn-secondary !min-h-[40px]"
                    >
                      <AppIcon
                        name={
                          viewingAppointment.status === 'IN_PROGRESS'
                            ? 'medical_services'
                            : 'receipt_long'
                        }
                        size="sm"
                      />
                      <span>
                        {viewingAppointment.status === 'IN_PROGRESS'
                          ? t(
                              'clinicAppointments.manageServicesInventoryTooltip',
                              'Manage Services & Inventory',
                            )
                          : t('clinicAppointments.viewIncomeTooltip', 'View Appointment Income')}
                      </span>
                    </button>
                  )}
                {canAddOrUpdate && viewingAppointment.status !== 'COMPLETED' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingAppointment;
                      setViewingAppointment(null);
                      openEditModal(target);
                    }}
                    className="ui-btn-secondary !min-h-[40px]"
                  >
                    {isSpanish ? 'Editar' : 'Edit'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewingAppointment(null)}
                  className="ui-btn-primary !min-h-[40px]"
                >
                  {isSpanish ? 'Cerrar' : 'Close'}
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        {viewingAppointment && (
          <div className="flex flex-col gap-3.5">
            {/* Quick Clinical Actions */}
            {canAddOrUpdate && (
              <div className="flex items-center justify-between flex-wrap gap-2 px-3.5 py-2.5 rounded-xl bg-light-surface-container-low border border-hairline-border">
                <span className="text-label-md font-semibold text-light-on-surface-variant">
                  {isSpanish ? 'Acciones Clínicas:' : 'Clinical Actions:'}
                </span>
                <div className="flex flex-wrap gap-2">
                  {viewingAppointment.status === 'SCHEDULED' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleAttemptStartAppointment(viewingAppointment)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded-lg text-label-md font-semibold bg-emerald-600 text-white border-0 cursor-pointer hover:bg-emerald-700"
                      >
                        <AppIcon name="play_arrow" size="xs" filled />
                        <span>{isSpanish ? 'Iniciar Cita' : 'Start Appointment'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePromptCancel(viewingAppointment)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded-lg text-label-md font-medium bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25 cursor-pointer"
                      >
                        <AppIcon name="cancel" size="xs" />
                        <span>{isSpanish ? 'Cancelar' : 'Cancel'}</span>
                      </button>
                    </>
                  )}
                  {viewingAppointment.status === 'IN_PROGRESS' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setEndingAppointment(viewingAppointment)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded-lg text-label-md font-semibold bg-violet-600 text-white border-0 cursor-pointer hover:bg-violet-700"
                      >
                        <AppIcon name="check_circle" size="xs" />
                        <span>{isSpanish ? 'Finalizar Cita' : 'End Appointment'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePromptCancel(viewingAppointment)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded-lg text-label-md font-medium bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25 cursor-pointer"
                      >
                        <AppIcon name="cancel" size="xs" />
                        <span>{isSpanish ? 'Cancelar' : 'Cancel'}</span>
                      </button>
                    </>
                  )}
                  {viewingAppointment.status === 'CANCELLED' && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange(viewingAppointment.id, 'SCHEDULED')}
                      className="ui-btn-secondary !min-h-[36px] text-label-md"
                    >
                      {isSpanish ? 'Reabrir Cita' : 'Re-open Appointment'}
                    </button>
                  )}
                  {viewingAppointment.status === 'COMPLETED' && (
                    <span className="text-label-md text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium">
                      <AppIcon name="check_circle" size="sm" />
                      <span>
                        {isSpanish
                          ? 'Cita completada exitosamente'
                          : 'Appointment completed successfully'}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Patient & Doctor Banner */}
            <div className="px-4 py-3 rounded-xl bg-light-surface-container-low border border-hairline-border flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-violet-500/15 text-violet-700 dark:text-violet-300 flex items-center justify-center font-bold text-body-md">
                  {viewingAppointment.patient?.firstName?.[0] || 'P'}
                  {viewingAppointment.patient?.fatherLastName?.[0] || ''}
                </div>
                <div>
                  <div className="text-body-md font-bold text-light-on-surface">
                    {viewingAppointment.patient?.firstName}{' '}
                    {viewingAppointment.patient?.fatherLastName || ''}
                  </div>
                  <div className="text-label-sm text-light-on-surface-variant">
                    Rec: {viewingAppointment.patient?.recordNumber || 'N/A'}
                    {viewingAppointment.patient?.phoneNumber &&
                      ` • ${viewingAppointment.patient?.phoneCountryCode || '+52'} ${viewingAppointment.patient.phoneNumber}`}
                  </div>
                </div>
              </div>

              <div className="text-left sm:text-right">
                <div className="text-[11px] text-light-on-surface-variant font-semibold uppercase tracking-wide">
                  {isSpanish ? 'DOCTOR ASIGNADO' : 'ASSIGNED DOCTOR'}
                </div>
                <div className="text-body-sm font-semibold text-light-on-surface mt-0.5">
                  Dr. {viewingAppointment.doctor?.name || 'Assigned Doctor'}
                </div>
              </div>
            </div>

            {/* Timing & Execution Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-3.5 rounded-xl border border-hairline-border bg-light-surface flex flex-col gap-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-light-on-surface-variant uppercase tracking-wider">
                  <AppIcon name="calendar_today" size="xs" className="text-medical-blue" />
                  <span>
                    {t(
                      'appointments.scheduledSchedule',
                      isSpanish ? 'Horario Programado' : 'Scheduled Schedule',
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-label-sm text-light-on-surface-variant">
                    {isSpanish ? 'Fecha' : 'Date'}:
                  </span>
                  <div className="text-body-sm font-semibold text-light-on-surface tabular-nums">
                    {viewingAppointment.date?.substring(0, 10)}
                  </div>
                </div>
                <div>
                  <span className="text-label-sm text-light-on-surface-variant">
                    {isSpanish ? 'Hora y Duración' : 'Time & Duration'}:
                  </span>
                  <div className="text-body-sm font-semibold text-light-on-surface flex items-center gap-1 tabular-nums">
                    <AppIcon name="schedule" size="xs" className="text-light-on-surface-variant" />
                    <span>
                      {viewingAppointment.startTime} - {viewingAppointment.endTime} (
                      {viewingAppointment.durationMinutes}m)
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-hairline-border bg-light-surface flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-light-on-surface-variant uppercase tracking-wider">
                    <AppIcon
                      name="schedule"
                      size="xs"
                      className={
                        viewingAppointment.actualStartTime
                          ? 'text-emerald-600'
                          : 'text-light-on-surface-variant'
                      }
                    />
                    <span>
                      {t(
                        'appointments.actualExecution',
                        isSpanish ? 'Ejecución Real' : 'Actual Execution',
                      )}
                    </span>
                  </div>
                  {viewingAppointment.actualStartTime && viewingAppointment.actualEndTime && (
                    <StageBadge variant="emerald" size="sm">
                      {calculateActualDuration(
                        viewingAppointment.actualStartTime,
                        viewingAppointment.actualEndTime,
                      )}
                      m total
                    </StageBadge>
                  )}
                </div>

                {viewingAppointment.actualStartTime ? (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-start gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-600 mt-1.5 shrink-0" />
                      <div>
                        <div className="text-label-sm text-light-on-surface-variant font-semibold">
                          {t('appointments.startTime', isSpanish ? 'Hora de Inicio' : 'Start Time')}
                        </div>
                        <div className="text-body-sm font-semibold text-light-on-surface tabular-nums">
                          {formatTimeOnly(viewingAppointment.actualStartTime)}{' '}
                          <span className="text-label-sm font-normal text-light-on-surface-variant">
                            ({formatDateOnly(viewingAppointment.actualStartTime)})
                          </span>
                        </div>
                        {viewingAppointment.startedBy?.name && (
                          <div className="text-label-sm text-light-on-surface-variant">
                            {t('appointments.startedBy', isSpanish ? 'Iniciada por' : 'Started by')}
                            : <strong>{viewingAppointment.startedBy.name}</strong>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-start gap-2">
                      <span
                        className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                          viewingAppointment.actualEndTime ? 'bg-violet-600' : 'bg-amber-600'
                        }`}
                      />
                      <div>
                        <div className="text-label-sm text-light-on-surface-variant font-semibold">
                          {t('appointments.endTime', isSpanish ? 'Hora de Fin' : 'End Time')}
                        </div>
                        {viewingAppointment.actualEndTime ? (
                          <>
                            <div className="text-body-sm font-semibold text-light-on-surface tabular-nums">
                              {formatTimeOnly(viewingAppointment.actualEndTime)}{' '}
                              <span className="text-label-sm font-normal text-light-on-surface-variant">
                                ({formatDateOnly(viewingAppointment.actualEndTime)})
                              </span>
                            </div>
                            {viewingAppointment.endedBy?.name && (
                              <div className="text-label-sm text-light-on-surface-variant">
                                {t('appointments.endedBy', isSpanish ? 'Finalizada por' : 'Ended by')}
                                : <strong>{viewingAppointment.endedBy.name}</strong>
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="text-label-md text-amber-600 dark:text-amber-400 font-semibold">
                            {t(
                              'appointments.inProgressDesc',
                              isSpanish
                                ? 'La cita se encuentra en curso.'
                                : 'Appointment is currently in progress.',
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-3 text-center text-light-on-surface-variant text-body-sm">
                    {t(
                      'appointments.notStartedDesc',
                      isSpanish ? 'La cita aún no ha iniciado.' : 'Appointment has not been started yet.',
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Services & Notes */}
            {(viewingAppointment.appointmentServices?.length ||
              viewingAppointment.reason ||
              viewingAppointment.notes ||
              viewingAppointment.cancellationReason) && (
              <div className="flex flex-col gap-3 border-t border-hairline-border pt-3">
                {viewingAppointment.cancellationReason && (
                  <AlertBanner
                    variant="danger"
                    title={isSpanish ? 'Motivo de Cancelación' : 'Cancellation Reason'}
                    message={viewingAppointment.cancellationReason}
                  />
                )}

                {viewingAppointment.appointmentServices &&
                  viewingAppointment.appointmentServices.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[11px] text-light-on-surface-variant font-bold uppercase tracking-wider">
                          {isSpanish ? 'Servicios Asignados' : 'Assigned Services'}
                        </span>
                        {viewingAppointment.expectedAmount !== undefined &&
                          viewingAppointment.expectedAmount !== null && (
                            <StageBadge variant="emerald" size="sm" mono>
                              {isSpanish ? 'Total: ' : 'Total: '}$
                              {Number(viewingAppointment.expectedAmount).toFixed(2)}
                            </StageBadge>
                          )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {viewingAppointment.appointmentServices.map((as) => (
                          <StageBadge key={as.id} variant="violet" size="sm">
                            {as.serviceName} (${Number(as.unitPrice).toFixed(2)})
                          </StageBadge>
                        ))}
                      </div>
                    </div>
                  )}

                {viewingAppointment.reason && !viewingAppointment.appointmentServices?.length && (
                  <div>
                    <span className="text-[11px] text-light-on-surface-variant font-bold uppercase tracking-wider block">
                      {isSpanish ? 'Motivo de la Cita' : 'Reason for Visit'}
                    </span>
                    <div className="text-body-sm text-light-on-surface mt-0.5">
                      {viewingAppointment.reason}
                    </div>
                  </div>
                )}

                {viewingAppointment.notes && (
                  <div>
                    <span className="text-[11px] text-light-on-surface-variant font-bold uppercase tracking-wider block mb-1">
                      {isSpanish ? 'Notas Clínicas' : 'Clinical Notes'}
                    </span>
                    <div className="text-body-sm text-light-on-surface bg-light-surface-container-low px-3 py-2 rounded-lg border border-hairline-border whitespace-pre-wrap">
                      {viewingAppointment.notes}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </ModalShell>

      {/* MODAL 3: DELETE CONFIRMATION (Tenant Admin ONLY) */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingAppointment && canDelete)}
        onClose={() => !isDeleting && setDeletingAppointment(null)}
        onConfirm={handleDeleteAppointment}
        title={t('common.deleteModal.confirmTitle')}
        entityName={
          deletingAppointment ? `#${deletingAppointment.appointmentNumber}` : undefined
        }
        message={
          deletingAppointment
            ? isSpanish
              ? `¿Estás seguro de que deseas eliminar permanentemente la cita #${deletingAppointment.appointmentNumber}? Esta acción no se puede deshacer.`
              : `Are you sure you want to permanently delete appointment #${deletingAppointment.appointmentNumber}? This action cannot be undone.`
            : undefined
        }
        warning={
          isSpanish
            ? 'Autorización exclusiva: Solo los Administradores de Organización pueden eliminar registros de citas.'
            : 'Exclusive authorization: Only Tenant Administrators have privilege to purge appointments.'
        }
        confirmText={isSpanish ? 'Sí, Eliminar' : 'Yes, Delete'}
        loading={isDeleting}
      />

      {/* MODAL 4: CANCEL APPOINTMENT CONFIRMATION */}
      <ModalShell
        isOpen={Boolean(cancellingAppointment)}
        onClose={() => setCancellingAppointment(null)}
        title={isSpanish ? 'Cancelar Cita' : 'Cancel Appointment'}
        icon={<AppIcon name="cancel" size="md" />}
        iconVariant="rose"
        size="sm"
        zIndex={1075}
        footer={
          cancellingAppointment ? (
            <>
              <button
                type="button"
                onClick={() => setCancellingAppointment(null)}
                className="ui-btn-secondary !min-h-[40px]"
              >
                {isSpanish ? 'Mantener Cita' : 'Keep Appointment'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = cancellingAppointment.id;
                  const reason = cancellationReasonInput.trim();
                  setCancellingAppointment(null);
                  handleStatusChange(targetId, 'CANCELLED', reason);
                }}
                className="ui-btn-danger !min-h-[40px]"
              >
                {isSpanish ? 'Confirmar Cancelación' : 'Confirm Cancellation'}
              </button>
            </>
          ) : undefined
        }
      >
        {cancellingAppointment && (
          <div className="flex flex-col gap-3">
            <p className="text-body-sm text-light-on-surface m-0">
              {isSpanish
                ? `¿Deseas cancelar la cita #${cancellingAppointment.appointmentNumber} de ${cancellingAppointment.patient?.firstName || 'Paciente'}?`
                : `Are you sure you want to cancel appointment #${cancellingAppointment.appointmentNumber} for ${cancellingAppointment.patient?.firstName || 'Patient'}?`}
            </p>

            <div>
              <label className="block text-label-md font-semibold text-light-on-surface mb-1.5">
                {isSpanish
                  ? 'Motivo de Cancelación (Opcional)'
                  : 'Cancellation Reason (Optional)'}
              </label>
              <textarea
                rows={3}
                className="ui-textarea"
                value={cancellationReasonInput}
                onChange={(e) => setCancellationReasonInput(e.target.value)}
                placeholder={
                  isSpanish
                    ? 'Ej. Paciente no pudo asistir, cambio de fecha solicitado...'
                    : 'e.g. Patient could not attend, requested reschedule...'
                }
              />
            </div>
          </div>
        )}
      </ModalShell>

      {/* MODAL 5: QUICK CREATE PATIENT MODAL */}
      <ModalShell
        isOpen={isQuickPatientModalOpen}
        onClose={() => !quickPatientSubmitting && setIsQuickPatientModalOpen(false)}
        title={isSpanish ? 'Registrar Nuevo Paciente' : 'Create New Patient'}
        icon={<AppIcon name="person_add" size="md" />}
        iconVariant="blue"
        size="lg"
        zIndex={1080}
        disableClose={quickPatientSubmitting}
        bodyClassName="!p-0 !overflow-hidden flex flex-col"
      >
        <form onSubmit={handleQuickPatientSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-4 sm:p-6 flex flex-col gap-3.5 overflow-y-auto bento-thin-scroll flex-1">
            <div>
              <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                {isSpanish ? 'Nombre(s) *' : 'First Name *'}
              </label>
              <input
                type="text"
                className="ui-input !min-h-[40px]"
                value={quickPatientData.firstName}
                onChange={(e) =>
                  setQuickPatientData({ ...quickPatientData, firstName: e.target.value })
                }
                required
                placeholder={isSpanish ? 'Ej. Juan' : 'e.g. John'}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                  {isSpanish ? 'Apellido Paterno' : 'Father Last Name'}
                </label>
                <input
                  type="text"
                  className="ui-input !min-h-[40px]"
                  value={quickPatientData.fatherLastName}
                  onChange={(e) =>
                    setQuickPatientData({ ...quickPatientData, fatherLastName: e.target.value })
                  }
                  placeholder={isSpanish ? 'Ej. Pérez' : 'e.g. Doe'}
                />
              </div>
              <div>
                <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                  {isSpanish ? 'Apellido Materno' : 'Mother Last Name'}
                </label>
                <input
                  type="text"
                  className="ui-input !min-h-[40px]"
                  value={quickPatientData.motherLastName}
                  onChange={(e) =>
                    setQuickPatientData({ ...quickPatientData, motherLastName: e.target.value })
                  }
                  placeholder={isSpanish ? 'Ej. García' : 'e.g. Smith'}
                />
              </div>
            </div>

            <div>
              <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                {isSpanish ? 'Teléfono Móvil' : 'Mobile Phone'}
              </label>
              <div className="flex gap-2 items-center">
                <div className="w-[90px] shrink-0">
                  <SearchableSelect
                    options={COUNTRY_DIALING_CODES}
                    value={quickPatientData.phoneCountryCode}
                    onChange={(val) =>
                      setQuickPatientData({ ...quickPatientData, phoneCountryCode: val })
                    }
                  />
                </div>
                <input
                  type="tel"
                  className="ui-input flex-1 !min-h-[40px]"
                  value={quickPatientData.phoneNumber}
                  onChange={(e) =>
                    setQuickPatientData({ ...quickPatientData, phoneNumber: e.target.value })
                  }
                  placeholder={isSpanish ? '10 dígitos...' : 'Phone number...'}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                  {isSpanish ? 'Correo Electrónico' : 'Email Address'}
                </label>
                <input
                  type="email"
                  className="ui-input !min-h-[40px]"
                  value={quickPatientData.email}
                  onChange={(e) =>
                    setQuickPatientData({ ...quickPatientData, email: e.target.value })
                  }
                  placeholder="paciente@ejemplo.com"
                />
              </div>
              <div>
                <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                  {isSpanish ? 'Género' : 'Gender'}
                </label>
                <SearchableSelect
                  options={[
                    { value: 'MALE', label: isSpanish ? 'Masculino' : 'Male' },
                    { value: 'FEMALE', label: isSpanish ? 'Femenino' : 'Female' },
                    { value: 'OTHER', label: isSpanish ? 'Otro' : 'Other' },
                    {
                      value: 'PREFER_NOT_TO_SAY',
                      label: isSpanish ? 'Prefiero no decir' : 'Prefer not to say',
                    },
                  ]}
                  value={quickPatientData.gender}
                  onChange={(val) => setQuickPatientData({ ...quickPatientData, gender: val })}
                  placeholder={isSpanish ? 'Seleccione Género' : 'Select Gender'}
                  searchPlaceholder={isSpanish ? 'Buscar...' : 'Search...'}
                />
              </div>
            </div>

            <div>
              <label className="block text-label-md font-semibold text-light-on-surface mb-1">
                {isSpanish ? 'Alertas Médicas / Notas' : 'Medical Alerts / Notes'}
              </label>
              <textarea
                rows={2}
                className="ui-textarea"
                value={quickPatientData.notes}
                onChange={(e) =>
                  setQuickPatientData({ ...quickPatientData, notes: e.target.value })
                }
                placeholder={
                  isSpanish ? 'Alergias o condiciones previas...' : 'Allergies, conditions or notes...'
                }
              />
            </div>
          </div>

          <div className="px-4 sm:px-6 py-3.5 border-t border-hairline-border bg-light-surface-container-low flex justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsQuickPatientModalOpen(false)}
              className="ui-btn-secondary !min-h-[40px]"
              disabled={quickPatientSubmitting}
            >
              {isSpanish ? 'Cancelar' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="ui-btn-primary !min-h-[40px]"
              disabled={quickPatientSubmitting}
            >
              {quickPatientSubmitting
                ? isSpanish
                  ? 'Guardando...'
                  : 'Saving...'
                : isSpanish
                  ? 'Guardar y Seleccionar'
                  : 'Save & Select'}
            </button>
          </div>
        </form>
      </ModalShell>

      {/* MODAL 6: END APPOINTMENT CONFIRMATION */}
      <ModalShell
        isOpen={Boolean(endingAppointment)}
        onClose={() => !isEndingAppointment && setEndingAppointment(null)}
        title={t('appointments.endAppointmentTitle', 'End Appointment')}
        icon={<AppIcon name="check_circle" size="md" />}
        iconVariant="violet"
        size="md"
        zIndex={1080}
        disableClose={isEndingAppointment}
        footer={
          endingAppointment ? (
            <>
              <button
                type="button"
                onClick={() => setEndingAppointment(null)}
                className="ui-btn-secondary !min-h-[40px]"
                disabled={isEndingAppointment}
              >
                {t('appointments.keepInProgress', 'Keep In Progress')}
              </button>
              <button
                type="button"
                onClick={handleConfirmEndAppointment}
                className="ui-btn-primary !min-h-[40px] !bg-violet-600 hover:!bg-violet-700"
                disabled={isEndingAppointment}
              >
                <AppIcon name="check_circle" size="sm" />
                <span>
                  {isEndingAppointment
                    ? t('appointments.endingAppointment', 'Ending appointment...')
                    : t('appointments.confirmEndAppointment', 'Confirm & End Appointment')}
                </span>
              </button>
            </>
          ) : undefined
        }
      >
        {endingAppointment && (
          <div className="flex flex-col gap-3.5">
            <div className="p-3.5 rounded-xl bg-light-surface-container-low border border-hairline-border flex flex-col gap-1 text-body-sm">
              <div className="flex justify-between items-center gap-2 flex-wrap">
                <span className="font-bold text-light-on-surface">
                  {endingAppointment.patient?.firstName}{' '}
                  {endingAppointment.patient?.fatherLastName || ''}
                </span>
                <StageBadge variant="violet" size="sm" mono>
                  #{endingAppointment.appointmentNumber}
                </StageBadge>
              </div>
              <div className="text-label-md text-light-on-surface-variant">
                Dr. {endingAppointment.doctor?.name || 'Assigned Doctor'} •{' '}
                {endingAppointment.date?.substring(0, 10)} ({endingAppointment.startTime} -{' '}
                {endingAppointment.endTime})
              </div>
              {endingAppointment.incomeRecord &&
                Number(endingAppointment.incomeRecord.balanceDue || 0) > 0 && (
                  <div className="text-label-md font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                    {t('appointments.remainingBalanceSummary', 'Remaining Balance Due')}: $
                    {Number(endingAppointment.incomeRecord.balanceDue).toFixed(2)}
                  </div>
                )}
            </div>

            {(() => {
              const pendingCount = (endingAppointment.incomeRecord?.serviceLines || []).filter(
                (s) => !s.isCompleted,
              ).length;
              if (pendingCount === 0) return null;
              return (
                <AlertBanner
                  variant="warning"
                  message={t(
                    'appointments.uncompletedServicesWarning',
                    '{{count}} planned service(s) are still pending completion and will not be billed once ended.',
                    { count: pendingCount },
                  )}
                />
              );
            })()}

            <AlertBanner
              variant="danger"
              title={t('appointments.endAppointmentWarningTitle', 'This action locks the appointment')}
              message={t(
                'appointments.endAppointmentWarningBody',
                'Once this appointment is ended, it will be marked as Completed and locked. No further actions can be performed (you cannot reopen it, edit details, or add, modify, complete, or remove services or products), except collecting the remaining balance payment.',
              )}
            />
          </div>
        )}
      </ModalShell>

      {/* MODAL 7: START RESTRICTION ALERT POPUP */}
      <ModalShell
        isOpen={Boolean(startDateAlert)}
        onClose={() => setStartDateAlert(null)}
        title={
          startDateAlert?.reason === 'EARLY'
            ? t('appointments.startRestrictionEarlyTitle', 'Cannot Start Future Appointment')
            : t('appointments.startRestrictionLateTitle', 'Cannot Start Past-Dated Appointment')
        }
        subtitle={
          startDateAlert?.reason === 'EARLY'
            ? t('appointments.startRestrictionEarlySubtitle', 'Scheduled for a future date')
            : t('appointments.startRestrictionLateSubtitle', 'Scheduled date has already passed')
        }
        icon={
          <AppIcon
            name={startDateAlert?.reason === 'EARLY' ? 'warning' : 'error'}
            size="md"
          />
        }
        iconVariant={startDateAlert?.reason === 'EARLY' ? 'amber' : 'rose'}
        size="md"
        zIndex={1090}
        footer={
          startDateAlert ? (
            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 w-full">
              <button
                type="button"
                onClick={() => setStartDateAlert(null)}
                className="ui-btn-secondary !min-h-[42px]"
              >
                {t('appointments.understoodClose', 'Understood')}
              </button>

              {canAddOrUpdate && startDateAlert.reason === 'LATE' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = startDateAlert.appointment;
                    setStartDateAlert(null);
                    setViewingAppointment(null);
                    handlePromptCancel(target);
                  }}
                  className="ui-btn-danger !min-h-[42px]"
                >
                  <AppIcon name="cancel" size="sm" />
                  <span>{t('appointments.cancelAppointmentAction', 'Cancel Appointment')}</span>
                </button>
              )}

              {canAddOrUpdate && (
                <button
                  type="button"
                  onClick={() => {
                    const target = startDateAlert.appointment;
                    setStartDateAlert(null);
                    setViewingAppointment(null);
                    openEditModal(target);
                  }}
                  className="ui-btn-primary !min-h-[42px]"
                >
                  <AppIcon name="edit" size="sm" />
                  <span>{t('appointments.rescheduleOrEdit', 'Reschedule / Edit')}</span>
                </button>
              )}
            </div>
          ) : undefined
        }
      >
        {startDateAlert && (
          <div className="flex flex-col gap-3.5">
            <AlertBanner
              variant={startDateAlert.reason === 'EARLY' ? 'warning' : 'danger'}
              message={
                startDateAlert.reason === 'EARLY'
                  ? t(
                      'appointments.startRestrictionEarlyMessage',
                      'This appointment is scheduled for {{scheduledDate}}, so it cannot be started today ({{currentDate}}).',
                      {
                        scheduledDate: formatDate(startDateAlert.scheduledDate, { format: 'medium' }),
                        currentDate: formatDate(startDateAlert.currentDate, { format: 'medium' }),
                      },
                    )
                  : t(
                      'appointments.startRestrictionLateMessage',
                      'This appointment was scheduled for {{scheduledDate}}, which has already passed (today is {{currentDate}}). Past-dated appointments cannot be started directly.',
                      {
                        scheduledDate: formatDate(startDateAlert.scheduledDate, { format: 'medium' }),
                        currentDate: formatDate(startDateAlert.currentDate, { format: 'medium' }),
                      },
                    )
              }
            />

            {/* Appointment Summary */}
            <div className="bg-light-surface-container-low border border-hairline-border rounded-xl p-3.5 flex flex-col gap-2 text-body-sm">
              <div className="flex justify-between items-center flex-wrap gap-1.5 border-b border-hairline-border pb-1.5">
                <span className="text-light-on-surface-variant">
                  {t('appointments.patientLabel', 'Patient')}:
                </span>
                <span className="font-bold text-light-on-surface">
                  {startDateAlert.appointment.patient?.firstName}{' '}
                  {startDateAlert.appointment.patient?.fatherLastName || ''}{' '}
                  <span className="font-mono text-label-sm text-medical-blue">
                    (#{startDateAlert.appointment.appointmentNumber})
                  </span>
                </span>
              </div>

              <div className="flex justify-between items-center flex-wrap gap-1.5 border-b border-hairline-border pb-1.5">
                <span className="text-light-on-surface-variant">
                  {t('appointments.assignedDoctor', 'Assigned Doctor')}:
                </span>
                <span className="font-semibold text-light-on-surface">
                  Dr. {startDateAlert.appointment.doctor?.name || 'Assigned Doctor'}
                </span>
              </div>

              <div className="flex justify-between items-center flex-wrap gap-1.5 border-b border-hairline-border pb-1.5">
                <span className="text-light-on-surface-variant">
                  {t('appointments.scheduledDateLabel', 'Scheduled Date & Time')}:
                </span>
                <span
                  className={`font-bold tabular-nums ${
                    startDateAlert.reason === 'EARLY'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatDate(startDateAlert.scheduledDate, { format: 'medium' })} (
                  {startDateAlert.scheduledDate}) · {startDateAlert.appointment.startTime} -{' '}
                  {startDateAlert.appointment.endTime}
                </span>
              </div>

              <div className="flex justify-between items-center flex-wrap gap-1.5">
                <span className="text-light-on-surface-variant">
                  {t('appointments.todayClinicDateLabel', 'Current Clinic Date (Today)')}:
                </span>
                <span className="font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {formatDate(startDateAlert.currentDate, { format: 'medium' })} (
                  {startDateAlert.currentDate})
                </span>
              </div>
            </div>

            {/* Guidance Box */}
            <div className="p-3.5 rounded-xl bg-teal-500/[0.06] border border-teal-500/25 flex flex-col gap-2">
              <div className="flex items-center gap-1.5 text-label-md font-bold text-teal-700 dark:text-teal-300">
                <AppIcon name="info" size="xs" />
                <span>
                  {t('appointments.startRestrictionInstructionsTitle', 'What you can do next:')}
                </span>
              </div>

              <ol className="m-0 pl-4 flex flex-col gap-1.5 text-body-sm text-light-on-surface leading-relaxed">
                {startDateAlert.reason === 'EARLY' ? (
                  <>
                    <li>
                      {t(
                        'appointments.startRestrictionEarlyStep1',
                        'Wait until the scheduled date ({{scheduledDate}}) to start the appointment.',
                        {
                          scheduledDate: formatDate(startDateAlert.scheduledDate, {
                            format: 'medium',
                          }),
                        },
                      )}
                    </li>
                    <li>
                      {t(
                        'appointments.startRestrictionEarlyStep2',
                        'If the patient arrived early and will be attended today ({{currentDate}}), click "Reschedule / Edit" below to change the date to today and select an available slot.',
                        {
                          currentDate: formatDate(startDateAlert.currentDate, {
                            format: 'medium',
                          }),
                        },
                      )}
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      {t(
                        'appointments.startRestrictionLateStep1',
                        'If the patient is attending today ({{currentDate}}), click "Reschedule / Edit" below to move this appointment to today and select an available slot, then start it.',
                        {
                          currentDate: formatDate(startDateAlert.currentDate, {
                            format: 'medium',
                          }),
                        },
                      )}
                    </li>
                    <li>
                      {t(
                        'appointments.startRestrictionLateStep2',
                        'If the patient missed this visit, click "Cancel Appointment" to cancel it properly.',
                      )}
                    </li>
                  </>
                )}
              </ol>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
};
