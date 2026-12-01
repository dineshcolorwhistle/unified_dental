import React, { useState, useEffect } from 'react';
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

export const TechnicianDashboardPage: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const { socket } = useNotifications();
  const navigate = useNavigate();

  const [dashboardData, setDashboardData] = useState<TechnicianDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<string | null>(null);
  const [startingProcessId, setStartingProcessId] = useState<string | null>(null);

  const fetchDashboard = async (silent = false) => {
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
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  // Real-time synchronization for instant Work Order appearance when admin creates/assigns
  useEffect(() => {
    if (!socket) return;

    const handleRealtimeSync = () => {
      fetchDashboard(true);
    };

    socket.on('work_order:created', handleRealtimeSync);
    socket.on('work_order:assigned', handleRealtimeSync);
    socket.on('work_order:unassigned', handleRealtimeSync);
    socket.on('work_order:updated', handleRealtimeSync);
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
      socket.off('process:status_changed', handleRealtimeSync);
      socket.off('notification:new', handleRealtimeSync);
      clearInterval(pollTimer);
    };
  }, [socket]);

  const handleStartProcessFromQueue = async (workOrderId: string, processId: string) => {
    setStartingProcessId(processId);
    try {
      await workOrderService.startProcess(workOrderId, processId);
      toast.success(t('technician.alerts.processStarted', { defaultValue: 'Process started successfully' }));
      fetchDashboard();
      setSelectedWorkOrderId(workOrderId);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('technician.errors.actionFailed', { defaultValue: 'Failed to start process' }));
    } finally {
      setStartingProcessId(null);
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

  return (
    <div className="technician-dashboard" style={{ maxWidth: '1280px', margin: '0 auto' }}>
      {/* Header Greeting (Screenshot 1) */}
      <div className="technician-greeting" style={{ marginBottom: '28px' }}>
        <h1
          className="technician-greeting-title"
          style={{
            fontSize: '28px',
            fontWeight: 800,
            color: 'var(--text-heading)',
            margin: '0 0 6px',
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

      {/* 4 KPI Metric Cards (Screenshot 1) */}
      <div
        className="technician-kpi-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '20px',
          marginBottom: '32px',
        }}
      >
        {/* Card 1: Pending Steps */}
        <div
          className="technician-kpi-card technician-kpi-card-pending"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderRadius: '16px',
            padding: '20px',
            border: '1px solid var(--border-color)',
            borderLeft: '4px solid #38bdf8',
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
            boxShadow: '0 2px 4px rgba(0, 0, 0, 0.02)',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              backgroundColor: '#f0f9ff',
              color: '#0284c7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Clock size={22} />
          </div>
          <div>
            <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--text-heading)', lineHeight: '1.1' }}>
              {dashboardData?.stats.pendingSteps ?? 0}
            </div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)', marginTop: '2px' }}>
              {t('technician.stats.pendingSteps', { defaultValue: 'Pending Steps' })}
            </div>
          </div>
        </div>

        {/* Card 2: Active Steps */}
        <div
          className="technician-kpi-card technician-kpi-card-active"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderRadius: '16px',
            padding: '20px',
            border: '1px solid var(--border-color)',
            borderLeft: '4px solid #10b981',
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
            boxShadow: '0 2px 4px rgba(0, 0, 0, 0.02)',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              backgroundColor: '#ecfdf5',
              color: '#059669',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Activity size={22} />
          </div>
          <div>
            <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--text-heading)', lineHeight: '1.1' }}>
              {dashboardData?.stats.activeSteps ?? 0}
            </div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)', marginTop: '2px' }}>
              {t('technician.stats.activeSteps', { defaultValue: 'Active Steps' })}
            </div>
          </div>
        </div>

        {/* Card 3: Paused Steps */}
        <div
          className="technician-kpi-card technician-kpi-card-paused"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderRadius: '16px',
            padding: '20px',
            border: '1px solid var(--border-color)',
            borderLeft: '4px solid #f59e0b',
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
            boxShadow: '0 2px 4px rgba(0, 0, 0, 0.02)',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              backgroundColor: '#fffbeb',
              color: '#d97706',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Pause size={22} />
          </div>
          <div>
            <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--text-heading)', lineHeight: '1.1' }}>
              {dashboardData?.stats.pausedSteps ?? 0}
            </div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)', marginTop: '2px' }}>
              {t('technician.stats.pausedSteps', { defaultValue: 'Paused Steps' })}
            </div>
          </div>
        </div>

        {/* Card 4: Completed Today */}
        <div
          className="technician-kpi-card technician-kpi-card-completed"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderRadius: '16px',
            padding: '20px',
            border: '1px solid var(--border-color)',
            borderLeft: '4px solid #06b6d4',
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
            boxShadow: '0 2px 4px rgba(0, 0, 0, 0.02)',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              backgroundColor: '#ecfeff',
              color: '#0891b2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--text-heading)', lineHeight: '1.1' }}>
              {dashboardData?.stats.completedToday ?? 0}
            </div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-muted)', marginTop: '2px' }}>
              {t('technician.stats.completedToday', { defaultValue: 'Completed Today' })}
            </div>
          </div>
        </div>
      </div>

      {/* My Work Queue Section */}
      <div
        className="technician-queue-card"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderRadius: '16px',
          border: '1px solid var(--border-color)',
          padding: '24px',
          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.02)',
        }}
      >
        {/* Queue Header */}
        <div
          className="technician-queue-header"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '20px',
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
            <Activity size={18} style={{ color: '#10b981', flexShrink: 0 }} />
            <h2
              style={{
                margin: 0,
                fontSize: '18px',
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
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-muted)',
                  padding: '2px 8px',
                  borderRadius: '12px',
                  border: '1px solid var(--border-subtle)',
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
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '6px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-surface)',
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

        {/* Queue List (Scrollable container when multiple WOs arrive) */}
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '14px' }}>
            {t('common.loading', { defaultValue: 'Loading your work queue...' })}
          </div>
        ) : activeQueue.length === 0 ? (
          <div
            style={{
              padding: '48px 24px',
              textAlign: 'center',
              backgroundColor: 'var(--bg-surface)',
              borderRadius: '12px',
              border: '1px dashed var(--border-color)',
            }}
          >
            <Sparkles size={32} style={{ color: 'var(--primary-400)', margin: '0 auto 10px' }} />
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)' }}>
              {t('technician.queue.emptyTitle', { defaultValue: 'All caught up!' })}
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
              {t('technician.queue.emptyDesc', { defaultValue: 'No active work order steps waiting in your queue right now.' })}
            </p>
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              maxHeight: '480px',
              overflowY: 'auto',
              paddingRight: '6px',
            }}
          >
            {activeQueue.map((item) => {
              const isReady = item.isReadyToStart;
              const isInProgress = item.currentStepStatus === 'IN_PROGRESS';
              const isPaused = item.currentStepStatus === 'PAUSED';

              const statusBadgeLabel = isInProgress
                ? t('technician.status.inProgress', { defaultValue: 'In Progress' })
                : isPaused
                ? t('technician.status.paused', { defaultValue: 'Paused' })
                : isReady
                ? t('technician.status.readyToStart', { defaultValue: 'Ready to Start' })
                : t('technician.status.waitingPrevious', { defaultValue: 'Waiting Previous Step' });

              const statusBadgeColor = isInProgress
                ? '#3b82f6'
                : isPaused
                ? '#f59e0b'
                : isReady
                ? '#10b981'
                : '#94a3b8';

              return (
                <div
                  key={item.workOrderId}
                  className="technician-queue-item"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '12px',
                    padding: '18px 20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                    boxShadow: '0 2px 4px rgba(0, 0, 0, 0.02)',
                  }}
                >
                  {/* Top Line */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span
                        style={{
                          backgroundColor: '#e0f2fe',
                          color: '#0284c7',
                          fontSize: '12px',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '6px',
                        }}
                      >
                        WO#: {item.folioNumber}
                      </span>
                      {item.patient && (
                        <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-heading)' }}>
                          {item.patient}
                        </span>
                      )}
                      {item.repetitionActive && (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            padding: '2px 8px',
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

                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span
                        style={{
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          backgroundColor: statusBadgeColor,
                          display: 'inline-block',
                        }}
                      />
                      <span style={{ fontSize: '12px', fontWeight: 700, color: statusBadgeColor }}>
                        {statusBadgeLabel}
                      </span>
                    </div>
                  </div>

                  {/* Subtitle Line */}
                  <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
                    <span>{item.prosthesisTypeName}</span>
                    {item.boxNumber && <span> • Box No.: {item.boxNumber}</span>}
                    {item.color && <span> • Shade: {item.color}</span>}
                    {item.deliveryDate && (
                      <span style={{ fontWeight: 600, color: '#0284c7' }}>
                        {' '}• {t('technician.deliveryDate', { defaultValue: 'Delivery' })}: {formatDate(item.deliveryDate)}
                      </span>
                    )}
                  </div>

                  {/* Current Step Inner Box */}
                  <div
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      padding: '12px 16px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.05em' }}>
                      {t('technician.queue.currentStep', { defaultValue: 'CURRENT STEP' })}
                    </div>
                    <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>Step {item.currentStepSequence}: {item.currentStepName}</span>
                      {item.reworkActive && (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '6px',
                            backgroundColor: 'rgba(239, 68, 68, 0.15)',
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
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '6px',
                            backgroundColor: 'rgba(245, 158, 11, 0.15)',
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
                  </div>

                  {/* Bottom Right Actions */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => setSelectedWorkOrderId(item.workOrderId)}
                      style={{
                        padding: '8px 16px',
                        borderRadius: '8px',
                        border: '1px solid var(--border-color)',
                        backgroundColor: 'var(--bg-card)',
                        color: 'var(--text-main)',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Eye size={15} />
                      <span>{t('technician.queue.viewDetails', { defaultValue: 'View Details' })}</span>
                    </button>

                    {isReady && item.currentStepStatus === 'NOT_STARTED' ? (
                      <button
                        type="button"
                        onClick={() => handleStartProcessFromQueue(item.workOrderId, item.currentProcessId)}
                        disabled={startingProcessId === item.currentProcessId}
                        style={{
                          padding: '8px 18px',
                          borderRadius: '8px',
                          border: 'none',
                          backgroundColor: '#38bdf8',
                          color: '#ffffff',
                          fontSize: '13px',
                          fontWeight: 700,
                          cursor: startingProcessId === item.currentProcessId ? 'not-allowed' : 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          boxShadow: '0 2px 4px rgba(56, 189, 248, 0.25)',
                        }}
                      >
                        <Play size={14} />
                        <span>{t('technician.queue.startProcess', { defaultValue: 'Start Process' })}</span>
                      </button>
                    ) : isInProgress ? (
                      <button
                        type="button"
                        onClick={() => setSelectedWorkOrderId(item.workOrderId)}
                        style={{
                          padding: '8px 18px',
                          borderRadius: '8px',
                          border: 'none',
                          backgroundColor: '#10b981',
                          color: '#ffffff',
                          fontSize: '13px',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                      >
                        <Activity size={14} />
                        <span>{t('technician.queue.inProgressBtn', { defaultValue: 'In Progress' })}</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Operational Workflow Rules Section (Matching Attached Reference) */}
      <div
        style={{
          marginTop: '24px',
          backgroundColor: 'var(--bg-card)',
          borderRadius: '14px',
          border: '1px solid var(--border-color)',
          padding: '24px',
          boxShadow: '0 2px 4px rgba(0, 0, 0, 0.02)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
          <AlertTriangle size={18} style={{ color: '#f59e0b', flexShrink: 0 }} />
          <h2
            style={{
              margin: 0,
              fontSize: '16px',
              fontWeight: 700,
              color: 'var(--text-heading)',
              fontFamily: 'var(--font-heading)',
            }}
          >
            {t('technician.rules.title', { defaultValue: 'Operational Workflow Rules' })}
          </h2>
        </div>

        <ul
          style={{
            margin: 0,
            paddingLeft: '22px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            fontSize: '13.5px',
            lineHeight: '1.5',
            color: 'var(--text-main)',
          }}
        >
          <li style={{ color: 'var(--text-muted)' }}>
            <strong style={{ color: 'var(--text-heading)', fontWeight: 700 }}>
              {t('technician.rules.strictSequencingTitle', { defaultValue: 'Strict Step Sequencing' })}
            </strong>{' '}
            {t('technician.rules.strictSequencingDesc', {
              defaultValue: 'Steps must be completed in order. You cannot start a step until the previous stage is fully completed.',
            })}
          </li>
          <li style={{ color: 'var(--text-muted)' }}>
            <strong style={{ color: 'var(--text-heading)', fontWeight: 700 }}>
              {t('technician.rules.autoHandoffTitle', { defaultValue: 'Automatic Handoff' })}
            </strong>{' '}
            {t('technician.rules.autoHandoffDesc', {
              defaultValue: 'Ending a process step automatically flags the next step in line as ready for the next assigned technician.',
            })}
          </li>
          <li style={{ color: 'var(--text-muted)' }}>
            <strong style={{ color: 'var(--text-heading)', fontWeight: 700 }}>
              {t('technician.rules.pauseAuditingTitle', { defaultValue: 'Pause Time Auditing' })}
            </strong>{' '}
            {t('technician.rules.pauseAuditingDesc', {
              defaultValue: 'Pausing steps logs the duration of pause periods. This assists in identifying workflow bottlenecks and material wait times.',
            })}
          </li>
          <li style={{ color: 'var(--text-muted)' }}>
            <strong style={{ color: 'var(--text-heading)', fontWeight: 700 }}>
              {t('technician.rules.qualityVerificationTitle', { defaultValue: 'Quality & Specification Check' })}
            </strong>{' '}
            {t('technician.rules.qualityVerificationDesc', {
              defaultValue: 'Verify model integrity, prescribed tooth shade, and clinical notes before beginning step fabrication.',
            })}
          </li>
        </ul>
      </div>

      {/* Details Modal */}
      {selectedWorkOrderId && (
        <TechnicianWorkOrderDetailModal
          workOrderId={selectedWorkOrderId}
          onClose={() => setSelectedWorkOrderId(null)}
          onRefresh={fetchDashboard}
        />
      )}
    </div>
  );
};
