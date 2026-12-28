import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Play,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ShieldCheck,
  FlaskConical,
  Stethoscope,
  UserRound,
  FileText,
  Lock,
  Calendar,
  StickyNote,
} from 'lucide-react';
import { useAuth } from '../../core/context/AuthContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { useToast } from '../../core/context/ToastContext';
import {
  formatDate,
  formatDateTime,
  formatCurrency,
} from '../../core/utils/dateUtils';
import { getApiErrorMessage } from '../../core/utils/apiError';
import {
  clinicWorkOrderService,
  type ClinicWorkOrderItem,
  type ClinicWorkOrderProcessItem,
} from '../../services/clinicWorkOrderService';
import {
  BentoCard,
  PageHeader,
  StageBadge,
  IconWell,
  AlertBanner,
  ModalShell,
  type StageVariant,
} from '../../components/ui';
import { ClinicWoTypeBadge } from '../../components/clinic/ClinicWoTypeBadge';

const WO_STATUS_VARIANT: Record<string, StageVariant> = {
  CREATED: 'slate',
  ASSIGNED: 'blue',
  IN_PROGRESS: 'blue',
  INTERNAL_VERIFICATION: 'violet',
  EXTERNAL_VERIFICATION: 'amber',
  COMPLETED: 'emerald',
  FAILED: 'rose',
  CANCELLED: 'rose',
};

const PROC_STATUS_VARIANT: Record<string, StageVariant> = {
  NOT_STARTED: 'slate',
  IN_PROGRESS: 'blue',
  PAUSED: 'amber',
  COMPLETED: 'emerald',
  FAILED: 'rose',
  CANCELLED: 'rose',
};

export const ClinicWorkOrderDetailPage: React.FC = () => {
  const { workOrderId } = useParams<{ workOrderId: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { isClinicDoctor } = useAuth();
  const { socket } = useNotifications();
  const { toast } = useToast();
  const toastRef = React.useRef(toast);
  toastRef.current = toast;

  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';

  const hasLoadedRef = React.useRef(false);
  const [workOrder, setWorkOrder] = useState<ClinicWorkOrderItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  // External Verification End / Complete modal state
  const [targetCompleteProcessId, setTargetCompleteProcessId] = useState<string | null>(null);
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [verificationResult, setVerificationResult] = useState<
    'SUCCESS' | 'FAILURE'
  >('SUCCESS');
  const [verificationNotes, setVerificationNotes] = useState('');
  const [modalError, setModalError] = useState('');

  const fetchWorkOrder = useCallback(async () => {
    if (!workOrderId) return;
    if (!hasLoadedRef.current) {
      setLoading(true);
    }
    setNotFound(false);
    try {
      const data = await clinicWorkOrderService.findOne(workOrderId);
      hasLoadedRef.current = true;
      setWorkOrder(data);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [workOrderId]);

  useEffect(() => {
    fetchWorkOrder();
  }, [fetchWorkOrder]);

  useEffect(() => {
    if (!socket || !workOrderId) return;
    const onSync = (payload: any) => {
      if (!payload?.workOrderId || payload.workOrderId === workOrderId) {
        fetchWorkOrder();
      }
    };
    socket.on('work_order:updated', onSync);
    socket.on('work_order:process_updated', onSync);
    return () => {
      socket.off('work_order:updated', onSync);
      socket.off('work_order:process_updated', onSync);
    };
  }, [socket, workOrderId, fetchWorkOrder]);

  const sortedProcesses = useMemo(
    () =>
      [...(workOrder?.processes || [])].sort((a, b) => a.sequence - b.sequence),
    [workOrder?.processes],
  );

  const activeExtStep: ClinicWorkOrderProcessItem | null = useMemo(() => {
    if (!workOrder) return null;
    if (workOrder.activeExternalVerificationProcessId) {
      return (
        sortedProcesses.find(
          (p) => p.id === workOrder.activeExternalVerificationProcessId,
        ) || null
      );
    }
    return (
      sortedProcesses.find(
        (p) =>
          p.processType === 'EXTERNAL_VERIFICATION' && p.status !== 'COMPLETED',
      ) || null
    );
  }, [workOrder, sortedProcesses]);

  const latestSubmittedExtStep: ClinicWorkOrderProcessItem | null = useMemo(() => {
    return (
      [...sortedProcesses]
        .reverse()
        .find(
          (p) =>
            p.processType === 'EXTERNAL_VERIFICATION' &&
            Boolean(p.externalCompletedAt),
        ) || null
    );
  }, [sortedProcesses]);

  const handleStartVerification = async (overrideProcessId?: string) => {
    const processId = overrideProcessId || activeExtStep?.id;
    if (!workOrder?.id || !processId) return;
    setActionBusy(true);
    try {
      const updated = await clinicWorkOrderService.startExternalVerification(
        workOrder.id,
        processId,
      );
      setWorkOrder(updated);
      toastRef.current.success(t('clinicWorkOrders.alerts.startSuccess'));
    } catch (err) {
      toastRef.current.error(
        getApiErrorMessage(err, t('clinicWorkOrders.alerts.startFailed')),
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenCompleteModal = (overrideProcessId?: string) => {
    const processId = overrideProcessId || activeExtStep?.id || null;
    if (!processId) return;
    setTargetCompleteProcessId(processId);
    setVerificationResult('SUCCESS');
    setVerificationNotes('');
    setModalError('');
    setShowCompleteModal(true);
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    const processId = targetCompleteProcessId || activeExtStep?.id;
    if (!workOrder?.id || !processId) return;

    const cleanNotes = verificationNotes.trim();
    if (verificationResult === 'FAILURE' && !cleanNotes) {
      setModalError(t('clinicWorkOrders.notesMandatoryError'));
      return;
    }

    setActionBusy(true);
    setModalError('');
    try {
      const updated = await clinicWorkOrderService.completeExternalVerification(
        workOrder.id,
        processId,
        {
          result: verificationResult,
          notes: cleanNotes || undefined,
        },
      );
      setWorkOrder(updated);
      setShowCompleteModal(false);
      setTargetCompleteProcessId(null);
      toastRef.current.success(t('clinicWorkOrders.alerts.completeSuccess'));
    } catch (err) {
      const msg = getApiErrorMessage(
        err,
        t('clinicWorkOrders.alerts.completeFailed'),
      );
      setModalError(msg);
      toastRef.current.error(msg);
    } finally {
      setActionBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-5">
        <div className="min-h-[320px] flex items-center justify-center gap-2.5 text-light-on-surface-variant font-body text-body-md">
          <Loader2 size={20} className="animate-spin text-light-primary" />
          <span>{t('clinicWorkOrders.loadingDetails')}</span>
        </div>
      </div>
    );
  }

  if (notFound || !workOrder) {
    return (
      <div className="flex flex-col gap-5">
        <BentoCard padding="lg" className="text-center flex flex-col items-center gap-3">
          <IconWell icon="search_off" variant="rose" size="lg" />
          <h2 className="font-headline text-title-lg text-light-on-surface m-0">
            {t('clinicWorkOrders.notFoundTitle')}
          </h2>
          <p className="text-[13.5px] text-light-on-surface-variant m-0 max-w-md">
            {t('clinicWorkOrders.notFoundDesc')}
          </p>
          <button
            type="button"
            onClick={() => navigate('/clinic/labs/work-orders')}
            className="ui-btn-secondary min-h-[42px] mt-1"
          >
            <ArrowLeft size={16} />
            <span>{t('clinicWorkOrders.backToList')}</span>
          </button>
        </BentoCard>
      </div>
    );
  }

  const getProcessTypeLabel = (proc: ClinicWorkOrderProcessItem) => {
    if (proc.processType === 'EXTERNAL_VERIFICATION') {
      return t('enums.processType.EXTERNAL_VERIFICATION', 'External Verification');
    }
    if (proc.processType === 'INTERNAL_VERIFICATION' || proc.isVerification) {
      return t('enums.processType.INTERNAL_VERIFICATION', 'Internal Verification');
    }
    return t('enums.processType.PRODUCTION', 'Production');
  };

  const getBlockedReasonText = (proc: ClinicWorkOrderProcessItem) => {
    const blockingNames = proc.blockingProcessNames || [];
    if (blockingNames.length > 0) {
      return t('clinicWorkOrders.externalVerificationBlockedByPriorDesc', {
        processes: blockingNames.join(', '),
      });
    }
    if (workOrder.status === 'CREATED') {
      return t('clinicWorkOrders.externalVerificationBlockedOrderCreatedDesc');
    }
    return t('clinicWorkOrders.awaitingPriorSteps');
  };

  const getBlockedShortHint = (proc: ClinicWorkOrderProcessItem) => {
    const firstBlocking = proc.blockingProcessNames?.[0];
    if (firstBlocking) {
      return t('clinicWorkOrders.awaitingPriorProcessHint', {
        process: firstBlocking,
      });
    }
    if (workOrder.status === 'CREATED') {
      return t('clinicWorkOrders.awaitingLabStartHint');
    }
    return t('clinicWorkOrders.awaitingPriorSteps');
  };

  const renderDoctorProcessAction = (proc: ClinicWorkOrderProcessItem) => {
    const isExt = proc.processType === 'EXTERNAL_VERIFICATION';
    const isMine = Boolean(proc.isAssignedToCurrentDoctor);
    const canStart = Boolean(proc.canDoctorStart);
    const canEnd = Boolean(proc.canDoctorEnd);

    if (!isClinicDoctor) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-well border border-hairline-border text-[11.5px] font-medium text-light-on-surface-variant">
          <Lock size={12} />
          <span>{t('clinicWorkOrders.viewOnlyBadge')}</span>
        </span>
      );
    }

    if (canStart) {
      return (
        <button
          type="button"
          onClick={() => handleStartVerification(proc.id)}
          disabled={actionBusy}
          className="ui-btn-primary w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 text-label-md inline-flex items-center justify-center gap-1.5"
        >
          {actionBusy ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Play size={14} />
          )}
          <span>
            {actionBusy
              ? t('clinicWorkOrders.startingBtn')
              : t('clinicWorkOrders.startBtn')}
          </span>
        </button>
      );
    }

    if (canEnd) {
      return (
        <button
          type="button"
          onClick={() => handleOpenCompleteModal(proc.id)}
          disabled={actionBusy}
          className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] px-4 py-1.5 rounded-lg bg-success text-white font-semibold text-label-md inline-flex items-center justify-center gap-1.5 hover:opacity-95 cursor-pointer disabled:opacity-50"
        >
          <CheckCircle2 size={14} />
          <span>{t('clinicWorkOrders.endBtn')}</span>
        </button>
      );
    }

    if (isMine && isExt && proc.externalCompletedAt) {
      return (
        <StageBadge
          variant={proc.externalResult === 'FAILURE' ? 'rose' : 'emerald'}
          size="sm"
        >
          {proc.externalResult === 'FAILURE'
            ? t('clinicWorkOrders.resultFailure')
            : t('clinicWorkOrders.resultSuccess')}
        </StageBadge>
      );
    }

    if (
      isMine &&
      isExt &&
      (proc.awaitingPriorSteps || proc.status === 'NOT_STARTED')
    ) {
      const tooltipMsg = getBlockedReasonText(proc);
      return (
        <div className="flex flex-col items-stretch sm:items-end gap-1 w-full sm:w-auto">
          <button
            type="button"
            disabled
            title={tooltipMsg}
            aria-label={tooltipMsg}
            className="ui-btn-secondary w-full sm:w-auto min-h-[42px] sm:min-h-[36px] px-3.5 opacity-55 cursor-not-allowed inline-flex items-center justify-center gap-1.5 text-label-md"
          >
            <Lock size={13} />
            <span>{t('clinicWorkOrders.startBtn')}</span>
          </button>
          <span className="text-[11px] font-medium text-stage-amber-text text-left sm:text-right">
            {getBlockedShortHint(proc)}
          </span>
        </div>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-well border border-hairline-border text-[11.5px] font-medium text-light-on-surface-variant">
        <Lock size={12} />
        <span>{t('clinicWorkOrders.processAssignedToOther')}</span>
      </span>
    );
  };

  const completedStepsCount = sortedProcesses.filter(
    (p) => p.status === 'COMPLETED',
  ).length;

  const showDoctorExtCallout = Boolean(
    isClinicDoctor &&
      activeExtStep &&
      (workOrder.canDoctorActOnExtVerif ||
        (activeExtStep.isAssignedToCurrentDoctor &&
          activeExtStep.awaitingPriorSteps)),
  );

  const renderVerificationCalloutContent = () => {
    if (!showDoctorExtCallout || !activeExtStep) return null;
    const isActionable = Boolean(workOrder.canDoctorActOnExtVerif);

    return (
      <div
        className={`rounded-xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isActionable
            ? 'border-stage-amber-border bg-stage-amber-bg/20'
            : 'border-hairline-border bg-light-surface-container-low/80'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
              isActionable
                ? 'bg-stage-amber-bg border-stage-amber-border text-stage-amber-text'
                : 'bg-slate-well border-hairline-border text-light-on-surface-variant'
            }`}
          >
            {isActionable ? <ShieldCheck size={20} /> : <Lock size={18} />}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-headline text-[14px] font-bold text-light-on-surface">
                {t('clinicWorkOrders.externalVerificationPanelTitle')}
              </span>
              <StageBadge
                variant={isActionable ? 'amber' : 'slate'}
                size="sm"
              >
                {activeExtStep.processName}
              </StageBadge>
              <StageBadge
                variant={
                  isActionable
                    ? PROC_STATUS_VARIANT[activeExtStep.status] || 'slate'
                    : 'slate'
                }
                size="sm"
                showDot
              >
                {isActionable
                  ? t(
                      `enums.processStatus.${activeExtStep.status}`,
                      activeExtStep.status,
                    )
                  : t('clinicWorkOrders.awaitingPriorSteps')}
              </StageBadge>
            </div>
            <p className="text-[12.5px] text-light-on-surface-variant mt-1 mb-0 leading-relaxed">
              {!isActionable
                ? getBlockedReasonText(activeExtStep)
                : activeExtStep.status === 'IN_PROGRESS'
                ? t('clinicWorkOrders.externalVerificationInProgressDesc')
                : t('clinicWorkOrders.externalVerificationReadyDesc')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isActionable ? (
            <button
              type="button"
              disabled
              title={getBlockedReasonText(activeExtStep)}
              className="ui-btn-secondary w-full sm:w-auto min-h-[42px] px-4 opacity-55 cursor-not-allowed"
            >
              <Lock size={14} />
              <span>{t('clinicWorkOrders.startBtn')}</span>
            </button>
          ) : (
            <>
              {activeExtStep.status === 'NOT_STARTED' && (
                <button
                  type="button"
                  onClick={() => handleStartVerification(activeExtStep.id)}
                  disabled={actionBusy}
                  className="ui-btn-primary w-full sm:w-auto min-h-[42px] px-5"
                >
                  {actionBusy ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Play size={15} />
                  )}
                  <span>
                    {actionBusy
                      ? t('clinicWorkOrders.startingBtn')
                      : t('clinicWorkOrders.startBtn')}
                  </span>
                </button>
              )}

              {activeExtStep.status === 'IN_PROGRESS' && (
                <button
                  type="button"
                  onClick={() => handleOpenCompleteModal(activeExtStep.id)}
                  disabled={actionBusy}
                  className="w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl bg-success text-white font-bold text-[13.5px] inline-flex items-center justify-center gap-2 shadow-bento hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 size={16} />
                  <span>{t('clinicWorkOrders.endBtn')}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <PageHeader
        title={`${t('clinicWorkOrders.mandatoryDetailsTitle')} — ${workOrder.folioNumber}`}
        subtitle={`${workOrder.lab?.tenantName || ''}${
          workOrder.lab?.branchName ? ` • ${workOrder.lab.branchName}` : ''
        }`}
        leadingIcon={<IconWell icon="assignment" variant="blue" size="lg" />}
        onRefresh={fetchWorkOrder}
        refreshing={loading}
        badge={{
          label: t(`enums.workOrderStatus.${workOrder.status}`, workOrder.status),
          variant: WO_STATUS_VARIANT[workOrder.status] || 'slate',
          showDot: true,
        }}
        actions={
          <button
            type="button"
            onClick={() => navigate('/clinic/labs/work-orders')}
            className="ui-btn-secondary w-full sm:w-auto min-h-[42px]"
          >
            <ArrowLeft size={16} />
            <span>{t('clinicWorkOrders.backToList')}</span>
          </button>
        }
      />

      {/* Mobile/Tablet Quick Action Banner (< lg) so doctors don't scroll past WO Details */}
      {showDoctorExtCallout && (
        <div className="lg:hidden">{renderVerificationCalloutContent()}</div>
      )}

      {/* Parallel Split Layout: Work Order Details (Left) & Processes (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (5/12): Compact Work Order Details */}
        <div className="lg:col-span-5 flex flex-col gap-5 min-w-0">
          <BentoCard padding="none" radius="xl" className="overflow-hidden">
            {/* Card Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-hairline-border flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <IconWell icon="assignment" variant="blue" size="md" />
                <div className="min-w-0">
                  <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0">
                    {t('clinicWorkOrders.mandatoryDetailsTitle')}
                  </h2>
                  <p className="text-[11.5px] text-light-on-surface-variant mt-0.5 mb-0 truncate">
                    {t('clinicWorkOrders.caseSummarySubtitle')}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <StageBadge variant="slate" size="sm" mono>
                  {workOrder.folioNumber}
                </StageBadge>
                <ClinicWoTypeBadge workOrder={workOrder} />
              </div>
            </div>

            {/* Compact 2-Col Clinical Parties & Quote Strip */}
            <div className="px-4 sm:px-5 py-4 bg-light-surface-container-low/70 border-b border-hairline-border grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Patient */}
              <div className="min-w-0 flex flex-col gap-0.5">
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                  <UserRound size={12} className="text-light-primary shrink-0" />
                  <span>{t('clinicWorkOrders.patientLabel')}</span>
                </div>
                <div className="font-display text-[14.5px] font-bold text-light-on-surface truncate">
                  {workOrder.patient || '—'}
                </div>
                {workOrder.fileNumber && (
                  <div className="text-[11px] font-mono text-light-on-surface-variant">
                    {t('clinicWorkOrders.fileNumberLabel')}:{' '}
                    <span className="font-semibold text-light-on-surface">
                      {workOrder.fileNumber}
                    </span>
                  </div>
                )}
              </div>

              {/* Doctor */}
              <div className="min-w-0 flex flex-col gap-0.5 sm:border-l sm:border-hairline-border sm:pl-3.5">
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                  <Stethoscope size={12} className="text-light-primary shrink-0" />
                  <span>{t('clinicWorkOrders.doctorLabel')}</span>
                </div>
                <div className="font-display text-[14.5px] font-bold text-light-on-surface truncate">
                  {workOrder.doctor?.name || '—'}
                </div>
                {workOrder.doctor?.clinicName && (
                  <div className="text-[11.5px] text-light-on-surface-variant truncate">
                    {workOrder.doctor.clinicName}
                  </div>
                )}
              </div>

              {/* Dental Lab */}
              <div
                className={`min-w-0 flex flex-col gap-0.5 pt-2.5 border-t border-hairline-border ${
                  isClinicDoctor || typeof workOrder.totalQuote !== 'number'
                    ? 'sm:col-span-2'
                    : ''
                }`}
              >
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                  <FlaskConical size={12} className="text-sky-500 shrink-0" />
                  <span>{t('clinicWorkOrders.labLabel')}</span>
                </div>
                <div className="font-display text-[14px] font-bold text-light-on-surface truncate">
                  {workOrder.lab?.tenantName || '—'}
                </div>
                {workOrder.lab?.branchName && (
                  <div className="text-[11.5px] text-light-on-surface-variant truncate">
                    {workOrder.lab.branchName}
                  </div>
                )}
              </div>

              {/* Quoted Amount (Clinic Admin only) */}
              {!isClinicDoctor && typeof workOrder.totalQuote === 'number' && (
                <div className="min-w-0 flex flex-col gap-0.5 pt-2.5 border-t border-hairline-border sm:border-l sm:pl-3.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                    {t('clinicWorkOrders.quoteLabel')}
                  </div>
                  <div className="font-mono text-[18px] font-bold text-stage-emerald-text tabular-nums leading-tight">
                    {formatCurrency(
                      workOrder.totalQuote,
                      workOrder.currency || 'MXN',
                      currencyLocale,
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Metadata List & Clinical Specifications */}
            <div className="p-4 sm:p-5 flex flex-col gap-4">
              <dl className="m-0 rounded-xl border border-hairline-border bg-light-surface divide-y divide-hairline-border px-3.5">
                <div className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('clinicWorkOrders.prosthesisLabel')}
                  </dt>
                  <dd className="m-0 font-semibold text-[13px] text-light-on-surface text-right break-words">
                    {workOrder.prosthesisType?.name || '—'}
                  </dd>
                </div>

                <div className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('clinicWorkOrders.colorLabel')}
                  </dt>
                  <dd className="m-0">
                    <StageBadge variant="blue" size="sm" mono>
                      {workOrder.color || '—'}
                    </StageBadge>
                  </dd>
                </div>

                <div className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('clinicWorkOrders.deliveryDateLabel')}
                  </dt>
                  <dd className="m-0 font-mono font-semibold text-[12.5px] text-light-on-surface inline-flex items-center gap-1.5">
                    <Calendar size={12} className="text-light-primary shrink-0" />
                    <span>
                      {workOrder.deliveryDate
                        ? formatDate(workOrder.deliveryDate)
                        : '—'}
                    </span>
                  </dd>
                </div>

                <div className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
                    {t('clinicWorkOrders.createdAtLabel')}
                  </dt>
                  <dd className="m-0 font-mono font-medium text-[12px] text-light-on-surface-variant tabular-nums">
                    {formatDateTime(workOrder.createdAt)}
                  </dd>
                </div>
              </dl>

              <div className="rounded-xl border border-hairline-border bg-light-surface-container-low/50 p-3.5 sm:p-4">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant pb-2 border-b border-hairline-border">
                  <FileText size={13} className="text-light-primary shrink-0" />
                  <span>{t('clinicWorkOrders.specificationLabel')}</span>
                </div>
                <div className="mt-2.5 text-[13.5px] leading-relaxed text-light-on-surface whitespace-pre-wrap break-words">
                  {workOrder.specification || '—'}
                </div>
              </div>

              {workOrder.notes && (
                <div className="rounded-xl border border-hairline-border bg-light-surface-container-low/50 p-3.5 sm:p-4">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant pb-2 border-b border-hairline-border">
                    <StickyNote size={13} className="text-stage-amber-text shrink-0" />
                    <span>{t('clinicWorkOrders.notesLabel')}</span>
                  </div>
                  <div className="mt-2.5 text-[13px] leading-relaxed text-light-on-surface whitespace-pre-wrap break-words">
                    {workOrder.notes}
                  </div>
                </div>
              )}

              {isClinicDoctor && (
                <div className="rounded-lg border border-hairline-border bg-light-surface-container-low px-3 py-2 flex items-center gap-2 text-[11.5px] text-light-on-surface-variant">
                  <Lock size={13} className="shrink-0 text-light-primary" />
                  <span>{t('clinicWorkOrders.paymentHiddenNotice')}</span>
                </div>
              )}
            </div>
          </BentoCard>
        </div>

        {/* RIGHT COLUMN (7/12): Production & Verification Processes + Notes History */}
        <div className="lg:col-span-7 flex flex-col gap-5 min-w-0 lg:sticky lg:top-5">
          <BentoCard padding="none" radius="xl" className="overflow-hidden">
            {/* Processes Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-hairline-border flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <IconWell
                  icon="precision_manufacturing"
                  variant="violet"
                  size="md"
                />
                <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0 truncate">
                  {t('clinicWorkOrders.processListTitle')}
                </h2>
              </div>
              <StageBadge
                variant={
                  sortedProcesses.length > 0 &&
                  completedStepsCount === sortedProcesses.length
                    ? 'emerald'
                    : 'blue'
                }
                size="sm"
                mono
              >
                {t('clinicWorkOrders.processProgress', {
                  completed: completedStepsCount,
                  total: sortedProcesses.length,
                })}
              </StageBadge>
            </div>

            <div className="p-4 sm:p-5 flex flex-col gap-4">
              {/* Desktop Verification Action / Blocked Callout inside Processes Card */}
              {showDoctorExtCallout && (
                <div className="hidden lg:block">
                  {renderVerificationCalloutContent()}
                </div>
              )}

              {/* Completed External Verification Summary Banner */}
              {latestSubmittedExtStep && (
                <div
                  className={`rounded-xl border p-3.5 flex flex-col gap-2 ${
                    latestSubmittedExtStep.externalResult === 'FAILURE'
                      ? 'border-stage-rose-border bg-stage-rose-bg/25'
                      : 'border-stage-emerald-border bg-stage-emerald-bg/25'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-[13.5px] text-light-on-surface">
                      {latestSubmittedExtStep.externalResult === 'FAILURE' ? (
                        <AlertTriangle
                          size={17}
                          className="text-stage-rose-text shrink-0"
                        />
                      ) : (
                        <CheckCircle2
                          size={17}
                          className="text-stage-emerald-text shrink-0"
                        />
                      )}
                      <span>
                        {t('clinicWorkOrders.verificationCompletedBanner')}
                      </span>
                    </div>
                    <StageBadge
                      variant={
                        latestSubmittedExtStep.externalResult === 'FAILURE'
                          ? 'rose'
                          : 'emerald'
                      }
                      size="sm"
                    >
                      {t('clinicWorkOrders.verificationResultValue', {
                        result:
                          latestSubmittedExtStep.externalResult === 'FAILURE'
                            ? t('clinicWorkOrders.resultFailure')
                            : t('clinicWorkOrders.resultSuccess'),
                      })}
                    </StageBadge>
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-light-on-surface-variant">
                    {latestSubmittedExtStep.externalCompletedAt && (
                      <span>
                        {t('clinicWorkOrders.completedAtLabel')}:{' '}
                        <strong className="text-light-on-surface font-mono">
                          {formatDateTime(
                            latestSubmittedExtStep.externalCompletedAt,
                          )}
                        </strong>
                      </span>
                    )}
                    {latestSubmittedExtStep.externalCompletedBy?.name && (
                      <span>
                        {t('clinicWorkOrders.completedByLabel')}:{' '}
                        <strong className="text-light-on-surface">
                          {latestSubmittedExtStep.externalCompletedBy.name}
                        </strong>
                      </span>
                    )}
                  </div>

                  {latestSubmittedExtStep.externalNotes && (
                    <div className="text-[12.5px] text-light-on-surface bg-light-surface/80 rounded-lg border border-hairline-border px-3 py-2 whitespace-pre-wrap">
                      <strong className="text-light-on-surface-variant">
                        {t('clinicWorkOrders.verificationNotesLabel')}:{' '}
                      </strong>
                      {latestSubmittedExtStep.externalNotes}
                    </div>
                  )}
                </div>
              )}

              {/* Vertical Process Stepper Sequence */}
              {sortedProcesses.length === 0 ? (
                <div className="py-8 text-center text-[13.5px] text-light-on-surface-variant">
                  {t('clinicWorkOrders.noProcessesDesc')}
                </div>
              ) : (
                <div className="flex flex-col">
                  {sortedProcesses.map((proc, idx) => {
                    const isExt = proc.processType === 'EXTERNAL_VERIFICATION';
                    const isInt =
                      proc.processType === 'INTERNAL_VERIFICATION' ||
                      proc.isVerification;
                    const assignee = isExt
                      ? proc.doctor?.name || workOrder.doctor?.name || '—'
                      : proc.technician?.name || '—';
                    const isMine = Boolean(proc.isAssignedToCurrentDoctor);
                    const canStart = Boolean(proc.canDoctorStart);
                    const canEnd = Boolean(proc.canDoctorEnd);
                    const isCompleted = proc.status === 'COMPLETED';
                    const isBlocked = Boolean(proc.awaitingPriorSteps);
                    const isActiveStep = canStart || canEnd;

                    return (
                      <div
                        key={proc.id}
                        className={`flex items-stretch gap-3 relative ${
                          idx < sortedProcesses.length - 1 ? 'pb-3.5' : ''
                        }`}
                      >
                        {/* Stepper Node Column */}
                        <div className="flex flex-col items-center relative w-7 shrink-0 pt-3">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-bold z-[2] border-2 ${
                              isCompleted
                                ? 'bg-success border-success text-white'
                                : isActiveStep
                                ? 'bg-stage-amber-bg border-stage-amber-border text-stage-amber-text ring-4 ring-stage-amber-border/25'
                                : isBlocked
                                ? 'bg-slate-well border-hairline-border text-light-on-surface-variant'
                                : 'bg-light-surface border-stage-blue-border text-stage-blue-text'
                            }`}
                          >
                            {isCompleted ? (
                              <CheckCircle2 size={14} />
                            ) : isBlocked ? (
                              <Lock size={12} />
                            ) : (
                              idx + 1
                            )}
                          </div>

                          {idx < sortedProcesses.length - 1 && (
                            <div
                              className={`absolute top-[40px] -bottom-3 left-1/2 -translate-x-1/2 w-[2px] z-[1] ${
                                isCompleted
                                  ? 'bg-success/60'
                                  : 'bg-hairline-border'
                              }`}
                            />
                          )}
                        </div>

                        {/* Step Card */}
                        <div
                          className={`flex-1 min-w-0 rounded-xl border border-l-4 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                            isActiveStep
                              ? 'border-stage-amber-border border-l-stage-amber-text bg-stage-amber-bg/15 shadow-bento'
                              : isExt
                              ? 'border-hairline-border border-l-stage-amber-border bg-light-surface-container-low/50'
                              : isInt
                              ? 'border-hairline-border border-l-stage-violet-border bg-light-surface-container-low/50'
                              : 'border-hairline-border border-l-stage-blue-border bg-light-surface-container-low/40'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-[14px] text-light-on-surface break-words">
                                {proc.processName}
                              </span>
                              <StageBadge
                                variant={PROC_STATUS_VARIANT[proc.status] || 'slate'}
                                size="sm"
                                showDot
                              >
                                {t(`enums.processStatus.${proc.status}`, proc.status)}
                              </StageBadge>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <StageBadge
                                variant={
                                  isExt ? 'amber' : isInt ? 'violet' : 'blue'
                                }
                                size="sm"
                              >
                                {getProcessTypeLabel(proc)}
                              </StageBadge>
                              {isClinicDoctor && isMine && (
                                <StageBadge variant="blue" size="sm">
                                  {t('clinicWorkOrders.yourStepBadge')}
                                </StageBadge>
                              )}
                              {isExt && proc.externalCompletedAt && (
                                <StageBadge
                                  variant={
                                    proc.externalResult === 'FAILURE'
                                      ? 'rose'
                                      : 'emerald'
                                  }
                                  size="sm"
                                >
                                  {proc.externalResult === 'FAILURE'
                                    ? t('clinicWorkOrders.badges.submittedFailure')
                                    : t('clinicWorkOrders.badges.submittedSuccess')}
                                </StageBadge>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 text-[12.5px] text-light-on-surface-variant">
                              <span className="font-medium">
                                {t('clinicWorkOrders.assignedToLabel')}:
                              </span>
                              <span className="font-semibold text-light-on-surface inline-flex items-center gap-1">
                                {isExt ? (
                                  <Stethoscope
                                    size={12}
                                    className="text-stage-amber-text shrink-0"
                                  />
                                ) : (
                                  <UserRound
                                    size={12}
                                    className="text-light-on-surface-variant shrink-0"
                                  />
                                )}
                                <span className="truncate">{assignee}</span>
                              </span>
                            </div>

                            {proc.externalNotes && (
                              <p className="text-[12px] text-light-on-surface-variant bg-light-surface/70 rounded-lg border border-hairline-border px-2.5 py-1.5 mt-1 mb-0 whitespace-pre-wrap">
                                {proc.externalNotes}
                              </p>
                            )}
                          </div>

                          <div className="shrink-0 w-full sm:w-auto flex sm:justify-end">
                            {renderDoctorProcessAction(proc)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </BentoCard>

          {/* Notes History (in Right Column below Processes) */}
          {workOrder.notesHistory && workOrder.notesHistory.length > 0 && (
            <BentoCard padding="lg">
              <h2 className="font-headline text-title-md font-bold text-light-on-surface mb-3 mt-0">
                {t('clinicWorkOrders.notesHistoryTitle')}
              </h2>
              <div className="flex flex-col gap-2.5">
                {workOrder.notesHistory.map((noteItem) => (
                  <div
                    key={noteItem.id}
                    className="p-3 rounded-xl bg-light-surface-container-low border border-hairline-border flex flex-col gap-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-light-on-surface-variant">
                      <strong className="text-light-on-surface">
                        {noteItem.user?.name || noteItem.doctor?.name || 'Staff'}
                      </strong>
                      <span className="font-mono">
                        {formatDateTime(noteItem.createdAt)}
                      </span>
                    </div>
                    <p className="text-[13px] text-light-on-surface m-0 whitespace-pre-wrap">
                      {noteItem.note}
                    </p>
                  </div>
                ))}
              </div>
            </BentoCard>
          )}
        </div>
      </div>

      {/* External Verification End Modal (Success / Failure + Mandatory Notes on Failure) */}
      <ModalShell
        isOpen={showCompleteModal}
        onClose={() => !actionBusy && setShowCompleteModal(false)}
        title={t('clinicWorkOrders.completeModalTitle')}
        subtitle={t('clinicWorkOrders.completeModalSubtitle')}
        icon={<ShieldCheck size={20} />}
        iconVariant={verificationResult === 'FAILURE' ? 'rose' : 'emerald'}
        size="md"
        zIndex={1120}
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => setShowCompleteModal(false)}
              disabled={actionBusy}
              className="ui-btn-secondary w-full sm:w-auto min-h-[42px]"
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              form="external-verification-complete-form"
              disabled={actionBusy}
              className={`w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl text-white font-bold text-[13.5px] inline-flex items-center justify-center gap-2 cursor-pointer transition-opacity disabled:opacity-50 ${
                verificationResult === 'FAILURE'
                  ? 'bg-stage-rose-text'
                  : 'bg-success'
              }`}
            >
              {actionBusy ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <CheckCircle2 size={16} />
              )}
              <span>
                {actionBusy
                  ? t('clinicWorkOrders.submittingVerificationBtn')
                  : t('clinicWorkOrders.submitVerificationBtn')}
              </span>
            </button>
          </div>
        }
      >
        <form
          id="external-verification-complete-form"
          onSubmit={handleSubmitVerification}
          className="flex flex-col gap-4"
        >
          {modalError && (
            <AlertBanner
              variant="danger"
              onDismiss={() => setModalError('')}
              message={modalError}
            />
          )}

          <div>
            <label className="block text-[12px] font-bold text-light-on-surface mb-2">
              {t('clinicWorkOrders.resultLabel')}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setVerificationResult('SUCCESS');
                  setModalError('');
                }}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer min-h-[76px] ${
                  verificationResult === 'SUCCESS'
                    ? 'border-stage-emerald-border bg-stage-emerald-bg/40 ring-2 ring-stage-emerald-border'
                    : 'border-hairline-border bg-light-surface-container-low hover:bg-slate-well'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-[14px] text-stage-emerald-text">
                  <CheckCircle2 size={18} />
                  <span>{t('clinicWorkOrders.resultSuccess')}</span>
                </div>
                <p className="text-[12px] text-light-on-surface-variant mt-1 mb-0">
                  {t('clinicWorkOrders.resultSuccessDesc')}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setVerificationResult('FAILURE');
                  setModalError('');
                }}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer min-h-[76px] ${
                  verificationResult === 'FAILURE'
                    ? 'border-stage-rose-border bg-stage-rose-bg/40 ring-2 ring-stage-rose-border'
                    : 'border-hairline-border bg-light-surface-container-low hover:bg-slate-well'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-[14px] text-stage-rose-text">
                  <AlertTriangle size={18} />
                  <span>{t('clinicWorkOrders.resultFailure')}</span>
                </div>
                <p className="text-[12px] text-light-on-surface-variant mt-1 mb-0">
                  {t('clinicWorkOrders.resultFailureDesc')}
                </p>
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="ext-verif-notes"
              className="block text-[12px] font-bold text-light-on-surface mb-1.5"
            >
              {t('clinicWorkOrders.verificationNotesLabel')}{' '}
              {verificationResult === 'FAILURE' && (
                <span className="text-stage-rose-text">*</span>
              )}{' '}
              <span className="font-normal text-light-on-surface-variant">
                {verificationResult === 'FAILURE'
                  ? t('clinicWorkOrders.notesMandatoryFailureHint')
                  : t('clinicWorkOrders.notesOptionalHint')}
              </span>
            </label>
            <textarea
              id="ext-verif-notes"
              rows={4}
              value={verificationNotes}
              onChange={(e) => {
                setVerificationNotes(e.target.value);
                if (modalError) setModalError('');
              }}
              disabled={actionBusy}
              required={verificationResult === 'FAILURE'}
              placeholder={t('clinicWorkOrders.verificationNotesPlaceholder')}
              className="ui-textarea min-h-[100px]"
            />
          </div>
        </form>
      </ModalShell>
    </div>
  );
};

export default ClinicWorkOrderDetailPage;
