import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Clock,
  Activity,
  Pause,
  CheckCircle2,
  Play,
  Eye,
  ChevronRight,
  Sparkles,
  AlertTriangle,
  RotateCcw,
  Repeat,
  Lock,
  Layers,
  Calendar,
  Package,
  User as UserIcon,
  ClipboardList,
  ListOrdered,
  ArrowRightLeft,
  Timer,
  ShieldCheck,
  Tag,
} from 'lucide-react';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { formatDate } from '../../core/utils/dateUtils';
import {
  workOrderService,
  TechnicianDashboardData,
} from '../../services/workOrderService';
import { TechnicianWorkOrderDetailModal } from '../../components/lab/TechnicianWorkOrderDetailModal';
import { MyRemindersWidget } from '../../components/reminders/MyRemindersWidget';

export const TechnicianDashboardPage: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const { socket } = useNotifications();
  const navigate = useNavigate();

  const [dashboardData, setDashboardData] = useState<TechnicianDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<string | null>(null);
  const [actionLoadingProcessId, setActionLoadingProcessId] = useState<string | null>(null);

  const fetchDashboard = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const data = await workOrderService.getTechnicianDashboard();
      setDashboardData(data);
    } catch (err: any) {
      console.error('Failed to load technician dashboard:', err);
      if (!silent) {
        toast.error(err?.response?.data?.message || t('technician.errors.dashboardFailed', { defaultValue: 'Failed to load dashboard' }));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [toast, t]);

  useEffect(() => {
    fetchDashboard();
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

    // Guaranteed polling fallback every 30s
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
        toast.success(t('technician.alerts.processStarted', { defaultValue: 'Process started successfully' }));
      } else if (action === 'pause') {
        await workOrderService.pauseProcess(workOrderId, processId);
        toast.success(t('technician.alerts.processPaused', { defaultValue: 'Process paused' }));
      } else if (action === 'resume') {
        await workOrderService.resumeProcess(workOrderId, processId);
        toast.success(t('technician.alerts.processResumed', { defaultValue: 'Process resumed' }));
      } else {
        await workOrderService.completeProcess(workOrderId, processId);
        toast.success(t('technician.alerts.processCompleted', { defaultValue: 'Process completed! Next step notified.' }));
      }
      await fetchDashboard(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('technician.errors.actionFailed', { defaultValue: 'Action failed' }));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const firstName = user?.name ? user.name.split(' ')[0] : 'Technician';

  // Strict filter: Exclude any completed, delivered, or cancelled work orders or completed steps
  const activeQueue = (dashboardData?.queue || []).filter(
    (item) =>
      item.currentStepStatus !== 'COMPLETED' &&
      item.workOrderStatus !== 'COMPLETED' &&
      item.workOrderStatus !== 'CANCELLED',
  );

  const workflowRules = [
    {
      icon: <ListOrdered size={16} />,
      color: '#0284c7',
      bg: 'var(--badge-info-bg)',
      title: t('technician.rules.strictSequencingTitle', { defaultValue: 'Strict Step Sequencing' }),
      desc: t('technician.rules.strictSequencingDesc', {
        defaultValue: 'Steps must be completed in order. You cannot start a step until the previous stage is fully completed.',
      }),
    },
    {
      icon: <ArrowRightLeft size={16} />,
      color: '#059669',
      bg: 'var(--badge-success-bg)',
      title: t('technician.rules.autoHandoffTitle', { defaultValue: 'Automatic Handoff' }),
      desc: t('technician.rules.autoHandoffDesc', {
        defaultValue: 'Ending a process step automatically flags the next step in line as ready for the next assigned technician.',
      }),
    },
    {
      icon: <Timer size={16} />,
      color: '#d97706',
      bg: 'var(--badge-warning-bg)',
      title: t('technician.rules.pauseAuditingTitle', { defaultValue: 'Pause Time Auditing' }),
      desc: t('technician.rules.pauseAuditingDesc', {
        defaultValue: 'Pausing steps logs the duration of pause periods. This assists in identifying workflow bottlenecks and material wait times.',
      }),
    },
    {
      icon: <ShieldCheck size={16} />,
      color: 'var(--primary-600)',
      bg: 'var(--badge-primary-bg)',
      title: t('technician.rules.qualityVerificationTitle', { defaultValue: 'Quality & Specification Check' }),
      desc: t('technician.rules.qualityVerificationDesc', {
        defaultValue: 'Verify model integrity, prescribed tooth shade, and clinical notes before beginning step fabrication.',
      }),
    },
  ];

  const kpiCards = [
    {
      className: 'technician-kpi-card technician-kpi-card-pending',
      value: dashboardData?.stats.pendingSteps ?? 0,
      label: t('technician.stats.pendingSteps', { defaultValue: 'Pending Steps' }),
      icon: <Clock size={22} />,
      borderColor: '#38bdf8',
      iconBg: 'var(--badge-info-bg)',
      iconColor: 'var(--badge-info-text, #0284c7)',
    },
    {
      className: 'technician-kpi-card technician-kpi-card-active',
      value: dashboardData?.stats.activeSteps ?? 0,
      label: t('technician.stats.activeSteps', { defaultValue: 'Active Steps' }),
      icon: <Activity size={22} />,
      borderColor: '#10b981',
      iconBg: 'var(--badge-success-bg)',
      iconColor: 'var(--badge-success-text, #059669)',
    },
    {
      className: 'technician-kpi-card technician-kpi-card-paused',
      value: dashboardData?.stats.pausedSteps ?? 0,
      label: t('technician.stats.pausedSteps', { defaultValue: 'Paused Steps' }),
      icon: <Pause size={22} />,
      borderColor: '#f59e0b',
      iconBg: 'var(--badge-warning-bg)',
      iconColor: 'var(--badge-warning-text, #d97706)',
    },
    {
      className: 'technician-kpi-card technician-kpi-card-completed',
      value: dashboardData?.stats.completedToday ?? 0,
      label: t('technician.stats.completedToday', { defaultValue: 'Completed Today' }),
      icon: <CheckCircle2 size={22} />,
      borderColor: '#0d9488',
      iconBg: 'var(--badge-primary-bg)',
      iconColor: 'var(--badge-primary-text, #0f766e)',
    },
  ];

  return (
    <div className="technician-dashboard" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Header Greeting & Quick Navigation */}
      <div
        className="technician-greeting technician-dashboard-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div>
          <h1
            className="technician-greeting-title"
            style={{
              fontSize: '26px',
              fontWeight: 800,
              color: 'var(--text-heading)',
              margin: '0 0 4px',
              fontFamily: 'var(--font-heading)',
              letterSpacing: '-0.02em',
            }}
          >
            {t('technician.dashboard.greeting', { defaultValue: 'Good morning, {{name}}!', name: firstName })}
          </h1>
          <p style={{ margin: 0, fontSize: '14px', color: 'var(--text-muted)' }}>
            {t('technician.dashboard.subtitle', { defaultValue: 'Personal performance tracker and active workbench' })}
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary technician-header-wo-btn"
          onClick={() => navigate('/lab/work-orders/my')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px',
            fontWeight: 700,
            padding: '9px 16px',
            borderRadius: '10px',
          }}
        >
          <ClipboardList size={16} style={{ color: 'var(--primary-600)' }} />
          <span>{t('technician.dashboard.myWorkOrdersBtn', { defaultValue: 'My Work Orders' })}</span>
          <ChevronRight size={15} style={{ color: 'var(--text-muted)' }} />
        </button>
      </div>

      {/* 4 KPI Metric Cards */}
      <div
        className="technician-kpi-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '16px',
        }}
      >
        {kpiCards.map((kpi, idx) => (
          <div
            key={idx}
            className={kpi.className}
            style={{
              backgroundColor: 'var(--bg-card)',
              borderRadius: '14px',
              padding: '18px 20px',
              border: '1px solid var(--border-color)',
              borderLeft: `4px solid ${kpi.borderColor}`,
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <div
              style={{
                width: '46px',
                height: '46px',
                borderRadius: '12px',
                backgroundColor: kpi.iconBg,
                color: kpi.iconColor,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {kpi.icon}
            </div>
            <div>
              <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--text-heading)', lineHeight: '1.1' }}>
                {kpi.value}
              </div>
              <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-muted)', marginTop: '3px' }}>
                {kpi.label}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Assigned Reminders Widget */}
      <div style={{ marginBottom: '20px' }}>
        <MyRemindersWidget moduleKey="LAB" compact />
      </div>

      {/* Main Content Row: 70% My Work Queue / 30% Operational Workflow Rules */}
      <div className="technician-main-grid">
        {/* Left Column (70%): My Work Queue */}
        <div
          className="technician-queue-card"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderRadius: '16px',
            border: '1px solid var(--border-color)',
            padding: '22px',
            boxShadow: 'var(--shadow-sm)',
            minWidth: 0,
          }}
        >
          {/* Queue Header */}
          <div
            className="technician-queue-header"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '18px',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div
              className="technician-queue-header-left"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
              }}
            >
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '9px',
                  backgroundColor: 'var(--badge-success-bg)',
                  color: 'var(--badge-success-text, #10b981)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Activity size={17} />
              </div>
              <h2
                style={{
                  margin: 0,
                  fontSize: '17px',
                  fontWeight: 800,
                  color: 'var(--text-heading)',
                  fontFamily: 'var(--font-heading)',
                  whiteSpace: 'nowrap',
                }}
              >
                {t('technician.queue.title', { defaultValue: 'My Work Queue' })}
              </h2>
              {activeQueue.length > 0 && (
                <span
                  className="technician-queue-active-badge"
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    backgroundColor: 'var(--badge-info-bg)',
                    color: 'var(--badge-info-text, #0284c7)',
                    padding: '3px 10px',
                    borderRadius: '999px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {t('technician.queue.activeCount', { count: activeQueue.length, defaultValue: '{{count}} Active' })}
                </span>
              )}
            </div>

            <button
              type="button"
              className="technician-queue-view-all-btn"
              onClick={() => navigate('/lab/work-orders/my')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '7px 13px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface-muted, var(--bg-surface))',
                color: 'var(--text-main)',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              <span>{t('technician.queue.viewAll', { defaultValue: 'View All Queue' })}</span>
              <ChevronRight size={14} />
            </button>
          </div>

          {/* Queue List */}
          {loading ? (
            <div style={{ padding: '48px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '14px' }}>
              {t('common.loading', { defaultValue: 'Loading your work queue...' })}
            </div>
          ) : activeQueue.length === 0 ? (
            <div
              style={{
                padding: '48px 24px',
                textAlign: 'center',
                backgroundColor: 'var(--bg-surface-muted, var(--bg-surface))',
                borderRadius: '12px',
                border: '1px dashed var(--border-color)',
              }}
            >
              <Sparkles size={32} style={{ color: 'var(--primary-500)', margin: '0 auto 10px' }} />
              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)' }}>
                {t('technician.queue.emptyTitle', { defaultValue: 'All caught up!' })}
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
                {t('technician.queue.emptyDesc', { defaultValue: 'No active work order steps waiting in your queue right now.' })}
              </p>
            </div>
          ) : (
            <div
              className="technician-queue-list"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                maxHeight: '560px',
                overflowY: 'auto',
                paddingRight: '4px',
              }}
            >
              {activeQueue.map((item) => {
                const isReady = item.isReadyToStart;
                const isInProgress = item.currentStepStatus === 'IN_PROGRESS';
                const isPaused = item.currentStepStatus === 'PAUSED';
                const isActionBusy = actionLoadingProcessId === item.currentProcessId;

                const statusConfig = isInProgress
                  ? {
                      label: t('technician.status.inProgress', { defaultValue: 'In Progress' }),
                      color: 'var(--badge-info-text, #0284c7)',
                      bg: 'var(--badge-info-bg)',
                      accent: '#0284c7',
                      dot: '#0284c7',
                    }
                  : isPaused
                  ? {
                      label: t('technician.status.paused', { defaultValue: 'Paused' }),
                      color: 'var(--badge-warning-text, #b45309)',
                      bg: 'var(--badge-warning-bg)',
                      accent: '#f59e0b',
                      dot: '#f59e0b',
                    }
                  : isReady
                  ? {
                      label: t('technician.status.readyToStart', { defaultValue: 'Ready to Start' }),
                      color: 'var(--badge-success-text, #15803d)',
                      bg: 'var(--badge-success-bg)',
                      accent: '#10b981',
                      dot: '#10b981',
                    }
                  : {
                      label: t('technician.status.waitingPrevious', { defaultValue: 'Waiting Previous Step' }),
                      color: 'var(--text-muted)',
                      bg: 'var(--bg-surface-hover, rgba(148, 163, 184, 0.14))',
                      accent: '#94a3b8',
                      dot: '#94a3b8',
                    };

                const stepBadgeText =
                  item.totalSteps && item.totalSteps > 0
                    ? t('technician.queue.stepOf', {
                        current: item.currentStepSequence,
                        total: item.totalSteps,
                        defaultValue: `Step ${item.currentStepSequence} of ${item.totalSteps}`,
                      })
                    : t('technician.queue.stepLabel', {
                        num: item.currentStepSequence,
                        defaultValue: `Step ${item.currentStepSequence}`,
                      });

                return (
                  <div
                    key={item.workOrderId}
                    className="technician-queue-item"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-color)',
                      borderLeft: `4px solid ${statusConfig.accent}`,
                      borderRadius: '12px',
                      padding: '15px 18px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '11px',
                      transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
                    }}
                  >
                    {/* Top Row: Folio, Patient, Badges, Status */}
                    <div
                      className="technician-queue-item-top"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', minWidth: 0 }}>
                        <span
                          style={{
                            backgroundColor: 'var(--badge-info-bg)',
                            color: 'var(--badge-info-text, #0284c7)',
                            fontSize: '12px',
                            fontWeight: 800,
                            fontFamily: 'monospace',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            letterSpacing: '0.02em',
                            flexShrink: 0,
                          }}
                        >
                          {item.folioNumber}
                        </span>
                        <span
                          style={{
                            fontSize: '15px',
                            fontWeight: 700,
                            color: item.patient ? 'var(--text-heading)' : 'var(--text-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {item.patient || t('technician.noPatient', { defaultValue: 'No Patient Specified' })}
                        </span>
                        {item.repetitionActive && (
                          <span
                            style={{
                              fontSize: '10.5px',
                              fontWeight: 800,
                              padding: '2px 7px',
                              borderRadius: '6px',
                              backgroundColor: 'rgba(139, 92, 246, 0.14)',
                              color: '#7c3aed',
                              border: '1px solid rgba(139, 92, 246, 0.3)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <Repeat size={10} />
                            <span>
                              {t('repetition.activeAlertTitle', {
                                count: item.repetitionCount || 1,
                                defaultValue: `Repetition Active (Cycle #${item.repetitionCount || 1})`,
                              })}
                            </span>
                          </span>
                        )}
                      </div>

                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '3px 10px',
                          borderRadius: '999px',
                          backgroundColor: statusConfig.bg,
                          color: statusConfig.color,
                          fontSize: '11.5px',
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        <span
                          style={{
                            width: '7px',
                            height: '7px',
                            borderRadius: '50%',
                            backgroundColor: statusConfig.dot,
                            display: 'inline-block',
                          }}
                        />
                        {statusConfig.label}
                      </span>
                    </div>

                    {/* Middle Row: Clean Metadata Chips */}
                    <div
                      className="technician-queue-meta"
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '8px 16px',
                        fontSize: '12.5px',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {item.prosthesisTypeName && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: 'var(--text-main)', fontWeight: 600 }}>
                          <Layers size={13} style={{ color: 'var(--primary-600)', flexShrink: 0 }} />
                          <span>{item.prosthesisTypeName}</span>
                        </span>
                      )}
                      {item.doctorName && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <UserIcon size={13} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
                          <span>{item.doctorName}</span>
                        </span>
                      )}
                      {item.boxNumber && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <Package size={13} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
                          <span>{t('technician.boxNo', { defaultValue: 'Box No.' })}: {item.boxNumber}</span>
                        </span>
                      )}
                      {item.color && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <Tag size={13} style={{ color: 'var(--text-subtle)', flexShrink: 0 }} />
                          <span>{t('technician.shade', { defaultValue: 'Shade' })}: {item.color}</span>
                        </span>
                      )}
                      {item.deliveryDate && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600, color: '#0284c7' }}>
                          <Calendar size={13} style={{ flexShrink: 0 }} />
                          <span>{t('technician.deliveryDate', { defaultValue: 'Delivery Date' })}: {formatDate(item.deliveryDate)}</span>
                        </span>
                      )}
                    </div>

                    {/* Footer Row: Current Step + Inline Process Controls */}
                    <div
                      className="technician-queue-footer"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '10px',
                        paddingTop: '10px',
                        borderTop: '1px solid var(--border-subtle)',
                      }}
                    >
                      {/* Current Step Summary */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', minWidth: 0 }}>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '6px',
                            backgroundColor: 'var(--bg-surface-hover)',
                            color: 'var(--text-muted)',
                            border: '1px solid var(--border-color)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {stepBadgeText}
                        </span>
                        <span style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-heading)' }}>
                          {item.currentStepName}
                        </span>

                        {item.reworkActive && (
                          <span
                            style={{
                              fontSize: '10.5px',
                              fontWeight: 800,
                              padding: '2px 7px',
                              borderRadius: '6px',
                              backgroundColor: 'rgba(239, 68, 68, 0.14)',
                              color: 'var(--rose-600)',
                              border: '1px solid rgba(239, 68, 68, 0.3)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <RotateCcw size={10} />
                            <span>
                              {t('rework.activeAlertTitle', {
                                count: item.reworkCount || 1,
                                defaultValue: `Rework Active (Cycle #${item.reworkCount || 1})`,
                              })}
                            </span>
                          </span>
                        )}
                        {!item.reworkActive && (item.reworkCount || 0) > 0 && (
                          <span
                            style={{
                              fontSize: '10.5px',
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: '6px',
                              backgroundColor: 'rgba(245, 158, 11, 0.14)',
                              color: '#d97706',
                              border: '1px solid rgba(245, 158, 11, 0.3)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <RotateCcw size={10} />
                            <span>
                              {t('rework.repeatedBadge', {
                                count: item.reworkCount,
                                defaultValue: `Reworked (${item.reworkCount}x)`,
                              })}
                            </span>
                          </span>
                        )}
                      </div>

                      {/* Action Buttons */}
                      <div
                        className="technician-queue-actions"
                        style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginLeft: 'auto' }}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedWorkOrderId(item.workOrderId)}
                          style={{
                            padding: '7px 13px',
                            borderRadius: '8px',
                            border: '1px solid var(--border-color)',
                            backgroundColor: 'var(--bg-card)',
                            color: 'var(--text-main)',
                            fontSize: '12.5px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                          }}
                        >
                          <Eye size={14} />
                          <span>{t('technician.queue.viewDetails', { defaultValue: 'View Details' })}</span>
                        </button>

                        {item.currentStepStatus === 'NOT_STARTED' ? (
                          isReady ? (
                            <button
                              type="button"
                              onClick={() => handleProcessAction('start', item.workOrderId, item.currentProcessId)}
                              disabled={isActionBusy}
                              style={{
                                padding: '7px 15px',
                                borderRadius: '8px',
                                border: 'none',
                                background: 'linear-gradient(135deg, #0284c7, #0ea5e9)',
                                color: '#ffffff',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                cursor: isActionBusy ? 'not-allowed' : 'pointer',
                                opacity: isActionBusy ? 0.7 : 1,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                boxShadow: '0 2px 6px rgba(2, 132, 199, 0.28)',
                              }}
                            >
                              <Play size={13} fill="currentColor" />
                              <span>{t('technician.queue.startProcess', { defaultValue: 'Start Process' })}</span>
                            </button>
                          ) : (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '6px 11px',
                                borderRadius: '8px',
                                backgroundColor: 'var(--bg-surface-muted, var(--bg-surface-hover))',
                                border: '1px solid var(--border-color)',
                                color: 'var(--text-muted)',
                                fontSize: '12px',
                                fontWeight: 600,
                              }}
                            >
                              <Lock size={12} />
                              <span>{t('technician.queue.waitingPriorShort', { defaultValue: 'Waiting Previous Step' })}</span>
                            </span>
                          )
                        ) : isInProgress ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleProcessAction('pause', item.workOrderId, item.currentProcessId)}
                              disabled={isActionBusy}
                              style={{
                                padding: '7px 13px',
                                borderRadius: '8px',
                                border: '1px solid rgba(245, 158, 11, 0.38)',
                                backgroundColor: 'var(--badge-warning-bg)',
                                color: 'var(--badge-warning-text, #b45309)',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                cursor: isActionBusy ? 'not-allowed' : 'pointer',
                                opacity: isActionBusy ? 0.7 : 1,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                              }}
                            >
                              <Pause size={13} />
                              <span>{t('technician.queue.pauseProcess', { defaultValue: 'Pause' })}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleProcessAction('complete', item.workOrderId, item.currentProcessId)}
                              disabled={isActionBusy}
                              style={{
                                padding: '7px 14px',
                                borderRadius: '8px',
                                border: 'none',
                                background: 'linear-gradient(135deg, #059669, #10b981)',
                                color: '#ffffff',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                cursor: isActionBusy ? 'not-allowed' : 'pointer',
                                opacity: isActionBusy ? 0.7 : 1,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                boxShadow: '0 2px 6px rgba(16, 185, 129, 0.28)',
                              }}
                            >
                              <CheckCircle2 size={14} />
                              <span>{t('technician.queue.completeProcess', { defaultValue: 'Complete' })}</span>
                            </button>
                          </>
                        ) : isPaused ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleProcessAction('resume', item.workOrderId, item.currentProcessId)}
                              disabled={isActionBusy}
                              style={{
                                padding: '7px 13px',
                                borderRadius: '8px',
                                border: 'none',
                                background: 'linear-gradient(135deg, #0284c7, #0ea5e9)',
                                color: '#ffffff',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                cursor: isActionBusy ? 'not-allowed' : 'pointer',
                                opacity: isActionBusy ? 0.7 : 1,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                boxShadow: '0 2px 6px rgba(2, 132, 199, 0.25)',
                              }}
                            >
                              <Play size={13} fill="currentColor" />
                              <span>{t('technician.queue.resumeProcess', { defaultValue: 'Resume' })}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleProcessAction('complete', item.workOrderId, item.currentProcessId)}
                              disabled={isActionBusy}
                              style={{
                                padding: '7px 14px',
                                borderRadius: '8px',
                                border: 'none',
                                background: 'linear-gradient(135deg, #059669, #10b981)',
                                color: '#ffffff',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                cursor: isActionBusy ? 'not-allowed' : 'pointer',
                                opacity: isActionBusy ? 0.7 : 1,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                boxShadow: '0 2px 6px rgba(16, 185, 129, 0.28)',
                              }}
                            >
                              <CheckCircle2 size={14} />
                              <span>{t('technician.queue.completeProcess', { defaultValue: 'Complete' })}</span>
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column (30%): Operational Workflow Rules */}
        <div
          className="technician-rules-card"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderRadius: '16px',
            border: '1px solid var(--border-color)',
            padding: '22px',
            boxShadow: 'var(--shadow-sm)',
            minWidth: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '9px',
                backgroundColor: 'var(--badge-warning-bg)',
                color: 'var(--badge-warning-text, #d97706)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <AlertTriangle size={17} />
            </div>
            <h2
              style={{
                margin: 0,
                fontSize: '16px',
                fontWeight: 800,
                color: 'var(--text-heading)',
                fontFamily: 'var(--font-heading)',
              }}
            >
              {t('technician.rules.title', { defaultValue: 'Operational Workflow Rules' })}
            </h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {workflowRules.map((rule, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '11px',
                  padding: '12px 13px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--bg-surface-muted, var(--bg-surface))',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div
                  style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '8px',
                    backgroundColor: rule.bg,
                    color: rule.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    marginTop: '1px',
                  }}
                >
                  {rule.icon}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-heading)', marginBottom: '3px' }}>
                    {rule.title}
                  </div>
                  <p style={{ margin: 0, fontSize: '12px', lineHeight: 1.5, color: 'var(--text-muted)' }}>
                    {rule.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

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
