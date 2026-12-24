import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Loader2,
} from 'lucide-react';
import { useToast } from '../../core/context/ToastContext';
import {
  workOrderService,
  WorkOrderListItem,
  WorkOrderProcessItem,
} from '../../services/workOrderService';
import { EditWorkOrderModal } from './EditWorkOrderModal';
import { UserRoleBadge } from '../common/UserRoleBadge';
import { SearchableSelect } from '../common/SearchableSelect';
import {
  ModalShell,
  StageBadge,
  AlertBanner,
} from '../ui';

interface VerifyWorkOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  workOrderId: string;
  folioNumber: string;
  patient: string;
  processId: string;
  processName: string;
  processType: string;
  doctorName?: string | null;
  doctorType?: string | null;
  externalResult?: 'SUCCESS' | 'FAILURE' | null;
  externalNotes?: string | null;
  externalCompletedAt?: string | null;
  onComplete: () => void;
}

export const VerifyWorkOrderModal: React.FC<VerifyWorkOrderModalProps> = ({
  isOpen,
  onClose,
  workOrderId,
  folioNumber,
  patient,
  processId,
  processName,
  processType,
  doctorName,
  doctorType,
  externalResult: propExternalResult,
  externalNotes: propExternalNotes,
  externalCompletedAt: propExternalCompletedAt,
  onComplete,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [evaluationNotes, setEvaluationNotes] = useState('');
  const [showReworkModal, setShowReworkModal] = useState(false);
  const [reworkWOData, setReworkWOData] = useState<WorkOrderListItem | null>(null);
  const [showRepetitionConfirm, setShowRepetitionConfirm] = useState(false);
  const [orderProcesses, setOrderProcesses] = useState<WorkOrderProcessItem[]>([]);
  const [repetitionScope, setRepetitionScope] = useState<'WORK_ORDER' | 'TECHNICIAN_STEP'>('WORK_ORDER');
  const [responsibleTechnicianId, setResponsibleTechnicianId] = useState('');
  const [startFromProcessId, setStartFromProcessId] = useState('');
  const [step1Info, setStep1Info] = useState<{
    processName: string;
    technicianName: string | null;
  } | null>(null);
  const [loadingStep1Info, setLoadingStep1Info] = useState(false);

  void processType;

  useEffect(() => {
    if (!isOpen || !workOrderId) {
      setShowRepetitionConfirm(false);
      setOrderProcesses([]);
      setRepetitionScope('WORK_ORDER');
      setResponsibleTechnicianId('');
      setStartFromProcessId('');
      setStep1Info(null);
      return;
    }

    let cancelled = false;
    setLoadingStep1Info(true);
    setRepetitionScope('WORK_ORDER');
    workOrderService
      .getById(workOrderId)
      .then((wo) => {
        if (cancelled) return;
        const sorted = [...(wo.processes || [])].sort((a, b) => a.sequence - b.sequence);
        setOrderProcesses(sorted);
        const firstStep = sorted[0];
        if (firstStep) {
          setStep1Info({
            processName: firstStep.processName,
            technicianName: firstStep.technician?.name || null,
          });
          setStartFromProcessId(firstStep.id);
          const defaultTech =
            firstStep.technician?.id ||
            sorted.find((p) => p.technician?.id && p.processType === 'PRODUCTION')?.technician?.id ||
            '';
          setResponsibleTechnicianId(defaultTech);
        } else {
          setStep1Info(null);
          setStartFromProcessId('');
          setResponsibleTechnicianId('');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOrderProcesses([]);
          setStep1Info(null);
          setStartFromProcessId('');
          setResponsibleTechnicianId('');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingStep1Info(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, workOrderId]);

  const currentVerificationProcess = useMemo(
    () => orderProcesses.find((p) => p.id === processId) || null,
    [orderProcesses, processId],
  );

  const isIntegratedExternalVerification =
    processType === 'EXTERNAL_VERIFICATION' && doctorType === 'INTEGRATED';

  const effectiveExternalCompletedAt =
    currentVerificationProcess?.externalCompletedAt ?? propExternalCompletedAt ?? null;
  const effectiveExternalResult =
    currentVerificationProcess?.externalResult ?? propExternalResult ?? null;
  const effectiveExternalNotes =
    currentVerificationProcess?.externalNotes ?? propExternalNotes ?? null;
  const isAwaitingIntegratedDoctor =
    isIntegratedExternalVerification && !effectiveExternalCompletedAt;

  const productionStepsUpToVerification = useMemo(() => {
    const currentProc = orderProcesses.find((p) => p.id === processId);
    const maxSeq = currentProc ? currentProc.sequence : Infinity;
    return orderProcesses.filter(
      (p) =>
        p.sequence <= maxSeq &&
        p.processType !== 'INTERNAL_VERIFICATION' &&
        p.processType !== 'EXTERNAL_VERIFICATION',
    );
  }, [orderProcesses, processId]);

  const technicianOptions = useMemo(() => {
    const map = new Map<string, string>();
    productionStepsUpToVerification.forEach((p) => {
      if (p.technician?.id && p.technician?.name && !map.has(p.technician.id)) {
        map.set(p.technician.id, p.technician.name);
      }
    });
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [productionStepsUpToVerification]);

  const startStepOptions = useMemo(() => {
    return productionStepsUpToVerification.map((p) => ({
      value: p.id,
      label: `#${p.sequence} — ${p.processName}${p.technician?.name ? ` (${p.technician.name})` : ''}`,
    }));
  }, [productionStepsUpToVerification]);

  const selectedStartStep = useMemo(() => {
    if (repetitionScope === 'TECHNICIAN_STEP' && startFromProcessId) {
      return (
        productionStepsUpToVerification.find((p) => p.id === startFromProcessId) ||
        productionStepsUpToVerification[0] ||
        null
      );
    }
    return productionStepsUpToVerification[0] || orderProcesses[0] || null;
  }, [repetitionScope, startFromProcessId, productionStepsUpToVerification, orderProcesses]);

  const selectedTechName = useMemo(() => {
    if (responsibleTechnicianId) {
      return technicianOptions.find((o) => o.value === responsibleTechnicianId)?.label || null;
    }
    return selectedStartStep?.technician?.name || step1Info?.technicianName || null;
  }, [responsibleTechnicianId, technicianOptions, selectedStartStep, step1Info]);

  const stepsToResetCount = useMemo(() => {
    if (productionStepsUpToVerification.length === 0) return 0;
    const minSeq = selectedStartStep?.sequence ?? productionStepsUpToVerification[0].sequence;
    return productionStepsUpToVerification.filter((p) => p.sequence >= minSeq).length;
  }, [productionStepsUpToVerification, selectedStartStep]);

  const handleTechnicianChange = (techId: string) => {
    setResponsibleTechnicianId(techId);
    if (techId) {
      const firstTechStep = productionStepsUpToVerification.find((p) => p.technician?.id === techId);
      if (firstTechStep) {
        setStartFromProcessId(firstTechStep.id);
      }
    }
  };

  if (!isOpen) return null;

  const handleCloseModal = () => {
    if (submitting) return;
    setShowRepetitionConfirm(false);
    onClose();
  };

  const handleApprove = async () => {
    setSubmitting(true);
    try {
      await workOrderService.evaluateVerification(workOrderId, processId, {
        outcome: 'SUCCESS',
        notes: evaluationNotes.trim() || 'Verification approved.',
      });
      toast.success(t('verifyWorkOrder.approveSuccess'));
      setEvaluationNotes('');
      onComplete();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('verifyWorkOrder.actionFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRepetition = async () => {
    setSubmitting(true);
    try {
      await workOrderService.evaluateVerification(workOrderId, processId, {
        outcome: 'REPETITION',
        notes: evaluationNotes.trim() || undefined,
        repetitionScope,
        responsibleTechnicianId: responsibleTechnicianId || undefined,
        startFromProcessId:
          repetitionScope === 'TECHNICIAN_STEP' && startFromProcessId
            ? startFromProcessId
            : undefined,
      });
      toast.success(t('verifyWorkOrder.repetitionSuccess'));
      setEvaluationNotes('');
      setShowRepetitionConfirm(false);
      onComplete();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('verifyWorkOrder.actionFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReworkClick = async () => {
    try {
      const wo = await workOrderService.getById(workOrderId);
      setReworkWOData(wo);
      setShowReworkModal(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('verifyWorkOrder.actionFailed'));
    }
  };

  // If rework mode is triggered, hide the verify popup completely and render only EditWorkOrderModal
  if (showReworkModal && reworkWOData) {
    return (
      <EditWorkOrderModal
        workOrder={reworkWOData}
        isOpen={true}
        onClose={() => {
          setShowReworkModal(false);
          setReworkWOData(null);
          onClose();
        }}
        onSuccess={() => {
          setShowReworkModal(false);
          setReworkWOData(null);
          onComplete();
          onClose();
        }}
        reworkMode={true}
        reworkVerificationProcessId={processId}
        initialReworkNotes={evaluationNotes}
      />
    );
  }

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={handleCloseModal}
        title={t('verifyWorkOrder.title')}
        subtitle={t('verifyWorkOrder.subtitle')}
        icon={<ShieldCheck size={19} />}
        iconVariant="blue"
        headerBadge={
          <StageBadge variant="blue" size="sm" mono>
            {folioNumber}
          </StageBadge>
        }
        size="md"
        zIndex={1070}
        disableClose={submitting}
        footer={
          <div className="flex w-full justify-end">
            <button
              type="button"
              onClick={handleCloseModal}
              disabled={submitting}
              className="ui-btn-secondary w-full sm:w-auto"
            >
              {t('verifyWorkOrder.cancel')}
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-5">
          {/* Work Order Metadata Summary Card */}
          <div className="flex flex-col gap-2 rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-slate-50/70 dark:bg-[#0C1324] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12.5px] text-slate-500 dark:text-slate-400">
                {t('verifyWorkOrder.order', 'Order')}:{' '}
                <strong className="font-mono text-slate-900 dark:text-slate-100">{folioNumber}</strong>
                {patient && (
                  <span className="text-slate-700 dark:text-slate-300"> ({patient})</span>
                )}
              </span>
            </div>

            <div className="text-[12.5px] text-slate-500 dark:text-slate-400">
              {t('verifyWorkOrder.verificationStage', 'Verification Stage')}:{' '}
              <strong className="text-slate-900 dark:text-slate-100">{processName}</strong>
            </div>

            {doctorName && (
              <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-slate-500 dark:text-slate-400">
                <span>
                  {t('dashboard.labAdmin.doctor', 'Doctor')}:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">{doctorName}</strong>
                </span>
                {doctorType && (
                  <StageBadge variant={doctorType === 'LOCAL' ? 'blue' : 'violet'} size="sm">
                    {doctorType === 'LOCAL'
                      ? t('dashboard.labAdmin.localDoctor', 'Local Doctor')
                      : t('dashboard.labAdmin.integratedDoctor', 'Integrated Doctor')}
                  </StageBadge>
                )}
              </div>
            )}
          </div>

          {isIntegratedExternalVerification && (
            isAwaitingIntegratedDoctor ? (
              <AlertBanner
                variant="warning"
                message={t('workOrders.form.externalDoctorAwaitingBanner')}
              />
            ) : (
              <div
                className={`rounded-xl border p-4 flex flex-col gap-2 ${
                  effectiveExternalResult === 'FAILURE'
                    ? 'border-stage-rose-border bg-stage-rose-bg/50'
                    : 'border-stage-emerald-border bg-stage-emerald-bg/50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                    {t('workOrders.form.externalDoctorOutcomeTitle')}
                  </span>
                  <StageBadge
                    variant={effectiveExternalResult === 'FAILURE' ? 'rose' : 'emerald'}
                    size="sm"
                  >
                    {effectiveExternalResult === 'FAILURE'
                      ? t('workOrders.form.externalDoctorResultFailure')
                      : t('workOrders.form.externalDoctorResultSuccess')}
                  </StageBadge>
                </div>

                {(currentVerificationProcess?.externalCompletedBy?.name || doctorName) && (
                  <div className="text-[12.5px] font-semibold text-light-on-surface">
                    {t('workOrders.form.externalDoctorCompletedBy', {
                      name:
                        currentVerificationProcess?.externalCompletedBy?.name ||
                        doctorName ||
                        '',
                    })}
                  </div>
                )}

                {effectiveExternalNotes && (
                  <div className="text-[12.5px] text-light-on-surface bg-light-surface/70 rounded-lg border border-hairline-border px-3 py-2">
                    <span className="font-bold text-light-on-surface-variant">
                      {t('workOrders.form.externalDoctorNotesLabel')}:{' '}
                    </span>
                    <span className="whitespace-pre-wrap">{effectiveExternalNotes}</span>
                  </div>
                )}

                <p className="text-[12px] text-light-on-surface-variant m-0">
                  {t('workOrders.form.externalDoctorCompletedBanner')}
                </p>
              </div>
            )
          )}

          {/* Optional Evaluation Notes */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="verify-eval-notes"
              className="text-[12px] font-bold text-slate-700 dark:text-slate-300"
            >
              {t('verifyWorkOrder.notesLabel', 'Evaluation Notes (Optional)')}
            </label>
            <textarea
              id="verify-eval-notes"
              rows={2}
              className="ui-textarea min-h-[68px]"
              value={evaluationNotes}
              onChange={(e) => setEvaluationNotes(e.target.value)}
              disabled={submitting}
              placeholder={t(
                'verifyWorkOrder.notesPlaceholder',
                'Add verification notes, rework instructions, or repetition reason...',
              )}
            />
          </div>

          {/* Outcome Action Buttons */}
          <div className="flex flex-col gap-2.5">
            <p className="text-[12.5px] font-bold text-slate-700 dark:text-slate-300 m-0">
              {t('verifyWorkOrder.selectOutcome', 'Select the outcome:')}
            </p>

            {/* Approve Button */}
            <button
              type="button"
              onClick={handleApprove}
              disabled={submitting || isAwaitingIntegratedDoctor}
              title={
                isAwaitingIntegratedDoctor
                  ? t('workOrders.form.approveDisabledAwaitingDoctor')
                  : undefined
              }
              className="w-full min-h-[46px] px-4 py-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15 hover:border-emerald-500 text-emerald-700 dark:text-emerald-300 font-bold text-[13.5px] inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <Loader2 size={17} className="animate-spin" />
              ) : (
                <CheckCircle2 size={18} />
              )}
              <span>{t('verifyWorkOrder.approveTitle', 'Approve (Success)')}</span>
            </button>

            {/* Rework Button */}
            <button
              type="button"
              onClick={handleReworkClick}
              disabled={submitting}
              className="w-full min-h-[46px] px-4 py-3 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/15 hover:border-amber-500 text-amber-700 dark:text-amber-300 font-bold text-[13.5px] inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <AlertTriangle size={18} />
              <span>{t('verifyWorkOrder.reworkTitle', 'Flag (Rework Needed)')}</span>
            </button>

            {/* Repetition Button */}
            <button
              type="button"
              onClick={() => setShowRepetitionConfirm(true)}
              disabled={submitting}
              className="w-full min-h-[46px] px-4 py-3 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/15 hover:border-rose-500 text-rose-700 dark:text-rose-300 font-bold text-[13.5px] inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <RotateCcw size={18} />
              <span>{t('verifyWorkOrder.repetitionTitle', 'Flag (Repetition Needed)')}</span>
            </button>
          </div>
        </div>
      </ModalShell>

      {/* Repetition Confirmation Alert Dialog */}
      <ModalShell
        isOpen={showRepetitionConfirm}
        onClose={() => !submitting && setShowRepetitionConfirm(false)}
        title={t('verifyWorkOrder.repetitionConfirmTitle', 'Confirm Repetition')}
        subtitle={t('verifyWorkOrder.repetitionConfirmSubtitle', 'Restart workflow from initial process')}
        icon={<RotateCcw size={18} />}
        iconVariant="rose"
        size="md"
        zIndex={1090}
        disableClose={submitting}
        footer={
          <div className="flex flex-col-reverse sm:flex-row w-full justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowRepetitionConfirm(false)}
              disabled={submitting}
              className="ui-btn-secondary w-full sm:w-auto"
            >
              {t('verifyWorkOrder.repetitionConfirmCancelBtn', 'Cancel')}
            </button>
            <button
              type="button"
              onClick={handleRepetition}
              disabled={submitting}
              className="ui-btn-primary !bg-rose-600 hover:!bg-rose-700 !border-rose-600 text-white w-full sm:w-auto"
            >
              {submitting ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>{t('verifyWorkOrder.repetitionConfirming', 'Initiating Repetition...')}</span>
                </>
              ) : (
                <>
                  <RotateCcw size={15} />
                  <span>{t('verifyWorkOrder.repetitionConfirmBtn', 'Confirm Repetition')}</span>
                </>
              )}
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="m-0 text-[13.5px] font-semibold text-slate-800 dark:text-slate-100 leading-relaxed">
            {t(
              'verifyWorkOrder.repetitionConfirmMessage',
              'Are you sure you want to mark this work order for repetition?',
            )}
          </p>

          {/* Repetition Scope & Responsible Technician Controls */}
          <div className="flex flex-col gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                {t('verifyWorkOrder.repetitionScopeLabel', 'Repetition Scope')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setRepetitionScope('WORK_ORDER')}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border text-left text-[12px] font-bold transition-all cursor-pointer disabled:opacity-60 ${
                    repetitionScope === 'WORK_ORDER'
                      ? 'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300 shadow-xs'
                      : 'border-slate-200 dark:border-[#1E2A42] bg-white dark:bg-[#0C1324] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#131B2E]'
                  }`}
                >
                  {t('verifyWorkOrder.repetitionFullOrder', 'Full Work Order (Restart from Step 1)')}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setRepetitionScope('TECHNICIAN_STEP')}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border text-left text-[12px] font-bold transition-all cursor-pointer disabled:opacity-60 ${
                    repetitionScope === 'TECHNICIAN_STEP'
                      ? 'border-violet-500 bg-violet-500/10 text-violet-700 dark:text-violet-300 shadow-xs'
                      : 'border-slate-200 dark:border-[#1E2A42] bg-white dark:bg-[#0C1324] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#131B2E]'
                  }`}
                >
                  {t('verifyWorkOrder.repetitionTechStep', 'Technician / Step-Targeted')}
                </button>
              </div>
            </div>

            {technicianOptions.length > 0 && (
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  {t(
                    'verifyWorkOrder.repetitionResponsibleTechLabel',
                    'Responsible / Attributed Technician',
                  )}
                </div>
                <SearchableSelect
                  options={technicianOptions}
                  value={responsibleTechnicianId}
                  onChange={handleTechnicianChange}
                  placeholder={t('repetition.selectTechnicianPlaceholder', 'Select technician...')}
                  disabled={submitting}
                />
              </div>
            )}

            {repetitionScope === 'TECHNICIAN_STEP' && startStepOptions.length > 0 && (
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  {t('verifyWorkOrder.repetitionStartStepLabel', 'Restart From Step')}
                </div>
                <SearchableSelect
                  options={startStepOptions}
                  value={startFromProcessId}
                  onChange={(val) => setStartFromProcessId(val)}
                  placeholder={t('repetition.selectStartStepPlaceholder', 'Select starting step...')}
                  disabled={submitting}
                />
              </div>
            )}
          </div>

          {/* Context Summary Card */}
          <div className="rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-slate-50/70 dark:bg-[#0C1324] p-3.5 flex flex-col gap-2 text-[12.5px]">
            <div className="text-slate-500 dark:text-slate-400">
              {t('verifyWorkOrder.order', 'Order')}:{' '}
              <strong className="font-mono text-slate-900 dark:text-slate-100">{folioNumber}</strong>
              {patient && <span className="text-slate-700 dark:text-slate-300"> ({patient})</span>}
            </div>
            <div className="text-slate-500 dark:text-slate-400">
              {t('verifyWorkOrder.repetitionConfirmStageLabel', 'Verification Stage')}:{' '}
              <strong className="text-slate-900 dark:text-slate-100">{processName}</strong>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-slate-400">
              <span>
                {repetitionScope === 'TECHNICIAN_STEP'
                  ? t('verifyWorkOrder.repetitionStartStepLabel', 'Restart From Step')
                  : t('verifyWorkOrder.repetitionConfirmProcessLabel', 'Process to Restart (Step 1)')}
                :{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {loadingStep1Info
                    ? '...'
                    : selectedStartStep
                      ? `#${selectedStartStep.sequence} ${selectedStartStep.processName}`
                      : step1Info?.processName || '—'}
                </strong>
              </span>
              {!loadingStep1Info && stepsToResetCount > 0 && (
                <StageBadge variant="violet" size="sm">
                  {t('verifyWorkOrder.repetitionResetStepsCount', {
                    count: stepsToResetCount,
                    defaultValue: `Steps to reset: ${stepsToResetCount}`,
                  })}
                </StageBadge>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-slate-500 dark:text-slate-400">
              <span>
                {t('verifyWorkOrder.repetitionConfirmTechnicianLabel', 'Assigned Technician (Will be Notified)')}:
              </span>
              {loadingStep1Info ? (
                <strong className="text-slate-900 dark:text-slate-100">...</strong>
              ) : selectedTechName ? (
                <UserRoleBadge role="technician" name={selectedTechName} />
              ) : (
                <strong className="text-slate-900 dark:text-slate-100">—</strong>
              )}
            </div>
          </div>

          {/* Impact Warning Callout */}
          <AlertBanner
            variant="danger"
            title={t('verifyWorkOrder.repetitionConfirmWarningTitle', 'What happens next:')}
            description={t(
              'verifyWorkOrder.repetitionConfirmWarningText',
              'Initiating a repetition will restart the selected process from Step 1 and trigger an instant notification to the originally assigned technician, placing it back in their Work Queue. Previously completed process history and work time records will be preserved.',
            )}
          />
        </div>
      </ModalShell>
    </>
  );
};

export default VerifyWorkOrderModal;
