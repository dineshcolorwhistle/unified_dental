import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { formatDate } from '../../core/utils/dateUtils';
import { workOrderService, TechnicianDashboardData } from '../../services/workOrderService';
import { TechnicianWorkOrderDetailModal } from '../../components/lab/TechnicianWorkOrderDetailModal';
import { Pagination } from '../../components/common/Pagination';
import {
  AppIcon,
  BentoCard,
  EmptyState,
  IconWell,
  KpiStatCard,
  PageHeader,
  StageBadge,
  type StageVariant,
} from '../../components/ui';

export const TechnicianDashboardPage: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const { socket } = useNotifications();
  const navigate = useNavigate();

  const [dashboardData, setDashboardData] = useState<TechnicianDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<string | null>(null);
  const [actionLoadingProcessId, setActionLoadingProcessId] = useState<string | null>(null);

  // Rule 11 Pagination for queue
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const fetchDashboard = useCallback(
    async (silent = false) => {
      try {
        if (!silent) setLoading(true);
        else setRefreshing(true);
        const data = await workOrderService.getTechnicianDashboard();
        setDashboardData(data);
      } catch (err: any) {
        console.error('Failed to load technician dashboard:', err);
        if (!silent) {
          toast.error(
            err?.response?.data?.message ||
              t('technician.errors.dashboardFailed'),
          );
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
  }, [fetchDashboard]);

  // Real-time synchronization for instant Work Order & process updates
  useEffect(() => {
    if (!socket) return;

    const handleRealtimeSync = () => {
      fetchDashboard(true);
    };

    socket.on('work_order:created', handleRealtimeSync);
    socket.on('work_order:assigned', handleRealtimeSync);
    socket.on('work_order:unassigned', handleRealtimeSync);
    socket.on('work_order:updated', handleRealtimeSync);
    socket.on('work_order:process_updated', handleRealtimeSync);
    socket.on('process:status_changed', handleRealtimeSync);
    socket.on('notification:new', handleRealtimeSync);

    const pollTimer = setInterval(() => {
      fetchDashboard(true);
    }, 30000);

    return () => {
      socket.off('work_order:created', handleRealtimeSync);
      socket.off('work_order:assigned', handleRealtimeSync);
      socket.off('work_order:unassigned', handleRealtimeSync);
      socket.off('work_order:updated', handleRealtimeSync);
      socket.off('work_order:process_updated', handleRealtimeSync);
      socket.off('process:status_changed', handleRealtimeSync);
      socket.off('notification:new', handleRealtimeSync);
      clearInterval(pollTimer);
    };
  }, [socket, fetchDashboard]);

  const handleProcessAction = async (
    action: 'start' | 'pause' | 'resume' | 'complete',
    workOrderId: string,
    processId: string,
  ) => {
    setActionLoadingProcessId(processId);
    try {
      if (action === 'start') {
        await workOrderService.startProcess(workOrderId, processId);
        toast.success(t('technician.alerts.processStarted'));
      } else if (action === 'pause') {
        await workOrderService.pauseProcess(workOrderId, processId);
        toast.success(t('technician.alerts.processPaused'));
      } else if (action === 'resume') {
        await workOrderService.resumeProcess(workOrderId, processId);
        toast.success(t('technician.alerts.processResumed'));
      } else {
        await workOrderService.completeProcess(workOrderId, processId);
        toast.success(t('technician.alerts.processCompleted'));
      }
      await fetchDashboard(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('technician.errors.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const firstName = user?.name ? user.name.split(' ')[0] : 'Technician';

  const activeQueue = useMemo(
    () =>
      (dashboardData?.queue || []).filter(
        (item) =>
          item.currentStepStatus !== 'COMPLETED' &&
          item.workOrderStatus !== 'COMPLETED' &&
          item.workOrderStatus !== 'CANCELLED',
      ),
    [dashboardData?.queue],
  );

  const totalPages = Math.max(1, Math.ceil(activeQueue.length / pageSize));
  const paginatedQueue = useMemo(() => {
    const start = (page - 1) * pageSize;
    return activeQueue.slice(start, start + pageSize);
  }, [activeQueue, page, pageSize]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const workflowRules: Array<{
    icon: string;
    variant: StageVariant;
    title: string;
    desc: string;
  }> = [
    {
      icon: 'format_list_numbered',
      variant: 'blue',
      title: t('technician.rules.strictSequencingTitle'),
      desc: t('technician.rules.strictSequencingDesc'),
    },
    {
      icon: 'swap_horiz',
      variant: 'emerald',
      title: t('technician.rules.autoHandoffTitle'),
      desc: t('technician.rules.autoHandoffDesc'),
    },
    {
      icon: 'timer',
      variant: 'amber',
      title: t('technician.rules.pauseAuditingTitle'),
      desc: t('technician.rules.pauseAuditingDesc'),
    },
    {
      icon: 'verified_user',
      variant: 'violet',
      title: t('technician.rules.qualityVerificationTitle'),
      desc: t('technician.rules.qualityVerificationDesc'),
    },
  ];

  return (
    <div className="flex flex-col gap-4 w-full pb-4">
      <PageHeader
        elevated
        title={t('technician.dashboard.greeting', { name: firstName })}
        subtitle={t('technician.dashboard.subtitle')}
        leadingIcon={<IconWell icon="engineering" variant="blue" size="lg" />}
        badge={{
          label: t('technician.dashboard.workbenchBadge'),
          variant: 'blue',
          showDot: true,
        }}
        actions={
          <button
            type="button"
            onClick={() => navigate('/lab/work-orders/my')}
            className="ui-btn-primary"
          >
            <AppIcon name="assignment" size="md" />
            <span>{t('technician.dashboard.myWorkOrdersBtn')}</span>
          </button>
        }
        onRefresh={() => fetchDashboard(true)}
        refreshing={refreshing}
      />

      {/* 4 KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        <KpiStatCard
          label={t('technician.stats.pendingSteps')}
          value={dashboardData?.stats.pendingSteps ?? 0}
          icon="schedule"
          variant="blue"
          pill={{ label: t('technician.status.readyToStart'), variant: 'blue' }}
        />
        <KpiStatCard
          label={t('technician.stats.activeSteps')}
          value={dashboardData?.stats.activeSteps ?? 0}
          icon="monitoring"
          variant="emerald"
          pill={{ label: t('technician.status.inProgress'), variant: 'emerald' }}
        />
        <KpiStatCard
          label={t('technician.stats.pausedSteps')}
          value={dashboardData?.stats.pausedSteps ?? 0}
          icon="pause_circle"
          variant="amber"
          pill={{ label: t('technician.status.paused'), variant: 'amber' }}
        />
        <KpiStatCard
          label={t('technician.stats.completedToday')}
          value={dashboardData?.stats.completedToday ?? 0}
          icon="fact_check"
          variant="emerald"
          pill={{ label: t('dashboard.labAdmin.completedLabel'), variant: 'emerald' }}
        />
      </section>

      {/* Main Split: 8-col My Work Queue / 4-col Operational Workflow Rules */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <BentoCard padding="none" className="lg:col-span-8 flex flex-col overflow-hidden">
          <div className="px-5 pt-5 pb-4 flex flex-wrap items-center justify-between gap-3 border-b border-hairline-border">
            <div className="flex items-center gap-2.5 flex-wrap">
              <IconWell icon="monitoring" variant="emerald" size="md" />
              <h2 className="font-headline text-headline-md text-light-on-surface">
                {t('technician.queue.title')}
              </h2>
              {activeQueue.length > 0 && (
                <StageBadge variant="blue" mono bordered={false} size="sm" className="font-semibold">
                  {t('technician.queue.activeCount', { count: activeQueue.length })}
                </StageBadge>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigate('/lab/work-orders/my')}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md border border-stage-blue-border bg-stage-blue-bg text-stage-blue-text font-label text-label-md font-semibold hover:opacity-90"
            >
              <span>{t('technician.queue.viewAll')}</span>
              <AppIcon name="chevron_right" size="sm" />
            </button>
          </div>

          {loading ? (
            <div className="py-14 px-4 flex flex-col items-center justify-center gap-2.5 text-light-on-surface-variant">
              <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
              <span className="font-body text-body-sm">{t('common.loading')}</span>
            </div>
          ) : activeQueue.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon="task_alt"
                title={t('technician.queue.emptyTitle')}
                description={t('technician.queue.emptyDesc')}
              />
            </div>
          ) : (
            <>
              <div className="p-4 space-y-3">
                {paginatedQueue.map((item) => {
                  const isReady = item.isReadyToStart;
                  const isInProgress = item.currentStepStatus === 'IN_PROGRESS';
                  const isPaused = item.currentStepStatus === 'PAUSED';
                  const isActionBusy = actionLoadingProcessId === item.currentProcessId;

                  const statusVariant: StageVariant = isInProgress
                    ? 'blue'
                    : isPaused
                    ? 'amber'
                    : isReady
                    ? 'emerald'
                    : 'slate';
                  const statusLabel = isInProgress
                    ? t('technician.status.inProgress')
                    : isPaused
                    ? t('technician.status.paused')
                    : isReady
                    ? t('technician.status.readyToStart')
                    : t('technician.status.waitingPrevious');

                  const stepBadgeText =
                    item.totalSteps && item.totalSteps > 0
                      ? t('technician.queue.stepOf', {
                          current: item.currentStepSequence,
                          total: item.totalSteps,
                        })
                      : t('technician.queue.stepLabel', { num: item.currentStepSequence });

                  return (
                    <article
                      key={item.workOrderId}
                      className="rounded-lg border border-hairline-border bg-slate-well p-4 space-y-3"
                    >
                      {/* Top Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <StageBadge variant="blue" mono bordered={false} size="sm" className="font-semibold">
                            {item.folioNumber}
                          </StageBadge>
                          <span className="font-headline text-title-md text-light-on-surface truncate">
                            {item.patient || t('technician.noPatient')}
                          </span>
                          {item.repetitionActive && (
                            <StageBadge variant="violet" size="sm" className="font-semibold">
                              {t('repetition.activeAlertTitle', {
                                count: item.repetitionCount || 1,
                              })}
                            </StageBadge>
                          )}
                        </div>

                        <StageBadge variant={statusVariant} showDot bordered={false} size="sm" className="font-semibold">
                          {statusLabel}
                        </StageBadge>
                      </div>

                      {/* Metadata Row */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-body text-body-sm text-light-on-surface-variant">
                        {item.prosthesisTypeName && (
                          <span className="inline-flex items-center gap-1.5 font-medium text-light-on-surface">
                            <AppIcon name="layers" size="xs" className="text-light-primary" />
                            <span>{item.prosthesisTypeName}</span>
                          </span>
                        )}
                        {item.doctorName && (
                          <span className="inline-flex items-center gap-1.5">
                            <AppIcon name="person" size="xs" />
                            <span>{item.doctorName}</span>
                          </span>
                        )}
                        {item.boxNumber && (
                          <span className="inline-flex items-center gap-1.5 font-mono text-label-sm">
                            <AppIcon name="inventory_2" size="xs" />
                            <span>
                              {t('technician.boxNo')}: {item.boxNumber}
                            </span>
                          </span>
                        )}
                        {item.color && (
                          <span className="inline-flex items-center gap-1.5">
                            <AppIcon name="palette" size="xs" />
                            <span>
                              {t('technician.shade')}: {item.color}
                            </span>
                          </span>
                        )}
                        {item.deliveryDate && (
                          <span className="inline-flex items-center gap-1.5 font-medium text-stage-blue-text">
                            <AppIcon name="calendar_today" size="xs" />
                            <span>
                              {t('technician.deliveryDate')}: {formatDate(item.deliveryDate)}
                            </span>
                          </span>
                        )}
                      </div>

                      {/* Footer Row */}
                      <div className="pt-2.5 border-t border-hairline-border flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <StageBadge variant="slate" size="sm" mono>
                            {stepBadgeText}
                          </StageBadge>
                          <span className="font-label text-label-lg font-semibold text-light-on-surface">
                            {item.currentStepName}
                          </span>

                          {item.reworkActive && (
                            <StageBadge variant="rose" size="sm" className="font-semibold">
                              {t('rework.activeAlertTitle', {
                                count: item.reworkCount || 1,
                              })}
                            </StageBadge>
                          )}
                          {!item.reworkActive && (item.reworkCount || 0) > 0 && (
                            <StageBadge variant="amber" size="sm" className="font-semibold">
                              {t('rework.repeatedBadge', {
                                count: item.reworkCount,
                              })}
                            </StageBadge>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 ml-auto">
                          <button
                            type="button"
                            onClick={() => setSelectedWorkOrderId(item.workOrderId)}
                            className="ui-btn-secondary !min-h-[36px] !px-3 !py-1.5 text-label-md"
                          >
                            <AppIcon name="visibility" size="sm" />
                            <span>{t('technician.queue.viewDetails')}</span>
                          </button>

                          {item.currentStepStatus === 'NOT_STARTED' ? (
                            isReady ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleProcessAction('start', item.workOrderId, item.currentProcessId)
                                }
                                disabled={isActionBusy}
                                className="ui-btn-primary !min-h-[36px] !px-3.5 !py-1.5 text-label-md"
                              >
                                <AppIcon name="play_arrow" size="sm" />
                                <span>{t('technician.queue.startProcess')}</span>
                              </button>
                            ) : (
                              <StageBadge variant="slate" size="md">
                                <span className="inline-flex items-center gap-1">
                                  <AppIcon name="lock" size="xs" />
                                  <span>{t('technician.queue.waitingPriorShort')}</span>
                                </span>
                              </StageBadge>
                            )
                          ) : isInProgress ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleProcessAction('pause', item.workOrderId, item.currentProcessId)
                                }
                                disabled={isActionBusy}
                                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md border border-stage-amber-border bg-stage-amber-bg text-stage-amber-text font-label text-label-md font-semibold hover:opacity-90"
                              >
                                <AppIcon name="pause" size="sm" />
                                <span>{t('technician.queue.pauseProcess')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleProcessAction(
                                    'complete',
                                    item.workOrderId,
                                    item.currentProcessId,
                                  )
                                }
                                disabled={isActionBusy}
                                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md bg-success text-white font-label text-label-md font-semibold shadow-bento hover:opacity-95"
                              >
                                <AppIcon name="check_circle" size="sm" />
                                <span>{t('technician.queue.completeProcess')}</span>
                              </button>
                            </>
                          ) : isPaused ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleProcessAction('resume', item.workOrderId, item.currentProcessId)
                                }
                                disabled={isActionBusy}
                                className="ui-btn-primary !min-h-[36px] !px-3 !py-1.5 text-label-md"
                              >
                                <AppIcon name="play_arrow" size="sm" />
                                <span>{t('technician.queue.resumeProcess')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleProcessAction(
                                    'complete',
                                    item.workOrderId,
                                    item.currentProcessId,
                                  )
                                }
                                disabled={isActionBusy}
                                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-md bg-success text-white font-label text-label-md font-semibold shadow-bento hover:opacity-95"
                              >
                                <AppIcon name="check_circle" size="sm" />
                                <span>{t('technician.queue.completeProcess')}</span>
                              </button>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <Pagination
                currentPage={page}
                totalPages={totalPages}
                totalItems={activeQueue.length}
                pageSize={pageSize}
                pageSizeOptions={[10, 25, 50, 100]}
                onPageChange={(p) => setPage(p)}
                onPageSizeChange={(sz) => {
                  setPageSize(sz);
                  setPage(1);
                }}
              />
            </>
          )}
        </BentoCard>

        {/* Right: Operational Workflow Rules (4 cols) */}
        <BentoCard padding="md" className="lg:col-span-4 space-y-4">
          <div className="flex items-center gap-2.5">
            <IconWell icon="warning" variant="amber" size="md" />
            <h2 className="font-headline text-headline-md text-light-on-surface">
              {t('technician.rules.title')}
            </h2>
          </div>

          <div className="space-y-3">
            {workflowRules.map((rule) => (
              <div
                key={rule.title}
                className="rounded-md border border-hairline-border bg-slate-well p-3.5 flex items-start gap-3"
              >
                <IconWell icon={rule.icon} variant={rule.variant} size="sm" iconSize="sm" />
                <div className="min-w-0">
                  <div className="font-label text-label-lg font-semibold text-light-on-surface mb-0.5">
                    {rule.title}
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant leading-relaxed">
                    {rule.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </BentoCard>
      </section>

      {/* Details Modal */}
      {selectedWorkOrderId && (
        <TechnicianWorkOrderDetailModal
          workOrderId={selectedWorkOrderId}
          onClose={() => setSelectedWorkOrderId(null)}
          onRefresh={() => fetchDashboard(true)}
        />
      )}
    </div>
  );
};
