import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRight,
  Play,
  ShieldAlert,
} from 'lucide-react';
import {
  ReminderItem,
  ReminderSummaryResponse,
  reminderService,
} from '../../services/reminderService';
import { useNotifications } from '../../core/context/NotificationContext';
import { useToast } from '../../core/context/ToastContext';
import { formatDate } from '../../core/utils/dateUtils';
import { formatOverdueDuration } from '../../utils/reminderOccurrences';
import { ViewReminderModal } from './ViewReminderModal';

interface MyRemindersWidgetProps {
  moduleKey?: 'LAB' | 'CLINIC';
  showProxyTab?: boolean;
  compact?: boolean;
}

export const MyRemindersWidget: React.FC<MyRemindersWidgetProps> = ({
  moduleKey,
  showProxyTab = false,
  compact = false,
}) => {
  const { t, i18n } = useTranslation();
  const isSpanish = i18n.language?.toLowerCase().startsWith('es');
  const navigate = useNavigate();
  const toast = useToast();
  const { reminderSyncTick, triggerReminderSync } = useNotifications();

  const [summary, setSummary] = useState<ReminderSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'mine' | 'proxy'>('mine');
  const [selectedReminder, setSelectedReminder] = useState<ReminderItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchSummary = useCallback(async () => {
    try {
      const data = await reminderService.getMySummary(moduleKey);
      setSummary(data);
    } catch (err) {
      // Fail gracefully on dashboards without interrupting primary workflows
    } finally {
      setLoading(false);
    }
  }, [moduleKey]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary, reminderSyncTick]);

  const handleQuickStatus = async (
    e: React.MouseEvent,
    reminder: ReminderItem,
    nextStatus: 'IN_PROGRESS' | 'COMPLETED',
  ) => {
    e.stopPropagation();
    setBusyId(reminder.id);
    try {
      const isProxy = activeTab === 'proxy';
      const proxyDoc = isProxy
        ? reminder.assignees?.find((a) => !a.userId && a.doctorId)
        : undefined;

      await reminderService.updateStatus(reminder.id, {
        status: nextStatus,
        occurrenceKey: reminder.activeOccurrenceKey || undefined,
        proxyForAssigneeId: proxyDoc?.id,
      });

      toast.success(
        nextStatus === 'COMPLETED'
          ? t('reminders.completion.completedSuccess', 'Reminder marked as completed.')
          : t('reminders.completion.statusUpdated', 'Reminder status updated.'),
      );
      triggerReminderSync();
      fetchSummary();
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || t('reminders.notifications.actionFailed', 'Operation failed.'),
      );
    } finally {
      setBusyId(null);
    }
  };

  const hasProxyItems =
    showProxyTab && Boolean(summary && (summary.proxyPendingCount > 0 || summary.proxyItems?.length > 0));
  const displayedItems =
    activeTab === 'proxy' && hasProxyItems ? summary?.proxyItems || [] : summary?.items || [];

  return (
    <div
      className="card"
      style={{
        padding: compact ? '14px' : '18px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        width: '100%',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              backgroundColor:
                (summary?.overdueCount || 0) > 0
                  ? 'var(--badge-danger-bg, #fee2e2)'
                  : 'var(--badge-primary-bg, #f0fdfa)',
              color:
                (summary?.overdueCount || 0) > 0
                  ? 'var(--rose-600, #e11d48)'
                  : 'var(--primary-600, #0d9488)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Bell size={18} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
              {t('reminders.widget.title', 'My Reminders')}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              {t('reminders.widget.subtitle', 'Assigned tasks & upcoming alerts')}
            </div>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => navigate('/reminders')}
          style={{
            minHeight: '38px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '12px',
            fontWeight: 600,
          }}
        >
          <span>{t('reminders.widget.viewAll', 'View All')}</span>
          <ArrowRight size={14} />
        </button>
      </div>

      {/* KPI Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(105px, 1fr))',
          gap: '8px',
        }}
      >
        <div
          style={{
            padding: '8px 10px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface, #f8fafc)',
            border: '1px solid var(--border-color)',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
            {t('reminders.widget.pending', 'Pending')}
          </div>
          <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text-heading)' }}>
            {summary?.pendingCount ?? 0}
          </div>
        </div>

        <div
          style={{
            padding: '8px 10px',
            borderRadius: '8px',
            backgroundColor: 'rgba(219, 234, 254, 0.4)',
            border: '1px solid rgba(59, 130, 246, 0.25)',
          }}
        >
          <div style={{ fontSize: '11px', color: '#1d4ed8', fontWeight: 600 }}>
            {t('reminders.widget.inProgress', 'In Progress')}
          </div>
          <div style={{ fontSize: '18px', fontWeight: 800, color: '#1e40af' }}>
            {summary?.inProgressCount ?? 0}
          </div>
        </div>

        <div
          style={{
            padding: '8px 10px',
            borderRadius: '8px',
            backgroundColor:
              (summary?.overdueCount || 0) > 0
                ? 'rgba(254, 226, 226, 0.65)'
                : 'var(--bg-surface, #f8fafc)',
            border:
              (summary?.overdueCount || 0) > 0
                ? '1px solid rgba(239, 68, 68, 0.35)'
                : '1px solid var(--border-color)',
          }}
        >
          <div
            style={{
              fontSize: '11px',
              color: (summary?.overdueCount || 0) > 0 ? '#b91c1c' : 'var(--text-muted)',
              fontWeight: 600,
            }}
          >
            {t('reminders.widget.overdue', 'Overdue')}
          </div>
          <div
            style={{
              fontSize: '18px',
              fontWeight: 800,
              color: (summary?.overdueCount || 0) > 0 ? '#b91c1c' : 'var(--text-heading)',
            }}
          >
            {summary?.overdueCount ?? 0}
          </div>
        </div>

        <div
          style={{
            padding: '8px 10px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface, #f8fafc)',
            border: '1px solid var(--border-color)',
          }}
        >
          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
            {t('reminders.widget.dueToday', 'Due Today')}
          </div>
          <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--primary-700, #0f766e)' }}>
            {summary?.dueTodayCount ?? 0}
          </div>
        </div>
      </div>

      {/* Optional Proxy Tab for Lab Admin */}
      {hasProxyItems && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'mine' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setActiveTab('mine')}
            style={{ minHeight: '36px', fontSize: '12px' }}
          >
            {t('reminders.tabs.assignedToMe', 'Assigned to Me')} ({summary?.totalActionable || 0})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'proxy' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setActiveTab('proxy')}
            style={{ minHeight: '36px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <ShieldAlert size={13} />
            <span>
              {t('reminders.widget.proxyTitle', 'Lab Doctor Follow-ups')} ({summary?.proxyPendingCount || 0})
            </span>
          </button>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
          {t('common.loading', 'Loading...')}
        </div>
      ) : displayedItems.length === 0 ? (
        <div
          style={{
            padding: '20px 14px',
            textAlign: 'center',
            borderRadius: '10px',
            backgroundColor: 'var(--bg-surface, #f8fafc)',
            border: '1px dashed var(--border-color)',
          }}
        >
          <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-heading)' }}>
            {t('reminders.widget.emptyTitle', 'All caught up!')}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
            {t('reminders.widget.emptyDesc', 'No pending or overdue reminders assigned to you.')}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {displayedItems.map((r) => {
            const isBusy = busyId === r.id;
            const dueDisplay = r.nextScheduledAtUtc
              ? formatDate(r.nextScheduledAtUtc)
              : formatDate(r.startDate);

            return (
              <div
                key={r.id}
                onClick={() => setSelectedReminder(r)}
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  backgroundColor: r.isOverdue
                    ? 'rgba(254, 226, 226, 0.35)'
                    : 'var(--bg-surface, #f8fafc)',
                  border: r.isOverdue
                    ? '1px solid rgba(239, 68, 68, 0.35)'
                    : '1px solid var(--border-color)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-heading)' }}>
                      {r.title}
                    </span>
                    {r.isOverdue && (
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: '9999px',
                          backgroundColor: '#fee2e2',
                          color: '#b91c1c',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '3px',
                        }}
                      >
                        <AlertTriangle size={10} />
                        {t('reminders.status.overdueBy', 'Overdue by {{duration}}', {
                          duration: formatOverdueDuration(r.overdueMinutes || 0, isSpanish),
                        })}
                      </span>
                    )}
                    {r.computedStatus === 'IN_PROGRESS' && (
                      <span
                        style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: '9999px',
                          backgroundColor: '#dbeafe',
                          color: '#1d4ed8',
                        }}
                      >
                        {t('reminders.status.inProgress', 'In Progress')}
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: '11.5px',
                      color: 'var(--text-muted)',
                      marginTop: '3px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                      <Clock size={11} /> {dueDisplay} • {r.reminderTime}
                    </span>
                    {r.category && <span>• {r.category}</span>}
                  </div>
                </div>

                <div
                  style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {r.computedStatus !== 'IN_PROGRESS' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={isBusy}
                      onClick={(e) => handleQuickStatus(e, r, 'IN_PROGRESS')}
                      title={t('reminders.actions.start', 'Start Task')}
                      style={{ minHeight: '38px', minWidth: '38px', padding: '0 10px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      <Play size={13} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={isBusy}
                    onClick={(e) => handleQuickStatus(e, r, 'COMPLETED')}
                    style={{
                      minHeight: '38px',
                      padding: '0 10px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '12px',
                    }}
                  >
                    <CheckCircle2 size={14} />
                    <span>{t('reminders.actions.markCompleted', 'Mark as Completed')}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ViewReminderModal
        isOpen={Boolean(selectedReminder)}
        onClose={() => setSelectedReminder(null)}
        reminder={selectedReminder}
        focusOccurrenceKey={selectedReminder?.activeOccurrenceKey}
        onStatusUpdated={() => {
          fetchSummary();
        }}
      />
    </div>
  );
};
