import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  Plus,
  Search,
  RotateCcw,
  Eye,
  Edit2,
  Trash2,
  Clock,
  Calendar,
  AlertTriangle,
  XCircle,
  Repeat,
  User,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import api from '../services/api';
import {
  reminderService,
  ReminderItem,
  AssignedOccurrenceItem,
} from '../services/reminderService';
import { useAuth } from '../core/context/AuthContext';
import { useModule } from '../core/context/ModuleContext';
import { useToast } from '../core/context/ToastContext';
import { useNotifications } from '../core/context/NotificationContext';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { Tooltip } from '../components/common/Tooltip';
import { Pagination } from '../components/common/Pagination';
import { DeleteConfirmationModal } from '../components/common/DeleteConfirmationModal';
import { CalendarView, CalendarEvent } from '../components/common/CalendarView';
import { formatDate } from '../core/utils/dateUtils';
import { CreateReminderModal } from '../components/reminders/CreateReminderModal';
import { ViewReminderModal } from '../components/reminders/ViewReminderModal';
import {
  generateOccurrenceSchedule,
  formatOverdueDuration,
  isReminderCancellable,
} from '../utils/reminderOccurrences';

export const RemindersPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isSpanish = i18n.language?.toLowerCase().startsWith('es');
  const [searchParams, setSearchParams] = useSearchParams();
  const { isTenantAdmin, isLabAdmin, isClinicAdmin, user } = useAuth();
  const { activeModuleMode, enabledModules } = useModule();
  const toast = useToast();
  const { reminderSyncTick, triggerReminderSync } = useNotifications();

  const currentModuleKey = useMemo(() => {
    if (activeModuleMode && activeModuleMode !== 'PLATFORM') {
      return activeModuleMode;
    }
    if (!isTenantAdmin && user?.allowedModules && user.allowedModules.length > 0) {
      return user.allowedModules[0];
    }
    const saved = localStorage.getItem('ud_active_module_mode');
    if (saved && (saved === 'LAB' || saved === 'CLINIC')) {
      return saved;
    }
    return enabledModules[0] || 'CLINIC';
  }, [activeModuleMode, isTenantAdmin, user?.allowedModules, enabledModules]);

  const isManager = Boolean(isTenantAdmin || isLabAdmin || isClinicAdmin);
  const canCreate = !isTenantAdmin && (currentModuleKey === 'CLINIC' ? isClinicAdmin : isLabAdmin);
  const canEdit = !isTenantAdmin && (currentModuleKey === 'CLINIC' ? isClinicAdmin : isLabAdmin);

  const [scopeTab, setScopeTab] = useState<'all' | 'assigned_to_me'>(
    isManager ? 'all' : 'assigned_to_me',
  );
  const isAssignedToMeView = !isManager || scopeTab === 'assigned_to_me';

  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [assignedOccurrences, setAssignedOccurrences] = useState<AssignedOccurrenceItem[]>([]);
  const [highlightedOccurrenceId, setHighlightedOccurrenceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [total, setTotal] = useState(0);
  const [myOverdueCount, setMyOverdueCount] = useState(0);

  // Filters
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [recurrenceFilter, setRecurrenceFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Modals state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [reminderToEdit, setReminderToEdit] = useState<ReminderItem | null>(null);
  const [reminderToView, setReminderToView] = useState<ReminderItem | null>(null);
  const [focusedOccurrenceKey, setFocusedOccurrenceKey] = useState<string | null>(null);
  const [reminderToDelete, setReminderToDelete] = useState<ReminderItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reminderToCancel, setReminderToCancel] = useState<ReminderItem | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [quickBusyId, setQuickBusyId] = useState<string | null>(null);

  // View mode: list or calendar
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');

  useEffect(() => {
    setScopeTab(isManager ? 'all' : 'assigned_to_me');
  }, [isManager]);

  const fetchMyOverdue = useCallback(async () => {
    try {
      const summary = await reminderService.getMySummary(currentModuleKey);
      setMyOverdueCount(summary?.overdueCount || 0);
    } catch {
      setMyOverdueCount(0);
    }
  }, [currentModuleKey]);

  const fetchReminders = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params: any = {
        page,
        limit,
        moduleKey: currentModuleKey,
        scope: isManager ? scopeTab : 'assigned_to_me',
      };

      if (search.trim()) params.search = search.trim();
      if (!isAssignedToMeView && priorityFilter !== 'ALL') params.priority = priorityFilter;
      if (recurrenceFilter !== 'ALL') params.recurrence = recurrenceFilter;
      if (statusFilter !== 'ALL') params.status = statusFilter;

      const res = await api.get('/reminders', { params });
      const items = Array.isArray(res.data)
        ? res.data
        : (res.data as any)?.data || [];
      const meta = (res as any).meta || (res.data as any)?.meta || {};

      if (isAssignedToMeView) {
        setAssignedOccurrences(items as AssignedOccurrenceItem[]);
        setReminders([]);
      } else {
        setReminders(items as ReminderItem[]);
        setAssignedOccurrences([]);
      }
      setTotal(meta.total !== undefined ? meta.total : items.length);
    } catch {
      if (!silent) {
        toast.error(t('reminders.notifications.loadFailed', 'Failed to load reminders.'));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [
    page,
    limit,
    search,
    priorityFilter,
    recurrenceFilter,
    statusFilter,
    currentModuleKey,
    isManager,
    scopeTab,
    isAssignedToMeView,
  ]);

  useEffect(() => {
    setPage(1);
    setSearch('');
    setPriorityFilter('ALL');
    setRecurrenceFilter('ALL');
    setStatusFilter('ALL');
  }, [currentModuleKey]);

  useEffect(() => {
    fetchReminders();
    fetchMyOverdue();
  }, [fetchReminders, fetchMyOverdue, reminderSyncTick]);

  // 60s silent sync so due occurrences reflect automatic transition to In Progress
  useEffect(() => {
    const timer = setInterval(() => {
      fetchReminders(true);
      fetchMyOverdue();
    }, 60_000);
    return () => clearInterval(timer);
  }, [fetchReminders, fetchMyOverdue]);

  // Support deep-link ?view=<reminderId>&occurrence=<occurrenceKey>
  useEffect(() => {
    const viewId = searchParams.get('view');
    const occParam = searchParams.get('occurrence');
    if (!viewId) return;

    reminderService
      .getById(viewId)
      .then((rem) => {
        const targetOccKey = occParam || rem.myActiveOccurrenceKey || rem.activeOccurrenceKey || null;
        if (isAssignedToMeView) {
          // Assignee view only shows occurrences whose notification has been sent (or completed)
          const hasVisibleOccurrence =
            (rem.occurrences || []).some(
              (o) =>
                Boolean(o.notified2hAt || o.overdueNotifiedAt || o.status === 'COMPLETED') ||
                Boolean(o.completions && o.completions.length > 0),
            ) ||
            (rem.notificationLogs || []).some(
              (l) => !l.alertType || l.alertType === 'PRE_2H' || l.alertType === 'OVERDUE',
            );

          if (hasVisibleOccurrence) {
            if (targetOccKey) {
              setHighlightedOccurrenceId(`${rem.id}__${targetOccKey}`);
            }
            setSearch(rem.title);
            setStatusFilter('ALL');
            setRecurrenceFilter('ALL');
            setViewMode('list');
            setPage(1);
          }
          const next = new URLSearchParams(searchParams);
          next.delete('view');
          next.delete('occurrence');
          setSearchParams(next, { replace: true });
        } else {
          setFocusedOccurrenceKey(targetOccKey);
          setReminderToView(rem);
        }
      })
      .catch(() => {});
  }, [searchParams, isAssignedToMeView, setSearchParams]);

  const handleCloseView = () => {
    setReminderToView(null);
    setFocusedOccurrenceKey(null);
    if (searchParams.has('view') || searchParams.has('occurrence')) {
      const next = new URLSearchParams(searchParams);
      next.delete('view');
      next.delete('occurrence');
      setSearchParams(next, { replace: true });
    }
  };

  const handleOpenView = (item: ReminderItem) => {
    setFocusedOccurrenceKey(
      isAssignedToMeView
        ? item.myActiveOccurrenceKey || item.activeOccurrenceKey || null
        : item.activeOccurrenceKey || null,
    );
    setReminderToView(item);
  };

  const handleResetFilters = () => {
    setSearch('');
    setPriorityFilter('ALL');
    setRecurrenceFilter('ALL');
    setStatusFilter('ALL');
    setHighlightedOccurrenceId(null);
    setPage(1);
  };

  const handleQuickCompleteOccurrence = async (occ: AssignedOccurrenceItem) => {
    setQuickBusyId(occ.id);
    try {
      await reminderService.updateStatus(occ.reminderId, {
        status: 'COMPLETED',
        occurrenceKey: occ.occurrenceKey,
      });

      toast.success(t('reminders.completion.completedSuccess', 'Reminder marked as completed.'));
      triggerReminderSync();
      fetchReminders();
      fetchMyOverdue();
    } catch (err: any) {
      toast.error(
        err.response?.data?.message ||
          t('reminders.notifications.actionFailed', 'Operation failed. Please try again.'),
      );
    } finally {
      setQuickBusyId(null);
    }
  };

  const handleQuickComplete = async (item: ReminderItem) => {
    setQuickBusyId(item.id);
    try {
      const isAssignedToMe = Boolean(
        user?.id && item.assignees?.some((a) => a.userId === user.id),
      );
      const localDoctors = !isAssignedToMe
        ? (item.assignees || []).filter((a) => !a.userId && a.doctorId)
        : [];
      const singleProxyDoctor =
        !isAssignedToMe && item.assignees?.length === 1 && localDoctors.length === 1
          ? localDoctors[0]
          : undefined;

      await reminderService.updateStatus(item.id, {
        status: 'COMPLETED',
        occurrenceKey: isAssignedToMe
          ? item.myActiveOccurrenceKey || item.activeOccurrenceKey || undefined
          : item.activeOccurrenceKey || undefined,
        proxyForAssigneeId: singleProxyDoctor?.id,
      });

      toast.success(t('reminders.completion.completedSuccess', 'Reminder marked as completed.'));
      triggerReminderSync();
      fetchReminders();
      fetchMyOverdue();
    } catch (err: any) {
      toast.error(
        err.response?.data?.message ||
          t('reminders.notifications.actionFailed', 'Operation failed. Please try again.'),
      );
    } finally {
      setQuickBusyId(null);
    }
  };

  const handleCancelConfirm = async () => {
    if (!reminderToCancel) return;
    setCancelling(true);
    try {
      await api.patch(`/reminders/${reminderToCancel.id}/cancel`);
      toast.success(t('reminders.cancelSuccess', 'Reminder cancelled successfully.'));
      setReminderToCancel(null);
      if (reminderToView && reminderToView.id === reminderToCancel.id) {
        handleCloseView();
      }
      triggerReminderSync();
      fetchReminders();
      fetchMyOverdue();
    } catch (err: any) {
      toast.error(
        err.response?.data?.message ||
          t('reminders.notifications.actionFailed', 'Failed to cancel reminder.'),
      );
    } finally {
      setCancelling(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!reminderToDelete) return;
    setDeleting(true);
    try {
      await api.delete(`/reminders/${reminderToDelete.id}`);
      toast.success(t('reminders.notifications.deleteSuccess', 'Reminder deleted successfully.'));
      setReminderToDelete(null);
      triggerReminderSync();
      fetchReminders();
      fetchMyOverdue();
    } finally {
      setDeleting(false);
    }
  };

  const priorityOptions = [
    { value: 'ALL', label: t('reminders.filters.allPriorities', 'All Priorities') },
    { value: 'LOW', label: t('reminders.priorities.low', 'Low') },
    { value: 'MEDIUM', label: t('reminders.priorities.medium', 'Medium') },
    { value: 'HIGH', label: t('reminders.priorities.high', 'High') },
    { value: 'URGENT', label: t('reminders.priorities.urgent', 'Urgent') },
  ];

  const recurrenceOptions = [
    { value: 'ALL', label: t('reminders.filters.allRecurrences', 'All Recurrences') },
    { value: 'ONE_TIME', label: t('reminders.oneTime', 'One time') },
    { value: 'DAILY', label: t('reminders.daily', 'Daily') },
    { value: 'WEEKLY', label: t('reminders.weekly', 'Weekly') },
    { value: 'MONTHLY', label: t('reminders.monthly', 'Monthly') },
    { value: 'YEARLY', label: t('reminders.yearly', 'Yearly') },
  ];

  const statusOptions = [
    { value: 'ALL', label: t('reminders.filters.allStatuses', 'All Statuses') },
    { value: 'PENDING', label: t('reminders.filters.pendingOnly', 'Pending') },
    { value: 'IN_PROGRESS', label: t('reminders.filters.inProgressOnly', 'In Progress') },
    { value: 'OVERDUE', label: t('reminders.filters.overdueOnly', 'Overdue') },
    { value: 'COMPLETED', label: t('reminders.filters.completedOnly', 'Completed') },
    { value: 'CANCELLED', label: t('reminders.filters.cancelledOnly', 'Cancelled') },
  ];

  const getStatusBadge = (status?: string) => {
    switch (status) {
      case 'COMPLETED':
      case 'WAITING_OTHERS':
        return {
          bg: 'var(--badge-success-bg, #dcfce7)',
          text: 'var(--emerald-700, #15803d)',
          border: 'var(--emerald-200, #a7f3d0)',
          label:
            status === 'WAITING_OTHERS'
              ? t('reminders.completion.youCompleted', 'Completed by you')
              : t('reminders.status.completed', 'Completed'),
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

  const getPriorityBadge = (p: string) => {
    switch (p) {
      case 'URGENT':
        return { bg: 'var(--badge-danger-bg)', text: 'var(--rose-700, #b91c1c)' };
      case 'HIGH':
        return { bg: 'var(--badge-warning-bg)', text: 'var(--amber-700, #b45309)' };
      case 'MEDIUM':
        return { bg: 'var(--badge-primary-bg)', text: 'var(--primary-700, #0f766e)' };
      default:
        return { bg: 'var(--badge-gray-bg, #f1f5f9)', text: 'var(--text-muted)' };
    }
  };

  const canActOnItem = (item: ReminderItem) => {
    if (
      item.computedStatus === 'COMPLETED' ||
      item.computedStatus === 'CANCELLED' ||
      item.isActive === false
    ) {
      return false;
    }
    const isAssigned = Boolean(user?.id && item.assignees?.some((a) => a.userId === user.id));
    if (isAssigned) {
      return Boolean(item.myPendingActionable);
    }
    return !isAssignedToMeView && canEdit;
  };

  const renderBadgeCluster = (
    statusKey?: string,
    showOverdue = false,
    overdueMins = 0,
    showAwaitingOthersHint = false,
  ) => {
    const statusBadge = getStatusBadge(statusKey);
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
        <span
          style={{
            fontSize: '11px',
            fontWeight: 700,
            padding: '3px 8px',
            borderRadius: '9999px',
            backgroundColor: statusBadge.bg,
            color: statusBadge.text,
            border: `1px solid ${statusBadge.border}`,
            textTransform: 'uppercase',
            letterSpacing: '0.03em',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            whiteSpace: 'nowrap',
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
        {showAwaitingOthersHint && (
          <span style={{ fontSize: '11px', fontWeight: 600, color: '#1d4ed8', whiteSpace: 'nowrap' }}>
            {t('reminders.completion.awaitingOthersShort', 'In Progress (Co-assignees)')}
          </span>
        )}
        {showOverdue && (
          <span
            style={{
              fontSize: '10.5px',
              fontWeight: 700,
              padding: '3px 7px',
              borderRadius: '9999px',
              backgroundColor: '#fee2e2',
              color: '#b91c1c',
              border: '1px solid #fecaca',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              whiteSpace: 'nowrap',
            }}
          >
            <AlertTriangle size={11} />
            {t('reminders.status.overdueBy', 'Overdue by {{duration}}', {
              duration: formatOverdueDuration(overdueMins, isSpanish),
            })}
          </span>
        )}
      </div>
    );
  };

  const renderStatusCluster = (item: ReminderItem) => {
    const showOverdue =
      Boolean(item.isOverdue) &&
      item.computedStatus !== 'COMPLETED' &&
      item.computedStatus !== 'CANCELLED';

    return renderBadgeCluster(item.computedStatus, showOverdue, item.overdueMinutes || 0, false);
  };

  const renderOccurrenceStatusCluster = (occ: AssignedOccurrenceItem) => {
    return renderBadgeCluster(occ.status, occ.isOverdue, occ.overdueMinutes || 0, false);
  };

  const renderOccurrenceAction = (occ: AssignedOccurrenceItem, fullWidth = false) => {
    const busy = quickBusyId === occ.id;
    if (occ.canComplete) {
      return (
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={busy}
          onClick={() => handleQuickCompleteOccurrence(occ)}
          style={{
            minHeight: fullWidth ? '42px' : '36px',
            flex: fullWidth ? '1 1 100%' : undefined,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            fontSize: fullWidth ? '12.5px' : '12px',
          }}
        >
          <CheckCircle2 size={fullWidth ? 15 : 14} />
          <span>
            {busy
              ? t('common.loading', 'Processing...')
              : t('reminders.actions.markCompleted', 'Mark as Complete')}
          </span>
        </button>
      );
    }

    if (occ.myCompleted) {
      return (
        <span
          style={{
            fontSize: fullWidth ? '12.5px' : '12px',
            fontWeight: 600,
            color: '#15803d',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
          }}
        >
          <CheckCircle2 size={fullWidth ? 15 : 14} />
          <span>{t('reminders.status.completedBadge', 'Completed')}</span>
        </span>
      );
    }

    if (occ.status === 'CANCELLED') {
      return <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>—</span>;
    }

    return (
      <span
        style={{
          fontSize: fullWidth ? '12.5px' : '12px',
          fontWeight: 500,
          color: 'var(--text-muted)',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
        }}
      >
        <Clock size={fullWidth ? 14 : 13} />
        <span>{t('reminders.status.scheduled', 'Scheduled')}</span>
      </span>
    );
  };

  const activeListCount = isAssignedToMeView ? assignedOccurrences.length : reminders.length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '14px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                backgroundColor: 'var(--badge-primary-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--primary-600)',
              }}
            >
              <Bell size={20} />
            </div>
            <h1 style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-heading)', margin: 0 }}>
              {t('modulePage.remindersTitle', 'Reminder & Follow-ups')}
            </h1>
          </div>
          <p style={{ fontSize: '13.5px', color: 'var(--text-muted)', margin: 0 }}>
            {t(
              'modulePage.remindersDesc',
              'Track and manage production reminders, doctor follow-ups, and calendar alerts.',
            )}
          </p>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {myOverdueCount > 0 && (
            <button
              type="button"
              onClick={() => {
                if (isManager) setScopeTab('assigned_to_me');
                setStatusFilter('OVERDUE');
                setViewMode('list');
                setPage(1);
              }}
              className="btn btn-secondary"
              style={{
                minHeight: '40px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                backgroundColor: 'rgba(254, 226, 226, 0.7)',
                borderColor: '#fca5a5',
                color: '#b91c1c',
                fontWeight: 700,
                fontSize: '12.5px',
              }}
            >
              <AlertTriangle size={14} />
              <span>
                {myOverdueCount} {t('reminders.status.overdue', 'Overdue')}
              </span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setViewMode(viewMode === 'list' ? 'calendar' : 'list')}
            style={{
              minHeight: '40px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontWeight: 600,
              fontSize: '13px',
            }}
          >
            <Calendar size={15} />
            <span>
              {viewMode === 'list'
                ? t('calendar.calendarView', 'Calendar View')
                : t('calendar.listView', 'List View')}
            </span>
          </button>

          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setReminderToEdit(null);
                setIsCreateOpen(true);
              }}
              style={{ minHeight: '40px', display: 'flex', alignItems: 'center', gap: '8px' }}
            >
              <Plus size={17} />
              <span>{t('reminders.createBtn', 'Create Reminder')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Scope Tabs for Managers (All Reminders vs Assigned to Me) */}
      {isManager && (
        <div
          style={{
            display: 'inline-flex',
            gap: '6px',
            padding: '4px',
            borderRadius: '10px',
            backgroundColor: 'var(--bg-surface, #f8fafc)',
            border: '1px solid var(--border-color)',
            width: 'fit-content',
            maxWidth: '100%',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            className={`btn btn-sm ${scopeTab === 'all' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              setScopeTab('all');
              setHighlightedOccurrenceId(null);
              setPage(1);
            }}
            style={{ minHeight: '38px', fontSize: '12.5px', fontWeight: 600 }}
          >
            {t('reminders.tabs.allReminders', 'All Reminders')}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${scopeTab === 'assigned_to_me' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              setScopeTab('assigned_to_me');
              setReminderToView(null);
              setFocusedOccurrenceKey(null);
              setHighlightedOccurrenceId(null);
              setPage(1);
            }}
            style={{ minHeight: '38px', fontSize: '12.5px', fontWeight: 600 }}
          >
            {t('reminders.tabs.assignedToMe', 'Assigned to Me')}
          </button>
        </div>
      )}

      {viewMode === 'list' ? (
        <>
          {/* Filter Row */}
          <div
            className="card reminders-filter-bar"
            style={{
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              backgroundColor: 'var(--bg-card)',
              borderRadius: '12px',
            }}
          >
            <div
              className="reminders-filter-search"
              style={{ position: 'relative', flex: 1, minWidth: '220px', maxWidth: '380px' }}
            >
              <Search
                size={16}
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="text"
                className="input"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={
                  isAssignedToMeView
                    ? t(
                        'reminders.filters.searchAssignedPlaceholder',
                        'Search by reminder name or description...',
                      )
                    : t(
                        'reminders.filters.searchPlaceholder',
                        'Search by title, category, description, or assignee...',
                      )
                }
                style={{ paddingLeft: '36px', width: '100%', height: '40px' }}
              />
            </div>

            <div
              className="reminders-filter-dropdowns"
              style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}
            >
              <div style={{ width: '155px', minWidth: '130px' }}>
                <SearchableSelect
                  options={statusOptions}
                  value={statusFilter}
                  onChange={(val) => {
                    setStatusFilter(val);
                    setPage(1);
                  }}
                />
              </div>

              {!isAssignedToMeView && (
                <div style={{ width: '150px', minWidth: '130px' }}>
                  <SearchableSelect
                    options={priorityOptions}
                    value={priorityFilter}
                    onChange={(val) => {
                      setPriorityFilter(val);
                      setPage(1);
                    }}
                  />
                </div>
              )}

              <div style={{ width: '160px', minWidth: '130px' }}>
                <SearchableSelect
                  options={recurrenceOptions}
                  value={recurrenceFilter}
                  onChange={(val) => {
                    setRecurrenceFilter(val);
                    setPage(1);
                  }}
                />
              </div>
            </div>

            {(search ||
              (!isAssignedToMeView && priorityFilter !== 'ALL') ||
              recurrenceFilter !== 'ALL' ||
              statusFilter !== 'ALL') && (
              <button
                type="button"
                className="btn btn-secondary reminders-filter-reset-btn"
                onClick={handleResetFilters}
                style={{
                  height: '40px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap',
                }}
              >
                <RotateCcw size={14} />
                <span>{t('reminders.filters.reset', 'Reset Filters')}</span>
              </button>
            )}
          </div>

          {/* Reminders List Card: Desktop Table + Mobile Stacked Cards (Rule 10 & Rule 11) */}
          <div className="card" style={{ padding: 0, overflow: 'hidden', borderRadius: '12px' }}>
            {/* Desktop Table */}
            <div className="table-responsive reminders-desktop-table">
              <table
                className="table"
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  textAlign: 'left',
                  tableLayout: 'auto',
                }}
              >
                <thead>
                  <tr
                    style={{
                      backgroundColor: 'var(--table-th-bg)',
                      borderBottom: '1px solid var(--border-color)',
                    }}
                  >
                    {isAssignedToMeView ? (
                      <>
                        <th style={{ padding: '12px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                          {t('reminders.table.reminderName', 'Reminder Name')}
                        </th>
                        <th style={{ padding: '12px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                          {t('reminders.description', 'Description')}
                        </th>
                        <th style={{ padding: '12px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                          {t('reminders.table.scheduledDateTime', 'Scheduled Date & Time')}
                        </th>
                        <th style={{ padding: '12px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                          {t('reminders.table.status', 'Status')}
                        </th>
                        <th style={{ padding: '12px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right' }}>
                          {t('reminders.table.actions', 'Actions')}
                        </th>
                      </>
                    ) : (
                      <>
                        <th style={{ padding: '12px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                          {t('reminders.table.titleAndCategory', 'Title & Category')}
                        </th>
                        <th style={{ padding: '12px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                          {t('reminders.table.status', 'Status')}
                        </th>
                        <th style={{ padding: '12px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                          {t('reminders.table.priority', 'Priority')}
                        </th>
                        <th style={{ padding: '12px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                          {t('reminders.table.recurrence', 'Recurrence')}
                        </th>
                        <th style={{ padding: '12px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                          {t('reminders.table.scheduledTime', 'Scheduled / Start Date & Time')}
                        </th>
                        <th style={{ padding: '12px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                          {t('reminders.table.assignedTo', 'Assigned To')}
                        </th>
                        <th style={{ padding: '12px 16px', fontSize: '11.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right' }}>
                          {t('reminders.table.actions', 'Actions')}
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td
                        colSpan={isAssignedToMeView ? 5 : 7}
                        style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)' }}
                      >
                        {t('common.loading', 'Loading reminders...')}
                      </td>
                    </tr>
                  ) : activeListCount === 0 ? (
                    <tr>
                      <td colSpan={isAssignedToMeView ? 5 : 7} style={{ padding: '50px 20px', textAlign: 'center' }}>
                        <div
                          style={{
                            width: '48px',
                            height: '48px',
                            borderRadius: '12px',
                            backgroundColor: 'var(--badge-primary-bg)',
                            color: 'var(--primary-600)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            margin: '0 auto 12px',
                          }}
                        >
                          <Bell size={24} />
                        </div>
                        <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-heading)', margin: '0 0 6px 0' }}>
                          {t('reminders.table.noReminders', 'No reminders found')}
                        </h3>
                        <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '0 0 16px 0', maxWidth: '360px', marginLeft: 'auto', marginRight: 'auto' }}>
                          {t('reminders.table.noRemindersDesc', 'There are no reminders matching your current search or filter criteria.')}
                        </p>
                        {canCreate && !isAssignedToMeView && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => {
                              setReminderToEdit(null);
                              setIsCreateOpen(true);
                            }}
                          >
                            {t('reminders.table.createFirstReminder', 'Create First Reminder')}
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : isAssignedToMeView ? (
                    assignedOccurrences.map((occ) => {
                      const isHighlighted = highlightedOccurrenceId === occ.id;

                      return (
                        <tr
                          key={occ.id}
                          style={{
                            borderBottom: '1px solid var(--border-color)',
                            backgroundColor: isHighlighted
                              ? 'rgba(14, 165, 233, 0.10)'
                              : occ.isOverdue
                              ? 'rgba(254, 226, 226, 0.16)'
                              : undefined,
                          }}
                        >
                          <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                            <span style={{ fontWeight: 600, color: 'var(--text-heading)', fontSize: '13.5px' }}>
                              {occ.title}
                            </span>
                          </td>

                          <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                            {occ.description ? (
                              <div
                                style={{
                                  fontSize: '13px',
                                  color: 'var(--text-main)',
                                  lineHeight: 1.45,
                                  maxWidth: '380px',
                                  whiteSpace: 'pre-wrap',
                                  wordBreak: 'break-word',
                                }}
                              >
                                {occ.description}
                              </div>
                            ) : (
                              <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>—</span>
                            )}
                          </td>

                          <td style={{ padding: '12px 16px', verticalAlign: 'middle', fontSize: '13px', color: 'var(--text-main)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}>
                              <Calendar size={13} style={{ color: 'var(--text-muted)' }} />
                              <span>{formatDate(occ.occurrenceDateKey)}</span>
                              <span style={{ fontWeight: 600, color: 'var(--primary-600)' }}>
                                {occ.reminderTime}
                              </span>
                            </div>
                          </td>

                          <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                            {renderOccurrenceStatusCluster(occ)}
                          </td>

                          <td style={{ padding: '12px 16px', textAlign: 'right', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px' }}>
                              {renderOccurrenceAction(occ, false)}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    reminders.map((item) => {
                      const badge = getPriorityBadge(item.priority);
                      const hasLocalDoc = item.assignees?.some((a) => !a.userId && a.doctorId);
                      const actionable = canActOnItem(item);
                      const busy = quickBusyId === item.id;
                      const displayScheduleDate = item.nextScheduledAtUtc || item.startDate;

                      return (
                        <tr
                          key={item.id}
                          style={{
                            borderBottom: '1px solid var(--border-color)',
                            backgroundColor:
                              item.isOverdue && item.computedStatus !== 'COMPLETED'
                                ? 'rgba(254, 226, 226, 0.16)'
                                : undefined,
                          }}
                        >
                          <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                            <div style={{ fontWeight: 600, color: 'var(--text-heading)', fontSize: '13.5px' }}>
                              {item.title}
                            </div>
                            {item.category && (
                              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                                {item.category}
                              </div>
                            )}
                          </td>

                          <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                            {renderStatusCluster(item)}
                          </td>

                          <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                            <span
                              style={{
                                fontSize: '11px',
                                fontWeight: 700,
                                padding: '3px 8px',
                                borderRadius: '9999px',
                                backgroundColor: badge.bg,
                                color: badge.text,
                                textTransform: 'uppercase',
                                letterSpacing: '0.03em',
                              }}
                            >
                              {t(`reminders.priorities.${item.priority.toLowerCase()}`, item.priority)}
                            </span>
                          </td>

                          <td style={{ padding: '12px 16px', verticalAlign: 'middle', fontSize: '13px', color: 'var(--text-main)' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                  fontWeight: 600,
                                  color: 'var(--text-heading)',
                                  fontSize: '13px',
                                }}
                              >
                                <Repeat size={13} style={{ color: 'var(--text-muted)' }} />
                                <span>
                                  {item.recurrence === 'ONE_TIME'
                                    ? t('reminders.oneTime', 'One time')
                                    : t(
                                        `reminders.${item.recurrence.toLowerCase()}`,
                                        item.recurrence.charAt(0) + item.recurrence.slice(1).toLowerCase(),
                                      )}
                                </span>
                              </span>

                              {item.recurrence !== 'ONE_TIME' &&
                                (() => {
                                  const schedule = generateOccurrenceSchedule(
                                    item,
                                    i18n.language || 'en-US',
                                    new Date(),
                                    user?.id,
                                  );
                                  const done = schedule.completedCount;
                                  const occTotal = schedule.totalCount;
                                  const isAllDone = done >= occTotal && occTotal > 0;
                                  return (
                                    <span
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        padding: '2px 10px',
                                        borderRadius: '9999px',
                                        fontSize: '11.5px',
                                        fontWeight: 600,
                                        width: 'fit-content',
                                        backgroundColor: isAllDone ? '#dcfce7' : '#dbeafe',
                                        color: isAllDone ? '#16a34a' : '#2563eb',
                                      }}
                                    >
                                      {t('reminders.doneBadge', '{{done}}/{{total}} done', {
                                        done,
                                        total: occTotal,
                                      })}
                                    </span>
                                  );
                                })()}
                            </div>
                          </td>

                          <td style={{ padding: '12px 16px', verticalAlign: 'middle', fontSize: '13px', color: 'var(--text-main)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Calendar size={13} style={{ color: 'var(--text-muted)' }} />
                              <span>
                                {formatDate(displayScheduleDate)}
                              </span>
                              <span style={{ fontWeight: 600, color: 'var(--primary-600)' }}>
                                {item.reminderTime}
                              </span>
                            </div>
                          </td>

                          <td style={{ padding: '12px 16px', verticalAlign: 'middle' }}>
                            {item.assignees && item.assignees.length > 0 ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <Tooltip
                                  content={item.assignees
                                    .map((a) => `${a.name} (${a.profession})`)
                                    .join(', ')}
                                >
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '6px',
                                      padding: '4px 10px',
                                      borderRadius: '9999px',
                                      backgroundColor: '#eff6ff',
                                      color: '#2563eb',
                                      border: '1px solid #bfdbfe',
                                      fontSize: '12px',
                                      fontWeight: 600,
                                      cursor: 'default',
                                    }}
                                  >
                                    <User size={13} />
                                    <span>
                                      {item.assignees.length} {t('reminders.assigned', 'Assigned')}
                                    </span>
                                  </span>
                                </Tooltip>
                                {hasLocalDoc && (
                                  <Tooltip
                                    content={t(
                                      'reminders.completion.proxyAdminHint',
                                      'External Lab Doctors do not have a portal login. 2-hour & overdue alerts notify the Branch Lab Admin for follow-up.',
                                    )}
                                  >
                                    <span
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        padding: '3px 6px',
                                        borderRadius: '6px',
                                        backgroundColor: 'var(--badge-warning-bg, #fef3c7)',
                                        color: 'var(--amber-700, #b45309)',
                                        fontSize: '10.5px',
                                        fontWeight: 700,
                                      }}
                                    >
                                      <ShieldAlert size={11} />
                                    </span>
                                  </Tooltip>
                                )}
                              </div>
                            ) : (
                              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>—</span>
                            )}
                          </td>

                          <td style={{ padding: '12px 16px', textAlign: 'right', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px' }}>
                              {actionable && (
                                <Tooltip content={t('reminders.actions.markCompleted', 'Mark as Complete')}>
                                  <button
                                    type="button"
                                    className="btn-icon"
                                    disabled={busy}
                                    onClick={() => handleQuickComplete(item)}
                                    style={{ width: '34px', height: '34px', color: 'var(--emerald-600, #059669)' }}
                                  >
                                    <CheckCircle2 size={16} />
                                  </button>
                                </Tooltip>
                              )}

                              <Tooltip content={t('reminders.actions.view', 'View Details')}>
                                <button
                                  type="button"
                                  className="btn-icon"
                                  onClick={() => handleOpenView(item)}
                                  style={{ width: '34px', height: '34px' }}
                                >
                                  <Eye size={15} />
                                </button>
                              </Tooltip>

                              {canEdit &&
                                item.computedStatus !== 'COMPLETED' &&
                                item.computedStatus !== 'CANCELLED' && (
                                  <Tooltip content={t('reminders.actions.edit', 'Edit Reminder')}>
                                    <button
                                      type="button"
                                      className="btn-icon"
                                      onClick={() => {
                                        setReminderToEdit(item);
                                        setIsCreateOpen(true);
                                      }}
                                      style={{ width: '34px', height: '34px' }}
                                    >
                                      <Edit2 size={15} />
                                    </button>
                                  </Tooltip>
                                )}

                              {canEdit && isReminderCancellable(item) && (
                                <Tooltip content={t('reminders.cancelReminder', 'Cancel Reminder')}>
                                  <button
                                    type="button"
                                    className="btn-icon"
                                    onClick={() => setReminderToCancel(item)}
                                    style={{ width: '34px', height: '34px', color: 'var(--amber-600, #d97706)' }}
                                  >
                                    <XCircle size={15} />
                                  </button>
                                </Tooltip>
                              )}

                              {isTenantAdmin && (
                                <Tooltip content={t('reminders.actions.delete', 'Delete Reminder')}>
                                  <button
                                    type="button"
                                    className="btn-icon"
                                    onClick={() => setReminderToDelete(item)}
                                    style={{ width: '34px', height: '34px', color: 'var(--rose-600, #e11d48)' }}
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </Tooltip>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards View (< 768px) */}
            <div className="reminders-mobile-cards">
              {loading ? (
                <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  {t('common.loading', 'Loading reminders...')}
                </div>
              ) : activeListCount === 0 ? (
                <div style={{ padding: '36px 16px', textAlign: 'center' }}>
                  <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)', margin: '0 0 6px' }}>
                    {t('reminders.table.noReminders', 'No reminders found')}
                  </h3>
                  <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '0 0 14px' }}>
                    {t('reminders.table.noRemindersDesc', 'There are no reminders matching your current search or filter criteria.')}
                  </p>
                  {canCreate && !isAssignedToMeView && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        setReminderToEdit(null);
                        setIsCreateOpen(true);
                      }}
                      style={{ minHeight: '42px' }}
                    >
                      {t('reminders.table.createFirstReminder', 'Create First Reminder')}
                    </button>
                  )}
                </div>
              ) : isAssignedToMeView ? (
                assignedOccurrences.map((occ) => {
                  const isHighlighted = highlightedOccurrenceId === occ.id;

                  return (
                    <div
                      key={occ.id}
                      style={{
                        padding: '14px',
                        borderRadius: '12px',
                        border: isHighlighted
                          ? '1.5px solid var(--primary-500)'
                          : occ.isOverdue
                          ? '1px solid #fca5a5'
                          : '1px solid var(--border-color)',
                        backgroundColor: isHighlighted
                          ? 'rgba(14, 165, 233, 0.08)'
                          : occ.isOverdue
                          ? 'rgba(254, 226, 226, 0.28)'
                          : 'var(--bg-surface, #f8fafc)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: '14.5px', color: 'var(--text-heading)' }}>
                        {occ.title}
                      </div>

                      {renderOccurrenceStatusCluster(occ)}

                      <div
                        style={{
                          fontSize: '13px',
                          color: occ.description ? 'var(--text-main)' : 'var(--text-muted)',
                          lineHeight: 1.45,
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      >
                        {occ.description || '—'}
                      </div>

                      <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <Clock size={12} />
                        <span>
                          {formatDate(occ.occurrenceDateKey)} •{' '}
                          <strong style={{ color: 'var(--primary-600)' }}>{occ.reminderTime}</strong>
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', paddingTop: '6px', borderTop: '1px solid var(--border-color)' }}>
                        {renderOccurrenceAction(occ, true)}
                      </div>
                    </div>
                  );
                })
              ) : (
                reminders.map((item) => {
                  const badge = getPriorityBadge(item.priority);
                  const actionable = canActOnItem(item);
                  const busy = quickBusyId === item.id;
                  const displayScheduleDate = item.nextScheduledAtUtc || item.startDate;
                  const isOverdueCard = Boolean(item.isOverdue && item.computedStatus !== 'COMPLETED');

                  return (
                    <div
                      key={item.id}
                      style={{
                        padding: '14px',
                        borderRadius: '12px',
                        border: isOverdueCard
                          ? '1px solid #fca5a5'
                          : '1px solid var(--border-color)',
                        backgroundColor: isOverdueCard
                          ? 'rgba(254, 226, 226, 0.28)'
                          : 'var(--bg-surface, #f8fafc)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'flex-start' }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: '14.5px', color: 'var(--text-heading)' }}>
                            {item.title}
                          </div>
                          {item.category && (
                            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                              {item.category}
                            </div>
                          )}
                        </div>
                        <span
                          style={{
                            fontSize: '10.5px',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '9999px',
                            backgroundColor: badge.bg,
                            color: badge.text,
                            textTransform: 'uppercase',
                            flexShrink: 0,
                          }}
                        >
                          {t(`reminders.priorities.${item.priority.toLowerCase()}`, item.priority)}
                        </span>
                      </div>

                      {renderStatusCluster(item)}

                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Clock size={12} /> {formatDate(displayScheduleDate)} • {item.reminderTime}
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <User size={12} /> {item.assignees?.length || 0} {t('reminders.assigned', 'Assigned')}
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', paddingTop: '6px', borderTop: '1px solid var(--border-color)' }}>
                        {actionable && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busy}
                            onClick={() => handleQuickComplete(item)}
                            style={{ minHeight: '42px', flex: '1 1 130px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                          >
                            <CheckCircle2 size={15} />
                            <span>{t('reminders.actions.markCompleted', 'Mark as Complete')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleOpenView(item)}
                          style={{ minHeight: '42px', flex: '1 1 90px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                        >
                          <Eye size={14} />
                          <span>{t('reminders.actions.view', 'View Details')}</span>
                        </button>
                        {canEdit &&
                          item.computedStatus !== 'COMPLETED' &&
                          item.computedStatus !== 'CANCELLED' && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setReminderToEdit(item);
                                setIsCreateOpen(true);
                              }}
                              style={{ minHeight: '42px', minWidth: '44px' }}
                              aria-label={t('reminders.actions.edit', 'Edit Reminder')}
                            >
                              <Edit2 size={14} />
                            </button>
                          )}
                        {canEdit && isReminderCancellable(item) && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setReminderToCancel(item)}
                            style={{ minHeight: '42px', minWidth: '44px', color: 'var(--amber-600, #d97706)' }}
                            aria-label={t('reminders.cancelReminder', 'Cancel Reminder')}
                          >
                            <XCircle size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Pagination (Always rendered whenever total > 0 per Rule 11) */}
            {total > 0 && (
              <Pagination
                currentPage={page}
                totalPages={Math.ceil(total / limit) || 1}
                pageSize={limit}
                pageSizeOptions={[10, 25, 50, 100]}
                totalItems={total}
                onPageChange={(p) => setPage(p)}
                onPageSizeChange={(newSize) => {
                  setLimit(newSize);
                  setPage(1);
                }}
              />
            )}
          </div>
        </>
      ) : (
        <CalendarView
          title={t('calendar.remindersTitle', 'Reminders Calendar')}
          subtitle={t('calendar.remindersSubtitle', 'Overview of reminders scheduled by date')}
          events={
            isAssignedToMeView
              ? assignedOccurrences.map((occ): CalendarEvent => {
                  const statusBadge = getStatusBadge(occ.status);
                  return {
                    id: occ.id,
                    date: occ.occurrenceDateKey,
                    title: occ.title,
                    subtitle: occ.description
                      ? `${occ.reminderTime} • ${occ.description}`
                      : occ.reminderTime,
                    priorityColor: occ.isOverdue ? '#ef4444' : statusBadge.text,
                    badgeLabel: occ.isOverdue
                      ? t('reminders.status.overdue', 'Overdue')
                      : statusBadge.label,
                    badgeBg: occ.isOverdue ? '#fee2e2' : statusBadge.bg,
                    badgeColor: occ.isOverdue ? '#b91c1c' : statusBadge.text,
                    meta: occ,
                  };
                })
              : reminders.map((r): CalendarEvent => {
                  const priColors: Record<string, string> = {
                    URGENT: '#ef4444',
                    HIGH: '#f59e0b',
                    MEDIUM: '#0d9488',
                    LOW: '#94a3b8',
                  };
                  return {
                    id: r.id,
                    date: r.startDate,
                    title: r.title,
                    subtitle: r.category ? `${r.category} • ${r.reminderTime}` : r.reminderTime,
                    priorityColor: priColors[r.priority] || '#94a3b8',
                    badgeLabel: t(`reminders.priorities.${r.priority.toLowerCase()}`, r.priority),
                    badgeBg:
                      r.priority === 'URGENT'
                        ? 'var(--badge-danger-bg)'
                        : r.priority === 'HIGH'
                        ? 'var(--badge-warning-bg)'
                        : 'var(--badge-primary-bg)',
                    badgeColor:
                      r.priority === 'URGENT'
                        ? 'var(--rose-700, #b91c1c)'
                        : r.priority === 'HIGH'
                        ? 'var(--amber-700, #b45309)'
                        : 'var(--primary-700)',
                    meta: r,
                  };
                })
          }
          onEventClick={(ev) => {
            if (isAssignedToMeView) {
              const occ = assignedOccurrences.find((o) => o.id === ev.id);
              if (occ) {
                setHighlightedOccurrenceId(occ.id);
              }
              setViewMode('list');
              return;
            }
            const reminder = reminders.find((r) => r.id === ev.id);
            if (reminder) handleOpenView(reminder);
          }}
          onListViewClick={() => setViewMode('list')}
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder={t('calendar.searchReminders', 'Search reminders...')}
          filterControls={
            !isAssignedToMeView ? (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <div className="filter-select-fluid">
                  <SearchableSelect
                    options={priorityOptions}
                    value={priorityFilter}
                    onChange={(val) => {
                      setPriorityFilter(val);
                      setPage(1);
                    }}
                  />
                </div>
              </div>
            ) : undefined
          }
          icon={<Bell size={20} />}
          loading={loading}
        />
      )}

      {/* Create / Edit Modal */}
      <CreateReminderModal
        isOpen={isCreateOpen}
        onClose={() => {
          setIsCreateOpen(false);
          setReminderToEdit(null);
        }}
        onSuccess={() => {
          fetchReminders();
          fetchMyOverdue();
        }}
        reminderToEdit={reminderToEdit}
        moduleKey={currentModuleKey}
      />

      {/* View & Completion Details Modal (Managers All Reminders View ONLY) */}
      <ViewReminderModal
        isOpen={!isAssignedToMeView && Boolean(reminderToView)}
        onClose={handleCloseView}
        reminder={reminderToView}
        focusOccurrenceKey={focusedOccurrenceKey || reminderToView?.activeOccurrenceKey}
        onCancelReminder={(r) => {
          setReminderToCancel(r);
        }}
        canCancel={canEdit}
        canEdit={canEdit}
        onEditReminder={(r) => {
          handleCloseView();
          setReminderToEdit(r);
          setIsCreateOpen(true);
        }}
        onStatusUpdated={(updated) => {
          setReminderToView(updated);
          fetchReminders();
          fetchMyOverdue();
        }}
      />

      {/* Delete Confirmation Modal (Tenant Admin ONLY) */}
      <DeleteConfirmationModal
        isOpen={Boolean(reminderToDelete)}
        onClose={() => !deleting && setReminderToDelete(null)}
        onConfirm={handleDeleteConfirm}
        title={t('reminders.actions.deleteConfirmTitle', 'Delete Reminder')}
        entityName={reminderToDelete?.title}
        message={t(
          'reminders.actions.deleteConfirmDesc',
          'Are you sure you want to permanently delete this reminder? This action cannot be undone and will cancel all future notifications.',
        )}
        confirmText={t('reminders.actions.confirmDelete', 'Yes, Delete')}
        cancelText={t('reminders.actions.cancel', 'Cancel')}
        loading={deleting}
      />

      {/* Cancel Confirmation Modal */}
      {reminderToCancel && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1100,
            padding: '16px',
          }}
        >
          <div
            className="card"
            style={{
              width: '100%',
              maxWidth: '440px',
              padding: 0,
              overflow: 'hidden',
              borderRadius: '16px',
              backgroundColor: 'var(--bg-card)',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.25)',
            }}
          >
            <div style={{ padding: '24px', display: 'flex', gap: '16px' }}>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--badge-warning-bg, #fef3c7)',
                  color: 'var(--amber-700, #b45309)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <XCircle size={22} />
              </div>

              <div>
                <h3 style={{ fontSize: '17px', fontWeight: 700, color: 'var(--text-heading)', margin: '0 0 6px 0' }}>
                  {t('reminders.cancelConfirmTitle', 'Cancel Reminder')}
                </h3>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
                  {t(
                    'reminders.cancelConfirmDesc',
                    'Are you sure you want to cancel this reminder? This will stop upcoming notifications from being dispatched.',
                  )}
                </p>
                <div
                  style={{
                    marginTop: '12px',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    backgroundColor: 'var(--bg-surface, #f8fafc)',
                    border: '1px solid var(--border-color)',
                    fontSize: '13px',
                    fontWeight: 600,
                    color: 'var(--text-main)',
                  }}
                >
                  {reminderToCancel.title}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '12px',
                padding: '16px 24px',
                borderTop: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface, #f8fafc)',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setReminderToCancel(null)}
                disabled={cancelling}
                style={{ minHeight: '42px' }}
              >
                {t('reminders.actions.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                className="btn btn-warning"
                onClick={handleCancelConfirm}
                disabled={cancelling}
                style={{
                  minHeight: '42px',
                  backgroundColor: 'var(--amber-600, #d97706)',
                  color: '#ffffff',
                  borderColor: 'var(--amber-600, #d97706)',
                }}
              >
                {cancelling
                  ? t('common.loading', 'Processing...')
                  : t('reminders.confirmCancel', 'Yes, Cancel Reminder')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
