import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Loader,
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
    // Load full WO data to pass to EditWorkOrderModal
    try {
      const wo = await workOrderService.getById(workOrderId);
      setReworkWOData(wo);
      setShowReworkModal(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('verifyWorkOrder.actionFailed'));
    }
  };

  // If rework mode is triggered, hide the verify popup completely and render only the EditWorkOrderModal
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
      {/* Overlay */}
      <div
        onClick={handleCloseModal}
        style={{
          position: 'fixed', inset: 0, zIndex: 9998,
          backgroundColor: 'rgba(0,0,0,0.45)',
          backdropFilter: 'blur(4px)',
          animation: 'fadeIn 0.2s ease',
        }}
      />

      {/* Modal */}
      <div style={{
        position: 'fixed', top: '50%', left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 9999,
        width: 'calc(100% - 24px)', maxWidth: '440px',
        maxHeight: '90vh', overflowY: 'auto',
        borderRadius: '16px',
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border-color)',
        boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
        animation: 'scaleIn 0.2s ease',
      }}>
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '18px 24px', borderBottom: '1px solid var(--border-subtle)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <ShieldCheck size={22} style={{ color: 'var(--primary-600)' }} />
            <div>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: 'var(--text-heading)' }}>
                {t('verifyWorkOrder.title')}
              </h3>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)' }}>
                {t('verifyWorkOrder.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            disabled={submitting}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: '32px', height: '32px', borderRadius: '8px',
              border: '1px solid var(--border-color)', backgroundColor: 'transparent',
              cursor: submitting ? 'not-allowed' : 'pointer', color: 'var(--text-muted)',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => { if (!submitting) e.currentTarget.style.backgroundColor = 'var(--bg-surface-hover)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '20px 24px' }}>
          {/* WO Info Card */}
          <div style={{
            padding: '12px 16px', borderRadius: '10px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            marginBottom: '20px',
          }}>
            <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              {t('verifyWorkOrder.order', 'Order')}: <strong style={{ color: 'var(--text-main)' }}>{folioNumber}</strong>
              {patient && <span> ({patient})</span>}
            </div>
            <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
              {t('verifyWorkOrder.verificationStage', 'Verification Stage')}: <strong style={{ color: 'var(--text-main)' }}>{processName}</strong>
            </div>
            {doctorName && (
              <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>{t('dashboard.labAdmin.doctor', 'Doctor')}: <strong style={{ color: 'var(--text-main)' }}>{doctorName}</strong></span>
                {doctorType && (
                  <span style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: '4px',
                    backgroundColor: doctorType === 'LOCAL' ? 'rgba(59, 130, 246, 0.1)' : 'rgba(168, 85, 247, 0.1)',
                    color: doctorType === 'LOCAL' ? '#2563eb' : '#7c3aed',
                    border: `1px solid ${doctorType === 'LOCAL' ? 'rgba(59, 130, 246, 0.25)' : 'rgba(168, 85, 247, 0.25)'}`,
                  }}>
                    {doctorType === 'LOCAL' ? t('dashboard.labAdmin.localDoctor', 'Local Doctor') : t('dashboard.labAdmin.integratedDoctor', 'Integrated Doctor')}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Optional Evaluation Notes */}
          <div style={{ marginBottom: '16px' }}>
            <label
              htmlFor="verify-eval-notes"
              style={{
                display: 'block',
                fontSize: '12px',
                fontWeight: 700,
                color: 'var(--text-main)',
                marginBottom: '6px',
              }}
            >
              {t('verifyWorkOrder.notesLabel', 'Evaluation Notes (Optional)')}
            </label>
            <textarea
              id="verify-eval-notes"
              rows={2}
              className="form-input"
              value={evaluationNotes}
              onChange={(e) => setEvaluationNotes(e.target.value)}
              disabled={submitting}
              placeholder={t(
                'verifyWorkOrder.notesPlaceholder',
                'Add verification notes, rework instructions, or repetition reason...',
              )}
              style={{ fontSize: '13px', resize: 'vertical', width: '100%', minHeight: '56px' }}
            />
          </div>

          {/* Outcome Label */}
          <p style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '12px' }}>
            {t('verifyWorkOrder.selectOutcome', 'Select the outcome:')}
          </p>

          {/* Approve Button */}
          <button
            onClick={handleApprove}
            disabled={submitting}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
              width: '100%', padding: '12px', borderRadius: '10px',
              border: '2px solid var(--emerald-400)',
              backgroundColor: 'var(--badge-success-bg)',
              color: 'var(--emerald-600)',
              cursor: submitting ? 'wait' : 'pointer',
              fontSize: '14px', fontWeight: 700,
              marginBottom: '10px',
              transition: 'all 0.15s ease',
              opacity: submitting ? 0.6 : 1,
            }}
            onMouseEnter={(e) => { if (!submitting) { e.currentTarget.style.backgroundColor = 'var(--emerald-100)'; e.currentTarget.style.borderColor = 'var(--emerald-500)'; } }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'var(--badge-success-bg)'; e.currentTarget.style.borderColor = 'var(--emerald-400)'; }}
          >
            {submitting ? <Loader size={16} style={{ animation: 'spin 1s linear infinite' }} /> : <CheckCircle2 size={18} />}
            {t('verifyWorkOrder.approveTitle', 'Approve (Success)')}
          </button>

          {/* Rework Button */}
          <button
            onClick={handleReworkClick}
            disabled={submitting}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
              width: '100%', padding: '12px', borderRadius: '10px',
              border: '2px solid var(--amber-300)',
              backgroundColor: 'var(--badge-warning-bg)',
              color: 'var(--amber-600)',
              cursor: submitting ? 'wait' : 'pointer',
              fontSize: '14px', fontWeight: 700,
              marginBottom: '10px',
              transition: 'all 0.15s ease',
              opacity: submitting ? 0.6 : 1,
            }}
            onMouseEnter={(e) => { if (!submitting) { e.currentTarget.style.backgroundColor = 'var(--amber-100)'; e.currentTarget.style.borderColor = 'var(--amber-500)'; } }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'var(--badge-warning-bg)'; e.currentTarget.style.borderColor = 'var(--amber-300)'; }}
          >
            <AlertTriangle size={18} />
            {t('verifyWorkOrder.reworkTitle', 'Flag (Rework Needed)')}
          </button>

          {/* Repetition Button */}
          <button
            type="button"
            onClick={() => setShowRepetitionConfirm(true)}
            disabled={submitting}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
              width: '100%', padding: '12px', borderRadius: '10px',
              border: '2px solid var(--rose-300)',
              backgroundColor: 'var(--badge-danger-bg)',
              color: 'var(--rose-600)',
              cursor: submitting ? 'wait' : 'pointer',
              fontSize: '14px', fontWeight: 700,
              marginBottom: '4px',
              transition: 'all 0.15s ease',
              opacity: submitting ? 0.6 : 1,
            }}
            onMouseEnter={(e) => { if (!submitting) { e.currentTarget.style.backgroundColor = 'var(--rose-100)'; e.currentTarget.style.borderColor = 'var(--rose-500)'; } }}
            onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'var(--badge-danger-bg)'; e.currentTarget.style.borderColor = 'var(--rose-300)'; }}
          >
            <RotateCcw size={18} />
            {t('verifyWorkOrder.repetitionTitle', 'Flag (Repetition Needed)')}
          </button>
        </div>

        {/* Footer */}
        <div style={{
          padding: '12px 24px', textAlign: 'right',
          borderTop: '1px solid var(--border-subtle)',
          backgroundColor: 'var(--bg-surface-muted)',
        }}>
          <button
            type="button"
            onClick={handleCloseModal}
            disabled={submitting}
            style={{
              padding: '8px 20px', borderRadius: '8px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'transparent', color: 'var(--text-main)',
              cursor: submitting ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 600,
            }}
          >
            {t('verifyWorkOrder.cancel')}
          </button>
        </div>
      </div>

      {/* Repetition Confirmation Alert Dialog */}
      {showRepetitionConfirm && (
        <>
          <div
            onClick={() => !submitting && setShowRepetitionConfirm(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 10000,
              backgroundColor: 'rgba(15, 23, 42, 0.6)',
              backdropFilter: 'blur(3px)',
              animation: 'fadeIn 0.15s ease',
            }}
          />
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="repetition-confirm-title"
            style={{
              position: 'fixed',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              zIndex: 10001,
              width: 'calc(100% - 24px)',
              maxWidth: '460px',
              maxHeight: '90dvh',
              overflowY: 'auto',
              borderRadius: '16px',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.28)',
              animation: 'scaleIn 0.15s ease',
            }}
          >
            {/* Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '18px 22px 14px',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '10px',
                    backgroundColor: 'rgba(239, 68, 68, 0.12)',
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
                    id="repetition-confirm-title"
                    style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-heading)' }}
                  >
                    {t('verifyWorkOrder.repetitionConfirmTitle', 'Confirm Repetition')}
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                    {t('verifyWorkOrder.repetitionConfirmSubtitle', 'Restart workflow from initial process')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !submitting && setShowRepetitionConfirm(false)}
                disabled={submitting}
                aria-label={t('verifyWorkOrder.repetitionConfirmCancelBtn', 'Cancel')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'transparent',
                  color: 'var(--text-muted)',
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <p style={{ margin: 0, fontSize: '13.5px', fontWeight: 600, color: 'var(--text-main)', lineHeight: 1.5 }}>
                {t(
                  'verifyWorkOrder.repetitionConfirmMessage',
                  'Are you sure you want to mark this work order for repetition?',
                )}
              </p>

              {/* Repetition Scope & Responsible Technician Controls */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <div
                    style={{
                      fontSize: '11.5px',
                      fontWeight: 700,
                      color: 'var(--text-muted)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      marginBottom: '6px',
                    }}
                  >
                    {t('verifyWorkOrder.repetitionScopeLabel', 'Repetition Scope')}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px' }}>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setRepetitionScope('WORK_ORDER')}
                      style={{
                        minHeight: '40px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        border:
                          repetitionScope === 'WORK_ORDER'
                            ? '1.5px solid var(--rose-600, #e11d48)'
                            : '1px solid var(--border-color)',
                        backgroundColor:
                          repetitionScope === 'WORK_ORDER'
                            ? 'rgba(239, 68, 68, 0.08)'
                            : 'var(--bg-surface)',
                        color:
                          repetitionScope === 'WORK_ORDER'
                            ? 'var(--rose-600, #e11d48)'
                            : 'var(--text-main)',
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: submitting ? 'not-allowed' : 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      {t('verifyWorkOrder.repetitionFullOrder', 'Full Work Order (Restart from Step 1)')}
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setRepetitionScope('TECHNICIAN_STEP')}
                      style={{
                        minHeight: '40px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        border:
                          repetitionScope === 'TECHNICIAN_STEP'
                            ? '1.5px solid #7c3aed'
                            : '1px solid var(--border-color)',
                        backgroundColor:
                          repetitionScope === 'TECHNICIAN_STEP'
                            ? 'rgba(139, 92, 246, 0.08)'
                            : 'var(--bg-surface)',
                        color:
                          repetitionScope === 'TECHNICIAN_STEP' ? '#6d28d9' : 'var(--text-main)',
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: submitting ? 'not-allowed' : 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      {t('verifyWorkOrder.repetitionTechStep', 'Technician / Step-Targeted')}
                    </button>
                  </div>
                </div>

                {technicianOptions.length > 0 && (
                  <div>
                    <div
                      style={{
                        fontSize: '11.5px',
                        fontWeight: 700,
                        color: 'var(--text-muted)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        marginBottom: '6px',
                      }}
                    >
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
                    <div
                      style={{
                        fontSize: '11.5px',
                        fontWeight: 700,
                        color: 'var(--text-muted)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        marginBottom: '6px',
                      }}
                    >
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
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '7px',
                  fontSize: '12.5px',
                }}
              >
                <div style={{ color: 'var(--text-muted)' }}>
                  {t('verifyWorkOrder.order', 'Order')}:{' '}
                  <strong style={{ color: 'var(--text-heading)' }}>{folioNumber}</strong>
                  {patient && <span> ({patient})</span>}
                </div>
                <div style={{ color: 'var(--text-muted)' }}>
                  {t('verifyWorkOrder.repetitionConfirmStageLabel', 'Verification Stage')}:{' '}
                  <strong style={{ color: 'var(--text-heading)' }}>{processName}</strong>
                </div>
                <div style={{ color: 'var(--text-muted)' }}>
                  {repetitionScope === 'TECHNICIAN_STEP'
                    ? t('verifyWorkOrder.repetitionStartStepLabel', 'Restart From Step')
                    : t('verifyWorkOrder.repetitionConfirmProcessLabel', 'Process to Restart (Step 1)')}
                  :{' '}
                  <strong style={{ color: 'var(--text-heading)' }}>
                    {loadingStep1Info
                      ? '...'
                      : selectedStartStep
                        ? `#${selectedStartStep.sequence} ${selectedStartStep.processName}`
                        : step1Info?.processName || '—'}
                  </strong>
                  {!loadingStep1Info && stepsToResetCount > 0 && (
                    <span
                      style={{
                        marginLeft: '8px',
                        fontSize: '11px',
                        fontWeight: 700,
                        color: '#6d28d9',
                        backgroundColor: 'rgba(139, 92, 246, 0.1)',
                        padding: '1px 7px',
                        borderRadius: '999px',
                      }}
                    >
                      {t('verifyWorkOrder.repetitionResetStepsCount', {
                        count: stepsToResetCount,
                        defaultValue: `Steps to reset: ${stepsToResetCount}`,
                      })}
                    </span>
                  )}
                </div>
                <div style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <span>{t('verifyWorkOrder.repetitionConfirmTechnicianLabel', 'Assigned Technician (Will be Notified)')}:</span>
                  {loadingStep1Info ? (
                    <strong style={{ color: 'var(--text-heading)' }}>...</strong>
                  ) : selectedTechName ? (
                    <UserRoleBadge role="technician" name={selectedTechName} />
                  ) : (
                    <strong style={{ color: 'var(--text-heading)' }}>—</strong>
                  )}
                </div>
              </div>

              {/* Impact Warning Callout */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(239, 68, 68, 0.08)',
                  border: '1px solid rgba(239, 68, 68, 0.25)',
                }}
              >
                <AlertTriangle size={18} style={{ color: 'var(--rose-600, #e11d48)', flexShrink: 0, marginTop: '2px' }} />
                <div style={{ fontSize: '12px', color: 'var(--text-main)', lineHeight: 1.45 }}>
                  <strong style={{ color: 'var(--rose-600, #e11d48)' }}>
                    {t('verifyWorkOrder.repetitionConfirmWarningTitle', 'What happens next:')}{' '}
                  </strong>
                  {t(
                    'verifyWorkOrder.repetitionConfirmWarningText',
                    'Initiating a repetition will restart the selected process from Step 1 and trigger an instant notification to the originally assigned technician, placing it back in their Work Queue. Previously completed process history and work time records will be preserved.',
                  )}
                </div>
              </div>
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
                onClick={() => setShowRepetitionConfirm(false)}
                disabled={submitting}
                className="btn btn-secondary"
                style={{
                  minHeight: '42px',
                  padding: '9px 18px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 600,
                }}
              >
                {t('verifyWorkOrder.repetitionConfirmCancelBtn', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleRepetition}
                disabled={submitting}
                style={{
                  minHeight: '42px',
                  padding: '9px 18px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: 'var(--rose-600, #e11d48)',
                  color: '#ffffff',
                  cursor: submitting ? 'wait' : 'pointer',
                  fontSize: '13px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '7px',
                  opacity: submitting ? 0.75 : 1,
                }}
              >
                {submitting ? (
                  <>
                    <Loader size={15} style={{ animation: 'spin 1s linear infinite' }} />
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
          </div>
        </>
      )}
    </>
  );
};

export default VerifyWorkOrderModal;
