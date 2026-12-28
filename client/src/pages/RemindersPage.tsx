import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
import {
  AppIcon,
  PageHeader,
  SegmentedTabs,
  TableFilterBar,
  DataTableShell,
  StageBadge,
  ActionWellButton,
  ModalShell,
} from '../components/ui';
import type { StageVariant } from '../components/ui/StageBadge';
import type { StageFilterOption } from '../components/ui/TableFilterBar';

type ReminderScopeTab = 'all' | 'assigned_to_me';
type ReminderViewMode = 'list' | 'calendar';
type ReminderStatusFilter = 'ALL' | 'PENDING' | 'IN_PROGRESS' | 'OVERDUE' | 'COMPLETED' | 'CANCELLED';

export const RemindersPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isSpanish = i18n.language?.toLowerCase().startsWith('es');
  const [searchParams, setSearchParams] = useSearchParams();
  const { isTenantAdmin, isLabAdmin, isClinicAdmin, isClinicDoctor, user } = useAuth();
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

  const [scopeTab, setScopeTab] = useState<ReminderScopeTab>(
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
  const [statusFilter, setStatusFilter] = useState<ReminderStatusFilter>('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [branches, setBranches] = useState<
    Array<{ id: string; name: string; code?: string | null; status?: string }>
  >([]);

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

  // View mode
  const [viewMode, setViewMode] = useState<ReminderViewMode>('list');

  useEffect(() => {
    setScopeTab(isManager ? 'all' : 'assigned_to_me');
  }, [isManager]);

  useEffect(() => {
    if (!isTenantAdmin) {
      setBranches([]);
      return;
    }
    let cancelled = false;
    api
      .get('/branches', { params: { moduleKey: currentModuleKey } })
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res.data) ? res.data : (res.data as any)?.data || [];
        setBranches(list.filter((b: any) => !b.status || b.status === 'ACTIVE'));
      })
      .catch(() => {
        if (!cancelled) setBranches([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isTenantAdmin, currentModuleKey]);

  const fetchMyOverdue = useCallback(async () => {
    try {
      const summary = await reminderService.getMySummary(currentModuleKey);
      setMyOverdueCount(summary?.overdueCount || 0);
    } catch {
      setMyOverdueCount(0);
    }
  }, [currentModuleKey]);

  const fetchReminders = useCallback(
    async (silent = false) => {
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
        if (isTenantAdmin && branchFilter !== 'ALL') params.branchId = branchFilter;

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
    },
    [
      page,
      limit,
      search,
      priorityFilter,
      recurrenceFilter,
      statusFilter,
      branchFilter,
      isTenantAdmin,
      currentModuleKey,
      isManager,
      scopeTab,
      isAssignedToMeView,
      t,
      toast,
    ],
  );

  useEffect(() => {
    setPage(1);
    setSearch('');
    setPriorityFilter('ALL');
    setRecurrenceFilter('ALL');
    setStatusFilter('ALL');
    setBranchFilter('ALL');
  }, [currentModuleKey]);

  useEffect(() => {
    fetchReminders();
    fetchMyOverdue();
  }, [fetchReminders, fetchMyOverdue, reminderSyncTick]);

  useEffect(() => {
    const timer = setInterval(() => {
      fetchReminders(true);
      fetchMyOverdue();
    }, 60_000);
    return () => clearInterval(timer);
  }, [fetchReminders, fetchMyOverdue]);

  useEffect(() => {
    const viewId = searchParams.get('view');
    const occParam = searchParams.get('occurrence');
    if (!viewId) return;

    reminderService
      .getById(viewId)
      .then((rem) => {
        const targetOccKey =
          occParam || rem.myActiveOccurrenceKey || rem.activeOccurrenceKey || null;
        if (isAssignedToMeView) {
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
          setFocusedOccurrenceKey(targetOccKey);
          setReminderToView(rem);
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

  const handleOpenOccurrenceView = async (occ: AssignedOccurrenceItem) => {
    setQuickBusyId(occ.id);
    try {
      const rem = await reminderService.getById(occ.reminderId);
      setFocusedOccurrenceKey(occ.occurrenceKey || rem.myActiveOccurrenceKey || rem.activeOccurrenceKey || null);
      setReminderToView(rem);
    } catch {
      toast.error(t('reminders.notifications.loadFailed', 'Failed to load reminders.'));
    } finally {
      setQuickBusyId(null);
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setPriorityFilter('ALL');
    setRecurrenceFilter('ALL');
    setStatusFilter('ALL');
    setBranchFilter('ALL');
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
      toast.success(
        t('reminders.notifications.deleteSuccess', 'Reminder deleted successfully.'),
      );
      setReminderToDelete(null);
      triggerReminderSync();
      fetchReminders();
      fetchMyOverdue();
    } finally {
      setDeleting(false);
    }
  };

  const priorityOptions = useMemo(
    () => [
      { value: 'ALL', label: t('reminders.filters.allPriorities', 'All Priorities') },
      { value: 'LOW', label: t('reminders.priorities.low', 'Low') },
      { value: 'MEDIUM', label: t('reminders.priorities.medium', 'Medium') },
      { value: 'HIGH', label: t('reminders.priorities.high', 'High') },
      { value: 'URGENT', label: t('reminders.priorities.urgent', 'Urgent') },
    ],
    [t],
  );

  const recurrenceOptions = useMemo(
    () => [
      { value: 'ALL', label: t('reminders.filters.allRecurrences', 'All Recurrences') },
      { value: 'ONE_TIME', label: t('reminders.oneTime', 'One time') },
      { value: 'DAILY', label: t('reminders.daily', 'Daily') },
      { value: 'WEEKLY', label: t('reminders.weekly', 'Weekly') },
      { value: 'MONTHLY', label: t('reminders.monthly', 'Monthly') },
      { value: 'YEARLY', label: t('reminders.yearly', 'Yearly') },
    ],
    [t],
  );

  const branchOptions = useMemo(
    () => [
      { value: 'ALL', label: t('reminders.filters.allBranches') },
      ...branches.map((b) => ({
        value: b.id,
        label: b.code ? `${b.name} (${b.code})` : b.name,
      })),
    ],
    [branches, t],
  );

  const statusStageFilters: StageFilterOption<ReminderStatusFilter>[] = useMemo(
    () => [
      { key: 'ALL', label: t('reminders.filters.allStatuses', 'All Statuses'), variant: 'slate' },
      { key: 'PENDING', label: t('reminders.filters.pendingOnly', 'Pending'), variant: 'amber' },
      {
        key: 'IN_PROGRESS',
        label: t('reminders.filters.inProgressOnly', 'In Progress'),
        variant: 'blue',
      },
      { key: 'OVERDUE', label: t('reminders.filters.overdueOnly', 'Overdue'), variant: 'rose' },
      {
        key: 'COMPLETED',
        label: t('reminders.filters.completedOnly', 'Completed'),
        variant: 'emerald',
      },
      {
        key: 'CANCELLED',
        label: t('reminders.filters.cancelledOnly', 'Cancelled'),
        variant: 'slate',
      },
    ],
    [t],
  );

  const getStatusMeta = (
    status?: string,
  ): { variant: StageVariant; label: string } => {
    switch (status) {
      case 'COMPLETED':
      case 'WAITING_OTHERS':
        return {
          variant: 'emerald',
          label:
            status === 'WAITING_OTHERS'
              ? t('reminders.completion.youCompleted', 'Completed by you')
              : t('reminders.status.completed', 'Completed'),
        };
      case 'IN_PROGRESS':
        return { variant: 'blue', label: t('reminders.status.inProgress', 'In Progress') };
      case 'CANCELLED':
        return { variant: 'rose', label: t('reminders.status.cancelled', 'Cancelled') };
      default:
        return { variant: 'amber', label: t('reminders.status.pending', 'Pending') };
    }
  };

  const getPriorityVariant = (p: string): StageVariant => {
    if (p === 'URGENT') return 'rose';
    if (p === 'HIGH') return 'amber';
    if (p === 'MEDIUM') return 'blue';
    return 'slate';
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

  const renderBadgeCluster = (statusKey?: string, showOverdue = false, overdueMins = 0) => {
    const statusMeta = getStatusMeta(statusKey);
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <StageBadge variant={statusMeta.variant} showDot size="sm">
          {statusMeta.label}
        </StageBadge>

        {showOverdue && (
          <StageBadge variant="rose" size="sm">
            <AppIcon name="warning" size="xs" />
            <span>
              {t('reminders.status.overdueBy', 'Overdue by {{duration}}', {
                duration: formatOverdueDuration(overdueMins, isSpanish),
              })}
            </span>
          </StageBadge>
        )}
      </div>
    );
  };

  const renderStatusCluster = (item: ReminderItem) => {
    const showOverdue =
      Boolean(item.isOverdue) &&
      item.computedStatus !== 'COMPLETED' &&
      item.computedStatus !== 'CANCELLED';

    return renderBadgeCluster(item.computedStatus, showOverdue, item.overdueMinutes || 0);
  };

  const renderOccurrenceStatusCluster = (occ: AssignedOccurrenceItem) => {
    return renderBadgeCluster(occ.status, occ.isOverdue, occ.overdueMinutes || 0);
  };

  const renderOccurrenceAction = (occ: AssignedOccurrenceItem, fullWidth = false) => {
    const busy = quickBusyId === occ.id;
    const viewDetailsControl = fullWidth ? (
      <button
        type="button"
        disabled={busy}
        onClick={() => handleOpenOccurrenceView(occ)}
        className="ui-btn-secondary flex-1 justify-center min-h-[42px]"
      >
        <AppIcon name="visibility" size="sm" className="text-stage-blue-text" />
        <span>{t('reminders.actions.view', 'View Details')}</span>
      </button>
    ) : (
      <Tooltip content={t('reminders.actions.view', 'View Details')}>
        <ActionWellButton
          variant="blue"
          disabled={busy}
          icon={<AppIcon name="visibility" size="sm" />}
          label={t('reminders.actions.view', 'View Details')}
          onClick={() => handleOpenOccurrenceView(occ)}
        />
      </Tooltip>
    );

    if (occ.canComplete) {
      return (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleQuickCompleteOccurrence(occ)}
            className={`ui-btn-primary ${
              fullWidth ? 'flex-1 justify-center min-h-[42px]' : '!min-h-[36px] !px-3 !py-1.5 text-label-md'
            }`}
          >
            <AppIcon name="check_circle" size="sm" />
            <span>
              {busy
                ? t('common.loading', 'Processing...')
                : t('reminders.actions.markCompleted', 'Mark as Complete')}
            </span>
          </button>
          {viewDetailsControl}
        </>
      );
    }

    if (occ.myCompleted) {
      return (
        <>
          <StageBadge variant="emerald" size="md">
            <AppIcon name="check_circle" size="xs" />
            <span>{t('reminders.status.completedBadge', 'Completed')}</span>
          </StageBadge>
          {viewDetailsControl}
        </>
      );
    }

    if (occ.status === 'CANCELLED') {
      return viewDetailsControl;
    }

    return (
      <>
        <span className="inline-flex items-center gap-1.5 font-label text-label-md font-medium text-light-on-surface-variant">
          <AppIcon name="schedule" size="sm" />
          <span>{t('reminders.status.scheduled', 'Scheduled')}</span>
        </span>
        {viewDetailsControl}
      </>
    );
  };

  const activeListCount = isAssignedToMeView ? assignedOccurrences.length : reminders.length;
  const hasActiveFilters = Boolean(
    search ||
      (!isAssignedToMeView && priorityFilter !== 'ALL') ||
      recurrenceFilter !== 'ALL' ||
      statusFilter !== 'ALL' ||
      (isTenantAdmin && branchFilter !== 'ALL'),
  );

  return (
    <div className="flex flex-col gap-5 pb-10">
      <PageHeader
        title={t('modulePage.remindersTitle', 'Reminder & Follow-ups')}
        subtitle={
          !isManager && isClinicDoctor
            ? t(
                'reminders.doctorSubtitle',
                'View reminders assigned to you, inspect full details, and mark tasks as completed.',
              )
            : t(
                'modulePage.remindersDesc',
                'Track and manage production reminders, doctor follow-ups, and calendar alerts.',
              )
        }
        leadingIcon={<AppIcon name="notifications" size="lg" />}
        onRefresh={() => {
          fetchReminders();
          fetchMyOverdue();
        }}
        refreshing={loading}
        actions={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
            {myOverdueCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (isManager) setScopeTab('assigned_to_me');
                  setStatusFilter('OVERDUE');
                  setViewMode('list');
                  setPage(1);
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-md bg-stage-rose-bg border border-stage-rose-border text-stage-rose-text font-label text-label-md font-bold hover:opacity-90 transition-opacity"
              >
                <AppIcon name="warning" size="sm" />
                <span>
                  {myOverdueCount} {t('reminders.status.overdue', 'Overdue')}
                </span>
              </button>
            )}

            <SegmentedTabs<ReminderViewMode>
              value={viewMode}
              onChange={setViewMode}
              items={[
                {
                  key: 'list',
                  label: t('calendar.listView', 'List View'),
                  icon: <AppIcon name="view_list" size="sm" />,
                },
                {
                  key: 'calendar',
                  label: t('calendar.calendarView', 'Calendar View'),
                  icon: <AppIcon name="calendar_month" size="sm" />,
                },
              ]}
            />

            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setReminderToEdit(null);
                  setIsCreateOpen(true);
                }}
                className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px]"
              >
                <AppIcon name="add" size="md" />
                <span>{t('reminders.createBtn', 'Create Reminder')}</span>
              </button>
            )}
          </div>
        }
      />

      {/* Scope Tabs for Managers */}
      {isManager && (
        <div>
          <SegmentedTabs<ReminderScopeTab>
            value={scopeTab}
            onChange={(tab) => {
              setScopeTab(tab);
              if (tab === 'assigned_to_me') {
                setReminderToView(null);
                setFocusedOccurrenceKey(null);
              }
              setHighlightedOccurrenceId(null);
              setPage(1);
            }}
            items={[
              {
                key: 'all',
                label: t('reminders.tabs.allReminders', 'All Reminders'),
                icon: <AppIcon name="notifications" size="sm" />,
              },
              {
                key: 'assigned_to_me',
                label: t('reminders.tabs.assignedToMe', 'Assigned to Me'),
                icon: <AppIcon name="person" size="sm" />,
                count: myOverdueCount > 0 ? myOverdueCount : undefined,
                countVariant: myOverdueCount > 0 ? 'rose' : undefined,
              },
            ]}
          />
        </div>
      )}

      {viewMode === 'list' ? (
        <>
          <TableFilterBar<ReminderStatusFilter>
            searchValue={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            searchPlaceholder={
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
            stageFilters={statusStageFilters}
            activeStage={statusFilter}
            onStageChange={(st) => {
              setStatusFilter(st);
              setPage(1);
            }}
            topRightActions={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="ui-btn-secondary min-h-[40px]"
                >
                  <AppIcon name="restart_alt" size="sm" />
                  <span>{t('reminders.filters.reset', 'Reset Filters')}</span>
                </button>
              ) : undefined
            }
            dropdownFilters={
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 w-full">
                {isTenantAdmin && (
                  <SearchableSelect
                    options={branchOptions}
                    value={branchFilter}
                    onChange={(val) => {
                      setBranchFilter(val);
                      setPage(1);
                    }}
                    placeholder={t('reminders.filters.selectBranch')}
                    icon={<AppIcon name="apartment" size="xs" />}
                  />
                )}

                {!isAssignedToMeView && (
                  <SearchableSelect
                    options={priorityOptions}
                    value={priorityFilter}
                    onChange={(val) => {
                      setPriorityFilter(val);
                      setPage(1);
                    }}
                  />
                )}

                <SearchableSelect
                  options={recurrenceOptions}
                  value={recurrenceFilter}
                  onChange={(val) => {
                    setRecurrenceFilter(val);
                    setPage(1);
                  }}
                />
              </div>
            }
          />

          <DataTableShell
            loading={loading}
            isEmpty={activeListCount === 0}
            emptyState={{
              icon: 'notifications',
              title: t('reminders.table.noReminders', 'No reminders found'),
              description: t(
                'reminders.table.noRemindersDesc',
                'There are no reminders matching your current search or filter criteria.',
              ),
              action:
                canCreate && !isAssignedToMeView ? (
                  <button
                    type="button"
                    onClick={() => {
                      setReminderToEdit(null);
                      setIsCreateOpen(true);
                    }}
                    className="ui-btn-primary"
                  >
                    <AppIcon name="add" size="sm" />
                    <span>{t('reminders.table.createFirstReminder', 'Create First Reminder')}</span>
                  </button>
                ) : undefined,
            }}
            pagination={
              total > 0
                ? {
                    currentPage: page,
                    totalPages: Math.ceil(total / limit) || 1,
                    pageSize: limit,
                    pageSizeOptions: [10, 25, 50, 100],
                    totalItems: total,
                    onPageChange: (p) => setPage(p),
                    onPageSizeChange: (newSize) => {
                      setLimit(newSize);
                      setPage(1);
                    },
                  }
                : null
            }
            mobileCards={
              isAssignedToMeView
                ? assignedOccurrences.map((occ) => {
                    const isHighlighted = highlightedOccurrenceId === occ.id;
                    return (
                      <div
                        key={occ.id}
                        className={`p-4 flex flex-col gap-3 ${
                          isHighlighted
                            ? 'bg-stage-blue-bg/50'
                            : occ.isOverdue
                              ? 'bg-stage-rose-bg/30'
                              : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenOccurrenceView(occ)}
                            className="text-left font-headline font-bold text-title-md text-light-on-surface hover:text-light-primary transition-colors break-words"
                          >
                            {occ.title}
                          </button>
                          {isTenantAdmin && occ.branch?.name && (
                            <StageBadge variant="slate" size="sm">
                              <AppIcon name="apartment" size="xs" />
                              <span>{occ.branch.name}</span>
                            </StageBadge>
                          )}
                        </div>

                        {renderOccurrenceStatusCluster(occ)}

                        {occ.description && (
                          <p className="font-body text-body-sm text-light-on-surface-variant m-0 whitespace-pre-wrap break-words">
                            {occ.description}
                          </p>
                        )}

                        <div className="flex items-center gap-1.5 font-mono text-label-md text-light-on-surface-variant">
                          <AppIcon name="schedule" size="xs" />
                          <span>
                            {formatDate(occ.occurrenceDateKey)} •{' '}
                            <strong className="text-light-primary">{occ.reminderTime}</strong>
                          </span>
                        </div>

                        <div className="pt-2.5 border-t border-hairline-border flex flex-wrap gap-2">
                          {renderOccurrenceAction(occ, true)}
                        </div>
                      </div>
                    );
                  })
                : reminders.map((item) => {
                    const actionable = canActOnItem(item);
                    const busy = quickBusyId === item.id;
                    const displayScheduleDate = item.nextScheduledAtUtc || item.startDate;
                    const isOverdueCard = Boolean(
                      item.isOverdue && item.computedStatus !== 'COMPLETED',
                    );

                    return (
                      <div
                        key={item.id}
                        className={`p-4 flex flex-col gap-3 ${
                          isOverdueCard ? 'bg-stage-rose-bg/25' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => handleOpenView(item)}
                              className="text-left font-headline font-bold text-title-md text-light-on-surface hover:text-light-primary transition-colors break-words"
                            >
                              {item.title}
                            </button>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              {item.category && (
                                <span className="font-label text-label-sm text-light-on-surface-variant">
                                  {item.category}
                                </span>
                              )}
                              {isTenantAdmin && item.branch?.name && (
                                <StageBadge variant="slate" size="sm">
                                  <AppIcon name="apartment" size="xs" />
                                  <span>{item.branch.name}</span>
                                </StageBadge>
                              )}
                            </div>
                          </div>

                          <StageBadge variant={getPriorityVariant(item.priority)} size="sm">
                            {t(`reminders.priorities.${item.priority.toLowerCase()}`, item.priority)}
                          </StageBadge>
                        </div>

                        {renderStatusCluster(item)}

                        <div className="flex flex-wrap items-center gap-3 font-body text-label-md text-light-on-surface-variant">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <AppIcon name="schedule" size="xs" />
                            {formatDate(displayScheduleDate)} • {item.reminderTime}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <AppIcon name="person" size="xs" />
                            {item.assignees?.length || 0} {t('reminders.assigned', 'Assigned')}
                          </span>
                        </div>

                        <div className="pt-2.5 border-t border-hairline-border flex flex-wrap items-center gap-2">
                          {actionable && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleQuickComplete(item)}
                              className="ui-btn-primary flex-1 justify-center min-h-[42px]"
                            >
                              <AppIcon name="check_circle" size="sm" />
                              <span>{t('reminders.actions.markCompleted', 'Mark as Complete')}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleOpenView(item)}
                            className="ui-btn-secondary flex-1 justify-center min-h-[42px]"
                          >
                            <AppIcon name="visibility" size="sm" className="text-stage-blue-text" />
                            <span>{t('reminders.actions.view', 'View Details')}</span>
                          </button>

                          {canEdit &&
                            item.computedStatus !== 'COMPLETED' &&
                            item.computedStatus !== 'CANCELLED' && (
                              <ActionWellButton
                                variant="amber"
                                icon={<AppIcon name="edit" size="sm" />}
                                label={t('reminders.actions.edit', 'Edit Reminder')}
                                onClick={() => {
                                  setReminderToEdit(item);
                                  setIsCreateOpen(true);
                                }}
                                className="!w-10 !h-10 !min-w-[40px] !min-h-[40px]"
                              />
                            )}

                          {canEdit && isReminderCancellable(item) && (
                            <ActionWellButton
                              variant="slate"
                              icon={<AppIcon name="cancel" size="sm" />}
                              label={t('reminders.cancelReminder', 'Cancel Reminder')}
                              onClick={() => setReminderToCancel(item)}
                              className="!w-10 !h-10 !min-w-[40px] !min-h-[40px]"
                            />
                          )}

                          {isTenantAdmin && (
                            <ActionWellButton
                              variant="rose"
                              icon={<AppIcon name="delete" size="sm" />}
                              label={t('reminders.actions.delete', 'Delete Reminder')}
                              onClick={() => setReminderToDelete(item)}
                              className="!w-10 !h-10 !min-w-[40px] !min-h-[40px]"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })
            }
          >
            <table className="w-full min-w-[820px] border-collapse text-left text-body-sm">
              <thead>
                <tr className="bg-slate-well border-b border-hairline-border">
                  {isAssignedToMeView ? (
                    <>
                      <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                        {t('reminders.table.reminderName', 'Reminder Name')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                        {t('reminders.description', 'Description')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                        {t('reminders.table.scheduledDateTime', 'Scheduled Date & Time')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                        {t('reminders.table.status', 'Status')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right">
                        {t('reminders.table.actions', 'Actions')}
                      </th>
                    </>
                  ) : (
                    <>
                      <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                        {t('reminders.table.titleAndCategory', 'Title & Category')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                        {t('reminders.table.status', 'Status')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                        {t('reminders.table.priority', 'Priority')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                        {t('reminders.table.recurrence', 'Recurrence')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                        {t('reminders.table.scheduledTime', 'Scheduled / Start Date & Time')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                        {t('reminders.table.assignedTo', 'Assigned To')}
                      </th>
                      <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right">
                        {t('reminders.table.actions', 'Actions')}
                      </th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline-border">
                {isAssignedToMeView
                  ? assignedOccurrences.map((occ) => {
                      const isHighlighted = highlightedOccurrenceId === occ.id;
                      return (
                        <tr
                          key={occ.id}
                          className={`transition-colors ${
                            isHighlighted
                              ? 'bg-stage-blue-bg/50'
                              : occ.isOverdue
                                ? 'bg-stage-rose-bg/20'
                                : 'hover:bg-light-surface-container-low/70'
                          }`}
                        >
                          <td className="px-4 py-3.5 align-middle">
                            <button
                              type="button"
                              onClick={() => handleOpenOccurrenceView(occ)}
                              className="text-left font-semibold text-body-md text-light-on-surface hover:text-light-primary transition-colors"
                            >
                              {occ.title}
                            </button>
                            {isTenantAdmin && occ.branch?.name && (
                              <div className="mt-1">
                                <StageBadge variant="slate" size="sm">
                                  <AppIcon name="apartment" size="xs" />
                                  <span>{occ.branch.name}</span>
                                </StageBadge>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 align-middle">
                            {occ.description ? (
                              <div className="text-body-sm text-light-on-surface leading-relaxed max-w-[380px] whitespace-pre-wrap break-words">
                                {occ.description}
                              </div>
                            ) : (
                              <span className="text-light-on-surface-variant/60">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5 font-mono text-label-md text-light-on-surface">
                              <AppIcon
                                name="calendar_today"
                                size="xs"
                                className="text-light-on-surface-variant"
                              />
                              <span>{formatDate(occ.occurrenceDateKey)}</span>
                              <span className="font-bold text-light-primary">
                                {occ.reminderTime}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 align-middle">
                            {renderOccurrenceStatusCluster(occ)}
                          </td>
                          <td className="px-4 py-3.5 align-middle text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              {renderOccurrenceAction(occ, false)}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  : reminders.map((item) => {
                      const hasLocalDoc = item.assignees?.some((a) => !a.userId && a.doctorId);
                      const actionable = canActOnItem(item);
                      const busy = quickBusyId === item.id;
                      const displayScheduleDate = item.nextScheduledAtUtc || item.startDate;
                      const isOverdueRow = Boolean(
                        item.isOverdue && item.computedStatus !== 'COMPLETED',
                      );

                      return (
                        <tr
                          key={item.id}
                          className={`transition-colors ${
                            isOverdueRow
                              ? 'bg-stage-rose-bg/20'
                              : 'hover:bg-light-surface-container-low/70'
                          }`}
                        >
                          <td className="px-4 py-3.5 align-middle">
                            <button
                              type="button"
                              onClick={() => handleOpenView(item)}
                              className="text-left font-semibold text-body-md text-light-on-surface hover:text-light-primary transition-colors"
                            >
                              {item.title}
                            </button>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              {item.category && (
                                <span className="text-label-sm text-light-on-surface-variant">
                                  {item.category}
                                </span>
                              )}
                              {isTenantAdmin && item.branch?.name && (
                                <StageBadge variant="slate" size="sm">
                                  <AppIcon name="apartment" size="xs" />
                                  <span>{item.branch.name}</span>
                                </StageBadge>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-middle">
                            {renderStatusCluster(item)}
                          </td>

                          <td className="px-4 py-3.5 align-middle">
                            <StageBadge variant={getPriorityVariant(item.priority)} size="sm">
                              {t(`reminders.priorities.${item.priority.toLowerCase()}`, item.priority)}
                            </StageBadge>
                          </td>

                          <td className="px-4 py-3.5 align-middle">
                            <div className="flex flex-col items-start gap-1">
                              <span className="inline-flex items-center gap-1.5 font-body text-body-sm font-semibold text-light-on-surface">
                                <AppIcon
                                  name="repeat"
                                  size="xs"
                                  className="text-light-on-surface-variant"
                                />
                                <span>
                                  {item.recurrence === 'ONE_TIME'
                                    ? t('reminders.oneTime', 'One time')
                                    : t(
                                        `reminders.${item.recurrence.toLowerCase()}`,
                                        item.recurrence.charAt(0) +
                                          item.recurrence.slice(1).toLowerCase(),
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
                                    <StageBadge
                                      variant={isAllDone ? 'emerald' : 'blue'}
                                      size="sm"
                                      mono
                                    >
                                      {t('reminders.doneBadge', '{{done}}/{{total}} done', {
                                        done,
                                        total: occTotal,
                                      })}
                                    </StageBadge>
                                  );
                                })()}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5 font-mono text-label-md text-light-on-surface">
                              <AppIcon
                                name="calendar_today"
                                size="xs"
                                className="text-light-on-surface-variant"
                              />
                              <span>{formatDate(displayScheduleDate)}</span>
                              <span className="font-bold text-light-primary">
                                {item.reminderTime}
                              </span>
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-middle">
                            {item.assignees && item.assignees.length > 0 ? (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <Tooltip
                                  content={item.assignees
                                    .map((a) => `${a.name} (${a.profession})`)
                                    .join(', ')}
                                >
                                  <span>
                                    <StageBadge variant="blue" size="sm" mono>
                                      <AppIcon name="person" size="xs" />
                                      <span>
                                        {item.assignees.length}{' '}
                                        {t('reminders.assigned', 'Assigned')}
                                      </span>
                                    </StageBadge>
                                  </span>
                                </Tooltip>
                                {hasLocalDoc && (
                                  <Tooltip
                                    content={t(
                                      'reminders.completion.proxyAdminHint',
                                      'External Lab Doctors do not have a portal login. 2-hour & overdue alerts notify the Branch Lab Admin for follow-up.',
                                    )}
                                  >
                                    <span>
                                      <StageBadge variant="amber" size="sm">
                                        <AppIcon name="gpp_maybe" size="xs" />
                                      </StageBadge>
                                    </span>
                                  </Tooltip>
                                )}
                              </div>
                            ) : (
                              <span className="text-light-on-surface-variant/60">—</span>
                            )}
                          </td>

                          <td className="px-4 py-3.5 align-middle text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {actionable && (
                                <Tooltip
                                  content={t('reminders.actions.markCompleted', 'Mark as Complete')}
                                >
                                  <ActionWellButton
                                    variant="emerald"
                                    disabled={busy}
                                    icon={<AppIcon name="check_circle" size="sm" />}
                                    label={t(
                                      'reminders.actions.markCompleted',
                                      'Mark as Complete',
                                    )}
                                    onClick={() => handleQuickComplete(item)}
                                  />
                                </Tooltip>
                              )}

                              <Tooltip content={t('reminders.actions.view', 'View Details')}>
                                <ActionWellButton
                                  variant="blue"
                                  icon={<AppIcon name="visibility" size="sm" />}
                                  label={t('reminders.actions.view', 'View Details')}
                                  onClick={() => handleOpenView(item)}
                                />
                              </Tooltip>

                              {canEdit &&
                                item.computedStatus !== 'COMPLETED' &&
                                item.computedStatus !== 'CANCELLED' && (
                                  <Tooltip content={t('reminders.actions.edit', 'Edit Reminder')}>
                                    <ActionWellButton
                                      variant="amber"
                                      icon={<AppIcon name="edit" size="sm" />}
                                      label={t('reminders.actions.edit', 'Edit Reminder')}
                                      onClick={() => {
                                        setReminderToEdit(item);
                                        setIsCreateOpen(true);
                                      }}
                                    />
                                  </Tooltip>
                                )}

                              {canEdit && isReminderCancellable(item) && (
                                <Tooltip content={t('reminders.cancelReminder', 'Cancel Reminder')}>
                                  <ActionWellButton
                                    variant="slate"
                                    icon={<AppIcon name="cancel" size="sm" />}
                                    label={t('reminders.cancelReminder', 'Cancel Reminder')}
                                    onClick={() => setReminderToCancel(item)}
                                  />
                                </Tooltip>
                              )}

                              {isTenantAdmin && (
                                <Tooltip content={t('reminders.actions.delete', 'Delete Reminder')}>
                                  <ActionWellButton
                                    variant="rose"
                                    icon={<AppIcon name="delete" size="sm" />}
                                    label={t('reminders.actions.delete', 'Delete Reminder')}
                                    onClick={() => setReminderToDelete(item)}
                                  />
                                </Tooltip>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </DataTableShell>
        </>
      ) : (
        <CalendarView
          title={t('calendar.remindersTitle', 'Reminders Calendar')}
          subtitle={t('calendar.remindersSubtitle', 'Overview of reminders scheduled by date')}
          events={
            isAssignedToMeView
              ? assignedOccurrences.map((occ): CalendarEvent => {
                  const statusMeta = getStatusMeta(occ.status);
                  const calPalette: Record<StageVariant, { bg: string; text: string }> = {
                    emerald: { bg: '#dcfce7', text: '#15803d' },
                    blue: { bg: '#dbeafe', text: '#1d4ed8' },
                    rose: { bg: '#fee2e2', text: '#b91c1c' },
                    amber: { bg: '#fef3c7', text: '#b45309' },
                    violet: { bg: '#ede9fe', text: '#6d28d9' },
                    slate: { bg: '#f1f5f9', text: '#475569' },
                  };
                  const palette = calPalette[statusMeta.variant];
                  return {
                    id: occ.id,
                    date: occ.occurrenceDateKey,
                    title: occ.title,
                    subtitle: occ.description
                      ? `${occ.reminderTime} • ${occ.description}`
                      : occ.reminderTime,
                    priorityColor: occ.isOverdue ? '#ef4444' : palette.text,
                    badgeLabel: occ.isOverdue
                      ? t('reminders.status.overdue', 'Overdue')
                      : statusMeta.label,
                    badgeBg: occ.isOverdue ? '#fee2e2' : palette.bg,
                    badgeColor: occ.isOverdue ? '#b91c1c' : palette.text,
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
                handleOpenOccurrenceView(occ);
              }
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
            isTenantAdmin || !isAssignedToMeView ? (
              <div className="flex flex-wrap gap-2">
                {isTenantAdmin && (
                  <div className="w-full sm:w-[200px]">
                    <SearchableSelect
                      options={branchOptions}
                      value={branchFilter}
                      onChange={(val) => {
                        setBranchFilter(val);
                        setPage(1);
                      }}
                      placeholder={t('reminders.filters.selectBranch')}
                      icon={<AppIcon name="apartment" size="xs" />}
                    />
                  </div>
                )}
                {!isAssignedToMeView && (
                  <div className="w-full sm:w-[170px]">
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
              </div>
            ) : undefined
          }
          icon={<AppIcon name="notifications" size="lg" />}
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

      {/* View & Completion Details Modal */}
      <ViewReminderModal
        isOpen={Boolean(reminderToView)}
        onClose={handleCloseView}
        reminder={reminderToView}
        focusOccurrenceKey={focusedOccurrenceKey || reminderToView?.activeOccurrenceKey}
        onCancelReminder={(r) => setReminderToCancel(r)}
        canCancel={!isAssignedToMeView && canEdit}
        canEdit={!isAssignedToMeView && canEdit}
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
      <ModalShell
        isOpen={Boolean(reminderToCancel)}
        onClose={() => !cancelling && setReminderToCancel(null)}
        title={t('reminders.cancelConfirmTitle', 'Cancel Reminder')}
        icon={<AppIcon name="cancel" size="md" />}
        iconVariant="warning"
        size="sm"
        zIndex={1100}
        disableClose={cancelling}
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setReminderToCancel(null)}
              disabled={cancelling}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('reminders.actions.cancel', 'Cancel')}
            </button>
            <button
              type="button"
              onClick={handleCancelConfirm}
              disabled={cancelling}
              className="ui-btn-primary w-full sm:w-auto justify-center min-h-[42px] !bg-amber-600 hover:!bg-amber-700"
            >
              {cancelling
                ? t('common.loading', 'Processing...')
                : t('reminders.confirmCancel', 'Yes, Cancel Reminder')}
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="font-body text-body-md text-light-on-surface-variant m-0 leading-relaxed">
            {t(
              'reminders.cancelConfirmDesc',
              'Are you sure you want to cancel this reminder? This will stop upcoming notifications from being dispatched.',
            )}
          </p>
          {reminderToCancel && (
            <div className="p-3 rounded-lg bg-light-surface-container-low border border-hairline-border font-body text-body-md font-semibold text-light-on-surface">
              {reminderToCancel.title}
            </div>
          )}
        </div>
      </ModalShell>
    </div>
  );
};
