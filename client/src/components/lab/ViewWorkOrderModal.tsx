import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  WorkOrderListItem,
  workOrderService,
  WorkOrderNoteItem,
  WorkOrderPaymentItem,
  WorkOrderProcessItem,
} from '../../services/workOrderService';
import { paymentMethodService, PaymentMethodItem } from '../../services/paymentMethodService';
import { formatDate, formatDateTime, formatCurrency } from '../../core/utils/dateUtils';
import {
  formatAuditLog,
  extractReworkCycles,
  extractRepetitionCycles,
  getProcessCompletedWorkStats,
} from '../../core/utils/auditUtils';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { Tooltip } from '../common/Tooltip';
import { ToothIcon } from '../common/ToothIcon';
import { DeleteConfirmationModal } from '../common/DeleteConfirmationModal';
import { WorkOrderChatTab } from './WorkOrderChatTab';
import { EditWorkOrderModal } from './EditWorkOrderModal';
import { UserRoleBadge } from '../common/UserRoleBadge';
import { VerificationBadge } from '../common/VerificationBadge';
import {
  ModalShell,
  BentoCard,
  IconWell,
  SegmentedTabs,
  StageBadge,
  AppIcon,
  type SegmentedTabItem,
  type StageVariant,
} from '../ui';

export interface ViewWorkOrderModalProps {
  workOrder?: WorkOrderListItem | null;
  workOrderId?: string | null;
  isOpen: boolean;
  onClose: () => void;
  onOrderUpdated?: () => void;
  initialTab?: 'general' | 'processes' | 'reworks' | 'repetitions' | 'payments' | 'chat';
  onNavigateToEdit?: (workOrder: WorkOrderListItem) => void;
}

type TabKey = 'general' | 'processes' | 'reworks' | 'payments' | 'chat';

const TIMELINE_STAGES = [
  'CREATED',
  'ASSIGNED',
  'IN_PROGRESS',
  'INTERNAL_VERIFICATION',
  'EXTERNAL_VERIFICATION',
  'COMPLETED',
] as const;

export const ViewWorkOrderModal: React.FC<ViewWorkOrderModalProps> = ({
  workOrder: initialWorkOrder,
  workOrderId,
  isOpen,
  onClose,
  onOrderUpdated,
  initialTab,
  onNavigateToEdit,
}) => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { user, isTenantAdmin, isLabAdmin } = useAuth();
  const isAdmin = Boolean(isTenantAdmin || isLabAdmin || user?.isSuperAdmin);
  const isTechnician = !isAdmin;
  const { socket } = useNotifications();

  const [currentWO, setCurrentWO] = useState<WorkOrderListItem | null>(initialWorkOrder || null);
  const canEdit = isAdmin && currentWO?.status !== 'COMPLETED';
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  const handleNavigateToEdit = () => {
    if (!currentWO) return;
    if (onNavigateToEdit) {
      onNavigateToEdit(currentWO);
    } else {
      setIsEditModalOpen(true);
    }
  };

  const reworkCycles = useMemo(() => {
    return extractReworkCycles(currentWO);
  }, [currentWO]);
  const repetitionCycles = useMemo(() => {
    return extractRepetitionCycles(currentWO);
  }, [currentWO]);

  const hasActiveRework = Boolean(
    currentWO?.processes && currentWO.processes.some((p: any) => Boolean(p.reworkActive)),
  );
  const totalReworkStepsCount = useMemo(() => {
    if (reworkCycles.length > 0) return reworkCycles.length;
    if (!currentWO?.processes) return 0;
    return currentWO.processes.reduce((sum: number, p: any) => sum + (p.reworkCount || 0), 0);
  }, [reworkCycles.length, currentWO?.processes]);
  const hasReworks = reworkCycles.length > 0 || totalReworkStepsCount > 0 || hasActiveRework;

  const hasActiveRepetition = Boolean(currentWO?.repetitionActive);
  const totalRepetitionCount = Math.max(
    repetitionCycles.length,
    currentWO?.repetitionCount || 0,
  );
  const hasRepetitions = totalRepetitionCount > 0 || hasActiveRepetition;
  const hasReworkOrRepetition = hasReworks || hasRepetitions;

  const normalizeTab = useCallback(
    (tab?: ViewWorkOrderModalProps['initialTab']): TabKey => {
      if (tab === 'reworks' || tab === 'repetitions') {
        return hasReworkOrRepetition ? 'reworks' : 'general';
      }
      return tab || 'general';
    },
    [hasReworkOrRepetition],
  );

  const [activeTab, setActiveTab] = useState<TabKey>(() => normalizeTab(initialTab));

  useEffect(() => {
    if (isOpen) {
      setActiveTab(normalizeTab(initialTab));
    }
  }, [isOpen, initialTab, normalizeTab]);

  useEffect(() => {
    if (activeTab === 'reworks' && !hasReworkOrRepetition) {
      setActiveTab('general');
    }
  }, [activeTab, hasReworkOrRepetition]);

  // General tab: Notes state
  const [isNotesOpen, setIsNotesOpen] = useState(true);
  const [showAddNoteInput, setShowAddNoteInput] = useState(false);
  const [newNote, setNewNote] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const [localNotes, setLocalNotes] = useState<WorkOrderNoteItem[]>([]);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [noteToDelete, setNoteToDelete] = useState<WorkOrderNoteItem | null>(null);
  const [deletingNote, setDeletingNote] = useState(false);

  // Processes tab state
  const [expandedAuditProcessId, setExpandedAuditProcessId] = useState<string | null>(null);

  // Payment tab state
  const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>('');
  const [paymentNotes, setPaymentNotes] = useState<string>('');
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [availablePaymentMethods, setAvailablePaymentMethods] = useState<PaymentMethodItem[]>([]);
  const [submittingPayment, setSubmittingPayment] = useState(false);

  // Target ID for fetching
  const targetId = workOrderId || initialWorkOrder?.id;

  const loadPaymentMethods = useCallback(async (branchId?: string) => {
    try {
      const methods = await paymentMethodService.getAll({ branchId, activeOnly: true });
      setAvailablePaymentMethods(methods);
    } catch (err) {
      console.error('Failed to load payment methods for ViewWorkOrderModal', err);
    }
  }, []);

  const fetchFullOrder = useCallback(async (silent = false) => {
    if (!targetId) return;
    if (!silent) setLoadingDetails(true);
    try {
      const fresh = await workOrderService.getById(targetId);
      setCurrentWO(fresh);
      setLocalNotes((fresh.notesHistory as WorkOrderNoteItem[]) || []);
      loadPaymentMethods(fresh.branchId || user?.activeBranchId);
    } catch (err: any) {
      console.error('Failed to load full work order details', err);
      if (!silent) {
        toast.error(err?.response?.data?.message || t('technician.errors.loadFailed', 'Failed to load work order'));
      }
    } finally {
      if (!silent) setLoadingDetails(false);
    }
  }, [targetId, t, toast, loadPaymentMethods, user?.activeBranchId]);

  useEffect(() => {
    if (isOpen && targetId) {
      fetchFullOrder(false);
      setActiveTab(normalizeTab(initialTab));
      setShowAddNoteInput(false);
      setNewNote('');
      setEditingNoteId(null);
      setExpandedAuditProcessId(null);
      setIsRecordPaymentOpen(false);
      setPaymentMethod('');
    } else if (!isOpen) {
      setCurrentWO(null);
    }
  }, [isOpen, targetId, fetchFullOrder, initialTab, normalizeTab]);

  // Real-time socket listener for instant Work Order updates
  useEffect(() => {
    if (!socket || !isOpen || !targetId) return;

    const handleRealtimeWorkOrderSync = (payload: any) => {
      if (payload?.workOrderId === targetId) {
        fetchFullOrder(true);
        if (onOrderUpdated) onOrderUpdated();
      }
    };

    socket.on('work_order:updated', handleRealtimeWorkOrderSync);
    socket.on('work_order:process_updated', handleRealtimeWorkOrderSync);

    return () => {
      socket.off('work_order:updated', handleRealtimeWorkOrderSync);
      socket.off('work_order:process_updated', handleRealtimeWorkOrderSync);
    };
  }, [socket, isOpen, targetId, fetchFullOrder, onOrderUpdated]);

  if (!isOpen) return null;

  // Derive calculations from currentWO
  const totalQuoteNum = Number(currentWO?.totalQuote) || 0;
  const initialPaymentNum = Number(currentWO?.initialPayment) || 0;
  const paymentsList: WorkOrderPaymentItem[] = currentWO?.payments || [];
  
  // Calculate total settled received
  const totalReceivedNum = paymentsList.length > 0
    ? paymentsList.filter((p) => p.status === 'SETTLED').reduce((sum, p) => sum + Number(p.amount || 0), 0)
    : initialPaymentNum;

  const balancePendingNum = Math.max(0, totalQuoteNum - totalReceivedNum);

  // Payment Status
  let paymentStatusKey = 'statusPending';
  let paymentStatusVariant: StageVariant = 'slate';
  if (totalReceivedNum >= totalQuoteNum && totalQuoteNum > 0) {
    paymentStatusKey = 'statusPaid';
    paymentStatusVariant = 'emerald';
  } else if (totalReceivedNum > 0) {
    paymentStatusKey = 'statusPartiallyPaid';
    paymentStatusVariant = 'amber';
  }

  // Sorted process list
  const sortedProcesses: WorkOrderProcessItem[] = [...(currentWO?.processes || [])].sort(
    (a, b) => a.sequence - b.sequence,
  );

  // Find current progress step
  let currentProcess: WorkOrderProcessItem | undefined = sortedProcesses.find(
    (p) => p.status === 'IN_PROGRESS' || p.status === 'PAUSED',
  );
  if (!currentProcess) {
    currentProcess = sortedProcesses.find((p) => p.status === 'NOT_STARTED');
  }
  if (!currentProcess && sortedProcesses.length > 0) {
    currentProcess = sortedProcesses[sortedProcesses.length - 1];
  }

  const currentStepNum = currentProcess ? sortedProcesses.indexOf(currentProcess) + 1 : 0;
  const totalSteps = sortedProcesses.length;

  // Calculate Total Completed Work Time (retaining prior completed time across repetitions/reworks)
  const completedProcesses = sortedProcesses.filter((p) => p.status === 'COMPLETED');
  const clientWorkTimeSummary = sortedProcesses.reduce(
    (acc, p) => {
      const stats = getProcessCompletedWorkStats(p);
      return {
        totalSeconds: acc.totalSeconds + stats.totalSeconds,
        totalCount: acc.totalCount + stats.totalCount,
      };
    },
    { totalSeconds: 0, totalCount: 0 },
  );
  const totalSeconds =
    typeof currentWO?.totalCompletedWorkTimeSeconds === 'number'
      ? currentWO.totalCompletedWorkTimeSeconds
      : clientWorkTimeSummary.totalSeconds;
  const totalCompletedExecutions =
    typeof currentWO?.totalCompletedStepsCount === 'number'
      ? currentWO.totalCompletedStepsCount
      : clientWorkTimeSummary.totalCount;
  const totalMinutes = Math.round(totalSeconds / 60);
  const formattedWorkTime = totalMinutes >= 60
    ? `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`
    : `${totalMinutes} mins`;

  // Completion date determination
  const isOrderCompleted = currentWO?.status === 'COMPLETED' || (totalSteps > 0 && completedProcesses.length === totalSteps);
  const lastCompletedProcess = [...completedProcesses].reverse().find((p) => p.endedAt);
  const completionDate = lastCompletedProcess?.endedAt || (isOrderCompleted ? currentWO?.updatedAt : undefined);

  // Determine stage milestone index
  const stageIndexMap: Record<string, number> = {
    CREATED: 0,
    ASSIGNED: 1,
    IN_PROGRESS: 2,
    INTERNAL_VERIFICATION: 3,
    EXTERNAL_VERIFICATION: 4,
    COMPLETED: 5,
  };
  const currentStageIndex = stageIndexMap[currentWO?.status || 'CREATED'] ?? 0;

  // Handle Note actions
  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentWO || !newNote.trim()) return;

    setAddingNote(true);
    try {
      const created = await workOrderService.addNote(currentWO.id, newNote.trim());
      setLocalNotes((prev) => [created, ...prev]);
      setNewNote('');
      setShowAddNoteInput(false);
      toast.success(t('workOrders.viewModal.generalTab.addNoteSuccess', { defaultValue: 'Note added successfully.' }));
      if (onOrderUpdated) onOrderUpdated();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('workOrders.viewModal.generalTab.addNoteFailed', { defaultValue: 'Failed to add note.' }));
    } finally {
      setAddingNote(false);
    }
  };

  const handleStartEditNote = (item: WorkOrderNoteItem) => {
    setEditingNoteId(item.id);
    setEditingNoteText(item.note);
  };

  const handleSaveEditNote = async (noteId: string) => {
    if (!currentWO || !editingNoteText.trim()) return;
    setSavingNoteId(noteId);
    try {
      const updated = await workOrderService.updateNote(currentWO.id, noteId, editingNoteText.trim());
      setLocalNotes((prev) => prev.map((n) => (n.id === noteId ? { ...n, note: updated.note } : n)));
      setEditingNoteId(null);
      setEditingNoteText('');
      toast.success(t('workOrders.editModal.updateNoteSuccess', 'Note updated successfully.'));
      if (onOrderUpdated) onOrderUpdated();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('workOrders.editModal.updateNoteFailed', 'Failed to update note.'));
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleConfirmDeleteNote = async () => {
    if (!noteToDelete || !currentWO) return;
    setDeletingNote(true);
    try {
      await workOrderService.deleteNote(currentWO.id, noteToDelete.id);
      setLocalNotes((prev) => prev.filter((n) => n.id !== noteToDelete.id));
      setNoteToDelete(null);
      toast.success(t('workOrders.editModal.deleteNoteSuccess', 'Note deleted successfully.'));
      if (onOrderUpdated) onOrderUpdated();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('workOrders.editModal.deleteNoteFailed', 'Failed to delete note.'));
    } finally {
      setDeletingNote(false);
    }
  };

  // Handle Record Payment
  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentWO) return;
    const amountVal = parseFloat(paymentAmount);
    if (isNaN(amountVal) || amountVal <= 0) {
      toast.error(t('workOrders.viewModal.paymentTab.invalidAmount', { defaultValue: 'Please enter a valid positive payment amount.' }));
      return;
    }

    setSubmittingPayment(true);
    try {
      const updated = await workOrderService.recordPayment(currentWO.id, {
        amount: amountVal,
        paymentMethod: paymentMethod.trim() || undefined,
        notes: paymentNotes.trim() || undefined,
        reference: paymentReference.trim() || undefined,
      });
      setCurrentWO(updated);
      setIsRecordPaymentOpen(false);
      setPaymentAmount('');
      setPaymentMethod('');
      setPaymentNotes('');
      setPaymentReference('');
      toast.success(t('workOrders.viewModal.paymentTab.recordSuccess', 'Payment recorded successfully.'));
      if (onOrderUpdated) onOrderUpdated();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('workOrders.viewModal.paymentTab.recordFailed', 'Failed to record payment.'));
    } finally {
      setSubmittingPayment(false);
    }
  };

  const getStepStatusBadge = (status: string, reworkActive?: boolean) => {
    if (reworkActive) {
      return (
        <StageBadge variant="rose" showDot size="sm">
          {t('rework.activeBadge', 'Rework Active')}
        </StageBadge>
      );
    }
    switch (status) {
      case 'COMPLETED':
        return (
          <StageBadge variant="emerald" showDot size="sm">
            {t(`enums.processStatus.${status}`, 'Completed')}
          </StageBadge>
        );
      case 'IN_PROGRESS':
        return (
          <StageBadge variant="blue" showDot size="sm">
            {t(`enums.processStatus.${status}`, 'In Progress')}
          </StageBadge>
        );
      case 'PAUSED':
        return (
          <StageBadge variant="amber" showDot size="sm">
            {t(`enums.processStatus.${status}`, 'Paused')}
          </StageBadge>
        );
      case 'FAILED':
      case 'CANCELLED':
        return (
          <StageBadge variant="rose" showDot size="sm">
            {t(`enums.processStatus.${status}`, status)}
          </StageBadge>
        );
      case 'NOT_STARTED':
      default:
        return (
          <StageBadge variant="slate" showDot size="sm">
            {t(`enums.processStatus.${status}`, 'Not Started')}
          </StageBadge>
        );
    }
  };

  const getCycleStatusVariant = (status: string): StageVariant => {
    if (status === 'Completed' || status === 'Approved') return 'blue';
    if (status === 'In Progress') return 'amber';
    if (status === 'Superseded') return 'violet';
    return 'slate';
  };

  const renderProcessAuditCard = (proc: WorkOrderProcessItem) => {
    const logsCount = proc.activityLogs?.length || 0;
    return (
      <BentoCard padding="md">
        <div className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant mb-3">
          {t('workOrders.viewModal.processesTab.activityHistoryTitle', {
            processName: proc.processName.toUpperCase(),
            defaultValue: `PROCESS ACTIVITY HISTORY — ${proc.processName.toUpperCase()}`,
          })}
        </div>

        {logsCount === 0 ? (
          <div className="font-body text-label-md text-light-on-surface-variant italic">
            {t(
              'workOrders.viewModal.processesTab.noActivityLogs',
              'No activity logs recorded for this process.',
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {proc.activityLogs?.map((al, alIdx) => {
              const { actionTitle, dotColor, notesText, isRework } = formatAuditLog(
                al,
                t,
                i18n.language,
                proc.processName,
              );

              return (
                <div key={al.id || alIdx} className="flex items-start gap-2.5">
                  <div
                    className="w-2.5 h-2.5 rounded-full mt-1 shrink-0"
                    style={{
                      backgroundColor: dotColor,
                      boxShadow: isRework ? '0 0 0 3px rgba(239, 68, 68, 0.25)' : undefined,
                    }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-label text-label-md font-bold" style={{ color: dotColor }}>
                        {actionTitle}
                      </span>
                      <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                        {formatDateTime(al.timestamp)}
                      </span>
                    </div>
                    {notesText && (
                      <div
                        className={`font-body text-label-md mt-0.5 ${
                          isRework
                            ? 'text-stage-rose-text font-semibold'
                            : 'text-light-on-surface-variant italic'
                        }`}
                      >
                        {notesText}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </BentoCard>
    );
  };

  return (
    <>
      <ModalShell
        isOpen={isOpen}
        onClose={onClose}
        title={`WO#: ${currentWO?.folioNumber || '—'}`}
        subtitle={
          currentWO?.patient
            ? `${currentWO.patient}${currentWO.doctor?.name ? ` · ${currentWO.doctor.name}` : ''}`
            : currentWO?.doctor?.name || undefined
        }
        icon="assignment"
        iconVariant="blue"
        size="4xl"
        zIndex={1060}
        headerBadge={
          <div className="flex flex-wrap items-center gap-1.5">
            {currentWO && (
              currentWO.woType === 'INTEGRATED' ||
              Boolean(currentWO.sourceClinicTenantId || currentWO.sourceConnectionId) ? (
                <StageBadge variant="violet" size="sm">
                  <span className="inline-flex items-center gap-1">
                    <AppIcon name="link" size={12} />
                    <span>{t('workOrders.woType.integrated', 'Integrated')}</span>
                  </span>
                </StageBadge>
              ) : (
                <StageBadge variant="emerald" size="sm" showDot>
                  {t('workOrders.woType.local', 'Local')}
                </StageBadge>
              )
            )}
            {isOrderCompleted && (
              <StageBadge variant="emerald" size="sm" showDot>
                {t('enums.processStatus.COMPLETED', 'Completed')}
                {completionDate ? ` (${formatDate(completionDate)})` : ''}
              </StageBadge>
            )}

            {hasReworks && (
              <button
                type="button"
                onClick={() => setActiveTab('reworks')}
                className="inline-flex items-center"
              >
                <StageBadge variant={hasActiveRework ? 'rose' : 'amber'} size="sm">
                  <span className="inline-flex items-center gap-1">
                    <AppIcon name="rotate_left" size="sm" />
                    {hasActiveRework
                      ? t('rework.activeBadge', 'Rework Active')
                      : t('rework.repeatedBadge', {
                          count: totalReworkStepsCount,
                          defaultValue: `Reworked (${totalReworkStepsCount}x)`,
                        })}
                  </span>
                </StageBadge>
              </button>
            )}

            {hasRepetitions && (
              <button
                type="button"
                onClick={() => setActiveTab('reworks')}
                className="inline-flex items-center"
              >
                <StageBadge variant="violet" size="sm">
                  <span className="inline-flex items-center gap-1">
                    <AppIcon name="repeat" size="sm" />
                    {hasActiveRepetition
                      ? t('repetition.activeAlertTitle', {
                          count: totalRepetitionCount || 1,
                          defaultValue: `Repetition Active (Cycle #${totalRepetitionCount || 1})`,
                        })
                      : t('repetition.repeatedBadge', {
                          count: totalRepetitionCount,
                          defaultValue: `Repeated (${totalRepetitionCount}x)`,
                        })}
                  </span>
                </StageBadge>
              </button>
            )}
          </div>
        }
        bodyClassName="!p-0 !overflow-hidden flex flex-col min-h-0"
        footer={
          <div className="w-full flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {currentWO?.id && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/lab/work-orders/${currentWO.id}/odontogram`);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-[38px] px-3.5 py-1.5 rounded-md bg-stage-blue-bg text-stage-blue-text border border-stage-blue-border font-label text-label-md font-semibold hover:opacity-90 transition-opacity flex-1 sm:flex-initial"
                  title={t('workOrders.table.odontogramTooltip')}
                >
                  <ToothIcon size={14} />
                  <span>{t('nav.odontogram')}</span>
                </button>
              )}

              {canEdit && (
                <button
                  type="button"
                  onClick={handleNavigateToEdit}
                  className="ui-btn-secondary !min-h-[42px] sm:!min-h-[38px] px-3.5 py-1.5 text-label-md flex-1 sm:flex-initial"
                >
                  <AppIcon name="edit" size="md" className="text-light-primary" />
                  <span>{t('workOrders.editModal.title', { defaultValue: 'Edit Work Order' })}</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="ui-btn-primary w-full sm:w-auto !min-h-[42px] sm:!min-h-[38px]"
            >
              {t('common.close', 'Close')}
            </button>
          </div>
        }
      >
        {/* Tab Headers */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-hairline-border bg-light-surface-container-low shrink-0">
          <SegmentedTabs<TabKey>
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel={t('workOrders.viewModal.tabs.general', 'General')}
            items={[
              {
                key: 'general',
                label: t('workOrders.viewModal.tabs.general', 'General'),
              },
              {
                key: 'processes',
                label: t('workOrders.viewModal.tabs.processes', 'Processes'),
              },
              ...(hasReworkOrRepetition
                ? ([
                    {
                      key: 'reworks',
                      label: t(
                        'workOrders.viewModal.tabs.reworksAndRepetitions',
                        'Reworks & Repetitions',
                      ),
                      count: reworkCycles.length + repetitionCycles.length,
                      countVariant: 'rose',
                    },
                  ] satisfies SegmentedTabItem<TabKey>[])
                : []),
              ...(!isTechnician
                ? ([
                    {
                      key: 'payments',
                      label: t('workOrders.viewModal.tabs.paymentHistory', 'Payment History'),
                    },
                  ] satisfies SegmentedTabItem<TabKey>[])
                : []),
              {
                key: 'chat',
                label: t('workOrders.viewModal.tabs.chat', 'Chat'),
              },
            ]}
          />
        </div>

        {/* Scrollable Tab Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 bg-light-background/70 dark:bg-[#091020]/60 bento-thin-scroll flex flex-col gap-5">
          {loadingDetails && !currentWO ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
              <AppIcon
                name="progress_activity"
                size="xl"
                className="animate-spin text-light-primary"
              />
              <span className="font-body text-body-sm">
                {t('common.loading', 'Loading work order details...')}
              </span>
            </div>
          ) : !currentWO ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
              <AppIcon name="error" size="xl" className="text-light-error" />
              <span className="font-body text-body-sm">
                {t('technician.errors.loadFailed', 'Failed to load work order')}
              </span>
            </div>
          ) : (
            <>
              {/* TAB 1: GENERAL */}
              {activeTab === 'general' && (
                <div className="flex flex-col gap-5">
                  {/* Top 3 Summary Bento Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <BentoCard padding="md" className="flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <IconWell icon="description" variant="blue" size="sm" />
                          <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant truncate">
                            {t('workOrders.viewModal.generalTab.specifications', 'SPECIFICATIONS')}
                          </span>
                        </div>
                        {currentWO.color && (
                          <StageBadge variant="blue" size="sm" mono>
                            {currentWO.color}
                          </StageBadge>
                        )}
                      </div>
                      <div className="font-body text-body-sm text-light-on-surface leading-relaxed max-h-24 overflow-y-auto bento-thin-scroll">
                        {currentWO.specification || '—'}
                      </div>
                    </BentoCard>

                    <BentoCard padding="md" className="flex flex-col gap-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <IconWell icon="timeline" variant="violet" size="sm" />
                          <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant truncate">
                            {t(
                              'workOrders.viewModal.generalTab.currentProgressStep',
                              'CURRENT PROGRESS STEP',
                            )}
                          </span>
                        </div>
                        {totalSteps > 0 && (
                          <StageBadge variant="blue" size="sm" mono>
                            {t('workOrders.viewModal.generalTab.stepOf', {
                              current: currentStepNum,
                              total: totalSteps,
                              defaultValue: `Step ${currentStepNum} of ${totalSteps}`,
                            })}
                          </StageBadge>
                        )}
                      </div>

                      <div className="font-display text-title-md font-bold text-light-on-surface truncate">
                        {currentProcess?.processName || '—'}
                      </div>

                      <div className="font-body text-label-md text-light-on-surface-variant flex items-center gap-1.5 flex-wrap">
                        <span>
                          {t(
                            'workOrders.viewModal.generalTab.assignedTechnician',
                            'Assigned Technician',
                          )}
                          :
                        </span>
                        {currentProcess?.technician?.name || currentProcess?.doctor?.name ? (
                          <UserRoleBadge
                            role={
                              currentProcess?.processType === 'EXTERNAL_VERIFICATION'
                                ? 'doctor'
                                : currentProcess?.processType === 'INTERNAL_VERIFICATION' ||
                                  currentProcess?.isVerification
                                ? 'admin'
                                : 'technician'
                            }
                            name={currentProcess?.technician?.name || currentProcess?.doctor?.name}
                          />
                        ) : (
                          <strong className="text-light-on-surface">—</strong>
                        )}
                      </div>

                      <div className="font-body text-label-md text-light-on-surface-variant flex items-center gap-1 flex-wrap">
                        <span>{t('workOrders.viewModal.generalTab.status', 'Status')}:</span>
                        <span
                          className={`font-bold ${
                            currentProcess?.status === 'COMPLETED'
                              ? 'text-stage-emerald-text'
                              : 'text-light-primary'
                          }`}
                        >
                          {currentProcess
                            ? t(`enums.processStatus.${currentProcess.status}`, currentProcess.status)
                            : '—'}
                        </span>
                        {currentProcess?.status === 'COMPLETED' &&
                          (currentProcess.endedAt || completionDate) && (
                            <span className="font-mono text-label-sm text-light-on-surface-variant ml-1 tabular-nums">
                              · {formatDateTime(currentProcess.endedAt || completionDate!)}
                            </span>
                          )}
                      </div>
                    </BentoCard>

                    <BentoCard padding="md" className="flex flex-col justify-between gap-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <IconWell
                            icon={isTechnician ? 'event_available' : 'payments'}
                            variant="emerald"
                            size="sm"
                          />
                          <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant truncate">
                            {isTechnician
                              ? t(
                                  'workOrders.viewModal.generalTab.scheduleAndBranch',
                                  'SCHEDULE & BRANCH',
                                )
                              : t(
                                  'workOrders.viewModal.generalTab.deliveryAndQuote',
                                  'DELIVERY & QUOTE',
                                )}
                          </span>
                        </div>
                        {!isTechnician && (
                          <StageBadge variant={paymentStatusVariant} size="sm" showDot>
                            {t(`workOrders.viewModal.paymentTab.${paymentStatusKey}`)}
                          </StageBadge>
                        )}
                      </div>

                      {!isTechnician ? (
                        <div className="flex items-baseline justify-between gap-2 flex-wrap">
                          <span className="font-mono text-headline-md font-bold text-light-on-surface tabular-nums">
                            {formatCurrency(totalQuoteNum)}
                          </span>
                          {balancePendingNum > 0 && (
                            <span className="font-mono text-label-md font-semibold text-light-error tabular-nums">
                              {t('workOrders.form.balanceDue', 'Balance Due')}:{' '}
                              {formatCurrency(balancePendingNum)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="font-body text-body-md font-bold text-light-on-surface truncate">
                          {currentWO.branch?.name || '—'}
                          {currentWO.boxNumber ? ` · #${currentWO.boxNumber}` : ''}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 font-mono text-label-md font-semibold text-light-on-surface-variant tabular-nums">
                        <AppIcon name="calendar_today" size="xs" className="text-light-primary" />
                        <span>
                          {t('workOrders.viewModal.generalTab.deliveryDate', 'DELIVERY DATE')}:{' '}
                        </span>
                        <span
                          className={
                            currentWO.deliveryDate
                              ? 'text-light-primary font-bold'
                              : 'text-light-on-surface-variant'
                          }
                        >
                          {currentWO.deliveryDate ? formatDate(currentWO.deliveryDate) : '—'}
                        </span>
                      </div>
                    </BentoCard>
                  </div>

                  {/* WORK ORDER SUMMARY DETAILS */}
                  <BentoCard padding="md" className="flex flex-col gap-4">
                    <div className="flex items-center gap-2.5 pb-3 border-b border-hairline-border">
                      <IconWell icon="assignment" variant="blue" size="sm" />
                      <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                        {t(
                          'workOrders.viewModal.generalTab.summaryDetails',
                          'WORK ORDER SUMMARY DETAILS',
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div>
                        <span className="font-label text-label-sm font-bold uppercase text-light-on-surface-variant">
                          {t('workOrders.viewModal.generalTab.patient', 'PATIENT')}
                        </span>
                        <div className="font-display text-body-md font-bold text-light-on-surface mt-1">
                          {currentWO.patient || '—'}
                        </div>
                      </div>

                      <div>
                        <span className="font-label text-label-sm font-bold uppercase text-light-on-surface-variant">
                          {t('workOrders.viewModal.generalTab.doctor', 'DOCTOR')}
                        </span>
                        <div className="mt-1">
                          <UserRoleBadge role="doctor" name={currentWO.doctor?.name || '—'} />
                        </div>
                      </div>

                      <div>
                        <span className="font-label text-label-sm font-bold uppercase text-light-on-surface-variant">
                          {t('workOrders.viewModal.generalTab.prosthesisType', 'PROSTHESIS TYPE')}
                        </span>
                        <div className="mt-1">
                          <StageBadge variant="blue" size="sm">
                            {currentWO.prosthesisType?.name || '—'}
                          </StageBadge>
                        </div>
                      </div>

                      <div>
                        <span className="font-label text-label-sm font-bold uppercase text-light-on-surface-variant">
                          {t('workOrders.viewModal.generalTab.shade', 'SHADE')}
                        </span>
                        <div className="font-mono text-body-md font-bold text-light-on-surface mt-1">
                          {currentWO.color || '—'}
                        </div>
                      </div>

                      <div>
                        <span className="font-label text-label-sm font-bold uppercase text-light-on-surface-variant">
                          {t('workOrders.viewModal.generalTab.branch', 'BRANCH')}
                        </span>
                        <div className="font-body text-body-sm font-semibold text-light-on-surface mt-1">
                          {currentWO.branch?.name}
                          {currentWO.branch?.code ? ` (${currentWO.branch.code})` : ''}
                        </div>
                      </div>

                      {currentWO.fileNumber && (
                        <div>
                          <span className="font-label text-label-sm font-bold uppercase text-light-on-surface-variant">
                            {t('workOrders.viewModal.generalTab.fileNumber', 'FILE NUMBER')}
                          </span>
                          <div className="font-mono text-body-sm font-bold text-light-on-surface mt-1">
                            {currentWO.fileNumber}
                          </div>
                        </div>
                      )}

                      {currentWO.boxNumber && (
                        <div>
                          <span className="font-label text-label-sm font-bold uppercase text-light-on-surface-variant">
                            {t('workOrders.table.boxNumber', 'BOX NUMBER')}
                          </span>
                          <div className="font-mono text-body-sm font-bold text-light-on-surface mt-1">
                            {currentWO.boxNumber}
                          </div>
                        </div>
                      )}

                      <div>
                        <span className="font-label text-label-sm font-bold uppercase text-light-on-surface-variant">
                          {t('workOrders.viewModal.generalTab.deliveryDate', 'DELIVERY DATE')}
                        </span>
                        <div
                          className={`font-mono text-body-sm font-bold mt-1 flex items-center gap-1.5 tabular-nums ${
                            currentWO.deliveryDate
                              ? 'text-light-primary'
                              : 'text-light-on-surface-variant'
                          }`}
                        >
                          <AppIcon name="calendar_today" size="sm" />
                          <span>
                            {currentWO.deliveryDate ? formatDate(currentWO.deliveryDate) : '—'}
                          </span>
                        </div>
                      </div>

                      <div>
                        <span className="font-label text-label-sm font-bold uppercase text-light-on-surface-variant">
                          {t('workOrders.viewModal.generalTab.createdBy', 'CREATED BY')}
                        </span>
                        <div className="mt-1">
                          {currentWO.createdByDoctor || currentWO.createdBy?.isDoctor ? (
                            <UserRoleBadge
                              role="doctor"
                              name={
                                currentWO.createdByDoctor?.name ||
                                currentWO.createdBy?.name ||
                                '—'
                              }
                            />
                          ) : (
                            <span className="font-body text-body-sm font-semibold text-light-on-surface">
                              {currentWO.createdBy?.name || '—'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div>
                        <span className="font-label text-label-sm font-bold uppercase text-light-on-surface-variant">
                          {t('workOrders.viewModal.generalTab.createdAt', 'CREATED AT')}
                        </span>
                        <div className="font-mono text-body-sm font-medium text-light-on-surface mt-1 tabular-nums">
                          {formatDateTime(currentWO.createdAt)}
                        </div>
                      </div>
                    </div>

                    <div className="border-t border-hairline-border pt-4">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setIsNotesOpen((prev) => !prev)}
                          className="inline-flex items-center gap-2 text-left min-h-[38px] sm:min-h-[32px]"
                        >
                          <AppIcon
                            name="description"
                            size="md"
                            className="text-light-on-surface-variant"
                          />
                          <span className="font-display text-title-md font-bold text-light-on-surface">
                            {t('workOrders.viewModal.generalTab.notesHistory', 'Notes History')}
                          </span>
                          <StageBadge variant="blue" size="sm" mono>
                            {localNotes.length}
                          </StageBadge>
                          <AppIcon
                            name={isNotesOpen ? 'expand_less' : 'expand_more'}
                            size="md"
                            className="text-light-on-surface-variant"
                          />
                        </button>

                        <button
                          type="button"
                          className="ui-btn-secondary !min-h-[38px] sm:!min-h-[34px] px-3 py-1 text-label-md"
                          onClick={() => setShowAddNoteInput((prev) => !prev)}
                        >
                          {t('workOrders.viewModal.generalTab.addNoteBtn', '+ Add Note')}
                        </button>
                      </div>

                      {isNotesOpen && (
                        <div className="mt-3.5 flex flex-col gap-2.5">
                          {showAddNoteInput && (
                            <form
                              onSubmit={handleAddNote}
                              className="flex flex-col gap-2 p-3 rounded-md bg-light-surface-container-low border border-hairline-border"
                            >
                              <textarea
                                className="ui-textarea resize-y"
                                rows={2}
                                placeholder={t(
                                  'workOrders.viewModal.generalTab.writeNotePlaceholder',
                                  'Write a note or clinical update...',
                                )}
                                value={newNote}
                                onChange={(e) => setNewNote(e.target.value)}
                                disabled={addingNote}
                                autoFocus
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  className="ui-btn-secondary !min-h-[38px] sm:!min-h-[34px] px-3 py-1 text-label-md"
                                  onClick={() => setShowAddNoteInput(false)}
                                  disabled={addingNote}
                                >
                                  {t('common.cancel', 'Cancel')}
                                </button>
                                <button
                                  type="submit"
                                  className="ui-btn-primary !min-h-[38px] sm:!min-h-[34px] px-3.5 py-1 text-label-md"
                                  disabled={addingNote || !newNote.trim()}
                                >
                                  <AppIcon
                                    name={addingNote ? 'progress_activity' : 'send'}
                                    size="sm"
                                    className={addingNote ? 'animate-spin' : ''}
                                  />
                                  <span>
                                    {t('workOrders.viewModal.generalTab.postNoteBtn', 'Post Note')}
                                  </span>
                                </button>
                              </div>
                            </form>
                          )}

                          {localNotes.length === 0 ? (
                            <div className="py-3 font-body text-label-md text-light-on-surface-variant italic">
                              {t('workOrders.viewModal.generalTab.noNotes', 'No notes added yet.')}
                            </div>
                          ) : (
                            localNotes.map((item) => {
                              const isAuthor = Boolean(
                                user?.id &&
                                  (item.userId === user.id || (item.user && item.user.id === user.id)),
                              );
                              const canEditOrDelete = isAdmin || isAuthor;
                              const isEditing = editingNoteId === item.id;
                              const authorName =
                                item.doctor?.name ||
                                item.user?.name ||
                                t('workOrders.viewModal.generalTab.adminNotes', 'ADMIN NOTES');

                              return (
                                <div
                                  key={item.id}
                                  className="p-3 rounded-md bg-light-surface-container-low border border-hairline-border flex flex-col gap-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-label text-label-sm font-bold text-light-on-surface-variant uppercase tracking-wide">
                                        {authorName}
                                      </span>
                                      {item.doctor && (
                                        <StageBadge variant="blue" size="sm">
                                          {t('workOrders.createdByDoctorBadge', 'Doctor')}
                                        </StageBadge>
                                      )}
                                      {isAuthor && (
                                        <StageBadge variant="blue" size="sm">
                                          {t('common.you', 'You')}
                                        </StageBadge>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-label-sm text-light-on-surface-variant tabular-nums">
                                        {formatDateTime(item.createdAt)}
                                      </span>

                                      {canEditOrDelete && !isEditing && (
                                        <div className="flex items-center gap-1">
                                          <Tooltip content={t('common.edit', 'Edit')}>
                                            <button
                                              type="button"
                                              onClick={() => handleStartEditNote(item)}
                                              className="ui-action-well-blue min-h-[36px] min-w-[36px] sm:min-h-[28px] sm:min-w-[28px]"
                                            >
                                              <AppIcon name="edit" size="sm" />
                                            </button>
                                          </Tooltip>

                                          <Tooltip content={t('common.delete', 'Delete')}>
                                            <button
                                              type="button"
                                              onClick={() => setNoteToDelete(item)}
                                              className="ui-action-well-rose min-h-[36px] min-w-[36px] sm:min-h-[28px] sm:min-w-[28px]"
                                            >
                                              <AppIcon name="delete" size="sm" />
                                            </button>
                                          </Tooltip>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {isEditing ? (
                                    <div className="flex flex-col gap-2 mt-1">
                                      <textarea
                                        rows={2}
                                        className="ui-textarea text-body-sm resize-y"
                                        value={editingNoteText}
                                        onChange={(e) => setEditingNoteText(e.target.value)}
                                        disabled={savingNoteId === item.id}
                                        autoFocus
                                      />
                                      <div className="flex justify-end gap-2">
                                        <button
                                          type="button"
                                          className="ui-btn-secondary !min-h-[38px] sm:!min-h-[32px] px-2.5 py-1 text-label-md"
                                          onClick={() => setEditingNoteId(null)}
                                          disabled={savingNoteId === item.id}
                                        >
                                          {t('common.cancel', 'Cancel')}
                                        </button>
                                        <button
                                          type="button"
                                          className="ui-btn-primary !min-h-[38px] sm:!min-h-[32px] px-3 py-1 text-label-md"
                                          onClick={() => handleSaveEditNote(item.id)}
                                          disabled={savingNoteId === item.id || !editingNoteText.trim()}
                                        >
                                          <AppIcon
                                            name={
                                              savingNoteId === item.id ? 'progress_activity' : 'check'
                                            }
                                            size="sm"
                                            className={
                                              savingNoteId === item.id ? 'animate-spin' : ''
                                            }
                                          />
                                          <span>{t('common.save', 'Save')}</span>
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <p className="font-body text-body-sm text-light-on-surface m-0 leading-relaxed whitespace-pre-wrap">
                                      {item.note}
                                    </p>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  </BentoCard>
                </div>
              )}

              {/* TAB 2: PROCESSES */}
              {activeTab === 'processes' && (
                <div className="flex flex-col gap-5">
                  {hasRepetitions && (
                    <BentoCard
                      padding="md"
                      className="border-stage-violet-border bg-stage-violet-bg/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-8 h-8 rounded-md bg-light-secondary/15 text-stage-violet-text flex items-center justify-center shrink-0">
                          <AppIcon name="repeat" size="md" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-body-md font-bold text-stage-violet-text">
                            {hasActiveRepetition
                              ? t('repetition.activeAlertTitle', {
                                  count: totalRepetitionCount || 1,
                                  defaultValue: `Repetition Active (Cycle #${
                                    totalRepetitionCount || 1
                                  })`,
                                })
                              : t('repetition.repeatedBadge', {
                                  count: totalRepetitionCount,
                                  defaultValue: `Repeated (${totalRepetitionCount}x)`,
                                })}
                          </div>
                          <div className="font-body text-label-md text-light-on-surface-variant mt-0.5">
                            {hasActiveRepetition
                              ? t(
                                  'repetition.activeAlertDesc',
                                  'This work order was flagged for full repetition and restarted from Step 1.',
                                )
                              : t('repetition.historySummary', {
                                  count: totalRepetitionCount,
                                  defaultValue: `This work order has undergone ${totalRepetitionCount} full repetition(s).`,
                                })}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('reworks')}
                        className="ui-btn-secondary shrink-0 text-stage-violet-text border-stage-violet-border"
                      >
                        {t(
                          'workOrders.viewModal.tabs.reworksAndRepetitions',
                          'Reworks & Repetitions',
                        )}
                      </button>
                    </BentoCard>
                  )}

                  {/* Timeline Stepper */}
                  <BentoCard padding="md">
                    <div className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant mb-4">
                      {t('workOrders.viewModal.processesTab.timeline', 'TIMELINE')}
                    </div>

                    <div className="overflow-x-auto bento-thin-scroll pb-1">
                      <div className="flex items-start justify-between relative px-2.5 min-w-[540px]">
                        {TIMELINE_STAGES.map((stageKey, idx) => {
                          const isStrictlyPassed = isOrderCompleted
                            ? idx <= currentStageIndex
                            : idx < currentStageIndex;
                          const isCurrent = !isOrderCompleted && idx === currentStageIndex;

                          return (
                            <div
                              key={stageKey}
                              className="flex flex-col items-center relative flex-1"
                            >
                              {idx > 0 && (
                                <div
                                  className={`absolute top-3.5 right-1/2 w-full h-[2.5px] z-[1] transition-colors ${
                                    idx <= currentStageIndex ? 'bg-success' : 'bg-hairline-border'
                                  }`}
                                />
                              )}

                              <div
                                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 z-[2] border-2 transition-all ${
                                  isStrictlyPassed
                                    ? 'bg-success border-success text-white'
                                    : isCurrent
                                    ? 'bg-light-primary border-light-primary text-white ring-4 ring-light-primary/20'
                                    : 'bg-light-surface border-hairline-border text-light-on-surface-variant'
                                }`}
                              >
                                {isStrictlyPassed ? (
                                  <AppIcon name="check" size="md" />
                                ) : isCurrent ? (
                                  <span className="w-2 h-2 rounded-full bg-white" />
                                ) : (
                                  <span className="w-1.5 h-1.5 rounded-full bg-hairline-border" />
                                )}
                              </div>

                              <span
                                className={`mt-2.5 text-label-sm text-center max-w-[90px] leading-tight min-h-[28px] ${
                                  isCurrent
                                    ? 'font-bold text-light-primary'
                                    : isStrictlyPassed
                                    ? 'font-bold text-light-on-surface'
                                    : 'font-medium text-light-on-surface-variant'
                                }`}
                              >
                                {t(
                                  `workOrders.viewModal.processesTab.timelineStages.${stageKey}`,
                                  stageKey,
                                )}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </BentoCard>

                  {/* Total Completed Work Time Card */}
                  <BentoCard
                    padding="md"
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="w-11 h-11 rounded-md bg-stage-emerald-bg text-stage-emerald-text border border-stage-emerald-border flex items-center justify-center shrink-0">
                        <AppIcon name="schedule" size="xl" />
                      </div>
                      <div>
                        <div className="font-display text-body-md font-bold text-light-on-surface uppercase tracking-wide">
                          {t(
                            'workOrders.viewModal.processesTab.totalCompletedWorkTime',
                            'TOTAL COMPLETED WORK TIME',
                          )}
                        </div>
                        <div className="font-body text-label-md text-light-on-surface-variant mt-0.5">
                          {t('workOrders.viewModal.processesTab.calculatedSubtitle', {
                            count: totalCompletedExecutions,
                            defaultValue: `Calculated from completed processes & verification steps (${totalCompletedExecutions} completed)`,
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="px-4 py-2 rounded-md bg-stage-emerald-bg border border-stage-emerald-border text-stage-emerald-text font-mono text-headline-md font-bold tabular-nums self-start sm:self-auto">
                      {formattedWorkTime}
                    </div>
                  </BentoCard>

                  {/* Processes List (Desktop Table + Mobile Stacked Cards) */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                        {t('workOrders.viewModal.processesTab.processesSection', 'PROCESSES')}
                      </span>
                      <StageBadge variant="blue" size="sm" mono>
                        {t('workOrders.viewModal.processesTab.totalProcesses', {
                          count: sortedProcesses.length,
                          defaultValue: `Total processes: ${sortedProcesses.length}`,
                        })}
                      </StageBadge>
                    </div>

                    <BentoCard padding="none" className="overflow-hidden">
                      {/* Desktop Table */}
                      <div className="hidden md:block overflow-x-auto bento-thin-scroll">
                        <table className="w-full min-w-[580px] border-collapse text-left">
                          <thead>
                            <tr className="bg-light-surface-container-low border-b border-hairline-border">
                              <th className="px-3.5 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant w-14 text-center">
                                {t('workOrders.viewModal.processesTab.step', 'Step')}
                              </th>
                              <th className="px-3.5 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                {t('workOrders.viewModal.processesTab.processName', 'Process Name')}
                              </th>
                              <th className="px-3.5 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                {t(
                                  'workOrders.viewModal.processesTab.assignedTechnician',
                                  'Assigned Technician',
                                )}
                              </th>
                              <th className="px-3.5 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant whitespace-nowrap">
                                {t('workOrders.viewModal.processesTab.timeAudit', 'Time Audit')}
                              </th>
                              <th className="px-3.5 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant text-center whitespace-nowrap">
                                {t('workOrders.viewModal.processesTab.status', 'Status')}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline-border">
                            {sortedProcesses.map((proc, pIdx) => {
                              const isExt = proc.processType === 'EXTERNAL_VERIFICATION';
                              const isInt =
                                proc.processType === 'INTERNAL_VERIFICATION' || proc.isVerification;
                              const assignee = isExt
                                ? proc.doctor?.name || currentWO.doctor?.name || '—'
                                : proc.technician?.name || '—';
                              const logsCount = proc.activityLogs?.length || 0;
                              const isAuditExpanded = expandedAuditProcessId === proc.id;

                              return (
                                <React.Fragment key={proc.id || pIdx}>
                                  <tr className="hover:bg-slate-well/50 transition-colors">
                                    <td className="px-3.5 py-3 font-mono font-bold text-light-on-surface-variant text-center">
                                      {pIdx + 1}
                                    </td>
                                    <td className="px-3.5 py-3">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="font-body text-body-md font-bold text-light-on-surface">
                                          {proc.processName}
                                        </span>
                                        {proc.reworkActive && (
                                          <StageBadge variant="rose" size="sm">
                                            <span className="inline-flex items-center gap-1">
                                              <AppIcon name="rotate_left" size="sm" />
                                              {t('rework.activeAlertTitle', {
                                                count: proc.reworkCount || 1,
                                                defaultValue: `Rework Active (Cycle #${
                                                  proc.reworkCount || 1
                                                })`,
                                              })}
                                            </span>
                                          </StageBadge>
                                        )}
                                        {!proc.reworkActive && (proc.reworkCount || 0) > 0 && (
                                          <StageBadge variant="amber" size="sm">
                                            <span className="inline-flex items-center gap-1">
                                              <AppIcon name="rotate_left" size="sm" />
                                              {t('rework.repeatedBadge', {
                                                count: proc.reworkCount,
                                                defaultValue: `Reworked (${proc.reworkCount}x)`,
                                              })}
                                            </span>
                                          </StageBadge>
                                        )}
                                      </div>
                                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                        <VerificationBadge
                                          type={proc.processType}
                                          isVerification={proc.isVerification}
                                        />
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
                                              ? t('workOrders.form.externalDoctorResultFailure')
                                              : t('workOrders.form.externalDoctorResultSuccess')}
                                          </StageBadge>
                                        )}
                                      </div>
                                      {isExt && proc.externalNotes && (
                                        <div className="mt-1 text-label-sm text-light-on-surface-variant">
                                          <strong className="text-light-on-surface">
                                            {t('workOrders.form.externalDoctorNotesLabel')}:
                                          </strong>{' '}
                                          {proc.externalNotes}
                                        </div>
                                      )}
                                    </td>
                                    <td className="px-3.5 py-3 font-medium">
                                      {assignee && assignee !== '—' ? (
                                        <UserRoleBadge
                                          role={isExt ? 'doctor' : isInt ? 'admin' : 'technician'}
                                          name={assignee}
                                        />
                                      ) : (
                                        <span className="text-light-on-surface-variant">—</span>
                                      )}
                                    </td>
                                    <td className="px-3.5 py-3 whitespace-nowrap">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedAuditProcessId(
                                            isAuditExpanded ? null : proc.id || null,
                                          )
                                        }
                                        className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1.5 rounded-sm border font-label text-label-md font-semibold transition-colors ${
                                          isAuditExpanded
                                            ? 'bg-stage-blue-bg border-stage-blue-border text-stage-blue-text'
                                            : 'bg-light-surface-container-low border-hairline-border text-light-on-surface hover:bg-slate-well'
                                        }`}
                                      >
                                        <AppIcon name="history" size="sm" />
                                        <span>
                                          {isAuditExpanded
                                            ? t(
                                                'workOrders.viewModal.processesTab.hideAudit',
                                                'Hide Audit',
                                              )
                                            : t('workOrders.viewModal.processesTab.viewAudit', {
                                                count: logsCount,
                                                defaultValue: `View Audit (${logsCount})`,
                                              })}
                                        </span>
                                      </button>
                                    </td>
                                    <td className="px-3.5 py-3 text-center whitespace-nowrap">
                                      {getStepStatusBadge(proc.status, proc.reworkActive)}
                                    </td>
                                  </tr>

                                  {isAuditExpanded && (
                                    <tr>
                                      <td colSpan={5} className="p-3.5 bg-light-surface-container-low">
                                        {renderProcessAuditCard(proc)}
                                      </td>
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Stacked Process Cards (< md) */}
                      <div className="md:hidden divide-y divide-hairline-border p-3 space-y-2.5">
                        {sortedProcesses.map((proc, pIdx) => {
                          const isExt = proc.processType === 'EXTERNAL_VERIFICATION';
                          const isInt =
                            proc.processType === 'INTERNAL_VERIFICATION' || proc.isVerification;
                          const assignee = isExt
                            ? proc.doctor?.name || currentWO.doctor?.name || '—'
                            : proc.technician?.name || '—';
                          const logsCount = proc.activityLogs?.length || 0;
                          const isAuditExpanded = expandedAuditProcessId === proc.id;

                          return (
                            <div
                              key={'mobile-proc-' + (proc.id || pIdx)}
                              className="p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border flex flex-col gap-3"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <span className="w-6 h-6 rounded-full bg-stage-blue-bg text-stage-blue-text font-mono text-label-sm font-bold flex items-center justify-center shrink-0 mt-0.5">
                                    {pIdx + 1}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="font-body text-body-md font-bold text-light-on-surface break-words">
                                      {proc.processName}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                      <VerificationBadge
                                        type={proc.processType}
                                        isVerification={proc.isVerification}
                                      />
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
                                            ? t('workOrders.form.externalDoctorResultFailure')
                                            : t('workOrders.form.externalDoctorResultSuccess')}
                                        </StageBadge>
                                      )}
                                      {proc.reworkActive && (
                                        <StageBadge variant="rose" size="sm">
                                          <span className="inline-flex items-center gap-1">
                                            <AppIcon name="rotate_left" size="sm" />
                                            {t('rework.activeAlertTitle', {
                                              count: proc.reworkCount || 1,
                                              defaultValue: `Rework Active (Cycle #${
                                                proc.reworkCount || 1
                                              })`,
                                            })}
                                          </span>
                                        </StageBadge>
                                      )}
                                      {!proc.reworkActive && (proc.reworkCount || 0) > 0 && (
                                        <StageBadge variant="amber" size="sm">
                                          <span className="inline-flex items-center gap-1">
                                            <AppIcon name="rotate_left" size="sm" />
                                            {t('rework.repeatedBadge', {
                                              count: proc.reworkCount,
                                              defaultValue: `Reworked (${proc.reworkCount}x)`,
                                            })}
                                          </span>
                                        </StageBadge>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                <div className="shrink-0">
                                  {getStepStatusBadge(proc.status, proc.reworkActive)}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline-border">
                                <div className="min-w-0">
                                  {assignee && assignee !== '—' ? (
                                    <UserRoleBadge
                                      role={isExt ? 'doctor' : isInt ? 'admin' : 'technician'}
                                      name={assignee}
                                    />
                                  ) : (
                                    <span className="text-label-md text-light-on-surface-variant">
                                      —
                                    </span>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedAuditProcessId(
                                      isAuditExpanded ? null : proc.id || null,
                                    )
                                  }
                                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-md border font-label text-label-md font-semibold transition-colors ${
                                    isAuditExpanded
                                      ? 'bg-stage-blue-bg border-stage-blue-border text-stage-blue-text'
                                      : 'bg-light-surface border-hairline-border text-light-on-surface hover:bg-slate-well'
                                  }`}
                                >
                                  <AppIcon name="history" size="sm" />
                                  <span>
                                    {isAuditExpanded
                                      ? t('workOrders.viewModal.processesTab.hideAudit', 'Hide Audit')
                                      : t('workOrders.viewModal.processesTab.viewAudit', {
                                          count: logsCount,
                                          defaultValue: `View Audit (${logsCount})`,
                                        })}
                                  </span>
                                </button>
                              </div>

                              {isAuditExpanded && renderProcessAuditCard(proc)}
                            </div>
                          );
                        })}
                      </div>
                    </BentoCard>
                  </div>
                </div>
              )}

              {/* TAB 3: REWORKS & REPETITIONS AUDIT TRAIL */}
              {activeTab === 'reworks' && hasReworkOrRepetition && (
                <div className="flex flex-col gap-5">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <StageBadge variant="rose" size="md">
                      <span className="inline-flex items-center gap-1.5">
                        <AppIcon name="rotate_left" size="sm" />
                        {t('rework.totalCycles', {
                          count: reworkCycles.length,
                          defaultValue: `Total Rework Cycles: ${reworkCycles.length}`,
                        })}
                      </span>
                    </StageBadge>
                    <StageBadge variant="violet" size="md">
                      <span className="inline-flex items-center gap-1.5">
                        <AppIcon name="repeat" size="sm" />
                        {t('repetition.totalCycles', {
                          count: repetitionCycles.length,
                          defaultValue: `Total Repetition Cycles: ${repetitionCycles.length}`,
                        })}
                      </span>
                    </StageBadge>
                  </div>

                  {/* Card 1: Rework Cycle Audit Trail */}
                  <BentoCard padding="none" className="overflow-hidden">
                    <div className="px-4 py-3.5 border-b border-hairline-border flex items-center justify-between gap-2.5 flex-wrap bg-slate-well">
                      <div className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant flex items-center gap-1.5">
                        <AppIcon name="rotate_left" size="sm" className="text-light-error" />
                        <span>{t('rework.auditTrailTitle', 'REWORK CYCLE AUDIT TRAIL')}</span>
                      </div>

                      <StageBadge variant="rose" size="sm" mono>
                        {t('rework.totalCycles', {
                          count: reworkCycles.length,
                          defaultValue: `Total Rework Cycles: ${reworkCycles.length}`,
                        })}
                      </StageBadge>
                    </div>

                    {reworkCycles.length === 0 ? (
                      <div className="p-7 text-center font-body text-body-sm text-light-on-surface-variant">
                        {t('rework.noCycles', 'No rework cycles recorded for this work order.')}
                      </div>
                    ) : (
                      <>
                        <div className="hidden md:block overflow-x-auto bento-thin-scroll">
                          <table className="w-full border-collapse text-left">
                            <thead>
                              <tr className="bg-slate-well border-b border-hairline-border">
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                  {t('rework.columns.processName', 'Process Name')}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                  {t('rework.columns.reworkCount', 'Rework Count')}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                  {t('rework.columns.initiatedBy', 'Initiated By')}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant whitespace-nowrap">
                                  {t('rework.columns.initiationDateTime', 'Initiation Date/Time')}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                  {t('rework.columns.triggeringStage', 'Triggering Stage')}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                  {t('rework.columns.assignedTechnician', 'Assigned Technician')}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant whitespace-nowrap">
                                  {t('rework.columns.completionDateTime', 'Completion Date/Time')}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant whitespace-nowrap">
                                  {t('rework.columns.approvalDateTime', 'Approval Date/Time')}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant text-center">
                                  {t('rework.columns.status', 'Status')}
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-hairline-border">
                              {reworkCycles.map((cycle, cIdx) => (
                                <tr
                                  key={cycle.processId + '-' + cIdx}
                                  className="hover:bg-slate-well/50 transition-colors"
                                >
                                  <td className="px-4 py-3 font-body text-body-sm font-bold text-light-on-surface">
                                    {cycle.processName}
                                  </td>
                                  <td className="px-4 py-3 font-mono text-body-sm font-semibold text-light-on-surface">
                                    {cycle.reworkCount}
                                  </td>
                                  <td className="px-4 py-3">
                                    {cycle.initiatedBy ? (
                                      <UserRoleBadge role="admin" name={cycle.initiatedBy} />
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                  <td className="px-4 py-3 font-mono text-label-md text-light-on-surface whitespace-nowrap tabular-nums">
                                    {cycle.initiationDateTime
                                      ? formatDateTime(cycle.initiationDateTime)
                                      : '—'}
                                  </td>
                                  <td className="px-4 py-3 font-body text-label-md font-medium text-light-on-surface">
                                    {cycle.triggeringStage}
                                  </td>
                                  <td className="px-4 py-3">
                                    {cycle.assignedTechnician ? (
                                      <UserRoleBadge
                                        role="technician"
                                        name={cycle.assignedTechnician}
                                      />
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                  <td className="px-4 py-3 font-mono text-label-md text-light-on-surface whitespace-nowrap tabular-nums">
                                    {cycle.completionDateTime
                                      ? formatDateTime(cycle.completionDateTime)
                                      : '—'}
                                  </td>
                                  <td className="px-4 py-3 font-mono text-label-md text-light-on-surface whitespace-nowrap tabular-nums">
                                    {cycle.approvalDateTime
                                      ? formatDateTime(cycle.approvalDateTime)
                                      : '—'}
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    <StageBadge
                                      variant={getCycleStatusVariant(cycle.status)}
                                      size="sm"
                                    >
                                      {t(`rework.statusLabels.${cycle.status}`, {
                                        defaultValue: cycle.status,
                                      })}
                                    </StageBadge>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="md:hidden divide-y divide-hairline-border p-3 space-y-2.5">
                          {reworkCycles.map((cycle, cIdx) => (
                            <div
                              key={'mobile-rework-' + cycle.processId + '-' + cIdx}
                              className="p-3 rounded-md bg-slate-well border border-hairline-border flex flex-col gap-2.5"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-body text-body-sm font-bold text-light-on-surface">
                                    {cycle.processName}
                                  </span>
                                  <StageBadge variant="rose" size="sm" mono>
                                    #{cycle.reworkCount}
                                  </StageBadge>
                                </div>
                                <StageBadge
                                  variant={getCycleStatusVariant(cycle.status)}
                                  size="sm"
                                >
                                  {t(`rework.statusLabels.${cycle.status}`, {
                                    defaultValue: cycle.status,
                                  })}
                                </StageBadge>
                              </div>
                              <div className="grid grid-cols-2 gap-2 text-label-md">
                                <div>
                                  <div className="text-[10px] font-bold text-light-on-surface-variant uppercase">
                                    {t('rework.columns.initiatedBy', 'Initiated By')}
                                  </div>
                                  <div className="mt-0.5">
                                    {cycle.initiatedBy ? (
                                      <UserRoleBadge role="admin" name={cycle.initiatedBy} />
                                    ) : (
                                      '—'
                                    )}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] font-bold text-light-on-surface-variant uppercase">
                                    {t('rework.columns.assignedTechnician', 'Assigned Technician')}
                                  </div>
                                  <div className="mt-0.5">
                                    {cycle.assignedTechnician ? (
                                      <UserRoleBadge
                                        role="technician"
                                        name={cycle.assignedTechnician}
                                      />
                                    ) : (
                                      '—'
                                    )}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] font-bold text-light-on-surface-variant uppercase">
                                    {t('rework.columns.triggeringStage', 'Triggering Stage')}
                                  </div>
                                  <div className="font-semibold text-light-on-surface mt-0.5">
                                    {cycle.triggeringStage}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] font-bold text-light-on-surface-variant uppercase">
                                    {t('rework.columns.initiationDateTime', 'Initiation Date/Time')}
                                  </div>
                                  <div className="font-mono text-light-on-surface mt-0.5">
                                    {cycle.initiationDateTime
                                      ? formatDateTime(cycle.initiationDateTime)
                                      : '—'}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] font-bold text-light-on-surface-variant uppercase">
                                    {t('rework.columns.completionDateTime', 'Completion Date/Time')}
                                  </div>
                                  <div className="font-mono text-light-on-surface mt-0.5">
                                    {cycle.completionDateTime
                                      ? formatDateTime(cycle.completionDateTime)
                                      : '—'}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] font-bold text-light-on-surface-variant uppercase">
                                    {t('rework.columns.approvalDateTime', 'Approval Date/Time')}
                                  </div>
                                  <div className="font-mono text-light-on-surface mt-0.5">
                                    {cycle.approvalDateTime
                                      ? formatDateTime(cycle.approvalDateTime)
                                      : '—'}
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </BentoCard>

                  {/* Card 2: Repetition Cycle Audit Trail */}
                  <BentoCard padding="none" className="overflow-hidden">
                    <div className="px-4 py-3.5 border-b border-hairline-border flex items-center justify-between gap-2.5 flex-wrap bg-slate-well">
                      <div className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant flex items-center gap-1.5">
                        <AppIcon name="repeat" size="sm" className="text-light-secondary" />
                        <span>
                          {t('repetition.auditTrailTitle', 'REPETITION CYCLE AUDIT TRAIL')}
                        </span>
                      </div>

                      <StageBadge variant="violet" size="sm" mono>
                        {t('repetition.totalCycles', {
                          count: repetitionCycles.length,
                          defaultValue: `Total Repetition Cycles: ${repetitionCycles.length}`,
                        })}
                      </StageBadge>
                    </div>

                    {repetitionCycles.length === 0 ? (
                      <div className="p-7 text-center font-body text-body-sm text-light-on-surface-variant">
                        {t(
                          'repetition.noCycles',
                          'No repetition cycles recorded for this work order.',
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="hidden md:block overflow-x-auto bento-thin-scroll">
                          <table className="w-full border-collapse text-left">
                            <thead>
                              <tr className="bg-slate-well border-b border-hairline-border">
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant whitespace-nowrap">
                                  {t('repetition.columns.cycleNumber', 'Cycle #')}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                  {t('repetition.columns.initiatedBy', 'Initiated By')}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant whitespace-nowrap">
                                  {t(
                                    'repetition.columns.initiationDateTime',
                                    'Initiation Date/Time',
                                  )}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                  {t('repetition.columns.triggeringStage', 'Triggering Stage')}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                  {t('repetition.columns.scope', 'Scope')}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                  {t(
                                    'repetition.columns.restartedFrom',
                                    'Restarted From (Step 1)',
                                  )}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                  {t(
                                    'repetition.columns.responsibleTechnician',
                                    'Responsible Technician',
                                  )}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                  {t('repetition.columns.notes', 'Notes / Reason')}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant whitespace-nowrap">
                                  {t(
                                    'repetition.columns.completionDateTime',
                                    'Completion Date/Time',
                                  )}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant whitespace-nowrap">
                                  {t(
                                    'repetition.columns.approvalDateTime',
                                    'Approval Date/Time',
                                  )}
                                </th>
                                <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant text-center">
                                  {t('repetition.columns.status', 'Status')}
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-hairline-border">
                              {repetitionCycles.map((rep, rIdx) => {
                                const scopeKey =
                                  rep.repetitionScope === 'TECHNICIAN_STEP'
                                    ? 'TECHNICIAN_STEP'
                                    : 'WORK_ORDER';
                                return (
                                  <tr
                                    key={(rep.id || 'rep') + '-' + rIdx}
                                    className="hover:bg-slate-well/50 transition-colors"
                                  >
                                    <td className="px-4 py-3 font-mono font-bold text-stage-violet-text whitespace-nowrap">
                                      #{rep.cycleNumber}
                                    </td>
                                    <td className="px-4 py-3">
                                      {rep.initiatedBy ? (
                                        <UserRoleBadge role="admin" name={rep.initiatedBy} />
                                      ) : (
                                        '—'
                                      )}
                                    </td>
                                    <td className="px-4 py-3 font-mono text-label-md text-light-on-surface whitespace-nowrap tabular-nums">
                                      {rep.initiationDateTime
                                        ? formatDateTime(rep.initiationDateTime)
                                        : '—'}
                                    </td>
                                    <td className="px-4 py-3 font-body text-label-md font-medium text-light-on-surface">
                                      {rep.triggeringStage || '—'}
                                    </td>
                                    <td className="px-4 py-3 whitespace-nowrap">
                                      <StageBadge
                                        variant={
                                          scopeKey === 'TECHNICIAN_STEP' ? 'violet' : 'slate'
                                        }
                                        size="sm"
                                      >
                                        {t(
                                          `repetition.scopeLabels.${scopeKey}`,
                                          scopeKey === 'TECHNICIAN_STEP' ? 'Tech Step' : 'Full WO',
                                        )}
                                      </StageBadge>
                                    </td>
                                    <td className="px-4 py-3">
                                      <div className="font-body text-label-md font-bold text-light-on-surface">
                                        {rep.step1ProcessName || '—'}
                                      </div>
                                      {rep.step1Technician && rep.step1Technician !== '—' && (
                                        <div className="mt-1">
                                          <UserRoleBadge
                                            role="technician"
                                            name={rep.step1Technician}
                                          />
                                        </div>
                                      )}
                                    </td>
                                    <td className="px-4 py-3">
                                      {rep.responsibleTechnician?.name ? (
                                        <UserRoleBadge
                                          role="technician"
                                          name={rep.responsibleTechnician.name}
                                        />
                                      ) : rep.step1Technician && rep.step1Technician !== '—' ? (
                                        <UserRoleBadge
                                          role="technician"
                                          name={rep.step1Technician}
                                        />
                                      ) : (
                                        '—'
                                      )}
                                    </td>
                                    <td className="px-4 py-3 font-body text-label-md text-light-on-surface-variant max-w-[220px]">
                                      {rep.notes || '—'}
                                    </td>
                                    <td className="px-4 py-3 font-mono text-label-md text-light-on-surface whitespace-nowrap tabular-nums">
                                      {rep.completionDateTime
                                        ? formatDateTime(rep.completionDateTime)
                                        : '—'}
                                    </td>
                                    <td className="px-4 py-3 font-mono text-label-md text-light-on-surface whitespace-nowrap tabular-nums">
                                      {rep.approvalDateTime
                                        ? formatDateTime(rep.approvalDateTime)
                                        : '—'}
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                      <StageBadge
                                        variant={getCycleStatusVariant(rep.status)}
                                        size="sm"
                                      >
                                        {t(`rework.statusLabels.${rep.status}`, {
                                          defaultValue: rep.status,
                                        })}
                                      </StageBadge>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        <div className="md:hidden divide-y divide-hairline-border p-3 space-y-2.5">
                          {repetitionCycles.map((rep, rIdx) => {
                            const scopeKey =
                              rep.repetitionScope === 'TECHNICIAN_STEP'
                                ? 'TECHNICIAN_STEP'
                                : 'WORK_ORDER';
                            return (
                              <div
                                key={'mobile-rep-' + (rep.id || rIdx)}
                                className="p-3 rounded-md bg-slate-well border border-hairline-border flex flex-col gap-2.5"
                              >
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <StageBadge variant="violet" size="sm" mono>
                                      {t('repetition.columns.cycleNumber', 'Cycle #')}{' '}
                                      {rep.cycleNumber}
                                    </StageBadge>
                                    <StageBadge
                                      variant={
                                        scopeKey === 'TECHNICIAN_STEP' ? 'violet' : 'slate'
                                      }
                                      size="sm"
                                    >
                                      {t(
                                        `repetition.scopeLabels.${scopeKey}`,
                                        scopeKey === 'TECHNICIAN_STEP' ? 'Tech Step' : 'Full WO',
                                      )}
                                    </StageBadge>
                                    <span className="font-body text-label-md font-bold text-light-on-surface">
                                      {rep.triggeringStage}
                                    </span>
                                  </div>
                                  <StageBadge
                                    variant={getCycleStatusVariant(rep.status)}
                                    size="sm"
                                  >
                                    {t(`rework.statusLabels.${rep.status}`, {
                                      defaultValue: rep.status,
                                    })}
                                  </StageBadge>
                                </div>
                                <div className="grid grid-cols-2 gap-2 text-label-md">
                                  <div>
                                    <div className="text-[10px] font-bold text-light-on-surface-variant uppercase">
                                      {t('repetition.columns.initiatedBy', 'Initiated By')}
                                    </div>
                                    <div className="mt-0.5">
                                      {rep.initiatedBy ? (
                                        <UserRoleBadge role="admin" name={rep.initiatedBy} />
                                      ) : (
                                        '—'
                                      )}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-[10px] font-bold text-light-on-surface-variant uppercase">
                                      {t(
                                        'repetition.columns.initiationDateTime',
                                        'Initiation Date/Time',
                                      )}
                                    </div>
                                    <div className="font-mono text-light-on-surface mt-0.5">
                                      {rep.initiationDateTime
                                        ? formatDateTime(rep.initiationDateTime)
                                        : '—'}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-[10px] font-bold text-light-on-surface-variant uppercase">
                                      {t(
                                        'repetition.columns.restartedFrom',
                                        'Restarted From (Step 1)',
                                      )}
                                    </div>
                                    <div className="font-semibold text-light-on-surface mt-0.5">
                                      {rep.step1ProcessName || '—'}
                                    </div>
                                    {rep.step1Technician && rep.step1Technician !== '—' && (
                                      <div className="mt-0.5">
                                        <UserRoleBadge
                                          role="technician"
                                          name={rep.step1Technician}
                                        />
                                      </div>
                                    )}
                                  </div>
                                  <div>
                                    <div className="text-[10px] font-bold text-light-on-surface-variant uppercase">
                                      {t(
                                        'repetition.columns.responsibleTechnician',
                                        'Responsible Technician',
                                      )}
                                    </div>
                                    <div className="mt-0.5">
                                      {rep.responsibleTechnician?.name ? (
                                        <UserRoleBadge
                                          role="technician"
                                          name={rep.responsibleTechnician.name}
                                        />
                                      ) : rep.step1Technician && rep.step1Technician !== '—' ? (
                                        <UserRoleBadge
                                          role="technician"
                                          name={rep.step1Technician}
                                        />
                                      ) : (
                                        '—'
                                      )}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-[10px] font-bold text-light-on-surface-variant uppercase">
                                      {t(
                                        'repetition.columns.completionDateTime',
                                        'Completion Date/Time',
                                      )}
                                    </div>
                                    <div className="font-mono text-light-on-surface mt-0.5">
                                      {rep.completionDateTime
                                        ? formatDateTime(rep.completionDateTime)
                                        : '—'}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-[10px] font-bold text-light-on-surface-variant uppercase">
                                      {t(
                                        'repetition.columns.approvalDateTime',
                                        'Approval Date/Time',
                                      )}
                                    </div>
                                    <div className="font-mono text-light-on-surface mt-0.5">
                                      {rep.approvalDateTime
                                        ? formatDateTime(rep.approvalDateTime)
                                        : '—'}
                                    </div>
                                  </div>
                                </div>
                                {rep.notes && (
                                  <div className="font-body text-label-md text-light-on-surface-variant border-t border-hairline-border pt-1.5">
                                    <strong className="text-light-on-surface">
                                      {t('repetition.columns.notes', 'Notes / Reason')}:
                                    </strong>{' '}
                                    {rep.notes}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </BentoCard>
                </div>
              )}

              {/* TAB 4: PAYMENT HISTORY */}
              {activeTab === 'payments' && (
                <div className="flex flex-col gap-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <BentoCard padding="md">
                      <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                        {t('workOrders.viewModal.paymentTab.totalPrice', 'TOTAL PRICE')}
                      </span>
                      <div className="font-mono text-headline-md font-bold text-light-on-surface mt-2 tabular-nums">
                        {formatCurrency(totalQuoteNum)}
                      </div>
                    </BentoCard>

                    <BentoCard padding="md">
                      <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                        {t('workOrders.viewModal.paymentTab.receivedAmount', 'RECEIVED AMOUNT')}
                      </span>
                      <div className="font-mono text-headline-md font-bold text-stage-emerald-text mt-2 tabular-nums">
                        {formatCurrency(totalReceivedNum)}
                      </div>
                    </BentoCard>

                    <BentoCard padding="md">
                      <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                        {t('workOrders.viewModal.paymentTab.pendingAmount', 'PENDING AMOUNT')}
                      </span>
                      <div
                        className={`font-mono text-headline-md font-bold mt-2 tabular-nums ${
                          balancePendingNum > 0 ? 'text-light-error' : 'text-stage-emerald-text'
                        }`}
                      >
                        {formatCurrency(balancePendingNum)}
                      </div>
                    </BentoCard>

                    <BentoCard padding="md">
                      <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                        {t('workOrders.viewModal.paymentTab.paymentStatus', 'PAYMENT STATUS')}
                      </span>
                      <div className="mt-2">
                        <StageBadge variant={paymentStatusVariant} showDot>
                          {t(`workOrders.viewModal.paymentTab.${paymentStatusKey}`)}
                        </StageBadge>
                      </div>
                    </BentoCard>
                  </div>

                  {/* Payment Transactions */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                      <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                        {t(
                          'workOrders.viewModal.paymentTab.paymentTransactions',
                          'PAYMENT TRANSACTIONS',
                        )}
                      </span>

                      {isAdmin && (
                        <button
                          type="button"
                          className="ui-btn-secondary min-h-[36px] px-3 py-1.5 text-label-md"
                          onClick={() => setIsRecordPaymentOpen(true)}
                        >
                          <AppIcon name="add_circle" size="md" className="text-light-primary" />
                          <span>
                            {t(
                              'workOrders.viewModal.paymentTab.recordPaymentBtn',
                              'Record Payment',
                            )}
                          </span>
                        </button>
                      )}
                    </div>

                    <BentoCard padding="none" className="overflow-hidden">
                      <div className="hidden md:block overflow-x-auto bento-thin-scroll">
                        <table className="w-full min-w-[620px] border-collapse text-left">
                          <thead>
                            <tr className="bg-slate-well border-b border-hairline-border">
                              <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                {t('workOrders.viewModal.paymentTab.paymentDate', 'Payment Date')}
                              </th>
                              <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                {t(
                                  'workOrders.viewModal.paymentTab.receivedAmount',
                                  'Received Amount',
                                )}
                              </th>
                              <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                {t('labPaymentMethods.fieldMethod', 'Payment Method')}
                              </th>
                              <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant">
                                {t('workOrders.viewModal.paymentTab.notes', 'Notes')}
                              </th>
                              <th className="px-4 py-2.5 font-label text-label-sm uppercase font-semibold text-light-on-surface-variant text-right">
                                {t('workOrders.viewModal.generalTab.status', 'Status')}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-hairline-border">
                            {paymentsList.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={5}
                                  className="text-center py-9 px-4 font-body text-body-sm text-light-on-surface-variant"
                                >
                                  {t(
                                    'workOrders.viewModal.paymentTab.noTransactions',
                                    'No payment transactions recorded yet.',
                                  )}
                                </td>
                              </tr>
                            ) : (
                              paymentsList.map((item, idx) => (
                                <tr
                                  key={item.id || idx}
                                  className="hover:bg-slate-well/50 transition-colors"
                                >
                                  <td className="px-4 py-3 font-mono text-label-md text-light-on-surface tabular-nums">
                                    {formatDateTime(item.createdAt)}
                                  </td>
                                  <td className="px-4 py-3 font-mono text-body-md font-bold text-light-on-surface tabular-nums">
                                    {formatCurrency(item.amount)}
                                  </td>
                                  <td className="px-4 py-3">
                                    {item.paymentMethod ? (
                                      <StageBadge variant="blue" size="sm">
                                        {item.paymentMethod}
                                      </StageBadge>
                                    ) : (
                                      <span className="text-light-on-surface-variant">—</span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-label-md text-light-on-surface-variant italic">
                                    <span>{item.notes || '—'}</span>
                                    {item.reference && (
                                      <StageBadge variant="slate" size="sm" mono className="ml-2">
                                        Ref: {item.reference}
                                      </StageBadge>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <StageBadge variant="emerald" size="sm">
                                      {t(
                                        'workOrders.viewModal.paymentTab.statusSettled',
                                        'Settled',
                                      )}
                                    </StageBadge>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      <div className="md:hidden divide-y divide-hairline-border">
                        {paymentsList.length === 0 ? (
                          <div className="p-6 text-center font-body text-body-sm text-light-on-surface-variant">
                            {t(
                              'workOrders.viewModal.paymentTab.noTransactions',
                              'No payment transactions recorded yet.',
                            )}
                          </div>
                        ) : (
                          paymentsList.map((item, idx) => (
                            <div key={item.id || idx} className="p-3.5 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-bold text-light-on-surface tabular-nums">
                                  {formatCurrency(item.amount)}
                                </span>
                                <StageBadge variant="emerald" size="sm">
                                  {t('workOrders.viewModal.paymentTab.statusSettled', 'Settled')}
                                </StageBadge>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 font-mono text-label-sm text-light-on-surface-variant">
                                <span>{formatDateTime(item.createdAt)}</span>
                                {item.paymentMethod && (
                                  <StageBadge variant="blue" size="sm">
                                    {item.paymentMethod}
                                  </StageBadge>
                                )}
                                {item.reference && <span>· Ref: {item.reference}</span>}
                              </div>
                              {item.notes && (
                                <div className="font-body text-label-md text-light-on-surface-variant italic">
                                  {item.notes}
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </BentoCard>
                  </div>
                </div>
              )}

              {/* TAB 5: CHAT */}
              {activeTab === 'chat' && (
                <WorkOrderChatTab
                  workOrderId={currentWO.id}
                  workOrder={currentWO}
                  onMessageSent={onOrderUpdated}
                />
              )}
            </>
          )}
        </div>
      </ModalShell>

      {/* Record Payment Nested Modal */}
      <ModalShell
        isOpen={isRecordPaymentOpen}
        onClose={() => setIsRecordPaymentOpen(false)}
        title={t('workOrders.viewModal.paymentTab.modalTitle', 'Record Payment')}
        subtitle={t(
          'workOrders.viewModal.paymentTab.modalSubtitle',
          'Register a payment transaction for this work order',
        )}
        icon="payments"
        iconVariant="emerald"
        size="sm"
        zIndex={1120}
      >
        <form onSubmit={handleRecordPayment} className="flex flex-col gap-3.5">
          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('workOrders.viewModal.paymentTab.amount', 'Received Amount')} *
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant font-mono font-bold pointer-events-none">
                $
              </span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                className="ui-input pl-7 font-mono font-bold text-body-md"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                placeholder="0.00"
                autoFocus
              />
            </div>
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('labPaymentMethods.fieldMethod', 'Payment Method')}
            </label>
            <select
              className="ui-select w-full"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
            >
              <option value="">{t('common.select', 'Select payment method...')}</option>
              {availablePaymentMethods.map((m) => (
                <option key={m.id || m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t(
                'workOrders.viewModal.paymentTab.reference',
                'Reference / Receipt Folio (Optional)',
              )}
            </label>
            <input
              type="text"
              className="ui-input"
              value={paymentReference}
              onChange={(e) => setPaymentReference(e.target.value)}
              placeholder="e.g. REC-10293 or Card Ref"
            />
          </div>

          <div>
            <label className="block font-label text-label-md font-semibold text-light-on-surface mb-1.5">
              {t('workOrders.viewModal.paymentTab.notes', 'Notes')}
            </label>
            <textarea
              rows={2}
              className="ui-textarea resize-y"
              value={paymentNotes}
              onChange={(e) => setPaymentNotes(e.target.value)}
              placeholder={t(
                'workOrders.viewModal.paymentTab.notesPlaceholder',
                'Enter notes or transaction details...',
              )}
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              className="ui-btn-secondary"
              onClick={() => setIsRecordPaymentOpen(false)}
              disabled={submittingPayment}
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              className="ui-btn-primary"
              disabled={submittingPayment || !paymentAmount}
            >
              <AppIcon
                name={submittingPayment ? 'progress_activity' : 'add_circle'}
                size="md"
                className={submittingPayment ? 'animate-spin' : ''}
              />
              <span>
                {t('workOrders.viewModal.paymentTab.recordPaymentBtn', 'Record Payment')}
              </span>
            </button>
          </div>
        </form>
      </ModalShell>

      <DeleteConfirmationModal
        isOpen={Boolean(noteToDelete)}
        onClose={() => !deletingNote && setNoteToDelete(null)}
        onConfirm={handleConfirmDeleteNote}
        title={t('workOrders.editModal.deleteNoteConfirmTitle', 'Delete Note')}
        message={t(
          'workOrders.editModal.deleteNoteConfirmMsg',
          'Are you sure you want to delete this note? This action cannot be undone.',
        )}
        confirmText={t('common.delete', 'Delete')}
        loading={deletingNote}
        zIndex={1140}
      />

      {isEditModalOpen && currentWO && (
        <EditWorkOrderModal
          workOrder={currentWO}
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSuccess={() => {
            fetchFullOrder(false);
            if (onOrderUpdated) onOrderUpdated();
            setIsEditModalOpen(false);
          }}
        />
      )}
    </>
  );
};

export default ViewWorkOrderModal;
