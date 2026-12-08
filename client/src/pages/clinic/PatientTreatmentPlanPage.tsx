import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  PageHeader,
  BentoCard,
  StageBadge,
  AlertBanner,
  EmptyState,
  ModalShell,
  SegmentedTabs,
  AppIcon,
} from '../../components/ui';
import type { StageVariant } from '../../components/ui';
import api from '../../services/api';
import { Tooltip } from '../../components/common/Tooltip';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { useAuth } from '../../core/context/AuthContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { ToothIcon } from '../../components/common/ToothIcon';
import { AddPatientNoteModal, PatientOptionItem } from '../../components/clinic/AddPatientNoteModal';
import { TreatmentPlanPrintView } from '../../components/clinic/TreatmentPlanPrintView';
import { TreatmentPlanAuditModal } from '../../components/clinic/TreatmentPlanAuditModal';
import { EditAppointmentDropdown } from '../../components/clinic/EditAppointmentDropdown';
import { SearchableSelect, SearchableSelectOption } from '../../components/common/SearchableSelect';
import { useToast } from '../../core/context/ToastContext';
import {
  clinicOdontogramService,
  PatientOdontogramResponse,
  PatientOdontogramTreatmentItem,
  LinkedPlanAppointment,
} from '../../services/clinicOdontogramService';
import { clinicServiceService, ClinicServiceItem } from '../../services/clinicServiceService';
import {
  getToothZoneAndQuadrant,
  getSurfaceDisplayName,
  ToothZone,
  ToothQuadrant,
} from '../../components/clinic/PatientTeethChart';

export type TreatmentPlanStatus =
  | 'CREATED'
  | 'PRESENTED'
  | 'ACCEPTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REJECTED';

export const STATUS_CONFIG: Record<
  TreatmentPlanStatus,
  { labelKey: string; defaultLabel: string; bg: string; color: string; border: string }
> = {
  CREATED: {
    labelKey: 'statusCreated',
    defaultLabel: 'Created',
    bg: 'rgba(59, 130, 246, 0.1)',
    color: '#1d4ed8',
    border: 'rgba(59, 130, 246, 0.3)',
  },
  PRESENTED: {
    labelKey: 'statusPresented',
    defaultLabel: 'Presented',
    bg: 'rgba(99, 102, 241, 0.1)',
    color: '#4338ca',
    border: 'rgba(99, 102, 241, 0.3)',
  },
  ACCEPTED: {
    labelKey: 'statusAccepted',
    defaultLabel: 'Accepted',
    bg: 'rgba(16, 185, 129, 0.12)',
    color: '#047857',
    border: 'rgba(16, 185, 129, 0.35)',
  },
  IN_PROGRESS: {
    labelKey: 'statusInProgress',
    defaultLabel: 'In Progress',
    bg: 'rgba(245, 158, 11, 0.12)',
    color: '#b45309',
    border: 'rgba(245, 158, 11, 0.35)',
  },
  COMPLETED: {
    labelKey: 'statusCompleted',
    defaultLabel: 'Completed',
    bg: 'rgba(13, 148, 136, 0.12)',
    color: '#0f766e',
    border: 'rgba(13, 148, 136, 0.35)',
  },
  CANCELLED: {
    labelKey: 'statusCancelled',
    defaultLabel: 'Cancelled',
    bg: 'rgba(100, 116, 139, 0.12)',
    color: '#475569',
    border: 'rgba(100, 116, 139, 0.3)',
  },
  REJECTED: {
    labelKey: 'statusRejected',
    defaultLabel: 'Rejected',
    bg: 'rgba(239, 68, 68, 0.12)',
    color: '#b91c1c',
    border: 'rgba(239, 68, 68, 0.35)',
  },
};

export interface ProposedItem {
  id: string;
  treatmentName: string;
  otTeethNumber?: string;
  color?: string;
  zone?: ToothZone;
  quadrant?: ToothQuadrant;
  zoneText?: string;
  toothNumbers: number[];
  quantity: number;
  doctorId: string;
  serviceId: string;
  unitPrice: number;
  subtotal: number;
  isSelected?: boolean;
}

export interface ProposedGroup {
  id: string;
  name: string;
  status: TreatmentPlanStatus;
  confirmed: boolean;
  items: ProposedItem[];
}

export interface DoctorWithServices {
  id: string;
  name: string;
  email?: string;
  specialization?: string;
  services?: Array<{
    serviceId: string;
    serviceName?: string;
    customPrice?: number;
    basePrice?: number;
  }>;
}

export interface DoctorApptSchedule {
  doctorId: string;
  doctorName: string;
  services: ProposedItem[];
  selected: boolean;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  type: string;
  reason: string;
  notes: string;
  availableSlots: Array<{ startTime: string; endTime: string; available: boolean }>;
  loadingSlots: boolean;
  status: 'idle' | 'saving' | 'success' | 'error';
  errorMessage?: string;
  appointmentId?: string;
}

export const PatientTreatmentPlanPage: React.FC = () => {
  const { patientId } = useParams<{ patientId: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { error, success } = useToast();
  const { user, isTenantAdmin, isClinicAdmin, isClinicDoctor } = useAuth();
  const { socket } = useNotifications();
  const canEditPlan = (isClinicAdmin || isClinicDoctor || Boolean(user?.isSuperAdmin)) && !isTenantAdmin;

  const [loading, setLoading] = useState<boolean>(true);
  const [data, setData] = useState<PatientOdontogramResponse | null>(null);

  // View Mode: 'plan' (interactive plan view) or 'print-preview' (full-page print preview)
  const [viewMode, setViewMode] = useState<'plan' | 'print-preview'>('plan');

  // Doctors & Services state
  const [doctors, setDoctors] = useState<DoctorWithServices[]>([]);
  const [clinicServices, setClinicServices] = useState<ClinicServiceItem[]>([]);

  // Proposed Treatment Plan state
  const [planGroups, setPlanGroups] = useState<ProposedGroup[]>([]);
  const [savingPlan, setSavingPlan] = useState<boolean>(false);
  const [statusSavingGroupIds, setStatusSavingGroupIds] = useState<Record<string, boolean>>({});
  const [openEditDropdownGroupId, setOpenEditDropdownGroupId] = useState<string | null>(null);

  // Audit History Modal state
  const [auditModalState, setAuditModalState] = useState<{ isOpen: boolean; groupId: string }>({
    isOpen: false,
    groupId: 'ALL',
  });

  // Pre-appointment Service Completeness Validation Alert Modal state
  const [validationAlertData, setValidationAlertData] = useState<{
    title: string;
    instruction: string;
    emptyPlan?: boolean;
    invalidRows: Array<{
      rowNumber: number;
      itemId: string;
      treatmentName: string;
      isEmptyRow: boolean;
      missingFields: string[];
    }>;
  } | null>(null);
  const [invalidItemIds, setInvalidItemIds] = useState<Set<string>>(new Set());

  // Context of active booking (group vs single-service) for linkage on appointment creation
  const [activeBookingContext, setActiveBookingContext] = useState<{
    groupId: string;
    groupName: string;
    scope: 'GROUP' | 'ITEM';
  } | null>(null);

  // Drag and Drop state (Supports single, multi-row, and within-plan reorder)
  const [draggedItems, setDraggedItems] = useState<{ itemIds: string[]; sourceGroupId: string } | null>(null);
  const [draggedRow, setDraggedRow] = useState<{ groupId: string; itemId: string; index: number } | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<{ groupId: string; index: number } | null>(null);
  const [dragOverGroupId, setDragOverGroupId] = useState<string | null>(null);

  // Add Note Modal state (Opens existing notes & clinical note creator)
  const [isAddNoteOpen, setIsAddNoteOpen] = useState<boolean>(false);

  // Appointment Modal state
  const [isApptModalOpen, setIsApptModalOpen] = useState<boolean>(false);
  const [apptSubmitting, setApptSubmitting] = useState<boolean>(false);
  const [apptForm, setApptForm] = useState<{
    doctorId: string;
    date: string;
    startTime: string;
    endTime: string;
    durationMinutes: number;
    type: string;
    reason: string;
    notes: string;
  }>({
    doctorId: '',
    date: new Date().toISOString().split('T')[0],
    startTime: '',
    endTime: '',
    durationMinutes: 30,
    type: 'PROCEDURE',
    reason: '',
    notes: '',
  });

  // Multi-doctor Appointment Schedule state
  const [multiDoctorAppts, setMultiDoctorAppts] = useState<DoctorApptSchedule[]>([]);
  const [isMultiDoctorModal, setIsMultiDoctorModal] = useState<boolean>(false);
  const [activeDocTabIdx, setActiveDocTabIdx] = useState<number>(0);
  const [unassignedCount, setUnassignedCount] = useState<number>(0);
  // Single-mode slot state
  const [singleSlots, setSingleSlots] = useState<Array<{ startTime: string; endTime: string; available: boolean }>>([]);
  const [singleSlotsLoading, setSingleSlotsLoading] = useState<boolean>(false);

  // Responsive mobile tab switcher for appointment modal (< 768px)
  const [activeApptMobileTab, setActiveApptMobileTab] = useState<'form' | 'slots'>('form');

  // Delete Plan Confirmation state
  const [planToDelete, setPlanToDelete] = useState<ProposedGroup | null>(null);

  // Collapsible Summary Section (Collapsed by default per user specification)
  const [summaryExpanded, setSummaryExpanded] = useState<boolean>(false);

  // Interactive View Controls
  const [selectedTreatment, setSelectedTreatment] = useState<string>('all');

  const fetchPlanData = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!patientId) return;
      if (!options?.silent) setLoading(true);
      try {
        const res = await clinicOdontogramService.getPatientOdontogram(patientId);
        setData(res);
      } catch (err: any) {
        console.error('Failed to load treatment plan data:', err);
        error(
          err.response?.data?.message ||
            t('patientTreatmentPlan.loadFailed', 'Failed to load patient treatment plan data.')
        );
      } finally {
        if (!options?.silent) setLoading(false);
      }
    },
    [patientId, t, error]
  );

  const fetchDoctorsAndServices = useCallback(async () => {
    try {
      const [docRes, srvRes] = await Promise.all([
        api.get('/clinic/users/doctors'),
        clinicServiceService.getAll({ status: 'ACTIVE' }),
      ]);
      const docs = Array.isArray(docRes.data) ? docRes.data : docRes.data?.data || [];
      setDoctors(docs);
      setClinicServices(srvRes || []);
    } catch (err) {
      console.error('Failed to load clinic doctors/services:', err);
    }
  }, []);

  useEffect(() => {
    fetchPlanData();
    fetchDoctorsAndServices();
  }, [fetchPlanData, fetchDoctorsAndServices]);

  // Real-time WebSocket sync when status or appointments update elsewhere
  useEffect(() => {
    if (!socket || !patientId) return;
    const handlePlanUpdated = (payload: any) => {
      if (!payload?.patientId || payload.patientId === patientId) {
        fetchPlanData({ silent: true });
      }
    };
    socket.on('treatment_plan:updated', handlePlanUpdated);
    return () => {
      socket.off('treatment_plan:updated', handlePlanUpdated);
    };
  }, [socket, patientId, fetchPlanData]);

  // Derived active linked appointments lookup maps
  const linkedAppointments = useMemo<LinkedPlanAppointment[]>(
    () => data?.linkedAppointments || [],
    [data?.linkedAppointments]
  );

  const activeLinkedAppointments = useMemo<LinkedPlanAppointment[]>(
    () => linkedAppointments.filter((apt) => apt.status !== 'CANCELLED'),
    [linkedAppointments]
  );

  const activeGroupAppointmentsMap = useMemo(() => {
    const map = new Map<string, LinkedPlanAppointment[]>();
    activeLinkedAppointments.forEach((apt) => {
      if (!apt.treatmentPlanGroupId) return;
      const list = map.get(apt.treatmentPlanGroupId) || [];
      list.push(apt);
      map.set(apt.treatmentPlanGroupId, list);
    });
    return map;
  }, [activeLinkedAppointments]);

  const activeItemAppointmentMap = useMemo(() => {
    const map = new Map<string, LinkedPlanAppointment>();
    activeLinkedAppointments.forEach((apt) => {
      const ids = Array.isArray(apt.treatmentPlanItemIds) ? apt.treatmentPlanItemIds : [];
      ids.forEach((id) => {
        if (id) map.set(String(id), apt);
      });
    });
    return map;
  }, [activeLinkedAppointments]);

  const patient = data?.patient;
  const patientFullName = patient
    ? [patient.firstName, patient.fatherLastName, patient.motherLastName]
        .filter(Boolean)
        .join(' ')
    : '';

  const treatments = useMemo<PatientOdontogramTreatmentItem[]>(() => {
    return data?.treatments || [];
  }, [data?.treatments]);

  const patientListForModal = useMemo<PatientOptionItem[]>(() => {
    if (!patient) return [];
    return [
      {
        id: patient.id,
        recordNumber: patient.recordNumber,
        firstName: patient.firstName,
        fatherLastName: patient.fatherLastName,
        motherLastName: patient.motherLastName,
        phoneCountryCode: patient.phoneCountryCode,
        phoneNumber: patient.phoneNumber,
      },
    ];
  }, [patient]);

  const doctorOptions: SearchableSelectOption[] = useMemo(() => {
    return doctors.map((doc) => ({
      value: doc.id,
      label: doc.name,
      sublabel: doc.specialization || doc.email,
    }));
  }, [doctors]);

  // Initialize proposed plan when data loads
  useEffect(() => {
    if (!data) return;

    const savedPlan = (data.odontogram as any)?.proposedPlan;
    if (savedPlan && Array.isArray(savedPlan.groups) && savedPlan.groups.length > 0) {
      setPlanGroups((prev) => {
        const selectedMap = new Map<string, boolean>();
        prev.forEach((pg) => pg.items.forEach((pi) => selectedMap.set(pi.id, Boolean(pi.isSelected))));
        return savedPlan.groups.map((g: any, gIdx: number) => ({
          ...g,
          id: g.id || `group-${gIdx + 1}`,
          name: g.name ? g.name.replace(/^Visit\s*/i, 'Plan ') : `Plan ${gIdx + 1}`,
          status: (g.status as TreatmentPlanStatus) || (g.confirmed ? 'ACCEPTED' : 'CREATED'),
          items: Array.isArray(g.items)
            ? g.items.map((it: any) => ({
                ...it,
                isSelected: selectedMap.get(it.id) ?? Boolean(it.isSelected),
                otTeethNumber:
                  it.otTeethNumber !== undefined
                    ? it.otTeethNumber
                    : it.toothNumbers?.length
                    ? it.toothNumbers.join(', ')
                    : '',
              }))
            : [],
        }));
      });
      return;
    }

    // Initial state: always start with only the first Treatment Plan (Plan 1) without any services.
    // Admins add treatments explicitly via "+ Add Service" from the Odontogram treatments dropdown.
    setPlanGroups([
      {
        id: 'group-1',
        name: 'Plan 1',
        status: 'CREATED',
        confirmed: false,
        items: [],
      },
    ]);
  }, [data]);

  // Group Management Handlers
  const handleAddPlanGroup = () => {
    const nextNum = planGroups.length + 1;
    setPlanGroups((prev) => [
      ...prev,
      {
        id: `group-${Date.now()}`,
        name: `Plan ${nextNum}`,
        status: 'CREATED',
        confirmed: false,
        items: [],
      },
    ]);
  };

  const handleDeleteGroup = (groupId: string) => {
    if ((activeGroupAppointmentsMap.get(groupId) || []).length > 0) return;
    const groupToDelete = planGroups.find((g) => g.id === groupId);
    if (!groupToDelete) return;
    setPlanToDelete(groupToDelete);
  };

  const confirmDeleteGroup = () => {
    if (!planToDelete) return;
    if (planGroups.length <= 1) {
      // If deleting the only plan group, reset it to an empty plan
      setPlanGroups([
        {
          id: `group-${Date.now()}`,
          name: 'Plan 1',
          status: 'CREATED',
          confirmed: false,
          items: [],
        },
      ]);
    } else {
      setPlanGroups((prev) => prev.filter((g) => g.id !== planToDelete.id));
    }
    setPlanToDelete(null);
    success(t('common.deletedSuccess', 'Treatment plan removed successfully.'));
  };

  const handleGroupNameChange = (groupId: string, newName: string) => {
    if ((activeGroupAppointmentsMap.get(groupId) || []).length > 0) return;
    setPlanGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, name: newName } : g))
    );
  };

  const handlePlanStatusChange = async (groupId: string, newStatus: TreatmentPlanStatus) => {
    if (!patientId) return;
    const targetGroup = planGroups.find((g) => g.id === groupId);
    if (!targetGroup || targetGroup.status === newStatus) return;

    const previousGroups = planGroups;
    const isConfirmed =
      newStatus === 'ACCEPTED' || newStatus === 'IN_PROGRESS' || newStatus === 'COMPLETED';
    const nextGroups = planGroups.map((g) =>
      g.id === groupId ? { ...g, status: newStatus, confirmed: isConfirmed } : g
    );

    // Optimistically update UI immediately without waiting for Save Plan or page reload
    setPlanGroups(nextGroups);
    setData((prev) =>
      prev
        ? {
            ...prev,
            odontogram: {
              ...prev.odontogram,
              proposedPlan: {
                ...(prev.odontogram?.proposedPlan || {}),
                groups: nextGroups,
                grandTotal: nextGroups.reduce(
                  (gSum, g) => gSum + g.items.reduce((iSum, it) => iSum + (it.subtotal || 0), 0),
                  0
                ),
              },
            },
          }
        : prev
    );

    setStatusSavingGroupIds((prev) => ({ ...prev, [groupId]: true }));
    try {
      const res = await clinicOdontogramService.updateTreatmentPlanGroupStatus(
        patientId,
        groupId,
        {
          status: newStatus,
          planName: targetGroup.name,
          items: targetGroup.items,
        }
      );
      if (res?.proposedPlan) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                odontogram: {
                  ...prev.odontogram,
                  proposedPlan: res.proposedPlan,
                },
              }
            : prev
        );
      }
      const cfg = STATUS_CONFIG[newStatus];
      const statusLabel = cfg ? t(`patientTreatmentPlan.${cfg.labelKey}`, cfg.defaultLabel) : newStatus;
      success(
        t('patientTreatmentPlan.statusUpdatedSuccess', 'Treatment plan status updated to {{status}}.', {
          status: statusLabel,
        })
      );
    } catch (err: any) {
      console.error('Failed to update treatment plan status:', err);
      setPlanGroups(previousGroups);
      error(
        err?.response?.data?.message ||
          t('patientTreatmentPlan.statusUpdateFailed', 'Failed to update treatment plan status.')
      );
    } finally {
      setStatusSavingGroupIds((prev) => ({ ...prev, [groupId]: false }));
    }
  };

  // Add Service directly to a Group (Services dropdown starts empty until doctor chosen)
  const handleAddServiceToGroup = (groupId: string) => {
    if ((activeGroupAppointmentsMap.get(groupId) || []).length > 0) return;
    const newItem: ProposedItem = {
      id: `custom-srv-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      treatmentName: '',
      otTeethNumber: '',
      toothNumbers: [],
      quantity: 1,
      doctorId: '',
      serviceId: '',
      unitPrice: 0,
      subtotal: 0,
      isSelected: false,
    };
    setPlanGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, items: [...g.items, newItem] } : g))
    );
  };

  // Remove individual Service from a Group
  const handleRemoveServiceFromGroup = (groupId: string, itemId: string) => {
    if (activeItemAppointmentMap.has(itemId)) return;
    setInvalidItemIds((prev) => {
      if (!prev.has(itemId)) return prev;
      const next = new Set(prev);
      next.delete(itemId);
      return next;
    });
    setPlanGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.filter((it) => it.id !== itemId),
        };
      })
    );
  };

  // Status select options for SearchableSelect (Clean text with color dot, no duplicate badge)
  const statusSelectOptions: SearchableSelectOption[] = useMemo(() => {
    return (Object.keys(STATUS_CONFIG) as TreatmentPlanStatus[]).map((st) => {
      const cfg = STATUS_CONFIG[st];
      return {
        value: st,
        label: t(`patientTreatmentPlan.${cfg.labelKey}`, cfg.defaultLabel),
        icon: (
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              backgroundColor: cfg.color,
              display: 'inline-block',
              flexShrink: 0,
            }}
          />
        ),
      };
    });
  }, [t]);

  // Flat list of all items across all groups for duplicate detection
  const allPlanItems = useMemo(() => {
    return planGroups.flatMap((g) => g.items);
  }, [planGroups]);

  const normalizePlanTreatmentName = useCallback((name?: string | null): string => {
    return String(name || '')
      .replace(/\s*\([#\d\s,]+\)/g, '')
      .replace(/#\d+/g, '')
      .trim()
      .toLowerCase();
  }, []);

  const getItemToothNumberSet = useCallback((item: ProposedItem): Set<number> => {
    const teeth = new Set<number>();
    if (Array.isArray(item.toothNumbers)) {
      item.toothNumbers.forEach((n) => {
        const parsed = Number(n);
        if (Number.isInteger(parsed) && parsed > 0) teeth.add(parsed);
      });
    }
    if (item.otTeethNumber) {
      String(item.otTeethNumber)
        .split(/[\s,;]+/)
        .forEach((token) => {
          const cleaned = token.replace(/#/g, '').trim();
          if (!cleaned) return;
          const parsed = Number(cleaned);
          if (Number.isInteger(parsed) && parsed > 0) teeth.add(parsed);
        });
    }
    return teeth;
  }, []);

  // Treatment options for SearchableSelect: display teeth number along with name in dropdown ex: Corona #32, and only treatment name once selected
  const getTreatmentOptionsForItem = useCallback(
    (currentItemId: string, currentTreatmentName: string) => {
      const available: SearchableSelectOption[] = [];
      const alreadyAdded: SearchableSelectOption[] = [];
      const seenKeys = new Set<string>();

      treatments.forEach((tr) => {
        const rawName = tr.treatmentName || tr.treatment?.name || 'Treatment';
        const name = rawName.replace(/\s*\([#\d\s,]+\)/g, '').replace(/#\d+/g, '').trim();
        const normalizedName = normalizePlanTreatmentName(name);
        const toothNum = Number(tr.toothNumber);
        const cleanTooth = String(toothNum).replace(/#/g, '').trim();
        const dedupeKey = `${normalizedName}__${cleanTooth}`;
        if (seenKeys.has(dedupeKey)) return;
        seenKeys.add(dedupeKey);

        const val = cleanTooth ? `${name}__${cleanTooth}` : name;
        const optionLabel = cleanTooth ? `${name} #${cleanTooth}` : name;
        const selectedTriggerLabel = name;

        const isUsedElsewhere = allPlanItems.some(
          (it) =>
            it.id !== currentItemId &&
            normalizePlanTreatmentName(it.treatmentName) === normalizedName &&
            getItemToothNumberSet(it).has(toothNum)
        );

        if (isUsedElsewhere) {
          alreadyAdded.push({
            value: val,
            label: optionLabel,
            selectedLabel: selectedTriggerLabel,
            badge: t('patientTreatmentPlan.alreadySelected', 'Already selected'),
            badgeBg: 'rgba(239, 68, 68, 0.08)',
            badgeColor: '#dc2626',
            disabled: true,
          });
        } else {
          available.push({
            value: val,
            label: optionLabel,
            selectedLabel: selectedTriggerLabel,
          });
        }
      });

      // Fallback option for custom treatment names or legacy multi-tooth rows
      const cleanCurrentName = currentTreatmentName
        .replace(/\s*\([#\d\s,]+\)/g, '')
        .replace(/#\d+/g, '')
        .trim();
      const currentItem = allPlanItems.find((it) => it.id === currentItemId);
      const currentToothStr = (
        currentItem?.otTeethNumber ||
        (currentItem?.toothNumbers?.[0] ? String(currentItem.toothNumbers[0]) : '')
      )
        .replace(/#/g, '')
        .trim();
      const expectedCurrentVal = currentToothStr
        ? `${cleanCurrentName}__${currentToothStr}`
        : cleanCurrentName;
      const hasExactCurrentMatch = [...available, ...alreadyAdded].some(
        (o) => o.value === expectedCurrentVal || o.value === cleanCurrentName
      );

      if (cleanCurrentName && !hasExactCurrentMatch) {
        available.unshift({
          value: cleanCurrentName,
          label: cleanCurrentName,
          selectedLabel: cleanCurrentName,
        });
      }

      return [...available, ...alreadyAdded];
    },
    [treatments, allPlanItems, normalizePlanTreatmentName, getItemToothNumberSet, t]
  );

  const clearInvalidItem = (itemId: string) => {
    setInvalidItemIds((prev) => {
      if (!prev.has(itemId)) return prev;
      const next = new Set(prev);
      next.delete(itemId);
      return next;
    });
  };

  const handleItemTreatmentSelect = (groupId: string, itemId: string, val: string) => {
    if (activeItemAppointmentMap.has(itemId)) return;
    clearInvalidItem(itemId);
    const parts = val.includes('__') ? val.split('__') : val.split('__#');
    const tName = parts[0].replace(/\s*\([#\d\s,]+\)/g, '').replace(/#\d+/g, '').trim();
    const toothNum = parts[1] ? parseInt(parts[1].replace(/#/g, ''), 10) : undefined;

    const matchedTr = treatments.find(
      (tr) =>
        (tr.treatmentName || tr.treatment?.name || '').replace(/\s*\([#\d\s,]+\)/g, '').replace(/#\d+/g, '').trim() === tName &&
        (toothNum ? tr.toothNumber === toothNum : true)
    );

    const matchedClinicSrv = clinicServices.find(
      (s) => s.name.trim().toLowerCase() === tName.toLowerCase()
    );

    setPlanGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.map((it) => {
            if (it.id !== itemId) return it;
            const toothNumbers = toothNum ? [toothNum] : it.toothNumbers;
            const otTeethNumber = toothNum ? String(toothNum) : (it.otTeethNumber || '').replace(/#/g, '');
            const serviceId = it.serviceId || matchedClinicSrv?.id || '';
            const unitPrice = it.unitPrice || (matchedClinicSrv ? Number(matchedClinicSrv.price) : 0);
            return {
              ...it,
              treatmentName: tName,
              otTeethNumber,
              toothNumbers,
              serviceId,
              unitPrice,
              subtotal: it.quantity * unitPrice,
              color: matchedTr?.color || it.color,
            };
          }),
        };
      })
    );
  };

  // Treatment Item Field Handlers
  const handleItemTreatmentNameChange = (groupId: string, itemId: string, name: string) => {
    if (activeItemAppointmentMap.has(itemId)) return;
    clearInvalidItem(itemId);
    setPlanGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.map((it) => (it.id === itemId ? { ...it, treatmentName: name } : it)),
        };
      })
    );
  };

  const handleItemOtTeethChange = (groupId: string, itemId: string, otVal: string) => {
    if (activeItemAppointmentMap.has(itemId)) return;
    const parsed = otVal
      .split(/[\s,]+/)
      .map((s) => parseInt(s.replace(/#/g, ''), 10))
      .filter((n) => !isNaN(n) && n >= 11 && n <= 85);

    setPlanGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.map((it) =>
            it.id === itemId
              ? {
                  ...it,
                  otTeethNumber: otVal,
                  toothNumbers: parsed.length > 0 ? parsed : it.toothNumbers,
                }
              : it
          ),
        };
      })
    );
  };

  const handleItemDoctorChange = (groupId: string, itemId: string, doctorId: string) => {
    if (activeItemAppointmentMap.has(itemId)) return;
    clearInvalidItem(itemId);
    setPlanGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.map((it) => {
            if (it.id !== itemId) return it;
            return {
              ...it,
              doctorId,
              serviceId: '',
              unitPrice: 0,
              subtotal: 0,
            };
          }),
        };
      })
    );
  };

  const handleItemServiceChange = (groupId: string, itemId: string, serviceId: string) => {
    if (activeItemAppointmentMap.has(itemId)) return;
    clearInvalidItem(itemId);
    setPlanGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.map((it) => {
            if (it.id !== itemId) return it;
            const doc = doctors.find((d) => d.id === it.doctorId);
            const docSrv = doc?.services?.find((s) => s.serviceId === serviceId);
            const baseSrv = clinicServices.find((s) => s.id === serviceId);
            const price = Number(docSrv?.customPrice ?? docSrv?.basePrice ?? baseSrv?.price ?? 0);
            const srvName = baseSrv?.name || docSrv?.serviceName || '';
            return {
              ...it,
              serviceId,
              treatmentName: it.treatmentName ? it.treatmentName : srvName,
              unitPrice: price,
              subtotal: it.quantity * price,
            };
          }),
        };
      })
    );
  };

  const handleItemQtyChange = (groupId: string, itemId: string, qtyRaw: string) => {
    if (activeItemAppointmentMap.has(itemId)) return;
    clearInvalidItem(itemId);
    const qty = Math.max(1, parseInt(qtyRaw) || 1);
    setPlanGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.map((it) => {
            if (it.id !== itemId) return it;
            return {
              ...it,
              quantity: qty,
              subtotal: qty * it.unitPrice,
            };
          }),
        };
      })
    );
  };

  const handleItemUnitPriceChange = (groupId: string, itemId: string, priceRaw: string) => {
    if (activeItemAppointmentMap.has(itemId)) return;
    clearInvalidItem(itemId);
    const price = Math.max(0, parseFloat(priceRaw) || 0);
    setPlanGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.map((it) => {
            if (it.id !== itemId) return it;
            return {
              ...it,
              unitPrice: price,
              subtotal: it.quantity * price,
            };
          }),
        };
      })
    );
  };

  const handleItemSelectionToggle = (groupId: string, itemId: string) => {
    if (activeItemAppointmentMap.has(itemId)) return;
    setPlanGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.map((it) => (it.id === itemId ? { ...it, isSelected: !it.isSelected } : it)),
        };
      })
    );
  };

  const handleGroupSelectAllToggle = (groupId: string, selectAll: boolean) => {
    if ((activeGroupAppointmentsMap.get(groupId) || []).length > 0) return;
    setPlanGroups((prev) =>
      prev.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          items: g.items.map((it) => ({ ...it, isSelected: selectAll })),
        };
      })
    );
  };

  // Move Multiple Items Between Groups (Supports single or batch transfer)
  const handleMoveItems = (itemIds: string[], sourceGroupId: string, targetGroupId: string) => {
    if (sourceGroupId === targetGroupId || !itemIds.length) return;
    if ((activeGroupAppointmentsMap.get(targetGroupId) || []).length > 0) return;
    const unlockedIds = itemIds.filter((id) => !activeItemAppointmentMap.has(id));
    if (!unlockedIds.length) return;
    setPlanGroups((prev) => {
      const itemsToMove: ProposedItem[] = [];
      const updated = prev.map((g) => {
        if (g.id === sourceGroupId) {
          const remaining: ProposedItem[] = [];
          g.items.forEach((it) => {
            if (unlockedIds.includes(it.id)) {
              itemsToMove.push({ ...it, isSelected: false });
            } else {
              remaining.push(it);
            }
          });
          return { ...g, items: remaining };
        }
        return g;
      });

      if (!itemsToMove.length) return prev;

      return updated.map((g) => {
        if (g.id === targetGroupId) {
          return { ...g, items: [...g.items, ...itemsToMove] };
        }
        return g;
      });
    });
  };

  // Grand Total calculation
  const grandTotal = useMemo(() => {
    return planGroups.reduce(
      (gSum, g) => gSum + g.items.reduce((iSum, it) => iSum + (it.subtotal || 0), 0),
      0
    );
  }, [planGroups]);

  // Save Plan
  const handleSavePlan = async () => {
    if (!patientId) return;
    setSavingPlan(true);
    try {
      await clinicOdontogramService.saveProposedTreatmentPlan(patientId, {
        groups: planGroups,
        grandTotal,
      });
      await fetchPlanData({ silent: true });
      success(t('patientTreatmentPlan.planSavedSuccess', 'Treatment plans saved successfully.'));
    } catch (err: any) {
      console.error('Failed to save proposed plan:', err);
      error(
        err.response?.data?.message ||
          t('patientTreatmentPlan.planSaveFailed', 'Failed to save treatment plan.')
      );
    } finally {
      setSavingPlan(false);
    }
  };

  // Pre-appointment completeness validation (checks all rows at plan level, or target row at item level)
  const validateItemsForAppointment = (
    itemsToCheck: ProposedItem[],
    scope: 'GROUP' | 'ITEM',
    allGroupItems: ProposedItem[]
  ): boolean => {
    if (scope === 'GROUP' && allGroupItems.length === 0) {
      setInvalidItemIds(new Set());
      setValidationAlertData({
        title: t('patientTreatmentPlan.validationPopupTitle', 'Complete Required Service Fields'),
        instruction: t(
          'patientTreatmentPlan.validationNoServices',
          "This treatment plan has no services yet. Click '+ Add Service' and fill in all required columns before creating an appointment."
        ),
        emptyPlan: true,
        invalidRows: [],
      });
      return false;
    }

    const invalidRows: Array<{
      rowNumber: number;
      itemId: string;
      treatmentName: string;
      isEmptyRow: boolean;
      missingFields: string[];
    }> = [];
    const badIds = new Set<string>();

    itemsToCheck.forEach((it) => {
      const rowIdx = allGroupItems.findIndex((gItem) => gItem.id === it.id);
      const rowNumber = rowIdx >= 0 ? rowIdx + 1 : 1;

      const hasTreatment = Boolean(it.treatmentName && it.treatmentName.trim());
      const hasDoctor = Boolean(it.doctorId);
      const hasService = Boolean(it.serviceId);
      const hasQty = Boolean(it.quantity && Number(it.quantity) >= 1);
      const hasPrice = it.unitPrice !== undefined && it.unitPrice !== null && Number(it.unitPrice) > 0;

      const missingFields: string[] = [];
      if (!hasTreatment) missingFields.push(t('patientTreatmentPlan.validationFieldTreatment', 'Treatment'));
      if (!hasDoctor) missingFields.push(t('patientTreatmentPlan.validationFieldDoctor', 'Doctor'));
      if (!hasService) missingFields.push(t('patientTreatmentPlan.validationFieldService', 'Service'));
      if (!hasQty) missingFields.push(t('patientTreatmentPlan.validationFieldQty', 'Qty (min 1)'));
      if (!hasPrice) missingFields.push(t('patientTreatmentPlan.validationFieldPrice', 'Price (MXN > 0)'));

      if (missingFields.length > 0) {
        badIds.add(it.id);
        invalidRows.push({
          rowNumber,
          itemId: it.id,
          treatmentName: it.treatmentName?.trim() || '',
          isEmptyRow: !hasTreatment && !hasDoctor && !hasService,
          missingFields,
        });
      }
    });

    if (invalidRows.length > 0) {
      setInvalidItemIds(badIds);
      setValidationAlertData({
        title: t('patientTreatmentPlan.validationPopupTitle', 'Complete Required Service Fields'),
        instruction:
          scope === 'GROUP'
            ? t(
                'patientTreatmentPlan.validationPopupPlanInstruction',
                'All service rows in this treatment plan must have every required field filled before creating an appointment. Please complete the missing fields below or remove any empty rows.'
              )
            : t(
                'patientTreatmentPlan.validationPopupRowInstruction',
                'Please fill in all required fields for this service before scheduling an appointment.'
              ),
        invalidRows,
      });
      return false;
    }

    setInvalidItemIds(new Set());
    return true;
  };

  // Helper: Format services as numbered list for appointment notes
  const formatServicesForNotes = (services: ProposedItem[]): string => {
    return services
      .map((it, idx) => {
        const name = it.treatmentName || 'Treatment';
        const teeth = it.otTeethNumber
          ? ` (OT: ${it.otTeethNumber})`
          : it.toothNumbers && it.toothNumbers.length > 0
          ? ` (#${it.toothNumbers.join(', #')})`
          : '';
        return `${idx + 1}. ${name}${teeth}`;
      })
      .join('\n');
  };

  // Helper: Calculate end time from start + duration
  const calculateEndTime = (start: string, durationMins: number): string => {
    if (!start) return '';
    const [h, m] = start.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return '';
    const total = h * 60 + m + durationMins;
    return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  };

  // Helper: Fetch available slots for a doctor/date/duration
  const fetchAvailableSlots = async (docId: string, dateStr: string, duration: number) => {
    if (!docId || !dateStr) return [];
    try {
      const res = await api.get(
        `/clinic/appointments/working-hours/available-slots?doctorId=${docId}&date=${dateStr}&durationMinutes=${duration}`
      );
      const raw = res.data?.slots || [];
      return Array.isArray(raw)
        ? raw.map((s: any) =>
            typeof s === 'string'
              ? { startTime: s, endTime: calculateEndTime(s, duration), available: true }
              : { startTime: s.startTime, endTime: s.endTime, available: s.available !== false }
          )
        : [];
    } catch (err) {
      console.error('Failed to fetch available slots:', err);
      return [];
    }
  };

  // Load slots for single-mode
  const loadSingleSlots = async (docId: string, dateStr: string, duration: number) => {
    setSingleSlotsLoading(true);
    const slots = await fetchAvailableSlots(docId, dateStr, duration);
    setSingleSlots(slots);
    setSingleSlotsLoading(false);
  };

  // Load slots for a multi-doctor tab
  const loadMultiSlots = async (index: number, docId: string, dateStr: string, duration: number) => {
    setMultiDoctorAppts((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], loadingSlots: true };
      return copy;
    });
    const slots = await fetchAvailableSlots(docId, dateStr, duration);
    setMultiDoctorAppts((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], availableSlots: slots, loadingSlots: false };
      return copy;
    });
  };

  // Open Appointment Modal for a Group (Auto-divides across multiple doctors)
  const handleOpenApptModalForGroup = (group: ProposedGroup) => {
    if ((group.status || 'CREATED') !== 'ACCEPTED') {
      return;
    }

    // Validate ALL services in the treatment plan have all required fields filled
    if (!validateItemsForAppointment(group.items, 'GROUP', group.items)) {
      return;
    }

    // Filter out already scheduled services so only unscheduled services are booked
    const unscheduledItems = group.items.filter((it) => !activeItemAppointmentMap.has(it.id));
    if (unscheduledItems.length === 0) {
      return;
    }

    const selectedItems = unscheduledItems.filter((it) => it.isSelected);
    const targetItems = selectedItems.length > 0 ? selectedItems : unscheduledItems;

    // Group items by doctorId — IGNORE services without an assigned doctor
    const doctorMap = new Map<string, ProposedItem[]>();
    let ignoredCount = 0;
    targetItems.forEach((it) => {
      if (!it.doctorId) {
        ignoredCount++;
        return;
      }
      // Auto-resolve missing serviceId by matching treatmentName against clinicServices
      let itemToUse = it;
      if (!it.serviceId && it.treatmentName) {
        const matched = clinicServices.find(
          (cs) => cs.name?.toLowerCase().trim() === it.treatmentName?.toLowerCase().trim()
        );
        if (matched) {
          itemToUse = { ...it, serviceId: matched.id };
        }
      }
      if (!doctorMap.has(itemToUse.doctorId)) {
        doctorMap.set(itemToUse.doctorId, []);
      }
      doctorMap.get(itemToUse.doctorId)!.push(itemToUse);
    });

    setUnassignedCount(ignoredCount);

    // If NO services have an assigned doctor, show error
    if (doctorMap.size === 0) {
      error(
        t(
          'patientTreatmentPlan.noDoctorsAssignedToPlan',
          'None of the services in this plan have an assigned doctor. Please assign a doctor to schedule appointments.'
        )
      );
      return;
    }

    setActiveBookingContext({
      groupId: group.id,
      groupName: group.name,
      scope: 'GROUP',
    });

    const todayStr = new Date().toISOString().split('T')[0];
    const schedules: DoctorApptSchedule[] = [];

    doctorMap.forEach((services, docId) => {
      const doc = doctors.find((d) => d.id === docId);
      const docName = doc ? doc.name : t('common.unassignedDoctor', 'Doctor');
      const appointmentNotes = formatServicesForNotes(services);

      schedules.push({
        doctorId: docId,
        doctorName: docName,
        services,
        selected: true,
        date: todayStr,
        startTime: '',
        endTime: '',
        durationMinutes: 30,
        type: 'PROCEDURE',
        reason: '',
        notes: appointmentNotes,
        availableSlots: [],
        loadingSlots: false,
        status: 'idle',
        errorMessage: undefined,
        appointmentId: undefined,
      });
    });

    setMultiDoctorAppts(schedules);
    setActiveDocTabIdx(0);

    if (schedules.length === 1) {
      // Single doctor — use single-mode form
      setIsMultiDoctorModal(false);
      const s = schedules[0];
      setApptForm({
        doctorId: s.doctorId,
        date: s.date,
        startTime: '',
        endTime: '',
        durationMinutes: 30,
        type: 'PROCEDURE',
        reason: '',
        notes: s.notes,
      });
      setSingleSlots([]);
      loadSingleSlots(s.doctorId, s.date, 30);
    } else {
      setIsMultiDoctorModal(true);
      // Load slots for all doctors in parallel
      schedules.forEach((s, idx) => {
        loadMultiSlots(idx, s.doctorId, s.date, s.durationMinutes);
      });
    }

    setActiveApptMobileTab('form');
    setIsApptModalOpen(true);
  };

  // Open Appointment Modal for a single Item
  const handleOpenApptModalForItem = (item: ProposedItem, group: ProposedGroup) => {
    if ((group.status || 'CREATED') !== 'ACCEPTED') {
      return;
    }
    if (activeItemAppointmentMap.has(item.id)) {
      return;
    }

    // Validate all required fields on this individual service row
    if (!validateItemsForAppointment([item], 'ITEM', group.items)) {
      return;
    }

    const docId = item.doctorId || '';
    let itemToUse = item;
    if (!item.serviceId && item.treatmentName) {
      const matched = clinicServices.find(
        (cs) => cs.name?.toLowerCase().trim() === item.treatmentName?.toLowerCase().trim()
      );
      if (matched) {
        itemToUse = { ...item, serviceId: matched.id };
      }
    }

    setActiveBookingContext({
      groupId: group.id,
      groupName: group.name,
      scope: 'ITEM',
    });

    const todayStr = new Date().toISOString().split('T')[0];
    const appointmentNotes = formatServicesForNotes([itemToUse]);
    const docName = doctors.find((d) => d.id === docId)?.name || t('common.unassignedDoctor', 'Doctor');

    setIsMultiDoctorModal(false);
    setMultiDoctorAppts([{
      doctorId: docId,
      doctorName: docName,
      services: [itemToUse],
      selected: true,
      date: todayStr,
      startTime: '',
      endTime: '',
      durationMinutes: 30,
      type: 'PROCEDURE',
      reason: '',
      notes: appointmentNotes,
      availableSlots: [],
      loadingSlots: false,
      status: 'idle',
    }]);
    setUnassignedCount(0);
    setApptForm({
      doctorId: docId,
      date: todayStr,
      startTime: '',
      endTime: '',
      durationMinutes: 30,
      type: 'PROCEDURE',
      reason: '',
      notes: appointmentNotes,
    });
    setSingleSlots([]);
    loadSingleSlots(docId, todayStr, 30);
    setActiveApptMobileTab('form');
    setIsApptModalOpen(true);
  };

  // Update a specific schedule draft in multi-doctor mode
  const handleUpdateDoctorApptSchedule = (
    index: number,
    field: keyof DoctorApptSchedule,
    value: any
  ) => {
    setMultiDoctorAppts((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  // Submit Appointment(s) — with pre-booking plan sync & Promise.allSettled for resilience
  const handleSubmitAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientId) return;

    const ensurePlanSynced = async () => {
      await clinicOdontogramService.saveProposedTreatmentPlan(patientId, {
        groups: planGroups,
        grandTotal,
      });
    };

    if (isMultiDoctorModal) {
      const activeSchedules = multiDoctorAppts.filter(
        (s) => s.selected && s.status !== 'success'
      );
      if (!activeSchedules.length) {
        error(
          t(
            'patientTreatmentPlan.selectAtLeastOneAppt',
            'Please select at least one doctor appointment to schedule.'
          )
        );
        return;
      }

      for (const s of activeSchedules) {
        if (!s.doctorId) {
          error(t('patientTreatmentPlan.selectDoctor', 'Please ensure all scheduled appointments have an assigned doctor.'));
          return;
        }
        if (!s.date || !s.startTime) {
          error(
            t('patientTreatmentPlan.selectSlotForDoctor', 'Please select an available time slot for {{doctorName}}.', {
              doctorName: s.doctorName,
            })
          );
          const tabIdx = multiDoctorAppts.findIndex((x) => x.doctorId === s.doctorId);
          if (tabIdx >= 0) setActiveDocTabIdx(tabIdx);
          return;
        }
      }

      // Mark active ones as saving
      setMultiDoctorAppts((prev) =>
        prev.map((s) =>
          s.selected && s.status !== 'success'
            ? { ...s, status: 'saving' as const, errorMessage: undefined }
            : s
        )
      );
      setApptSubmitting(true);

      try {
        await ensurePlanSynced();
      } catch (syncErr: any) {
        setApptSubmitting(false);
        setMultiDoctorAppts((prev) =>
          prev.map((s) => (s.status === 'saving' ? { ...s, status: 'idle' as const } : s))
        );
        error(
          syncErr?.response?.data?.message ||
            t('patientTreatmentPlan.planSaveFailed', 'Failed to synchronize treatment plan before scheduling.')
        );
        return;
      }

      const results = await Promise.allSettled(
        activeSchedules.map((s) => {
          const serviceIds = (s.services || []).map((srv) => srv.serviceId).filter(Boolean);
          const treatmentPlanItemIds = (s.services || []).map((srv) => srv.id).filter(Boolean);
          const expectedAmount = (s.services || []).reduce(
            (sum, srv) => sum + Number(srv.unitPrice || 0) * (srv.quantity || 1),
            0
          );
          return api.post('/clinic/appointments', {
            patientId,
            doctorId: s.doctorId,
            date: s.date,
            startTime: s.startTime,
            endTime: s.endTime || calculateEndTime(s.startTime, s.durationMinutes),
            durationMinutes: s.durationMinutes,
            type: s.type,
            reason: s.reason,
            notes: s.notes,
            serviceIds,
            expectedAmount: expectedAmount > 0 ? expectedAmount : undefined,
            patientOdontogramId: data?.odontogram?.id,
            treatmentPlanGroupId: activeBookingContext?.groupId,
            treatmentPlanGroupName: activeBookingContext?.groupName,
            treatmentPlanItemIds,
            treatmentPlanScope: activeBookingContext?.scope || 'GROUP',
          });
        })
      );

      let successCount = 0;
      let failCount = 0;

      setMultiDoctorAppts((prev) => {
        const copy = [...prev];
        activeSchedules.forEach((s, i) => {
          const idx = copy.findIndex((x) => x.doctorId === s.doctorId && x.status === 'saving');
          if (idx === -1) return;
          if (results[i].status === 'fulfilled') {
            copy[idx] = {
              ...copy[idx],
              status: 'success',
              appointmentId: (results[i] as any).value?.data?.id,
              errorMessage: undefined,
            };
            successCount++;
          } else {
            const reason = (results[i] as any).reason;
            copy[idx] = {
              ...copy[idx],
              status: 'error',
              errorMessage:
                reason?.response?.data?.message || reason?.message || 'Unknown error',
            };
            failCount++;
          }
        });
        return copy;
      });

      setApptSubmitting(false);

      if (successCount > 0) {
        await fetchPlanData({ silent: true });
      }

      if (failCount === 0) {
        success(t('clinicAppointments.createSuccess', 'Appointments scheduled successfully.'));
        setIsApptModalOpen(false);
      } else if (successCount > 0) {
        error(
          t(
            'patientTreatmentPlan.partialSuccess',
            'Some appointments were scheduled. Please resolve errors below and retry.'
          )
        );
        const firstErrIdx = multiDoctorAppts.findIndex(
          (s) => s.selected && s.status !== 'success'
        );
        if (firstErrIdx >= 0) setActiveDocTabIdx(firstErrIdx);
      } else {
        error(t('clinicAppointments.createFailed', 'Failed to schedule appointment.'));
      }
      return;
    }

    // Single appointment creation
    if (!apptForm.doctorId) {
      error(t('patientTreatmentPlan.selectDoctor', 'Please select a doctor.'));
      return;
    }
    if (!apptForm.date || !apptForm.startTime) {
      error(t('clinicAppointments.fillRequired', 'Please fill in all required date and time fields.'));
      return;
    }

    const singleServices = multiDoctorAppts[0]?.services || [];
    const serviceIds = singleServices.map((srv) => srv.serviceId).filter(Boolean);
    const treatmentPlanItemIds = singleServices.map((srv) => srv.id).filter(Boolean);
    const expectedAmount = singleServices.reduce(
      (sum, srv) => sum + Number(srv.unitPrice || 0) * (srv.quantity || 1),
      0
    );

    setApptSubmitting(true);
    try {
      await ensurePlanSynced();
      await api.post('/clinic/appointments', {
        patientId,
        doctorId: apptForm.doctorId,
        date: apptForm.date,
        startTime: apptForm.startTime,
        endTime: apptForm.endTime || calculateEndTime(apptForm.startTime, apptForm.durationMinutes),
        durationMinutes: apptForm.durationMinutes,
        type: apptForm.type,
        reason: apptForm.reason,
        notes: apptForm.notes,
        serviceIds,
        expectedAmount: expectedAmount > 0 ? expectedAmount : undefined,
        patientOdontogramId: data?.odontogram?.id,
        treatmentPlanGroupId: activeBookingContext?.groupId,
        treatmentPlanGroupName: activeBookingContext?.groupName,
        treatmentPlanItemIds,
        treatmentPlanScope: activeBookingContext?.scope || 'GROUP',
      });
      await fetchPlanData({ silent: true });
      success(t('clinicAppointments.createSuccess', 'Appointment scheduled successfully.'));
      setIsApptModalOpen(false);
    } catch (err: any) {
      console.error('Failed to create appointment:', err);
      error(
        err.response?.data?.message ||
          t('clinicAppointments.createFailed', 'Failed to schedule appointment.')
      );
    } finally {
      setApptSubmitting(false);
    }
  };

  // Distinct Treatment Options for filtering
  interface TreatmentOption {
    id: string;
    name: string;
    color?: string;
    count: number;
  }

  const treatmentOptions = useMemo<TreatmentOption[]>(() => {
    if (!treatments.length) return [];
    const map = new Map<string, { name: string; color?: string; count: number }>();
    treatments.forEach((t) => {
      const name = t.treatmentName || t.treatment?.name || 'Treatment';
      const existing = map.get(name);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(name, {
          name,
          color: t.color || t.treatment?.color,
          count: 1,
        });
      }
    });

    const list = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
    return [
      {
        id: 'all',
        name: t('patientTreatmentPlan.allTreatments', 'All Treatments'),
        color: undefined,
        count: treatments.length,
      },
      ...list.map((it) => ({
        id: it.name,
        name: it.name,
        color: it.color,
        count: it.count,
      })),
    ];
  }, [treatments, t]);

  // Active treatments filtered by selected treatment plan
  const activeTreatments = useMemo(() => {
    if (selectedTreatment === 'all') return treatments;
    return treatments.filter(
      (tr) => (tr.treatmentName || tr.treatment?.name || 'Treatment') === selectedTreatment,
    );
  }, [treatments, selectedTreatment]);

  // 4 Quadrants Anatomical Grouping
  interface QuadrantSummary {
    key: ToothQuadrant;
    label: string;
    subLabel: string;
    arch: 'MAXILLA' | 'MANDIBLE';
    side: 'RIGHT' | 'LEFT';
    totalCount: number;
    anterior: PatientOdontogramTreatmentItem[];
    posterior: PatientOdontogramTreatmentItem[];
  }

  const quadrantsData = useMemo<QuadrantSummary[]>(() => {
    const qMap: Record<ToothQuadrant, { anterior: PatientOdontogramTreatmentItem[]; posterior: PatientOdontogramTreatmentItem[] }> = {
      Q1: { anterior: [], posterior: [] },
      Q2: { anterior: [], posterior: [] },
      Q3: { anterior: [], posterior: [] },
      Q4: { anterior: [], posterior: [] },
    };

    activeTreatments.forEach((tr) => {
      const { zone, quadrant } = getToothZoneAndQuadrant(tr.toothNumber);
      if (zone === 'POSTERIOR') {
        qMap[quadrant].posterior.push(tr);
      } else {
        qMap[quadrant].anterior.push(tr);
      }
    });

    (['Q1', 'Q2', 'Q3', 'Q4'] as ToothQuadrant[]).forEach((qKey) => {
      qMap[qKey].anterior.sort((a, b) => a.toothNumber - b.toothNumber);
      qMap[qKey].posterior.sort((a, b) => a.toothNumber - b.toothNumber);
    });

    return [
      {
        key: 'Q1',
        label: t('patientTreatmentPlan.quadrant1', 'Quadrant 1'),
        subLabel: t('patientTreatmentPlan.quadrant1Sub', 'Upper Right (Maxilla)'),
        arch: 'MAXILLA',
        side: 'RIGHT',
        totalCount: qMap.Q1.anterior.length + qMap.Q1.posterior.length,
        anterior: qMap.Q1.anterior,
        posterior: qMap.Q1.posterior,
      },
      {
        key: 'Q2',
        label: t('patientTreatmentPlan.quadrant2', 'Quadrant 2'),
        subLabel: t('patientTreatmentPlan.quadrant2Sub', 'Upper Left (Maxilla)'),
        arch: 'MAXILLA',
        side: 'LEFT',
        totalCount: qMap.Q2.anterior.length + qMap.Q2.posterior.length,
        anterior: qMap.Q2.anterior,
        posterior: qMap.Q2.posterior,
      },
      {
        key: 'Q4',
        label: t('patientTreatmentPlan.quadrant4', 'Quadrant 4'),
        subLabel: t('patientTreatmentPlan.quadrant4Sub', 'Lower Right (Mandible)'),
        arch: 'MANDIBLE',
        side: 'RIGHT',
        totalCount: qMap.Q4.anterior.length + qMap.Q4.posterior.length,
        anterior: qMap.Q4.anterior,
        posterior: qMap.Q4.posterior,
      },
      {
        key: 'Q3',
        label: t('patientTreatmentPlan.quadrant3', 'Quadrant 3'),
        subLabel: t('patientTreatmentPlan.quadrant3Sub', 'Lower Left (Mandible)'),
        arch: 'MANDIBLE',
        side: 'LEFT',
        totalCount: qMap.Q3.anterior.length + qMap.Q3.posterior.length,
        anterior: qMap.Q3.anterior,
        posterior: qMap.Q3.posterior,
      },
    ];
  }, [activeTreatments, t]);


  if (loading) {
    return (
      <div className="min-h-[400px] flex flex-col items-center justify-center gap-3 p-8 text-light-on-surface-variant">
        <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
        <span className="font-body text-body-md font-medium">
          {t('patientTreatmentPlan.loading', 'Loading patient treatment plan...')}
        </span>
      </div>
    );
  }

  if (!patient) {
    return (
      <div className="flex flex-col gap-5 py-4">
        <div>
          <button
            type="button"
            onClick={() => navigate('/clinic/patients')}
            className="ui-btn-secondary"
          >
            <AppIcon name="arrow_back" size="sm" />
            <span>{t('patientTreatmentPlan.backToPatients', 'Back to Patients')}</span>
          </button>
        </div>
        <AlertBanner
          variant="danger"
          title={t('patientTreatmentPlan.notFound', 'Patient data not found.')}
        />
      </div>
    );
  }

  // Full-Page Print Preview Mode (No popup, clean dedicated page view)
  if (viewMode === 'print-preview') {
    return (
      <TreatmentPlanPrintView
        onBack={() => setViewMode('plan')}
        clinicName={user?.activeTenant?.name}
        patient={patient}
        treatments={treatments}
        planGroups={planGroups}
        doctors={doctors}
        clinicServices={clinicServices}
        grandTotal={grandTotal}
      />
    );
  }

  const renderQuadrantCard = (q: (typeof quadrantsData)[number]) => {
    const hasItems = q.totalCount > 0;
    const zones = [
      {
        key: 'posterior' as const,
        title: t('patientTreatmentPlan.posteriorZone', 'Posterior (Premolars & Molars)'),
        items: q.posterior,
      },
      {
        key: 'anterior' as const,
        title: t('patientTreatmentPlan.anteriorZone', 'Anterior (Incisors & Canines)'),
        items: q.anterior,
      },
    ].filter((z) => z.items.length > 0);

    return (
      <div
        key={q.key}
        className={`rounded-lg overflow-hidden flex flex-col transition-colors duration-state-change ${
          hasItems
            ? 'bg-light-surface border border-hairline-border shadow-bento'
            : 'bg-light-surface-container-low border border-dashed border-hairline-border'
        }`}
      >
        {/* Card Header */}
        <div
          className={`px-4 py-3 border-b border-hairline-border flex items-center justify-between gap-2 ${
            hasItems ? 'bg-light-primary/5' : ''
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`px-2 py-0.5 rounded-sm font-label text-label-sm font-bold text-light-on-primary tracking-wide shrink-0 ${
                hasItems ? 'bg-light-primary' : 'bg-light-on-surface-variant'
              }`}
            >
              {q.key}
            </span>
            <div className="min-w-0">
              <div className="font-headline text-body-md font-bold text-light-on-surface truncate">
                {q.label}
              </div>
              <div className="font-body text-[11px] text-light-on-surface-variant truncate">
                {q.subLabel}
              </div>
            </div>
          </div>

          <StageBadge variant={hasItems ? 'emerald' : 'slate'} size="sm">
            {q.totalCount}{' '}
            {q.totalCount === 1
              ? t('patientTreatmentPlan.procedure', 'procedure')
              : t('patientTreatmentPlan.procedures', 'procedures')}
          </StageBadge>
        </div>

        {/* Card Body */}
        <div className="p-4 flex-1 flex flex-col gap-3">
          {!hasItems ? (
            <div className="py-6 px-3 text-center text-light-on-surface-variant font-body text-body-sm flex flex-col items-center justify-center gap-1.5">
              <ToothIcon size={22} color="currentColor" />
              <span>
                {t(
                  'patientTreatmentPlan.noProceduresInQuad',
                  'No planned procedures in this quadrant'
                )}
              </span>
            </div>
          ) : (
            zones.map((zone) => (
              <div key={zone.key}>
                <div className="font-label text-[11px] uppercase tracking-wider font-bold text-light-on-surface-variant mb-2 flex items-center justify-between">
                  <span>{zone.title}</span>
                  <span className="text-light-on-surface font-semibold">({zone.items.length})</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {zone.items.map((item) => {
                    const statusKey =
                      item.status === 'COMPLETED'
                        ? 'statusCompleted'
                        : item.status === 'IN_PROGRESS'
                        ? 'statusInProgress'
                        : item.status === 'CANCELLED'
                        ? 'statusCancelled'
                        : 'statusPlanned';
                    const badgeVariant: StageVariant =
                      item.status === 'COMPLETED'
                        ? 'emerald'
                        : item.status === 'IN_PROGRESS'
                        ? 'amber'
                        : item.status === 'CANCELLED'
                        ? 'rose'
                        : 'blue';

                    return (
                      <div
                        key={item.id}
                        className="px-2.5 py-1.5 rounded-md bg-light-surface-container-low border border-hairline-border inline-flex items-center gap-2 flex-1 min-w-[150px] max-w-full"
                      >
                        <span className="font-mono text-[12px] font-bold px-1.5 py-0.5 rounded-sm bg-light-surface border border-hairline-border text-light-on-surface shrink-0">
                          #{item.toothNumber}
                        </span>
                        <span className="font-body text-[12px] text-light-on-surface-variant shrink-0 whitespace-nowrap">
                          {getSurfaceDisplayName(item.surface, item.toothNumber)}
                        </span>
                        <div className="inline-flex items-center gap-1.5 min-w-0">
                          {item.color && (
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: item.color }}
                            />
                          )}
                          <span
                            className="font-body text-[12.5px] font-semibold text-light-on-surface truncate"
                            title={item.treatmentName}
                          >
                            {item.treatmentName}
                          </span>
                        </div>

                        {item.status && item.status !== 'PLANNED' && (
                          <StageBadge
                            variant={badgeVariant}
                            size="sm"
                            className="ml-auto shrink-0"
                          >
                            {t(`patientTreatmentPlan.${statusKey}`, item.status)}
                          </StageBadge>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5 pb-6">
      {/* ─── Top Header & Navigation Bar ─── */}
      <PageHeader
        title={t('patientTreatmentPlan.pageTitle', 'Treatment Plan')}
        subtitle={t('patientTreatmentPlan.summarySubtitle', 'Counts of clinical treatment per zone')}
        leadingIcon={
          <Tooltip content={t('patientTreatmentPlan.backToPatients', 'Back to Patients')}>
            <button
              type="button"
              onClick={() => navigate('/clinic/patients')}
              className="ui-btn-secondary !px-2.5 !min-h-[40px] !min-w-[40px]"
              aria-label={t('patientTreatmentPlan.backToPatients', 'Back to Patients')}
            >
              <AppIcon name="arrow_back" size="sm" />
            </button>
          </Tooltip>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              className="ui-btn-secondary flex-1 sm:flex-initial border-stage-blue-border bg-stage-blue-bg/40 text-light-primary hover:bg-stage-blue-bg/70"
              onClick={() => setIsAddNoteOpen(true)}
            >
              <AppIcon name="description" size="sm" className="text-light-primary" />
              <span>{t('patientTreatmentPlan.addNote', 'Add Note')}</span>
            </button>

            <button
              type="button"
              className="ui-btn-secondary flex-1 sm:flex-initial border-stage-blue-border bg-stage-blue-bg/40 text-light-primary hover:bg-stage-blue-bg/70"
              onClick={() => navigate(`/clinic/patients/${patient?.id}/odontogram`)}
            >
              <ToothIcon size={16} />
              <span>{t('patientTreatmentPlan.viewOdontogram', 'View Odontogram')}</span>
            </button>

            <button
              type="button"
              className="ui-btn-primary flex-1 sm:flex-initial"
              onClick={() => setViewMode('print-preview')}
            >
              <AppIcon name="print" size="sm" />
              <span>{t('patientTreatmentPlan.printPlan', 'Print Plan')}</span>
            </button>
          </div>
        }
      />

      {/* ─── Patient Header: Name, Contact & Essential Medical Alerts ─── */}
      <BentoCard padding="md" radius="xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Patient Name & Record Number */}
          <div className="flex items-center gap-3 min-w-[220px]">
            <div className="w-11 h-11 rounded-lg bg-light-primary/10 text-light-primary flex items-center justify-center shrink-0">
              <AppIcon name="person" size="lg" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-label text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                  {t('patientTreatmentPlan.name', 'Patient Name')}
                </span>
                {patient?.recordNumber && (
                  <StageBadge variant="slate" size="sm" mono>
                    #{patient.recordNumber}
                  </StageBadge>
                )}
              </div>
              <div className="font-headline text-title-md sm:text-headline-md font-bold text-light-on-surface mt-0.5">
                {patientFullName || t('common.unnamed', 'Unnamed Patient')}
              </div>
            </div>
          </div>

          {/* Contact Details (Phone & Email) */}
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-md bg-slate-well border border-hairline-border text-light-on-surface-variant flex items-center justify-center shrink-0">
                <AppIcon name="call" size="xs" />
              </div>
              <div>
                <div className="font-label text-[10.5px] font-bold uppercase text-light-on-surface-variant">
                  {t('patientTreatmentPlan.phone', 'Phone')}
                </div>
                <div className="font-body text-body-sm font-semibold text-light-on-surface">
                  {patient?.phoneNumber
                    ? `${patient.phoneCountryCode || '+52'} ${patient.phoneNumber}`
                    : '—'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-md bg-slate-well border border-hairline-border text-light-on-surface-variant flex items-center justify-center shrink-0">
                <AppIcon name="mail" size="xs" />
              </div>
              <div>
                <div className="font-label text-[10.5px] font-bold uppercase text-light-on-surface-variant">
                  {t('patientTreatmentPlan.email', 'Email')}
                </div>
                <div className="font-body text-body-sm font-semibold text-light-on-surface break-all">
                  {patient?.email || '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Important Medical Information (Allergies & Medications) */}
          <div className="flex flex-wrap items-center gap-2.5">
            {patient?.allergies ? (
              <div
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-stage-rose-bg border border-stage-rose-border text-stage-rose-text font-label text-label-md font-semibold"
                title={patient.allergies}
              >
                <AppIcon name="warning" size="xs" className="shrink-0" />
                <span>
                  <strong>{t('patientTreatmentPlan.allergies', 'Allergies')}:</strong>{' '}
                  {patient.allergies}
                </span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-stage-emerald-bg border border-stage-emerald-border text-stage-emerald-text font-label text-label-md font-semibold">
                <AppIcon name="verified_user" size="xs" className="shrink-0" />
                <span>{t('patientTreatmentPlan.noKnownAllergies', 'No known allergies')}</span>
              </div>
            )}

            {patient?.medications ? (
              <div
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-stage-amber-bg border border-stage-amber-border text-stage-amber-text font-label text-label-md font-semibold"
                title={patient.medications}
              >
                <AppIcon name="medication" size="xs" className="shrink-0" />
                <span>
                  <strong>{t('patientTreatmentPlan.medications', 'Medications')}:</strong>{' '}
                  {patient.medications}
                </span>
              </div>
            ) : null}
          </div>
        </div>
      </BentoCard>

      {/* ─── Main Section: Treatments Summary (by Quadrant) ─── */}
      <BentoCard padding="none" radius="xl" className="overflow-hidden">
        {/* Section Header with Expand / Collapse Toggle (Collapsed by default) */}
        <div
          onClick={() => setSummaryExpanded((prev) => !prev)}
          className={`px-4 sm:px-5 py-4 flex items-center justify-between flex-wrap gap-3 cursor-pointer bg-light-surface hover:bg-slate-well/40 transition-colors duration-state-change select-none ${
            summaryExpanded ? 'border-b border-hairline-border' : ''
          }`}
          role="button"
          tabIndex={0}
          aria-expanded={summaryExpanded}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSummaryExpanded((prev) => !prev);
            }
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-slate-well border border-hairline-border flex items-center justify-center text-light-on-surface shrink-0">
              <AppIcon name="grid_view" size="md" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0">
                  {t('patientTreatmentPlan.summaryTitle', 'Treatments Summary (by Quadrant)')}
                </h2>
                <StageBadge variant={treatments.length > 0 ? 'emerald' : 'slate'} size="sm">
                  {treatments.length}{' '}
                  {treatments.length === 1
                    ? t('patientTreatmentPlan.procedure', 'procedure')
                    : t('patientTreatmentPlan.procedures', 'procedures')}
                </StageBadge>
              </div>
              <div className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                {t('patientTreatmentPlan.summarySubtitle', 'Counts of clinical treatment per zone')}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSummaryExpanded((prev) => !prev);
            }}
            className="ui-btn-secondary !min-h-[40px]"
            aria-label={
              summaryExpanded
                ? t('patientTreatmentPlan.collapseSummary', 'Collapse Summary')
                : t('patientTreatmentPlan.expandSummary', 'Expand Summary')
            }
          >
            <span>
              {summaryExpanded
                ? t('patientTreatmentPlan.hideSummary', 'Hide Summary')
                : t('patientTreatmentPlan.showSummary', 'Show Summary')}
            </span>
            <AppIcon
              name={summaryExpanded ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}
              size="sm"
            />
          </button>
        </div>

        {/* Collapsible Content */}
        {summaryExpanded && (
          <>
            {treatments.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon="grid_on"
                  title={t(
                    'patientTreatmentPlan.noTreatmentsFound',
                    'No treatments marked on the odontogram yet.'
                  )}
                />
              </div>
            ) : (
              <>
                {/* ─── Interactive Treatment Selector Bar ─── */}
                <div className="px-4 sm:px-5 py-3.5 bg-light-surface-container-low border-b border-hairline-border flex flex-col gap-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="font-label text-label-sm uppercase tracking-wider font-bold text-light-on-surface">
                      {t('patientTreatmentPlan.filterByTreatment', 'Filter by Treatment Plan:')}
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      {activeTreatments.length}{' '}
                      {activeTreatments.length === 1
                        ? t('patientTreatmentPlan.procedure', 'procedure')
                        : t('patientTreatmentPlan.procedures', 'procedures')}
                    </span>
                  </div>

                  {/* Treatment Filter Chips */}
                  <div className="flex items-center gap-2 flex-wrap">
                    {treatmentOptions.map((opt) => {
                      const isSelected = selectedTreatment === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSelectedTreatment(opt.id)}
                          className={`inline-flex items-center gap-2 min-h-[36px] px-3.5 py-1.5 rounded-full font-label text-label-md transition-all duration-state-change ${
                            isSelected
                              ? 'bg-light-primary text-light-on-primary font-bold shadow-bento border border-light-primary'
                              : 'bg-light-surface text-light-on-surface font-medium border border-hairline-border hover:bg-slate-well'
                          }`}
                        >
                          {opt.color && (
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: isSelected ? '#ffffff' : opt.color }}
                            />
                          )}
                          <span>{opt.name}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
                              isSelected
                                ? 'bg-white/20 text-light-on-primary'
                                : 'bg-slate-well text-light-on-surface-variant'
                            }`}
                          >
                            {opt.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* ─── Interactive 4-Quadrant Anatomical Dental Chart ─── */}
                <div className="p-4 sm:p-5 flex flex-col gap-4">
                  {/* Upper Arch Label & Midline orientation */}
                  <div className="flex items-center justify-between flex-wrap gap-2 px-1">
                    <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-primary">
                      ▲ {t('patientTreatmentPlan.upperArch', 'Maxilla (Upper Arch)')}
                    </span>
                    <span className="font-body text-[11px] text-light-on-surface-variant italic">
                      {t('patientTreatmentPlan.patientRight', 'Patient Right')} ⟵{' '}
                      {t('patientTreatmentPlan.midline', 'Dental Midline')} ⟶{' '}
                      {t('patientTreatmentPlan.patientLeft', 'Patient Left')}
                    </span>
                  </div>

                  {/* Upper Row: Q1 & Q2 */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {quadrantsData
                      .filter((q) => q.arch === 'MAXILLA')
                      .map((q) => renderQuadrantCard(q))}
                  </div>

                  {/* Anatomical Arch Separation Line / Dental Midline */}
                  <div className="relative my-2 border-t-2 border-dashed border-hairline-border">
                    <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-light-surface px-3.5 py-0.5 rounded-full border border-hairline-border font-label text-[10.5px] font-bold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                      {t('patientTreatmentPlan.midline', 'Dental Midline & Occlusal Plane')}
                    </span>
                  </div>

                  {/* Lower Arch Label */}
                  <div className="flex items-center justify-between px-1">
                    <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-primary">
                      ▼ {t('patientTreatmentPlan.lowerArch', 'Mandible (Lower Arch)')}
                    </span>
                  </div>

                  {/* Lower Row: Q4 & Q3 */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {quadrantsData
                      .filter((q) => q.arch === 'MANDIBLE')
                      .map((q) => renderQuadrantCard(q))}
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </BentoCard>

      {/* ─── Proposed Treatment Plan Section (Requirement 1 - 5) ─── */}
      <BentoCard padding="none" radius="xl">
        {/* ─── Section Header ─── */}
        <div className="px-4 sm:px-5 py-4 border-b border-hairline-border rounded-t-xl flex items-center justify-between flex-wrap gap-3 bg-light-surface">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-slate-well border border-hairline-border flex items-center justify-center text-light-on-surface shrink-0">
              <AppIcon name="description" size="md" />
            </div>
            <div className="min-w-0">
              <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0">
                {t('patientTreatmentPlan.proposedPlanTitle', 'Treatment Plans')}
              </h2>
              <div className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                {t(
                  'patientTreatmentPlan.proposedPlanSubtitle',
                  'Group treatments into plans to discuss them with the patient. Each plan organizes services and appointments.'
                )}
              </div>
            </div>
          </div>

          {/* Audit History & Add Treatment Plan Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              className="ui-btn-secondary flex-1 sm:flex-initial"
              onClick={() => setAuditModalState({ isOpen: true, groupId: 'ALL' })}
            >
              <AppIcon name="history" size="sm" className="text-light-primary" />
              <span>{t('patientTreatmentPlan.auditHistory', 'Audit History')}</span>
            </button>

            <button
              type="button"
              onClick={handleAddPlanGroup}
              className="ui-btn-primary flex-1 sm:flex-initial"
            >
              <AppIcon name="add" size="sm" />
              <span>{t('patientTreatmentPlan.addTreatmentPlan', 'New Treatment Plan')}</span>
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 flex flex-col gap-5">
          {/* ─── Groups List (Treatment Plans) ─── */}
          {planGroups.length === 0 ? (
            <EmptyState
              icon="description"
              title={t(
                'patientTreatmentPlan.noTreatmentsInPlan',
                'No planned treatments to organize yet. Mark treatments on the Odontogram or click "+ New Treatment Plan" below.'
              )}
              action={
                <button
                  type="button"
                  onClick={handleAddPlanGroup}
                  className="ui-btn-primary"
                >
                  <AppIcon name="add" size="sm" />
                  <span>{t('patientTreatmentPlan.addTreatmentPlan', 'New Treatment Plan')}</span>
                </button>
              }
            />
          ) : (
            <div className="flex flex-col gap-5">
              {planGroups.map((group) => {
                const isDragOver = dragOverGroupId === group.id;
                const groupAppts = activeGroupAppointmentsMap.get(group.id) || [];
                const hasActiveAppt = groupAppts.length > 0;
                const unscheduledItems = group.items.filter(
                  (it) => !activeItemAppointmentMap.has(it.id)
                );
                const selectedCount = group.items.filter(
                  (it) => it.isSelected && !activeItemAppointmentMap.has(it.id)
                ).length;
                const currentStatus = group.status || 'CREATED';
                const statusCfg = STATUS_CONFIG[currentStatus] || STATUS_CONFIG.CREATED;
                const statusLabel = t(
                  `patientTreatmentPlan.${statusCfg.labelKey}`,
                  statusCfg.defaultLabel
                );
                const isAccepted = currentStatus === 'ACCEPTED';
                const isStatusSaving = Boolean(statusSavingGroupIds[group.id]);
                const createApptDisabledReason = t(
                  'patientTreatmentPlan.createAppointmentDisabledStatus',
                  'Treatment plan must be Accepted before creating an appointment (current status: {{status}}).',
                  { status: statusLabel }
                );
                const movableTargetGroups = planGroups.filter(
                  (g) =>
                    g.id !== group.id &&
                    (activeGroupAppointmentsMap.get(g.id) || []).length === 0
                );
                const allUnbookedSelected =
                  unscheduledItems.length > 0 &&
                  unscheduledItems.every((it) => it.isSelected);

                const renderItemActionButtons = (
                  item: ProposedItem,
                  itemAppt: LinkedPlanAppointment | undefined,
                  isItemBooked: boolean,
                  isSingleServiceAppt: boolean,
                  isMobileView: boolean
                ) => {
                  const sizeClass = isMobileView ? '!w-10 !h-10' : '!w-8 !h-8';
                  return (
                    <div className="inline-flex items-center justify-center gap-1.5">
                      {isSingleServiceAppt && itemAppt ? (
                        <Tooltip
                          content={t(
                            'patientTreatmentPlan.editServiceAppointment',
                            'Edit Appointment ({{aptNumber}})',
                            { aptNumber: itemAppt.appointmentNumber }
                          )}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              navigate(
                                `/clinic/appointments/${itemAppt.id}/edit?returnTo=treatment-plan&patientId=${patientId}`
                              )
                            }
                            className={`ui-action-well-violet ${sizeClass}`}
                            aria-label={t(
                              'patientTreatmentPlan.editAppointment',
                              'Edit Appointment'
                            )}
                          >
                            <AppIcon name="event_available" size="xs" />
                          </button>
                        </Tooltip>
                      ) : isItemBooked ? (
                        <Tooltip
                          content={t(
                            'patientTreatmentPlan.calendarDisabledGroupBooked',
                            'Appointment already created at the treatment plan level. Use Edit Appointment above.'
                          )}
                        >
                          <span className="inline-block cursor-not-allowed">
                            <button
                              type="button"
                              disabled
                              className={`ui-action-well-slate ${sizeClass} opacity-45 pointer-events-none`}
                              aria-label={t(
                                'patientTreatmentPlan.calendarDisabledGroupBooked',
                                'Appointment already created at the treatment plan level.'
                              )}
                            >
                              <AppIcon name="calendar_today" size="xs" />
                            </button>
                          </span>
                        </Tooltip>
                      ) : (
                        <Tooltip
                          content={
                            !isAccepted
                              ? createApptDisabledReason
                              : t(
                                  'patientTreatmentPlan.createAppointment',
                                  'Create appointment'
                                )
                          }
                        >
                          <span
                            className={`inline-block ${
                              !isAccepted ? 'cursor-not-allowed' : 'cursor-pointer'
                            }`}
                          >
                            <button
                              type="button"
                              disabled={!isAccepted}
                              onClick={() => handleOpenApptModalForItem(item, group)}
                              className={`${
                                !isAccepted
                                  ? `ui-action-well-slate ${sizeClass} opacity-45 pointer-events-none`
                                  : `ui-action-well-emerald ${sizeClass}`
                              }`}
                              aria-label={t(
                                'patientTreatmentPlan.createAppointment',
                                'Create appointment'
                              )}
                            >
                              <AppIcon name="calendar_today" size="xs" />
                            </button>
                          </span>
                        </Tooltip>
                      )}

                      <Tooltip
                        content={
                          isItemBooked
                            ? t(
                                'patientTreatmentPlan.deleteServiceDisabledLocked',
                                'Cannot delete this service because an appointment has already been created for it.'
                              )
                            : t('patientTreatmentPlan.deleteService', 'Delete Service')
                        }
                      >
                        <span
                          className={`inline-block ${
                            isItemBooked ? 'cursor-not-allowed' : 'cursor-pointer'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={isItemBooked}
                            onClick={() => handleRemoveServiceFromGroup(group.id, item.id)}
                            className={`${
                              isItemBooked
                                ? `ui-action-well-slate ${sizeClass} opacity-45 pointer-events-none`
                                : `ui-action-well-rose ${sizeClass}`
                            }`}
                            aria-label={t(
                              'patientTreatmentPlan.deleteService',
                              'Delete Service'
                            )}
                          >
                            <AppIcon name="delete" size="xs" />
                          </button>
                        </span>
                      </Tooltip>
                    </div>
                  );
                };

                return (
                  <div
                    key={group.id}
                    onDragOver={(e) => {
                      if (hasActiveAppt) return;
                      if (
                        draggedItems &&
                        (activeGroupAppointmentsMap.get(draggedItems.sourceGroupId) || [])
                          .length > 0
                      ) {
                        return;
                      }
                      if (
                        draggedRow &&
                        (activeGroupAppointmentsMap.get(draggedRow.groupId) || [])
                          .length > 0
                      ) {
                        return;
                      }
                      e.preventDefault();
                      if (dragOverGroupId !== group.id) setDragOverGroupId(group.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverGroupId === group.id) setDragOverGroupId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverGroupId(null);
                      if (hasActiveAppt) return;
                      if (draggedItems) {
                        handleMoveItems(
                          draggedItems.itemIds,
                          draggedItems.sourceGroupId,
                          group.id
                        );
                        setDraggedItems(null);
                      }
                    }}
                    className={`rounded-lg transition-all duration-state-change shadow-bento ${
                      isDragOver
                        ? 'border-2 border-dashed border-light-primary bg-light-primary/5'
                        : 'border border-hairline-border bg-light-surface'
                    }`}
                  >
                    {/* Group Header Bar (Plan Name, Status, Count, Actions) */}
                    <div className="px-3.5 sm:px-4 py-3 bg-light-surface-container-low border-b border-hairline-border rounded-t-lg flex items-center justify-between flex-wrap gap-3">
                      {/* Left: Service Count + Plan Title + Status SearchableSelect + Lock Badge */}
                      <div className="flex items-center gap-2.5 flex-wrap flex-1 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-md flex items-center justify-center font-label text-label-md font-bold shrink-0 transition-colors duration-state-change ${
                            group.items.length > 0
                              ? 'bg-light-primary text-light-on-primary shadow-bento border border-light-primary'
                              : 'bg-light-surface text-light-on-surface-variant border border-hairline-border'
                          }`}
                          title={t(
                            'patientTreatmentPlan.serviceCountTooltip',
                            '{{count}} services in this plan',
                            { count: group.items.length }
                          )}
                        >
                          {group.items.length}
                        </div>

                        {/* Editable Group Title Input */}
                        <input
                          type="text"
                          value={group.name}
                          disabled={hasActiveAppt}
                          onChange={(e) => handleGroupNameChange(group.id, e.target.value)}
                          placeholder="Plan 1"
                          className="ui-input !w-[160px] sm:!w-[180px] !min-h-[40px] !font-bold"
                        />

                        {/* Treatment Plan Status Dropdown Selector */}
                        <div className="w-full sm:w-[170px] shrink-0">
                          <SearchableSelect
                            options={statusSelectOptions}
                            value={currentStatus}
                            disabled={isStatusSaving}
                            onChange={(newSt) =>
                              handlePlanStatusChange(group.id, newSt as TreatmentPlanStatus)
                            }
                            placeholder={t('patientTreatmentPlan.planStatus', 'Plan Status')}
                          />
                        </div>

                        {hasActiveAppt && (
                          <StageBadge variant="violet" size="sm">
                            <AppIcon name="lock" size="xs" className="mr-1" />
                            <span>
                              {groupAppts.length}{' '}
                              {t(
                                'patientTreatmentPlan.linkedAppointments',
                                'Linked Appointments'
                              )}
                            </span>
                          </StageBadge>
                        )}
                      </div>

                      {/* Right: Move To + Add Service + Create/Edit Appointment + Delete Plan */}
                      <div className="flex items-center gap-2 flex-wrap">
                        {selectedCount > 0 && movableTargetGroups.length > 0 && !hasActiveAppt && (
                          <div className="w-full sm:w-[160px]">
                            <SearchableSelect
                              options={movableTargetGroups.map((targetG) => ({
                                value: targetG.id,
                                label: targetG.name,
                              }))}
                              value=""
                              onChange={(targetGId) => {
                                if (targetGId) {
                                  const selectedIds = group.items
                                    .filter(
                                      (it) =>
                                        it.isSelected &&
                                        !activeItemAppointmentMap.has(it.id)
                                    )
                                    .map((it) => it.id);
                                  handleMoveItems(selectedIds, group.id, targetGId);
                                }
                              }}
                              placeholder={t('patientTreatmentPlan.moveToVisit', 'Move to...')}
                              searchPlaceholder={t(
                                'patientTreatmentPlan.searchVisit',
                                'Search plan...'
                              )}
                            />
                          </div>
                        )}

                        {/* Add Service Button (Disabled after appointment is created) */}
                        <Tooltip
                          content={t(
                            'patientTreatmentPlan.addServiceDisabledLocked',
                            'Cannot add services after an appointment has been created for this plan.'
                          )}
                          disabled={!hasActiveAppt}
                        >
                          <span
                            className={`inline-block ${
                              hasActiveAppt ? 'cursor-not-allowed' : 'cursor-pointer'
                            }`}
                          >
                            <button
                              type="button"
                              disabled={hasActiveAppt}
                              onClick={() => handleAddServiceToGroup(group.id)}
                              className="ui-btn-secondary !min-h-[40px] !px-3 !text-label-md border-light-primary/60 text-light-primary"
                            >
                              <AppIcon name="add" size="xs" />
                              <span>{t('patientTreatmentPlan.addService', 'Add Service')}</span>
                            </button>
                          </span>
                        </Tooltip>

                        {/* Create Appointment OR Edit Appointment Dropdown */}
                        {hasActiveAppt ? (
                          <EditAppointmentDropdown
                            appointments={groupAppts}
                            isOpen={openEditDropdownGroupId === group.id}
                            onToggle={() =>
                              setOpenEditDropdownGroupId((prev) =>
                                prev === group.id ? null : group.id
                              )
                            }
                            onClose={() => setOpenEditDropdownGroupId(null)}
                            onSelectAppointment={(aptId) =>
                              navigate(
                                `/clinic/appointments/${aptId}/edit?returnTo=treatment-plan&patientId=${patientId}`
                              )
                            }
                            unscheduledCount={unscheduledItems.length}
                            canScheduleRemaining={isAccepted}
                            onScheduleRemaining={() => handleOpenApptModalForGroup(group)}
                          />
                        ) : (
                          <Tooltip content={createApptDisabledReason} disabled={isAccepted}>
                            <span
                              className={`inline-block ${
                                !isAccepted ? 'cursor-not-allowed' : 'cursor-pointer'
                              }`}
                            >
                              <button
                                type="button"
                                disabled={!isAccepted}
                                onClick={() => handleOpenApptModalForGroup(group)}
                                className="ui-btn-secondary !min-h-[40px] !px-3 !text-label-md border-stage-violet-border text-stage-violet-text"
                                aria-label={t(
                                  'patientTreatmentPlan.createAppointment',
                                  'Create appointment'
                                )}
                              >
                                <AppIcon name="calendar_today" size="xs" />
                                <span>
                                  {t(
                                    'patientTreatmentPlan.createAppointment',
                                    'Create appointment'
                                  )}
                                </span>
                              </button>
                            </span>
                          </Tooltip>
                        )}

                        {/* Delete Plan Button */}
                        <Tooltip
                          content={
                            hasActiveAppt
                              ? t(
                                  'patientTreatmentPlan.deletePlanDisabledLocked',
                                  'Cannot delete a treatment plan that has active appointments.'
                                )
                              : t('patientTreatmentPlan.deletePlan', 'Delete Plan')
                          }
                        >
                          <span
                            className={`inline-block ${
                              hasActiveAppt ? 'cursor-not-allowed' : 'cursor-pointer'
                            }`}
                          >
                            <button
                              type="button"
                              disabled={hasActiveAppt}
                              onClick={() => handleDeleteGroup(group.id)}
                              className={
                                hasActiveAppt
                                  ? 'ui-action-well-slate !w-10 !h-10 opacity-50 pointer-events-none'
                                  : 'ui-action-well-rose !w-10 !h-10'
                              }
                              aria-label={t('patientTreatmentPlan.deletePlan', 'Delete Plan')}
                            >
                              <AppIcon name="delete" size="sm" />
                            </button>
                          </span>
                        </Tooltip>
                      </div>
                    </div>

                    {/* ─── Group Treatment Items Table / Mobile Stacked Cards ─── */}
                    {group.items.length === 0 ? (
                      <div className="p-6 text-center bg-light-surface rounded-b-lg flex flex-col items-center justify-center gap-2.5 text-light-on-surface-variant">
                        <AppIcon name="layers" size="lg" className="opacity-40" />
                        <div className="font-body text-body-sm font-medium">
                          {t(
                            'patientTreatmentPlan.dropHere',
                            'Drop treatments here or click "+ Add Service" to add procedures'
                          )}
                        </div>
                        <Tooltip
                          content={t(
                            'patientTreatmentPlan.addServiceDisabledLocked',
                            'Cannot add services after an appointment has been created for this plan.'
                          )}
                          disabled={!hasActiveAppt}
                        >
                          <span
                            className={`inline-block ${
                              hasActiveAppt ? 'cursor-not-allowed' : 'cursor-pointer'
                            }`}
                          >
                            <button
                              type="button"
                              disabled={hasActiveAppt}
                              onClick={() => handleAddServiceToGroup(group.id)}
                              className="ui-btn-secondary !min-h-[40px] !px-3.5 !text-label-md border-light-primary/60 text-light-primary"
                            >
                              <AppIcon name="add" size="xs" />
                              <span>{t('patientTreatmentPlan.addService', 'Add Service')}</span>
                            </button>
                          </span>
                        </Tooltip>
                      </div>
                    ) : (
                      <>
                        {/* Mobile Stacked Item Cards (< md) */}
                        <div className="md:hidden flex flex-col gap-3 p-3">
                          {group.items.map((item, itemIdx) => {
                            const selectedDoctor = doctors.find((d) => d.id === item.doctorId);
                            const doctorServices = selectedDoctor?.services || [];
                            const treatmentOpts = getTreatmentOptionsForItem(
                              item.id,
                              item.treatmentName
                            );
                            const cleanTreatmentName = item.treatmentName
                              .replace(/\s*\([#\d\s,]+\)/g, '')
                              .replace(/#\d+/g, '')
                              .trim();
                            const cleanToothStr = (
                              item.otTeethNumber ||
                              (item.toothNumbers?.[0] ? String(item.toothNumbers[0]) : '')
                            )
                              .replace(/#/g, '')
                              .trim();
                            const currentTreatmentVal = cleanToothStr
                              ? `${cleanTreatmentName}__${cleanToothStr}`
                              : cleanTreatmentName;

                            const itemAppt = activeItemAppointmentMap.get(item.id);
                            const isItemBooked = Boolean(itemAppt);
                            const isSingleServiceAppt = itemAppt?.treatmentPlanScope === 'ITEM';
                            const isInvalidRow = invalidItemIds.has(item.id);
                            const isTreatmentInvalid =
                              isInvalidRow && !(item.treatmentName && item.treatmentName.trim());
                            const isDoctorInvalid = isInvalidRow && !item.doctorId;
                            const isServiceInvalid = isInvalidRow && !item.serviceId;
                            const isQtyInvalid =
                              isInvalidRow && !(item.quantity && Number(item.quantity) >= 1);
                            const isPriceInvalid =
                              isInvalidRow &&
                              !(
                                item.unitPrice !== undefined &&
                                item.unitPrice !== null &&
                                Number(item.unitPrice) > 0
                              );

                            return (
                              <div
                                key={item.id}
                                className={`rounded-lg p-3 flex flex-col gap-2.5 border ${
                                  isInvalidRow
                                    ? 'border-stage-rose-border bg-stage-rose-bg/20'
                                    : isItemBooked
                                    ? 'border-hairline-border bg-light-surface-container-low'
                                    : 'border-hairline-border bg-light-surface'
                                }`}
                              >
                                {/* Mobile Card Header */}
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <input
                                      type="checkbox"
                                      disabled={isItemBooked}
                                      checked={Boolean(item.isSelected)}
                                      onChange={() =>
                                        handleItemSelectionToggle(group.id, item.id)
                                      }
                                      className="ui-checkbox !w-[18px] !h-[18px] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                    />
                                    <span className="font-label text-label-md font-bold text-light-on-surface">
                                      #{itemIdx + 1}
                                    </span>
                                    {cleanToothStr && (
                                      <StageBadge variant="emerald" size="sm" mono>
                                        OT {cleanToothStr}
                                      </StageBadge>
                                    )}
                                    {isItemBooked && itemAppt && (
                                      <StageBadge variant="violet" size="sm">
                                        <AppIcon name="lock" size="xs" className="mr-1" />
                                        #{itemAppt.appointmentNumber}
                                      </StageBadge>
                                    )}
                                  </div>

                                  {renderItemActionButtons(
                                    item,
                                    itemAppt,
                                    isItemBooked,
                                    isSingleServiceAppt,
                                    true
                                  )}
                                </div>

                                {/* Mobile Fields */}
                                <div className="flex flex-col gap-2">
                                  <div>
                                    <div className="font-label text-[11px] font-semibold text-light-on-surface-variant mb-1">
                                      {t('patientTreatmentPlan.treatmentColumn', 'Treatment')}
                                    </div>
                                    <SearchableSelect
                                      disabled={isItemBooked}
                                      options={treatmentOpts}
                                      value={
                                        treatmentOpts.some((o) => o.value === currentTreatmentVal)
                                          ? currentTreatmentVal
                                          : cleanTreatmentName
                                      }
                                      onChange={(val) =>
                                        handleItemTreatmentSelect(group.id, item.id, val)
                                      }
                                      placeholder={t(
                                        'patientTreatmentPlan.treatmentPlaceholder',
                                        'Select treatment...'
                                      )}
                                      triggerStyle={
                                        isTreatmentInvalid
                                          ? {
                                              borderColor: '#ef4444',
                                              boxShadow: '0 0 0 1px rgba(239, 68, 68, 0.25)',
                                              minHeight: '40px',
                                            }
                                          : { minHeight: '40px' }
                                      }
                                    />
                                  </div>

                                  <div>
                                    <div className="font-label text-[11px] font-semibold text-light-on-surface-variant mb-1">
                                      {t('patientTreatmentPlan.doctorColumn', 'Doctor *')}
                                    </div>
                                    <SearchableSelect
                                      disabled={isItemBooked}
                                      options={doctorOptions}
                                      value={item.doctorId}
                                      onChange={(val) =>
                                        handleItemDoctorChange(group.id, item.id, val)
                                      }
                                      placeholder={t(
                                        'patientTreatmentPlan.selectDoctor',
                                        'Select Doctor...'
                                      )}
                                      triggerStyle={
                                        isDoctorInvalid
                                          ? {
                                              borderColor: '#ef4444',
                                              boxShadow: '0 0 0 1px rgba(239, 68, 68, 0.25)',
                                              minHeight: '40px',
                                            }
                                          : { minHeight: '40px' }
                                      }
                                    />
                                  </div>

                                  <div>
                                    <div className="font-label text-[11px] font-semibold text-light-on-surface-variant mb-1">
                                      {t('patientTreatmentPlan.serviceColumn', 'Service *')}
                                    </div>
                                    <SearchableSelect
                                      disabled={isItemBooked}
                                      options={
                                        !item.doctorId
                                          ? []
                                          : doctorServices.length > 0
                                          ? doctorServices.map((srv) => ({
                                              value: srv.serviceId,
                                              label: srv.serviceName || srv.serviceId,
                                              sublabel:
                                                srv.customPrice !== undefined
                                                  ? `${srv.customPrice} MXN`
                                                  : undefined,
                                            }))
                                          : clinicServices.map((srv) => ({
                                              value: srv.id,
                                              label: srv.name,
                                              sublabel: `${srv.price} MXN`,
                                            }))
                                      }
                                      value={item.serviceId}
                                      onChange={(val) =>
                                        handleItemServiceChange(group.id, item.id, val)
                                      }
                                      placeholder={
                                        !item.doctorId
                                          ? t(
                                              'patientTreatmentPlan.selectDoctorFirst',
                                              'Select doctor first...'
                                            )
                                          : doctorServices.length === 0 &&
                                            clinicServices.length === 0
                                          ? t(
                                              'patientTreatmentPlan.noServicesForDoctor',
                                              'No services available'
                                            )
                                          : t(
                                              'patientTreatmentPlan.selectService',
                                              'Select Service...'
                                            )
                                      }
                                      triggerStyle={
                                        isServiceInvalid
                                          ? {
                                              borderColor: '#ef4444',
                                              boxShadow: '0 0 0 1px rgba(239, 68, 68, 0.25)',
                                              minHeight: '40px',
                                            }
                                          : { minHeight: '40px' }
                                      }
                                    />
                                  </div>

                                  <div className="grid grid-cols-3 gap-2 items-end">
                                    <div>
                                      <div className="font-label text-[11px] font-semibold text-light-on-surface-variant mb-1">
                                        {t('patientTreatmentPlan.qtyColumn', 'Qty')}
                                      </div>
                                      <input
                                        type="number"
                                        min={1}
                                        disabled={isItemBooked}
                                        value={item.quantity}
                                        onChange={(e) =>
                                          handleItemQtyChange(group.id, item.id, e.target.value)
                                        }
                                        className={`ui-input !px-2 !py-1.5 !text-center !font-bold ${
                                          isQtyInvalid ? '!border-stage-rose-border' : ''
                                        }`}
                                      />
                                    </div>
                                    <div>
                                      <div className="font-label text-[11px] font-semibold text-light-on-surface-variant mb-1">
                                        {t('patientTreatmentPlan.unitPriceColumn', 'Price (MXN)')}
                                      </div>
                                      <input
                                        type="number"
                                        min={0}
                                        step="0.01"
                                        disabled={isItemBooked}
                                        value={item.unitPrice === 0 ? '' : item.unitPrice}
                                        onChange={(e) =>
                                          handleItemUnitPriceChange(
                                            group.id,
                                            item.id,
                                            e.target.value
                                          )
                                        }
                                        placeholder="0.00"
                                        className={`ui-input !px-2 !py-1.5 !text-right !font-semibold ${
                                          isPriceInvalid ? '!border-stage-rose-border' : ''
                                        }`}
                                      />
                                    </div>
                                    <div className="min-h-[40px] px-2.5 py-1.5 rounded-md bg-light-surface-container-low border border-hairline-border flex flex-col justify-center text-right">
                                      <span className="font-label text-[10px] text-light-on-surface-variant leading-tight">
                                        {t('patientTreatmentPlan.subtotalColumn', 'Subtotal')}
                                      </span>
                                      <span className="font-mono text-[13px] font-bold text-light-on-surface">
                                        {item.subtotal.toFixed(2)}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Desktop Table (>= md) */}
                        <div className="hidden md:block w-full overflow-x-auto">
                          <table className="w-full min-w-[820px] table-fixed border-collapse text-left text-[12.5px]">
                            <colgroup>
                              <col style={{ width: '4%' }} />
                              <col style={{ width: '20%' }} />
                              <col style={{ width: '5%' }} />
                              <col style={{ width: '19%' }} />
                              <col style={{ width: '19%' }} />
                              <col style={{ width: '5%' }} />
                              <col style={{ width: '9%' }} />
                              <col style={{ width: '9%' }} />
                              <col style={{ width: '10%' }} />
                            </colgroup>
                            <thead>
                              <tr className="bg-slate-well border-b border-hairline-border">
                                <th className="py-2.5 px-1 text-center">
                                  <input
                                    type="checkbox"
                                    disabled={hasActiveAppt || unscheduledItems.length === 0}
                                    checked={allUnbookedSelected}
                                    onChange={(e) =>
                                      handleGroupSelectAllToggle(group.id, e.target.checked)
                                    }
                                    title={t('patientTreatmentPlan.selectAll', 'Select all')}
                                    className="ui-checkbox !w-[15px] !h-[15px] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                  />
                                </th>
                                <th className="py-2.5 px-1.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                                  {t('patientTreatmentPlan.treatmentColumn', 'Treatment')}
                                </th>
                                <th className="py-2.5 px-1 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                                  OT
                                </th>
                                <th className="py-2.5 px-1 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                                  {t('patientTreatmentPlan.doctorColumn', 'Doctor *')}
                                </th>
                                <th className="py-2.5 px-1 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                                  {t('patientTreatmentPlan.serviceColumn', 'Service *')}
                                </th>
                                <th className="py-2.5 px-0.5 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                                  {t('patientTreatmentPlan.qtyColumn', 'Qty')}
                                </th>
                                <th className="py-2.5 px-1 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                                  <span>{t('patientTreatmentPlan.priceLabel', 'Price')}</span>{' '}
                                  <span className="text-[9px] font-medium normal-case opacity-75">
                                    (MXN)
                                  </span>
                                </th>
                                <th className="py-2.5 px-1 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                                  <span>{t('patientTreatmentPlan.subtotalColumn', 'Subtotal')}</span>{' '}
                                  <span className="text-[9px] font-medium normal-case opacity-75">
                                    (MXN)
                                  </span>
                                </th>
                                <th className="py-2.5 px-1 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                                  {t('patientTreatmentPlan.appointmentColumn', 'Actions')}
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-hairline-border">
                              {group.items.map((item, itemIdx) => {
                                const isBeingDragged =
                                  Boolean(draggedItems?.itemIds.includes(item.id)) ||
                                  draggedRow?.itemId === item.id;
                                const isDragTarget =
                                  dragOverTarget?.groupId === group.id &&
                                  dragOverTarget?.index === itemIdx;
                                const selectedDoctor = doctors.find(
                                  (d) => d.id === item.doctorId
                                );
                                const doctorServices = selectedDoctor?.services || [];
                                const treatmentOpts = getTreatmentOptionsForItem(
                                  item.id,
                                  item.treatmentName
                                );
                                const cleanTreatmentName = item.treatmentName
                                  .replace(/\s*\([#\d\s,]+\)/g, '')
                                  .replace(/#\d+/g, '')
                                  .trim();
                                const cleanToothStr = (
                                  item.otTeethNumber ||
                                  (item.toothNumbers?.[0] ? String(item.toothNumbers[0]) : '')
                                )
                                  .replace(/#/g, '')
                                  .trim();
                                const currentTreatmentVal = cleanToothStr
                                  ? `${cleanTreatmentName}__${cleanToothStr}`
                                  : cleanTreatmentName;

                                const itemAppt = activeItemAppointmentMap.get(item.id);
                                const isItemBooked = Boolean(itemAppt);
                                const isSingleServiceAppt =
                                  itemAppt?.treatmentPlanScope === 'ITEM';
                                const isInvalidRow = invalidItemIds.has(item.id);
                                const isTreatmentInvalid =
                                  isInvalidRow &&
                                  !(item.treatmentName && item.treatmentName.trim());
                                const isDoctorInvalid = isInvalidRow && !item.doctorId;
                                const isServiceInvalid = isInvalidRow && !item.serviceId;
                                const isQtyInvalid =
                                  isInvalidRow && !(item.quantity && Number(item.quantity) >= 1);
                                const isPriceInvalid =
                                  isInvalidRow &&
                                  !(
                                    item.unitPrice !== undefined &&
                                    item.unitPrice !== null &&
                                    Number(item.unitPrice) > 0
                                  );

                                return (
                                  <tr
                                    key={item.id}
                                    draggable={!isItemBooked}
                                    onDragStart={(e) => {
                                      if (isItemBooked) {
                                        e.preventDefault();
                                        return;
                                      }
                                      const selectedIds = group.items
                                        .filter(
                                          (it) =>
                                            it.isSelected &&
                                            !activeItemAppointmentMap.has(it.id)
                                        )
                                        .map((it) => it.id);
                                      const itemIdsToDrag =
                                        item.isSelected && selectedIds.length > 1
                                          ? selectedIds
                                          : [item.id];
                                      e.dataTransfer.setData(
                                        'text/plain',
                                        JSON.stringify({
                                          groupId: group.id,
                                          itemId: item.id,
                                          index: itemIdx,
                                        })
                                      );
                                      e.dataTransfer.effectAllowed = 'move';
                                      setDraggedRow({
                                        groupId: group.id,
                                        itemId: item.id,
                                        index: itemIdx,
                                      });
                                      setDraggedItems({
                                        itemIds: itemIdsToDrag,
                                        sourceGroupId: group.id,
                                      });
                                    }}
                                    onDragEnd={() => {
                                      setDraggedRow(null);
                                      setDraggedItems(null);
                                      setDragOverTarget(null);
                                      setDragOverGroupId(null);
                                    }}
                                    onDragOver={(e) => {
                                      if (isItemBooked) return;
                                      e.preventDefault();
                                      e.stopPropagation();
                                      e.dataTransfer.dropEffect = 'move';
                                      if (
                                        !dragOverTarget ||
                                        dragOverTarget.groupId !== group.id ||
                                        dragOverTarget.index !== itemIdx
                                      ) {
                                        setDragOverTarget({
                                          groupId: group.id,
                                          index: itemIdx,
                                        });
                                      }
                                    }}
                                    onDrop={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      if (!draggedRow) return;

                                      const srcGroupId = draggedRow.groupId;
                                      const srcIndex = draggedRow.index;
                                      const targetGroupId = group.id;
                                      const targetIndex = itemIdx;

                                      if (activeItemAppointmentMap.has(draggedRow.itemId)) {
                                        setDraggedRow(null);
                                        setDraggedItems(null);
                                        setDragOverTarget(null);
                                        setDragOverGroupId(null);
                                        return;
                                      }

                                      if (srcGroupId === targetGroupId) {
                                        if (!isItemBooked && srcIndex !== targetIndex) {
                                          setPlanGroups((prev) =>
                                            prev.map((g) => {
                                              if (g.id !== srcGroupId) return g;
                                              const newItems = [...g.items];
                                              const [moved] = newItems.splice(srcIndex, 1);
                                              newItems.splice(targetIndex, 0, moved);
                                              return { ...g, items: newItems };
                                            })
                                          );
                                        }
                                      } else {
                                        const crossLocked =
                                          (activeGroupAppointmentsMap.get(targetGroupId) || [])
                                            .length > 0 ||
                                          (activeGroupAppointmentsMap.get(srcGroupId) || [])
                                            .length > 0;
                                        if (!crossLocked) {
                                          setPlanGroups((prev) => {
                                            let movedItem: ProposedItem | null = null;
                                            const updated = prev.map((g) => {
                                              if (g.id === srcGroupId) {
                                                const newItems = [...g.items];
                                                const [extracted] = newItems.splice(srcIndex, 1);
                                                movedItem = extracted;
                                                return { ...g, items: newItems };
                                              }
                                              return g;
                                            });
                                            if (!movedItem) return prev;
                                            return updated.map((g) => {
                                              if (g.id === targetGroupId) {
                                                const newItems = [...g.items];
                                                newItems.splice(targetIndex, 0, movedItem!);
                                                return { ...g, items: newItems };
                                              }
                                              return g;
                                            });
                                          });
                                        }
                                      }

                                      setDraggedRow(null);
                                      setDraggedItems(null);
                                      setDragOverTarget(null);
                                      setDragOverGroupId(null);
                                    }}
                                    className={`transition-colors duration-state-change ${
                                      isInvalidRow
                                        ? 'bg-stage-rose-bg/20'
                                        : isBeingDragged
                                        ? 'bg-light-primary/10 opacity-45'
                                        : item.isSelected
                                        ? 'bg-light-primary/5'
                                        : 'bg-light-surface hover:bg-slate-well/40'
                                    } ${isItemBooked ? 'cursor-default' : 'cursor-grab'}`}
                                    style={{
                                      boxShadow: isDragTarget ? '0 -2px 0 0 rgb(var(--ui-primary-rgb))' : undefined,
                                    }}
                                  >
                                    {/* Drag Handle & Selection Checkbox */}
                                    <td className="py-2 px-1 align-middle">
                                      <div className="flex items-center justify-center gap-0.5">
                                        <Tooltip
                                          content={
                                            isItemBooked
                                              ? t(
                                                  'patientTreatmentPlan.calendarDisabledGroupBooked',
                                                  'Locked because an appointment is scheduled'
                                                )
                                              : t(
                                                  'patientTreatmentPlan.dragToMove',
                                                  'Drag to move or reorder'
                                                )
                                          }
                                        >
                                          <span
                                            className={`inline-flex text-light-on-surface-variant ${
                                              isItemBooked
                                                ? 'cursor-not-allowed opacity-35'
                                                : 'cursor-grab'
                                            }`}
                                          >
                                            <AppIcon name="drag_indicator" size="xs" />
                                          </span>
                                        </Tooltip>
                                        <input
                                          type="checkbox"
                                          disabled={isItemBooked}
                                          checked={Boolean(item.isSelected)}
                                          onChange={() =>
                                            handleItemSelectionToggle(group.id, item.id)
                                          }
                                          className="ui-checkbox !w-[14px] !h-[14px] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                        />
                                      </div>
                                    </td>

                                    {/* Treatment: Compact SearchableSelect */}
                                    <td className="py-1.5 px-1 align-middle">
                                      <SearchableSelect
                                        compact={true}
                                        disabled={isItemBooked}
                                        options={treatmentOpts}
                                        value={
                                          treatmentOpts.some(
                                            (o) => o.value === currentTreatmentVal
                                          )
                                            ? currentTreatmentVal
                                            : cleanTreatmentName
                                        }
                                        onChange={(val) =>
                                          handleItemTreatmentSelect(group.id, item.id, val)
                                        }
                                        placeholder={t(
                                          'patientTreatmentPlan.treatmentPlaceholder',
                                          'Select treatment...'
                                        )}
                                        searchPlaceholder={t(
                                          'patientTreatmentPlan.treatmentPlaceholder',
                                          'Search treatment...'
                                        )}
                                        triggerStyle={
                                          isTreatmentInvalid
                                            ? {
                                                borderColor: '#ef4444',
                                                boxShadow: '0 0 0 1px rgba(239, 68, 68, 0.25)',
                                              }
                                            : isItemBooked
                                            ? { opacity: 0.78 }
                                            : undefined
                                        }
                                      />
                                    </td>

                                    {/* OT (teeth number) */}
                                    <td className="py-1.5 px-1 align-middle text-center">
                                      {cleanToothStr ? (
                                        <StageBadge variant="emerald" size="sm" mono>
                                          {cleanToothStr}
                                        </StageBadge>
                                      ) : (
                                        <span className="text-light-on-surface-variant text-[11px]">
                                          —
                                        </span>
                                      )}
                                    </td>

                                    {/* Doctor * Dropdown */}
                                    <td className="py-1.5 px-1 align-middle">
                                      <SearchableSelect
                                        compact={true}
                                        disabled={isItemBooked}
                                        options={doctorOptions}
                                        value={item.doctorId}
                                        onChange={(val) =>
                                          handleItemDoctorChange(group.id, item.id, val)
                                        }
                                        placeholder={t(
                                          'patientTreatmentPlan.selectDoctor',
                                          'Select Doctor...'
                                        )}
                                        searchPlaceholder={t(
                                          'patientTreatmentPlan.searchDoctor',
                                          'Search doctor...'
                                        )}
                                        triggerStyle={
                                          isDoctorInvalid
                                            ? {
                                                borderColor: '#ef4444',
                                                boxShadow: '0 0 0 1px rgba(239, 68, 68, 0.25)',
                                              }
                                            : isItemBooked
                                            ? { opacity: 0.78 }
                                            : undefined
                                        }
                                      />
                                    </td>

                                    {/* Service * Dropdown */}
                                    <td className="py-1.5 px-1 align-middle">
                                      <SearchableSelect
                                        compact={true}
                                        disabled={isItemBooked}
                                        options={
                                          !item.doctorId
                                            ? []
                                            : doctorServices.length > 0
                                            ? doctorServices.map((srv) => ({
                                                value: srv.serviceId,
                                                label: srv.serviceName || srv.serviceId,
                                                sublabel:
                                                  srv.customPrice !== undefined
                                                    ? `${srv.customPrice} MXN`
                                                    : undefined,
                                              }))
                                            : clinicServices.map((srv) => ({
                                                value: srv.id,
                                                label: srv.name,
                                                sublabel: `${srv.price} MXN`,
                                              }))
                                        }
                                        value={item.serviceId}
                                        onChange={(val) =>
                                          handleItemServiceChange(group.id, item.id, val)
                                        }
                                        placeholder={
                                          !item.doctorId
                                            ? t(
                                                'patientTreatmentPlan.selectDoctorFirst',
                                                'Select doctor first...'
                                              )
                                            : doctorServices.length === 0 &&
                                              clinicServices.length === 0
                                            ? t(
                                                'patientTreatmentPlan.noServicesForDoctor',
                                                'No services available'
                                              )
                                            : t(
                                                'patientTreatmentPlan.selectService',
                                                'Select Service...'
                                              )
                                        }
                                        searchPlaceholder={t(
                                          'patientTreatmentPlan.searchService',
                                          'Search service...'
                                        )}
                                        triggerStyle={
                                          isServiceInvalid
                                            ? {
                                                borderColor: '#ef4444',
                                                boxShadow: '0 0 0 1px rgba(239, 68, 68, 0.25)',
                                              }
                                            : isItemBooked
                                            ? { opacity: 0.78 }
                                            : undefined
                                        }
                                      />
                                    </td>

                                    {/* Qty Input */}
                                    <td className="py-1.5 px-0.5 align-middle text-center">
                                      <input
                                        type="number"
                                        min={1}
                                        disabled={isItemBooked}
                                        value={item.quantity}
                                        onChange={(e) =>
                                          handleItemQtyChange(group.id, item.id, e.target.value)
                                        }
                                        className={`ui-input !min-h-[32px] !max-w-[44px] !px-1 !py-1 !text-[12px] !text-center !font-bold mx-auto ${
                                          isQtyInvalid ? '!border-stage-rose-border' : ''
                                        }`}
                                      />
                                    </td>

                                    {/* Price (MXN) Input */}
                                    <td className="py-1.5 px-1 align-middle text-right">
                                      <input
                                        type="number"
                                        min={0}
                                        step="0.01"
                                        disabled={isItemBooked}
                                        value={item.unitPrice === 0 ? '' : item.unitPrice}
                                        onChange={(e) =>
                                          handleItemUnitPriceChange(
                                            group.id,
                                            item.id,
                                            e.target.value
                                          )
                                        }
                                        placeholder="0.00"
                                        className={`ui-input !min-h-[32px] !px-1.5 !py-1 !text-[12px] !text-right !font-semibold ${
                                          isPriceInvalid ? '!border-stage-rose-border' : ''
                                        }`}
                                      />
                                    </td>

                                    {/* Subtotal Display */}
                                    <td className="py-1.5 px-1.5 align-middle font-mono font-bold text-light-on-surface whitespace-nowrap text-[12px] text-right">
                                      {item.subtotal.toFixed(2)}
                                    </td>

                                    {/* Appointment & Delete Actions */}
                                    <td className="py-1.5 px-1 align-middle text-center">
                                      {renderItemActionButtons(
                                        item,
                                        itemAppt,
                                        isItemBooked,
                                        isSingleServiceAppt,
                                        false
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* ─── Grand Total & Save Bar (Requirement 4) ─── */}
          <div className="rounded-lg bg-light-surface-container-low border border-hairline-border px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {/* Summary Stats */}
            <div className="flex flex-wrap items-center gap-5">
              <div className="flex items-center gap-2">
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {t('patientTreatmentPlan.totalVisits', 'Total Visits')}:
                </span>
                <span className="font-headline text-title-md font-bold text-light-on-surface">
                  {planGroups.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {t('patientTreatmentPlan.totalProcedures', 'Total Procedures')}:
                </span>
                <span className="font-headline text-title-md font-bold text-light-on-surface">
                  {planGroups.reduce(
                    (acc, g) => acc + g.items.reduce((s, it) => s + it.quantity, 0),
                    0
                  )}
                </span>
              </div>
            </div>

            {/* Grand Total & Save Button */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
              <div className="flex items-center justify-between sm:justify-start gap-2">
                <span className="font-label text-label-sm uppercase tracking-wider font-bold text-light-on-surface-variant">
                  {t('patientTreatmentPlan.grandTotal', 'Grand Total')}:
                </span>
                <span className="font-headline text-headline-md font-extrabold text-light-primary tracking-tight">
                  {grandTotal.toFixed(2)} MXN
                </span>
              </div>

              {canEditPlan && (
                <button
                  type="button"
                  onClick={handleSavePlan}
                  disabled={savingPlan}
                  className="ui-btn-primary w-full sm:w-auto"
                >
                  {savingPlan ? (
                    <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                  ) : (
                    <AppIcon name="save" size="sm" />
                  )}
                  <span>
                    {savingPlan
                      ? t('patientTreatmentPlan.savingPlan', 'Saving...')
                      : t('patientTreatmentPlan.savePlan', 'Save Plan')}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </BentoCard>

    {/* ─── Schedule Appointment Modal (Single Doctor or Multi-Doctor Auto-Division) ─── */}
    {isApptModalOpen && (() => {
      const currentSched = multiDoctorAppts[activeDocTabIdx] || multiDoctorAppts[0];
      const pendingMultiCount = multiDoctorAppts.filter((s) => s.selected && s.status !== 'success').length;
      const anyMultiError = multiDoctorAppts.some((s) => s.selected && s.status === 'error');
      const todayStr = new Date().toISOString().split('T')[0];

      // Determine active doctor schedule, duration, and slots depending on mode
      const activeSched = isMultiDoctorModal ? (multiDoctorAppts[activeDocTabIdx] || multiDoctorAppts[0]) : multiDoctorAppts[0];
      const activeDoctorName = isMultiDoctorModal
        ? activeSched?.doctorName || t('common.unassignedDoctor', 'Doctor')
        : multiDoctorAppts[0]?.doctorName || doctors.find((d) => d.id === apptForm.doctorId)?.name || t('common.unassignedDoctor', 'Doctor');

      const activeServices = isMultiDoctorModal
        ? activeSched?.services || []
        : multiDoctorAppts[0]?.services || [];

      const activeDuration = isMultiDoctorModal
        ? activeSched?.durationMinutes || 30
        : apptForm.durationMinutes || 30;

      const activeSlots = isMultiDoctorModal
        ? activeSched?.availableSlots || []
        : singleSlots;

      const activeSlotsLoading = isMultiDoctorModal
        ? activeSched?.loadingSlots
        : singleSlotsLoading;

      const activeStartTime = isMultiDoctorModal
        ? activeSched?.startTime
        : apptForm.startTime;

      const activeEndTime = isMultiDoctorModal
        ? activeSched?.endTime
        : apptForm.endTime;

      const freeSlotsCount = activeSlots.filter((s) => s.available).length;

      return (
        <ModalShell
          isOpen={isApptModalOpen}
          onClose={() => setIsApptModalOpen(false)}
          title={
            isMultiDoctorModal
              ? t('patientTreatmentPlan.scheduleAllDoctorAppointments', 'Schedule Doctor Appointments')
              : t('patientTreatmentPlan.scheduleAppointmentModal', 'Schedule Appointment')
          }
          subtitle={t(
            'patientTreatmentPlan.scheduleSubtitle',
            'Select date, duration, and time slot to schedule procedure appointments.'
          )}
          icon={<AppIcon name="calendar_today" size="md" />}
          iconVariant="blue"
          size="4xl"
          zIndex={1060}
          bodyClassName="!p-0 !overflow-hidden flex flex-col"
        >
          {/* Mobile Segmented Switcher (< 768px) */}
          <div className="md:hidden px-3 py-2 border-b border-hairline-border bg-light-surface-container-low shrink-0">
            <SegmentedTabs<'form' | 'slots'>
              fullWidth
              ariaLabel={t('patientTreatmentPlan.scheduleAppointmentModal', 'Schedule Appointment')}
              value={activeApptMobileTab}
              onChange={setActiveApptMobileTab}
              items={[
                {
                  key: 'form',
                  label: t('patientTreatmentPlan.tabDetails', 'Details & Notes'),
                  icon: <AppIcon name="description" size="xs" />,
                },
                {
                  key: 'slots',
                  label: t('patientTreatmentPlan.tabSlots', 'Available Slots'),
                  icon: <AppIcon name="schedule" size="xs" />,
                  count: freeSlotsCount > 0 ? freeSlotsCount : undefined,
                  countVariant: 'emerald',
                },
              ]}
            />
          </div>

          {/* Modal Main Split Body */}
          <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden h-[75vh] md:h-[68vh] max-h-[680px]">
            {/* ════════════ LEFT PANE: APPOINTMENT DETAILS & NOTES FORM ════════════ */}
            <div
              className={`${
                activeApptMobileTab === 'form' ? 'flex' : 'hidden'
              } md:flex w-full md:w-[52%] md:border-r border-hairline-border flex-col min-h-0 bg-light-surface flex-1`}
            >
              <form
                onSubmit={handleSubmitAppointment}
                className="flex flex-col flex-1 min-h-0 justify-between"
              >
                <div className="p-4 sm:p-6 flex flex-col gap-4 overflow-y-auto bento-thin-scroll flex-1">
                  {/* Unassigned Services Excluded Banner */}
                  {unassignedCount > 0 && (
                    <AlertBanner
                      variant="warning"
                      message={t('patientTreatmentPlan.unassignedServicesIgnored', {
                        count: unassignedCount,
                      })}
                    />
                  )}

                  {/* Multi-Doctor Division Tabs (When > 1 Doctor) */}
                  {isMultiDoctorModal && (
                    <div>
                      <label className="font-label text-label-md font-bold text-light-on-surface block mb-2">
                        {t('patientTreatmentPlan.selectDoctor', 'Doctor Appointments')} ({multiDoctorAppts.length})
                      </label>
                      <div className="flex gap-2 overflow-x-auto pb-1 bento-thin-scroll">
                        {multiDoctorAppts.map((sched, idx) => {
                          const isTabActive = activeDocTabIdx === idx;
                          return (
                            <div
                              key={sched.doctorId || idx}
                              onClick={() => setActiveDocTabIdx(idx)}
                              className={`flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer shrink-0 transition-all duration-state-change ${
                                isTabActive
                                  ? 'border-2 border-light-primary bg-light-primary/10'
                                  : 'border border-hairline-border bg-light-surface-container-low hover:bg-slate-well'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={sched.selected}
                                onChange={(e) => {
                                  e.stopPropagation();
                                  handleUpdateDoctorApptSchedule(idx, 'selected', e.target.checked);
                                }}
                                className="ui-checkbox !w-[15px] !h-[15px] cursor-pointer"
                              />
                              <div className="flex flex-col text-left">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`font-body text-body-sm ${
                                      isTabActive
                                        ? 'font-bold text-light-primary'
                                        : 'font-semibold text-light-on-surface'
                                    }`}
                                  >
                                    {sched.doctorName}
                                  </span>
                                  {sched.status === 'success' && (
                                    <AppIcon
                                      name="check_circle"
                                      size="xs"
                                      className="text-stage-emerald-text"
                                    />
                                  )}
                                  {sched.status === 'error' && (
                                    <AppIcon
                                      name="error"
                                      size="xs"
                                      className="text-stage-rose-text"
                                    />
                                  )}
                                </div>
                                <span className="font-body text-[11px] text-light-on-surface-variant">
                                  {sched.services.length}{' '}
                                  {sched.services.length === 1
                                    ? t('patientTreatmentPlan.procedure', 'procedure')
                                    : t('patientTreatmentPlan.procedures', 'procedures')}
                                  {sched.startTime ? ` · ${sched.startTime}` : ''}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Multi-Doctor Tab Status Banners */}
                  {isMultiDoctorModal && currentSched?.status === 'success' && (
                    <AlertBanner
                      variant="success"
                      title={t('patientTreatmentPlan.appointmentCreatedForDoctor', {
                        doctorName: currentSched.doctorName,
                      })}
                      message={`${currentSched.date} · ${currentSched.startTime}–${currentSched.endTime} (${currentSched.durationMinutes} ${t('patientTreatmentPlan.minutesShort', 'min')})`}
                    />
                  )}

                  {isMultiDoctorModal && currentSched?.status === 'error' && (
                    <AlertBanner
                      variant="danger"
                      message={t('patientTreatmentPlan.appointmentFailedForDoctor', {
                        doctorName: currentSched.doctorName,
                        error: currentSched.errorMessage || 'Failed to schedule',
                      })}
                    />
                  )}

                  {/* Top Read-Only Summary Card: Patient, Doctor & Included Services */}
                  <div className="p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border flex flex-col gap-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <span className="font-label text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                          {t('patientTreatmentPlan.patientLabel', 'Patient')}
                        </span>
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-sm bg-light-primary/10 text-light-primary flex items-center justify-center shrink-0">
                            <AppIcon name="person" size="xs" />
                          </div>
                          <span className="font-body text-body-sm font-bold text-light-on-surface">
                            {patientFullName || t('common.unnamed', 'Unnamed Patient')}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1">
                        <span className="font-label text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                          {t('patientTreatmentPlan.doctorLabel', 'Doctor')}
                        </span>
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-sm bg-light-primary/10 text-light-primary flex items-center justify-center shrink-0">
                            <AppIcon name="stethoscope" size="xs" />
                          </div>
                          <span className="font-body text-body-sm font-bold text-light-on-surface">
                            {activeDoctorName}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Included Services Row (Read-Only) */}
                    {activeServices && activeServices.length > 0 && (
                      <div className="flex flex-col gap-1.5 border-t border-hairline-border pt-2.5">
                        <span className="font-label text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                          {t('patientTreatmentPlan.includedServices', 'Included Services')}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {activeServices.map((srv) => (
                            <span
                              key={srv.id}
                              className="text-[11.5px] font-semibold px-2.5 py-1 rounded-md bg-light-primary/10 border border-light-primary/25 text-light-primary inline-flex items-center gap-1"
                            >
                              <span>{srv.treatmentName || 'Treatment'}</span>
                              {srv.otTeethNumber ? (
                                <span className="opacity-90">{`(OT: ${srv.otTeethNumber})`}</span>
                              ) : srv.toothNumbers?.length ? (
                                <span className="opacity-90">{`(#${srv.toothNumbers.join(', #')})`}</span>
                              ) : null}
                              {srv.quantity > 1 && (
                                <span className="opacity-85 font-bold">{`x${srv.quantity}`}</span>
                              )}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Date & Duration Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="font-label text-label-md font-bold text-light-on-surface block mb-1">
                        {t('patientTreatmentPlan.appointmentDate', 'Date')}{' '}
                        <span className="text-stage-rose-text">*</span>
                      </label>
                      <input
                        type="date"
                        required
                        disabled={isMultiDoctorModal && currentSched?.status === 'success'}
                        min={todayStr}
                        value={isMultiDoctorModal ? currentSched?.date : apptForm.date}
                        onChange={(e) => {
                          const d = e.target.value;
                          if (isMultiDoctorModal) {
                            handleUpdateDoctorApptSchedule(activeDocTabIdx, 'date', d);
                            handleUpdateDoctorApptSchedule(activeDocTabIdx, 'startTime', '');
                            handleUpdateDoctorApptSchedule(activeDocTabIdx, 'endTime', '');
                            loadMultiSlots(activeDocTabIdx, currentSched.doctorId, d, currentSched.durationMinutes);
                          } else {
                            setApptForm((prev) => ({ ...prev, date: d, startTime: '', endTime: '' }));
                            if (apptForm.doctorId) {
                              loadSingleSlots(apptForm.doctorId, d, apptForm.durationMinutes);
                            }
                          }
                        }}
                        className="ui-input"
                      />
                    </div>

                    <div>
                      <label className="font-label text-label-md font-bold text-light-on-surface block mb-1">
                        {t('patientTreatmentPlan.duration', 'Duration')}
                      </label>
                      <select
                        disabled={isMultiDoctorModal && currentSched?.status === 'success'}
                        value={isMultiDoctorModal ? currentSched?.durationMinutes : apptForm.durationMinutes}
                        onChange={(e) => {
                          const dur = Number(e.target.value);
                          if (isMultiDoctorModal) {
                            handleUpdateDoctorApptSchedule(activeDocTabIdx, 'durationMinutes', dur);
                            handleUpdateDoctorApptSchedule(activeDocTabIdx, 'startTime', '');
                            handleUpdateDoctorApptSchedule(activeDocTabIdx, 'endTime', '');
                            loadMultiSlots(activeDocTabIdx, currentSched.doctorId, currentSched.date, dur);
                          } else {
                            setApptForm((prev) => ({ ...prev, durationMinutes: dur, startTime: '', endTime: '' }));
                            if (apptForm.doctorId) {
                              loadSingleSlots(apptForm.doctorId, apptForm.date, dur);
                            }
                          }
                        }}
                        className="ui-select w-full"
                      >
                        <option value={15}>15 {t('patientTreatmentPlan.minutes', 'minutes')}</option>
                        <option value={30}>30 {t('patientTreatmentPlan.minutes', 'minutes')}</option>
                        <option value={45}>45 {t('patientTreatmentPlan.minutes', 'minutes')}</option>
                        <option value={60}>60 {t('patientTreatmentPlan.minutes', 'minutes')}</option>
                        <option value={90}>90 {t('patientTreatmentPlan.minutes', 'minutes')}</option>
                        <option value={120}>120 {t('patientTreatmentPlan.minutes', 'minutes')}</option>
                      </select>
                    </div>
                  </div>

                  {/* Selected Time Slot Feedback Pill */}
                  {activeStartTime && (
                    <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-md bg-light-primary/10 border border-light-primary/25 text-body-sm text-light-primary">
                      <div className="flex items-center gap-2">
                        <AppIcon name="check_circle" size="sm" className="shrink-0" />
                        <span>
                          <strong>{t('patientTreatmentPlan.selectedSlotLabel', 'Selected Slot')}:</strong>{' '}
                          {activeStartTime} – {activeEndTime} ({activeDuration}{' '}
                          {t('patientTreatmentPlan.minutesShort', 'min')})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveApptMobileTab('slots')}
                        className="md:hidden font-label text-label-md font-bold text-light-primary underline bg-transparent border-0 cursor-pointer shrink-0"
                      >
                        {t('common.change', 'Change')}
                      </button>
                    </div>
                  )}

                  {/* Appointment Notes */}
                  <div>
                    <label className="font-label text-label-md font-bold text-light-on-surface block mb-1.5">
                      {t('patientTreatmentPlan.appointmentNotes', 'Appointment Notes')}
                    </label>
                    <textarea
                      disabled={isMultiDoctorModal && currentSched?.status === 'success'}
                      value={isMultiDoctorModal ? (currentSched?.notes || '') : apptForm.notes}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (isMultiDoctorModal) {
                          handleUpdateDoctorApptSchedule(activeDocTabIdx, 'notes', val);
                        } else {
                          setApptForm((prev) => ({ ...prev, notes: val }));
                        }
                      }}
                      rows={4}
                      placeholder="1. Corona (OT: 18)..."
                      className="ui-textarea resize-y leading-relaxed"
                    />
                  </div>
                </div>

                {/* Left Pane Form Footer */}
                <div className="flex items-center justify-end gap-3 px-4 sm:px-6 py-3.5 border-t border-hairline-border bg-slate-well shrink-0">
                  <button
                    type="button"
                    className="ui-btn-secondary"
                    onClick={() => setIsApptModalOpen(false)}
                    disabled={apptSubmitting}
                  >
                    {t('patientTreatmentPlan.cancel', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={apptSubmitting || (isMultiDoctorModal && pendingMultiCount === 0)}
                    className="ui-btn-primary"
                  >
                    {apptSubmitting ? (
                      <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                    ) : (
                      <AppIcon name="calendar_today" size="sm" />
                    )}
                    <span>
                      {isMultiDoctorModal
                        ? anyMultiError
                          ? t('patientTreatmentPlan.retrySchedule', 'Retry')
                          : `${t('patientTreatmentPlan.scheduleAllDoctorAppointments', 'Schedule All Appointments')} (${pendingMultiCount})`
                        : t('patientTreatmentPlan.schedule', 'Schedule')}
                    </span>
                  </button>
                </div>
              </form>
            </div>

            {/* ════════════ RIGHT PANE: AVAILABLE SLOTS GRID ════════════ */}
            <div
              className={`${
                activeApptMobileTab === 'slots' ? 'flex' : 'hidden'
              } md:flex w-full md:w-[48%] flex-col min-h-0 bg-light-surface-container-low overflow-hidden flex-1`}
            >
              {/* Slots Pane Header */}
              <div className="px-4 py-3.5 border-b border-hairline-border bg-light-surface flex flex-col gap-1 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AppIcon name="schedule" size="sm" className="text-light-primary" />
                    <span className="font-headline text-body-md font-bold text-light-on-surface">
                      {t('patientTreatmentPlan.availableSlots', 'Available Slots')} ({activeDuration}{' '}
                      {t('patientTreatmentPlan.minutesShort', 'min')})
                    </span>
                  </div>
                  {freeSlotsCount > 0 && (
                    <StageBadge variant="emerald" size="sm">
                      {freeSlotsCount} {t('patientTreatmentPlan.slotsFree', 'free')}
                    </StageBadge>
                  )}
                </div>
                <span className="font-body text-[11.5px] text-light-on-surface-variant">
                  {t(
                    'patientTreatmentPlan.clickSlotInstruction',
                    'Click on an available slot below to choose the appointment time.'
                  )}
                </span>
              </div>

              {/* Slots Pane Body */}
              <div className="p-4 overflow-y-auto bento-thin-scroll flex-1 flex flex-col gap-3">
                {!apptForm.doctorId && !isMultiDoctorModal ? (
                  <div className="font-body text-body-sm text-light-on-surface-variant p-3.5 rounded-lg bg-light-surface border border-dashed border-hairline-border flex items-center gap-2">
                    <AppIcon name="info" size="sm" className="text-light-primary shrink-0" />
                    <span>
                      {t(
                        'patientTreatmentPlan.selectDoctorAndDate',
                        'Select a doctor and date to view available slots.'
                      )}
                    </span>
                  </div>
                ) : activeSlotsLoading ? (
                  <div className="flex flex-col items-center justify-center gap-2.5 py-10 px-5 text-light-on-surface-variant text-body-sm">
                    <AppIcon
                      name="progress_activity"
                      size="lg"
                      className="animate-spin text-light-primary"
                    />
                    <span>{t('patientTreatmentPlan.checkingSlots', 'Checking availability...')}</span>
                  </div>
                ) : !activeSlots || activeSlots.length === 0 ? (
                  <div className="flex flex-col gap-3.5">
                    <AlertBanner
                      variant="warning"
                      message={t(
                        'patientTreatmentPlan.noSlotsAvailable',
                        'No available slots for this doctor on the selected date.'
                      )}
                    />
                    <div>
                      <label className="font-label text-label-md font-bold text-light-on-surface block mb-1">
                        {t('patientTreatmentPlan.appointmentTime', 'Start Time')}{' '}
                        <span className="text-stage-rose-text">*</span>
                      </label>
                      <input
                        type="time"
                        required
                        value={activeStartTime}
                        onChange={(e) => {
                          const st = e.target.value;
                          if (isMultiDoctorModal) {
                            handleUpdateDoctorApptSchedule(activeDocTabIdx, 'startTime', st);
                            handleUpdateDoctorApptSchedule(
                              activeDocTabIdx,
                              'endTime',
                              calculateEndTime(st, activeDuration)
                            );
                          } else {
                            setApptForm((prev) => ({
                              ...prev,
                              startTime: st,
                              endTime: calculateEndTime(st, prev.durationMinutes),
                            }));
                          }
                        }}
                        className="ui-input"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 p-0.5">
                    {activeSlots.map((slot) => {
                      const isSelected = activeStartTime === slot.startTime;
                      const isBooked = !slot.available;
                      const label = `${slot.startTime}–${slot.endTime}`;

                      if (isBooked) {
                        return (
                          <div
                            key={slot.startTime}
                            title={t('patientTreatmentPlan.slotsBooked', 'Booked')}
                            className="min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-full border border-hairline-border bg-stage-rose-bg/40 text-light-on-surface-variant text-[12px] font-medium opacity-55 cursor-not-allowed select-none"
                          >
                            <AppIcon name="lock" size="xs" className="shrink-0" />
                            <span>{label}</span>
                          </div>
                        );
                      }

                      return (
                        <button
                          key={slot.startTime}
                          type="button"
                          onClick={() => {
                            if (isMultiDoctorModal) {
                              handleUpdateDoctorApptSchedule(
                                activeDocTabIdx,
                                'startTime',
                                slot.startTime
                              );
                              handleUpdateDoctorApptSchedule(
                                activeDocTabIdx,
                                'endTime',
                                slot.endTime
                              );
                            } else {
                              setApptForm((prev) => ({
                                ...prev,
                                startTime: slot.startTime,
                                endTime: slot.endTime,
                              }));
                            }
                            if (typeof window !== 'undefined' && window.innerWidth < 768) {
                              setActiveApptMobileTab('form');
                            }
                          }}
                          className={`min-h-[40px] flex items-center justify-center gap-1 px-3 py-2 rounded-full text-[12px] transition-all duration-state-change cursor-pointer ${
                            isSelected
                              ? 'border-2 border-light-primary bg-light-primary text-light-on-primary font-bold shadow-bento'
                              : 'border border-light-primary/40 bg-light-surface text-light-primary font-medium hover:bg-light-primary/10'
                          }`}
                        >
                          {isSelected && <AppIcon name="check" size="xs" className="shrink-0" />}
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
      );
    })()}

    {/* ─── Delete Treatment Plan Confirmation Modal ─── */}
    <DeleteConfirmationModal
      isOpen={Boolean(planToDelete)}
      onClose={() => setPlanToDelete(null)}
      onConfirm={confirmDeleteGroup}
      title={t('patientTreatmentPlan.deletePlan', 'Delete Plan')}
      entityName={planToDelete?.name}
      message={t(
        'patientTreatmentPlan.deletePlanConfirm',
        'Are you sure you want to delete this treatment plan and all its services?',
      )}
      confirmText={t('common.delete', 'Delete')}
      zIndex={10000}
    />

    {/* ─── Add Patient Note Modal (Opens existing notes & clinical note creator) ─── */}
    <AddPatientNoteModal
      isOpen={isAddNoteOpen}
      onClose={() => setIsAddNoteOpen(false)}
      onSuccess={() => setIsAddNoteOpen(false)}
      initialPatientId={patient?.id || null}
      patientsList={patientListForModal}
    />

    {/* ─── Service Completeness Validation Alert Modal ─── */}
    <ModalShell
      isOpen={Boolean(validationAlertData)}
      onClose={() => setValidationAlertData(null)}
      title={validationAlertData?.title || ''}
      icon={<AppIcon name="warning" size="md" />}
      iconVariant="amber"
      size="lg"
      zIndex={10050}
      footer={
        <button
          type="button"
          onClick={() => setValidationAlertData(null)}
          className="ui-btn-primary w-full sm:w-auto"
        >
          {t('patientTreatmentPlan.validationUnderstood', 'Understood')}
        </button>
      }
    >
      {validationAlertData && (
        <div className="flex flex-col gap-3.5">
          <p className="m-0 font-body text-body-md leading-relaxed text-light-on-surface">
            {validationAlertData.instruction}
          </p>

          {validationAlertData.invalidRows.length > 0 && (
            <div className="flex flex-col gap-2">
              {validationAlertData.invalidRows.map((row) => (
                <div
                  key={row.itemId}
                  className="p-3 rounded-lg bg-stage-rose-bg/50 border border-stage-rose-border flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <StageBadge variant="rose" size="sm">
                        {t('patientTreatmentPlan.validationRowLabel', 'Row #{{row}}', {
                          row: row.rowNumber,
                        })}
                      </StageBadge>
                      <span className="font-body text-body-sm font-bold text-light-on-surface">
                        {row.isEmptyRow
                          ? t(
                              'patientTreatmentPlan.validationEmptyRow',
                              'Empty row (all fields blank — fill or remove)'
                            )
                          : row.treatmentName || '—'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center flex-wrap gap-1.5">
                    <span className="font-label text-[11.5px] font-bold text-stage-rose-text">
                      {t('patientTreatmentPlan.validationMissingLabel', 'Missing')}:
                    </span>
                    {row.missingFields.map((field) => (
                      <span
                        key={field}
                        className="px-2 py-0.5 rounded-full bg-light-surface border border-stage-rose-border text-stage-rose-text font-label text-[11px] font-bold"
                      >
                        {field}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </ModalShell>

    {/* ─── Treatment Plan Audit History Modal ─── */}
    {(patient?.id || patientId) && (
      <TreatmentPlanAuditModal
        isOpen={auditModalState.isOpen}
        onClose={() => setAuditModalState((prev) => ({ ...prev, isOpen: false }))}
        patientId={patient?.id || patientId || ''}
        initialGroupId={auditModalState.groupId}
      />
    )}
  </div>
);
};
