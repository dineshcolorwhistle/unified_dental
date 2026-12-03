import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Activity,
  Layers,
  Save,
  Loader2,
  AlertCircle,
  Eraser,
  Check,
  Trash2,
  X,
  Lock,
  Settings,
} from 'lucide-react';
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

  // WO-scoped dentition model (preloaded from LabOdontogramConfig when WO has no saved odontogram yet)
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
    // Preload selected model from Lab Odontogram Settings if this WO has not saved an odontogram yet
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

  // Dynamic brushes from Lab Odontogram Settings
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

  // Chart items mapped for shared <OdontogramTeethChart />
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

  // Group treatments by Zone (POSTERIOR / ANTERIOR) & Quadrant (Q1..Q4)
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

  // ─── Diagnostics Interaction Handlers ────────────────────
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

  // ─── Treatment Plan Interaction Handlers ─────────────────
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

  // ─── Save WO Odontogram Atomically ───────────────────────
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

  // ─── Reusable Quadrant Row Renderer (Matching Image 2) ───
  const renderQuadrantRow = (zone: ToothZone, quadrant: ToothQuadrant, accentRow: boolean) => {
    const isPosterior = zone === 'POSTERIOR';
    const accentColor = isPosterior ? '#0284c7' : '#db2777';
    const highlightBg = isPosterior ? 'rgba(2, 132, 199, 0.04)' : 'rgba(219, 39, 119, 0.04)';
    const chipBg = isPosterior ? '#f0f9ff' : '#fdf2f8';
    const chipBorder = isPosterior ? '#bae6fd' : '#fbcfe8';
    const chipColor = isPosterior ? '#0369a1' : '#9d174d';

    const isHighlighted =
      selectedZoneQuad?.zone === zone && selectedZoneQuad?.quadrant === quadrant;
    const items = treatmentsByZoneAndQuad[zone][quadrant];

    return (
      <div
        key={`${zone}-${quadrant}`}
        style={{
          border: isHighlighted
            ? `1.5px solid ${accentColor}`
            : '1px solid var(--border-color)',
          borderLeft: accentRow
            ? `3px solid ${accentColor}`
            : isHighlighted
            ? `1.5px solid ${accentColor}`
            : '1px solid var(--border-color)',
          borderRadius: '10px',
          backgroundColor: isHighlighted ? highlightBg : 'var(--bg-surface)',
          padding: '10px 14px',
          minHeight: '46px',
          display: 'flex',
          alignItems: items.length > 0 ? 'flex-start' : 'center',
          justifyContent: 'space-between',
          gap: '12px',
          transition: 'all 0.15s ease',
        }}
      >
        <span
          style={{
            fontSize: '11.5px',
            fontWeight: 800,
            padding: '3px 8px',
            borderRadius: '6px',
            backgroundColor: 'var(--bg-surface-muted)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-main)',
            flexShrink: 0,
            marginTop: items.length > 0 ? '2px' : 0,
          }}
        >
          {quadrant}
        </span>

        {items.length === 0 ? (
          <span
            style={{
              fontSize: '13px',
              color: 'var(--text-subtle)',
              fontWeight: 500,
              marginLeft: 'auto',
            }}
          >
            —
          </span>
        ) : (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
              flex: 1,
              minWidth: 0,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', flex: 1, minWidth: 0 }}>
              {items.map((tr, i) => (
                <div
                  key={`${zone}-${quadrant}-${tr.toothNumber}-${tr.surface}-${i}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    backgroundColor: chipBg,
                    border: `1px solid ${chipBorder}`,
                    borderRadius: '6px',
                    padding: '4px 8px',
                    fontSize: '12px',
                    color: chipColor,
                  }}
                >
                  <span
                    style={{
                      width: '8px',
                      height: '8px',
                      borderRadius: '2px',
                      backgroundColor: tr.color,
                      flexShrink: 0,
                    }}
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
                        style={{
                          background: 'none',
                          border: 'none',
                          color: chipColor,
                          cursor: 'pointer',
                          padding: '2px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <X size={12} />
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
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: '4px 6px',
                  minHeight: '30px',
                  flexShrink: 0,
                }}
              >
                {t('workOrderOdontogram.clear')}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  // ─── Reusable Clinical Notes Card ────────────────────────
  const renderClinicalNotesCard = () => (
    <div
      className="card"
      style={{
        padding: '20px 24px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}
    >
      <h3
        style={{
          fontSize: '15px',
          fontWeight: 700,
          color: 'var(--text-heading)',
          margin: 0,
        }}
      >
        {t('workOrderOdontogram.clinicalNotesTitle')}
      </h3>

      <textarea
        className="form-input"
        rows={4}
        value={notes}
        onChange={(e) => {
          setNotes(e.target.value);
          setIsDirty(true);
        }}
        disabled={!canModify}
        readOnly={!canModify}
        placeholder={t('workOrderOdontogram.clinicalNotesPlaceholder')}
        style={{
          width: '100%',
          minHeight: '104px',
          resize: 'vertical',
          fontSize: '13.5px',
          lineHeight: 1.5,
          opacity: canModify ? 1 : 0.85,
        }}
      />
    </div>
  );

  // ─── Reusable Brush Toolbar Renderer ─────────────────────
  const renderBrushToolbar = (
    kind: 'diagnostic' | 'treatment',
    items: BrushCondition[],
    activeBrush: BrushCondition | 'CLEAR',
    setActiveBrush: (b: BrushCondition | 'CLEAR') => void,
  ) => (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '10px',
      }}
    >
      <button
        type="button"
        className="wo-odontogram-brush-btn"
        disabled={!canModify}
        onClick={() => canModify && setActiveBrush('CLEAR')}
        style={{
          border: activeBrush === 'CLEAR' ? '2px solid #ef4444' : '1px solid var(--border-color)',
          backgroundColor:
            activeBrush === 'CLEAR' ? 'rgba(239, 68, 68, 0.08)' : 'var(--bg-surface)',
          color: activeBrush === 'CLEAR' ? '#ef4444' : 'var(--text-main)',
          cursor: canModify ? 'pointer' : 'not-allowed',
          opacity: canModify ? 1 : 0.6,
        }}
      >
        <Eraser size={15} />
        <span>{t('workOrderOdontogram.clear')}</span>
      </button>

      {items.length === 0 ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
            color: 'var(--text-muted)',
            fontSize: '13px',
            fontStyle: 'italic',
            padding: '4px 6px',
          }}
        >
          <AlertCircle size={15} style={{ color: '#f59e0b', flexShrink: 0 }} />
          <span>
            {kind === 'diagnostic'
              ? t('workOrderOdontogram.noDiagnosticsConfigured')
              : t('workOrderOdontogram.noTreatmentsConfigured')}
          </span>
          {canConfigureSettings && (
            <button
              type="button"
              onClick={() => navigate('/lab/odontogram')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                background: 'none',
                border: 'none',
                color: '#0284c7',
                textDecoration: 'underline',
                fontSize: '13px',
                fontWeight: 600,
                fontStyle: 'normal',
                cursor: 'pointer',
                padding: '2px 4px',
              }}
            >
              <Settings size={13} />
              <span>{t('workOrderOdontogram.configureSettings')}</span>
            </button>
          )}
        </div>
      ) : (
        items.map((condition) => {
          const isSelected =
            activeBrush !== 'CLEAR' && activeBrush.name === condition.name;

          return (
            <button
              key={condition.id || condition.name}
              type="button"
              className="wo-odontogram-brush-btn"
              disabled={!canModify}
              onClick={() => canModify && setActiveBrush(condition)}
              style={{
                border: isSelected
                  ? `2px solid ${condition.color}`
                  : '1px solid var(--border-color)',
                backgroundColor: isSelected
                  ? `${condition.color}18`
                  : 'var(--bg-surface)',
                color: isSelected ? condition.color : 'var(--text-main)',
                cursor: canModify ? 'pointer' : 'not-allowed',
                opacity: canModify ? 1 : 0.75,
              }}
            >
              <span
                style={{
                  width: '10px',
                  height: '10px',
                  borderRadius: '3px',
                  backgroundColor: condition.color,
                  flexShrink: 0,
                }}
              />
              <span>{condition.name}</span>
              {isSelected && <Check size={14} style={{ color: condition.color }} />}
              {condition.appliesToWholeTooth && (
                <span
                  style={{
                    backgroundColor: 'var(--bg-surface-muted)',
                    color: 'var(--text-muted)',
                    fontSize: '10.5px',
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: '4px',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  {t('workOrderOdontogram.whole')}
                </span>
              )}
            </button>
          );
        })
      )}
    </div>
  );

  // ─── Loading & Error Fallback Views ──────────────────────
  if (loading) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '80px 0',
          gap: '12px',
        }}
      >
        <Loader2 size={36} className="spinner" style={{ color: 'var(--primary-600)' }} />
        <span style={{ fontSize: '14px', color: 'var(--text-muted)' }}>
          {t('workOrderOdontogram.loading')}
        </span>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="wo-odontogram-page">
        <div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate(backRoute)}
            style={{ minHeight: '42px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          >
            <ArrowLeft size={16} />
            <span>{t('workOrderOdontogram.backToWorkOrders')}</span>
          </button>
        </div>
        <div className="card" style={{ padding: '40px 24px', textAlign: 'center' }}>
          <AlertCircle size={36} style={{ color: '#ef4444', margin: '0 auto 12px' }} />
          <h3 style={{ margin: 0, color: 'var(--text-heading)' }}>
            {t('workOrderOdontogram.failedLoad')}
          </h3>
        </div>
      </div>
    );
  }

  const wo = data.workOrder;
  const isCompletedOrCancelled =
    wo.status === 'COMPLETED' || wo.status === 'CANCELLED';

  return (
    <div className="wo-odontogram-page">
      {/* ─── TOP HEADER CARD ────────────────────────────────── */}
      <div className="card wo-odontogram-header-card">
        <div className="wo-odontogram-header-left">
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              backgroundColor: 'rgba(2, 132, 199, 0.12)',
              color: '#0284c7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <ToothIcon size={26} />
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h1 className="wo-odontogram-header-title">
                {t('workOrderOdontogram.pageTitle')}
              </h1>
              <span
                style={{
                  backgroundColor: 'var(--badge-info-bg)',
                  color: 'var(--badge-info-text)',
                  padding: '3px 10px',
                  borderRadius: '6px',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  fontFamily: 'monospace',
                  letterSpacing: '0.02em',
                }}
              >
                #{wo.folioNumber}
              </span>
              {isDirty && (
                <span
                  style={{
                    backgroundColor: 'var(--badge-warning-bg)',
                    color: 'var(--badge-warning-text)',
                    padding: '2px 8px',
                    borderRadius: '999px',
                    fontSize: '11px',
                    fontWeight: 700,
                  }}
                >
                  {t('workOrderOdontogram.unsavedChangesBadge')}
                </span>
              )}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                marginTop: '6px',
                fontSize: '13px',
                color: 'var(--text-muted)',
                flexWrap: 'wrap',
              }}
            >
              <span>
                {t('workOrderOdontogram.patient')}{' '}
                <strong style={{ color: 'var(--text-heading)' }}>
                  {wo.patient || '—'}
                </strong>
              </span>
              <span>
                {t('workOrderOdontogram.doctor')}{' '}
                <strong style={{ color: 'var(--text-heading)' }}>
                  {wo.doctor?.name || '—'}
                </strong>
              </span>
              {wo.branch?.name && (
                <span style={{ color: 'var(--primary-600)', fontWeight: 600 }}>
                  {wo.branch.name}
                </span>
              )}
              <span style={{ color: 'var(--text-subtle)', fontSize: '12px' }}>
                {t('workOrderOdontogram.lastSaved')} {formatLastSaved(lastSavedTime)}
              </span>
            </div>
          </div>
        </div>

        {/* Right Controls: Teeth Model Switcher + Save Odontogram */}
        <div className="wo-odontogram-header-actions">
          <div className="wo-odontogram-model-switcher" role="group" aria-label="Teeth Model">
            {(
              [
                { key: 'ADULT', label: t('workOrderOdontogram.models.adult') },
                { key: 'CHILD', label: t('workOrderOdontogram.models.child') },
                { key: 'COMPLETE', label: t('workOrderOdontogram.models.complete') },
              ] as Array<{ key: LabTeethModel; label: string }>
            ).map((opt) => {
              const active = localTeethModel === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  className="wo-odontogram-model-btn"
                  onClick={() => {
                    if (localTeethModel !== opt.key) {
                      setLocalTeethModel(opt.key);
                      if (canModify) setIsDirty(true);
                    }
                  }}
                  style={{
                    backgroundColor: active ? '#0284c7' : 'transparent',
                    color: active ? '#ffffff' : 'var(--text-main)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {canModify ? (
            <button
              type="button"
              className="btn btn-primary wo-odontogram-header-save-btn"
              onClick={handleSaveOdontogram}
              disabled={savingAll}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                minHeight: '42px',
                padding: '0 18px',
                borderRadius: '10px',
                fontSize: '13.5px',
                fontWeight: 700,
                backgroundColor: '#0284c7',
                borderColor: '#0284c7',
                cursor: savingAll ? 'not-allowed' : 'pointer',
              }}
            >
              {savingAll ? <Loader2 size={16} className="spinner" /> : <Save size={16} />}
              <span>
                {savingAll
                  ? t('workOrderOdontogram.saving')
                  : t('workOrderOdontogram.saveOdontogram')}
              </span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-secondary wo-odontogram-header-save-btn"
              onClick={() => navigate(backRoute)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                minHeight: '42px',
                padding: '0 16px',
                borderRadius: '10px',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              <ArrowLeft size={16} />
              <span>{t('workOrderOdontogram.backToWorkOrders')}</span>
            </button>
          )}
        </div>
      </div>

      {/* ─── READ-ONLY BANNER WHEN NOT EDITABLE ─────────────── */}
      {!canModify && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '12px 16px',
            borderRadius: '12px',
            backgroundColor: 'var(--badge-warning-bg)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            color: 'var(--badge-warning-text)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          <Lock size={16} style={{ flexShrink: 0 }} />
          <span>
            {isCompletedOrCancelled
              ? t('workOrderOdontogram.readOnlyCompletedNotice', {
                  status: t(`enums.workOrderStatus.${wo.status}`, wo.status),
                })
              : t('workOrderOdontogram.readOnlyRoleNotice')}
          </span>
        </div>
      )}

      {/* ─── TABS BAR (Odontogram Diagnostics | Treatment Plan) ── */}
      <div className="wo-odontogram-tabs">
        <button
          type="button"
          className="wo-odontogram-tab-btn"
          onClick={() => setActiveTab('DIAGNOSTICS')}
          style={{
            borderBottom:
              activeTab === 'DIAGNOSTICS'
                ? '2.5px solid #0284c7'
                : '2.5px solid transparent',
            fontWeight: activeTab === 'DIAGNOSTICS' ? 700 : 500,
            color: activeTab === 'DIAGNOSTICS' ? '#0284c7' : 'var(--text-muted)',
          }}
        >
          <Activity
            size={17}
            style={{ color: activeTab === 'DIAGNOSTICS' ? '#0284c7' : 'var(--text-subtle)' }}
          />
          <span>{t('workOrderOdontogram.tabs.diagnostics')}</span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: activeTab === 'DIAGNOSTICS' ? '#0284c7' : 'var(--border-color)',
              color: activeTab === 'DIAGNOSTICS' ? '#ffffff' : 'var(--text-muted)',
              borderRadius: '12px',
              padding: '2px 8px',
              fontSize: '11px',
              fontWeight: 700,
              minWidth: '22px',
            }}
          >
            {findings.length}
          </span>
        </button>

        <button
          type="button"
          className="wo-odontogram-tab-btn"
          onClick={() => setActiveTab('TREATMENT')}
          style={{
            borderBottom:
              activeTab === 'TREATMENT'
                ? '2.5px solid #0284c7'
                : '2.5px solid transparent',
            fontWeight: activeTab === 'TREATMENT' ? 700 : 500,
            color: activeTab === 'TREATMENT' ? '#0284c7' : 'var(--text-muted)',
          }}
        >
          <Layers
            size={17}
            style={{ color: activeTab === 'TREATMENT' ? '#0284c7' : 'var(--text-subtle)' }}
          />
          <span>{t('workOrderOdontogram.tabs.treatmentPlan')}</span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: activeTab === 'TREATMENT' ? '#0284c7' : 'var(--border-color)',
              color: activeTab === 'TREATMENT' ? '#ffffff' : 'var(--text-muted)',
              borderRadius: '12px',
              padding: '2px 8px',
              fontSize: '11px',
              fontWeight: 700,
              minWidth: '22px',
            }}
          >
            {appliedTreatments.length}
          </span>
        </button>
      </div>

      {/* ─── TAB 1: ODONTOGRAM DIAGNOSTICS ──────────────────── */}
      {activeTab === 'DIAGNOSTICS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Brush Selector Card */}
          <div className="card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              {t('workOrderOdontogram.diagnosticsHint')}
            </div>

            {renderBrushToolbar(
              'diagnostic',
              dynamicDiagnostics,
              activeDiagBrush,
              setActiveDiagBrush,
            )}
          </div>

          {/* Interactive FDI Teeth Chart Card */}
          <div className="card" style={{ padding: '8px 16px' }}>
            <OdontogramTeethChart
              teethModel={localTeethModel}
              findings={diagnosticChartItems}
              selectedTooth={selectedTooth}
              selectedSurface={selectedSurface}
              onToothClick={handleDiagnosticToothClick}
              onSurfaceClick={handleDiagnosticSurfaceClick}
              readOnly={!canModify}
            />
          </div>

          {/* Bottom 2-Column Row: Applied Findings & Markings + Odontogram / Clinical Notes */}
          <div className="wo-odontogram-two-col">
            <div
              className="card"
              style={{
                padding: '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}
              >
                <h3
                  style={{
                    fontSize: '15px',
                    fontWeight: 700,
                    color: 'var(--text-heading)',
                    margin: 0,
                  }}
                >
                  {t('workOrderOdontogram.appliedFindings')} ({findings.length})
                </h3>

                {findings.length > 0 && canModify && (
                  <button
                    type="button"
                    onClick={() => {
                      setFindings([]);
                      setIsDirty(true);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      background: 'none',
                      border: 'none',
                      color: '#ef4444',
                      fontSize: '12.5px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: '6px 8px',
                      minHeight: '34px',
                      borderRadius: '6px',
                    }}
                  >
                    <Trash2 size={14} />
                    <span>{t('workOrderOdontogram.clearAll')}</span>
                  </button>
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '8px',
                  alignContent: 'flex-start',
                  minHeight: '104px',
                }}
              >
                {findings.length === 0 ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '100%',
                      padding: '24px 10px',
                      color: 'var(--text-subtle)',
                      fontSize: '13px',
                      fontStyle: 'italic',
                      textAlign: 'center',
                    }}
                  >
                    {t('workOrderOdontogram.noMarkingsYet')}
                  </div>
                ) : (
                  findings.map((f, idx) => (
                    <div
                      key={`${f.toothNumber}-${f.surface}-${idx}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        backgroundColor: '#fff1f2',
                        border: '1px solid #fecdd3',
                        borderRadius: '6px',
                        padding: '4px 10px',
                        fontSize: '12px',
                        color: '#9f1239',
                      }}
                    >
                      <span
                        style={{
                          width: '8px',
                          height: '8px',
                          borderRadius: '2px',
                          backgroundColor: f.color,
                          flexShrink: 0,
                        }}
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
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#9f1239',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '2px',
                            marginLeft: '2px',
                          }}
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {renderClinicalNotesCard()}
          </div>
        </div>
      )}

      {/* ─── TAB 2: TREATMENT PLAN ──────────────────────────── */}
      {activeTab === 'TREATMENT' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Brush Selector Card */}
          <div className="card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              {t('workOrderOdontogram.treatmentHint')}
            </div>

            {renderBrushToolbar(
              'treatment',
              dynamicTreatments,
              activeTreatBrush,
              setActiveTreatBrush,
            )}
          </div>

          {/* Interactive FDI Teeth Chart Card */}
          <div className="card" style={{ padding: '8px 16px' }}>
            <OdontogramTeethChart
              teethModel={localTeethModel}
              findings={treatmentChartItems}
              selectedTooth={selectedTooth}
              selectedSurface={selectedSurface}
              onToothClick={handleTreatmentToothClick}
              onSurfaceClick={handleTreatmentSurfaceClick}
              readOnly={!canModify}
            />
          </div>

          {/* Quadrant View: ZONA POSTERIOR & ZONA ANTERIOR (Matching Reference Image 2) */}
          <div className="wo-odontogram-two-col">
            {/* ZONA POSTERIOR */}
            <div
              className="card"
              style={{
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}
              >
                <span
                  style={{
                    fontSize: '13px',
                    fontWeight: 800,
                    color: '#c2410c',
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                  }}
                >
                  {t('workOrderOdontogram.zonaPosterior')}
                </span>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                  {t('workOrderOdontogram.quadrantsHeader')}
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {renderQuadrantRow('POSTERIOR', 'Q1', false)}
                {renderQuadrantRow('POSTERIOR', 'Q2', true)}
                {renderQuadrantRow('POSTERIOR', 'Q3', false)}
                {renderQuadrantRow('POSTERIOR', 'Q4', true)}
              </div>
            </div>

            {/* ZONA ANTERIOR */}
            <div
              className="card"
              style={{
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                }}
              >
                <span
                  style={{
                    fontSize: '13px',
                    fontWeight: 800,
                    color: '#c2410c',
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                  }}
                >
                  {t('workOrderOdontogram.zonaAnterior')}
                </span>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                  {t('workOrderOdontogram.quadrantsHeader')}
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {renderQuadrantRow('ANTERIOR', 'Q1', false)}
                {renderQuadrantRow('ANTERIOR', 'Q2', true)}
                {renderQuadrantRow('ANTERIOR', 'Q3', false)}
                {renderQuadrantRow('ANTERIOR', 'Q4', true)}
              </div>
            </div>
          </div>

          {/* Full-Width Clinical Notes Card below Quadrants (Matching Reference Image 2) */}
          {renderClinicalNotesCard()}
        </div>
      )}

      {/* ─── BOTTOM ACTION BAR ──────────────────────────────── */}
      <div className="card wo-odontogram-footer">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
            fontSize: '13px',
            color: 'var(--text-muted)',
          }}
        >
          <strong style={{ color: 'var(--text-heading)' }}>
            {t('workOrderOdontogram.teethMarked', { count: markedTeethCount })}
          </strong>
          {canModify && (
            <>
              <span>·</span>
              <span>{t('workOrderOdontogram.ctrlSTip')}</span>
            </>
          )}
        </div>

        <div className="wo-odontogram-footer-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate(backRoute)}
            style={{
              minHeight: '42px',
              padding: '0 18px',
              fontSize: '13.5px',
              fontWeight: 600,
            }}
          >
            {canModify
              ? t('workOrderOdontogram.cancel')
              : t('workOrderOdontogram.backToWorkOrders')}
          </button>

          {canModify && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSaveOdontogram}
              disabled={savingAll}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                minHeight: '42px',
                padding: '0 22px',
                fontSize: '13.5px',
                fontWeight: 700,
                backgroundColor: '#0284c7',
                borderColor: '#0284c7',
                cursor: savingAll ? 'not-allowed' : 'pointer',
              }}
            >
              {savingAll ? <Loader2 size={16} className="spinner" /> : <Save size={16} />}
              <span>
                {savingAll
                  ? t('workOrderOdontogram.saving')
                  : t('workOrderOdontogram.saveOdontogram')}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
