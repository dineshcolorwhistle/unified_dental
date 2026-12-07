import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { Tooltip } from '../../components/common/Tooltip';
import { ToothIcon } from '../../components/common/ToothIcon';
import {
  OdontogramTeethChart,
  FindingItem,
  getSurfaceDisplayName,
  getToothZoneAndQuadrant,
  ToothZone,
  ToothQuadrant,
} from '../../components/common/OdontogramTeethChart';
import {
  labOdontogramService,
  LabTeethModel,
  LabOdontogramCatalogItem,
  WorkOrderOdontogramResponse,
} from '../../services/labOdontogramService';
import { formatDateTime } from '../../core/utils/dateUtils';
import { getApiErrorMessage } from '../../core/utils/apiError';
import {
  BentoCard,
  StageBadge,
  SegmentedTabs,
  AlertBanner,
  AppIcon,
} from '../../components/ui';

type ActiveTab = 'DIAGNOSTICS' | 'TREATMENT';

interface BrushCondition {
  id?: string;
  name: string;
  color: string;
  appliesToWholeTooth: boolean;
}

interface AppliedDiagnosticItem {
  id?: string;
  toothNumber: number;
  surface: string;
  diagnosticName: string;
  color: string;
  diagnosticId?: string | null;
  notes?: string | null;
}

interface AppliedTreatmentItem {
  id?: string;
  toothNumber: number;
  surface: string;
  treatmentName: string;
  color: string;
  treatmentId?: string | null;
  notes?: string | null;
}

export const WorkOrderOdontogramPage: React.FC = () => {
  const { workOrderId } = useParams<{ workOrderId: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { toast } = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const { isTenantAdmin, isLabAdmin, isLabTechnician, user } = useAuth();
  const { socket } = useNotifications();

  const canConfigureSettings = Boolean(isTenantAdmin || isLabAdmin || user?.isSuperAdmin);
  const backRoute = isLabTechnician ? '/lab/work-orders/my' : '/lab/work-orders';

  const [loading, setLoading] = useState<boolean>(true);
  const [savingAll, setSavingAll] = useState<boolean>(false);
  const [data, setData] = useState<WorkOrderOdontogramResponse | null>(null);
  const [isDirty, setIsDirty] = useState<boolean>(false);

  // Active workspace tab
  const [activeTab, setActiveTab] = useState<ActiveTab>('DIAGNOSTICS');

  // WO-scoped dentition model
  const [localTeethModel, setLocalTeethModel] = useState<LabTeethModel>('ADULT');
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [notes, setNotes] = useState<string>('');

  // Branch-scoped catalogs from Lab Odontogram Settings
  const [catalogDiagnostics, setCatalogDiagnostics] = useState<LabOdontogramCatalogItem[]>([]);
  const [catalogTreatments, setCatalogTreatments] = useState<LabOdontogramCatalogItem[]>([]);

  // Diagnostics & Treatment Plan states
  const [findings, setFindings] = useState<AppliedDiagnosticItem[]>([]);
  const [activeDiagBrush, setActiveDiagBrush] = useState<BrushCondition | 'CLEAR'>('CLEAR');

  const [appliedTreatments, setAppliedTreatments] = useState<AppliedTreatmentItem[]>([]);
  const [activeTreatBrush, setActiveTreatBrush] = useState<BrushCondition | 'CLEAR'>('CLEAR');

  // Selected tooth & surface for highlighting
  const [selectedTooth, setSelectedTooth] = useState<number | null>(null);
  const [selectedSurface, setSelectedSurface] = useState<string | null>(null);

  const canModify = Boolean(data?.canModify);

  const formatLastSaved = (dateStr?: string | null): string => {
    if (!dateStr) return t('workOrderOdontogram.notSavedYet');
    const formatted = formatDateTime(dateStr);
    return formatted === '—' ? t('workOrderOdontogram.notSavedYet') : formatted;
  };

  const syncStateFromResponse = useCallback((res: WorkOrderOdontogramResponse) => {
    setData(res);
    const resolvedModel: LabTeethModel =
      res.odontogram?.teethModel || res.config?.defaultTeethModel || 'ADULT';
    setLocalTeethModel(resolvedModel);
    setNotes(res.odontogram?.notes || '');
    setLastSavedTime(res.odontogram?.updatedAt || res.odontogram?.createdAt || null);

    setFindings(
      (res.diagnostics || []).map((d) => ({
        id: d.id,
        toothNumber: d.toothNumber,
        surface: d.surface || 'WHOLE',
        diagnosticName: d.diagnosticName,
        color: d.color || '#EF4444',
        diagnosticId: d.diagnosticId,
        notes: d.notes,
      })),
    );

    setAppliedTreatments(
      (res.treatments || []).map((tr) => ({
        id: tr.id,
        toothNumber: tr.toothNumber,
        surface: tr.surface || 'WHOLE',
        treatmentName: tr.treatmentName,
        color: tr.color || '#3B82F6',
        treatmentId: tr.treatmentId,
        notes: tr.notes,
      })),
    );

    const diags = res.catalogDiagnostics || [];
    const treats = res.catalogTreatments || [];
    setCatalogDiagnostics(diags);
    setCatalogTreatments(treats);

    if (diags.length > 0) {
      setActiveDiagBrush((prev) => {
        if (prev !== 'CLEAR' && diags.some((d) => d.id === prev.id || d.name === prev.name)) {
          return prev;
        }
        return {
          id: diags[0].id,
          name: diags[0].name,
          color: diags[0].color,
          appliesToWholeTooth: diags[0].appliesToWholeTooth,
        };
      });
    } else {
      setActiveDiagBrush('CLEAR');
    }

    if (treats.length > 0) {
      setActiveTreatBrush((prev) => {
        if (prev !== 'CLEAR' && treats.some((tr) => tr.id === prev.id || tr.name === prev.name)) {
          return prev;
        }
        return {
          id: treats[0].id,
          name: treats[0].name,
          color: treats[0].color,
          appliesToWholeTooth: treats[0].appliesToWholeTooth,
        };
      });
    } else {
      setActiveTreatBrush('CLEAR');
    }

    setIsDirty(false);
  }, []);

  const fetchData = useCallback(async () => {
    if (!workOrderId) return;
    try {
      setLoading(true);
      const res = await labOdontogramService.getWorkOrderOdontogram(workOrderId);
      syncStateFromResponse(res);
    } catch (err: any) {
      toastRef.current.error(getApiErrorMessage(err, t('workOrderOdontogram.failedLoad')));
    } finally {
      setLoading(false);
    }
  }, [workOrderId, syncStateFromResponse, t]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Real-time Socket.IO sync if another user updates this WO odontogram
  useEffect(() => {
    if (!socket || !workOrderId) return;
    const handleRemoteUpdate = async (payload: any) => {
      if (payload?.workOrderId !== workOrderId) return;
      if (isDirty) {
        toastRef.current.info(t('workOrderOdontogram.remoteUpdatedToast'));
        return;
      }
      try {
        const res = await labOdontogramService.getWorkOrderOdontogram(workOrderId);
        syncStateFromResponse(res);
      } catch {
        // Silent background refresh
      }
    };

    socket.on('work_order:odontogram_updated', handleRemoteUpdate);
    return () => {
      socket.off('work_order:odontogram_updated', handleRemoteUpdate);
    };
  }, [socket, workOrderId, isDirty, syncStateFromResponse, t]);

  const dynamicDiagnostics: BrushCondition[] = useMemo(
    () =>
      catalogDiagnostics.map((cd) => ({
        id: cd.id,
        name: cd.name,
        color: cd.color || '#EF4444',
        appliesToWholeTooth: Boolean(cd.appliesToWholeTooth),
      })),
    [catalogDiagnostics],
  );

  const dynamicTreatments: BrushCondition[] = useMemo(
    () =>
      catalogTreatments.map((ct) => ({
        id: ct.id,
        name: ct.name,
        color: ct.color || '#3B82F6',
        appliesToWholeTooth: Boolean(ct.appliesToWholeTooth),
      })),
    [catalogTreatments],
  );

  const diagnosticChartItems: FindingItem[] = useMemo(
    () =>
      findings.map((d) => ({
        id: d.id,
        toothNumber: d.toothNumber,
        surface: d.surface,
        name: d.diagnosticName,
        diagnosticName: d.diagnosticName,
        color: d.color,
        notes: d.notes,
        diagnosticId: d.diagnosticId,
      })),
    [findings],
  );

  const treatmentChartItems: FindingItem[] = useMemo(
    () =>
      appliedTreatments.map((tr) => ({
        id: tr.id,
        toothNumber: tr.toothNumber,
        surface: tr.surface,
        name: tr.treatmentName,
        treatmentName: tr.treatmentName,
        color: tr.color,
        notes: tr.notes,
        treatmentId: tr.treatmentId,
      })),
    [appliedTreatments],
  );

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

  const markedTeethCount = useMemo(() => {
    const unique = new Set<number>();
    findings.forEach((f) => unique.add(f.toothNumber));
    appliedTreatments.forEach((tr) => unique.add(tr.toothNumber));
    return unique.size;
  }, [findings, appliedTreatments]);

  // Diagnostics Interaction Handlers
  const handleDiagnosticSurfaceClick = (toothNumber: number, surface: string) => {
    setSelectedTooth(toothNumber);
    setSelectedSurface(surface);
    if (!canModify) return;

    const upperSurface = surface.toUpperCase();

    if (activeDiagBrush === 'CLEAR') {
      setFindings((prev) =>
        upperSurface === 'WHOLE'
          ? prev.filter((f) => f.toothNumber !== toothNumber)
          : prev.filter(
              (f) => !(f.toothNumber === toothNumber && f.surface.toUpperCase() === upperSurface),
            ),
      );
      setIsDirty(true);
      return;
    }

    if (!activeDiagBrush) return;

    const targetSurface =
      upperSurface === 'WHOLE' || activeDiagBrush.appliesToWholeTooth ? 'WHOLE' : upperSurface;

    setFindings((prev) => {
      const filtered = prev.filter(
        (f) => !(f.toothNumber === toothNumber && f.surface.toUpperCase() === targetSurface),
      );
      return [
        ...filtered,
        {
          toothNumber,
          surface: targetSurface,
          diagnosticName: activeDiagBrush.name,
          color: activeDiagBrush.color,
          diagnosticId: activeDiagBrush.id,
        },
      ];
    });
    setIsDirty(true);
  };

  const handleDiagnosticToothClick = (toothNumber: number) => {
    setSelectedTooth(toothNumber);
    if (!canModify) return;

    if (activeDiagBrush === 'CLEAR') {
      setFindings((prev) => prev.filter((f) => f.toothNumber !== toothNumber));
      setIsDirty(true);
      return;
    }

    if (activeDiagBrush.appliesToWholeTooth) {
      handleDiagnosticSurfaceClick(toothNumber, 'WHOLE');
    }
  };

  // Treatment Plan Interaction Handlers
  const handleTreatmentSurfaceClick = (toothNumber: number, surface: string) => {
    setSelectedTooth(toothNumber);
    setSelectedSurface(surface);
    if (!canModify) return;

    const upperSurface = surface.toUpperCase();

    if (activeTreatBrush === 'CLEAR') {
      setAppliedTreatments((prev) =>
        upperSurface === 'WHOLE'
          ? prev.filter((tr) => tr.toothNumber !== toothNumber)
          : prev.filter(
              (tr) => !(tr.toothNumber === toothNumber && tr.surface.toUpperCase() === upperSurface),
            ),
      );
      setIsDirty(true);
      return;
    }

    if (!activeTreatBrush) return;

    const targetSurface =
      upperSurface === 'WHOLE' || activeTreatBrush.appliesToWholeTooth ? 'WHOLE' : upperSurface;

    setAppliedTreatments((prev) => {
      const filtered = prev.filter(
        (tr) => !(tr.toothNumber === toothNumber && tr.surface.toUpperCase() === targetSurface),
      );
      return [
        ...filtered,
        {
          toothNumber,
          surface: targetSurface,
          treatmentName: activeTreatBrush.name,
          color: activeTreatBrush.color,
          treatmentId: activeTreatBrush.id,
        },
      ];
    });
    setIsDirty(true);
  };

  const handleTreatmentToothClick = (toothNumber: number) => {
    setSelectedTooth(toothNumber);
    if (!canModify) return;

    if (activeTreatBrush === 'CLEAR') {
      setAppliedTreatments((prev) => prev.filter((tr) => tr.toothNumber !== toothNumber));
      setIsDirty(true);
      return;
    }

    if (activeTreatBrush.appliesToWholeTooth) {
      handleTreatmentSurfaceClick(toothNumber, 'WHOLE');
    }
  };

  const handleRemoveTreatment = (item: AppliedTreatmentItem) => {
    if (!canModify) return;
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
    setIsDirty(true);
  };

  const handleClearQuadrantTreatments = (zone: ToothZone, quadrant: ToothQuadrant) => {
    if (!canModify) return;
    setAppliedTreatments((prev) =>
      prev.filter((tr) => {
        const zq = getToothZoneAndQuadrant(tr.toothNumber);
        return !(zq.zone === zone && zq.quadrant === quadrant);
      }),
    );
    setIsDirty(true);
  };

  // Save WO Odontogram Atomically
  const handleSaveOdontogram = useCallback(async () => {
    if (!workOrderId || !canModify || savingAll) return;

    try {
      setSavingAll(true);
      const savedRes = await labOdontogramService.saveWorkOrderOdontogram(workOrderId, {
        teethModel: localTeethModel,
        notes,
        diagnostics: findings.map((f) => ({
          toothNumber: f.toothNumber,
          surface: f.surface,
          diagnosticName: f.diagnosticName,
          color: f.color,
          notes: f.notes || undefined,
          diagnosticId: f.diagnosticId || undefined,
        })),
        treatments: appliedTreatments.map((tr) => ({
          toothNumber: tr.toothNumber,
          surface: tr.surface,
          treatmentName: tr.treatmentName,
          color: tr.color,
          notes: tr.notes || undefined,
          treatmentId: tr.treatmentId || undefined,
        })),
      });

      syncStateFromResponse(savedRes);
      setLastSavedTime(savedRes.odontogram?.updatedAt || new Date().toISOString());
      toastRef.current.success(t('workOrderOdontogram.saveSuccess'));
    } catch (err: any) {
      toastRef.current.error(getApiErrorMessage(err, t('workOrderOdontogram.saveFailed')));
    } finally {
      setSavingAll(false);
    }
  }, [
    workOrderId,
    canModify,
    savingAll,
    localTeethModel,
    notes,
    findings,
    appliedTreatments,
    syncStateFromResponse,
    t,
  ]);

  // Ctrl+S / Cmd+S keyboard shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (canModify && !savingAll) {
          handleSaveOdontogram();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canModify, savingAll, handleSaveOdontogram]);

  const renderQuadrantRow = (zone: ToothZone, quadrant: ToothQuadrant, accentRow: boolean) => {
    const isPosterior = zone === 'POSTERIOR';
    const isHighlighted =
      selectedZoneQuad?.zone === zone && selectedZoneQuad?.quadrant === quadrant;
    const items = treatmentsByZoneAndQuad[zone][quadrant];

    return (
      <div
        key={`${zone}-${quadrant}`}
        className={`rounded-md px-3.5 py-2.5 min-h-[46px] flex items-start justify-between gap-3 border transition-colors ${
          isHighlighted
            ? isPosterior
              ? 'border-light-primary bg-stage-blue-bg/50'
              : 'border-light-secondary bg-stage-violet-bg/50'
            : accentRow
            ? `border-hairline-border bg-slate-well border-l-[3px] ${
                isPosterior ? 'border-l-light-primary' : 'border-l-light-secondary'
              }`
            : 'border-hairline-border bg-slate-well'
        }`}
      >
        <StageBadge variant="slate" size="sm" mono className="shrink-0 mt-0.5">
          {quadrant}
        </StageBadge>

        {items.length === 0 ? (
          <span className="font-body text-body-sm text-light-on-surface-variant ml-auto my-auto">
            —
          </span>
        ) : (
          <div className="flex items-center justify-between flex-wrap gap-2 flex-1 min-w-0">
            <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
              {items.map((tr, i) => (
                <div
                  key={`${zone}-${quadrant}-${tr.toothNumber}-${tr.surface}-${i}`}
                  className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-label-md border ${
                    isPosterior
                      ? 'bg-stage-blue-bg border-stage-blue-border text-stage-blue-text'
                      : 'bg-stage-violet-bg border-stage-violet-border text-stage-violet-text'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-[2px] shrink-0"
                    style={{ backgroundColor: tr.color }}
                  />
                  <span>
                    <strong>T{tr.toothNumber}</strong> (
                    {getSurfaceDisplayName(tr.surface, tr.toothNumber)}):{' '}
                    <strong>{tr.treatmentName}</strong>
                  </span>
                  {canModify && (
                    <Tooltip content={t('workOrderOdontogram.removeChipTooltip')}>
                      <button
                        type="button"
                        onClick={() => handleRemoveTreatment(tr)}
                        aria-label={t('workOrderOdontogram.removeChipTooltip')}
                        className="inline-flex items-center justify-center p-0.5 hover:opacity-75"
                      >
                        <AppIcon name="close" size="sm" />
                      </button>
                    </Tooltip>
                  )}
                </div>
              ))}
            </div>

            {canModify && (
              <button
                type="button"
                onClick={() => handleClearQuadrantTreatments(zone, quadrant)}
                className="font-label text-label-md font-semibold text-light-on-surface-variant hover:text-light-error px-1.5 py-1 min-h-[30px] shrink-0 transition-colors"
              >
                {t('workOrderOdontogram.clear')}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderClinicalNotesCard = () => (
    <BentoCard padding="md" className="flex flex-col gap-3">
      <h3 className="font-display text-title-sm font-bold text-light-on-surface m-0">
        {t('workOrderOdontogram.clinicalNotesTitle')}
      </h3>

      <textarea
        className={`ui-textarea min-h-[112px] ${!canModify ? 'opacity-85 cursor-default' : ''}`}
        rows={4}
        value={notes}
        onChange={(e) => {
          setNotes(e.target.value);
          setIsDirty(true);
        }}
        disabled={!canModify}
        readOnly={!canModify}
        placeholder={t('workOrderOdontogram.clinicalNotesPlaceholder')}
      />
    </BentoCard>
  );

  const renderBrushToolbar = (
    kind: 'diagnostic' | 'treatment',
    items: BrushCondition[],
    activeBrush: BrushCondition | 'CLEAR',
    setActiveBrush: (b: BrushCondition | 'CLEAR') => void,
  ) => (
    <div className="flex items-center flex-wrap gap-2.5">
      <button
        type="button"
        disabled={!canModify}
        onClick={() => canModify && setActiveBrush('CLEAR')}
        className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-sm font-label text-label-md font-semibold border transition-all ${
          activeBrush === 'CLEAR'
            ? 'border-light-error bg-stage-rose-bg text-stage-rose-text ring-2 ring-light-error/20'
            : 'border-hairline-border bg-slate-well text-light-on-surface hover:bg-light-surface'
        } ${!canModify ? 'opacity-60 cursor-not-allowed' : ''}`}
      >
        <AppIcon name="ink_eraser" size="md" />
        <span>{t('workOrderOdontogram.clear')}</span>
      </button>

      {items.length === 0 ? (
        <div className="flex items-center flex-wrap gap-2 text-light-on-surface-variant font-body text-body-sm italic px-1.5 py-1">
          <AppIcon name="error_outline" size="md" className="text-warning shrink-0" />
          <span>
            {kind === 'diagnostic'
              ? t('workOrderOdontogram.noDiagnosticsConfigured')
              : t('workOrderOdontogram.noTreatmentsConfigured')}
          </span>
          {canConfigureSettings && (
            <button
              type="button"
              onClick={() => navigate('/lab/odontogram')}
              className="inline-flex items-center gap-1 text-light-primary underline font-semibold not-italic px-1"
            >
              <AppIcon name="settings" size="sm" />
              <span>{t('workOrderOdontogram.configureSettings')}</span>
            </button>
          )}
        </div>
      ) : (
        items.map((condition) => {
          const isSelected = activeBrush !== 'CLEAR' && activeBrush.name === condition.name;

          return (
            <button
              key={condition.id || condition.name}
              type="button"
              disabled={!canModify}
              onClick={() => canModify && setActiveBrush(condition)}
              style={{
                borderColor: isSelected ? condition.color : undefined,
                backgroundColor: isSelected ? `${condition.color}18` : undefined,
                color: isSelected ? condition.color : undefined,
              }}
              className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-sm font-label text-label-md font-semibold border transition-all ${
                isSelected
                  ? 'border-2 shadow-bento'
                  : 'border-hairline-border bg-light-surface text-light-on-surface hover:bg-slate-well'
              } ${!canModify ? 'opacity-75 cursor-not-allowed' : ''}`}
            >
              <span
                className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                style={{ backgroundColor: condition.color }}
              />
              <span>{condition.name}</span>
              {isSelected && <AppIcon name="check" size="sm" />}
              {condition.appliesToWholeTooth && (
                <StageBadge variant="slate" size="sm">
                  {t('workOrderOdontogram.whole')}
                </StageBadge>
              )}
            </button>
          );
        })
      )}
    </div>
  );

  if (loading) {
    return (
      <BentoCard className="py-20 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
        <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
        <span className="font-body text-body-md">{t('workOrderOdontogram.loading')}</span>
      </BentoCard>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col gap-5">
        <div>
          <button
            type="button"
            className="ui-btn-secondary"
            onClick={() => navigate(backRoute)}
          >
            <AppIcon name="arrow_back" size="md" />
            <span>{t('workOrderOdontogram.backToWorkOrders')}</span>
          </button>
        </div>
        <BentoCard padding="lg" className="text-center py-12 flex flex-col items-center gap-3">
          <AppIcon name="error" size="xl" className="text-light-error" />
          <h3 className="font-display text-title-md font-bold text-light-on-surface m-0">
            {t('workOrderOdontogram.failedLoad')}
          </h3>
        </BentoCard>
      </div>
    );
  }

  const wo = data.workOrder;
  const isCompletedOrCancelled = wo.status === 'COMPLETED' || wo.status === 'CANCELLED';

  return (
    <div className="flex flex-col gap-5 pb-6">
      {/* Top Header Card */}
      <BentoCard padding="md" className="shadow-bento-lg">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
            <div className="w-12 h-12 rounded-md bg-stage-blue-bg text-stage-blue-text border border-stage-blue-border flex items-center justify-center shrink-0">
              <ToothIcon size={24} />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="font-display text-headline-sm sm:text-headline-md font-semibold text-light-on-surface tracking-tight m-0">
                  {t('workOrderOdontogram.pageTitle')}
                </h1>
                <StageBadge variant="blue" size="md" mono>
                  #{wo.folioNumber}
                </StageBadge>
                {isDirty && (
                  <StageBadge variant="amber" size="sm" showDot>
                    {t('workOrderOdontogram.unsavedChangesBadge')}
                  </StageBadge>
                )}
              </div>

              <div className="flex items-center gap-x-4 gap-y-1 mt-1.5 font-body text-body-sm text-light-on-surface-variant flex-wrap">
                <span>
                  {t('workOrderOdontogram.patient')}{' '}
                  <strong className="text-light-on-surface">{wo.patient || '—'}</strong>
                </span>
                <span>
                  {t('workOrderOdontogram.doctor')}{' '}
                  <strong className="text-light-on-surface">{wo.doctor?.name || '—'}</strong>
                </span>
                {wo.branch?.name && (
                  <span className="text-light-primary font-semibold">{wo.branch.name}</span>
                )}
                <span className="font-mono text-label-md tabular-nums">
                  {t('workOrderOdontogram.lastSaved')} {formatLastSaved(lastSavedTime)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <SegmentedTabs<LabTeethModel>
              value={localTeethModel}
              onChange={(nextModel) => {
                if (localTeethModel !== nextModel) {
                  setLocalTeethModel(nextModel);
                  if (canModify) setIsDirty(true);
                }
              }}
              ariaLabel="Teeth Model"
              items={[
                { key: 'ADULT', label: t('workOrderOdontogram.models.adult') },
                { key: 'CHILD', label: t('workOrderOdontogram.models.child') },
                { key: 'COMPLETE', label: t('workOrderOdontogram.models.complete') },
              ]}
            />

            {canModify ? (
              <button
                type="button"
                className="ui-btn-primary"
                onClick={handleSaveOdontogram}
                disabled={savingAll}
              >
                <AppIcon
                  name={savingAll ? 'progress_activity' : 'save'}
                  size="md"
                  className={savingAll ? 'animate-spin' : ''}
                />
                <span>
                  {savingAll
                    ? t('workOrderOdontogram.saving')
                    : t('workOrderOdontogram.saveOdontogram')}
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="ui-btn-secondary"
                onClick={() => navigate(backRoute)}
              >
                <AppIcon name="arrow_back" size="md" />
                <span>{t('workOrderOdontogram.backToWorkOrders')}</span>
              </button>
            )}
          </div>
        </div>
      </BentoCard>

      {/* Read-only Notice */}
      {!canModify && (
        <AlertBanner
          variant="warning"
          icon="lock"
          description={
            isCompletedOrCancelled
              ? t('workOrderOdontogram.readOnlyCompletedNotice', {
                  status: t(`enums.workOrderStatus.${wo.status}`, wo.status),
                })
              : t('workOrderOdontogram.readOnlyRoleNotice')
          }
        />
      )}

      {/* Workspace Segmented Tabs */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <SegmentedTabs<ActiveTab>
          value={activeTab}
          onChange={(tab) => setActiveTab(tab)}
          items={[
            {
              key: 'DIAGNOSTICS',
              label: t('workOrderOdontogram.tabs.diagnostics'),
              icon: 'monitoring',
              count: findings.length,
            },
            {
              key: 'TREATMENT',
              label: t('workOrderOdontogram.tabs.treatmentPlan'),
              icon: 'layers',
              count: appliedTreatments.length,
            },
          ]}
        />
      </div>

      {/* TAB 1: ODONTOGRAM DIAGNOSTICS */}
      {activeTab === 'DIAGNOSTICS' && (
        <div className="flex flex-col gap-5">
          <BentoCard padding="md" className="flex flex-col gap-3.5">
            <div className="font-body text-body-sm text-light-on-surface-variant">
              {t('workOrderOdontogram.diagnosticsHint')}
            </div>
            {renderBrushToolbar(
              'diagnostic',
              dynamicDiagnostics,
              activeDiagBrush,
              setActiveDiagBrush,
            )}
          </BentoCard>

          <BentoCard padding="sm">
            <OdontogramTeethChart
              teethModel={localTeethModel}
              findings={diagnosticChartItems}
              selectedTooth={selectedTooth}
              selectedSurface={selectedSurface}
              onToothClick={handleDiagnosticToothClick}
              onSurfaceClick={handleDiagnosticSurfaceClick}
              readOnly={!canModify}
            />
          </BentoCard>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <BentoCard padding="md" className="flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-title-sm font-bold text-light-on-surface m-0">
                  {t('workOrderOdontogram.appliedFindings')} ({findings.length})
                </h3>

                {findings.length > 0 && canModify && (
                  <button
                    type="button"
                    onClick={() => {
                      setFindings([]);
                      setIsDirty(true);
                    }}
                    className="inline-flex items-center gap-1.5 text-light-error hover:bg-stage-rose-bg px-2.5 py-1.5 rounded-sm font-label text-label-md font-semibold transition-colors"
                  >
                    <AppIcon name="delete" size="sm" />
                    <span>{t('workOrderOdontogram.clearAll')}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2 content-start min-h-[104px]">
                {findings.length === 0 ? (
                  <div className="flex items-center justify-center w-full py-6 px-3 text-light-on-surface-variant font-body text-body-sm italic text-center">
                    {t('workOrderOdontogram.noMarkingsYet')}
                  </div>
                ) : (
                  findings.map((f, idx) => (
                    <div
                      key={`${f.toothNumber}-${f.surface}-${idx}`}
                      className="inline-flex items-center gap-1.5 bg-stage-rose-bg border border-stage-rose-border rounded-sm px-2.5 py-1 text-label-md text-stage-rose-text"
                    >
                      <span
                        className="w-2 h-2 rounded-[2px] shrink-0"
                        style={{ backgroundColor: f.color }}
                      />
                      <span>
                        <strong>T{f.toothNumber}</strong> (
                        {getSurfaceDisplayName(f.surface, f.toothNumber)}):{' '}
                        <strong>{f.diagnosticName}</strong>
                      </span>
                      {canModify && (
                        <button
                          type="button"
                          onClick={() => {
                            setFindings((prev) => prev.filter((_, i) => i !== idx));
                            setIsDirty(true);
                          }}
                          className="inline-flex items-center justify-center p-0.5 hover:opacity-75"
                        >
                          <AppIcon name="close" size="sm" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </BentoCard>

            {renderClinicalNotesCard()}
          </div>
        </div>
      )}

      {/* TAB 2: TREATMENT PLAN */}
      {activeTab === 'TREATMENT' && (
        <div className="flex flex-col gap-5">
          <BentoCard padding="md" className="flex flex-col gap-3.5">
            <div className="font-body text-body-sm text-light-on-surface-variant">
              {t('workOrderOdontogram.treatmentHint')}
            </div>
            {renderBrushToolbar(
              'treatment',
              dynamicTreatments,
              activeTreatBrush,
              setActiveTreatBrush,
            )}
          </BentoCard>

          <BentoCard padding="sm">
            <OdontogramTeethChart
              teethModel={localTeethModel}
              findings={treatmentChartItems}
              selectedTooth={selectedTooth}
              selectedSurface={selectedSurface}
              onToothClick={handleTreatmentToothClick}
              onSurfaceClick={handleTreatmentSurfaceClick}
              readOnly={!canModify}
            />
          </BentoCard>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <BentoCard padding="md" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-title-sm font-bold text-stage-amber-text uppercase tracking-wider">
                  {t('workOrderOdontogram.zonaPosterior')}
                </span>
                <span className="font-label text-label-md font-semibold text-light-on-surface-variant">
                  {t('workOrderOdontogram.quadrantsHeader')}
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {renderQuadrantRow('POSTERIOR', 'Q1', false)}
                {renderQuadrantRow('POSTERIOR', 'Q2', true)}
                {renderQuadrantRow('POSTERIOR', 'Q3', false)}
                {renderQuadrantRow('POSTERIOR', 'Q4', true)}
              </div>
            </BentoCard>

            <BentoCard padding="md" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-title-sm font-bold text-stage-amber-text uppercase tracking-wider">
                  {t('workOrderOdontogram.zonaAnterior')}
                </span>
                <span className="font-label text-label-md font-semibold text-light-on-surface-variant">
                  {t('workOrderOdontogram.quadrantsHeader')}
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {renderQuadrantRow('ANTERIOR', 'Q1', false)}
                {renderQuadrantRow('ANTERIOR', 'Q2', true)}
                {renderQuadrantRow('ANTERIOR', 'Q3', false)}
                {renderQuadrantRow('ANTERIOR', 'Q4', true)}
              </div>
            </BentoCard>
          </div>

          {renderClinicalNotesCard()}
        </div>
      )}

      {/* Bottom Action Bar */}
      <BentoCard padding="md" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center flex-wrap gap-2 font-body text-body-sm text-light-on-surface-variant">
          <strong className="text-light-on-surface">
            {t('workOrderOdontogram.teethMarked', { count: markedTeethCount })}
          </strong>
          {canModify && (
            <>
              <span>·</span>
              <span>{t('workOrderOdontogram.ctrlSTip')}</span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
          <button
            type="button"
            className="ui-btn-secondary"
            onClick={() => navigate(backRoute)}
          >
            {canModify
              ? t('workOrderOdontogram.cancel')
              : t('workOrderOdontogram.backToWorkOrders')}
          </button>

          {canModify && (
            <button
              type="button"
              className="ui-btn-primary"
              onClick={handleSaveOdontogram}
              disabled={savingAll}
            >
              <AppIcon
                name={savingAll ? 'progress_activity' : 'save'}
                size="md"
                className={savingAll ? 'animate-spin' : ''}
              />
              <span>
                {savingAll
                  ? t('workOrderOdontogram.saving')
                  : t('workOrderOdontogram.saveOdontogram')}
              </span>
            </button>
          )}
        </div>
      </BentoCard>
    </div>
  );
};
