import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { Tooltip } from '../../components/common/Tooltip';
import { ToothIcon } from '../../components/common/ToothIcon';
import {
  PatientTeethChart,
  FindingItem,
  getSurfaceDisplayName,
  getToothZoneAndQuadrant,
  ToothZone,
  ToothQuadrant,
} from '../../components/clinic/PatientTeethChart';
import {
  clinicOdontogramService,
  TeethModel,
  PatientOdontogramResponse,
  OdontogramDiagnosticItem,
  OdontogramTreatmentItem,
} from '../../services/clinicOdontogramService';
import { formatDateTime } from '../../core/utils/dateUtils';
import {
  PageHeader,
  BentoCard,
  IconWell,
  ModalShell,
  SegmentedTabs,
  StageBadge,
  AlertBanner,
  EmptyState,
  AppIcon,
} from '../../components/ui';

type ActiveTab = 'DIAGNOSTICS' | 'TREATMENT';

interface BrushCondition {
  id?: string;
  name: string;
  color: string;
  appliesToWholeTooth: boolean;
}

export interface AppliedTreatmentItem {
  id?: string;
  toothNumber: number;
  surface: string;
  treatmentName: string;
  color: string;
  treatmentId?: string | null;
  notes?: string | null;
}

interface LinkedPlanRef {
  id: string;
  name: string;
  status: string;
}

interface BlockedLinkedTreatmentItem {
  toothNumber: number;
  surface: string;
  treatmentName: string;
  color: string;
  plans: LinkedPlanRef[];
}

interface LinkedTreatmentBlockState {
  actionType: 'clear' | 'replace';
  isBulkQuadrant: boolean;
  blockedItems: BlockedLinkedTreatmentItem[];
}

const PLAN_STATUS_META: Record<
  string,
  {
    labelKey: string;
    defaultLabel: string;
    variant: 'blue' | 'amber' | 'violet' | 'emerald' | 'rose' | 'slate';
  }
> = {
  CREATED: { labelKey: 'statusCreated', defaultLabel: 'Created', variant: 'blue' },
  PRESENTED: { labelKey: 'statusPresented', defaultLabel: 'Presented', variant: 'violet' },
  ACCEPTED: { labelKey: 'statusAccepted', defaultLabel: 'Accepted', variant: 'emerald' },
  IN_PROGRESS: { labelKey: 'statusInProgress', defaultLabel: 'In Progress', variant: 'amber' },
  COMPLETED: { labelKey: 'statusCompleted', defaultLabel: 'Completed', variant: 'emerald' },
  CANCELLED: { labelKey: 'statusCancelled', defaultLabel: 'Cancelled', variant: 'slate' },
  REJECTED: { labelKey: 'statusRejected', defaultLabel: 'Rejected', variant: 'rose' },
};

const normalizeTreatmentName = (name?: string | null): string =>
  String(name || '')
    .replace(/\s*\([#\d\s,]+\)/g, '')
    .replace(/#\d+/g, '')
    .trim()
    .toLowerCase();

const extractPlanItemToothNumbers = (item: any): number[] => {
  const nums = new Set<number>();
  if (Array.isArray(item?.toothNumbers)) {
    item.toothNumbers.forEach((n: any) => {
      const parsed = Number(n);
      if (Number.isInteger(parsed) && parsed > 0) nums.add(parsed);
    });
  }
  if (item?.otTeethNumber) {
    String(item.otTeethNumber)
      .split(/[\s,;]+/)
      .forEach((token) => {
        const cleaned = token.replace(/#/g, '').trim();
        if (!cleaned) return;
        const parsed = Number(cleaned);
        if (Number.isInteger(parsed) && parsed > 0) nums.add(parsed);
      });
  }
  return Array.from(nums);
};

export const PatientOdontogramPage: React.FC = () => {
  const { patientId } = useParams<{ patientId: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { toast } = useToast();
  const { isTenantAdmin, isClinicAdmin, isClinicDoctor, user } = useAuth();
  const { socket } = useNotifications();

  const isSuperAdmin = user?.isSuperAdmin;
  const canModify = (isClinicAdmin || isClinicDoctor || Boolean(isSuperAdmin)) && !isTenantAdmin;

  const [loading, setLoading] = useState<boolean>(true);
  const [savingAll, setSavingAll] = useState<boolean>(false);
  const [data, setData] = useState<PatientOdontogramResponse | null>(null);
  const [linkedBlockModal, setLinkedBlockModal] = useState<LinkedTreatmentBlockState | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('DIAGNOSTICS');
  const [localTeethModel, setLocalTeethModel] = useState<TeethModel>('ADULT');
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);

  const [catalogDiagnostics, setCatalogDiagnostics] = useState<OdontogramDiagnosticItem[]>([]);
  const [catalogTreatments, setCatalogTreatments] = useState<OdontogramTreatmentItem[]>([]);

  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [activeDiagBrush, setActiveDiagBrush] = useState<BrushCondition | 'CLEAR'>('CLEAR');

  const [appliedTreatments, setAppliedTreatments] = useState<AppliedTreatmentItem[]>([]);
  const [activeTreatBrush, setActiveTreatBrush] = useState<BrushCondition | 'CLEAR'>('CLEAR');

  const [selectedTooth, setSelectedTooth] = useState<number | null>(null);
  const [selectedSurface, setSelectedSurface] = useState<string | null>(null);

  const formatLastSaved = (dateStr?: string | null): string => {
    if (!dateStr) return t('patientOdontogram.notSavedYet', 'Not saved yet');
    const formatted = formatDateTime(dateStr);
    return formatted === '—' ? t('patientOdontogram.notSavedYet', 'Not saved yet') : formatted;
  };

  const syncStateFromResponse = useCallback((res: PatientOdontogramResponse) => {
    setData(res);
    setLocalTeethModel(res.odontogram?.teethModel || 'ADULT');
    setLastSavedTime(res.odontogram?.updatedAt || res.odontogram?.createdAt || null);

    const initialFindings: FindingItem[] = (res.diagnostics || []).map((d) => ({
      id: d.id,
      toothNumber: d.toothNumber,
      surface: d.surface || 'WHOLE',
      name: d.diagnosticName,
      diagnosticName: d.diagnosticName,
      color: d.color || '#EF4444',
      notes: d.notes,
      diagnosticId: d.diagnosticId,
    }));
    setFindings(initialFindings);

    const initialTreatments: AppliedTreatmentItem[] = (res.treatments || []).map((tr) => ({
      id: tr.id,
      toothNumber: tr.toothNumber,
      surface: tr.surface || 'WHOLE',
      treatmentName: tr.treatmentName,
      color: tr.color || '#3B82F6',
      treatmentId: tr.treatmentId,
      notes: tr.notes,
    }));
    setAppliedTreatments(initialTreatments);
  }, []);

  const fetchData = useCallback(async () => {
    if (!patientId) return;
    try {
      setLoading(true);
      const res = await clinicOdontogramService.getPatientOdontogram(patientId);
      syncStateFromResponse(res);

      const branchId = res.patient.branch?.id;
      const [diags, treats] = await Promise.all([
        clinicOdontogramService.getDiagnostics(branchId),
        clinicOdontogramService.getTreatments(branchId),
      ]);

      setCatalogDiagnostics(diags || []);
      setCatalogTreatments(treats || []);

      if (diags && diags.length > 0) {
        setActiveDiagBrush({
          id: diags[0].id,
          name: diags[0].name,
          color: diags[0].color,
          appliesToWholeTooth: diags[0].appliesToWholeTooth,
        });
      }
      if (treats && treats.length > 0) {
        setActiveTreatBrush({
          id: treats[0].id,
          name: treats[0].name,
          color: treats[0].color,
          appliesToWholeTooth: treats[0].appliesToWholeTooth,
        });
      }
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('patientOdontogram.failedLoad', 'Failed to load patient odontogram details'),
      );
    } finally {
      setLoading(false);
    }
  }, [patientId, syncStateFromResponse, t, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (!socket || !patientId) return;
    const handlePlanUpdated = async (payload: any) => {
      if (payload?.patientId && payload.patientId !== patientId) return;
      try {
        const res = await clinicOdontogramService.getPatientOdontogram(patientId);
        setData(res);
      } catch {
        // Silent background refresh
      }
    };
    socket.on('treatment_plan:updated', handlePlanUpdated);
    return () => {
      socket.off('treatment_plan:updated', handlePlanUpdated);
    };
  }, [socket, patientId]);

  const dynamicDiagnostics: BrushCondition[] = useMemo(() => {
    return catalogDiagnostics.map((cd) => ({
      id: cd.id,
      name: cd.name,
      color: cd.color || '#f87171',
      appliesToWholeTooth: !!cd.appliesToWholeTooth,
    }));
  }, [catalogDiagnostics]);

  const dynamicTreatments: BrushCondition[] = useMemo(() => {
    return catalogTreatments.map((ct) => ({
      id: ct.id,
      name: ct.name,
      color: ct.color || '#3b82f6',
      appliesToWholeTooth: !!ct.appliesToWholeTooth,
    }));
  }, [catalogTreatments]);

  const diagnosticChartItems: FindingItem[] = useMemo(() => {
    return findings.map((d) => ({
      id: d.id,
      toothNumber: d.toothNumber,
      surface: d.surface,
      name: d.diagnosticName,
      diagnosticName: d.diagnosticName,
      color: d.color,
      notes: d.notes,
      diagnosticId: d.diagnosticId,
    }));
  }, [findings]);

  const treatmentChartItems: FindingItem[] = useMemo(() => {
    return appliedTreatments.map((tr) => ({
      id: tr.id,
      toothNumber: tr.toothNumber,
      surface: tr.surface,
      name: tr.treatmentName,
      treatmentName: tr.treatmentName,
      color: tr.color,
      notes: tr.notes,
      treatmentId: tr.treatmentId,
    }));
  }, [appliedTreatments]);

  const treatmentsByZoneAndQuad = useMemo(() => {
    const map = {
      POSTERIOR: {
        Q1: [] as AppliedTreatmentItem[],
        Q2: [] as AppliedTreatmentItem[],
        Q3: [] as AppliedTreatmentItem[],
        Q4: [] as AppliedTreatmentItem[],
      },
      ANTERIOR: {
        Q1: [] as AppliedTreatmentItem[],
        Q2: [] as AppliedTreatmentItem[],
        Q3: [] as AppliedTreatmentItem[],
        Q4: [] as AppliedTreatmentItem[],
      },
    };

    appliedTreatments.forEach((tr) => {
      const { zone, quadrant } = getToothZoneAndQuadrant(tr.toothNumber);
      map[zone][quadrant].push(tr);
    });

    return map;
  }, [appliedTreatments]);

  const selectedZoneQuad = useMemo<{ zone: ToothZone; quadrant: ToothQuadrant } | null>(() => {
    if (!selectedTooth) return null;
    return getToothZoneAndQuadrant(selectedTooth);
  }, [selectedTooth]);

  const handleDiagnosticSurfaceClick = (toothNumber: number, surface: string) => {
    if (!canModify) return;

    setSelectedTooth(toothNumber);
    setSelectedSurface(surface);

    if (activeDiagBrush === 'CLEAR') {
      if (surface.toUpperCase() === 'WHOLE') {
        setFindings((prev) => prev.filter((f) => f.toothNumber !== toothNumber));
        return;
      }
      setFindings((prev) =>
        prev.filter(
          (f) => !(f.toothNumber === toothNumber && f.surface.toUpperCase() === surface.toUpperCase()),
        ),
      );
      return;
    }

    if (!activeDiagBrush) return;

    if (surface.toUpperCase() === 'WHOLE' || activeDiagBrush.appliesToWholeTooth) {
      setFindings((prev) => {
        const filtered = prev.filter(
          (f) => !(f.toothNumber === toothNumber && f.surface.toUpperCase() === 'WHOLE'),
        );
        return [
          ...filtered,
          {
            toothNumber,
            surface: 'WHOLE',
            diagnosticName: activeDiagBrush.name,
            color: activeDiagBrush.color,
            diagnosticId: activeDiagBrush.id,
          },
        ];
      });
      return;
    }

    setFindings((prev) => {
      const filtered = prev.filter(
        (f) => !(f.toothNumber === toothNumber && f.surface.toUpperCase() === surface.toUpperCase()),
      );
      return [
        ...filtered,
        {
          toothNumber,
          surface: surface.toUpperCase(),
          diagnosticName: activeDiagBrush.name,
          color: activeDiagBrush.color,
          diagnosticId: activeDiagBrush.id,
        },
      ];
    });
  };

  const handleDiagnosticToothClick = (toothNumber: number) => {
    setSelectedTooth(toothNumber);
    if (!canModify) return;

    if (activeDiagBrush === 'CLEAR') {
      setFindings((prev) => prev.filter((f) => f.toothNumber !== toothNumber));
      return;
    }

    if (activeDiagBrush.appliesToWholeTooth) {
      handleDiagnosticSurfaceClick(toothNumber, 'WHOLE');
    }
  };

  const savedTreatmentIds = useMemo(() => {
    return new Set((data?.treatments || []).map((tr) => tr.id).filter(Boolean));
  }, [data?.treatments]);

  const linkedPlanByTreatmentKey = useMemo(() => {
    const map = new Map<string, LinkedPlanRef[]>();
    const plan = (data?.odontogram as any)?.proposedPlan;
    const groups: any[] = Array.isArray(plan?.groups) ? plan.groups : [];

    groups.forEach((g, idx) => {
      const groupId = String(g?.id || `group-${idx + 1}`);
      const groupName = String(g?.name || `Plan ${idx + 1}`);
      const status = String(g?.status || (g?.confirmed ? 'ACCEPTED' : 'CREATED'));
      const items: any[] = Array.isArray(g?.items) ? g.items : [];

      items.forEach((it) => {
        const normalizedName = normalizeTreatmentName(it?.treatmentName);
        if (!normalizedName) return;
        const teeth = extractPlanItemToothNumbers(it);
        teeth.forEach((toothNum) => {
          const key = `${normalizedName}__${toothNum}`;
          const list = map.get(key) || [];
          if (!list.some((p) => p.id === groupId && p.name === groupName)) {
            list.push({ id: groupId, name: groupName, status });
          }
          map.set(key, list);
        });
      });
    });

    return map;
  }, [data?.odontogram]);

  const getLinkedPlansForTreatment = useCallback(
    (item: AppliedTreatmentItem): LinkedPlanRef[] => {
      if (!item.id || !savedTreatmentIds.has(item.id)) return [];
      const key = `${normalizeTreatmentName(item.treatmentName)}__${item.toothNumber}`;
      return linkedPlanByTreatmentKey.get(key) || [];
    },
    [savedTreatmentIds, linkedPlanByTreatmentKey],
  );

  const buildBlockedModalData = useCallback(
    (
      items: AppliedTreatmentItem[],
      actionType: 'clear' | 'replace',
      isBulkQuadrant = false,
    ): LinkedTreatmentBlockState | null => {
      const seen = new Set<string>();
      const blockedItems: BlockedLinkedTreatmentItem[] = [];

      items.forEach((tr) => {
        const plans = getLinkedPlansForTreatment(tr);
        if (plans.length === 0) return;
        const dedupeKey = `${tr.toothNumber}-${tr.surface.toUpperCase()}-${normalizeTreatmentName(tr.treatmentName)}`;
        if (seen.has(dedupeKey)) return;
        seen.add(dedupeKey);
        blockedItems.push({
          toothNumber: tr.toothNumber,
          surface: tr.surface,
          treatmentName: tr.treatmentName,
          color: tr.color,
          plans,
        });
      });

      if (blockedItems.length === 0) return null;
      return { actionType, isBulkQuadrant, blockedItems };
    },
    [getLinkedPlansForTreatment],
  );

  const handleTreatmentSurfaceClick = (toothNumber: number, surface: string) => {
    if (!canModify) return;

    setSelectedTooth(toothNumber);
    setSelectedSurface(surface);

    const upperSurface = surface.toUpperCase();

    if (activeTreatBrush === 'CLEAR') {
      const targeted =
        upperSurface === 'WHOLE'
          ? appliedTreatments.filter((tr) => tr.toothNumber === toothNumber)
          : appliedTreatments.filter(
              (tr) => tr.toothNumber === toothNumber && tr.surface.toUpperCase() === upperSurface,
            );
      const blocked = buildBlockedModalData(targeted, 'clear');
      if (blocked) {
        setLinkedBlockModal(blocked);
        return;
      }

      if (upperSurface === 'WHOLE') {
        setAppliedTreatments((prev) => prev.filter((tr) => tr.toothNumber !== toothNumber));
        return;
      }
      setAppliedTreatments((prev) =>
        prev.filter(
          (tr) => !(tr.toothNumber === toothNumber && tr.surface.toUpperCase() === upperSurface),
        ),
      );
      return;
    }

    if (!activeTreatBrush) return;

    const targetSurface =
      upperSurface === 'WHOLE' || activeTreatBrush.appliesToWholeTooth ? 'WHOLE' : upperSurface;

    const existingAtTarget = appliedTreatments.filter(
      (tr) => tr.toothNumber === toothNumber && tr.surface.toUpperCase() === targetSurface,
    );
    const toReplace = existingAtTarget.filter(
      (tr) => normalizeTreatmentName(tr.treatmentName) !== normalizeTreatmentName(activeTreatBrush.name),
    );
    const blocked = buildBlockedModalData(toReplace, 'replace');
    if (blocked) {
      setLinkedBlockModal(blocked);
      return;
    }

    const preservedSame = existingAtTarget.find(
      (tr) => normalizeTreatmentName(tr.treatmentName) === normalizeTreatmentName(activeTreatBrush.name),
    );

    setAppliedTreatments((prev) => {
      const filtered = prev.filter(
        (tr) => !(tr.toothNumber === toothNumber && tr.surface.toUpperCase() === targetSurface),
      );
      return [
        ...filtered,
        {
          id: preservedSame?.id,
          toothNumber,
          surface: targetSurface,
          treatmentName: activeTreatBrush.name,
          color: activeTreatBrush.color,
          treatmentId: activeTreatBrush.id,
          notes: preservedSame?.notes,
        },
      ];
    });
  };

  const handleTreatmentToothClick = (toothNumber: number) => {
    setSelectedTooth(toothNumber);
    if (!canModify) return;

    if (activeTreatBrush === 'CLEAR') {
      const targeted = appliedTreatments.filter((tr) => tr.toothNumber === toothNumber);
      const blocked = buildBlockedModalData(targeted, 'clear');
      if (blocked) {
        setLinkedBlockModal(blocked);
        return;
      }
      setAppliedTreatments((prev) => prev.filter((tr) => tr.toothNumber !== toothNumber));
      return;
    }

    if (activeTreatBrush.appliesToWholeTooth) {
      handleTreatmentSurfaceClick(toothNumber, 'WHOLE');
    }
  };

  const handleRemoveTreatment = (item: AppliedTreatmentItem) => {
    if (!canModify) return;
    const blocked = buildBlockedModalData([item], 'clear');
    if (blocked) {
      setLinkedBlockModal(blocked);
      return;
    }
    setAppliedTreatments((prev) =>
      prev.filter(
        (tr) =>
          !(
            tr.toothNumber === item.toothNumber &&
            tr.surface.toUpperCase() === item.surface.toUpperCase() &&
            tr.treatmentName === item.treatmentName
          ),
      ),
    );
  };

  const handleClearQuadrantTreatments = (zone: ToothZone, quadrant: ToothQuadrant) => {
    if (!canModify) return;
    const targeted = appliedTreatments.filter((tr) => {
      const zq = getToothZoneAndQuadrant(tr.toothNumber);
      return zq.zone === zone && zq.quadrant === quadrant;
    });
    const blocked = buildBlockedModalData(targeted, 'clear', true);
    if (blocked) {
      setLinkedBlockModal(blocked);
      return;
    }
    setAppliedTreatments((prev) =>
      prev.filter((tr) => {
        const zq = getToothZoneAndQuadrant(tr.toothNumber);
        return !(zq.zone === zone && zq.quadrant === quadrant);
      }),
    );
  };

  const handleSaveOdontogram = async () => {
    if (!patientId || !canModify) return;

    try {
      setSavingAll(true);
      const savedRes = await clinicOdontogramService.savePatientOdontogram(patientId, {
        teethModel: localTeethModel,
        diagnostics: findings.map((f) => ({
          toothNumber: f.toothNumber,
          surface: f.surface,
          diagnosticName: f.diagnosticName || f.name || '',
          color: f.color,
          notes: f.notes || undefined,
          diagnosticId: f.diagnosticId || undefined,
        })),
        treatments: appliedTreatments.map((tr) => ({
          toothNumber: tr.toothNumber,
          surface: tr.surface,
          treatmentName: tr.treatmentName,
          color: tr.color,
          status: 'PLANNED',
          notes: tr.notes || undefined,
          treatmentId: tr.treatmentId || undefined,
        })),
      });

      syncStateFromResponse(savedRes);
      setLastSavedTime(savedRes.odontogram?.updatedAt || new Date().toISOString());
      toast.success(t('patientOdontogram.saveSuccess', 'Patient odontogram saved successfully'));
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('patientOdontogram.saveFailed', 'Failed to save patient odontogram'),
      );
      if (err?.response?.status === 400 || err?.response?.status === 409) {
        fetchData();
      }
    } finally {
      setSavingAll(false);
    }
  };

  const patientFullName = useMemo(() => {
    if (!data?.patient) return '';
    return [data.patient.firstName, data.patient.fatherLastName, data.patient.motherLastName]
      .filter(Boolean)
      .join(' ');
  }, [data?.patient]);

  const hasSavedTreatmentPlan = useMemo(() => {
    if (data?.treatments && data.treatments.length > 0) return true;
    if (appliedTreatments && appliedTreatments.length > 0) return true;
    const plan = (data?.odontogram as any)?.proposedPlan;
    if (plan) {
      if (Array.isArray(plan.groups) && plan.groups.length > 0) return true;
      if (Array.isArray(plan) && plan.length > 0) return true;
    }
    return false;
  }, [data?.treatments, appliedTreatments, data?.odontogram]);

  const renderQuadrantBox = (
    zone: ToothZone,
    quadrant: ToothQuadrant,
    accentRightCol: boolean,
  ) => {
    const isPosterior = zone === 'POSTERIOR';
    const highlightBorderColor = isPosterior ? '#0284c7' : '#ec4899';
    const isHighlighted =
      selectedZoneQuad?.zone === zone && selectedZoneQuad?.quadrant === quadrant;
    const items = treatmentsByZoneAndQuad[zone][quadrant];

    return (
      <div
        key={`${zone}-${quadrant}`}
        style={{
          borderLeft: accentRightCol ? `3px solid ${highlightBorderColor}` : undefined,
          borderColor: isHighlighted ? highlightBorderColor : undefined,
        }}
        className={`rounded-lg border p-2.5 sm:p-3 min-h-[120px] min-w-0 flex flex-col transition-colors ${
          isHighlighted
            ? isPosterior
              ? 'border-sky-600 bg-sky-500/[0.04]'
              : 'border-pink-500 bg-pink-500/[0.04]'
            : 'border-hairline-border bg-light-surface'
        }`}
      >
        <div className="flex items-center justify-between mb-2">
          <StageBadge variant="slate" size="sm">
            {quadrant}
          </StageBadge>
          {items.length > 0 && canModify && (
            <button
              type="button"
              onClick={() => handleClearQuadrantTreatments(zone, quadrant)}
              className="bg-transparent border-0 text-light-on-surface-variant hover:text-rose-600 text-[11px] font-semibold cursor-pointer px-1.5 py-1 min-h-[28px]"
            >
              {t('patientOdontogram.clear', 'Clear')}
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {items.map((tr, i) => {
            const linkedPlans = getLinkedPlansForTreatment(tr);
            const isLinked = linkedPlans.length > 0;
            const planNames = linkedPlans.map((p) => p.name).join(', ');

            return (
              <div
                key={`${zone.toLowerCase()}-${quadrant.toLowerCase()}-${tr.toothNumber}-${tr.surface}-${i}`}
                className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] border ${
                  isLinked
                    ? 'border-amber-500/60 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                    : isPosterior
                      ? 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                      : 'border-pink-500/30 bg-pink-500/10 text-pink-700 dark:text-pink-300'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-[2px] shrink-0"
                  style={{ backgroundColor: tr.color }}
                />
                <span>
                  <strong>T{tr.toothNumber}</strong> ({getSurfaceDisplayName(tr.surface, tr.toothNumber)}):{' '}
                  <strong>{tr.treatmentName}</strong>
                </span>
                {isLinked && (
                  <Tooltip
                    content={t(
                      'patientOdontogram.linkedBadgeTooltip',
                      'Linked to {{plans}} — remove from Treatment Plan first to clear',
                      { plans: planNames },
                    )}
                  >
                    <span className="inline-flex items-center text-amber-600 shrink-0">
                      <AppIcon name="lock" size="xs" />
                    </span>
                  </Tooltip>
                )}
                {canModify && (
                  <Tooltip
                    content={
                      isLinked
                        ? t(
                            'patientOdontogram.linkedBadgeTooltip',
                            'Linked to {{plans}} — remove from Treatment Plan first to clear',
                            { plans: planNames },
                          )
                        : t('patientOdontogram.removeChipTooltip', 'Remove treatment')
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleRemoveTreatment(tr)}
                      className="bg-transparent border-0 p-0.5 ml-0.5 inline-flex items-center justify-center cursor-pointer opacity-80 hover:opacity-100 text-current"
                      aria-label={t('patientOdontogram.removeChipTooltip', 'Remove treatment')}
                    >
                      <AppIcon name="close" size="xs" />
                    </button>
                  </Tooltip>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 text-light-on-surface-variant">
        <AppIcon name="progress_activity" size="xl" className="animate-spin text-medical-blue" />
        <span className="text-body-sm">
          {t('patientOdontogram.loading', 'Loading patient odontogram...')}
        </span>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <button
          type="button"
          className="ui-btn-secondary w-fit !min-h-[40px]"
          onClick={() => navigate('/clinic/patients')}
        >
          <AppIcon name="arrow_back" size="sm" />
          <span>{t('patientOdontogram.backToPatients', 'Back to Patients')}</span>
        </button>
        <BentoCard padding="lg">
          <EmptyState
            icon={<AppIcon name="error" size="lg" className="text-rose-500" />}
            title={t('patientOdontogram.failedLoad', 'Patient not found or inaccessible')}
          />
        </BentoCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 pb-20">
      {/* Top Page Header */}
      <PageHeader
        title={t('patientOdontogram.pageTitle', 'Patient Odontogram')}
        subtitle={`${t('patientOdontogram.patient', 'Patient:')} ${patientFullName}${
          data.patient.branch ? ` · ${data.patient.branch.name}` : ''
        } · ${t('patientOdontogram.lastSaved', 'Last saved:')} ${formatLastSaved(lastSavedTime)}`}
        badge={{ label: `#${data.patient.recordNumber}`, variant: 'blue' }}
        leadingIcon={<IconWell icon={<ToothIcon size={22} />} variant="blue" size="lg" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="ui-btn-secondary !min-h-[40px]"
              onClick={() => navigate('/clinic/patients')}
            >
              <AppIcon name="arrow_back" size="sm" />
              <span>{t('patientOdontogram.backToPatient', 'Back to Patient')}</span>
            </button>

            {hasSavedTreatmentPlan && (
              <button
                type="button"
                className="ui-btn-secondary !min-h-[40px] !text-teal-700 dark:!text-teal-300"
                onClick={() => navigate(`/clinic/patients/${patientId}/treatment-plan`)}
              >
                <AppIcon name="assignment" size="sm" />
                <span>{t('patientOdontogram.viewTreatmentPlan', 'Treatment Plan')}</span>
              </button>
            )}

            {canModify && (
              <button
                type="button"
                className="ui-btn-primary !min-h-[40px]"
                onClick={handleSaveOdontogram}
                disabled={savingAll}
              >
                {savingAll ? (
                  <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                ) : (
                  <AppIcon name="save" size="sm" />
                )}
                <span>
                  {savingAll
                    ? t('common.saving', 'Saving...')
                    : t('patientOdontogram.saveOdontogram', 'Save Odontogram')}
                </span>
              </button>
            )}
          </div>
        }
      />

      {/* Dentition Model Switcher & Primary Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs<ActiveTab>
          value={activeTab}
          onChange={setActiveTab}
          items={[
            {
              key: 'DIAGNOSTICS',
              label: t('patientOdontogram.tabs.diagnostics', 'Diagnostics'),
              icon: <AppIcon name="vital_signs" size="sm" />,
              count: findings.length,
              countVariant: 'blue',
            },
            {
              key: 'TREATMENT',
              label: t('patientOdontogram.tabs.treatment', 'Treatments'),
              icon: <AppIcon name="layers" size="sm" />,
              count: appliedTreatments.length,
              countVariant: 'violet',
            },
          ]}
        />

        <SegmentedTabs<TeethModel>
          value={localTeethModel}
          onChange={setLocalTeethModel}
          items={[
            { key: 'ADULT', label: t('patientOdontogram.models.adult', 'Adult (32)') },
            { key: 'CHILD', label: t('patientOdontogram.models.child', 'Child (20)') },
            { key: 'COMPLETE', label: t('patientOdontogram.models.complete', 'Complete (52)') },
          ]}
        />
      </div>

      {/* TAB CONTENT 1: DIAGNOSTICS */}
      {activeTab === 'DIAGNOSTICS' && (
        <div className="flex flex-col gap-5">
          <BentoCard padding="md">
            <div className="text-body-sm text-light-on-surface-variant mb-3.5">
              {t(
                'patientOdontogram.diagnosticsHint',
                'Click a tooth block to mark its diagnostic condition. Conditions with "Whole" badge apply to the entire tooth.',
              )}
            </div>

            {/* Dynamic Diagnostics Toolbar */}
            <div className="flex items-center flex-wrap gap-2 mb-5">
              <button
                type="button"
                onClick={() => setActiveDiagBrush('CLEAR')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg text-label-md font-semibold cursor-pointer transition-colors ${
                  activeDiagBrush === 'CLEAR'
                    ? 'border-2 border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                    : 'border border-hairline-border bg-light-surface text-light-on-surface hover:bg-slate-well'
                }`}
              >
                <AppIcon name="ink_eraser" size="xs" />
                <span>{t('patientOdontogram.clear', 'Clear')}</span>
              </button>

              {dynamicDiagnostics.length === 0 ? (
                <div className="flex items-center gap-2 text-body-sm text-light-on-surface-variant px-2 py-1">
                  <AppIcon name="warning" size="sm" className="text-amber-500 shrink-0" />
                  <span>
                    {t(
                      'patientOdontogram.noDiagnostics',
                      'No diagnostics configured in Odontogram Settings.',
                    )}
                  </span>
                  {canModify && (
                    <button
                      type="button"
                      onClick={() => navigate('/clinic/configurations/odontogram-settings')}
                      className="bg-transparent border-0 text-medical-blue underline text-body-sm font-semibold cursor-pointer p-0"
                    >
                      {t('patientOdontogram.configureSettings', 'Configure Settings')}
                    </button>
                  )}
                </div>
              ) : (
                dynamicDiagnostics.map((condition) => {
                  const isSelected =
                    activeDiagBrush !== 'CLEAR' && activeDiagBrush.name === condition.name;

                  return (
                    <button
                      key={condition.id || condition.name}
                      type="button"
                      onClick={() => setActiveDiagBrush(condition)}
                      style={
                        isSelected
                          ? {
                              borderColor: condition.color,
                              backgroundColor: `${condition.color}18`,
                              color: condition.color,
                            }
                          : undefined
                      }
                      className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-lg text-label-md font-semibold cursor-pointer transition-colors ${
                        isSelected
                          ? 'border-2'
                          : 'border border-hairline-border bg-light-surface text-light-on-surface hover:bg-slate-well'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                        style={{ backgroundColor: condition.color }}
                      />
                      <span>{condition.name}</span>
                      {isSelected && <AppIcon name="check" size="xs" />}
                      {condition.appliesToWholeTooth && (
                        <StageBadge variant="slate" size="sm">
                          {t('patientOdontogram.whole', 'Whole')}
                        </StageBadge>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <PatientTeethChart
              teethModel={localTeethModel}
              findings={diagnosticChartItems}
              selectedTooth={selectedTooth}
              selectedSurface={selectedSurface}
              onToothClick={handleDiagnosticToothClick}
              onSurfaceClick={handleDiagnosticSurfaceClick}
            />
          </BentoCard>

          {/* Applied Findings & Markings */}
          <BentoCard padding="md">
            <div className="flex items-center justify-between mb-3.5">
              <h3 className="text-body-md font-bold text-light-on-surface m-0">
                {t('patientOdontogram.appliedFindings', 'Applied Findings & Markings')} (
                {findings.length})
              </h3>

              {findings.length > 0 && canModify && (
                <button
                  type="button"
                  onClick={() => setFindings([])}
                  className="inline-flex items-center gap-1.5 bg-transparent border-0 text-rose-600 dark:text-rose-400 text-label-md font-semibold cursor-pointer px-2 py-1 rounded-md hover:bg-rose-500/10"
                >
                  <AppIcon name="delete" size="xs" />
                  <span>{t('patientOdontogram.clearAll', 'Clear All')}</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2 content-start min-h-[100px]">
              {findings.length === 0 ? (
                <div className="flex items-center justify-center w-full py-8 px-4 text-light-on-surface-variant text-body-sm text-center">
                  {t(
                    'patientOdontogram.noFindingsYet',
                    'No findings or markings applied yet. Click any tooth block above to mark diagnostic conditions.',
                  )}
                </div>
              ) : (
                findings.map((f, idx) => (
                  <div
                    key={`${f.toothNumber}-${f.surface}-${idx}`}
                    className="inline-flex items-center gap-1.5 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1 text-label-md text-rose-800 dark:text-rose-300"
                  >
                    <span
                      className="w-2 h-2 rounded-[2px] shrink-0"
                      style={{ backgroundColor: f.color }}
                    />
                    <span>
                      <strong>T{f.toothNumber}</strong> (
                      {getSurfaceDisplayName(f.surface, f.toothNumber)}):{' '}
                      <strong>{f.diagnosticName || f.name}</strong>
                    </span>
                    {canModify && (
                      <button
                        type="button"
                        onClick={() => setFindings((prev) => prev.filter((_, i) => i !== idx))}
                        className="bg-transparent border-0 text-current cursor-pointer inline-flex items-center justify-center p-0.5 ml-0.5 opacity-80 hover:opacity-100"
                        aria-label={t('common.remove', 'Remove')}
                      >
                        <AppIcon name="close" size="xs" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </BentoCard>
        </div>
      )}

      {/* TAB CONTENT 2: TREATMENT */}
      {activeTab === 'TREATMENT' && (
        <div className="flex flex-col gap-5">
          <BentoCard padding="md">
            <div className="text-body-sm text-light-on-surface-variant mb-3.5">
              {t(
                'patientOdontogram.treatmentHint',
                'Click a tooth block or surface to assign treatment procedures. The applied treatments will populate the corresponding quadrant below.',
              )}
            </div>

            <div className="flex items-center flex-wrap gap-2 mb-5">
              <button
                type="button"
                onClick={() => setActiveTreatBrush('CLEAR')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg text-label-md font-semibold cursor-pointer transition-colors ${
                  activeTreatBrush === 'CLEAR'
                    ? 'border-2 border-rose-500 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                    : 'border border-hairline-border bg-light-surface text-light-on-surface hover:bg-slate-well'
                }`}
              >
                <AppIcon name="ink_eraser" size="xs" />
                <span>{t('patientOdontogram.clear', 'Clear')}</span>
              </button>

              {dynamicTreatments.length === 0 ? (
                <div className="flex items-center gap-2 text-body-sm text-light-on-surface-variant px-2 py-1">
                  <AppIcon name="warning" size="sm" className="text-amber-500 shrink-0" />
                  <span>
                    {t(
                      'patientOdontogram.noTreatments',
                      'No treatments configured in Odontogram Settings.',
                    )}
                  </span>
                  {canModify && (
                    <button
                      type="button"
                      onClick={() => navigate('/clinic/configurations/odontogram-settings')}
                      className="bg-transparent border-0 text-medical-blue underline text-body-sm font-semibold cursor-pointer p-0"
                    >
                      {t('patientOdontogram.configureSettings', 'Configure Settings')}
                    </button>
                  )}
                </div>
              ) : (
                dynamicTreatments.map((treatment) => {
                  const isSelected =
                    activeTreatBrush !== 'CLEAR' && activeTreatBrush.name === treatment.name;

                  return (
                    <button
                      key={treatment.id || treatment.name}
                      type="button"
                      onClick={() => setActiveTreatBrush(treatment)}
                      style={
                        isSelected
                          ? {
                              borderColor: treatment.color,
                              backgroundColor: `${treatment.color}18`,
                              color: treatment.color,
                            }
                          : undefined
                      }
                      className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-lg text-label-md font-semibold cursor-pointer transition-colors ${
                        isSelected
                          ? 'border-2'
                          : 'border border-hairline-border bg-light-surface text-light-on-surface hover:bg-slate-well'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                        style={{ backgroundColor: treatment.color }}
                      />
                      <span>{treatment.name}</span>
                      {isSelected && <AppIcon name="check" size="xs" />}
                      {treatment.appliesToWholeTooth && (
                        <StageBadge variant="slate" size="sm">
                          {t('patientOdontogram.whole', 'Whole')}
                        </StageBadge>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <PatientTeethChart
              teethModel={localTeethModel}
              findings={treatmentChartItems}
              selectedTooth={selectedTooth}
              selectedSurface={selectedSurface}
              onToothClick={handleTreatmentToothClick}
              onSurfaceClick={handleTreatmentSurfaceClick}
            />
          </BentoCard>

          {/* QUADRANT VIEW: ZONA POSTERIOR & ZONA ANTERIOR */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <BentoCard padding="md">
              <div className="text-label-md font-extrabold text-orange-600 dark:text-orange-400 tracking-wider mb-3.5 uppercase">
                {t('patientOdontogram.zonaPosterior', 'ZONA POSTERIOR')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {renderQuadrantBox('POSTERIOR', 'Q1', false)}
                {renderQuadrantBox('POSTERIOR', 'Q2', true)}
                {renderQuadrantBox('POSTERIOR', 'Q3', false)}
                {renderQuadrantBox('POSTERIOR', 'Q4', true)}
              </div>
            </BentoCard>

            <BentoCard padding="md">
              <div className="text-label-md font-extrabold text-orange-600 dark:text-orange-400 tracking-wider mb-3.5 uppercase">
                {t('patientOdontogram.zonaAnterior', 'ZONA ANTERIOR')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {renderQuadrantBox('ANTERIOR', 'Q1', false)}
                {renderQuadrantBox('ANTERIOR', 'Q2', true)}
                {renderQuadrantBox('ANTERIOR', 'Q3', false)}
                {renderQuadrantBox('ANTERIOR', 'Q4', true)}
              </div>
            </BentoCard>
          </div>
        </div>
      )}

      {/* Persistent Save Footer Bar */}
      <BentoCard padding="sm">
        <div className="flex items-center justify-between flex-wrap gap-3 p-1.5">
          <span className="text-body-sm text-light-on-surface-variant">
            {savingAll
              ? t('patientOdontogram.savingChanges', 'Saving changes...')
              : `${t('patientOdontogram.lastSaved', 'Last saved:')} ${formatLastSaved(lastSavedTime)}`}
          </span>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              className="ui-btn-secondary !min-h-[40px]"
              onClick={() => navigate('/clinic/patients')}
            >
              <AppIcon name="arrow_back" size="sm" />
              <span>{t('patientOdontogram.backToPatient', 'Back to Patient')}</span>
            </button>

            {hasSavedTreatmentPlan && (
              <button
                type="button"
                className="ui-btn-secondary !min-h-[40px] !text-teal-700 dark:!text-teal-300"
                onClick={() => navigate(`/clinic/patients/${patientId}/treatment-plan`)}
              >
                <AppIcon name="assignment" size="sm" />
                <span>{t('patientOdontogram.viewTreatmentPlan', 'Treatment Plan')}</span>
              </button>
            )}

            {canModify && (
              <button
                type="button"
                className="ui-btn-primary !min-h-[40px]"
                onClick={handleSaveOdontogram}
                disabled={savingAll}
              >
                {savingAll ? (
                  <AppIcon name="progress_activity" size="sm" className="animate-spin" />
                ) : (
                  <AppIcon name="save" size="sm" />
                )}
                <span>{t('patientOdontogram.saveOdontogram', 'Save Odontogram')}</span>
              </button>
            )}
          </div>
        </div>
      </BentoCard>

      {/* Linked Treatment Protection Popup Modal */}
      <ModalShell
        isOpen={Boolean(linkedBlockModal)}
        onClose={() => setLinkedBlockModal(null)}
        title={
          linkedBlockModal?.actionType === 'replace'
            ? t(
                'patientOdontogram.linkedTreatmentModal.titleReplace',
                'Cannot Replace Linked Treatment',
              )
            : t(
                'patientOdontogram.linkedTreatmentModal.titleClear',
                'Cannot Remove Linked Treatment',
              )
        }
        icon={<AppIcon name="lock" size="md" />}
        iconVariant="amber"
        size="md"
        zIndex={10050}
        footer={
          linkedBlockModal ? (
            <>
              <button
                type="button"
                className="ui-btn-secondary !min-h-[42px] !text-teal-700 dark:!text-teal-300"
                onClick={() => {
                  setLinkedBlockModal(null);
                  navigate(`/clinic/patients/${patientId}/treatment-plan`);
                }}
              >
                <AppIcon name="assignment" size="sm" />
                <span>
                  {t(
                    'patientOdontogram.linkedTreatmentModal.goToTreatmentPlan',
                    'Go to Treatment Plan',
                  )}
                </span>
              </button>
              <button
                type="button"
                className="ui-btn-primary !min-h-[42px]"
                onClick={() => setLinkedBlockModal(null)}
              >
                {t('patientOdontogram.linkedTreatmentModal.understood', 'Understood')}
              </button>
            </>
          ) : undefined
        }
      >
        {linkedBlockModal && (
          <div className="flex flex-col gap-3.5">
            <p className="m-0 text-body-sm text-light-on-surface leading-relaxed">
              {linkedBlockModal.actionType === 'replace'
                ? t(
                    'patientOdontogram.linkedTreatmentModal.descriptionReplace',
                    'This treatment cannot be replaced directly on the Odontogram because it is linked to an existing Treatment Plan:',
                  )
                : t(
                    'patientOdontogram.linkedTreatmentModal.descriptionClear',
                    'This treatment cannot be cleared or removed directly from the Odontogram because it is linked to an existing Treatment Plan:',
                  )}
            </p>

            <div className="flex flex-col gap-2">
              {linkedBlockModal.blockedItems.map((item, idx) => (
                <div
                  key={`${item.toothNumber}-${item.surface}-${idx}`}
                  className="p-3 rounded-xl bg-amber-500/[0.06] border border-amber-500/30 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="text-body-sm font-bold text-light-on-surface">
                        {item.treatmentName}
                      </span>
                    </div>
                    <span className="text-label-sm font-bold px-2 py-0.5 rounded-md bg-light-surface border border-hairline-border text-light-on-surface">
                      T{item.toothNumber} · {getSurfaceDisplayName(item.surface, item.toothNumber)}
                    </span>
                  </div>

                  <div className="flex items-center flex-wrap gap-1.5">
                    <span className="text-label-sm font-semibold text-light-on-surface-variant">
                      {t(
                        'patientOdontogram.linkedTreatmentModal.linkedPlansLabel',
                        'Linked Treatment Plan',
                      )}
                      :
                    </span>
                    {item.plans.map((plan) => {
                      const meta = PLAN_STATUS_META[plan.status] || PLAN_STATUS_META.CREATED;
                      const statusLabel = t(
                        `patientTreatmentPlan.${meta.labelKey}`,
                        meta.defaultLabel,
                      );
                      return (
                        <StageBadge key={`${plan.id}-${plan.name}`} variant={meta.variant} size="sm">
                          <span>{plan.name}</span>
                          <span className="opacity-70">·</span>
                          <span>{statusLabel}</span>
                        </StageBadge>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <AlertBanner
              variant="info"
              message={
                linkedBlockModal.isBulkQuadrant
                  ? `${t(
                      'patientOdontogram.linkedTreatmentModal.howToRemoveHint',
                      'To clear or modify this treatment, open the Treatment Plan page, remove the service from the linked plan and save the plan, then return to the Odontogram.',
                    )} ${t(
                      'patientOdontogram.linkedTreatmentModal.quadrantClearHint',
                      'Tip: Unlinked treatments in this quadrant can still be removed individually using their remove (×) button.',
                    )}`
                  : t(
                      'patientOdontogram.linkedTreatmentModal.howToRemoveHint',
                      'To clear or modify this treatment, open the Treatment Plan page, remove the service from the linked plan and save the plan, then return to the Odontogram.',
                    )
              }
            />
          </div>
        )}
      </ModalShell>
    </div>
  );
};
