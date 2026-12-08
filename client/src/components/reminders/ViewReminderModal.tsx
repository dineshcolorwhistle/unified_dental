import React, { useMemo, useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ReminderItem, reminderService } from '../../services/reminderService';
import { formatDate, formatTime, formatDateTime } from '../../core/utils/dateUtils';
import {
  generateOccurrenceSchedule,
  formatOverdueDuration,
  isReminderCancellable,
  ScheduledOccurrence,
} from '../../utils/reminderOccurrences';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { AppIcon, ModalShell, StageBadge, AlertBanner } from '../ui';
import type { StageVariant } from '../ui/StageBadge';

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

  const canAct = Boolean(!isCancelledSeries && (isAssignedUser || isTargetModuleAdmin));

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

  const pickPreferredOccurrence = (
    predicate: (occ: ScheduledOccurrence) => boolean,
    preferredKey?: string | null,
  ): ScheduledOccurrence | null => {
    if (focusOccurrenceKey) {
      const focused = scheduleResult.occurrences.find(
        (o) => o.occurrenceKey === focusOccurrenceKey && predicate(o),
      );
      if (focused) return focused;
    }
    if (preferredKey) {
      const preferred = scheduleResult.occurrences.find(
        (o) => o.occurrenceKey === preferredKey && predicate(o),
      );
      if (preferred) return preferred;
    }
    return scheduleResult.occurrences.find((o) => predicate(o)) || null;
  };

  const footerTargetOcc: ScheduledOccurrence | null =
    canAct && !isCompletedSeries && !isCancelledSeries
      ? pickPreferredOccurrence(
          canActorCompleteOcc,
          isAssignedUser ? activeReminder.myActiveOccurrenceKey : activeReminder.activeOccurrenceKey,
        )
      : null;

  const canAdminProxyOcc = (occ: ScheduledOccurrence) => {
    if (!isTargetModuleAdmin || isCancelledSeries) return false;
    if (occ.status === 'COMPLETED' || occ.status === 'CANCELLED') return false;
    if (!isOccurrenceInActionableWindow(occ)) return false;
    return occ.assigneeStatuses.some((a) => a.isLocalDoctor && !a.completed);
  };

  const footerProxyOcc: ScheduledOccurrence | null =
    !footerTargetOcc && isTargetModuleAdmin && !isCompletedSeries && !isCancelledSeries
      ? pickPreferredOccurrence(canAdminProxyOcc, activeReminder.activeOccurrenceKey)
      : null;

  const footerCompletionAction = (() => {
    if (footerTargetOcc) {
      const remainingAssignees = footerTargetOcc.assigneeStatuses.filter((a) => !a.completed);
      const singleRemainingLocalDoc =
        !isAssignedUser &&
        isTargetModuleAdmin &&
        remainingAssignees.length === 1 &&
        remainingAssignees[0].isLocalDoctor
          ? remainingAssignees[0]
          : null;

      if (
        isTargetModuleAdmin &&
        !isAssignedUser &&
        ((primaryProxyDoctor && activeReminder.assignees.length === 1) || singleRemainingLocalDoc)
      ) {
        const proxyName = singleRemainingLocalDoc?.name || primaryProxyDoctor?.name || '';
        return {
          occurrenceKey: footerTargetOcc.occurrenceKey,
          proxyForAssigneeId: singleRemainingLocalDoc?.assigneeId || primaryProxyDoctor?.id,
          label: t('reminders.actions.markCompletedProxy', 'Complete on Behalf of Dr. {{name}}', {
            name: proxyName,
          }),
        };
      }

      return {
        occurrenceKey: footerTargetOcc.occurrenceKey,
        proxyForAssigneeId: undefined,
        label: t('reminders.actions.markCompleted', 'Mark as Complete'),
      };
    }

    const proxyDoc = footerProxyOcc?.assigneeStatuses.find((a) => a.isLocalDoctor && !a.completed);
    if (footerProxyOcc && proxyDoc) {
      return {
        occurrenceKey: footerProxyOcc.occurrenceKey,
        proxyForAssigneeId: proxyDoc.assigneeId,
        label: t('reminders.actions.markCompletedProxy', 'Complete on Behalf of Dr. {{name}}', {
          name: proxyDoc.name,
        }),
      };
    }

    return null;
  })();

  const canShowCompletionControls = Boolean(footerCompletionAction);

  const handleStatusChange = async (occurrenceKey?: string, proxyForAssigneeId?: string) => {
    const keyToken = `COMPLETED:${occurrenceKey || 'main'}:${proxyForAssigneeId || ''}`;
    setUpdatingKey(keyToken);
    try {
      const updated = await reminderService.updateStatus(activeReminder.id, {
        status: 'COMPLETED',
        occurrenceKey:
          occurrenceKey ||
          activeReminder.myActiveOccurrenceKey ||
          activeReminder.activeOccurrenceKey ||
          undefined,
        completionNote: completionNote.trim() || undefined,
        proxyForAssigneeId,
      });
      setLocalReminder(updated);
      setCompletionNote('');
      triggerReminderSync();
      if (onStatusUpdated) {
        onStatusUpdated(updated);
      }
      toast.success(
        t('reminders.completion.completedSuccess', 'Reminder marked as completed.'),
      );
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message ||
          t('reminders.notifications.actionFailed', 'Operation failed.'),
      );
    } finally {
      setUpdatingKey(null);
    }
  };

  const getPriorityVariant = (p: string): StageVariant => {
    if (p === 'URGENT') return 'rose';
    if (p === 'HIGH') return 'amber';
    if (p === 'MEDIUM') return 'blue';
    return 'slate';
  };

  const getStatusMeta = (status?: string): { variant: StageVariant; label: string } => {
    switch (status) {
      case 'COMPLETED':
        return { variant: 'emerald', label: t('reminders.status.completed', 'Completed') };
      case 'IN_PROGRESS':
        return { variant: 'blue', label: t('reminders.status.inProgress', 'In Progress') };
      case 'CANCELLED':
        return { variant: 'rose', label: t('reminders.status.cancelled', 'Cancelled') };
      default:
        return { variant: 'amber', label: t('reminders.status.pending', 'Pending') };
    }
  };

  const statusMeta = getStatusMeta(activeReminder.computedStatus);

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
        <StageBadge variant="emerald" size="sm">
          <AppIcon name="check_circle" size="xs" />
          <span>{t('reminders.status.completedBadge', 'Completed')}</span>
        </StageBadge>
      );
    }
    if (occ.status === 'IN_PROGRESS') {
      return (
        <StageBadge variant="blue" size="sm">
          <AppIcon name="schedule" size="xs" />
          <span>{t('reminders.status.inProgress', 'In Progress')}</span>
        </StageBadge>
      );
    }
    if (occ.status === 'CURRENT_DUE') {
      return (
        <StageBadge variant="amber" size="sm">
          <AppIcon name="schedule" size="xs" />
          <span>{t('reminders.status.currentDue', 'Due Today')}</span>
        </StageBadge>
      );
    }
    if (occ.status === 'CANCELLED') {
      return (
        <StageBadge variant="rose" size="sm">
          <AppIcon name="cancel" size="xs" />
          <span>{t('reminders.status.cancelled', 'Cancelled')}</span>
        </StageBadge>
      );
    }
    return (
      <StageBadge variant="slate" size="sm">
        <AppIcon name="calendar_today" size="xs" />
        <span>{t('reminders.status.upcoming', 'Upcoming')}</span>
      </StageBadge>
    );
  };

  return (
    <ModalShell
      isOpen={Boolean(isOpen && activeReminder)}
      onClose={onClose}
      title={activeReminder.title}
      subtitle={t(
        'reminders.viewReminderSubtitle',
        'Overview of scheduled alert, recurrence rule, and assigned recipients.',
      )}
      icon={<AppIcon name={activeReminder.isOverdue ? 'warning' : 'visibility'} size="md" />}
      iconVariant={activeReminder.isOverdue ? 'rose' : 'blue'}
      headerBadge={
        <div className="flex flex-wrap items-center gap-1.5">
          <StageBadge variant={statusMeta.variant} showDot size="sm">
            {statusMeta.label}
          </StageBadge>

          {activeReminder.isOverdue && !isCompletedSeries && !isCancelledSeries && (
            <StageBadge variant="rose" size="sm">
              <AppIcon name="warning" size="xs" />
              <span>
                {t('reminders.status.overdueBy', 'Overdue by {{duration}}', {
                  duration: formatOverdueDuration(activeReminder.overdueMinutes || 0, isSpanish),
                })}
              </span>
            </StageBadge>
          )}

          <StageBadge variant={getPriorityVariant(activeReminder.priority)} size="sm">
            {t(`reminders.priorities.${activeReminder.priority.toLowerCase()}`, activeReminder.priority)}
          </StageBadge>

          {activeReminder.branch?.name && (
            <StageBadge variant="slate" size="sm">
              <AppIcon name="apartment" size="xs" />
              <span>{activeReminder.branch.name}</span>
            </StageBadge>
          )}
        </div>
      }
      size="xl"
      zIndex={1080}
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 w-full">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {canCancel && isReminderCancellable(activeReminder) && onCancelReminder && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCancelReminder(activeReminder);
                }}
                className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px] text-light-error border-stage-rose-border hover:bg-stage-rose-bg"
              >
                <AppIcon name="cancel" size="sm" />
                <span>{t('reminders.cancelReminder', 'Cancel Reminder')}</span>
              </button>
            )}

            {canEdit && onEditReminder && !isCancelledSeries && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditReminder(activeReminder);
                }}
                className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
              >
                <AppIcon name="edit" size="sm" />
                <span>{t('reminders.actions.edit', 'Edit Reminder')}</span>
              </button>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('common.close', 'Close')}
            </button>

            {footerCompletionAction && (
              <button
                type="button"
                disabled={Boolean(updatingKey)}
                onClick={() =>
                  handleStatusChange(
                    footerCompletionAction.occurrenceKey,
                    footerCompletionAction.proxyForAssigneeId,
                  )
                }
                className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
              >
                <AppIcon name="check_circle" size="sm" />
                <span>
                  {updatingKey
                    ? t('common.loading', 'Processing...')
                    : footerCompletionAction.label}
                </span>
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Waiting on Co-Assignees Notice */}
        {isAssignedUser && activeReminder.myActiveStatus === 'WAITING_OTHERS' && !isCompletedSeries && (
          <AlertBanner
            variant="success"
            message={t(
              'reminders.completion.awaitingOthersBanner',
              'You have marked this occurrence as completed. Overall status remains In Progress until all assigned users complete it.',
            )}
          />
        )}

        {/* Overdue Warning Banner */}
        {activeReminder.isOverdue && !isCompletedSeries && !isCancelledSeries && (
          <AlertBanner
            variant="danger"
            message={t(
              'reminders.completion.overdueInProgressBanner',
              'This reminder is in progress past its scheduled time ({{duration}}) and awaits completion by all assigned users.',
              { duration: formatOverdueDuration(activeReminder.overdueMinutes || 0, isSpanish) },
            )}
          />
        )}

        {/* Completion Summary Banner */}
        {isCompletedSeries && (
          <AlertBanner
            variant="success"
            title={
              activeReminder.completedBy?.name
                ? t('reminders.completion.completedBy', 'Completed by {{name}}', {
                    name: activeReminder.completedBy.name,
                  })
                : t('reminders.oneTimeCompletedNotice', 'Completed manually by the assigned team member.')
            }
            description={
              <>
                {activeReminder.completedAt && (
                  <div>
                    {t('reminders.completion.completedOn', 'Completed on {{date}}', {
                      date: `${formatDate(activeReminder.completedAt)} ${formatTime(
                        activeReminder.completedAt,
                        { locale: i18n.language },
                      )}`,
                    })}
                  </div>
                )}
                {activeReminder.completionNote && (
                  <div className="italic mt-1">"{activeReminder.completionNote}"</div>
                )}
              </>
            }
          />
        )}

        {/* Last Notified Strip */}
        <div className="px-4 py-3 rounded-xl bg-light-surface-container-low border border-hairline-border flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="ui-action-well-blue w-8 h-8 rounded-md flex items-center justify-center shrink-0">
              <AppIcon name="schedule" size="sm" />
            </div>
            <div>
              <span className="block font-label text-label-sm font-semibold uppercase text-light-on-surface-variant">
                {t('reminders.lastNotified', 'Last Notified')}
              </span>
              <span className="font-mono text-body-sm font-bold text-light-on-surface">
                {lastNotifiedText}
              </span>
            </div>
          </div>
          {activeReminder.creator?.name && (
            <div className="font-body text-body-sm text-light-on-surface-variant">
              {t('reminders.details.createdBy', 'Created By')}:{' '}
              <strong className="text-light-on-surface">{activeReminder.creator.name}</strong>
            </div>
          )}
        </div>

        {/* Metadata Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="flex items-start gap-2.5">
            <div className="ui-action-well-blue w-8 h-8 rounded-md flex items-center justify-center shrink-0">
              <AppIcon name="calendar_today" size="sm" />
            </div>
            <div>
              <span className="block font-label text-label-sm font-semibold uppercase text-light-on-surface-variant">
                {t('reminders.startDate', 'Start Date')}
              </span>
              <span className="font-mono text-body-sm font-semibold text-light-on-surface">
                {formatDate(activeReminder.startDate)}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <div className="ui-action-well-blue w-8 h-8 rounded-md flex items-center justify-center shrink-0">
              <AppIcon name="schedule" size="sm" />
            </div>
            <div>
              <span className="block font-label text-label-sm font-semibold uppercase text-light-on-surface-variant">
                {t('reminders.reminderTime', 'Reminder Time')}
              </span>
              <span className="font-mono text-body-sm font-semibold text-light-on-surface">
                {activeReminder.reminderTime}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <div className="ui-action-well-blue w-8 h-8 rounded-md flex items-center justify-center shrink-0">
              <AppIcon name="repeat" size="sm" />
            </div>
            <div>
              <span className="block font-label text-label-sm font-semibold uppercase text-light-on-surface-variant">
                {t('reminders.recurrence', 'Recurrence')}
              </span>
              <span className="font-body text-body-sm font-semibold text-light-on-surface">
                {formatRecurrenceText()}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <div className="ui-action-well-blue w-8 h-8 rounded-md flex items-center justify-center shrink-0">
              <AppIcon name="send" size="sm" />
            </div>
            <div>
              <span className="block font-label text-label-sm font-semibold uppercase text-light-on-surface-variant">
                {t('reminders.dispatches', 'Dispatches')}
              </span>
              <span className="font-mono text-body-sm font-semibold text-light-on-surface">
                {activeReminder.sentCount ?? 0} {t('reminders.sent', 'sent')}
              </span>
            </div>
          </div>

          {activeReminder.category && (
            <div className="flex items-start gap-2.5 sm:col-span-2">
              <div className="ui-action-well-blue w-8 h-8 rounded-md flex items-center justify-center shrink-0">
                <AppIcon name="sell" size="sm" />
              </div>
              <div>
                <span className="block font-label text-label-sm font-semibold uppercase text-light-on-surface-variant">
                  {t('reminders.category', 'Category')}
                </span>
                <span className="font-body text-body-sm font-semibold text-light-on-surface">
                  {activeReminder.category}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Description */}
        {activeReminder.description && (
          <div className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm font-semibold uppercase text-light-on-surface-variant">
              {t('reminders.description', 'Description')}
            </span>
            <div className="p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border font-body text-body-sm text-light-on-surface leading-relaxed whitespace-pre-wrap">
              {activeReminder.description}
            </div>
          </div>
        )}

        {/* Assigned Recipients */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <AppIcon name="group" size="sm" className="text-light-primary" />
            <span className="font-headline text-body-md font-bold text-light-on-surface">
              {t('reminders.assignedTo', 'Assigned To')} ({activeReminder.assignees.length})
            </span>
          </div>

          <div className="flex flex-col gap-2">
            {activeReminder.assignees.map((a) => {
              const initial = (a.name || 'U').charAt(0).toUpperCase();
              const isLocalProxyDoctor = !a.userId && Boolean(a.doctorId);

              return (
                <div
                  key={a.id}
                  className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-light-surface-container-low border border-hairline-border"
                >
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center font-headline text-body-md font-bold text-white shrink-0 ${
                      isLocalProxyDoctor ? 'bg-amber-500' : 'bg-light-primary'
                    }`}
                  >
                    {initial}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="font-body text-body-sm font-semibold text-light-on-surface truncate">
                      {a.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-label-sm text-light-on-surface-variant">
                      {a.email && <span className="truncate">{a.email}</span>}
                      <StageBadge variant={a.profession === 'Doctor' ? 'blue' : 'slate'} size="sm">
                        {a.profession}
                      </StageBadge>
                      {isLocalProxyDoctor && (
                        <StageBadge variant="amber" size="sm">
                          <AppIcon name="gpp_maybe" size="xs" />
                          <span>
                            {t('reminders.completion.noPortalAccess', 'No Portal Login (Lab Admin Proxy)')}
                          </span>
                        </StageBadge>
                      )}
                    </div>
                  </div>

                  {isLocalProxyDoctor && a.doctor?.phone && (
                    <a
                      href={`tel:${a.doctor.phone}`}
                      className="ui-btn-secondary !min-h-[36px] !px-3 !py-1.5 text-label-md no-underline"
                    >
                      <AppIcon name="call" size="xs" />
                      <span>{a.doctor.phone}</span>
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Optional Completion Note Input */}
        {canShowCompletionControls && !isCompletedSeries && !isCancelledSeries && (
          <div className="p-3.5 rounded-xl bg-light-surface-container-low border border-hairline-border flex flex-col gap-2">
            <label className="font-label text-label-md font-semibold text-light-on-surface">
              {t('reminders.completion.noteLabel', 'Completion Note (Optional)')}
            </label>
            <textarea
              className="ui-textarea !min-h-[60px]"
              rows={2}
              value={completionNote}
              onChange={(e) => setCompletionNote(e.target.value)}
              placeholder={t(
                'reminders.completion.notePlaceholder',
                'Add a quick note about actions taken or doctor follow-up...',
              )}
            />
          </div>
        )}

        {/* Occurrence Schedule & Breakdown */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AppIcon name="calendar_today" size="sm" className="text-light-primary" />
              <span className="font-headline text-body-md font-bold text-light-on-surface">
                {t('reminders.scheduleBreakdown', 'Occurrence Schedule & Breakdown')}
              </span>
            </div>
            <span className="font-label text-label-md font-semibold text-light-on-surface-variant">
              {t('reminders.breakdownCompleted', '{{completed}} of {{total}} completed', {
                completed: scheduleResult.completedCount,
                total: scheduleResult.totalCount,
              })}
            </span>
          </div>

          <div className="max-h-[280px] overflow-y-auto bento-thin-scroll flex flex-col gap-2 pr-1">
            {scheduleResult.occurrences.map((occ) => {
              const isFocused = Boolean(
                focusOccurrenceKey && occ.occurrenceKey === focusOccurrenceKey,
              );

              return (
                <div
                  key={occ.occurrenceKey}
                  ref={(el) => {
                    occRefs.current[occ.occurrenceKey] = el;
                  }}
                  className={`flex flex-col gap-2 p-3 rounded-xl border ${
                    isFocused
                      ? 'bg-stage-blue-bg/60 border-light-primary'
                      : occ.status === 'COMPLETED'
                        ? 'bg-stage-emerald-bg/40 border-stage-emerald-border'
                        : occ.status === 'IN_PROGRESS' && occ.isOverdue
                          ? 'bg-stage-rose-bg/30 border-stage-rose-border'
                          : occ.status === 'IN_PROGRESS'
                            ? 'bg-stage-blue-bg/30 border-stage-blue-border'
                            : 'bg-light-surface border-hairline-border'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <StageBadge variant="slate" size="sm" mono>
                        #{occ.index}
                      </StageBadge>
                      <span className="font-body text-body-sm font-semibold text-light-on-surface">
                        {occ.dateFormatted}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-label-sm text-light-on-surface-variant">
                        <AppIcon name="schedule" size="xs" />
                        <span>{occ.time}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {occ.totalAssigneeCount > 1 && (
                        <StageBadge
                          variant={
                            occ.completedAssigneeCount >= occ.totalAssigneeCount ? 'emerald' : 'slate'
                          }
                          size="sm"
                          mono
                        >
                          {t('reminders.completion.assigneeProgress', '{{done}}/{{total}} users', {
                            done: occ.completedAssigneeCount,
                            total: occ.totalAssigneeCount,
                          })}
                        </StageBadge>
                      )}
                      {renderOccurrenceBadge(occ)}
                      {occ.completedLate && occ.status === 'COMPLETED' && (
                        <StageBadge variant="amber" size="sm">
                          {t('reminders.status.completedLate', 'Completed Late')}
                        </StageBadge>
                      )}
                    </div>
                  </div>

                  {occ.assigneeStatuses.length > 0 && (
                    <div className="flex flex-col gap-1 pt-1.5 border-t border-dashed border-hairline-border">
                      {occ.assigneeStatuses.map((asItem) => (
                        <div
                          key={asItem.assigneeId}
                          className="flex flex-wrap items-center justify-between gap-2 text-label-md"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <AppIcon
                              name={asItem.completed ? 'check_circle' : 'schedule'}
                              size="xs"
                              className={
                                asItem.completed
                                  ? 'text-stage-emerald-text shrink-0'
                                  : 'text-light-on-surface-variant shrink-0'
                              }
                            />
                            <span
                              className={`font-semibold ${
                                asItem.completed
                                  ? 'text-light-on-surface'
                                  : 'text-light-on-surface-variant'
                              }`}
                            >
                              {asItem.name}
                            </span>
                            {asItem.isProxy && asItem.completedByName && (
                              <span className="text-light-on-surface-variant text-label-sm">
                                ({t('reminders.completion.proxyCompletedBy', 'via {{name}}', {
                                  name: asItem.completedByName,
                                })})
                              </span>
                            )}
                            {asItem.completionNote && (
                              <span className="italic text-light-on-surface-variant">
                                — "{asItem.completionNote}"
                              </span>
                            )}
                          </div>

                          <span
                            className={`font-mono text-label-sm font-semibold ${
                              asItem.completed
                                ? 'text-stage-emerald-text'
                                : 'text-light-on-surface-variant'
                            }`}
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

                  {isAssignedUser && occ.myCompleted && occ.status !== 'COMPLETED' && (
                    <div className="inline-flex items-center gap-1.5 font-label text-label-sm font-semibold text-stage-emerald-text">
                      <AppIcon name="check_circle" size="xs" />
                      <span>{t('reminders.completion.youCompleted', 'Completed by you')}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Completion & Audit History */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <AppIcon name="history" size="sm" className="text-light-primary" />
            <span className="font-headline text-body-md font-bold text-light-on-surface">
              {t('reminders.completion.auditHistory', 'Completion Audit History')}
            </span>
          </div>

          {completionAuditEntries.length === 0 ? (
            <div className="px-3.5 py-2.5 rounded-lg bg-light-surface-container-low border border-hairline-border font-body text-label-md text-light-on-surface-variant">
              {t('reminders.completion.noAuditYet', 'No completion activity recorded yet.')}
            </div>
          ) : (
            <div className="max-h-[160px] overflow-y-auto bento-thin-scroll flex flex-col gap-1.5">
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
                    className="px-3 py-2 rounded-lg bg-light-surface-container-low border border-hairline-border flex flex-wrap items-start justify-between gap-2 text-label-md"
                  >
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-light-on-surface">{actorName}</span>
                        <StageBadge
                          variant={action === 'REMINDER_REOPENED' ? 'amber' : 'emerald'}
                          size="sm"
                        >
                          {actionLabel}
                        </StageBadge>
                        {occDateLabel && (
                          <span className="text-light-on-surface-variant font-mono text-label-sm">
                            • {formatDate(occDateLabel)}
                          </span>
                        )}
                      </div>
                      {note && (
                        <div className="text-label-sm italic text-light-on-surface-variant">
                          "{note}"
                        </div>
                      )}
                    </div>
                    <span className="font-mono text-label-sm text-light-on-surface-variant whitespace-nowrap">
                      {formatDateTime(ts, { locale: i18n.language })}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Info Notice */}
        <AlertBanner
          variant="info"
          message={
            isCompletedSeries
              ? t('reminders.oneTimeCompletedNotice', 'Completed manually by the assigned team member.')
              : t(
                  'reminders.completion.workflowNotice',
                  'Notifications are sent 2 hours ahead. Occurrences become In Progress at the scheduled time and move to Completed once all assigned users finish.',
                )
          }
        />
      </div>
    </ModalShell>
  );
};
