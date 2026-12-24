import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { formatDateTime } from '../../core/utils/dateUtils';
import {
  workOrderService,
  LabAdminDashboardData,
  LabAdminVerificationAlertItem,
  LabAdminProductionTaskItem,
  WorkOrderListItem,
} from '../../services/workOrderService';
import {
  VerifyWorkOrderModal,
  ViewWorkOrderModal,
  EditWorkOrderModal,
  SendWhatsappModal,
  WhatsappTargetData,
  TechnicianActivityModal,
  InitiateRepetitionModal,
} from '../../components/lab';
import {
  AppIcon,
  BentoCard,
  EmptyState,
  IconWell,
  KpiStatCard,
  PageHeader,
  SegmentedTabs,
  StageBadge,
  STAGE_STYLES,
  type StageVariant,
} from '../../components/ui';

export const LabAdminDashboard: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const { socket } = useNotifications();

  const [data, setData] = useState<LabAdminDashboardData | null>(null);
  const [failedTotal, setFailedTotal] = useState<number>(0);
  const [cancelledTotal, setCancelledTotal] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeQueueTab, setActiveQueueTab] = useState<'production' | 'verification'>('production');
  const [actionLoadingProcessId, setActionLoadingProcessId] = useState<string | null>(null);

  // Modals state
  const [verifyModal, setVerifyModal] = useState<{
    open: boolean;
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
  } | null>(null);

  const [whatsappTarget, setWhatsappTarget] = useState<WhatsappTargetData | null>(null);
  const [selectedTechnicianId, setSelectedTechnicianId] = useState<string | null>(null);
  const [repetitionModal, setRepetitionModal] = useState<{
    workOrderId: string;
    technicianId?: string | null;
    scope?: 'WORK_ORDER' | 'TECHNICIAN_STEP';
  } | null>(null);
  const [detailModal, setDetailModal] = useState<{
    workOrderId: string;
    initialTab?: 'general' | 'processes' | 'reworks' | 'repetitions' | 'payments' | 'chat';
  } | null>(null);
  const [orderToEdit, setOrderToEdit] = useState<WorkOrderListItem | null>(null);

  const fetchDashboard = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const [dashRes, failedRes, cancelledRes] = await Promise.allSettled([
          workOrderService.getLabAdminDashboard(),
          workOrderService.getAll({ status: 'FAILED', page: 1, limit: 1 }),
          workOrderService.getAll({ status: 'CANCELLED', page: 1, limit: 1 }),
        ]);

        if (dashRes.status === 'fulfilled') {
          setData(dashRes.value);
        } else {
          throw dashRes.reason;
        }

        if (failedRes.status === 'fulfilled') {
          setFailedTotal(failedRes.value?.meta?.total ?? 0);
        }
        if (cancelledRes.status === 'fulfilled') {
          setCancelledTotal(cancelledRes.value?.meta?.total ?? 0);
        }
      } catch (err: any) {
        console.error('Failed to load admin dashboard:', err);
        if (!silent) {
          toast.error(err?.response?.data?.message || t('dashboard.labAdmin.loadFailed'));
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast, t],
  );

  useEffect(() => {
    fetchDashboard(false);
    const interval = setInterval(() => fetchDashboard(true), 30_000);
    return () => clearInterval(interval);
  }, [fetchDashboard]);

  // Real-time socket listener for instant dashboard KPI & queue sync
  useEffect(() => {
    if (!socket) return;
    const handleRealtimeDashboardSync = () => {
      fetchDashboard(true);
    };

    socket.on('work_order:updated', handleRealtimeDashboardSync);
    socket.on('work_order:created', handleRealtimeDashboardSync);
    socket.on('work_order:process_updated', handleRealtimeDashboardSync);

    return () => {
      socket.off('work_order:updated', handleRealtimeDashboardSync);
      socket.off('work_order:created', handleRealtimeDashboardSync);
      socket.off('work_order:process_updated', handleRealtimeDashboardSync);
    };
  }, [socket, fetchDashboard]);

  const technicianActivity = data?.technicianActivity || [];
  const repetitionWorkOrders = data?.repetitionWorkOrders || [];

  const handleStartVerification = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.startProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.verificationStarted'));
      fetchDashboard(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handleStartProductionProcess = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.startProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.processStarted'));
      fetchDashboard(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handlePauseProcess = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.pauseProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.processPaused'));
      fetchDashboard(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handleResumeProcess = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.resumeProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.processResumed'));
      fetchDashboard(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handleCompleteProductionProcess = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.completeProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.processCompleted'));
      fetchDashboard(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handleOpenVerifyModal = (item: LabAdminVerificationAlertItem) => {
    setVerifyModal({
      open: true,
      workOrderId: item.workOrderId,
      folioNumber: item.folioNumber,
      patient: item.patient || '',
      processId: item.processId,
      processName: item.processName,
      processType: item.processType,
      doctorName: item.doctorName || null,
      doctorType: item.doctorType || 'LOCAL',
      externalResult: item.externalResult || null,
      externalNotes: item.externalNotes || null,
      externalCompletedAt: item.externalCompletedAt || null,
    });
  };

  const handleOpenWhatsapp = (item: {
    folioNumber: string;
    patient?: string | null;
    doctorName?: string | null;
    doctorPhone?: string | null;
    boxNumber?: string | null;
    processName?: string | null;
    qrToken?: string | null;
  }) => {
    if (!item.doctorPhone) return;
    setWhatsappTarget({
      folioNumber: item.folioNumber,
      patient: item.patient,
      doctorName: item.doctorName,
      doctorPhone: item.doctorPhone,
      boxNumber: item.boxNumber,
      processName: item.processName,
      qrToken: item.qrToken,
    });
  };

  const firstName = user?.name ? user.name.split(' ')[0] : 'Admin';
  const currentHour = new Date().getHours();
  const greetingText =
    currentHour < 12
      ? t('dashboard.labAdmin.greetingMorning', { name: firstName })
      : currentHour < 18
      ? t('dashboard.labAdmin.greetingAfternoon', { name: firstName })
      : t('dashboard.labAdmin.greetingEvening', { name: firstName });

  if (loading && !data) {
    return (
      <div className="min-h-[320px] flex items-center justify-center gap-2.5 text-light-on-surface-variant font-body text-body-md">
        <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
        <span>{t('dashboard.labAdmin.loading')}</span>
      </div>
    );
  }

  const stats = data?.stats;
  const alerts = data?.pendingVerificationAlerts || [];
  const myProductionTasks = data?.myProductionTasks || [];
  const isDefaultAdmin = data?.isDefaultAdmin ?? true;
  const branchLabel =
    data?.branch?.code ||
    data?.branch?.name ||
    user?.availableBranches?.find((b) => b.id === user?.activeBranchId)?.code ||
    user?.availableBranches?.find((b) => b.id === user?.activeBranchId)?.name ||
    'LAB';

  // Cap Priority Tasks & Alerts cards to latest 3 per tab
  const displayedProductionTasks = myProductionTasks.slice(0, 3);
  const displayedVerificationAlerts = alerts.slice(0, 3);

  const renderStatusPill = (status: string) => {
    const variant: StageVariant =
      status === 'FAILED'
        ? 'rose'
        : status === 'IN_PROGRESS'
        ? 'blue'
        : status === 'PAUSED'
        ? 'amber'
        : 'slate';
    const label =
      status === 'FAILED'
        ? t('enums.processStatus.FAILED', 'Failed')
        : status === 'IN_PROGRESS'
        ? t('dashboard.labAdmin.statusInProgress')
        : status === 'PAUSED'
        ? t('dashboard.labAdmin.statusPaused')
        : t('dashboard.labAdmin.statusNotStarted');

    return (
      <StageBadge variant={variant} showDot bordered={false} size="sm" className="font-semibold">
        {label}
      </StageBadge>
    );
  };

  const stageSummaryItems: Array<{
    key: string;
    label: string;
    count: number;
    variant: StageVariant;
  }> = [
    {
      key: 'CREATED',
      label: t('enums.workOrderStatus.CREATED'),
      count: stats?.activeOrdersBreakdown?.created ?? 0,
      variant: 'blue',
    },
    {
      key: 'ASSIGNED',
      label: t('enums.workOrderStatus.ASSIGNED'),
      count: stats?.activeOrdersBreakdown?.assigned ?? 0,
      variant: 'blue',
    },
    {
      key: 'IN_PROGRESS',
      label: t('enums.workOrderStatus.IN_PROGRESS'),
      count: stats?.activeOrdersBreakdown?.inProduction ?? 0,
      variant: 'blue',
    },
    {
      key: 'INTERNAL_VERIFICATION',
      label: t('enums.workOrderStatus.INTERNAL_VERIFICATION'),
      count: stats?.pendingVerificationsBreakdown?.internal ?? 0,
      variant: 'amber',
    },
    {
      key: 'EXTERNAL_VERIFICATION',
      label: t('enums.workOrderStatus.EXTERNAL_VERIFICATION'),
      count: stats?.pendingVerificationsBreakdown?.external ?? 0,
      variant: 'violet',
    },
    {
      key: 'COMPLETED',
      label: t('enums.workOrderStatus.COMPLETED'),
      count: stats?.completedTodayBreakdown?.allTimeCompleted ?? 0,
      variant: 'emerald',
    },
    {
      key: 'FAILED',
      label: t('enums.workOrderStatus.FAILED'),
      count: failedTotal,
      variant: 'rose',
    },
    {
      key: 'CANCELLED',
      label: t('enums.workOrderStatus.CANCELLED'),
      count: cancelledTotal,
      variant: 'slate',
    },
  ];

  return (
    <div className="flex flex-col gap-4 w-full pb-4">
      {/* 1. Unified Command Header */}
      <PageHeader
        elevated
        title={greetingText}
        leadingIcon={<IconWell icon="biotech" variant="blue" size="lg" />}
        badge={{
          label: data?.branch
            ? t('dashboard.labAdmin.branchScoped')
            : t('dashboard.labAdmin.organizationScoped'),
          variant: 'blue',
          showDot: true,
        }}
        subtitle={`${t('dashboard.labAdmin.branchManagementConsole')} • ${branchLabel} • ${t(
          'dashboard.labAdmin.realtimeMonitoring',
        )}`}
        actions={
          <button
            type="button"
            onClick={() => navigate('/lab/work-orders')}
            className="ui-btn-primary"
          >
            <AppIcon name="assignment" size="md" />
            <span>{t('dashboard.labAdmin.workOrdersBtn')}</span>
          </button>
        }
        onRefresh={() => fetchDashboard(true)}
        refreshing={refreshing}
      />

      {/* 2. 4-Column KPI Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        <KpiStatCard
          label={t('dashboard.labAdmin.activeOrders')}
          value={stats?.activeOrders ?? 0}
          icon="monitoring"
          variant="blue"
          pill={{
            label: t('dashboard.labAdmin.inProduction', {
              count: stats?.activeOrdersBreakdown?.inProduction ?? 0,
            }),
            variant: 'blue',
          }}
          footerLeft={t('dashboard.labAdmin.assignedCount', {
            count: stats?.activeOrdersBreakdown?.assigned ?? 0,
          })}
          footerRight={t('dashboard.labAdmin.createdCount', {
            count: stats?.activeOrdersBreakdown?.created ?? 0,
          })}
        />

        <KpiStatCard
          label={t('dashboard.labAdmin.pendingVerifications')}
          value={stats?.pendingVerifications ?? 0}
          icon="verified_user"
          variant="violet"
          pill={{
            label: t('dashboard.labAdmin.actionRequiredBadge'),
            variant: 'rose',
          }}
          footerLeft={t('dashboard.labAdmin.internalCount', {
            count: stats?.pendingVerificationsBreakdown?.internal ?? 0,
          })}
          footerRight={t('dashboard.labAdmin.externalCount', {
            count: stats?.pendingVerificationsBreakdown?.external ?? 0,
          })}
        />

        <KpiStatCard
          label={t('dashboard.labAdmin.pendingTechSteps')}
          value={stats?.pendingTechSteps ?? 0}
          icon="schedule"
          variant="amber"
          pill={{
            label: t('dashboard.labAdmin.readyQueueBadge'),
            variant: 'amber',
          }}
          footerLeft={t('dashboard.labAdmin.assignedCount', {
            count: stats?.pendingTechStepsBreakdown?.assigned ?? 0,
          })}
          footerRight={t('dashboard.labAdmin.unassignedCount', {
            count: stats?.pendingTechStepsBreakdown?.unassigned ?? 0,
          })}
        />

        <KpiStatCard
          label={t('dashboard.labAdmin.completedToday')}
          value={stats?.completedToday ?? 0}
          icon="fact_check"
          variant="emerald"
          pill={{
            label: t('dashboard.labAdmin.allTimeCount', {
              count: stats?.completedTodayBreakdown?.allTimeCompleted ?? 0,
            }),
            variant: 'emerald',
          }}
          footerLeft={t('dashboard.labAdmin.techStepsToday', {
            count: stats?.completedTodayBreakdown?.techStepsCompletedToday ?? 0,
          })}
          footerRight={t('dashboard.labAdmin.completedLabel')}
        />
      </section>

      {/* 3. Priority Tasks & Alerts */}
      <BentoCard padding="md" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <IconWell icon="build" variant="violet" size="md" />
            <div className="min-w-0">
              <h2 className="font-headline text-headline-md text-light-on-surface leading-tight">
                {t('dashboard.labAdmin.priorityTasksTitle')}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                {t('dashboard.labAdmin.priorityTasksSubtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate(`/lab/tasks?tab=${activeQueueTab}`)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-md border border-stage-blue-border bg-stage-blue-bg text-stage-blue-text font-label text-label-md font-semibold hover:opacity-90 transition-opacity self-start sm:self-auto shrink-0"
          >
            <span>{t('dashboard.labAdmin.viewAllTasks')}</span>
            <AppIcon name="arrow_forward" size="sm" />
          </button>
        </div>

        <SegmentedTabs<'production' | 'verification'>
          ariaLabel={t('dashboard.labAdmin.priorityTasksTitle')}
          value={activeQueueTab}
          onChange={(tab) => setActiveQueueTab(tab)}
          items={[
            {
              key: 'production',
              label: t('dashboard.labAdmin.productionTasksTab'),
              icon: 'assignment',
              count: myProductionTasks.length,
              countVariant: 'blue',
            },
            {
              key: 'verification',
              label: t('dashboard.labAdmin.verificationTasksTab'),
              icon: 'verified_user',
              count: alerts.length,
              countVariant: 'violet',
            },
          ]}
        />

        {/* Tab 1: Production Tasks (Max 3) */}
        {activeQueueTab === 'production' &&
          (displayedProductionTasks.length === 0 ? (
            <EmptyState
              icon="inbox"
              title={t('dashboard.labAdmin.noProductionTasks')}
              description={t('dashboard.labAdmin.noProductionTasksDesc')}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayedProductionTasks.map((task: LabAdminProductionTaskItem) => {
                const isBusy = actionLoadingProcessId === task.processId;

                return (
                  <article
                    key={task.processId}
                    className="rounded-lg border border-hairline-border bg-light-surface p-4 flex flex-col gap-3 shadow-bento"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StageBadge variant="blue" mono bordered={false} size="sm" className="font-semibold">
                          {task.folioNumber}
                        </StageBadge>
                        {renderStatusPill(task.status)}
                      </div>

                      {(task.repetitionActive || task.reworkActive) && (
                        <StageBadge
                          variant={task.repetitionActive ? 'violet' : 'rose'}
                          bordered={false}
                          size="sm"
                          className="font-semibold"
                        >
                          {task.repetitionActive
                            ? t('repetition.activeBadge')
                            : t('rework.activeBadge')}
                        </StageBadge>
                      )}
                    </div>

                    <div className="min-w-0">
                      <h3 className="font-headline text-title-md text-light-on-surface truncate">
                        {task.patient || '—'}
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant flex items-center gap-1.5 mt-0.5 truncate">
                        <AppIcon name="stethoscope" size="xs" />
                        <span>
                          {t('dashboard.labAdmin.doctor')}:{' '}
                          <strong className="text-light-on-surface font-medium">
                            {task.doctorName || '—'}
                          </strong>
                        </span>
                      </p>
                    </div>

                    <div className="rounded-md bg-slate-well border border-hairline-border px-3 py-2.5">
                      <div className="font-label text-[10px] font-semibold uppercase tracking-wider text-stage-blue-text">
                        {t('dashboard.labAdmin.assignedProcessLabel')}:
                      </div>
                      <div className="font-label text-label-md font-semibold text-light-on-surface mt-0.5 leading-snug">
                        {task.processName} (#{task.sequence})
                      </div>
                    </div>

                    <div className="mt-auto pt-1 flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setDetailModal({ workOrderId: task.workOrderId })}
                          className="ui-btn-secondary !min-h-[36px] !px-2.5 !py-1.5 text-label-md"
                        >
                          <AppIcon name="visibility" size="sm" />
                          <span>{t('dashboard.labAdmin.viewWO')}</span>
                        </button>

                        {task.doctorPhone && (
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenWhatsapp({
                                folioNumber: task.folioNumber,
                                patient: task.patient,
                                doctorName: task.doctorName,
                                doctorPhone: task.doctorPhone,
                                boxNumber: task.boxNumber,
                                processName: task.processName,
                                qrToken: task.qrToken,
                              })
                            }
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-md border border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text font-label text-label-md font-semibold hover:opacity-90"
                          >
                            <AppIcon name="chat" size="sm" />
                            <span>{t('dashboard.labAdmin.whatsappBtn')}</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {task.status === 'NOT_STARTED' && (
                          <button
                            type="button"
                            disabled={!task.isReadyToStart || isBusy}
                            onClick={() =>
                              handleStartProductionProcess(task.workOrderId, task.processId)
                            }
                            className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md font-label text-label-md font-semibold transition-all ${
                              task.isReadyToStart
                                ? 'bg-light-primary text-light-on-primary shadow-bento hover:opacity-95'
                                : 'bg-slate-well border border-hairline-border text-light-on-surface-variant cursor-not-allowed opacity-70'
                            }`}
                          >
                            <AppIcon name={task.isReadyToStart ? 'play_arrow' : 'lock'} size="sm" />
                            <span>
                              {task.isReadyToStart
                                ? t('dashboard.labAdmin.startProcess')
                                : t('dashboard.labAdmin.waitingPriorStep')}
                            </span>
                          </button>
                        )}

                        {task.status === 'IN_PROGRESS' && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handlePauseProcess(task.workOrderId, task.processId)}
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-md border border-stage-amber-border bg-stage-amber-bg text-stage-amber-text font-label text-label-md font-semibold hover:opacity-90"
                            >
                              <AppIcon name="pause" size="sm" />
                              <span>{t('dashboard.labAdmin.pauseProcessBtn')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleCompleteProductionProcess(task.workOrderId, task.processId)
                              }
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md bg-success text-white font-label text-label-md font-semibold shadow-bento hover:opacity-95"
                            >
                              <AppIcon name="check_circle" size="sm" />
                              <span>{t('dashboard.labAdmin.endProcessBtn')}</span>
                            </button>
                          </>
                        )}

                        {task.status === 'PAUSED' && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleResumeProcess(task.workOrderId, task.processId)}
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md bg-light-primary text-light-on-primary font-label text-label-md font-semibold shadow-bento hover:opacity-95"
                            >
                              <AppIcon name="play_arrow" size="sm" />
                              <span>{t('dashboard.labAdmin.resumeProcessBtn')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleCompleteProductionProcess(task.workOrderId, task.processId)
                              }
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md bg-success text-white font-label text-label-md font-semibold shadow-bento hover:opacity-95"
                            >
                              <AppIcon name="check_circle" size="sm" />
                              <span>{t('dashboard.labAdmin.endProcessBtn')}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ))}

        {/* Tab 2: Verification Alerts (Max 3) */}
        {activeQueueTab === 'verification' &&
          (displayedVerificationAlerts.length === 0 ? (
            <EmptyState
              icon="verified_user"
              title={t('dashboard.labAdmin.noVerificationAlerts')}
              description={t('dashboard.labAdmin.noVerificationAlertsDesc')}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayedVerificationAlerts.map((alertItem: LabAdminVerificationAlertItem) => {
                const isBusy = actionLoadingProcessId === alertItem.processId;
                const isExternal = alertItem.processType === 'EXTERNAL_VERIFICATION';
                const isAutoStartedLocalExternal =
                  isExternal && alertItem.doctorType === 'LOCAL' && isDefaultAdmin;
                const isIntegratedExternal =
                  isExternal && alertItem.doctorType === 'INTEGRATED';
                const isAwaitingExternalDoctor = Boolean(
                  alertItem.awaitingExternalDoctor ??
                    (isIntegratedExternal && !alertItem.externalCompletedAt),
                );
                const hasDoctorCompletedExternal =
                  isIntegratedExternal && Boolean(alertItem.externalCompletedAt);

                return (
                  <article
                    key={alertItem.processId}
                    className="rounded-lg border border-hairline-border bg-light-surface p-4 flex flex-col gap-3 shadow-bento"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StageBadge variant="blue" mono bordered={false} size="sm" className="font-semibold">
                          {alertItem.folioNumber}
                        </StageBadge>
                        {renderStatusPill(alertItem.status)}
                      </div>

                      <StageBadge
                        variant={isExternal ? 'amber' : 'violet'}
                        bordered={false}
                        size="sm"
                        className="font-semibold"
                      >
                        {isExternal
                          ? t('dashboard.labAdmin.externalVerification')
                          : t('dashboard.labAdmin.internalVerification')}
                      </StageBadge>
                    </div>

                    <div className="min-w-0">
                      <h3 className="font-headline text-title-md text-light-on-surface truncate">
                        {alertItem.patient || '—'}
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant flex items-center gap-1.5 mt-0.5 truncate">
                        <AppIcon name="stethoscope" size="xs" />
                        <span>
                          {t('dashboard.labAdmin.doctor')}:{' '}
                          <strong className="text-light-on-surface font-medium">
                            {alertItem.doctorName || '—'}
                          </strong>
                        </span>
                      </p>
                    </div>

                    <div className="rounded-md bg-slate-well border border-hairline-border px-3 py-2.5">
                      <div className="font-label text-[10px] font-semibold uppercase tracking-wider text-stage-violet-text">
                        {t('dashboard.labAdmin.verificationStageLabel')}:
                      </div>
                      <div className="font-label text-label-md font-semibold text-light-on-surface mt-0.5 leading-snug">
                        {alertItem.processName}
                        {alertItem.sequence ? ` (#${alertItem.sequence})` : ''}
                        {alertItem.boxNumber ? ` • #${alertItem.boxNumber}` : ''}
                      </div>
                      {isAutoStartedLocalExternal && (
                        <div className="mt-1 font-label text-label-sm font-semibold text-stage-emerald-text">
                          {t('dashboard.labAdmin.autoStartedNotice')}
                        </div>
                      )}
                      {isAwaitingExternalDoctor && (
                        <div className="mt-1.5">
                          <StageBadge variant="amber" size="sm">
                            {t('labDashboard.awaitingExternalDoctor')}
                          </StageBadge>
                        </div>
                      )}
                      {hasDoctorCompletedExternal && (
                        <div className="mt-1.5 flex flex-col gap-1">
                          <div>
                            <StageBadge
                              variant={
                                alertItem.externalResult === 'FAILURE'
                                  ? 'rose'
                                  : 'emerald'
                              }
                              size="sm"
                            >
                              {alertItem.externalResult === 'FAILURE'
                                ? t('labDashboard.doctorVerifiedFailure')
                                : t('labDashboard.doctorVerifiedSuccess')}
                            </StageBadge>
                          </div>
                          {alertItem.externalNotes && (
                            <p className="font-body text-label-sm text-light-on-surface-variant line-clamp-2 m-0">
                              {alertItem.externalNotes}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-auto pt-1 flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setDetailModal({ workOrderId: alertItem.workOrderId })}
                          className="ui-btn-secondary !min-h-[36px] !px-2.5 !py-1.5 text-label-md"
                        >
                          <AppIcon name="visibility" size="sm" />
                          <span>{t('dashboard.labAdmin.viewWO')}</span>
                        </button>

                        {alertItem.doctorPhone && (
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenWhatsapp({
                                folioNumber: alertItem.folioNumber,
                                patient: alertItem.patient,
                                doctorName: alertItem.doctorName,
                                doctorPhone: alertItem.doctorPhone,
                                boxNumber: alertItem.boxNumber,
                                processName: alertItem.processName,
                                qrToken: alertItem.qrToken,
                              })
                            }
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-md border border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text font-label text-label-md font-semibold hover:opacity-90"
                          >
                            <AppIcon name="chat" size="sm" />
                            <span>{t('dashboard.labAdmin.whatsappBtn')}</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {hasDoctorCompletedExternal ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleOpenVerifyModal(alertItem)}
                            className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md font-label text-label-md font-semibold shadow-bento hover:opacity-95 ${
                              alertItem.externalResult === 'FAILURE'
                                ? 'bg-stage-rose-text text-white'
                                : 'bg-success text-white'
                            }`}
                          >
                            <AppIcon name="fact_check" size="sm" />
                            <span>{t('labDashboard.reviewResultBtn')}</span>
                          </button>
                        ) : isAwaitingExternalDoctor ? null : (
                          <>
                            {alertItem.status === 'NOT_STARTED' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleStartVerification(alertItem.workOrderId, alertItem.processId)
                                }
                                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md bg-light-secondary text-light-on-secondary font-label text-label-md font-semibold shadow-bento hover:opacity-95"
                              >
                                <AppIcon name="play_arrow" size="sm" />
                                <span>{t('dashboard.labAdmin.startVerification')}</span>
                              </button>
                            )}

                            {alertItem.status === 'IN_PROGRESS' && (
                              <>
                                {!isAutoStartedLocalExternal && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handlePauseProcess(alertItem.workOrderId, alertItem.processId)
                                    }
                                    className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-md border border-stage-amber-border bg-stage-amber-bg text-stage-amber-text font-label text-label-md font-semibold hover:opacity-90"
                                  >
                                    <AppIcon name="pause" size="sm" />
                                    <span>{t('dashboard.labAdmin.pauseProcessBtn')}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleOpenVerifyModal(alertItem)}
                                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md bg-success text-white font-label text-label-md font-semibold shadow-bento hover:opacity-95"
                                >
                                  <AppIcon name="check_circle" size="sm" />
                                  <span>{t('dashboard.labAdmin.endProcessBtn')}</span>
                                </button>
                              </>
                            )}

                            {alertItem.status === 'PAUSED' && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handleResumeProcess(alertItem.workOrderId, alertItem.processId)
                                  }
                                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md bg-light-primary text-light-on-primary font-label text-label-md font-semibold shadow-bento hover:opacity-95"
                                >
                                  <AppIcon name="play_arrow" size="sm" />
                                  <span>{t('dashboard.labAdmin.resumeProcessBtn')}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleOpenVerifyModal(alertItem)}
                                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md bg-success text-white font-label text-label-md font-semibold shadow-bento hover:opacity-95"
                                >
                                  <AppIcon name="check_circle" size="sm" />
                                  <span>{t('dashboard.labAdmin.endProcessBtn')}</span>
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ))}
      </BentoCard>

      {/* 4. 7/5 Split: Technician Activity & Repetition Work Orders */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Technician Activity & Involvement (7 cols) */}
        <BentoCard padding="none" className="lg:col-span-7 flex flex-col overflow-hidden">
          <div className="px-5 pt-5 pb-4 flex flex-wrap items-center justify-between gap-2 border-b border-hairline-border">
            <div className="flex items-center gap-2.5 min-w-0">
              <IconWell icon="engineering" variant="blue" size="md" />
              <h2 className="font-headline text-headline-md text-light-on-surface truncate">
                {t('dashboard.labAdmin.techActivityTitle')}
              </h2>
            </div>

            <StageBadge variant="blue" bordered={false} size="md">
              {t('dashboard.labAdmin.realtimeMonitoring')}
            </StageBadge>
          </div>

          {technicianActivity.length === 0 ? (
            <div className="p-4 flex-1 flex items-center justify-center">
              <EmptyState
                icon="engineering"
                title={t('dashboard.labAdmin.noTechniciansFound')}
              />
            </div>
          ) : (
            <>
              {/* Desktop Table with Vertical Scroll */}
              <div className="hidden md:block max-h-[380px] overflow-x-auto overflow-y-auto bento-thin-scroll">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-10 bg-bento-input">
                    <tr className="border-b border-hairline-border">
                      <th className="py-3 px-5 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                        {t('dashboard.labAdmin.colTechnician')}
                      </th>
                      <th className="py-3 px-3 text-center font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                        {t('dashboard.labAdmin.colCompleted')}
                      </th>
                      <th className="py-3 px-3 text-center font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                        {t('dashboard.labAdmin.colReworks')}
                      </th>
                      <th className="py-3 px-5 text-center font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                        {t('dashboard.labAdmin.colRepetitions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border font-body text-body-md">
                    {technicianActivity.map((row) => (
                      <tr
                        key={row.technicianId}
                        onClick={() => setSelectedTechnicianId(row.technicianId)}
                        title={t('dashboard.labAdmin.viewTechnicianActivityTooltip')}
                        className="cursor-pointer hover:bg-slate-well/60 transition-colors"
                      >
                        <td className="py-3.5 px-5 font-medium text-light-on-surface">
                          {row.name}
                        </td>
                        <td className="py-3.5 px-3 text-center font-semibold text-light-on-surface tabular-nums">
                          {row.allTimeCompleted}
                        </td>
                        <td className="py-3.5 px-3 text-center">
                          <span
                            className={`inline-flex items-center justify-center min-w-[26px] px-2 py-0.5 rounded-full font-mono text-label-sm font-semibold tabular-nums ${
                              row.reworksCount > 0
                                ? 'bg-stage-rose-bg text-stage-rose-text'
                                : 'bg-slate-well text-light-on-surface-variant'
                            }`}
                          >
                            {row.reworksCount}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-center">
                          <span
                            className={`inline-flex items-center justify-center min-w-[26px] px-2 py-0.5 rounded-full font-mono text-label-sm font-semibold tabular-nums ${
                              row.repetitionsCount > 0
                                ? 'bg-stage-violet-bg text-stage-violet-text'
                                : 'bg-slate-well text-light-on-surface-variant'
                            }`}
                          >
                            {row.repetitionsCount}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards (< md) with Vertical Scroll */}
              <div className="md:hidden divide-y divide-hairline-border max-h-[380px] overflow-y-auto bento-thin-scroll">
                {technicianActivity.map((row) => (
                  <button
                    key={'mob-' + row.technicianId}
                    type="button"
                    onClick={() => setSelectedTechnicianId(row.technicianId)}
                    className="w-full text-left p-4 space-y-2 hover:bg-slate-well/50 transition-colors"
                  >
                    <div className="font-headline text-title-md text-light-on-surface">
                      {row.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-body-sm">
                      <StageBadge variant="slate" mono size="sm">
                        {t('dashboard.labAdmin.colCompleted')}: {row.allTimeCompleted}
                      </StageBadge>
                      <StageBadge
                        variant={row.reworksCount > 0 ? 'rose' : 'slate'}
                        bordered={false}
                        mono
                        size="sm"
                      >
                        {t('dashboard.labAdmin.colReworks')}: {row.reworksCount}
                      </StageBadge>
                      <StageBadge
                        variant={row.repetitionsCount > 0 ? 'violet' : 'slate'}
                        bordered={false}
                        mono
                        size="sm"
                      >
                        {t('dashboard.labAdmin.colRepetitions')}: {row.repetitionsCount}
                      </StageBadge>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </BentoCard>

        {/* Right: Repetition Work Orders (5 cols) */}
        <BentoCard padding="none" className="lg:col-span-5 flex flex-col overflow-hidden">
          <div className="px-5 pt-5 pb-4 flex items-center gap-2.5 border-b border-hairline-border">
            <IconWell icon="history" variant="rose" size="md" />
            <h2 className="font-headline text-headline-md text-light-on-surface truncate">
              {t('dashboard.labAdmin.repetitionOrdersTitle')}
            </h2>
            <StageBadge variant="rose" bordered={false} mono size="sm" className="font-semibold">
              {repetitionWorkOrders.length}
            </StageBadge>
          </div>

          {repetitionWorkOrders.length === 0 ? (
            <div className="p-4 flex-1 flex items-center justify-center">
              <EmptyState
                icon="history"
                title={t('dashboard.labAdmin.noRepetitionsTitle')}
                description={t('dashboard.labAdmin.noRepetitionsDesc')}
              />
            </div>
          ) : (
            <div className="p-4 space-y-3 max-h-[380px] overflow-y-auto bento-thin-scroll">
              {repetitionWorkOrders.map((rep) => (
                <article
                  key={rep.id}
                  className="rounded-md border border-stage-rose-border bg-stage-rose-bg p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-mono-md font-semibold text-stage-rose-text shrink-0">
                        {rep.folioNumber}
                      </span>
                      <span className="font-headline text-title-md text-light-on-surface truncate">
                        {rep.patient || '—'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <StageBadge variant="violet" bordered={false} size="sm" className="font-semibold">
                        {t('dashboard.labAdmin.repetitionCycleBadge', {
                          count: rep.cycleNumber,
                        })}
                      </StageBadge>
                      {rep.repetitionScope === 'TECHNICIAN_STEP' && (
                        <StageBadge variant="blue" bordered={false} size="sm" className="font-semibold">
                          {t('repetition.scopeLabels.TECHNICIAN_STEP')}
                        </StageBadge>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setDetailModal({ workOrderId: rep.workOrderId, initialTab: 'reworks' })
                        }
                        title={t('dashboard.labAdmin.viewWO')}
                        aria-label={t('dashboard.labAdmin.viewWO')}
                        className="w-8 h-8 rounded-full bg-light-surface border border-hairline-border text-light-primary hover:bg-light-primary-container flex items-center justify-center transition-colors"
                      >
                        <AppIcon name="visibility" size="sm" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 font-body text-body-sm text-light-on-surface-variant">
                    <span>
                      {t('dashboard.labAdmin.triggeredBy')}:{' '}
                      <strong className="text-light-on-surface">
                        {rep.triggeredByName || '—'}
                      </strong>
                    </span>
                    <span className="tabular-nums">
                      {t('dashboard.labAdmin.triggeredAt')}:{' '}
                      <strong className="text-light-on-surface">
                        {rep.triggeredAt ? formatDateTime(rep.triggeredAt) : '—'}
                      </strong>
                    </span>
                  </div>

                  {rep.responsibleTechnicianName && (
                    <div className="font-body text-body-sm text-light-on-surface-variant">
                      {t('dashboard.labAdmin.responsibleTechLabel')}:{' '}
                      <strong className="text-stage-violet-text">
                        {rep.responsibleTechnicianName}
                      </strong>
                    </div>
                  )}

                  <div className="rounded-sm bg-light-surface border border-stage-rose-border px-3 py-2 font-body text-body-sm text-light-on-surface-variant">
                    {t('dashboard.labAdmin.stageLabel')}:{' '}
                    <strong className="text-light-on-surface">{rep.triggeringStage}</strong> •{' '}
                    {t('dashboard.labAdmin.resetStepsLabel')}:{' '}
                    <strong className="text-light-on-surface">
                      {rep.resetSteps?.length
                        ? rep.resetSteps.map((s) => s.processName).join(', ')
                        : rep.step1ProcessName || '—'}
                    </strong>
                  </div>
                </article>
              ))}
            </div>
          )}
        </BentoCard>
      </section>

      {/* 5. 8-Column Work Order Status Summary */}
      <BentoCard padding="md" className="space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5">
            <IconWell icon="assignment" variant="blue" size="md" />
            <h2 className="font-headline text-headline-md text-light-on-surface">
              {t('dashboard.labAdmin.statusSummaryTitle')}
            </h2>
          </div>

          <StageBadge variant="blue" bordered={false} mono size="md">
            {t('dashboard.labAdmin.stagesCountPill', { count: 8 })}
          </StageBadge>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {stageSummaryItems.map((stage) => {
            const tokens = STAGE_STYLES[stage.variant];
            return (
              <button
                key={stage.key}
                type="button"
                onClick={() => navigate(`/lab/work-orders?status=${stage.key}`)}
                className={`rounded-md border ${tokens.border} ${tokens.bg} px-2.5 py-4 text-center space-y-1 hover:opacity-90 transition-opacity`}
              >
                <div className={`font-headline text-headline-md ${tokens.text} tabular-nums`}>
                  {stage.count}
                </div>
                <div className="font-label text-[11px] font-semibold text-light-on-surface-variant uppercase leading-tight break-words">
                  {stage.label}
                </div>
              </button>
            );
          })}
        </div>
      </BentoCard>

      {/* ─── MODALS ─────────────────────────────────────────────────────── */}
      {verifyModal?.open && (
        <VerifyWorkOrderModal
          isOpen={verifyModal.open}
          onClose={() => setVerifyModal(null)}
          workOrderId={verifyModal.workOrderId}
          folioNumber={verifyModal.folioNumber}
          patient={verifyModal.patient}
          processId={verifyModal.processId}
          processName={verifyModal.processName}
          processType={verifyModal.processType}
          doctorName={verifyModal.doctorName}
          doctorType={verifyModal.doctorType}
          externalResult={verifyModal.externalResult}
          externalNotes={verifyModal.externalNotes}
          externalCompletedAt={verifyModal.externalCompletedAt}
          onComplete={() => {
            setVerifyModal(null);
            fetchDashboard(true);
          }}
        />
      )}

      <SendWhatsappModal
        isOpen={Boolean(whatsappTarget)}
        onClose={() => setWhatsappTarget(null)}
        target={whatsappTarget}
      />

      <TechnicianActivityModal
        isOpen={Boolean(selectedTechnicianId)}
        onClose={() => setSelectedTechnicianId(null)}
        technicianId={selectedTechnicianId}
        onViewWorkOrder={(woId) => {
          setSelectedTechnicianId(null);
          setDetailModal({ workOrderId: woId });
        }}
        onInitiateRepetition={(woId, techId) => {
          setSelectedTechnicianId(null);
          setRepetitionModal({ workOrderId: woId, technicianId: techId, scope: 'TECHNICIAN_STEP' });
        }}
      />

      <InitiateRepetitionModal
        isOpen={Boolean(repetitionModal)}
        onClose={() => setRepetitionModal(null)}
        workOrderId={repetitionModal?.workOrderId || null}
        initialTechnicianId={repetitionModal?.technicianId || null}
        initialScope={repetitionModal?.scope || 'WORK_ORDER'}
        onSuccess={() => {
          setRepetitionModal(null);
          fetchDashboard(true);
        }}
      />

      {detailModal && (
        <ViewWorkOrderModal
          workOrderId={detailModal.workOrderId}
          initialTab={detailModal.initialTab}
          isOpen={Boolean(detailModal)}
          onClose={() => setDetailModal(null)}
          onOrderUpdated={() => fetchDashboard(true)}
          onNavigateToEdit={(wo) => {
            setDetailModal(null);
            setOrderToEdit(wo);
          }}
        />
      )}

      {orderToEdit && (
        <EditWorkOrderModal
          workOrder={orderToEdit}
          isOpen={Boolean(orderToEdit)}
          onClose={() => setOrderToEdit(null)}
          onSuccess={() => {
            setOrderToEdit(null);
            fetchDashboard(true);
          }}
        />
      )}
    </div>
  );
};
