import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Printer,
  Calendar,
  ChevronDown,
  ChevronUp,
  Play,
  Pause,
  CheckCircle2,
  Lock,
  Clock,
  Send,
  MessageSquare,
  Activity,
  FileText,
  RotateCcw,
  Repeat,
  ClipboardList,
  Loader2,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { formatDate, formatTime } from '../../core/utils/dateUtils';
import { formatAuditLog } from '../../core/utils/auditUtils';
import {
  workOrderService,
  WorkOrderListItem,
  WorkOrderProcessItem,
  ProcessActivityLogItem,
} from '../../services/workOrderService';
import { PrintQrModal } from './PrintQrModal';
import { UserRoleBadge } from '../common/UserRoleBadge';
import { VerificationBadge } from '../common/VerificationBadge';
import { WorkOrderChatTab } from './WorkOrderChatTab';
import {
  ModalShell,
  StageBadge,
  SegmentedTabs,
  AlertBanner,
} from '../ui';

interface TechnicianWorkOrderDetailModalProps {
  workOrderId: string;
  onClose: () => void;
  onRefresh?: () => void;
}

export const TechnicianWorkOrderDetailModal: React.FC<TechnicianWorkOrderDetailModalProps> = ({
  workOrderId,
  onClose,
  onRefresh,
}) => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const { socket } = useNotifications();

  const [workOrder, setWorkOrder] = useState<WorkOrderListItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'general' | 'process' | 'chat'>('general');
  const [isNotesOpen, setIsNotesOpen] = useState(true);
  const [newNote, setNewNote] = useState('');
  const [submittingNote, setSubmittingNote] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);

  // Live timer for in-progress step
  const [activeDurationSec, setActiveDurationSec] = useState<number>(0);

  const fetchWorkOrder = async () => {
    try {
      const data = await workOrderService.getById(workOrderId);
      setWorkOrder(data);
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('technician.errors.loadFailed', { defaultValue: 'Failed to load work order' }),
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkOrder();
  }, [workOrderId]);

  // Real-time socket sync when order or process updates
  useEffect(() => {
    if (!socket || !workOrderId) return;
    const handleRealtimeSync = (payload: any) => {
      if (payload?.workOrderId === workOrderId) {
        fetchWorkOrder();
        if (onRefresh) onRefresh();
      }
    };

    socket.on('work_order:updated', handleRealtimeSync);
    socket.on('work_order:process_updated', handleRealtimeSync);

    return () => {
      socket.off('work_order:updated', handleRealtimeSync);
      socket.off('work_order:process_updated', handleRealtimeSync);
    };
  }, [socket, workOrderId, onRefresh]);

  // Identify assigned step for current technician (prioritize active/pending over completed)
  const myProcess: WorkOrderProcessItem | undefined = React.useMemo(() => {
    const mine = (workOrder?.processes || []).filter((p) => p.technicianId === user?.id);
    if (mine.length === 0) return undefined;
    if (mine.length === 1) return mine[0];
    return (
      mine.find((p) => p.status === 'IN_PROGRESS' || p.status === 'PAUSED') ||
      mine.find((p) => p.status === 'NOT_STARTED') ||
      mine[mine.length - 1]
    );
  }, [workOrder?.processes, user?.id]);

  // Live timer ticker when process is IN_PROGRESS
  useEffect(() => {
    if (!myProcess || myProcess.status !== 'IN_PROGRESS') {
      setActiveDurationSec(myProcess?.totalActiveDuration || 0);
      return;
    }

    const baseDuration = myProcess.totalActiveDuration || 0;
    const latestRunLog = Array.isArray(myProcess.activityLogs)
      ? [...myProcess.activityLogs]
          .filter((log) => log.action === 'START' || log.action === 'RESUME')
          .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0]
      : undefined;

    const startRef = latestRunLog?.timestamp
      ? new Date(latestRunLog.timestamp).getTime()
      : myProcess.startedAt
      ? new Date(myProcess.startedAt).getTime()
      : Date.now();

    const updateElapsed = () => {
      const currentElapsed = Math.max(0, Math.floor((Date.now() - startRef) / 1000));
      setActiveDurationSec(baseDuration + currentElapsed);
    };

    updateElapsed();
    const interval = setInterval(updateElapsed, 1000);

    return () => clearInterval(interval);
  }, [
    myProcess?.id,
    myProcess?.status,
    myProcess?.startedAt,
    myProcess?.lastPausedAt,
    myProcess?.totalActiveDuration,
    myProcess?.activityLogs,
  ]);

  // Check if my step is ready to start (all prior steps completed)
  const isReadyToStart = React.useMemo(() => {
    if (!workOrder || !myProcess) return false;
    const priorIncomplete = workOrder.processes.find(
      (p) => p.sequence < myProcess.sequence && p.status !== 'COMPLETED',
    );
    return !priorIncomplete;
  }, [workOrder, myProcess]);

  const priorProcess = React.useMemo(() => {
    if (!workOrder || !myProcess) return null;
    return workOrder.processes.find(
      (p) => p.sequence < myProcess.sequence && p.status !== 'COMPLETED',
    );
  }, [workOrder, myProcess]);

  // Handle Timing Actions: Start, Pause, Resume, Complete
  const handleStartProcess = async () => {
    if (!myProcess?.id) return;
    setActionLoading(true);
    try {
      const updated = await workOrderService.startProcess(workOrderId, myProcess.id);
      setWorkOrder(updated);
      toast.success(
        t('technician.alerts.processStarted', { defaultValue: 'Process started successfully' }),
      );
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('technician.errors.actionFailed', { defaultValue: 'Action failed' }),
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handlePauseProcess = async () => {
    if (!myProcess?.id) return;
    setActionLoading(true);
    try {
      const updated = await workOrderService.pauseProcess(workOrderId, myProcess.id);
      setWorkOrder(updated);
      toast.success(t('technician.alerts.processPaused', { defaultValue: 'Process paused' }));
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('technician.errors.actionFailed', { defaultValue: 'Action failed' }),
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleResumeProcess = async () => {
    if (!myProcess?.id) return;
    setActionLoading(true);
    try {
      const updated = await workOrderService.resumeProcess(workOrderId, myProcess.id);
      setWorkOrder(updated);
      toast.success(t('technician.alerts.processResumed', { defaultValue: 'Process resumed' }));
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('technician.errors.actionFailed', { defaultValue: 'Action failed' }),
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleCompleteProcess = async () => {
    if (!myProcess?.id) return;
    setActionLoading(true);
    try {
      const updated = await workOrderService.completeProcess(workOrderId, myProcess.id);
      setWorkOrder(updated);
      toast.success(
        t('technician.alerts.processCompleted', {
          defaultValue: 'Process completed! Next step notified.',
        }),
      );
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('technician.errors.actionFailed', { defaultValue: 'Action failed' }),
      );
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Note Submission
  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNote.trim()) return;

    setSubmittingNote(true);
    try {
      await workOrderService.addNote(workOrderId, newNote.trim());
      setNewNote('');
      toast.success(t('technician.alerts.noteAdded', { defaultValue: 'Note added successfully' }));
      fetchWorkOrder();
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('technician.errors.noteFailed', { defaultValue: 'Failed to add note' }),
      );
    } finally {
      setSubmittingNote(false);
    }
  };

  // Format seconds into "41s" or "2m 15s"
  const formatDurationDisplay = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    if (mins > 0) {
      return `${mins}m ${secs}s`;
    }
    return `${secs}s`;
  };

  // Find which process is currently active or next to be executed in the Work Order
  const currentWorkOrderProcessId = React.useMemo(() => {
    if (!workOrder?.processes || workOrder.processes.length === 0) return null;
    const sorted = [...workOrder.processes].sort((a, b) => a.sequence - b.sequence);
    const inProgressOrPaused = sorted.find(
      (p) => p.status === 'IN_PROGRESS' || p.status === 'PAUSED',
    );
    if (inProgressOrPaused) return inProgressOrPaused.id;
    const nextPending = sorted.find((p) => p.status !== 'COMPLETED');
    if (nextPending) return nextPending.id;
    return sorted[sorted.length - 1]?.id || null;
  }, [workOrder]);

  // Extract activity logs for the current technician only
  const currentTechnicianLogs: Array<ProcessActivityLogItem & { processName: string }> =
    React.useMemo(() => {
      if (!workOrder?.processes || !user?.id) return [];
      const logs: Array<ProcessActivityLogItem & { processName: string }> = [];
      for (const proc of workOrder.processes) {
        if (Array.isArray(proc.activityLogs)) {
          for (const al of proc.activityLogs) {
            const isMyAction = al.userId === user.id;
            const isMyStep = proc.technicianId === user.id;
            if (isMyAction || isMyStep) {
              logs.push({
                ...al,
                processName: proc.processName,
              });
            }
          }
        }
      }
      return logs.sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
      );
    }, [workOrder, user?.id]);

  return (
    <>
      <ModalShell
        isOpen={true}
        onClose={onClose}
        title={workOrder ? `WO#: ${workOrder.folioNumber}` : t('common.loading', { defaultValue: 'Loading work order details...' })}
        subtitle={t('technician.modalSubtitle', {
          defaultValue: 'Update active step status, request help, or audit logs',
        })}
        icon={<Wrench size={19} />}
        iconVariant="blue"
        headerBadge={
          workOrder ? (
            <div className="flex flex-wrap items-center gap-2">
              {workOrder.patient && (
                <StageBadge variant="blue" size="sm">
                  {workOrder.patient}
                </StageBadge>
              )}
              <button
                type="button"
                onClick={() => setIsQrModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[12px] font-bold transition-colors cursor-pointer"
              >
                <Printer size={13} />
                <span>{t('technician.printQr', { defaultValue: 'Print QR' })}</span>
              </button>
            </div>
          ) : undefined
        }
        size="4xl"
        zIndex={1050}
        bodyClassName="!p-0 flex flex-col overflow-hidden"
        footer={
          <div className="flex w-full justify-end">
            <button
              type="button"
              onClick={onClose}
              className="ui-btn-secondary w-full sm:w-auto"
            >
              {t('common.close', { defaultValue: 'Close' })}
            </button>
          </div>
        }
      >
        {loading || !workOrder ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-slate-500 dark:text-slate-400">
            <Loader2 size={28} className="animate-spin text-blue-600 dark:text-blue-400" />
            <span className="text-[13.5px] font-semibold">
              {t('common.loading', { defaultValue: 'Loading work order details...' })}
            </span>
          </div>
        ) : (
          <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
            {/* Common Fixed Process Control Bar */}
            <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-[#1E2A42] bg-slate-50/80 dark:bg-[#0C1324] shrink-0">
              <div className="flex items-center justify-between flex-wrap gap-2.5">
                {/* Left: Step Badge, Process Name, Badges, Status & Timer */}
                <div className="flex items-center flex-wrap gap-2 flex-1 min-w-[260px]">
                  {myProcess ? (
                    <>
                      <StageBadge variant="blue" size="sm">
                        {t('technician.timingPanel.stepOfSlash', {
                          current: myProcess.sequence + 1,
                          total: workOrder.processes?.length || 1,
                          defaultValue: `STEP ${myProcess.sequence + 1} / ${workOrder.processes?.length || 1}`,
                        })}
                      </StageBadge>

                      <span className="text-[15px] font-extrabold text-slate-900 dark:text-slate-100">
                        {myProcess.processName}
                      </span>

                      {(workOrder.repetitionCount || 0) > 0 && !myProcess.repetitionActive && (
                        <StageBadge variant="violet" size="sm">
                          <span className="inline-flex items-center gap-1">
                            <Repeat size={11} />
                            <span>
                              {t('repetition.repeatedBadge', {
                                count: workOrder.repetitionCount,
                                defaultValue: `Repeated (${workOrder.repetitionCount}x)`,
                              })}
                            </span>
                          </span>
                        </StageBadge>
                      )}

                      {myProcess.repetitionActive && (
                        <StageBadge variant="violet" size="sm">
                          <span className="inline-flex items-center gap-1">
                            <Repeat size={11} />
                            <span>
                              {t('repetition.activeAlertTitle', {
                                count: myProcess.repetitionCount || workOrder.repetitionCount || 1,
                                defaultValue: `Repetition Active (Cycle #${myProcess.repetitionCount || workOrder.repetitionCount || 1})`,
                              })}
                            </span>
                          </span>
                        </StageBadge>
                      )}

                      {!myProcess.repetitionActive &&
                        (myProcess.repetitionCount || 0) > 0 &&
                        !(workOrder.repetitionCount || 0) && (
                          <StageBadge variant="violet" size="sm">
                            <span className="inline-flex items-center gap-1">
                              <Repeat size={11} />
                              <span>
                                {t('repetition.repeatedBadge', {
                                  count: myProcess.repetitionCount,
                                  defaultValue: `Repeated (${myProcess.repetitionCount}x)`,
                                })}
                              </span>
                            </span>
                          </StageBadge>
                        )}

                      {myProcess.reworkActive && (
                        <StageBadge variant="rose" size="sm">
                          <span className="inline-flex items-center gap-1">
                            <RotateCcw size={11} />
                            <span>
                              {t('rework.activeAlertTitle', {
                                count: myProcess.reworkCount || 1,
                                defaultValue: `Rework Active (Cycle #${myProcess.reworkCount || 1})`,
                              })}
                            </span>
                          </span>
                        </StageBadge>
                      )}

                      {!myProcess.reworkActive && (myProcess.reworkCount || 0) > 0 && (
                        <StageBadge variant="amber" size="sm">
                          <span className="inline-flex items-center gap-1">
                            <RotateCcw size={11} />
                            <span>
                              {t('rework.repeatedBadge', {
                                count: myProcess.reworkCount,
                                defaultValue: `Reworked (${myProcess.reworkCount}x)`,
                              })}
                            </span>
                          </span>
                        </StageBadge>
                      )}

                      {/* Step Status Pill */}
                      {myProcess.status === 'COMPLETED' ? (
                        <StageBadge variant="emerald" size="sm">
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 size={12} />
                            <span>
                              {t('technician.workOrders.stepCompleted', {
                                defaultValue: 'Completed',
                              })}
                            </span>
                          </span>
                        </StageBadge>
                      ) : !isReadyToStart ? (
                        <StageBadge variant="slate" size="sm">
                          <span className="inline-flex items-center gap-1">
                            <Lock size={11} />
                            <span>
                              {t('technician.status.waitingPrevious', {
                                defaultValue: 'Waiting Previous Step',
                              })}
                            </span>
                          </span>
                        </StageBadge>
                      ) : myProcess.status === 'IN_PROGRESS' ? (
                        <StageBadge variant="emerald" size="sm" showDot>
                          <span className="inline-flex items-center gap-1.5">
                            <span>
                              {t('technician.timingPanel.inProgress', {
                                defaultValue: 'In Progress',
                              })}
                            </span>
                            <span className="font-mono font-extrabold">
                              • {formatDurationDisplay(activeDurationSec)}
                            </span>
                          </span>
                        </StageBadge>
                      ) : myProcess.status === 'PAUSED' ? (
                        <StageBadge variant="amber" size="sm">
                          <span className="inline-flex items-center gap-1.5">
                            <Pause size={11} />
                            <span>
                              {t('technician.timingPanel.paused', { defaultValue: 'Paused' })}
                            </span>
                            <span className="font-mono font-extrabold">
                              • {formatDurationDisplay(myProcess.totalActiveDuration || 0)}
                            </span>
                          </span>
                        </StageBadge>
                      ) : (
                        <StageBadge variant="blue" size="sm">
                          <span className="inline-flex items-center gap-1">
                            <Play size={10} />
                            <span>
                              {t('technician.status.notStarted', { defaultValue: 'Not Started' })}
                            </span>
                          </span>
                        </StageBadge>
                      )}
                    </>
                  ) : (
                    <span className="text-[12.5px] text-slate-500 dark:text-slate-400 font-semibold">
                      {t('technician.timingPanel.notAssigned', {
                        defaultValue: 'You are not assigned to any step on this Work Order.',
                      })}
                    </span>
                  )}
                </div>

                {/* Right: Process Control Actions */}
                {myProcess && (
                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    {myProcess.status === 'COMPLETED' ? (
                      <StageBadge variant="emerald" size="md">
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 size={14} />
                          <span>
                            {t('technician.timingPanel.completedMsg', {
                              defaultValue: 'Completed! Total active time: {{duration}}',
                              duration: formatDurationDisplay(myProcess.totalActiveDuration || 0),
                            })}
                          </span>
                        </span>
                      </StageBadge>
                    ) : !isReadyToStart ? (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#131B2E] border border-slate-200 dark:border-[#1E2A42] text-slate-500 dark:text-slate-400 text-[12px] font-semibold">
                        <Lock size={13} className="shrink-0" />
                        <span>
                          {t('technician.timingPanel.waitingPriorShort', {
                            defaultValue: 'Waiting on "{{stepName}}"',
                            stepName: priorProcess?.processName || 'prior step',
                          })}
                        </span>
                      </div>
                    ) : myProcess.status === 'NOT_STARTED' ? (
                      <button
                        type="button"
                        onClick={handleStartProcess}
                        disabled={actionLoading}
                        className="ui-btn-primary !min-h-[38px] !px-4"
                      >
                        <Play size={14} fill="currentColor" />
                        <span>
                          {t('technician.timingPanel.startProcess', {
                            defaultValue: 'Start Process',
                          })}
                        </span>
                      </button>
                    ) : myProcess.status === 'IN_PROGRESS' ? (
                      <>
                        <button
                          type="button"
                          onClick={handlePauseProcess}
                          disabled={actionLoading}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl border border-amber-500/35 bg-amber-500/12 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[12.5px] font-bold transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <Pause size={14} />
                          <span>
                            {t('technician.queue.pauseProcess', { defaultValue: 'Pause' })}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCompleteProcess}
                          disabled={actionLoading}
                          className="ui-btn-primary !min-h-[38px] !px-4 !bg-emerald-600 hover:!bg-emerald-700 !border-emerald-600"
                        >
                          <CheckCircle2 size={14} />
                          <span>
                            {t('technician.queue.completeProcess', { defaultValue: 'Complete' })}
                          </span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={handleResumeProcess}
                          disabled={actionLoading}
                          className="ui-btn-primary !min-h-[38px] !px-3.5"
                        >
                          <Play size={14} fill="currentColor" />
                          <span>
                            {t('technician.queue.resumeProcess', { defaultValue: 'Resume' })}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCompleteProcess}
                          disabled={actionLoading}
                          className="ui-btn-primary !min-h-[38px] !px-4 !bg-emerald-600 hover:!bg-emerald-700 !border-emerald-600"
                        >
                          <CheckCircle2 size={14} />
                          <span>
                            {t('technician.queue.completeProcess', { defaultValue: 'Complete' })}
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Compact Repetition Active Banner */}
              {(workOrder?.repetitionActive || myProcess?.repetitionActive) && (
                <div className="mt-2.5">
                  <AlertBanner
                    variant="info"
                    icon={<Repeat size={15} />}
                    title={t('repetition.activeAlertTitle', {
                      count: workOrder.repetitionCount || 1,
                      defaultValue: `Repetition Active (Cycle #${workOrder.repetitionCount || 1})`,
                    })}
                    description={t('repetition.activeAlertDesc', {
                      defaultValue:
                        'This work order was flagged for full repetition and restarted from Step 1.',
                    })}
                  />
                </div>
              )}

              {/* Compact Rework Active Banner */}
              {myProcess?.reworkActive && (
                <div className="mt-2">
                  <AlertBanner
                    variant="danger"
                    title={t('rework.activeAlertTitle', {
                      count: myProcess.reworkCount || 1,
                      defaultValue: `Rework Active (Cycle #${myProcess.reworkCount || 1})`,
                    })}
                    description={t('rework.activeAlertDesc', {
                      defaultValue:
                        'This step was flagged for rework during verification. Please re-perform the procedure and complete it to return the order for verification.',
                    })}
                  />
                </div>
              )}
            </div>

            {/* Tab Navigation Bar */}
            <div className="px-4 sm:px-6 py-2.5 border-b border-hairline-border bg-light-surface-container-low shrink-0">
              <SegmentedTabs<'general' | 'process' | 'chat'>
                value={activeTab}
                onChange={setActiveTab}
                items={[
                  {
                    key: 'general',
                    label: t('technician.tabs.generalInfo', { defaultValue: 'General Information' }),
                    icon: <ClipboardList size={14} />,
                  },
                  {
                    key: 'process',
                    label: t('technician.tabs.processAudit', { defaultValue: 'Process & Audit' }),
                    icon: <Activity size={14} />,
                  },
                  {
                    key: 'chat',
                    label: t('technician.tabs.chat', { defaultValue: 'Chat' }),
                    icon: <MessageSquare size={14} />,
                  },
                ]}
              />
            </div>

            {/* Scrollable Tab Body */}
            <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 bg-slate-50/50 dark:bg-[#091020] bento-thin-scroll">
              {activeTab === 'general' && (
                <div className="flex flex-col gap-5">
                  {/* Metadata Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-white dark:bg-[#131B2E] p-4 sm:p-5 shadow-bento">
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {t('technician.createdOn', { defaultValue: 'CREATED ON' })}
                      </span>
                      <div className="flex items-center gap-1.5 mt-1.5 text-[13.5px] font-semibold text-slate-900 dark:text-slate-100">
                        <Calendar size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />
                        <span>{formatDate(workOrder.createdAt)}</span>
                      </div>
                    </div>

                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {t('technician.deliveryDateUpper', { defaultValue: 'DELIVERY DATE' })}
                      </span>
                      <div
                        className={`flex items-center gap-1.5 mt-1.5 text-[13.5px] font-semibold ${
                          workOrder.deliveryDate
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-400'
                        }`}
                      >
                        <Calendar size={14} className="shrink-0" />
                        <span>
                          {workOrder.deliveryDate ? formatDate(workOrder.deliveryDate) : '—'}
                        </span>
                      </div>
                    </div>

                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {t('technician.doctor', { defaultValue: 'DOCTOR' })}
                      </span>
                      <div className="mt-1.5 min-w-0">
                        <UserRoleBadge
                          role="doctor"
                          name={workOrder.doctor?.name || '—'}
                          subtext={workOrder.doctor?.clinicName || undefined}
                          style={{ flexWrap: 'wrap', maxWidth: '100%' }}
                        />
                      </div>
                    </div>

                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {t('technician.prosthesis', { defaultValue: 'Prosthesis' })}
                      </span>
                      <div className="mt-1.5 text-[13.5px] font-semibold text-slate-900 dark:text-slate-100 break-words">
                        {workOrder.prosthesisType?.name || '—'}
                      </div>
                    </div>

                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {t('technician.colorShade', { defaultValue: 'COLOR / SHADE' })}
                      </span>
                      <div className="mt-1.5">
                        <StageBadge variant="slate" size="sm">
                          {workOrder.color || 'A1'}
                        </StageBadge>
                      </div>
                    </div>

                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {t('technician.boxNumber', { defaultValue: 'BOX NUMBER' })}
                      </span>
                      <div className="mt-1.5">
                        <StageBadge variant="slate" size="sm" mono>
                          {workOrder.boxNumber || '—'}
                        </StageBadge>
                      </div>
                    </div>
                  </div>

                  {/* Dental Spec / Instructions */}
                  <div className="rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-white dark:bg-[#131B2E] p-4 shadow-bento">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                      {t('technician.dentalSpec', { defaultValue: 'DENTAL SPEC / INSTRUCTIONS' })}
                    </div>
                    <div className="rounded-xl bg-slate-50/70 dark:bg-[#0C1324] border border-slate-200 dark:border-[#1E2A42] px-4 py-3 text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed">
                      {workOrder.specification ||
                        t('common.noSpecifications', {
                          defaultValue: 'No specifications provided.',
                        })}
                    </div>
                  </div>

                  {/* Accordion: Notes History */}
                  <div className="rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-white dark:bg-[#131B2E] overflow-hidden shadow-bento">
                    <button
                      type="button"
                      onClick={() => setIsNotesOpen(!isNotesOpen)}
                      className="w-full px-4 sm:px-5 py-3.5 bg-transparent border-0 flex items-center justify-between cursor-pointer text-slate-900 dark:text-slate-100 font-bold text-[14px] hover:bg-slate-50/60 dark:hover:bg-[#0C1324]/50 transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <FileText size={16} className="text-blue-600 dark:text-blue-400" />
                        <span>
                          {t('technician.notesHistory', { defaultValue: 'Notes History' })}
                        </span>
                        <StageBadge variant="blue" size="sm">
                          {(workOrder.notesHistory?.length || 0) + (workOrder.notes ? 1 : 0)}
                        </StageBadge>
                      </div>
                      {isNotesOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>

                    {isNotesOpen && (
                      <div className="px-4 sm:px-5 pb-5 border-t border-slate-200 dark:border-[#1E2A42]">
                        {/* Admin Notes Box */}
                        {workOrder.notes && (
                          <div className="mt-4">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                              {t('technician.adminNotes', { defaultValue: 'ADMIN NOTES' })}
                            </div>
                            <div className="rounded-xl bg-sky-500/8 border border-sky-500/25 px-4 py-3 text-[13px] text-sky-800 dark:text-sky-200">
                              {workOrder.notes}
                            </div>
                          </div>
                        )}

                        {/* Notes History Items */}
                        <div className="mt-4">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                            {t('technician.notesList', { defaultValue: 'Notes History' })}
                          </div>

                          {workOrder.notesHistory && workOrder.notesHistory.length > 0 ? (
                            <div className="flex flex-col gap-2.5">
                              {workOrder.notesHistory.map((note) => (
                                <div
                                  key={note.id}
                                  className="rounded-xl bg-slate-50/70 dark:bg-[#0C1324] border border-slate-200 dark:border-[#1E2A42] px-4 py-3"
                                >
                                  <div className="flex flex-wrap justify-between items-center gap-2 mb-1.5">
                                    <UserRoleBadge
                                      role={
                                        note.doctor
                                          ? 'doctor'
                                          : note.userId && note.userId === workOrder.createdById
                                          ? 'admin'
                                          : 'technician'
                                      }
                                      name={note.doctor?.name || note.user?.name || 'User'}
                                    />
                                    <span className="text-[12px] text-slate-500 dark:text-slate-400">
                                      {formatDate(note.createdAt)}, {formatTime(note.createdAt)}
                                    </span>
                                  </div>
                                  <p className="m-0 text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed">
                                    {note.note}
                                  </p>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="text-[12px] text-slate-500 dark:text-slate-400 italic py-2">
                              {t('technician.noNotesYet', {
                                defaultValue: 'No additional notes added yet.',
                              })}
                            </div>
                          )}
                        </div>

                        {/* Add Note Form */}
                        <form
                          onSubmit={handleAddNote}
                          className="mt-4 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center"
                        >
                          <input
                            type="text"
                            className="ui-input flex-1 min-w-0"
                            value={newNote}
                            onChange={(e) => setNewNote(e.target.value)}
                            placeholder={t('technician.typeNotePlaceholder', {
                              defaultValue: 'Type a note...',
                            })}
                            disabled={submittingNote}
                          />
                          <button
                            type="submit"
                            disabled={submittingNote || !newNote.trim()}
                            className="ui-btn-primary shrink-0"
                          >
                            <Send size={13} />
                            <span>
                              {t('technician.addNoteBtn', { defaultValue: '+ Add Note' })}
                            </span>
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'process' && (
                <div className="flex flex-col gap-5">
                  {/* Workflow Stepper Sequence */}
                  <div className="rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-white dark:bg-[#131B2E] p-4 sm:p-5 shadow-bento">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-4 flex items-center gap-1.5">
                      <Activity size={14} />
                      <span>
                        {t('technician.workflowSequence', {
                          defaultValue: 'WORKFLOW STEPPER SEQUENCE',
                        })}
                      </span>
                    </div>

                    <div className="flex flex-col">
                      {workOrder.processes.map((proc, index) => {
                        const isCompleted = proc.status === 'COMPLETED';
                        const isCurrentWorkOrderProcess = proc.id === currentWorkOrderProcessId;
                        const isAssignedToMe = proc.technicianId === user?.id;
                        const isExt = proc.processType === 'EXTERNAL_VERIFICATION';
                        const isInt =
                          proc.processType === 'INTERNAL_VERIFICATION' || proc.isVerification;

                        const priorDone = workOrder.processes
                          .filter((p) => p.sequence < proc.sequence)
                          .every((p) => p.status === 'COMPLETED');
                        const isLocked = !priorDone && !isCompleted;

                        return (
                          <div
                            key={proc.id || index}
                            className={`flex items-center gap-4 relative ${
                              index < workOrder.processes.length - 1 ? 'pb-4' : ''
                            }`}
                          >
                            {/* Stepper Node Column */}
                            <div className="flex flex-col items-center relative w-8 shrink-0">
                              <div
                                className={`w-8 h-8 rounded-full flex items-center justify-center text-[13px] font-bold z-[2] border-2 ${
                                  isCompleted
                                    ? 'bg-emerald-500 border-emerald-500 text-white'
                                    : isCurrentWorkOrderProcess
                                      ? 'bg-sky-50 dark:bg-[#0C1324] border-sky-600 text-sky-600 dark:text-sky-400 ring-4 ring-sky-400/20'
                                      : isLocked
                                        ? 'bg-slate-50 dark:bg-[#0C1324] border-slate-300 dark:border-[#1E2A42] text-slate-400'
                                        : 'bg-white dark:bg-[#131B2E] border-slate-300 dark:border-[#1E2A42] text-slate-800 dark:text-slate-100'
                                }`}
                              >
                                {isCompleted ? (
                                  <CheckCircle2 size={16} />
                                ) : isLocked ? (
                                  <Lock size={13} />
                                ) : (
                                  proc.sequence + 1
                                )}
                              </div>

                              {index < workOrder.processes.length - 1 && (
                                <div
                                  className={`absolute top-8 -bottom-4 w-[2px] z-[1] ${
                                    isCompleted
                                      ? 'bg-emerald-500'
                                      : 'bg-slate-200 dark:bg-[#1E2A42]'
                                  }`}
                                />
                              )}
                            </div>

                            {/* Step Details Card */}
                            <div
                              className={`flex-1 flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 rounded-xl border border-l-4 transition-all ${
                                isCurrentWorkOrderProcess
                                  ? 'bg-sky-500/5 border-sky-400/50 border-l-sky-600'
                                  : isExt
                                    ? 'bg-slate-50/70 dark:bg-[#0C1324] border-teal-500/30 border-l-teal-600'
                                    : isInt
                                      ? 'bg-slate-50/70 dark:bg-[#0C1324] border-amber-500/30 border-l-amber-500'
                                      : 'bg-slate-50/70 dark:bg-[#0C1324] border-slate-200 dark:border-[#1E2A42]'
                              }`}
                            >
                              <div className="flex-1 min-w-[200px]">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-[14px] font-bold text-slate-900 dark:text-slate-100">
                                    {proc.processName}
                                  </span>
                                  <VerificationBadge
                                    type={proc.processType}
                                    isVerification={proc.isVerification}
                                  />
                                  {isAssignedToMe && (
                                    <StageBadge variant="emerald" size="sm">
                                      {t('technician.assignedToMe', {
                                        defaultValue: 'Assigned to Me',
                                      })}
                                    </StageBadge>
                                  )}
                                  {proc.repetitionActive && (
                                    <StageBadge variant="violet" size="sm">
                                      <span className="inline-flex items-center gap-1">
                                        <Repeat size={11} />
                                        <span>
                                          {t('repetition.activeAlertTitle', {
                                            count: proc.repetitionCount || 1,
                                            defaultValue: `Repetition Active (Cycle #${proc.repetitionCount || 1})`,
                                          })}
                                        </span>
                                      </span>
                                    </StageBadge>
                                  )}
                                  {!proc.repetitionActive && (proc.repetitionCount || 0) > 0 && (
                                    <StageBadge variant="violet" size="sm">
                                      <span className="inline-flex items-center gap-1">
                                        <Repeat size={11} />
                                        <span>
                                          {t('repetition.repeatedBadge', {
                                            count: proc.repetitionCount,
                                            defaultValue: `Repeated (${proc.repetitionCount}x)`,
                                          })}
                                        </span>
                                      </span>
                                    </StageBadge>
                                  )}
                                  {proc.reworkActive && (
                                    <StageBadge variant="rose" size="sm">
                                      <span className="inline-flex items-center gap-1">
                                        <RotateCcw size={11} />
                                        <span>
                                          {t('rework.activeAlertTitle', {
                                            count: proc.reworkCount || 1,
                                            defaultValue: `Rework Active (Cycle #${proc.reworkCount || 1})`,
                                          })}
                                        </span>
                                      </span>
                                    </StageBadge>
                                  )}
                                  {!proc.reworkActive && (proc.reworkCount || 0) > 0 && (
                                    <StageBadge variant="amber" size="sm">
                                      <span className="inline-flex items-center gap-1">
                                        <RotateCcw size={11} />
                                        <span>
                                          {t('rework.repeatedBadge', {
                                            count: proc.reworkCount,
                                            defaultValue: `Reworked (${proc.reworkCount}x)`,
                                          })}
                                        </span>
                                      </span>
                                    </StageBadge>
                                  )}
                                </div>
                                <div className="mt-1.5 text-[12px] text-slate-500 dark:text-slate-400">
                                  {isExt ? (
                                    <UserRoleBadge
                                      role="doctor"
                                      name={
                                        proc.doctor?.name ||
                                        workOrder.doctor?.name ||
                                        t('workOrders.assignedDoctor', { defaultValue: 'Doctor' })
                                      }
                                    />
                                  ) : isInt ? (
                                    <UserRoleBadge
                                      role="admin"
                                      name={
                                        proc.technician?.name ||
                                        t('roles.labAdmin', { defaultValue: 'Lab Admin' })
                                      }
                                    />
                                  ) : proc.technician?.name ? (
                                    <UserRoleBadge role="technician" name={proc.technician.name} />
                                  ) : (
                                    <span className="italic text-slate-400">
                                      {t('technician.unassigned', { defaultValue: 'Unassigned' })}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {proc.totalActiveDuration && proc.totalActiveDuration > 0 ? (
                                <div className="text-[12px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1 shrink-0 font-mono">
                                  <Clock size={13} />
                                  <span>{formatDurationDisplay(proc.totalActiveDuration)}</span>
                                </div>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Process Activity & Audit Log */}
                  <div className="rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-white dark:bg-[#131B2E] p-4 sm:p-5 shadow-bento">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-4 flex items-center gap-1.5">
                      <Clock size={14} />
                      <span>
                        {t('technician.auditLog.title', {
                          defaultValue: 'PROCESS ACTIVITY & AUDIT LOG',
                        })}
                      </span>
                    </div>

                    {currentTechnicianLogs.length > 0 ? (
                      <div className="flex flex-col gap-4">
                        {currentTechnicianLogs.map((log) => {
                          const { actionTitle, dotColor, notesText, isRework } = formatAuditLog(
                            log,
                            t,
                            i18n.language,
                            log.processName,
                          );

                          return (
                            <div key={log.id} className="flex items-start gap-3">
                              <span
                                style={{
                                  backgroundColor: dotColor,
                                  boxShadow: isRework
                                    ? '0 0 0 3px rgba(239, 68, 68, 0.25)'
                                    : undefined,
                                }}
                                className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap justify-between items-center gap-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      className="text-[13px] font-bold"
                                      style={{ color: dotColor }}
                                    >
                                      {actionTitle}
                                    </span>
                                    {log.processName && (
                                      <StageBadge variant={isRework ? 'rose' : 'slate'} size="sm">
                                        {log.processName}
                                      </StageBadge>
                                    )}
                                  </div>
                                  <span className="text-[12px] text-slate-500 dark:text-slate-400">
                                    {formatTime(log.timestamp)}
                                  </span>
                                </div>
                                <div
                                  className={`text-[12px] mt-1 ${
                                    isRework
                                      ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                      : 'text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {notesText}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-[12px] text-slate-500 dark:text-slate-400 italic">
                        {t('technician.auditLog.noLogsForTech', {
                          defaultValue: 'No activity recorded yet for your steps.',
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'chat' && (
                <WorkOrderChatTab
                  workOrderId={workOrderId}
                  workOrder={workOrder}
                  onMessageSent={onRefresh}
                />
              )}
            </div>
          </div>
        )}
      </ModalShell>

      {/* Print QR Modal */}
      {isQrModalOpen && workOrder && (
        <PrintQrModal workOrder={workOrder} onClose={() => setIsQrModalOpen(false)} />
      )}
    </>
  );
};
