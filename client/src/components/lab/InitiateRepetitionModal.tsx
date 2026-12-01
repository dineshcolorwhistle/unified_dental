import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { X, RotateCcw, AlertTriangle, Loader2, UserCheck, Layers } from 'lucide-react';
import { useToast } from '../../core/context/ToastContext';
import { workOrderService, WorkOrderListItem, WorkOrderProcessItem } from '../../services/workOrderService';
import { SearchableSelect } from '../common/SearchableSelect';
import { UserRoleBadge } from '../common/UserRoleBadge';

interface InitiateRepetitionModalProps {
  isOpen: boolean;
  onClose: () => void;
  workOrderId: string | null;
  initialTechnicianId?: string | null;
  initialScope?: 'WORK_ORDER' | 'TECHNICIAN_STEP';
  verificationProcessId?: string | null;
  onSuccess: () => void;
}

export const InitiateRepetitionModal: React.FC<InitiateRepetitionModalProps> = ({
  isOpen,
  onClose,
  workOrderId,
  initialTechnicianId = null,
  initialScope = 'WORK_ORDER',
  verificationProcessId = null,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [workOrder, setWorkOrder] = useState<WorkOrderListItem | null>(null);
  const [scope, setScope] = useState<'WORK_ORDER' | 'TECHNICIAN_STEP'>(initialScope);
  const [responsibleTechnicianId, setResponsibleTechnicianId] = useState<string>('');
  const [startFromProcessId, setStartFromProcessId] = useState<string>('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!isOpen || !workOrderId) {
      setWorkOrder(null);
      setNotes('');
      return;
    }

    setScope(initialScope || (initialTechnicianId ? 'TECHNICIAN_STEP' : 'WORK_ORDER'));
    setResponsibleTechnicianId(initialTechnicianId || '');
    setStartFromProcessId('');

    let cancelled = false;
    setLoading(true);
    workOrderService
      .getById(workOrderId)
      .then((wo) => {
        if (cancelled) return;
        setWorkOrder(wo);

        const sorted = [...(wo.processes || [])].sort((a, b) => a.sequence - b.sequence);
        const endSeq = verificationProcessId
          ? sorted.find((p) => p.id === verificationProcessId)?.sequence ?? sorted[sorted.length - 1]?.sequence ?? 0
          : wo.status === 'COMPLETED'
          ? sorted[sorted.length - 1]?.sequence ?? 0
          : sorted.filter((p) => p.status !== 'NOT_STARTED').slice(-1)[0]?.sequence ?? sorted[0]?.sequence ?? 0;

        const eligibleProd = sorted.filter(
          (p) => p.sequence <= endSeq && p.processType === 'PRODUCTION' && !p.isVerification,
        );

        const defaultTech =
          initialTechnicianId ||
          eligibleProd.slice().reverse()[0]?.technicianId ||
          sorted[0]?.technicianId ||
          '';
        setResponsibleTechnicianId(defaultTech);

        const firstTechStep =
          eligibleProd.find((p) => p.technicianId === defaultTech) ||
          eligibleProd[0] ||
          sorted[0];
        if (firstTechStep?.id) {
          setStartFromProcessId(firstTechStep.id);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(err?.response?.data?.message || t('repetition.errorToast'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, workOrderId, initialTechnicianId, initialScope, verificationProcessId, toast, t]);

  const sortedProcesses = useMemo(() => {
    return [...(workOrder?.processes || [])].sort((a, b) => a.sequence - b.sequence);
  }, [workOrder]);

  const resetEndSeq = useMemo(() => {
    if (sortedProcesses.length === 0) return 0;
    if (verificationProcessId) {
      return sortedProcesses.find((p) => p.id === verificationProcessId)?.sequence ?? sortedProcesses[sortedProcesses.length - 1].sequence;
    }
    if (workOrder?.status === 'COMPLETED') {
      return sortedProcesses[sortedProcesses.length - 1].sequence;
    }
    const nonNotStarted = sortedProcesses.filter((p) => p.status !== 'NOT_STARTED');
    if (nonNotStarted.length > 0) {
      return nonNotStarted[nonNotStarted.length - 1].sequence;
    }
    return sortedProcesses[0].sequence;
  }, [sortedProcesses, verificationProcessId, workOrder?.status]);

  const eligibleResetPool = useMemo(() => {
    return sortedProcesses.filter((p) => p.sequence <= resetEndSeq);
  }, [sortedProcesses, resetEndSeq]);

  const technicianOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of eligibleResetPool) {
      if (p.processType === 'PRODUCTION' && !p.isVerification && p.technicianId && p.technician?.name) {
        map.set(p.technicianId, p.technician.name);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({
      value: id,
      label: name,
    }));
  }, [eligibleResetPool]);

  const eligibleStartSteps = useMemo(() => {
    return eligibleResetPool.filter((p) => p.processType !== 'EXTERNAL_VERIFICATION');
  }, [eligibleResetPool]);

  const startStepOptions = useMemo(() => {
    return eligibleStartSteps.map((p) => ({
      value: p.id || '',
      label: `#${p.sequence + 1} — ${p.processName}`,
      badge: p.technician?.name || undefined,
    }));
  }, [eligibleStartSteps]);

  const stepsToReset: WorkOrderProcessItem[] = useMemo(() => {
    if (eligibleResetPool.length === 0) return [];
    if (scope === 'WORK_ORDER') {
      return eligibleResetPool;
    }
    const chosenStart =
      eligibleResetPool.find((p) => p.id === startFromProcessId) ||
      eligibleResetPool.find(
        (p) => p.processType === 'PRODUCTION' && p.technicianId === responsibleTechnicianId,
      ) ||
      eligibleResetPool[0];
    return eligibleResetPool.filter((p) => p.sequence >= (chosenStart?.sequence ?? 0));
  }, [eligibleResetPool, scope, startFromProcessId, responsibleTechnicianId]);

  if (!isOpen || !workOrderId) return null;

  const handleTechnicianChange = (techId: string) => {
    setResponsibleTechnicianId(techId);
    if (scope === 'TECHNICIAN_STEP') {
      const matchingStep = eligibleStartSteps.find(
        (p) => p.technicianId === techId && p.processType === 'PRODUCTION',
      );
      if (matchingStep?.id) {
        setStartFromProcessId(matchingStep.id);
      }
    }
  };

  const handleSubmit = async () => {
    if (!workOrder) return;
    setSubmitting(true);
    try {
      const updated = await workOrderService.initiateRepetition(workOrder.id, {
        scope,
        responsibleTechnicianId: responsibleTechnicianId || undefined,
        startFromProcessId: scope === 'TECHNICIAN_STEP' && startFromProcessId ? startFromProcessId : undefined,
        verificationProcessId: verificationProcessId || undefined,
        notes: notes.trim() || undefined,
      });
      toast.success(
        t('repetition.successToast', {
          cycle: updated.repetitionCount || (workOrder.repetitionCount || 0) + 1,
          folio: workOrder.folioNumber,
        }),
      );
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('repetition.errorToast'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div
        onClick={() => !submitting && onClose()}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 10070,
          backgroundColor: 'rgba(15, 23, 42, 0.6)',
          backdropFilter: 'blur(3px)',
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="initiate-repetition-modal-title"
        style={{
          position: 'fixed',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          zIndex: 10071,
          width: 'calc(100% - 24px)',
          maxWidth: '580px',
          maxHeight: '90dvh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: '16px',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.28)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '18px 22px',
            borderBottom: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                backgroundColor: 'rgba(225, 29, 72, 0.12)',
                color: 'var(--rose-600, #e11d48)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <RotateCcw size={19} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h3
                id="initiate-repetition-modal-title"
                style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-heading)' }}
              >
                {t('repetition.modalTitle')}
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {t('repetition.modalSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !submitting && onClose()}
            disabled={submitting}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'transparent',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: submitting ? 'not-allowed' : 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '18px 22px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {loading ? (
            <div style={{ padding: '40px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Loader2 size={24} className="spinner" style={{ margin: '0 auto 8px', color: 'var(--primary-600)' }} />
              <div style={{ fontSize: '13px' }}>{t('common.loading', 'Loading...')}</div>
            </div>
          ) : workOrder ? (
            <>
              {/* WO Context Pill Card */}
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 800,
                        padding: '2px 8px',
                        borderRadius: '6px',
                        backgroundColor: 'rgba(225, 29, 72, 0.1)',
                        color: '#e11d48',
                        fontFamily: 'monospace',
                      }}
                    >
                      {workOrder.folioNumber}
                    </span>
                    <strong style={{ fontSize: '14px', color: 'var(--text-heading)' }}>
                      {workOrder.patient || '—'}
                    </strong>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                    {workOrder.prosthesisType?.name} • {t('dashboard.labAdmin.doctor')}: {workOrder.doctor?.name || '—'}
                  </div>
                </div>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '3px 10px',
                    borderRadius: '999px',
                    backgroundColor: 'rgba(139, 92, 246, 0.12)',
                    color: '#7c3aed',
                  }}
                >
                  {t('dashboard.labAdmin.repetitionCycleBadge', {
                    count: (workOrder.repetitionCount || 0) + 1,
                  })}
                </span>
              </div>

              {/* Scope Selector */}
              <div>
                <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '8px' }}>
                  {t('repetition.scopeLabel')}
                </div>
                <div className="form-grid-2" style={{ gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setScope('WORK_ORDER')}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: scope === 'WORK_ORDER' ? '2px solid #7c3aed' : '1px solid var(--border-color)',
                      backgroundColor: scope === 'WORK_ORDER' ? 'rgba(139, 92, 246, 0.08)' : 'var(--bg-surface)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: '13px', fontWeight: 700, color: scope === 'WORK_ORDER' ? '#6d28d9' : 'var(--text-heading)' }}>
                      {t('repetition.scopeFullWO')}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '3px', lineHeight: 1.35 }}>
                      {t('repetition.scopeFullWODesc')}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setScope('TECHNICIAN_STEP')}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: scope === 'TECHNICIAN_STEP' ? '2px solid #7c3aed' : '1px solid var(--border-color)',
                      backgroundColor: scope === 'TECHNICIAN_STEP' ? 'rgba(139, 92, 246, 0.08)' : 'var(--bg-surface)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: '13px', fontWeight: 700, color: scope === 'TECHNICIAN_STEP' ? '#6d28d9' : 'var(--text-heading)' }}>
                      {t('repetition.scopeTechStep')}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '3px', lineHeight: 1.35 }}>
                      {t('repetition.scopeTechStepDesc')}
                    </div>
                  </button>
                </div>
              </div>

              {/* Responsible Technician Selector */}
              {technicianOptions.length > 0 && (
                <div>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '12px',
                      fontWeight: 700,
                      color: 'var(--text-main)',
                      marginBottom: '6px',
                    }}
                  >
                    <UserCheck size={13} />
                    <span>{t('repetition.selectTechnician')}</span>
                  </label>
                  <SearchableSelect
                    options={technicianOptions}
                    value={responsibleTechnicianId}
                    onChange={handleTechnicianChange}
                    placeholder={t('repetition.selectTechnicianPlaceholder')}
                  />
                </div>
              )}

              {/* Starting Step Selector (Technician/Step Targeted) */}
              {scope === 'TECHNICIAN_STEP' && startStepOptions.length > 0 && (
                <div>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '12px',
                      fontWeight: 700,
                      color: 'var(--text-main)',
                      marginBottom: '6px',
                    }}
                  >
                    <Layers size={13} />
                    <span>{t('repetition.selectStartStep')}</span>
                  </label>
                  <SearchableSelect
                    options={startStepOptions}
                    value={startFromProcessId}
                    onChange={setStartFromProcessId}
                    placeholder={t('repetition.selectStartStepPlaceholder')}
                  />
                </div>
              )}

              {/* Steps to Reset Preview */}
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div style={{ fontSize: '11.5px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px' }}>
                  {t('repetition.stepsToResetPreview', { count: stepsToReset.length })}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '140px', overflowY: 'auto' }}>
                  {stepsToReset.map((step) => (
                    <div
                      key={step.id || step.sequence}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        fontSize: '12px',
                        padding: '5px 8px',
                        borderRadius: '6px',
                        backgroundColor: 'var(--bg-card)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <span style={{ fontWeight: 600, color: 'var(--text-heading)' }}>
                        #{step.sequence + 1} {step.processName}
                      </span>
                      {step.technician?.name ? (
                        <UserRoleBadge role="technician" name={step.technician.name} />
                      ) : (
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>—</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Notes */}
              <div>
                <label
                  htmlFor="initiate-rep-notes"
                  style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '6px' }}
                >
                  {t('repetition.notesLabel')}
                </label>
                <textarea
                  id="initiate-rep-notes"
                  rows={2}
                  className="form-input"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t('repetition.notesPlaceholder')}
                  style={{ width: '100%', fontSize: '13px', resize: 'vertical' }}
                />
              </div>

              {/* Preservation Notice */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(239, 68, 68, 0.08)',
                  border: '1px solid rgba(239, 68, 68, 0.25)',
                }}
              >
                <AlertTriangle size={16} style={{ color: '#e11d48', flexShrink: 0, marginTop: '2px' }} />
                <div style={{ fontSize: '12px', color: 'var(--text-main)', lineHeight: 1.45 }}>
                  {t('repetition.preservationNotice')}
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: '10px',
            flexWrap: 'wrap',
            padding: '14px 22px',
            borderTop: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-surface-muted)',
          }}
        >
          <button
            type="button"
            onClick={() => !submitting && onClose()}
            disabled={submitting}
            className="btn btn-secondary"
            style={{ minHeight: '40px', padding: '8px 16px', fontSize: '13px', fontWeight: 600 }}
          >
            {t('common.cancel', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting || loading || !workOrder}
            style={{
              minHeight: '40px',
              padding: '8px 18px',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: '#e11d48',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              cursor: submitting || loading ? 'wait' : 'pointer',
              opacity: submitting || loading ? 0.7 : 1,
            }}
          >
            {submitting ? <Loader2 size={14} className="spinner" /> : <RotateCcw size={14} />}
            <span>{submitting ? t('repetition.confirming') : t('repetition.confirmBtn')}</span>
          </button>
        </div>
      </div>
    </>
  );
};
