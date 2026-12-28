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
  Building2,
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

  const isCreatedFromClinic = workOrder.woSource
    ? workOrder.woSource === 'CREATED_FROM_CLINIC'
    : Boolean(workOrder.sourceClinicTenantId || workOrder.sourceConnectionId);

  const renderSourceBadge = () => (
    <StageBadge variant={isCreatedFromClinic ? 'blue' : 'violet'} size="sm">
      <span className="inline-flex items-center gap-1">
        {isCreatedFromClinic ? <Building2 size={11} /> : <FlaskConical size={11} />}
        <span>
          {isCreatedFromClinic
            ? t('clinicWorkOrders.source.createdFromClinic')
            : t('clinicWorkOrders.source.assignedFromLab')}
        </span>
      </span>
    </StageBadge>
  );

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
            className="ui-btn-secondary min-h-[42px]"
          >
            <ArrowLeft size={16} />
            <span>{t('clinicWorkOrders.backToList')}</span>
          </button>
        }
      />

      {/* Payment Redaction Notice for Doctors */}
      {isClinicDoctor && (
        <div className="rounded-xl border border-hairline-border bg-light-surface-container-low px-4 py-2.5 flex items-center gap-2.5 text-[12.5px] text-light-on-surface-variant">
          <Lock size={15} className="shrink-0 text-light-primary" />
          <span>{t('clinicWorkOrders.paymentHiddenNotice')}</span>
        </div>
      )}

      {/* External Doctor Verification Action Panel (Only when doctor can act) */}
      {isClinicDoctor && workOrder.canDoctorActOnExtVerif && activeExtStep && (
        <BentoCard
          padding="lg"
          className="border-stage-amber-border bg-stage-amber-bg/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-stage-amber-bg border border-stage-amber-border text-stage-amber-text flex items-center justify-center shrink-0">
              <ShieldCheck size={22} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0">
                  {t('clinicWorkOrders.externalVerificationPanelTitle')}
                </h2>
                <StageBadge variant="amber" size="sm">
                  {activeExtStep.processName}
                </StageBadge>
                <StageBadge
                  variant={PROC_STATUS_VARIANT[activeExtStep.status] || 'slate'}
                  size="sm"
                  showDot
                >
                  {t(
                    `enums.processStatus.${activeExtStep.status}`,
                    activeExtStep.status,
                  )}
                </StageBadge>
              </div>
              <p className="text-[13px] text-light-on-surface-variant mt-1 mb-0">
                {activeExtStep.status === 'IN_PROGRESS'
                  ? t('clinicWorkOrders.externalVerificationInProgressDesc')
                  : t('clinicWorkOrders.externalVerificationReadyDesc')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {activeExtStep.status === 'NOT_STARTED' && (
              <button
                type="button"
                onClick={() => handleStartVerification(activeExtStep.id)}
                disabled={actionBusy}
                className="ui-btn-primary w-full sm:w-auto min-h-[44px] px-5"
              >
                {actionBusy ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Play size={16} />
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
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-success text-white font-bold text-[13.5px] inline-flex items-center justify-center gap-2 shadow-bento hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 size={17} />
                <span>{t('clinicWorkOrders.endBtn')}</span>
              </button>
            )}
          </div>
        </BentoCard>
      )}

      {/* Completed External Verification Summary Banner */}
      {latestSubmittedExtStep && (
        <BentoCard
          padding="md"
          className={`flex flex-col gap-2 ${
            latestSubmittedExtStep.externalResult === 'FAILURE'
              ? 'border-stage-rose-border bg-stage-rose-bg/25'
              : 'border-stage-emerald-border bg-stage-emerald-bg/25'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-[14px] text-light-on-surface">
              {latestSubmittedExtStep.externalResult === 'FAILURE' ? (
                <AlertTriangle size={18} className="text-stage-rose-text" />
              ) : (
                <CheckCircle2 size={18} className="text-stage-emerald-text" />
              )}
              <span>{t('clinicWorkOrders.verificationCompletedBanner')}</span>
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

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-light-on-surface-variant">
            {latestSubmittedExtStep.externalCompletedAt && (
              <span>
                {t('clinicWorkOrders.completedAtLabel')}:{' '}
                <strong className="text-light-on-surface font-mono">
                  {formatDateTime(latestSubmittedExtStep.externalCompletedAt)}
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
            <div className="text-[13px] text-light-on-surface bg-light-surface/80 rounded-lg border border-hairline-border px-3 py-2 whitespace-pre-wrap">
              <strong className="text-light-on-surface-variant">
                {t('clinicWorkOrders.verificationNotesLabel')}:{' '}
              </strong>
              {latestSubmittedExtStep.externalNotes}
            </div>
          )}
        </BentoCard>
      )}

      {/* Work Order Details (Redesigned) */}
      <BentoCard padding="none" radius="xl" className="overflow-hidden">
        {/* Card Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-hairline-border flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <IconWell icon="assignment" variant="blue" size="md" />
            <div className="min-w-0">
              <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0">
                {t('clinicWorkOrders.mandatoryDetailsTitle')}
              </h2>
              <p className="text-[12px] text-light-on-surface-variant mt-0.5 mb-0 truncate">
                {t('clinicWorkOrders.caseSummarySubtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <StageBadge variant="slate" size="sm" mono>
              {workOrder.folioNumber}
            </StageBadge>
            {renderSourceBadge()}
          </div>
        </div>

        {/* Hero Summary Strip */}
        <div className="px-5 sm:px-6 py-4 sm:py-5 bg-light-surface-container-low/70 border-b border-hairline-border">
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 ${
              !isClinicDoctor && typeof workOrder.totalQuote === 'number'
                ? 'lg:grid-cols-4'
                : 'lg:grid-cols-3'
            } gap-4 sm:gap-5`}
          >
            {/* Patient */}
            <div className="min-w-0 flex flex-col gap-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                <UserRound size={13} className="text-light-primary shrink-0" />
                <span>{t('clinicWorkOrders.patientLabel')}</span>
              </div>
              <div className="font-display text-[15px] font-bold text-light-on-surface truncate">
                {workOrder.patient || '—'}
              </div>
              {workOrder.fileNumber && (
                <div className="text-[11.5px] font-mono text-light-on-surface-variant">
                  {t('clinicWorkOrders.fileNumberLabel')}:{' '}
                  <span className="font-semibold text-light-on-surface">
                    {workOrder.fileNumber}
                  </span>
                </div>
              )}
            </div>

            {/* Doctor */}
            <div className="min-w-0 flex flex-col gap-1 sm:border-l sm:border-hairline-border sm:pl-5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                <Stethoscope size={13} className="text-light-primary shrink-0" />
                <span>{t('clinicWorkOrders.doctorLabel')}</span>
              </div>
              <div className="font-display text-[15px] font-bold text-light-on-surface truncate">
                {workOrder.doctor?.name || '—'}
              </div>
              {workOrder.doctor?.clinicName && (
                <div className="text-[12px] text-light-on-surface-variant truncate">
                  {workOrder.doctor.clinicName}
                </div>
              )}
            </div>

            {/* Dental Lab */}
            <div className="min-w-0 flex flex-col gap-1 lg:border-l lg:border-hairline-border lg:pl-5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                <FlaskConical size={13} className="text-sky-500 shrink-0" />
                <span>{t('clinicWorkOrders.labLabel')}</span>
              </div>
              <div className="font-display text-[15px] font-bold text-light-on-surface truncate">
                {workOrder.lab?.tenantName || '—'}
              </div>
              {workOrder.lab?.branchName && (
                <div className="text-[12px] text-light-on-surface-variant truncate">
                  {workOrder.lab.branchName}
                </div>
              )}
            </div>

            {/* Quoted Amount (Clinic Admin only) */}
            {!isClinicDoctor && typeof workOrder.totalQuote === 'number' && (
              <div className="min-w-0 flex flex-col gap-1 sm:border-l sm:border-hairline-border sm:pl-5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                  {t('clinicWorkOrders.quoteLabel')}
                </div>
                <div className="font-mono text-[20px] font-bold text-stage-emerald-text tabular-nums leading-tight">
                  {formatCurrency(
                    workOrder.totalQuote,
                    workOrder.currency || 'MXN',
                    currencyLocale,
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Lower Split: Case Metadata & Clinical Specifications */}
        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Structured Order Metadata */}
          <div className="lg:col-span-5">
            <dl className="m-0 rounded-xl border border-hairline-border bg-light-surface divide-y divide-hairline-border px-4">
              <div className="py-3 flex flex-wrap items-center justify-between gap-2">
                <dt className="text-[11.5px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
                  {t('clinicWorkOrders.folioLabel')}
                </dt>
                <dd className="m-0 font-mono font-bold text-[13.5px] text-stage-blue-text">
                  {workOrder.folioNumber}
                </dd>
              </div>

              <div className="py-3 flex flex-wrap items-center justify-between gap-2">
                <dt className="text-[11.5px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
                  {t('clinicWorkOrders.columns.woSource')}
                </dt>
                <dd className="m-0">{renderSourceBadge()}</dd>
              </div>

              <div className="py-3 flex flex-wrap items-center justify-between gap-2">
                <dt className="text-[11.5px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
                  {t('clinicWorkOrders.prosthesisLabel')}
                </dt>
                <dd className="m-0 font-semibold text-[13.5px] text-light-on-surface text-right break-words">
                  {workOrder.prosthesisType?.name || '—'}
                </dd>
              </div>

              <div className="py-3 flex flex-wrap items-center justify-between gap-2">
                <dt className="text-[11.5px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
                  {t('clinicWorkOrders.colorLabel')}
                </dt>
                <dd className="m-0">
                  <StageBadge variant="blue" size="sm" mono>
                    {workOrder.color || '—'}
                  </StageBadge>
                </dd>
              </div>

              <div className="py-3 flex flex-wrap items-center justify-between gap-2">
                <dt className="text-[11.5px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
                  {t('clinicWorkOrders.deliveryDateLabel')}
                </dt>
                <dd className="m-0 font-mono font-semibold text-[13px] text-light-on-surface inline-flex items-center gap-1.5">
                  <Calendar size={13} className="text-light-primary shrink-0" />
                  <span>
                    {workOrder.deliveryDate ? formatDate(workOrder.deliveryDate) : '—'}
                  </span>
                </dd>
              </div>

              <div className="py-3 flex flex-wrap items-center justify-between gap-2">
                <dt className="text-[11.5px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
                  {t('clinicWorkOrders.createdAtLabel')}
                </dt>
                <dd className="m-0 font-mono font-medium text-[12.5px] text-light-on-surface-variant tabular-nums">
                  {formatDateTime(workOrder.createdAt)}
                </dd>
              </div>
            </dl>
          </div>

          {/* Right: Clinical Specification & Notes */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <div className="flex-1 rounded-xl border border-hairline-border bg-light-surface-container-low/50 p-4 sm:p-5">
              <div className="flex items-center gap-2 text-[11.5px] font-bold uppercase tracking-wider text-light-on-surface-variant pb-2.5 border-b border-hairline-border">
                <FileText size={14} className="text-light-primary shrink-0" />
                <span>{t('clinicWorkOrders.specificationLabel')}</span>
              </div>
              <div className="mt-3 text-[14px] leading-relaxed text-light-on-surface whitespace-pre-wrap break-words">
                {workOrder.specification || '—'}
              </div>
            </div>

            {workOrder.notes && (
              <div className="rounded-xl border border-hairline-border bg-light-surface-container-low/50 p-4 sm:p-5">
                <div className="flex items-center gap-2 text-[11.5px] font-bold uppercase tracking-wider text-light-on-surface-variant pb-2.5 border-b border-hairline-border">
                  <StickyNote size={14} className="text-stage-amber-text shrink-0" />
                  <span>{t('clinicWorkOrders.notesLabel')}</span>
                </div>
                <div className="mt-3 text-[13.5px] leading-relaxed text-light-on-surface whitespace-pre-wrap break-words">
                  {workOrder.notes}
                </div>
              </div>
            )}
          </div>
        </div>
      </BentoCard>

      {/* Production & Verification Processes (with per-step role action enforcement) */}
      <BentoCard padding="none" className="overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline-border flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <IconWell icon="precision_manufacturing" variant="violet" size="sm" />
            <h2 className="font-headline text-title-md font-bold text-light-on-surface m-0 truncate">
              {t('clinicWorkOrders.processListTitle')}
            </h2>
          </div>
          <StageBadge variant="blue" size="sm" mono>
            {sortedProcesses.length}
          </StageBadge>
        </div>

        {sortedProcesses.length === 0 ? (
          <div className="p-6 text-center text-[13.5px] text-light-on-surface-variant">
            {t('clinicWorkOrders.noProcessesDesc')}
          </div>
        ) : (
          <>
            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-slate-well border-b border-hairline-border">
                    <th className="px-5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicWorkOrders.columns.processName')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('clinicWorkOrders.assignedToLabel')}
                    </th>
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant whitespace-nowrap">
                      {t('clinicWorkOrders.columns.status')}
                    </th>
                    <th className="px-5 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right whitespace-nowrap">
                      {t('clinicWorkOrders.columns.actions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {sortedProcesses.map((proc, idx) => {
                    const isExt = proc.processType === 'EXTERNAL_VERIFICATION';
                    const assignee = isExt
                      ? proc.doctor?.name || workOrder.doctor?.name || '—'
                      : proc.technician?.name || '—';
                    const isMine = Boolean(proc.isAssignedToCurrentDoctor);
                    const canStart = Boolean(proc.canDoctorStart);
                    const canEnd = Boolean(proc.canDoctorEnd);

                    return (
                      <tr
                        key={proc.id}
                        className={
                          (canStart || canEnd)
                            ? 'bg-stage-amber-bg/20'
                            : 'hover:bg-slate-well/40 transition-colors'
                        }
                      >
                        <td className="px-5 py-3.5 align-middle">
                          <div className="flex items-start gap-2.5">
                            <span className="w-6 h-6 mt-0.5 rounded-full bg-stage-blue-bg border border-stage-blue-border text-stage-blue-text font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="font-bold text-[13.5px] text-light-on-surface">
                                {proc.processName}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <StageBadge
                                  variant={
                                    isExt
                                      ? 'amber'
                                      : proc.processType === 'INTERNAL_VERIFICATION' ||
                                        proc.isVerification
                                      ? 'violet'
                                      : 'blue'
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
                              {proc.externalNotes && (
                                <p className="text-[12px] text-light-on-surface-variant mt-1.5 mb-0">
                                  {proc.externalNotes}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-middle text-[13px] font-medium text-light-on-surface">
                          <div className="inline-flex items-center gap-1.5">
                            {isExt ? (
                              <Stethoscope size={13} className="text-stage-amber-text shrink-0" />
                            ) : (
                              <UserRound size={13} className="text-light-on-surface-variant shrink-0" />
                            )}
                            <span>{assignee}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                          <StageBadge
                            variant={PROC_STATUS_VARIANT[proc.status] || 'slate'}
                            size="sm"
                            showDot
                          >
                            {t(`enums.processStatus.${proc.status}`, proc.status)}
                          </StageBadge>
                        </td>
                        <td className="px-5 py-3.5 align-middle text-right whitespace-nowrap">
                          {isClinicDoctor ? (
                            canStart ? (
                              <button
                                type="button"
                                onClick={() => handleStartVerification(proc.id)}
                                disabled={actionBusy}
                                className="ui-btn-primary !min-h-[36px] !px-3.5 text-label-md inline-flex items-center gap-1.5"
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
                            ) : canEnd ? (
                              <button
                                type="button"
                                onClick={() => handleOpenCompleteModal(proc.id)}
                                disabled={actionBusy}
                                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-success text-white font-semibold text-label-md inline-flex items-center gap-1.5 hover:opacity-95 cursor-pointer disabled:opacity-50"
                              >
                                <CheckCircle2 size={14} />
                                <span>{t('clinicWorkOrders.endBtn')}</span>
                              </button>
                            ) : isMine && isExt && proc.externalCompletedAt ? (
                              <StageBadge
                                variant={proc.externalResult === 'FAILURE' ? 'rose' : 'emerald'}
                                size="sm"
                              >
                                {proc.externalResult === 'FAILURE'
                                  ? t('clinicWorkOrders.resultFailure')
                                  : t('clinicWorkOrders.resultSuccess')}
                              </StageBadge>
                            ) : isMine && isExt && proc.status === 'NOT_STARTED' ? (
                              <StageBadge variant="slate" size="sm">
                                {t('clinicWorkOrders.awaitingPriorSteps')}
                              </StageBadge>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-well border border-hairline-border text-[11.5px] font-medium text-light-on-surface-variant">
                                <Lock size={12} />
                                <span>{t('clinicWorkOrders.processAssignedToOther')}</span>
                              </span>
                            )
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-well border border-hairline-border text-[11.5px] font-medium text-light-on-surface-variant">
                              <Lock size={12} />
                              <span>{t('clinicWorkOrders.viewOnlyBadge')}</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Process Cards (< md) */}
            <div className="md:hidden p-3 space-y-2.5">
              {sortedProcesses.map((proc, idx) => {
                const isExt = proc.processType === 'EXTERNAL_VERIFICATION';
                const assignee = isExt
                  ? proc.doctor?.name || workOrder.doctor?.name || '—'
                  : proc.technician?.name || '—';
                const isMine = Boolean(proc.isAssignedToCurrentDoctor);
                const canStart = Boolean(proc.canDoctorStart);
                const canEnd = Boolean(proc.canDoctorEnd);

                return (
                  <div
                    key={`mobile-proc-${proc.id}`}
                    className={`p-3.5 rounded-xl border flex flex-col gap-2.5 ${
                      (canStart || canEnd)
                        ? 'border-stage-amber-border bg-stage-amber-bg/20'
                        : 'border-hairline-border bg-light-surface-container-low'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-stage-blue-bg border border-stage-blue-border text-stage-blue-text font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="font-bold text-[13.5px] text-light-on-surface truncate">
                          {proc.processName}
                        </span>
                      </div>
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
                          isExt
                            ? 'amber'
                            : proc.processType === 'INTERNAL_VERIFICATION' ||
                              proc.isVerification
                            ? 'violet'
                            : 'blue'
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
                            proc.externalResult === 'FAILURE' ? 'rose' : 'emerald'
                          }
                          size="sm"
                        >
                          {proc.externalResult === 'FAILURE'
                            ? t('clinicWorkOrders.badges.submittedFailure')
                            : t('clinicWorkOrders.badges.submittedSuccess')}
                        </StageBadge>
                      )}
                    </div>

                    {proc.externalNotes && (
                      <p className="text-[12px] text-light-on-surface-variant m-0">
                        {proc.externalNotes}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[12px] text-light-on-surface-variant pt-2 border-t border-hairline-border">
                      <span className="font-medium">
                        {t('clinicWorkOrders.assignedToLabel')}
                      </span>
                      <span className="font-semibold text-light-on-surface inline-flex items-center gap-1.5">
                        {isExt ? (
                          <Stethoscope size={12} className="text-stage-amber-text shrink-0" />
                        ) : (
                          <UserRound size={12} className="text-light-on-surface-variant shrink-0" />
                        )}
                        {assignee}
                      </span>
                    </div>

                    {isClinicDoctor && (
                      <div className="pt-2 border-t border-hairline-border">
                        {canStart ? (
                          <button
                            type="button"
                            onClick={() => handleStartVerification(proc.id)}
                            disabled={actionBusy}
                            className="ui-btn-primary w-full justify-center min-h-[42px]"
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
                        ) : canEnd ? (
                          <button
                            type="button"
                            onClick={() => handleOpenCompleteModal(proc.id)}
                            disabled={actionBusy}
                            className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-success text-white font-bold text-[13.5px] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 size={16} />
                            <span>{t('clinicWorkOrders.endBtn')}</span>
                          </button>
                        ) : isMine && isExt && proc.externalCompletedAt ? (
                          <StageBadge
                            variant={proc.externalResult === 'FAILURE' ? 'rose' : 'emerald'}
                            size="sm"
                          >
                            {proc.externalResult === 'FAILURE'
                              ? t('clinicWorkOrders.resultFailure')
                              : t('clinicWorkOrders.resultSuccess')}
                          </StageBadge>
                        ) : isMine && isExt && proc.status === 'NOT_STARTED' ? (
                          <StageBadge variant="slate" size="sm">
                            {t('clinicWorkOrders.awaitingPriorSteps')}
                          </StageBadge>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 text-[12px] text-light-on-surface-variant">
                            <Lock size={13} />
                            <span>{t('clinicWorkOrders.processAssignedToOther')}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </BentoCard>

      {/* Notes History */}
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
