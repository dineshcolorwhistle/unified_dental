import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw, Loader2, UserCheck, Layers } from 'lucide-react';
import { useToast } from '../../core/context/ToastContext';
import { workOrderService, WorkOrderListItem, WorkOrderProcessItem } from '../../services/workOrderService';
import { SearchableSelect } from '../common/SearchableSelect';
import { UserRoleBadge } from '../common/UserRoleBadge';
import {
  ModalShell,
  StageBadge,
  AlertBanner,
} from '../ui';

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
    <ModalShell
      isOpen={isOpen}
      onClose={() => !submitting && onClose()}
      title={t('repetition.modalTitle')}
      subtitle={t('repetition.modalSubtitle')}
      icon={<RotateCcw size={19} />}
      iconVariant="rose"
      headerBadge={
        workOrder ? (
          <StageBadge variant="violet" size="sm">
            {t('dashboard.labAdmin.repetitionCycleBadge', {
              count: (workOrder.repetitionCount || 0) + 1,
            })}
          </StageBadge>
        ) : undefined
      }
      size="lg"
      zIndex={1090}
      disableClose={submitting}
      footer={
        <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
          <button
            type="button"
            onClick={() => !submitting && onClose()}
            disabled={submitting}
            className="ui-btn-secondary w-full sm:w-auto"
          >
            {t('common.cancel', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting || loading || !workOrder}
            className="ui-btn-primary !bg-rose-600 hover:!bg-rose-700 !border-rose-600 text-white w-full sm:w-auto"
          >
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
            <span>{submitting ? t('repetition.confirming') : t('repetition.confirmBtn')}</span>
          </button>
        </div>
      }
    >
      {loading ? (
        <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
          <Loader2 size={24} className="animate-spin text-blue-600 dark:text-blue-400" />
          <div className="text-[13px]">{t('common.loading', 'Loading...')}</div>
        </div>
      ) : workOrder ? (
        <div className="flex flex-col gap-4">
          {/* WO Context Pill Card */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-slate-50/70 dark:bg-[#0C1324] px-4 py-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <StageBadge variant="rose" size="sm" mono>
                  {workOrder.folioNumber}
                </StageBadge>
                <strong className="text-[14px] text-slate-900 dark:text-slate-100 truncate">
                  {workOrder.patient || '—'}
                </strong>
              </div>
              <div className="text-[12px] text-slate-500 dark:text-slate-400 mt-1">
                {workOrder.prosthesisType?.name} • {t('dashboard.labAdmin.doctor')}: {workOrder.doctor?.name || '—'}
              </div>
            </div>
          </div>

          {/* Scope Selector */}
          <div>
            <div className="text-[12px] font-bold text-slate-700 dark:text-slate-300 mb-2">
              {t('repetition.scopeLabel')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setScope('WORK_ORDER')}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer min-h-[44px] ${
                  scope === 'WORK_ORDER'
                    ? 'border-violet-500 bg-violet-500/10 shadow-xs'
                    : 'border-slate-200 dark:border-[#1E2A42] bg-white dark:bg-[#0C1324] hover:bg-slate-50 dark:hover:bg-[#131B2E]'
                }`}
              >
                <div
                  className={`text-[13px] font-bold ${
                    scope === 'WORK_ORDER'
                      ? 'text-violet-700 dark:text-violet-300'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {t('repetition.scopeFullWO')}
                </div>
                <div className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                  {t('repetition.scopeFullWODesc')}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setScope('TECHNICIAN_STEP')}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer min-h-[44px] ${
                  scope === 'TECHNICIAN_STEP'
                    ? 'border-violet-500 bg-violet-500/10 shadow-xs'
                    : 'border-slate-200 dark:border-[#1E2A42] bg-white dark:bg-[#0C1324] hover:bg-slate-50 dark:hover:bg-[#131B2E]'
                }`}
              >
                <div
                  className={`text-[13px] font-bold ${
                    scope === 'TECHNICIAN_STEP'
                      ? 'text-violet-700 dark:text-violet-300'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {t('repetition.scopeTechStep')}
                </div>
                <div className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                  {t('repetition.scopeTechStepDesc')}
                </div>
              </button>
            </div>
          </div>

          {/* Responsible Technician Selector */}
          {technicianOptions.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label className="flex items-center gap-1.5 text-[12px] font-bold text-slate-700 dark:text-slate-300">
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
            <div className="flex flex-col gap-1.5">
              <label className="flex items-center gap-1.5 text-[12px] font-bold text-slate-700 dark:text-slate-300">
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
          <div className="rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-slate-50/70 dark:bg-[#0C1324] p-3.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              {t('repetition.stepsToResetPreview', { count: stepsToReset.length })}
            </div>
            <div className="flex flex-col gap-1.5 max-h-[145px] overflow-y-auto bento-thin-scroll pr-1">
              {stepsToReset.map((step) => (
                <div
                  key={step.id || step.sequence}
                  className="flex items-center justify-between gap-2 text-[12px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#131B2E] border border-slate-200/80 dark:border-[#1E2A42]"
                >
                  <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    #{step.sequence + 1} {step.processName}
                  </span>
                  {step.technician?.name ? (
                    <UserRoleBadge role="technician" name={step.technician.name} />
                  ) : (
                    <span className="text-[11px] text-slate-400">—</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="initiate-rep-notes"
              className="text-[12px] font-bold text-slate-700 dark:text-slate-300"
            >
              {t('repetition.notesLabel')}
            </label>
            <textarea
              id="initiate-rep-notes"
              rows={2}
              className="ui-textarea min-h-[68px]"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('repetition.notesPlaceholder')}
            />
          </div>

          {/* Preservation Notice */}
          <AlertBanner
            variant="danger"
            description={t('repetition.preservationNotice')}
          />
        </div>
      ) : null}
    </ModalShell>
  );
};
