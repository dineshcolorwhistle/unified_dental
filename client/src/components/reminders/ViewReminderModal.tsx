import React, { useMemo, useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X,
  Calendar,
  Clock,
  Repeat,
  Users,
  Tag,
  Send,
  XCircle,
  CheckCircle,
  Edit2,
  Eye,
  RotateCcw,
  AlertTriangle,
  Phone,
  ShieldAlert,
  History,
} from 'lucide-react';
import { ReminderItem, reminderService } from '../../services/reminderService';
import { formatDate, formatTime, formatDateTime } from '../../core/utils/dateUtils';
import {
  generateOccurrenceSchedule,
  formatOverdueDuration,
  ScheduledOccurrence,
} from '../../utils/reminderOccurrences';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';

interface ViewReminderModalProps {
  isOpen: boolean;
  onClose: () => void;
  reminder: ReminderItem | null;
  onCancelReminder?: (reminder: ReminderItem) => void;
  canCancel?: boolean;
  canEdit?: boolean;
  onEditReminder?: (reminder: ReminderItem) => void;
  onStatusUpdated?: (updated: ReminderItem) => void;
  focusOccurrenceKey?: string | null;
}

export const ViewReminderModal: React.FC<ViewReminderModalProps> = ({
  isOpen,
  onClose,
  reminder,
  onCancelReminder,
  canCancel = false,
  canEdit = false,
  onEditReminder,
  onStatusUpdated,
  focusOccurrenceKey,
}) => {
  const { t, i18n } = useTranslation();
  const isSpanish = i18n.language?.toLowerCase().startsWith('es');
  const { user, isLabAdmin, isClinicAdmin } = useAuth();
  const toast = useToast();
  const { triggerReminderSync } = useNotifications();

  const [completionNote, setCompletionNote] = useState('');
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const [localReminder, setLocalReminder] = useState<ReminderItem | null>(reminder);
  const occRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    setLocalReminder(reminder);
    setCompletionNote('');
    setUpdatingKey(null);
  }, [reminder, isOpen]);

  const activeReminder = localReminder || reminder;

  const scheduleResult = useMemo(() => {
    if (!activeReminder) {
      return { occurrences: [], completedCount: 0, overdueCount: 0, totalCount: 0 };
    }
    return generateOccurrenceSchedule(
      activeReminder,
      i18n.language || 'en-US',
      new Date(),
      user?.id,
    );
  }, [activeReminder, i18n.language, user?.id]);

  // Auto-scroll to focused occurrence when opened from notification or deep link
  useEffect(() => {
    if (!isOpen || !focusOccurrenceKey) return;
    const timer = setTimeout(() => {
      const targetEl = occRefs.current[focusOccurrenceKey];
      if (targetEl) {
        targetEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }, 90);
    return () => clearTimeout(timer);
  }, [isOpen, focusOccurrenceKey, activeReminder?.id]);

  const lastNotifiedText = useMemo(() => {
    if (activeReminder?.notificationLogs && activeReminder.notificationLogs.length > 0) {
      const latest = activeReminder.notificationLogs[0];
      return `${formatDate(latest.notifiedAt)} ${formatTime(latest.notifiedAt, { locale: i18n.language })}`;
    }
    return t('reminders.notNotifiedYet', 'Not notified yet');
  }, [activeReminder?.notificationLogs, i18n.language, t]);

  const completionAuditEntries = useMemo(() => {
    const logs = activeReminder?.auditHistory || [];
    const relevant = logs.filter((l) =>
      ['REMINDER_COMPLETED', 'REMINDER_ASSIGNEE_COMPLETED', 'REMINDER_REOPENED'].includes(
        l.action,
      ),
    );
    if (relevant.length > 0) {
      return relevant;
    }

    // Fallback synthesis from persisted per-assignee completions if auditHistory wasn't loaded yet
    const fallback: Array<{
      id: string;
      action: string;
      actorName: string;
      occurrenceKey: string;
      timestamp: string;
      note?: string | null;
      assigneesSummary?: string;
    }> = [];
    for (const occ of activeReminder?.occurrences || []) {
      for (const comp of occ.completions || []) {
        fallback.push({
          id: comp.id,
          action: 'REMINDER_ASSIGNEE_COMPLETED',
          actorName: comp.completedBy?.name || comp.assignee?.name || 'User',
          occurrenceKey: occ.occurrenceKey,
          timestamp: comp.completedAt,
          note: comp.completionNote,
          assigneesSummary: comp.isProxy && comp.assignee?.name ? comp.assignee.name : undefined,
        });
      }
    }
    return fallback.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );
  }, [activeReminder?.auditHistory, activeReminder?.occurrences]);

  if (!isOpen || !activeReminder) return null;

  const targetMod = (activeReminder.moduleKey || 'LAB').toUpperCase();
  const isTargetModuleAdmin = Boolean(
    user?.isSuperAdmin || (targetMod === 'CLINIC' ? isClinicAdmin : isLabAdmin),
  );
  const isAssignedUser = Boolean(
    user?.id && activeReminder.assignees?.some((a) => a.userId === user.id),
  );
  const isCompletedSeries = activeReminder.computedStatus === 'COMPLETED';
  const isCancelledSeries =
    activeReminder.computedStatus === 'CANCELLED' || activeReminder.isActive === false;

  const canAct = Boolean(
    !isCancelledSeries && (isAssignedUser || isTargetModuleAdmin),
  );

  const localDoctorAssignees = (activeReminder.assignees || []).filter(
    (a) => !a.userId && a.doctorId,
  );
  const primaryProxyDoctor = localDoctorAssignees.length > 0 ? localDoctorAssignees[0] : null;

  const isOccurrenceInActionableWindow = (occ: ScheduledOccurrence) =>
    activeReminder.recurrence === 'ONE_TIME' ||
    occ.isOverdue ||
    occ.status === 'IN_PROGRESS' ||
    occ.status === 'CURRENT_DUE' ||
    occ.occurrenceKey === activeReminder.myActiveOccurrenceKey ||
    occ.occurrenceKey === activeReminder.activeOccurrenceKey ||
    (Boolean(focusOccurrenceKey) && occ.occurrenceKey === focusOccurrenceKey);

  const canActorCompleteOcc = (occ: ScheduledOccurrence) => {
    if (!canAct || occ.status === 'COMPLETED' || occ.status === 'CANCELLED') return false;
    if (!isOccurrenceInActionableWindow(occ)) return false;
    if (isAssignedUser) {
      return !occ.myCompleted;
    }
    return isTargetModuleAdmin;
  };

  // Determine target occurrence for footer Mark as Complete button
  const footerTargetOcc: ScheduledOccurrence | null = (() => {
    if (!canAct || isCompletedSeries || isCancelledSeries) return null;
    if (focusOccurrenceKey) {
      const focused = scheduleResult.occurrences.find(
        (o) => o.occurrenceKey === focusOccurrenceKey && canActorCompleteOcc(o),
      );
      if (focused) return focused;
    }
    const preferredKey = isAssignedUser
      ? activeReminder.myActiveOccurrenceKey
      : activeReminder.activeOccurrenceKey;
    if (preferredKey) {
      const preferred = scheduleResult.occurrences.find(
        (o) => o.occurrenceKey === preferredKey && canActorCompleteOcc(o),
      );
      if (preferred) return preferred;
    }
    return scheduleResult.occurrences.find((o) => canActorCompleteOcc(o)) || null;
  })();

  const hasAnyActionableOcc = scheduleResult.occurrences.some((o) => canActorCompleteOcc(o));

  const handleStatusChange = async (
    targetStatus: 'PENDING' | 'COMPLETED',
    occurrenceKey?: string,
    proxyForAssigneeId?: string,
  ) => {
    const keyToken = `${targetStatus}:${occurrenceKey || 'main'}:${proxyForAssigneeId || ''}`;
    setUpdatingKey(keyToken);
    try {
      const updated = await reminderService.updateStatus(activeReminder.id, {
        status: targetStatus,
        occurrenceKey: occurrenceKey || activeReminder.myActiveOccurrenceKey || activeReminder.activeOccurrenceKey || undefined,
        completionNote: completionNote.trim() || undefined,
        proxyForAssigneeId,
      });
      setLocalReminder(updated);
      setCompletionNote('');
      triggerReminderSync();
      if (onStatusUpdated) {
        onStatusUpdated(updated);
      }
      if (targetStatus === 'COMPLETED') {
        toast.success(t('reminders.completion.completedSuccess', 'Reminder marked as completed.'));
      } else {
        toast.success(t('reminders.completion.reopenSuccess', 'Reminder reopened to Pending.'));
      }
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || t('reminders.notifications.actionFailed', 'Operation failed.'),
      );
    } finally {
      setUpdatingKey(null);
    }
  };

  const getPriorityBadge = (p: string) => {
    switch (p) {
      case 'URGENT':
        return { bg: 'var(--badge-danger-bg, #fee2e2)', text: 'var(--rose-700, #b91c1c)' };
      case 'HIGH':
        return { bg: 'var(--badge-warning-bg, #fef3c7)', text: 'var(--amber-700, #b45309)' };
      case 'MEDIUM':
        return { bg: 'var(--badge-primary-bg, #f0fdfa)', text: 'var(--primary-700, #0f766e)' };
      default:
        return { bg: 'var(--badge-gray-bg, #f1f5f9)', text: 'var(--text-muted)' };
    }
  };

  const getStatusBadge = (status?: string) => {
    switch (status) {
      case 'COMPLETED':
        return {
          bg: 'var(--badge-success-bg, #dcfce7)',
          text: 'var(--emerald-700, #15803d)',
          border: 'var(--emerald-200, #a7f3d0)',
          label: t('reminders.status.completed', 'Completed'),
        };
      case 'IN_PROGRESS':
        return {
          bg: 'rgba(219, 234, 254, 0.85)',
          text: '#1d4ed8',
          border: '#93c5fd',
          label: t('reminders.status.inProgress', 'In Progress'),
        };
      case 'CANCELLED':
        return {
          bg: 'var(--badge-danger-bg, #fee2e2)',
          text: 'var(--rose-700, #b91c1c)',
          border: 'var(--rose-200, #fecdd3)',
          label: t('reminders.status.cancelled', 'Cancelled'),
        };
      default:
        return {
          bg: 'var(--badge-warning-bg, #fef3c7)',
          text: 'var(--amber-700, #b45309)',
          border: '#fde68a',
          label: t('reminders.status.pending', 'Pending'),
        };
    }
  };

  const badgeStyle = getPriorityBadge(activeReminder.priority);
  const statusBadge = getStatusBadge(activeReminder.computedStatus);

  const formatRecurrenceText = () => {
    switch (activeReminder.recurrence) {
      case 'ONE_TIME':
        return t('reminders.oneTime', 'One time');
      case 'DAILY':
        return `${t('reminders.daily', 'Daily')} (${t('reminders.repeatEvery', 'Every')} ${
          activeReminder.recurrenceConfig?.repeatEvery || 1
        } ${t('reminders.days', 'day(s)')})`;
      case 'WEEKLY': {
        const daysMap: Record<number, string> = {
          0: t('reminders.daysOfWeekShort.sun', 'Sun'),
          1: t('reminders.daysOfWeekShort.mon', 'Mon'),
          2: t('reminders.daysOfWeekShort.tue', 'Tue'),
          3: t('reminders.daysOfWeekShort.wed', 'Wed'),
          4: t('reminders.daysOfWeekShort.thu', 'Thu'),
          5: t('reminders.daysOfWeekShort.fri', 'Fri'),
          6: t('reminders.daysOfWeekShort.sat', 'Sat'),
        };
        const selectedDays = (activeReminder.recurrenceConfig?.repeatOnDays || [])
          .map((d) => daysMap[d])
          .filter(Boolean)
          .join(', ');
        return `${t('reminders.weekly', 'Weekly')} (${selectedDays || t('reminders.weekly', 'Weekly')})`;
      }
      case 'MONTHLY':
        return `${t('reminders.monthly', 'Monthly')} (${t('reminders.repeatEvery', 'Every')} ${
          activeReminder.recurrenceConfig?.repeatEvery || 1
        } ${t('reminders.months', 'month(s)')})`;
      case 'YEARLY':
        return `${t('reminders.yearly', 'Yearly')} (${t('reminders.repeatEvery', 'Every')} ${
          activeReminder.recurrenceConfig?.repeatEvery || 1
        } ${t('reminders.years', 'year(s)')})`;
      default:
        return activeReminder.recurrence;
    }
  };

  const renderOccurrenceBadge = (occ: ScheduledOccurrence) => {
    if (occ.status === 'COMPLETED') {
      return (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '3px 9px',
            borderRadius: '9999px',
            backgroundColor: '#dcfce7',
            color: '#15803d',
            border: '1px solid #bbf7d0',
            fontSize: '11px',
            fontWeight: 600,
          }}
        >
          <CheckCircle size={12} />
          <span>{t('reminders.status.completedBadge', 'Completed')}</span>
        </span>
      );
    }
    if (occ.status === 'IN_PROGRESS') {
      return (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '3px 9px',
            borderRadius: '9999px',
            backgroundColor: '#dbeafe',
            color: '#1d4ed8',
            border: '1px solid #93c5fd',
            fontSize: '11px',
            fontWeight: 600,
          }}
        >
          <Clock size={11} />
          <span>{t('reminders.status.inProgress', 'In Progress')}</span>
        </span>
      );
    }
    if (occ.status === 'CURRENT_DUE') {
      return (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '3px 9px',
            borderRadius: '9999px',
            backgroundColor: '#fef3c7',
            color: '#b45309',
            border: '1px solid #fde68a',
            fontSize: '11px',
            fontWeight: 600,
          }}
        >
          <Clock size={12} />
          <span>{t('reminders.status.currentDue', 'Due Today')}</span>
        </span>
      );
    }
    if (occ.status === 'CANCELLED') {
      return (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '3px 9px',
            borderRadius: '9999px',
            backgroundColor: '#fee2e2',
            color: '#b91c1c',
            border: '1px solid #fecdd3',
            fontSize: '11px',
            fontWeight: 600,
          }}
        >
          <XCircle size={12} />
          <span>{t('reminders.status.cancelled', 'Cancelled')}</span>
        </span>
      );
    }
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          padding: '3px 9px',
          borderRadius: '9999px',
          backgroundColor: '#f1f5f9',
          color: '#64748b',
          border: '1px solid #e2e8f0',
          fontSize: '11px',
          fontWeight: 600,
        }}
      >
        <Calendar size={12} />
        <span>{t('reminders.status.upcoming', 'Upcoming')}</span>
      </span>
    );
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1080,
        padding: '12px',
      }}
      onClick={onClose}
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '680px',
          padding: 0,
          overflow: 'hidden',
          borderRadius: '16px',
          border: '1px solid var(--border-color)',
          backgroundColor: 'var(--bg-modal, var(--bg-card))',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.25)',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            flexShrink: 0,
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', minWidth: 0 }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                backgroundColor: activeReminder.isOverdue
                  ? 'var(--badge-danger-bg, #fee2e2)'
                  : 'var(--badge-primary-bg, #eff6ff)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: activeReminder.isOverdue
                  ? 'var(--rose-600, #e11d48)'
                  : 'var(--primary-600, #2563eb)',
                flexShrink: 0,
              }}
            >
              {activeReminder.isOverdue ? <AlertTriangle size={18} /> : <Eye size={18} />}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <h2
                  style={{
                    fontSize: '17px',
                    fontWeight: 800,
                    color: 'var(--text-heading)',
                    margin: 0,
                    wordBreak: 'break-word',
                  }}
                >
                  {activeReminder.title}
                </h2>

                {/* Execution Status Badge */}
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    backgroundColor: statusBadge.bg,
                    color: statusBadge.text,
                    border: `1px solid ${statusBadge.border}`,
                    textTransform: 'uppercase',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <span
                    style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      backgroundColor: statusBadge.text,
                      display: 'inline-block',
                    }}
                  />
                  {statusBadge.label}
                </span>

                {/* Overdue Pill */}
                {activeReminder.isOverdue && !isCompletedSeries && !isCancelledSeries && (
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '9999px',
                      backgroundColor: '#fee2e2',
                      color: '#b91c1c',
                      border: '1px solid #fecaca',
                      textTransform: 'uppercase',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <AlertTriangle size={11} />
                    {t('reminders.status.overdueBy', 'Overdue by {{duration}}', {
                      duration: formatOverdueDuration(activeReminder.overdueMinutes || 0, isSpanish),
                    })}
                  </span>
                )}

                {/* Priority Badge */}
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    backgroundColor: badgeStyle.bg,
                    color: badgeStyle.text,
                    textTransform: 'uppercase',
                  }}
                >
                  {t(
                    `reminders.priorities.${activeReminder.priority.toLowerCase()}`,
                    activeReminder.priority,
                  )}
                </span>
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                {t(
                  'reminders.viewReminderSubtitle',
                  'Overview of scheduled alert, recurrence rule, and assigned recipients.',
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="btn-icon"
            style={{ width: '40px', height: '40px', border: 'none', background: 'none', flexShrink: 0 }}
            aria-label={t('common.close', 'Close')}
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div style={{ padding: '18px 20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Waiting on Co-Assignees Notice if User Already Completed */}
          {isAssignedUser && activeReminder.myActiveStatus === 'WAITING_OTHERS' && !isCompletedSeries && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                backgroundColor: 'rgba(220, 252, 231, 0.5)',
                border: '1px solid #86efac',
                color: '#166534',
                fontSize: '12.5px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontWeight: 600,
              }}
            >
              <CheckCircle size={16} style={{ flexShrink: 0 }} />
              <span>
                {t(
                  'reminders.completion.awaitingOthersBanner',
                  'You have marked this occurrence as completed. Overall status remains In Progress until all assigned users complete it.',
                )}
              </span>
            </div>
          )}

          {/* Overdue Warning Banner */}
          {activeReminder.isOverdue && !isCompletedSeries && !isCancelledSeries && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                backgroundColor: 'rgba(254, 226, 226, 0.55)',
                border: '1px solid #fca5a5',
                color: '#991b1b',
                fontSize: '12.5px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
              }}
            >
              <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: '1px' }} />
              <span>
                {t(
                  'reminders.completion.overdueInProgressBanner',
                  'This reminder is in progress past its scheduled time ({{duration}}) and awaits completion by all assigned users.',
                  { duration: formatOverdueDuration(activeReminder.overdueMinutes || 0, isSpanish) },
                )}
              </span>
            </div>
          )}

          {/* Completion Summary Banner when Series Completed */}
          {isCompletedSeries && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                backgroundColor: 'rgba(220, 252, 231, 0.5)',
                border: '1px solid #86efac',
                color: '#166534',
                fontSize: '12.5px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                <CheckCircle size={15} />
                <span>
                  {activeReminder.completedBy?.name
                    ? t('reminders.completion.completedBy', 'Completed by {{name}}', {
                        name: activeReminder.completedBy.name,
                      })
                    : t('reminders.oneTimeCompletedNotice', 'Completed manually by the assigned team member.')}
                </span>
              </div>
              {activeReminder.completedAt && (
                <div style={{ fontSize: '12px' }}>
                  {t('reminders.completion.completedOn', 'Completed on {{date}}', {
                    date: `${formatDate(activeReminder.completedAt)} ${formatTime(activeReminder.completedAt, { locale: i18n.language })}`,
                  })}
                </div>
              )}
              {activeReminder.completionNote && (
                <div style={{ fontSize: '12px', fontStyle: 'italic', marginTop: '2px' }}>
                  "{activeReminder.completionNote}"
                </div>
              )}
            </div>
          )}

          {/* Last Notified Strip */}
          <div
            style={{
              padding: '10px 14px',
              borderRadius: '10px',
              backgroundColor: 'var(--bg-surface, #f8fafc)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Clock size={16} style={{ color: 'var(--primary-600, #2563eb)', flexShrink: 0 }} />
              <div>
                <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  {t('reminders.lastNotified', 'Last Notified')}
                </span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-heading)' }}>
                  {lastNotifiedText}
                </span>
              </div>
            </div>
            {activeReminder.creator?.name && (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {t('reminders.details.createdBy', 'Created By')}:{' '}
                <strong style={{ color: 'var(--text-main)' }}>{activeReminder.creator.name}</strong>
              </div>
            )}
          </div>

          {/* Metadata Details Grid */}
          <div className="rg-2" style={{ gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
              <Calendar size={17} style={{ color: 'var(--primary-600)', marginTop: '2px', flexShrink: 0 }} />
              <div>
                <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  {t('reminders.startDate', 'Start Date')}
                </span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
                  {formatDate(activeReminder.startDate)}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
              <Clock size={17} style={{ color: 'var(--primary-600)', marginTop: '2px', flexShrink: 0 }} />
              <div>
                <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  {t('reminders.reminderTime', 'Reminder Time')}
                </span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
                  {activeReminder.reminderTime}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
              <Repeat size={17} style={{ color: 'var(--primary-600)', marginTop: '2px', flexShrink: 0 }} />
              <div>
                <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  {t('reminders.recurrence', 'Recurrence')}
                </span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
                  {formatRecurrenceText()}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
              <Send size={17} style={{ color: 'var(--primary-600)', marginTop: '2px', flexShrink: 0 }} />
              <div>
                <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  {t('reminders.dispatches', 'Dispatches')}
                </span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
                  {activeReminder.sentCount ?? 0} {t('reminders.sent', 'sent')}
                </span>
              </div>
            </div>

            {activeReminder.category && (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                <Tag size={17} style={{ color: 'var(--primary-600)', marginTop: '2px', flexShrink: 0 }} />
                <div>
                  <span style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    {t('reminders.category', 'Category')}
                  </span>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
                    {activeReminder.category}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Description */}
          {activeReminder.description && (
            <div>
              <span style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>
                {t('reminders.description', 'Description')}
              </span>
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--bg-surface, #f8fafc)',
                  border: '1px solid var(--border-color)',
                  fontSize: '13px',
                  lineHeight: 1.5,
                  color: 'var(--text-main)',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {activeReminder.description}
              </div>
            </div>
          )}

          {/* Assigned Recipients */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
              <Users size={15} style={{ color: 'var(--primary-600)' }} />
              <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-heading)' }}>
                {t('reminders.assignedTo', 'Assigned To')} ({activeReminder.assignees.length})
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {activeReminder.assignees.map((a) => {
                const initial = (a.name || 'U').charAt(0).toUpperCase();
                const isLocalProxyDoctor = !a.userId && Boolean(a.doctorId);

                return (
                  <div
                    key={a.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      backgroundColor: 'var(--bg-surface, #f8fafc)',
                      border: '1px solid var(--border-color)',
                      fontSize: '13px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div
                      style={{
                        width: '34px',
                        height: '34px',
                        borderRadius: '50%',
                        backgroundColor: isLocalProxyDoctor ? '#f59e0b' : '#3b82f6',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: '14px',
                        flexShrink: 0,
                      }}
                    >
                      {initial}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: 'var(--text-heading)', fontSize: '13px' }}>
                        {a.name}
                      </div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        {a.email && <span>{a.email}</span>}
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 700,
                            padding: '1px 6px',
                            borderRadius: '4px',
                            backgroundColor:
                              a.profession === 'Doctor'
                                ? 'var(--badge-primary-bg, #f0fdfa)'
                                : 'var(--badge-gray-bg, #f1f5f9)',
                            color:
                              a.profession === 'Doctor'
                                ? 'var(--primary-700, #0f766e)'
                                : 'var(--text-muted, #64748b)',
                            textTransform: 'uppercase',
                          }}
                        >
                          {a.profession}
                        </span>
                        {isLocalProxyDoctor && (
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: '4px',
                              backgroundColor: 'var(--badge-warning-bg, #fef3c7)',
                              color: 'var(--amber-700, #b45309)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                            }}
                          >
                            <ShieldAlert size={10} />
                            {t('reminders.completion.noPortalAccess', 'No Portal Login (Lab Admin Proxy)')}
                          </span>
                        )}
                      </div>
                    </div>

                    {isLocalProxyDoctor && a.doctor?.phone && (
                      <a
                        href={`tel:${a.doctor.phone}`}
                        className="btn btn-secondary btn-sm"
                        style={{
                          minHeight: '36px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '11.5px',
                          textDecoration: 'none',
                        }}
                      >
                        <Phone size={12} />
                        <span>{a.doctor.phone}</span>
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Optional Completion Note Input when Actor Can Complete */}
          {canAct && hasAnyActionableOcc && !isCompletedSeries && !isCancelledSeries && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                backgroundColor: 'var(--bg-surface, #f8fafc)',
                border: '1px solid var(--border-color)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <label
                style={{
                  display: 'block',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: 'var(--text-heading)',
                }}
              >
                {t('reminders.completion.noteLabel', 'Completion Note (Optional)')}
              </label>
              <textarea
                className="input"
                rows={2}
                value={completionNote}
                onChange={(e) => setCompletionNote(e.target.value)}
                placeholder={t(
                  'reminders.completion.notePlaceholder',
                  'Add a quick note about actions taken or doctor follow-up...',
                )}
                style={{ width: '100%', resize: 'vertical', fontSize: '13px', minHeight: '54px' }}
              />
            </div>
          )}

          {/* Occurrence Schedule & Breakdown */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '8px',
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Calendar size={15} style={{ color: 'var(--primary-600)' }} />
                <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-heading)' }}>
                  {t('reminders.scheduleBreakdown', 'Occurrence Schedule & Breakdown')}
                </span>
              </div>
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                {t('reminders.breakdownCompleted', '{{completed}} of {{total}} completed', {
                  completed: scheduleResult.completedCount,
                  total: scheduleResult.totalCount,
                })}
              </span>
            </div>

            <div
              style={{
                maxHeight: '280px',
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                paddingRight: '2px',
              }}
            >
              {scheduleResult.occurrences.map((occ) => {
                const isFocused = Boolean(focusOccurrenceKey && occ.occurrenceKey === focusOccurrenceKey);
                const canCompleteThis = canActorCompleteOcc(occ);
                const isUpdatingThis = updatingKey?.includes(occ.occurrenceKey);
                const pendingLocalDocForOcc = occ.assigneeStatuses.find(
                  (a) => a.isLocalDoctor && !a.completed,
                );

                return (
                  <div
                    key={occ.occurrenceKey}
                    ref={(el) => {
                      occRefs.current[occ.occurrenceKey] = el;
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      backgroundColor: isFocused
                        ? 'rgba(14, 165, 233, 0.08)'
                        : occ.status === 'COMPLETED'
                        ? 'rgba(220, 252, 231, 0.35)'
                        : occ.status === 'IN_PROGRESS'
                        ? 'rgba(219, 234, 254, 0.25)'
                        : 'var(--bg-card)',
                      border: isFocused
                        ? '1.5px solid var(--primary-500)'
                        : occ.status === 'IN_PROGRESS' && occ.isOverdue
                        ? '1px solid rgba(239, 68, 68, 0.35)'
                        : '1px solid var(--border-color)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            minWidth: '26px',
                            height: '22px',
                            padding: '0 6px',
                            borderRadius: '6px',
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-color)',
                            fontSize: '11px',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          #{occ.index}
                        </span>
                        <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-heading)' }}>
                          {occ.dateFormatted}
                        </span>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <Clock size={12} /> {occ.time}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        {occ.totalAssigneeCount > 1 && (
                          <span
                            style={{
                              fontSize: '10.5px',
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: '9999px',
                              backgroundColor:
                                occ.completedAssigneeCount >= occ.totalAssigneeCount
                                  ? '#dcfce7'
                                  : 'var(--bg-surface)',
                              color:
                                occ.completedAssigneeCount >= occ.totalAssigneeCount
                                  ? '#15803d'
                                  : 'var(--text-muted)',
                              border: '1px solid var(--border-color)',
                            }}
                          >
                            {t('reminders.completion.assigneeProgress', '{{done}}/{{total}} users', {
                              done: occ.completedAssigneeCount,
                              total: occ.totalAssigneeCount,
                            })}
                          </span>
                        )}
                        {renderOccurrenceBadge(occ)}
                        {occ.completedLate && occ.status === 'COMPLETED' && (
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: 600,
                              padding: '2px 6px',
                              borderRadius: '4px',
                              backgroundColor: '#fef3c7',
                              color: '#b45309',
                            }}
                          >
                            {t('reminders.status.completedLate', 'Completed Late')}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Per-Assignee Completion Breakdown */}
                    {occ.assigneeStatuses.length > 0 && (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '4px',
                          paddingTop: '4px',
                          borderTop: '1px dashed var(--border-subtle, var(--border-color))',
                        }}
                      >
                        {occ.assigneeStatuses.map((asItem) => (
                          <div
                            key={asItem.assigneeId}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '8px',
                              flexWrap: 'wrap',
                              fontSize: '11.5px',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                              {asItem.completed ? (
                                <CheckCircle size={13} style={{ color: '#16a34a', flexShrink: 0 }} />
                              ) : (
                                <Clock size={13} style={{ color: '#94a3b8', flexShrink: 0 }} />
                              )}
                              <span
                                style={{
                                  fontWeight: 600,
                                  color: asItem.completed ? 'var(--text-heading)' : 'var(--text-muted)',
                                }}
                              >
                                {asItem.name}
                              </span>
                              {asItem.isProxy && asItem.completedByName && (
                                <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>
                                  ({t('reminders.completion.proxyCompletedBy', 'via {{name}}', {
                                    name: asItem.completedByName,
                                  })})
                                </span>
                              )}
                              {asItem.completionNote && (
                                <span style={{ fontStyle: 'italic', color: 'var(--text-muted)' }}>
                                  — "{asItem.completionNote}"
                                </span>
                              )}
                            </div>
                            <span
                              style={{
                                fontSize: '11px',
                                fontWeight: 600,
                                color: asItem.completed ? '#15803d' : 'var(--text-muted)',
                              }}
                            >
                              {asItem.completed
                                ? asItem.completedAt
                                  ? formatDateTime(asItem.completedAt, { locale: i18n.language })
                                  : t('reminders.status.completedBadge', 'Completed')
                                : t('reminders.status.pending', 'Pending')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Per-occurrence completion controls (Mark as Complete only — no Start option) */}
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                      {isAssignedUser && occ.myCompleted && occ.status !== 'COMPLETED' && (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            color: '#15803d',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <CheckCircle size={12} />
                          <span>{t('reminders.completion.youCompleted', 'Completed by you')}</span>
                        </span>
                      )}

                      {canCompleteThis && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={Boolean(updatingKey)}
                          onClick={() =>
                            handleStatusChange(
                              'COMPLETED',
                              occ.occurrenceKey,
                              !isAssignedUser && primaryProxyDoctor && occ.totalAssigneeCount === 1
                                ? primaryProxyDoctor.id
                                : undefined,
                            )
                          }
                          style={{
                            minHeight: '38px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontSize: '12px',
                          }}
                        >
                          <CheckCircle size={14} />
                          <span>
                            {isUpdatingThis
                              ? t('common.loading', 'Processing...')
                              : t('reminders.actions.markCompleted', 'Mark as Complete')}
                          </span>
                        </button>
                      )}

                      {isTargetModuleAdmin &&
                        !isCancelledSeries &&
                        occ.status !== 'COMPLETED' &&
                        occ.status !== 'CANCELLED' &&
                        isOccurrenceInActionableWindow(occ) &&
                        pendingLocalDocForOcc &&
                        (occ.totalAssigneeCount > 1 || (isAssignedUser && occ.myCompleted)) && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={Boolean(updatingKey)}
                            onClick={() =>
                              handleStatusChange(
                                'COMPLETED',
                                occ.occurrenceKey,
                                pendingLocalDocForOcc.assigneeId,
                              )
                            }
                            style={{
                              minHeight: '38px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              fontSize: '11.5px',
                            }}
                          >
                            <CheckCircle size={13} />
                            <span>
                              {t(
                                'reminders.actions.markCompletedProxy',
                                'Complete on Behalf of Dr. {{name}}',
                                { name: pendingLocalDocForOcc.name },
                              )}
                            </span>
                          </button>
                        )}

                      {occ.status === 'COMPLETED' && isTargetModuleAdmin && !isCancelledSeries && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={Boolean(updatingKey)}
                          onClick={() => handleStatusChange('PENDING', occ.occurrenceKey)}
                          style={{
                            minHeight: '36px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '11px',
                          }}
                        >
                          <RotateCcw size={12} />
                          <span>{t('reminders.actions.reopen', 'Reopen Reminder')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Completion & Audit History */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
              <History size={15} style={{ color: 'var(--primary-600)' }} />
              <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-heading)' }}>
                {t('reminders.completion.auditHistory', 'Completion Audit History')}
              </span>
            </div>

            {completionAuditEntries.length === 0 ? (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--bg-surface, #f8fafc)',
                  border: '1px solid var(--border-color)',
                  fontSize: '12px',
                  color: 'var(--text-muted)',
                }}
              >
                {t('reminders.completion.noAuditYet', 'No completion activity recorded yet.')}
              </div>
            ) : (
              <div
                style={{
                  maxHeight: '160px',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                {completionAuditEntries.map((entry: any) => {
                  const isLog = 'createdAt' in entry;
                  const actorName = isLog
                    ? entry.user?.name || entry.newValues?.completedByName || 'User'
                    : entry.actorName;
                  const occKey = isLog ? entry.newValues?.occurrenceKey || '' : entry.occurrenceKey;
                  const occDateLabel = occKey ? occKey.split('_')[0] : '';
                  const ts = isLog ? entry.createdAt : entry.timestamp;
                  const note = isLog ? entry.newValues?.completionNote : entry.note;
                  const action = entry.action;

                  const actionLabel =
                    action === 'REMINDER_REOPENED'
                      ? t('reminders.completion.auditReopened', 'Reopened')
                      : action === 'REMINDER_COMPLETED'
                      ? t('reminders.completion.auditFullyCompleted', 'Occurrence Completed')
                      : t('reminders.completion.auditUserCompleted', 'Marked Complete');

                  return (
                    <div
                      key={entry.id}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '8px',
                        backgroundColor: 'var(--bg-surface, #f8fafc)',
                        border: '1px solid var(--border-color)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '8px',
                        flexWrap: 'wrap',
                        fontSize: '12px',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, color: 'var(--text-heading)' }}>
                            {actorName}
                          </span>
                          <span
                            style={{
                              fontSize: '10.5px',
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: '4px',
                              backgroundColor:
                                action === 'REMINDER_REOPENED' ? '#fef3c7' : '#dcfce7',
                              color: action === 'REMINDER_REOPENED' ? '#b45309' : '#15803d',
                            }}
                          >
                            {actionLabel}
                          </span>
                          {occDateLabel && (
                            <span style={{ color: 'var(--text-muted)', fontSize: '11.5px' }}>
                              • {formatDate(occDateLabel)}
                            </span>
                          )}
                        </div>
                        {note && (
                          <div style={{ fontSize: '11.5px', fontStyle: 'italic', color: 'var(--text-muted)' }}>
                            "{note}"
                          </div>
                        )}
                      </div>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {formatDateTime(ts, { locale: i18n.language })}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Info Notice */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 14px',
              borderRadius: '8px',
              backgroundColor: 'var(--badge-primary-bg, #f0fdfa)',
              border: '1px solid var(--primary-200, #99f6e4)',
              color: 'var(--primary-700, #0f766e)',
              fontSize: '12px',
            }}
          >
            <Clock size={15} style={{ flexShrink: 0 }} />
            <span>
              {isCompletedSeries
                ? t('reminders.oneTimeCompletedNotice', 'Completed manually by the assigned team member.')
                : t(
                    'reminders.completion.workflowNotice',
                    'Notifications are sent 2 hours ahead. Occurrences become In Progress at the scheduled time and move to Completed once all assigned users finish.',
                  )}
            </span>
          </div>
        </div>

        {/* Footer Action Controls (No Start button — Mark as Complete only) */}
        <div
          style={{
            padding: '14px 20px',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            backgroundColor: 'var(--bg-surface, #f8fafc)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {canCancel && activeReminder.canCancel && onCancelReminder && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  onClose();
                  onCancelReminder(activeReminder);
                }}
                style={{
                  minHeight: '42px',
                  color: 'var(--rose-600, #e11d48)',
                  borderColor: 'var(--rose-200, #fecdd3)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <XCircle size={15} />
                <span>{t('reminders.cancelReminder', 'Cancel Reminder')}</span>
              </button>
            )}

            {canEdit && onEditReminder && !isCancelledSeries && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  onClose();
                  onEditReminder(activeReminder);
                }}
                style={{ minHeight: '42px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <Edit2 size={15} />
                <span>{t('reminders.actions.edit', 'Edit Reminder')}</span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {footerTargetOcc && (
              <>
                {primaryProxyDoctor &&
                isTargetModuleAdmin &&
                !isAssignedUser &&
                activeReminder.assignees.length === 1 ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={Boolean(updatingKey)}
                    onClick={() =>
                      handleStatusChange(
                        'COMPLETED',
                        footerTargetOcc.occurrenceKey,
                        primaryProxyDoctor.id,
                      )
                    }
                    style={{ minHeight: '42px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <CheckCircle size={16} />
                    <span>
                      {t('reminders.actions.markCompletedProxy', 'Complete on Behalf of Dr. {{name}}', {
                        name: primaryProxyDoctor.name,
                      })}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={Boolean(updatingKey)}
                    onClick={() =>
                      handleStatusChange('COMPLETED', footerTargetOcc.occurrenceKey)
                    }
                    style={{ minHeight: '42px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <CheckCircle size={16} />
                    <span>{t('reminders.actions.markCompleted', 'Mark as Complete')}</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              style={{ minHeight: '42px' }}
            >
              {t('common.close', 'Close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
