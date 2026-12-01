import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X,
  Printer,
  Calendar,
  User as UserIcon,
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
  AlertTriangle,
  RotateCcw,
  Repeat,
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
      toast.error(err?.response?.data?.message || t('technician.errors.loadFailed', { defaultValue: 'Failed to load work order' }));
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
      toast.success(t('technician.alerts.processStarted', { defaultValue: 'Process started successfully' }));
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('technician.errors.actionFailed', { defaultValue: 'Action failed' }));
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
      toast.error(err?.response?.data?.message || t('technician.errors.actionFailed', { defaultValue: 'Action failed' }));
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
      toast.error(err?.response?.data?.message || t('technician.errors.actionFailed', { defaultValue: 'Action failed' }));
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
      toast.success(t('technician.alerts.processCompleted', { defaultValue: 'Process completed! Next step notified.' }));
      if (onRefresh) onRefresh();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('technician.errors.actionFailed', { defaultValue: 'Action failed' }));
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
      toast.error(err?.response?.data?.message || t('technician.errors.noteFailed', { defaultValue: 'Failed to add note' }));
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

  // Find which process is currently active or next to be executed in the Work Order (Requirement 2)
  const currentWorkOrderProcessId = React.useMemo(() => {
    if (!workOrder?.processes || workOrder.processes.length === 0) return null;
    const sorted = [...workOrder.processes].sort((a, b) => a.sequence - b.sequence);
    // 1. Any step in progress or paused is active
    const inProgressOrPaused = sorted.find((p) => p.status === 'IN_PROGRESS' || p.status === 'PAUSED');
    if (inProgressOrPaused) return inProgressOrPaused.id;
    // 2. First uncompleted step
    const nextPending = sorted.find((p) => p.status !== 'COMPLETED');
    if (nextPending) return nextPending.id;
    // 3. If all completed, the last completed step
    return sorted[sorted.length - 1]?.id || null;
  }, [workOrder]);

  // Extract activity logs for the current technician only (Requirement 3)
  const currentTechnicianLogs: Array<ProcessActivityLogItem & { processName: string }> = React.useMemo(() => {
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
    return logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [workOrder, user?.id]);

  if (loading || !workOrder) {
    return (
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
        }}
      >
        <div
          style={{
            backgroundColor: 'var(--bg-card)',
            padding: '32px',
            borderRadius: '16px',
            color: 'var(--primary-600)',
            fontWeight: 600,
          }}
        >
          {t('common.loading', { defaultValue: 'Loading work order details...' })}
        </div>
      </div>
    );
  }

  return (
    <div
      className="modal-overlay technician-wo-overlay"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: '16px',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-content technician-wo-modal view-wo-modal"
        style={{
          backgroundColor: 'var(--bg-modal, var(--bg-card))',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '900px',
          maxHeight: '92dvh',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          border: '1px solid var(--border-color)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          className="view-wo-header"
          style={{
            padding: '18px 24px 14px',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            backgroundColor: 'var(--bg-card)',
            flexShrink: 0,
            position: 'sticky',
            top: 0,
            zIndex: 10,
          }}
        >
          <div className="view-wo-header-info">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h2
                style={{
                  margin: 0,
                  fontSize: '20px',
                  fontWeight: 800,
                  color: 'var(--text-heading)',
                  fontFamily: 'var(--font-heading)',
                }}
              >
                WO#: {workOrder.folioNumber}
              </h2>
              {workOrder.patient && (
                <span
                  style={{
                    backgroundColor: 'var(--badge-info-bg)',
                    color: 'var(--badge-info-text, #0284c7)',
                    padding: '2px 10px',
                    borderRadius: '6px',
                    fontSize: '13px',
                    fontWeight: 600,
                  }}
                >
                  {workOrder.patient}
                </span>
              )}
              <button
                type="button"
                onClick={() => setIsQrModalOpen(true)}
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  border: '1px solid #38bdf8',
                  backgroundColor: 'var(--badge-info-bg)',
                  color: 'var(--badge-info-text, #0284c7)',
                  fontSize: '12px',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  cursor: 'pointer',
                }}
              >
                <Printer size={13} />
                <span>{t('technician.printQr', { defaultValue: 'Print QR' })}</span>
              </button>
            </div>
            <p style={{ margin: '5px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
              {t('technician.modalSubtitle', { defaultValue: 'Update active step status, request help, or audit logs' })}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--text-muted)',
              padding: '6px',
              borderRadius: '8px',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Common Fixed Process Control Section (Visible across all tabs) */}
        <div
          className="technician-common-control-bar"
          style={{
            padding: '12px 24px',
            borderBottom: '1px solid var(--border-color)',
            backgroundColor: 'var(--bg-surface-muted, var(--bg-surface))',
            flexShrink: 0,
          }}
        >
          <div
            className="technician-common-control-row"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px 14px',
            }}
          >
            {/* Left: Step Badge, Process Name, Badges, Status & Timer */}
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', flex: '1 1 320px', minWidth: 0 }}>
              {myProcess ? (
                <>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      letterSpacing: '0.03em',
                      padding: '3px 9px',
                      borderRadius: '6px',
                      backgroundColor: 'var(--badge-info-bg)',
                      color: 'var(--badge-info-text, #0284c7)',
                      border: '1px solid rgba(2, 132, 199, 0.22)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {t('technician.timingPanel.stepOfSlash', {
                      current: myProcess.sequence + 1,
                      total: workOrder.processes?.length || 1,
                      defaultValue: `STEP ${myProcess.sequence + 1} / ${workOrder.processes?.length || 1}`,
                    })}
                  </span>

                  <span style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
                    {myProcess.processName}
                  </span>

                  {(workOrder.repetitionCount || 0) > 0 && !myProcess.repetitionActive && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        backgroundColor: 'rgba(139, 92, 246, 0.12)',
                        color: '#7c3aed',
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        border: '1px solid rgba(139, 92, 246, 0.28)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Repeat size={11} />
                      <span>
                        {t('repetition.repeatedBadge', {
                          count: workOrder.repetitionCount,
                          defaultValue: `Repeated (${workOrder.repetitionCount}x)`,
                        })}
                      </span>
                    </span>
                  )}

                  {myProcess.repetitionActive && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        backgroundColor: 'rgba(139, 92, 246, 0.15)',
                        color: '#6d28d9',
                        fontSize: '11px',
                        fontWeight: 800,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        border: '1px solid rgba(139, 92, 246, 0.35)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Repeat size={11} />
                      <span>
                        {t('repetition.activeAlertTitle', {
                          count: myProcess.repetitionCount || workOrder.repetitionCount || 1,
                          defaultValue: `Repetition Active (Cycle #${myProcess.repetitionCount || workOrder.repetitionCount || 1})`,
                        })}
                      </span>
                    </span>
                  )}

                  {!myProcess.repetitionActive && (myProcess.repetitionCount || 0) > 0 && !(workOrder.repetitionCount || 0) && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        backgroundColor: 'rgba(139, 92, 246, 0.12)',
                        color: '#7c3aed',
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        border: '1px solid rgba(139, 92, 246, 0.28)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Repeat size={11} />
                      <span>
                        {t('repetition.repeatedBadge', {
                          count: myProcess.repetitionCount,
                          defaultValue: `Repeated (${myProcess.repetitionCount}x)`,
                        })}
                      </span>
                    </span>
                  )}

                  {myProcess.reworkActive && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        backgroundColor: 'rgba(239, 68, 68, 0.12)',
                        color: 'var(--rose-600)',
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        border: '1px solid rgba(239, 68, 68, 0.28)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <RotateCcw size={11} />
                      <span>
                        {t('rework.activeAlertTitle', {
                          count: myProcess.reworkCount || 1,
                          defaultValue: `Rework Active (Cycle #${myProcess.reworkCount || 1})`,
                        })}
                      </span>
                    </span>
                  )}

                  {!myProcess.reworkActive && (myProcess.reworkCount || 0) > 0 && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        backgroundColor: 'rgba(245, 158, 11, 0.12)',
                        color: '#d97706',
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        border: '1px solid rgba(245, 158, 11, 0.28)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <RotateCcw size={11} />
                      <span>
                        {t('rework.repeatedBadge', {
                          count: myProcess.reworkCount,
                          defaultValue: `Reworked (${myProcess.reworkCount}x)`,
                        })}
                      </span>
                    </span>
                  )}

                  {/* Step Status Pill */}
                  {myProcess.status === 'COMPLETED' ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        backgroundColor: 'var(--badge-success-bg)',
                        color: 'var(--badge-success-text, #15803d)',
                        fontSize: '11.5px',
                        fontWeight: 700,
                        padding: '3px 10px',
                        borderRadius: '999px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <CheckCircle2 size={12} />
                      <span>{t('technician.workOrders.stepCompleted', { defaultValue: 'Completed' })}</span>
                    </span>
                  ) : !isReadyToStart ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        backgroundColor: 'var(--bg-surface-hover)',
                        color: 'var(--text-muted)',
                        fontSize: '11.5px',
                        fontWeight: 700,
                        padding: '3px 10px',
                        borderRadius: '999px',
                        border: '1px solid var(--border-color)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Lock size={11} />
                      <span>{t('technician.status.waitingPrevious', { defaultValue: 'Waiting Previous Step' })}</span>
                    </span>
                  ) : myProcess.status === 'IN_PROGRESS' ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        backgroundColor: 'var(--badge-success-bg)',
                        color: 'var(--badge-success-text, #059669)',
                        fontSize: '11.5px',
                        fontWeight: 700,
                        padding: '3px 10px',
                        borderRadius: '999px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <span
                        style={{
                          width: '7px',
                          height: '7px',
                          borderRadius: '50%',
                          backgroundColor: '#10b981',
                          display: 'inline-block',
                          animation: 'pulse 1.5s infinite',
                        }}
                      />
                      <span>{t('technician.timingPanel.inProgress', { defaultValue: 'In Progress' })}</span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 800 }}>
                        • {formatDurationDisplay(activeDurationSec)}
                      </span>
                    </span>
                  ) : myProcess.status === 'PAUSED' ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        backgroundColor: 'var(--badge-warning-bg)',
                        color: 'var(--badge-warning-text, #b45309)',
                        fontSize: '11.5px',
                        fontWeight: 700,
                        padding: '3px 10px',
                        borderRadius: '999px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Pause size={11} />
                      <span>{t('technician.timingPanel.paused', { defaultValue: 'Paused' })}</span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 800 }}>
                        • {formatDurationDisplay(myProcess.totalActiveDuration || 0)}
                      </span>
                    </span>
                  ) : (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        backgroundColor: 'var(--badge-info-bg)',
                        color: 'var(--badge-info-text, #0284c7)',
                        fontSize: '11.5px',
                        fontWeight: 700,
                        padding: '3px 10px',
                        borderRadius: '999px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Play size={10} />
                      <span>{t('technician.status.notStarted', { defaultValue: 'Not Started' })}</span>
                    </span>
                  )}
                </>
              ) : (
                <span style={{ fontSize: '12.5px', color: 'var(--text-muted)', fontWeight: 600 }}>
                  {t('technician.timingPanel.notAssigned', { defaultValue: 'You are not assigned to any step on this Work Order.' })}
                </span>
              )}
            </div>

            {/* Right: Process Control Actions */}
            {myProcess && (
              <div
                className="technician-common-control-actions"
                style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flexShrink: 0 }}
              >
                {myProcess.status === 'COMPLETED' ? (
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 12px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--badge-success-bg)',
                      color: 'var(--badge-success-text, #15803d)',
                      fontSize: '12.5px',
                      fontWeight: 700,
                    }}
                  >
                    <CheckCircle2 size={14} />
                    <span>
                      {t('technician.timingPanel.completedMsg', {
                        defaultValue: 'Completed! Total active time: {{duration}}',
                        duration: formatDurationDisplay(myProcess.totalActiveDuration || 0),
                      })}
                    </span>
                  </div>
                ) : !isReadyToStart ? (
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 12px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-color)',
                      color: 'var(--text-muted)',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  >
                    <Lock size={13} style={{ color: '#94a3b8', flexShrink: 0 }} />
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
                    style={{
                      padding: '8px 18px',
                      background: 'linear-gradient(135deg, #2563eb, #0284c7)',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '9px',
                      fontSize: '13px',
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '7px',
                      cursor: actionLoading ? 'not-allowed' : 'pointer',
                      opacity: actionLoading ? 0.7 : 1,
                      boxShadow: '0 2px 8px rgba(37, 99, 235, 0.25)',
                    }}
                  >
                    <Play size={14} fill="currentColor" />
                    <span>{t('technician.timingPanel.startProcess', { defaultValue: 'Start Process' })}</span>
                  </button>
                ) : myProcess.status === 'IN_PROGRESS' ? (
                  <>
                    <button
                      type="button"
                      onClick={handlePauseProcess}
                      disabled={actionLoading}
                      style={{
                        padding: '8px 14px',
                        backgroundColor: 'var(--badge-warning-bg)',
                        color: 'var(--badge-warning-text, #d97706)',
                        border: '1px solid rgba(245, 158, 11, 0.35)',
                        borderRadius: '9px',
                        fontSize: '12.5px',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        cursor: actionLoading ? 'not-allowed' : 'pointer',
                        opacity: actionLoading ? 0.7 : 1,
                      }}
                    >
                      <Pause size={14} />
                      <span>{t('technician.queue.pauseProcess', { defaultValue: 'Pause' })}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCompleteProcess}
                      disabled={actionLoading}
                      style={{
                        padding: '8px 16px',
                        background: 'linear-gradient(135deg, #059669, #10b981)',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '9px',
                        fontSize: '12.5px',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        cursor: actionLoading ? 'not-allowed' : 'pointer',
                        opacity: actionLoading ? 0.7 : 1,
                        boxShadow: '0 2px 6px rgba(16, 185, 129, 0.25)',
                      }}
                    >
                      <CheckCircle2 size={14} />
                      <span>{t('technician.queue.completeProcess', { defaultValue: 'Complete' })}</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleResumeProcess}
                      disabled={actionLoading}
                      style={{
                        padding: '8px 14px',
                        background: 'linear-gradient(135deg, #0284c7, #0ea5e9)',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '9px',
                        fontSize: '12.5px',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        cursor: actionLoading ? 'not-allowed' : 'pointer',
                        opacity: actionLoading ? 0.7 : 1,
                        boxShadow: '0 2px 6px rgba(2, 132, 199, 0.25)',
                      }}
                    >
                      <Play size={14} fill="currentColor" />
                      <span>{t('technician.queue.resumeProcess', { defaultValue: 'Resume' })}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCompleteProcess}
                      disabled={actionLoading}
                      style={{
                        padding: '8px 16px',
                        background: 'linear-gradient(135deg, #059669, #10b981)',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '9px',
                        fontSize: '12.5px',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        cursor: actionLoading ? 'not-allowed' : 'pointer',
                        opacity: actionLoading ? 0.7 : 1,
                        boxShadow: '0 2px 6px rgba(16, 185, 129, 0.25)',
                      }}
                    >
                      <CheckCircle2 size={14} />
                      <span>{t('technician.queue.completeProcess', { defaultValue: 'Complete' })}</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Compact Repetition Active Banner */}
          {(workOrder?.repetitionActive || myProcess?.repetitionActive) && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '9px 12px',
                borderRadius: '8px',
                backgroundColor: 'rgba(139, 92, 246, 0.09)',
                border: '1px solid rgba(139, 92, 246, 0.28)',
                marginTop: '10px',
                fontSize: '12px',
                lineHeight: 1.4,
              }}
            >
              <Repeat size={15} style={{ color: '#7c3aed', flexShrink: 0 }} />
              <div style={{ color: 'var(--text-main)' }}>
                <strong style={{ color: '#6d28d9' }}>
                  {t('repetition.activeAlertTitle', {
                    count: workOrder.repetitionCount || 1,
                    defaultValue: `Repetition Active (Cycle #${workOrder.repetitionCount || 1})`,
                  })}
                  :
                </strong>{' '}
                {t('repetition.activeAlertDesc', {
                  defaultValue: 'This work order was flagged for full repetition and restarted from Step 1.',
                })}
              </div>
            </div>
          )}

          {/* Compact Rework Active Banner */}
          {myProcess?.reworkActive && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '9px 12px',
                borderRadius: '8px',
                backgroundColor: 'rgba(239, 68, 68, 0.09)',
                border: '1px solid rgba(239, 68, 68, 0.28)',
                marginTop: '8px',
                fontSize: '12px',
                lineHeight: 1.4,
              }}
            >
              <AlertTriangle size={15} style={{ color: 'var(--rose-600)', flexShrink: 0 }} />
              <div style={{ color: 'var(--text-main)' }}>
                <strong style={{ color: 'var(--rose-600)' }}>
                  {t('rework.activeAlertTitle', {
                    count: myProcess.reworkCount || 1,
                    defaultValue: `Rework Active (Cycle #${myProcess.reworkCount || 1})`,
                  })}
                  :
                </strong>{' '}
                {t('rework.activeAlertDesc', {
                  defaultValue: 'This step was flagged for rework during verification. Please re-perform the procedure and complete it to return the order for verification.',
                })}
              </div>
            </div>
          )}
        </div>

        {/* Tab Navigation */}
        <div
          className="tabs-header-scrollable"
          style={{
            display: 'flex',
            padding: '0 24px',
            borderBottom: '1px solid var(--border-color)',
            backgroundColor: 'var(--bg-card)',
            gap: '24px',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('general')}
            style={{
              padding: '12px 4px',
              border: 'none',
              background: 'transparent',
              fontSize: '14px',
              fontWeight: activeTab === 'general' ? 700 : 500,
              color: activeTab === 'general' ? 'var(--primary-600)' : 'var(--text-muted)',
              borderBottom: activeTab === 'general' ? '2px solid var(--primary-600)' : '2px solid transparent',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            {t('technician.tabs.generalInfo', { defaultValue: 'General Information' })}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('process')}
            style={{
              padding: '12px 4px',
              border: 'none',
              background: 'transparent',
              fontSize: '14px',
              fontWeight: activeTab === 'process' ? 700 : 500,
              color: activeTab === 'process' ? 'var(--primary-600)' : 'var(--text-muted)',
              borderBottom: activeTab === 'process' ? '2px solid var(--primary-600)' : '2px solid transparent',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            {t('technician.tabs.processAudit', { defaultValue: 'Process & Audit' })}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            style={{
              padding: '12px 4px',
              border: 'none',
              background: 'transparent',
              fontSize: '14px',
              fontWeight: activeTab === 'chat' ? 700 : 500,
              color: activeTab === 'chat' ? 'var(--primary-600)' : 'var(--text-muted)',
              borderBottom: activeTab === 'chat' ? '2px solid var(--primary-600)' : '2px solid transparent',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            {t('technician.tabs.chat', { defaultValue: 'Chat' })}
          </button>
        </div>

        {/* Modal Scrollable Body (Tab Contents) */}
        <div
          className="modal-body view-wo-body technician-wo-body"
          style={{
            padding: '20px 24px 24px',
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
            flex: '1 1 auto',
            minHeight: 0,
            backgroundColor: 'var(--bg-app)',
          }}
        >
          {activeTab === 'general' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Metadata Grid (Balanced 3-column layout, zero overlap) */}
              <div
                className="technician-wo-meta-grid"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  padding: '18px 20px',
                  borderRadius: '12px',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.03em' }}>
                    {t('technician.createdOn', { defaultValue: 'CREATED ON' })}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '5px', fontSize: '13.5px', fontWeight: 600, color: 'var(--text-main)' }}>
                    <Calendar size={14} style={{ color: 'var(--primary-500)', flexShrink: 0 }} />
                    <span>{formatDate(workOrder.createdAt)}</span>
                  </div>
                </div>

                <div style={{ minWidth: 0 }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.03em' }}>
                    {t('technician.deliveryDateUpper', { defaultValue: 'DELIVERY DATE' })}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '5px', fontSize: '13.5px', fontWeight: 600, color: workOrder.deliveryDate ? 'var(--primary-600)' : 'var(--text-muted)' }}>
                    <Calendar size={14} style={{ color: workOrder.deliveryDate ? 'var(--primary-500)' : 'var(--text-muted)', flexShrink: 0 }} />
                    <span>{workOrder.deliveryDate ? formatDate(workOrder.deliveryDate) : '—'}</span>
                  </div>
                </div>

                <div style={{ minWidth: 0 }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.03em' }}>
                    {t('technician.doctor', { defaultValue: 'DOCTOR' })}
                  </span>
                  <div style={{ marginTop: '5px', minWidth: 0 }}>
                    <UserRoleBadge
                      role="doctor"
                      name={workOrder.doctor?.name || '—'}
                      subtext={workOrder.doctor?.clinicName || undefined}
                      style={{ flexWrap: 'wrap', maxWidth: '100%' }}
                    />
                  </div>
                </div>

                <div style={{ minWidth: 0 }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.03em' }}>
                    {t('technician.prosthesis', { defaultValue: 'Prosthesis' })}
                  </span>
                  <div style={{ marginTop: '5px', fontSize: '13.5px', fontWeight: 600, color: 'var(--text-main)', wordBreak: 'break-word' }}>
                    {workOrder.prosthesisType?.name || '—'}
                  </div>
                </div>

                <div style={{ minWidth: 0 }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.03em' }}>
                    {t('technician.colorShade', { defaultValue: 'COLOR / SHADE' })}
                  </span>
                  <div style={{ marginTop: '5px' }}>
                    <span style={{ display: 'inline-block', backgroundColor: 'var(--bg-surface)', padding: '3px 9px', borderRadius: '6px', border: '1px solid var(--border-color)', fontSize: '12.5px', fontWeight: 600 }}>
                      {workOrder.color || 'A1'}
                    </span>
                  </div>
                </div>

                <div style={{ minWidth: 0 }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.03em' }}>
                    {t('technician.boxNumber', { defaultValue: 'BOX NUMBER' })}
                  </span>
                  <div style={{ marginTop: '5px' }}>
                    <span style={{ display: 'inline-block', backgroundColor: 'var(--bg-surface)', padding: '3px 9px', borderRadius: '6px', border: '1px solid var(--border-color)', fontSize: '12.5px', fontWeight: 600 }}>
                      {workOrder.boxNumber || '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Dental Spec / Instructions (Screenshot 3) */}
              <div
                style={{
                  backgroundColor: 'var(--bg-card)',
                  padding: '16px',
                  borderRadius: '12px',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px' }}>
                  {t('technician.dentalSpec', { defaultValue: 'DENTAL SPEC / INSTRUCTIONS' })}
                </div>
                <div
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    padding: '12px 16px',
                    borderRadius: '8px',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '13px',
                    color: 'var(--text-main)',
                    lineHeight: '1.5',
                  }}
                >
                  {workOrder.specification || t('common.noSpecifications', { defaultValue: 'No specifications provided.' })}
                </div>
              </div>

              {/* Accordion: Notes History (Screenshot 3) */}
              <div
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderRadius: '12px',
                  border: '1px solid var(--border-color)',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => setIsNotesOpen(!isNotesOpen)}
                  style={{
                    width: '100%',
                    padding: '16px 20px',
                    backgroundColor: 'var(--bg-card)',
                    border: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    color: 'var(--text-heading)',
                    fontWeight: 700,
                    fontSize: '14px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <FileText size={16} style={{ color: 'var(--primary-600)' }} />
                    <span>{t('technician.notesHistory', { defaultValue: 'Notes History' })}</span>
                    <span
                      style={{
                        backgroundColor: '#e0f2fe',
                        color: '#0284c7',
                        padding: '1px 7px',
                        borderRadius: '10px',
                        fontSize: '11px',
                        fontWeight: 700,
                      }}
                    >
                      {(workOrder.notesHistory?.length || 0) + (workOrder.notes ? 1 : 0)}
                    </span>
                  </div>
                  {isNotesOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>

                {isNotesOpen && (
                  <div style={{ padding: '0 20px 20px', borderTop: '1px solid var(--border-subtle)' }}>
                    {/* Admin Notes Box */}
                    {workOrder.notes && (
                      <div style={{ marginTop: '16px' }}>
                        <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '6px' }}>
                          {t('technician.adminNotes', { defaultValue: 'ADMIN NOTES' })}
                        </div>
                        <div
                          style={{
                            backgroundColor: '#f0f9ff',
                            border: '1px solid #bae6fd',
                            padding: '12px 16px',
                            borderRadius: '8px',
                            fontSize: '13px',
                            color: '#0369a1',
                          }}
                        >
                          {workOrder.notes}
                        </div>
                      </div>
                    )}

                    {/* Notes History Items */}
                    <div style={{ marginTop: '16px' }}>
                      <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px' }}>
                        {t('technician.notesList', { defaultValue: 'Notes History' })}
                      </div>

                      {workOrder.notesHistory && workOrder.notesHistory.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                          {workOrder.notesHistory.map((note) => (
                            <div
                              key={note.id}
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                border: '1px solid var(--border-subtle)',
                                borderRadius: '8px',
                                padding: '12px 16px',
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  <UserRoleBadge
                                    role={note.userId === workOrder.createdById ? 'admin' : 'technician'}
                                    name={note.user?.name || 'User'}
                                  />
                                </div>
                                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                  {formatDate(note.createdAt)}, {formatTime(note.createdAt)}
                                </span>
                              </div>
                              <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-main)', lineHeight: '1.4' }}>
                                {note.note}
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontStyle: 'italic', padding: '8px 0' }}>
                          {t('technician.noNotesYet', { defaultValue: 'No additional notes added yet.' })}
                        </div>
                      )}
                    </div>

                    {/* Add Note Form */}
                    <form
                      onSubmit={handleAddNote}
                      className="technician-note-form"
                      style={{ marginTop: '16px', display: 'flex', gap: '8px', alignItems: 'center' }}
                    >
                      <input
                        type="text"
                        className="technician-note-input"
                        value={newNote}
                        onChange={(e) => setNewNote(e.target.value)}
                        placeholder={t('technician.typeNotePlaceholder', { defaultValue: 'Type a note...' })}
                        disabled={submittingNote}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: '10px 14px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-color)',
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-main)',
                          fontSize: '13px',
                          outline: 'none',
                        }}
                      />
                      <button
                        type="submit"
                        className="technician-note-submit-btn"
                        disabled={submittingNote || !newNote.trim()}
                        style={{
                          padding: '10px 16px',
                          borderRadius: '8px',
                          border: 'none',
                          backgroundColor: 'var(--primary-600)',
                          color: '#ffffff',
                          fontSize: '13px',
                          fontWeight: 600,
                          cursor: submittingNote || !newNote.trim() ? 'not-allowed' : 'pointer',
                          opacity: submittingNote || !newNote.trim() ? 0.6 : 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          flexShrink: 0,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <Send size={13} style={{ flexShrink: 0 }} />
                        <span style={{ whiteSpace: 'nowrap' }}>{t('technician.addNoteBtn', { defaultValue: '+ Add Note' })}</span>
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'process' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Workflow Stepper Sequence */}
              <div
                style={{
                  backgroundColor: 'var(--bg-card)',
                  padding: '20px',
                  borderRadius: '12px',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '18px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Activity size={14} />
                  <span>{t('technician.workflowSequence', { defaultValue: 'WORKFLOW STEPPER SEQUENCE' })}</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0px' }}>
                  {workOrder.processes.map((proc, index) => {
                    const isCompleted = proc.status === 'COMPLETED';
                    const isCurrentWorkOrderProcess = proc.id === currentWorkOrderProcessId;
                    const isAssignedToMe = proc.technicianId === user?.id;
                    const isExt = proc.processType === 'EXTERNAL_VERIFICATION';
                    const isInt = proc.processType === 'INTERNAL_VERIFICATION' || proc.isVerification;

                    const priorDone = workOrder.processes
                      .filter((p) => p.sequence < proc.sequence)
                      .every((p) => p.status === 'COMPLETED');
                    const isLocked = !priorDone && !isCompleted;

                    return (
                      <div
                        key={proc.id || index}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '16px',
                          position: 'relative',
                          paddingBottom: index < workOrder.processes.length - 1 ? '16px' : '0',
                        }}
                      >
                        {/* Stepper Node Column with vertical connector line (Screenshot 2) */}
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            position: 'relative',
                            width: '32px',
                            flexShrink: 0,
                          }}
                        >
                          {/* Circular Stepper Node */}
                          <div
                            style={{
                              width: '32px',
                              height: '32px',
                              borderRadius: '50%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: isCompleted
                                ? '#10b981'
                                : isCurrentWorkOrderProcess
                                ? 'var(--bg-surface)'
                                : 'var(--bg-card)',
                              border: isCompleted
                                ? '2px solid #10b981'
                                : isCurrentWorkOrderProcess
                                ? '2px solid #0284c7'
                                : '2px solid var(--border-color)',
                              color: isCompleted
                                ? '#ffffff'
                                : isCurrentWorkOrderProcess
                                ? '#0284c7'
                                : isLocked
                                ? '#94a3b8'
                                : 'var(--text-heading)',
                              fontSize: '13px',
                              fontWeight: 700,
                              zIndex: 2,
                              boxShadow: isCurrentWorkOrderProcess ? '0 0 0 3px rgba(56, 189, 248, 0.2)' : 'none',
                            }}
                          >
                            {isCompleted ? (
                              <CheckCircle2 size={16} />
                            ) : isLocked ? (
                              <Lock size={13} style={{ color: '#94a3b8' }} />
                            ) : (
                              proc.sequence + 1
                            )}
                          </div>

                          {/* Vertical Connector Line */}
                          {index < workOrder.processes.length - 1 && (
                            <div
                              style={{
                                position: 'absolute',
                                top: '32px',
                                bottom: '-16px',
                                width: '2px',
                                backgroundColor: isCompleted ? '#10b981' : 'var(--border-color)',
                                zIndex: 1,
                              }}
                            />
                          )}
                        </div>

                        {/* Step Details Card (Screenshot 1 & 2) */}
                        <div
                          style={{
                            flex: 1,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '14px',
                            backgroundColor: 'var(--bg-surface)',
                            border: isCurrentWorkOrderProcess
                              ? '1.5px solid #38bdf8'
                              : isExt
                              ? '1px solid rgba(13, 148, 136, 0.35)'
                              : isInt
                              ? '1px solid rgba(245, 158, 11, 0.35)'
                              : '1px solid var(--border-subtle)',
                            borderLeft: isCurrentWorkOrderProcess
                              ? '4px solid #0284c7'
                              : isExt
                              ? '4px solid #0d9488'
                              : isInt
                              ? '4px solid #f59e0b'
                              : '1px solid var(--border-subtle)',
                            boxShadow: isCurrentWorkOrderProcess
                              ? '0 0 0 1px #38bdf8, 0 2px 4px rgba(56, 189, 248, 0.08)'
                              : 'none',
                            padding: '14px 18px',
                            borderRadius: '10px',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)' }}>
                                {proc.processName}
                              </span>
                              <VerificationBadge type={proc.processType} isVerification={proc.isVerification} />
                              {isAssignedToMe && (
                                <span
                                  style={{
                                    backgroundColor: '#ecfdf5',
                                    color: '#059669',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    padding: '2px 8px',
                                    borderRadius: '4px',
                                  }}
                                >
                                  {t('technician.assignedToMe', { defaultValue: 'Assigned to Me' })}
                                </span>
                              )}
                              {proc.repetitionActive && (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    backgroundColor: 'rgba(139, 92, 246, 0.14)',
                                    color: '#6d28d9',
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    padding: '2px 8px',
                                    borderRadius: '4px',
                                    border: '1px solid rgba(139, 92, 246, 0.32)',
                                  }}
                                >
                                  <Repeat size={11} />
                                  {t('repetition.activeAlertTitle', {
                                    count: proc.repetitionCount || 1,
                                    defaultValue: `Repetition Active (Cycle #${proc.repetitionCount || 1})`,
                                  })}
                                </span>
                              )}
                              {!proc.repetitionActive && (proc.repetitionCount || 0) > 0 && (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    backgroundColor: 'rgba(139, 92, 246, 0.1)',
                                    color: '#7c3aed',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    padding: '2px 8px',
                                    borderRadius: '4px',
                                    border: '1px solid rgba(139, 92, 246, 0.28)',
                                  }}
                                >
                                  <Repeat size={11} />
                                  {t('repetition.repeatedBadge', {
                                    count: proc.repetitionCount,
                                    defaultValue: `Repeated (${proc.repetitionCount}x)`,
                                  })}
                                </span>
                              )}
                              {proc.reworkActive && (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    backgroundColor: 'rgba(239, 68, 68, 0.15)',
                                    color: 'var(--rose-600, #ef4444)',
                                    fontSize: '11px',
                                    fontWeight: 800,
                                    padding: '2px 8px',
                                    borderRadius: '4px',
                                    border: '1px solid rgba(239, 68, 68, 0.3)',
                                  }}
                                >
                                  <RotateCcw size={11} />
                                  {t('rework.activeAlertTitle', {
                                    count: proc.reworkCount || 1,
                                    defaultValue: `Rework Active (Cycle #${proc.reworkCount || 1})`,
                                  })}
                                </span>
                              )}
                              {!proc.reworkActive && (proc.reworkCount || 0) > 0 && (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    backgroundColor: 'rgba(245, 158, 11, 0.12)',
                                    color: '#d97706',
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    padding: '2px 8px',
                                    borderRadius: '4px',
                                    border: '1px solid rgba(245, 158, 11, 0.3)',
                                  }}
                                >
                                  <RotateCcw size={11} />
                                  {t('rework.repeatedBadge', {
                                    count: proc.reworkCount,
                                    defaultValue: `Reworked (${proc.reworkCount}x)`,
                                  })}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                              {isExt ? (
                                <UserRoleBadge
                                  role="doctor"
                                  name={proc.doctor?.name || workOrder.doctor?.name || t('workOrders.assignedDoctor', { defaultValue: 'Doctor' })}
                                />
                              ) : isInt ? (
                                <UserRoleBadge
                                  role="admin"
                                  name={proc.technician?.name || t('roles.labAdmin', { defaultValue: 'Lab Admin' })}
                                />
                              ) : proc.technician?.name ? (
                                <UserRoleBadge
                                  role="technician"
                                  name={proc.technician.name}
                                />
                              ) : (
                                <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                  {t('technician.unassigned', { defaultValue: 'Unassigned' })}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Step Duration / Status */}
                          {proc.totalActiveDuration && proc.totalActiveDuration > 0 ? (
                            <div style={{ fontSize: '12px', color: '#10b981', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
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

              {/* Process Activity & Audit Log (Filtered to current technician only - Requirement 3) */}
              <div
                style={{
                  backgroundColor: 'var(--bg-card)',
                  padding: '20px',
                  borderRadius: '12px',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Clock size={14} />
                  <span>{t('technician.auditLog.title', { defaultValue: 'PROCESS ACTIVITY & AUDIT LOG' })}</span>
                </div>

                {currentTechnicianLogs.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    {currentTechnicianLogs.map((log) => {
                      const { actionTitle, dotColor, notesText, isRework } = formatAuditLog(
                        log,
                        t,
                        i18n.language,
                        log.processName,
                      );

                      return (
                        <div key={log.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                          <span
                            style={{
                              width: '10px',
                              height: '10px',
                              borderRadius: '50%',
                              backgroundColor: dotColor,
                              marginTop: '5px',
                              flexShrink: 0,
                              boxShadow: isRework ? '0 0 0 3px rgba(239, 68, 68, 0.25)' : undefined,
                            }}
                          />
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{ fontSize: '13px', fontWeight: 700, color: dotColor }}>
                                  {actionTitle}
                                </span>
                                {log.processName && (
                                  <span
                                    style={{
                                      fontSize: '11px',
                                      padding: '1px 6px',
                                      borderRadius: '4px',
                                      backgroundColor: isRework ? 'rgba(239, 68, 68, 0.1)' : 'var(--bg-surface)',
                                      color: isRework ? '#ef4444' : 'var(--text-muted)',
                                      fontWeight: 600,
                                      border: `1px solid ${isRework ? 'rgba(239, 68, 68, 0.3)' : 'var(--border-subtle)'}`,
                                    }}
                                  >
                                    {log.processName}
                                  </span>
                                )}
                              </div>
                              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                {formatTime(log.timestamp)}
                              </span>
                            </div>
                            <div
                              style={{
                                fontSize: '12px',
                                color: isRework ? '#ef4444' : 'var(--text-main)',
                                marginTop: '3px',
                                fontWeight: isRework ? 600 : 400,
                              }}
                            >
                              {notesText}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                    {t('technician.auditLog.noLogsForTech', { defaultValue: 'No activity recorded yet for your steps.' })}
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

      {/* Print QR Modal */}
      {isQrModalOpen && (
        <PrintQrModal workOrder={workOrder} onClose={() => setIsQrModalOpen(false)} />
      )}
    </div>
  );
};
