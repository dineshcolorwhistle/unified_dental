import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { formatDate } from '../../core/utils/dateUtils';
import {
  workOrderService,
  LabAdminDashboardData,
  LabAdminProductionTaskItem,
  LabAdminVerificationAlertItem,
  WorkOrderListItem,
} from '../../services/workOrderService';
import {
  VerifyWorkOrderModal,
  ViewWorkOrderModal,
  EditWorkOrderModal,
  SendWhatsappModal,
  WhatsappTargetData,
} from '../../components/lab';
import { Pagination } from '../../components/common/Pagination';
import {
  PageHeader,
  BentoCard,
  SegmentedTabs,
  TableFilterBar,
  StageBadge,
  EmptyState,
  AppIcon,
  type StageVariant,
  type StageFilterOption,
} from '../../components/ui';

type ProductionCategory =
  | 'ALL'
  | 'IN_PROGRESS'
  | 'PAUSED'
  | 'READY'
  | 'WAITING'
  | 'REWORK_REP';

type VerificationCategory =
  | 'ALL'
  | 'INTERNAL'
  | 'EXTERNAL'
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'PAUSED';

function formatActiveDuration(seconds?: number): string {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export const LabPriorityTasksPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { toast } = useToast();
  const { socket } = useNotifications();

  const initialTab =
    searchParams.get('tab') === 'verification' ? 'verification' : 'production';

  const [activeTab, setActiveTab] = useState<'production' | 'verification'>(initialTab);
  const [prodCategory, setProdCategory] = useState<ProductionCategory>('ALL');
  const [verifCategory, setVerifCategory] = useState<VerificationCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [data, setData] = useState<LabAdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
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
  const [detailWOId, setDetailWOId] = useState<string | null>(null);
  const [orderToEdit, setOrderToEdit] = useState<WorkOrderListItem | null>(null);

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab === 'verification' || paramTab === 'production') {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  const handleTabSwitch = (nextTab: 'production' | 'verification') => {
    setActiveTab(nextTab);
    setPage(1);
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  const fetchTasks = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const result = await workOrderService.getLabAdminDashboard();
        setData(result);
      } catch (err: any) {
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
    fetchTasks();
    const interval = setInterval(() => fetchTasks(true), 30_000);
    return () => clearInterval(interval);
  }, [fetchTasks]);

  useEffect(() => {
    if (!socket) return;
    const onSync = () => fetchTasks(true);
    socket.on('work_order:updated', onSync);
    socket.on('work_order:created', onSync);
    socket.on('work_order:process_updated', onSync);
    return () => {
      socket.off('work_order:updated', onSync);
      socket.off('work_order:created', onSync);
      socket.off('work_order:process_updated', onSync);
    };
  }, [socket, fetchTasks]);

  const productionTasks = data?.myProductionTasks || [];
  const verificationAlerts = data?.pendingVerificationAlerts || [];
  const isDefaultAdmin = data?.isDefaultAdmin ?? true;
  const branchLabel =
    data?.branch?.code ||
    data?.branch?.name ||
    user?.availableBranches?.find((b) => b.id === user?.activeBranchId)?.code ||
    user?.availableBranches?.find((b) => b.id === user?.activeBranchId)?.name ||
    'LAB';

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const prodCounts = useMemo(
    () => ({
      ALL: productionTasks.length,
      IN_PROGRESS: productionTasks.filter((p) => p.status === 'IN_PROGRESS').length,
      PAUSED: productionTasks.filter((p) => p.status === 'PAUSED').length,
      READY: productionTasks.filter((p) => p.status === 'NOT_STARTED' && p.isReadyToStart).length,
      WAITING: productionTasks.filter((p) => p.status === 'NOT_STARTED' && !p.isReadyToStart)
        .length,
      REWORK_REP: productionTasks.filter((p) => Boolean(p.reworkActive || p.repetitionActive))
        .length,
    }),
    [productionTasks],
  );

  const verifCounts = useMemo(
    () => ({
      ALL: verificationAlerts.length,
      INTERNAL: verificationAlerts.filter((v) => v.processType === 'INTERNAL_VERIFICATION').length,
      EXTERNAL: verificationAlerts.filter((v) => v.processType === 'EXTERNAL_VERIFICATION').length,
      NOT_STARTED: verificationAlerts.filter((v) => v.status === 'NOT_STARTED').length,
      IN_PROGRESS: verificationAlerts.filter((v) => v.status === 'IN_PROGRESS').length,
      PAUSED: verificationAlerts.filter((v) => v.status === 'PAUSED').length,
    }),
    [verificationAlerts],
  );

  const filteredProductionTasks = useMemo(() => {
    return productionTasks.filter((task) => {
      if (prodCategory === 'IN_PROGRESS' && task.status !== 'IN_PROGRESS') return false;
      if (prodCategory === 'PAUSED' && task.status !== 'PAUSED') return false;
      if (prodCategory === 'READY' && !(task.status === 'NOT_STARTED' && task.isReadyToStart)) {
        return false;
      }
      if (prodCategory === 'WAITING' && !(task.status === 'NOT_STARTED' && !task.isReadyToStart)) {
        return false;
      }
      if (prodCategory === 'REWORK_REP' && !(task.reworkActive || task.repetitionActive)) {
        return false;
      }

      if (!normalizedQuery) return true;
      return Boolean(
        task.folioNumber?.toLowerCase().includes(normalizedQuery) ||
          task.patient?.toLowerCase().includes(normalizedQuery) ||
          task.doctorName?.toLowerCase().includes(normalizedQuery) ||
          task.boxNumber?.toLowerCase().includes(normalizedQuery) ||
          task.processName?.toLowerCase().includes(normalizedQuery) ||
          task.prosthesisName?.toLowerCase().includes(normalizedQuery),
      );
    });
  }, [productionTasks, prodCategory, normalizedQuery]);

  const filteredVerificationAlerts = useMemo(() => {
    return verificationAlerts.filter((item) => {
      if (verifCategory === 'INTERNAL' && item.processType !== 'INTERNAL_VERIFICATION') {
        return false;
      }
      if (verifCategory === 'EXTERNAL' && item.processType !== 'EXTERNAL_VERIFICATION') {
        return false;
      }
      if (verifCategory === 'NOT_STARTED' && item.status !== 'NOT_STARTED') return false;
      if (verifCategory === 'IN_PROGRESS' && item.status !== 'IN_PROGRESS') return false;
      if (verifCategory === 'PAUSED' && item.status !== 'PAUSED') return false;

      if (!normalizedQuery) return true;
      return Boolean(
        item.folioNumber?.toLowerCase().includes(normalizedQuery) ||
          item.patient?.toLowerCase().includes(normalizedQuery) ||
          item.doctorName?.toLowerCase().includes(normalizedQuery) ||
          item.boxNumber?.toLowerCase().includes(normalizedQuery) ||
          item.processName?.toLowerCase().includes(normalizedQuery) ||
          item.prosthesisName?.toLowerCase().includes(normalizedQuery),
      );
    });
  }, [verificationAlerts, verifCategory, normalizedQuery]);

  const totalItems =
    activeTab === 'production'
      ? filteredProductionTasks.length
      : filteredVerificationAlerts.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginatedProduction = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredProductionTasks.slice(start, start + pageSize);
  }, [filteredProductionTasks, page, pageSize]);

  const paginatedVerifications = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredVerificationAlerts.slice(start, start + pageSize);
  }, [filteredVerificationAlerts, page, pageSize]);

  const handleStartVerification = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.startProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.verificationStarted'));
      fetchTasks(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handleStartProduction = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.startProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.processStarted'));
      fetchTasks(true);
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
      fetchTasks(true);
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
      fetchTasks(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handleCompleteProduction = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.completeProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.processCompleted'));
      fetchTasks(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const renderStatusPill = (status: string) => {
    const isFailed = status === 'FAILED';
    const isInProgress = status === 'IN_PROGRESS';
    const isPaused = status === 'PAUSED';
    const variant: StageVariant = isFailed
      ? 'rose'
      : isInProgress
      ? 'blue'
      : isPaused
      ? 'amber'
      : 'slate';
    const label = isFailed
      ? t('enums.processStatus.FAILED', 'Failed')
      : isInProgress
      ? t('dashboard.labAdmin.statusInProgress', 'In Progress')
      : isPaused
      ? t('dashboard.labAdmin.statusPaused', 'Paused')
      : t('dashboard.labAdmin.statusNotStarted', 'Not Started');

    return (
      <StageBadge variant={variant} showDot size="sm">
        {label}
      </StageBadge>
    );
  };

  const renderEmptyOrClear = () => (
    <BentoCard>
      <EmptyState
        icon="inbox"
        title={t('priorityTasksPage.noMatchingTasks', 'No tasks match your filters')}
        description={t(
          'priorityTasksPage.noMatchingTasksDesc',
          'Try adjusting your category filter or search query.',
        )}
        action={
          searchQuery || prodCategory !== 'ALL' || verifCategory !== 'ALL' ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setProdCategory('ALL');
                setVerifCategory('ALL');
                setPage(1);
              }}
              className="ui-btn-secondary"
            >
              {t('priorityTasksPage.clearFilters', 'Clear Filters')}
            </button>
          ) : undefined
        }
      />
    </BentoCard>
  );

  const stageFilters: StageFilterOption<string>[] = useMemo(() => {
    if (activeTab === 'production') {
      return [
        {
          key: 'ALL',
          label: t('priorityTasksPage.categories.all', 'All'),
          count: prodCounts.ALL,
          variant: 'slate',
        },
        {
          key: 'IN_PROGRESS',
          label: t('priorityTasksPage.categories.inProgress', 'In Progress'),
          count: prodCounts.IN_PROGRESS,
          variant: 'blue',
        },
        {
          key: 'PAUSED',
          label: t('priorityTasksPage.categories.paused', 'Paused'),
          count: prodCounts.PAUSED,
          variant: 'amber',
        },
        {
          key: 'READY',
          label: t('priorityTasksPage.categories.readyToStart', 'Ready to Start'),
          count: prodCounts.READY,
          variant: 'emerald',
        },
        {
          key: 'WAITING',
          label: t('priorityTasksPage.categories.waitingPriorStep', 'Waiting Prior Step'),
          count: prodCounts.WAITING,
          variant: 'slate',
        },
        {
          key: 'REWORK_REP',
          label: t('priorityTasksPage.categories.reworkOrRepetition', 'Rework / Repetition'),
          count: prodCounts.REWORK_REP,
          variant: 'rose',
        },
      ];
    }

    return [
      {
        key: 'ALL',
        label: t('priorityTasksPage.categories.all', 'All'),
        count: verifCounts.ALL,
        variant: 'slate',
      },
      {
        key: 'INTERNAL',
        label: t('priorityTasksPage.categories.internalVerification', 'Internal Verification'),
        count: verifCounts.INTERNAL,
        variant: 'violet',
      },
      {
        key: 'EXTERNAL',
        label: t('priorityTasksPage.categories.externalVerification', 'External Verification'),
        count: verifCounts.EXTERNAL,
        variant: 'amber',
      },
      {
        key: 'NOT_STARTED',
        label: t('priorityTasksPage.categories.notStarted', 'Not Started'),
        count: verifCounts.NOT_STARTED,
        variant: 'slate',
      },
      {
        key: 'IN_PROGRESS',
        label: t('priorityTasksPage.categories.inProgress', 'In Progress'),
        count: verifCounts.IN_PROGRESS,
        variant: 'blue',
      },
      {
        key: 'PAUSED',
        label: t('priorityTasksPage.categories.paused', 'Paused'),
        count: verifCounts.PAUSED,
        variant: 'amber',
      },
    ];
  }, [activeTab, prodCounts, verifCounts, t]);

  if (loading && !data) {
    return (
      <BentoCard className="py-16 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
        <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
        <span className="font-body text-body-md">{t('dashboard.labAdmin.loading')}</span>
      </BentoCard>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header */}
      <PageHeader
        leadingIcon="construction"
        title={t('priorityTasksPage.title', 'Priority Tasks & Alerts')}
        subtitle={t(
          'priorityTasksPage.subtitle',
          'Complete branch queue for assigned production steps and verification alerts',
        )}
        badge={{
          label: branchLabel,
          variant: 'blue',
          showDot: true,
        }}
        elevated
        onRefresh={() => fetchTasks(true)}
        refreshing={refreshing}
        actions={
          <button
            type="button"
            onClick={() => navigate('/')}
            className="ui-btn-secondary"
          >
            <AppIcon name="arrow_back" size="md" />
            <span>{t('priorityTasksPage.backToDashboard', 'Back to Dashboard')}</span>
          </button>
        }
      />

      {/* Segmented Queue Tabs + Filter Bar */}
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs<'production' | 'verification'>
            value={activeTab}
            onChange={(nextTab) => handleTabSwitch(nextTab)}
            items={[
              {
                key: 'production',
                label: t('dashboard.labAdmin.productionTasksTab', 'Production Tasks'),
                icon: 'assignment',
                count: productionTasks.length,
              },
              {
                key: 'verification',
                label: t('dashboard.labAdmin.verificationAlertsTab', 'Verification Alerts'),
                icon: 'verified_user',
                count: verificationAlerts.length,
              },
            ]}
          />
        </div>

        <TableFilterBar
          searchValue={searchQuery}
          onSearchChange={(val) => {
            setSearchQuery(val);
            setPage(1);
          }}
          searchPlaceholder={t(
            'priorityTasksPage.searchPlaceholder',
            'Search by folio, patient, doctor, box #, or process...',
          )}
          stageFilters={stageFilters}
          activeStage={activeTab === 'production' ? prodCategory : verifCategory}
          onStageChange={(cat) => {
            if (activeTab === 'production') {
              setProdCategory(cat as ProductionCategory);
            } else {
              setVerifCategory(cat as VerificationCategory);
            }
            setPage(1);
          }}
          topRightActions={
            searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPage(1);
                }}
                className="ui-btn-secondary"
              >
                <AppIcon name="close" size="sm" />
                <span>{t('dashboard.labAdmin.clearSearch', 'Clear search')}</span>
              </button>
            ) : undefined
          }
        />
      </div>

      {/* Production Tasks Cards */}
      {activeTab === 'production' && (
        <>
          {filteredProductionTasks.length === 0 ? (
            renderEmptyOrClear()
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {paginatedProduction.map((task: LabAdminProductionTaskItem) => {
                const isBusy = actionLoadingProcessId === task.processId;
                return (
                  <BentoCard
                    key={task.processId}
                    padding="md"
                    className="flex flex-col gap-3 transition-shadow hover:shadow-bento-lg"
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <StageBadge variant="blue" size="sm" mono>
                          {task.folioNumber}
                        </StageBadge>
                        {renderStatusPill(task.status)}
                      </div>

                      {(task.repetitionActive || task.reworkActive) && (
                        <StageBadge variant={task.repetitionActive ? 'violet' : 'rose'} size="sm">
                          <span className="inline-flex items-center gap-1">
                            <AppIcon
                              name={task.repetitionActive ? 'repeat' : 'warning'}
                              size="sm"
                            />
                            {task.repetitionActive
                              ? t('repetition.activeBadge', 'Repetition Active')
                              : t('rework.activeBadge', 'Rework Active')}
                          </span>
                        </StageBadge>
                      )}
                    </div>

                    {/* Patient & Doctor */}
                    <div>
                      <div className="font-display text-title-sm font-bold text-light-on-surface">
                        {task.patient || '—'}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-body text-body-sm text-light-on-surface-variant">
                        <AppIcon name="stethoscope" size="sm" className="shrink-0" />
                        <span>
                          {t('dashboard.labAdmin.doctor')}:{' '}
                          <strong className="font-semibold text-light-on-surface">
                            {task.doctorName || '—'}
                          </strong>
                        </span>
                      </div>
                    </div>

                    {/* Metadata Grid */}
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 p-2.5 rounded-md bg-slate-well border border-hairline-border text-label-md">
                      <div className="text-light-on-surface-variant truncate">
                        <span>{t('priorityTasksPage.prosthesisLabel', 'Prosthesis')}: </span>
                        <strong className="text-light-on-surface">
                          {task.prosthesisName || '—'}
                        </strong>
                      </div>
                      <div className="text-light-on-surface-variant truncate">
                        <span>{t('priorityTasksPage.shadeLabel', 'Shade')}: </span>
                        <strong className="font-mono text-light-on-surface">
                          {task.color || '—'}
                        </strong>
                      </div>
                      <div className="text-light-on-surface-variant flex items-center gap-1 truncate">
                        <AppIcon name="calendar_today" size="sm" />
                        <span>
                          {t('priorityTasksPage.deliveryDateLabel', 'Delivery')}:{' '}
                          <strong className="font-mono text-light-on-surface tabular-nums">
                            {task.deliveryDate ? formatDate(task.deliveryDate) : '—'}
                          </strong>
                        </span>
                      </div>
                      <div className="text-light-on-surface-variant flex items-center gap-1 truncate">
                        <AppIcon name="schedule" size="sm" />
                        <span>
                          {t('priorityTasksPage.activeTimeLabel', 'Active Time')}:{' '}
                          <strong className="font-mono text-light-on-surface tabular-nums">
                            {formatActiveDuration(task.totalActiveDuration)}
                          </strong>
                        </span>
                      </div>
                      {task.boxNumber && (
                        <div className="text-light-on-surface-variant flex items-center gap-1 col-span-2">
                          <AppIcon name="inventory_2" size="sm" />
                          <strong className="font-mono text-light-on-surface">
                            {t('dashboard.labAdmin.boxNumber', { box: task.boxNumber })}
                          </strong>
                        </div>
                      )}
                    </div>

                    {/* Assigned Process */}
                    <div className="p-3 rounded-md bg-slate-well border border-hairline-border">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-primary">
                          {t('dashboard.labAdmin.assignedProcessLabel', 'Assigned Process')}:
                        </span>
                        {task.totalSteps && (
                          <span className="font-mono text-label-sm font-bold text-light-on-surface-variant tabular-nums">
                            {t('priorityTasksPage.stepOfTotal', {
                              step: task.sequence,
                              total: task.totalSteps,
                              defaultValue: `Step ${task.sequence} of ${task.totalSteps}`,
                            })}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 font-body text-body-sm font-semibold text-light-on-surface leading-snug">
                        {task.processName} (#{task.sequence})
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="mt-auto pt-2 border-t border-hairline-border flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setDetailWOId(task.workOrderId)}
                          className="ui-btn-secondary min-h-[36px] px-2.5 py-1.5 text-label-md"
                        >
                          <AppIcon name="visibility" size="sm" />
                          <span>{t('dashboard.labAdmin.viewWO', 'View WO')}</span>
                        </button>

                        {task.doctorPhone && (
                          <button
                            type="button"
                            onClick={() =>
                              setWhatsappTarget({
                                folioNumber: task.folioNumber,
                                patient: task.patient,
                                doctorName: task.doctorName,
                                doctorPhone: task.doctorPhone,
                                boxNumber: task.boxNumber,
                                processName: task.processName,
                                qrToken: task.qrToken,
                              })
                            }
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-sm bg-stage-emerald-bg text-stage-emerald-text border border-stage-emerald-border font-label text-label-md font-semibold hover:opacity-90 transition-opacity"
                          >
                            <AppIcon name="chat" size="sm" />
                            <span>{t('dashboard.labAdmin.whatsappBtn', 'WhatsApp')}</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {task.status === 'NOT_STARTED' && (
                          <button
                            type="button"
                            disabled={!task.isReadyToStart || isBusy}
                            onClick={() => handleStartProduction(task.workOrderId, task.processId)}
                            className={
                              task.isReadyToStart
                                ? 'ui-btn-primary min-h-[36px] px-3 py-1.5 text-label-md'
                                : 'ui-btn-secondary min-h-[36px] px-3 py-1.5 text-label-md opacity-60 cursor-not-allowed'
                            }
                          >
                            <AppIcon
                              name={task.isReadyToStart ? 'play_arrow' : 'lock'}
                              size="sm"
                            />
                            <span>
                              {task.isReadyToStart
                                ? t('dashboard.labAdmin.startProcess', 'Start Process')
                                : t('dashboard.labAdmin.waitingPriorStep', 'Waiting Prior Step')}
                            </span>
                          </button>
                        )}

                        {task.status === 'IN_PROGRESS' && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handlePauseProcess(task.workOrderId, task.processId)}
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-sm bg-stage-amber-bg text-stage-amber-text border border-stage-amber-border font-label text-label-md font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
                            >
                              <AppIcon name="pause" size="sm" />
                              <span>{t('dashboard.labAdmin.pauseProcessBtn', 'Pause Process')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleCompleteProduction(task.workOrderId, task.processId)}
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-sm bg-success text-white font-label text-label-md font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
                            >
                              <AppIcon name="check_circle" size="sm" />
                              <span>{t('dashboard.labAdmin.endProcessBtn', 'End Process')}</span>
                            </button>
                          </>
                        )}

                        {task.status === 'PAUSED' && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleResumeProcess(task.workOrderId, task.processId)}
                              className="ui-btn-primary min-h-[36px] px-3 py-1.5 text-label-md"
                            >
                              <AppIcon name="play_arrow" size="sm" />
                              <span>{t('dashboard.labAdmin.resumeProcessBtn', 'Resume Process')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleCompleteProduction(task.workOrderId, task.processId)}
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-sm bg-success text-white font-label text-label-md font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
                            >
                              <AppIcon name="check_circle" size="sm" />
                              <span>{t('dashboard.labAdmin.endProcessBtn', 'End Process')}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </BentoCard>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Verification Alerts Cards */}
      {activeTab === 'verification' && (
        <>
          {filteredVerificationAlerts.length === 0 ? (
            renderEmptyOrClear()
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {paginatedVerifications.map((item: LabAdminVerificationAlertItem) => {
                const isBusy = actionLoadingProcessId === item.processId;
                const isExternal = item.processType === 'EXTERNAL_VERIFICATION';
                const isAutoStartedLocalExternal =
                  isExternal && item.doctorType === 'LOCAL' && isDefaultAdmin;
                const isIntegratedExternal =
                  isExternal && item.doctorType === 'INTEGRATED';
                const isAwaitingExternalDoctor = Boolean(
                  item.awaitingExternalDoctor ??
                    (isIntegratedExternal && !item.externalCompletedAt),
                );
                const hasDoctorCompletedExternal =
                  isIntegratedExternal && Boolean(item.externalCompletedAt);

                return (
                  <BentoCard
                    key={item.processId}
                    padding="md"
                    className="flex flex-col gap-3 transition-shadow hover:shadow-bento-lg"
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <StageBadge variant="blue" size="sm" mono>
                          {item.folioNumber}
                        </StageBadge>
                        {renderStatusPill(item.status)}
                      </div>

                      <StageBadge variant={isExternal ? 'amber' : 'violet'} size="sm">
                        {isExternal
                          ? t('dashboard.labAdmin.externalVerification')
                          : t('dashboard.labAdmin.internalVerification')}
                      </StageBadge>
                    </div>

                    {/* Patient & Doctor */}
                    <div>
                      <div className="font-display text-title-sm font-bold text-light-on-surface">
                        {item.patient || '—'}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-body text-body-sm text-light-on-surface-variant">
                        <AppIcon name="stethoscope" size="sm" className="shrink-0" />
                        <span>
                          {t('dashboard.labAdmin.doctor')}:{' '}
                          <strong className="font-semibold text-light-on-surface">
                            {item.doctorName || '—'}
                          </strong>
                        </span>
                      </div>
                    </div>

                    {/* Metadata Grid */}
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 p-2.5 rounded-md bg-slate-well border border-hairline-border text-label-md">
                      <div className="text-light-on-surface-variant truncate">
                        <span>{t('priorityTasksPage.prosthesisLabel', 'Prosthesis')}: </span>
                        <strong className="text-light-on-surface">
                          {item.prosthesisName || '—'}
                        </strong>
                      </div>
                      <div className="text-light-on-surface-variant truncate">
                        <span>{t('dashboard.labAdmin.assignedEvaluator', 'Assigned Evaluator')}: </span>
                        <strong className="text-light-on-surface">
                          {item.evaluatorName || '—'}
                        </strong>
                      </div>
                      <div className="text-light-on-surface-variant flex items-center gap-1 truncate">
                        <AppIcon name="calendar_today" size="sm" />
                        <span>
                          {t('priorityTasksPage.deliveryDateLabel', 'Delivery')}:{' '}
                          <strong className="font-mono text-light-on-surface tabular-nums">
                            {item.deliveryDate ? formatDate(item.deliveryDate) : '—'}
                          </strong>
                        </span>
                      </div>
                      <div className="text-light-on-surface-variant flex items-center gap-1 truncate">
                        <AppIcon name="schedule" size="sm" />
                        <span>
                          {t('priorityTasksPage.activeTimeLabel', 'Active Time')}:{' '}
                          <strong className="font-mono text-light-on-surface tabular-nums">
                            {formatActiveDuration(item.totalActiveDuration)}
                          </strong>
                        </span>
                      </div>
                    </div>

                    {/* Verification Stage Box */}
                    <div className="p-3 rounded-md bg-slate-well border border-hairline-border">
                      <div className="font-label text-label-sm font-bold uppercase tracking-wider text-stage-violet-text">
                        {t('dashboard.labAdmin.verificationStageLabel', 'Verification Stage')}:
                      </div>
                      <div className="mt-1 font-body text-body-sm font-semibold text-light-on-surface leading-snug">
                        {item.processName}
                        {item.sequence ? ` (#${item.sequence})` : ''}
                        {item.boxNumber ? ` • #${item.boxNumber}` : ''}
                      </div>
                      {isAutoStartedLocalExternal && (
                        <div className="mt-1 font-body text-label-md font-semibold text-stage-emerald-text">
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
                                item.externalResult === 'FAILURE'
                                  ? 'rose'
                                  : 'emerald'
                              }
                              size="sm"
                            >
                              {item.externalResult === 'FAILURE'
                                ? t('labDashboard.doctorVerifiedFailure')
                                : t('labDashboard.doctorVerifiedSuccess')}
                            </StageBadge>
                          </div>
                          {item.externalNotes && (
                            <p className="font-body text-label-sm text-light-on-surface-variant line-clamp-2 m-0">
                              {item.externalNotes}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="mt-auto pt-2 border-t border-hairline-border flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setDetailWOId(item.workOrderId)}
                          className="ui-btn-secondary min-h-[36px] px-2.5 py-1.5 text-label-md"
                        >
                          <AppIcon name="visibility" size="sm" />
                          <span>{t('dashboard.labAdmin.viewWO', 'View WO')}</span>
                        </button>

                        {item.doctorPhone && (
                          <button
                            type="button"
                            onClick={() =>
                              setWhatsappTarget({
                                folioNumber: item.folioNumber,
                                patient: item.patient,
                                doctorName: item.doctorName,
                                doctorPhone: item.doctorPhone,
                                boxNumber: item.boxNumber,
                                processName: item.processName,
                                qrToken: item.qrToken,
                              })
                            }
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-sm bg-stage-emerald-bg text-stage-emerald-text border border-stage-emerald-border font-label text-label-md font-semibold hover:opacity-90 transition-opacity"
                          >
                            <AppIcon name="chat" size="sm" />
                            <span>{t('dashboard.labAdmin.whatsappBtn', 'WhatsApp')}</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {hasDoctorCompletedExternal ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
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
                              })
                            }
                            className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-sm text-white font-label text-label-md font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity ${
                              item.externalResult === 'FAILURE'
                                ? 'bg-stage-rose-text'
                                : 'bg-success'
                            }`}
                          >
                            <AppIcon name="fact_check" size="sm" />
                            <span>{t('labDashboard.reviewResultBtn')}</span>
                          </button>
                        ) : isAwaitingExternalDoctor ? null : (
                          <>
                            {item.status === 'NOT_STARTED' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleStartVerification(item.workOrderId, item.processId)}
                                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-sm bg-light-secondary text-white font-label text-label-md font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
                              >
                                <AppIcon name="play_arrow" size="sm" />
                                <span>
                                  {t('dashboard.labAdmin.startVerification', 'Start Verification')}
                                </span>
                              </button>
                            )}

                            {item.status === 'IN_PROGRESS' && (
                              <>
                                {!isAutoStartedLocalExternal && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handlePauseProcess(item.workOrderId, item.processId)}
                                    className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1.5 rounded-sm bg-stage-amber-bg text-stage-amber-text border border-stage-amber-border font-label text-label-md font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
                                  >
                                    <AppIcon name="pause" size="sm" />
                                    <span>
                                      {t('dashboard.labAdmin.pauseProcessBtn', 'Pause Process')}
                                    </span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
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
                                    })
                                  }
                                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-sm bg-success text-white font-label text-label-md font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
                                >
                                  <AppIcon name="check_circle" size="sm" />
                                  <span>{t('dashboard.labAdmin.endProcessBtn', 'End Process')}</span>
                                </button>
                              </>
                            )}

                            {item.status === 'PAUSED' && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleResumeProcess(item.workOrderId, item.processId)}
                                  className="ui-btn-primary min-h-[36px] px-3 py-1.5 text-label-md"
                                >
                                  <AppIcon name="play_arrow" size="sm" />
                                  <span>
                                    {t('dashboard.labAdmin.resumeProcessBtn', 'Resume Process')}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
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
                                    })
                                  }
                                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-sm bg-success text-white font-label text-label-md font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
                                >
                                  <AppIcon name="check_circle" size="sm" />
                                  <span>{t('dashboard.labAdmin.endProcessBtn', 'End Process')}</span>
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </BentoCard>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Mandatory Pagination (Rule 11: render whenever totalItems > 0) */}
      {totalItems > 0 && (
        <BentoCard padding="none" className="overflow-hidden">
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={pageSize}
            pageSizeOptions={[10, 25, 50, 100]}
            onPageChange={(p) => setPage(p)}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setPage(1);
            }}
          />
        </BentoCard>
      )}

      {/* Modals */}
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
            fetchTasks(true);
          }}
        />
      )}

      <SendWhatsappModal
        isOpen={Boolean(whatsappTarget)}
        onClose={() => setWhatsappTarget(null)}
        target={whatsappTarget}
      />

      {detailWOId && (
        <ViewWorkOrderModal
          workOrderId={detailWOId}
          isOpen={Boolean(detailWOId)}
          onClose={() => setDetailWOId(null)}
          onOrderUpdated={() => fetchTasks(true)}
          onNavigateToEdit={(wo) => {
            setDetailWOId(null);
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
            fetchTasks(true);
          }}
        />
      )}
    </div>
  );
};

export default LabPriorityTasksPage;
