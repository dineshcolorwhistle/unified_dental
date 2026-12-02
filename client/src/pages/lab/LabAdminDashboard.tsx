import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  ShieldCheck,
  Stethoscope,
  Clock,
  CheckCircle2,
  Play,
  Pause,
  Lock,
  Eye,
  RefreshCw,
  ArrowRight,
  Inbox,
  ClipboardList,
  Wrench,
  MessageCircle,
  History,
  Repeat,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { formatDateTime } from '../../core/utils/dateUtils';
import {
  workOrderService,
  LabAdminDashboardData,
  LabAdminVerificationAlertItem,
  LabAdminProductionTaskItem,
  WorkOrderListItem,
} from '../../services/workOrderService';
import {
  VerifyWorkOrderModal,
  ViewWorkOrderModal,
  EditWorkOrderModal,
  SendWhatsappModal,
  WhatsappTargetData,
  TechnicianActivityModal,
  InitiateRepetitionModal,
} from '../../components/lab';
import { Tooltip } from '../../components/common/Tooltip';
import { Pagination } from '../../components/common/Pagination';
import { MyRemindersWidget } from '../../components/reminders/MyRemindersWidget';

export const LabAdminDashboard: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const { socket } = useNotifications();

  const [data, setData] = useState<LabAdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeQueueTab, setActiveQueueTab] = useState<'production' | 'verification'>('production');
  const [actionLoadingProcessId, setActionLoadingProcessId] = useState<string | null>(null);

  // Pagination for Technician Activity & Repetition Work Orders (Rule 11)
  const [techPage, setTechPage] = useState(1);
  const [techPageSize, setTechPageSize] = useState(10);
  const [repPage, setRepPage] = useState(1);
  const [repPageSize, setRepPageSize] = useState(10);

  // Modals state
  const [verifyModal, setVerifyModal] = useState<{
    open: boolean;
    workOrderId: string;
    folioNumber: string;
    patient: string;
    processId: string;
    processName: string;
    processType: string;
    doctorName?: string | null;
    doctorType?: string | null;
  } | null>(null);

  const [whatsappTarget, setWhatsappTarget] = useState<WhatsappTargetData | null>(null);
  const [selectedTechnicianId, setSelectedTechnicianId] = useState<string | null>(null);
  const [repetitionModal, setRepetitionModal] = useState<{
    workOrderId: string;
    technicianId?: string | null;
    scope?: 'WORK_ORDER' | 'TECHNICIAN_STEP';
  } | null>(null);
  const [detailModal, setDetailModal] = useState<{
    workOrderId: string;
    initialTab?: 'general' | 'processes' | 'reworks' | 'repetitions' | 'payments' | 'chat';
  } | null>(null);
  const [orderToEdit, setOrderToEdit] = useState<WorkOrderListItem | null>(null);

  const fetchDashboard = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const result = await workOrderService.getLabAdminDashboard();
        setData(result);
      } catch (err: any) {
        console.error('Failed to load admin dashboard:', err);
        if (!silent) {
          toast.error(err?.response?.data?.message || t('dashboard.labAdmin.loadFailed'));
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast, t],
  );

  useEffect(() => {
    fetchDashboard();
    const interval = setInterval(() => fetchDashboard(true), 30_000);
    return () => clearInterval(interval);
  }, [fetchDashboard]);

  // Real-time socket listener for instant dashboard KPI & queue sync
  useEffect(() => {
    if (!socket) return;
    const handleRealtimeDashboardSync = () => {
      fetchDashboard(true);
    };

    socket.on('work_order:updated', handleRealtimeDashboardSync);
    socket.on('work_order:created', handleRealtimeDashboardSync);
    socket.on('work_order:process_updated', handleRealtimeDashboardSync);

    return () => {
      socket.off('work_order:updated', handleRealtimeDashboardSync);
      socket.off('work_order:created', handleRealtimeDashboardSync);
      socket.off('work_order:process_updated', handleRealtimeDashboardSync);
    };
  }, [socket, fetchDashboard]);

  const technicianActivity = data?.technicianActivity || [];
  const repetitionWorkOrders = data?.repetitionWorkOrders || [];

  const techTotalPages = Math.max(1, Math.ceil(technicianActivity.length / techPageSize));
  const repTotalPages = Math.max(1, Math.ceil(repetitionWorkOrders.length / repPageSize));

  useEffect(() => {
    if (techPage > techTotalPages) setTechPage(techTotalPages);
  }, [techPage, techTotalPages]);

  useEffect(() => {
    if (repPage > repTotalPages) setRepPage(repTotalPages);
  }, [repPage, repTotalPages]);

  const paginatedTechRows = useMemo(() => {
    const start = (techPage - 1) * techPageSize;
    return technicianActivity.slice(start, start + techPageSize);
  }, [technicianActivity, techPage, techPageSize]);

  const paginatedRepOrders = useMemo(() => {
    const start = (repPage - 1) * repPageSize;
    return repetitionWorkOrders.slice(start, start + repPageSize);
  }, [repetitionWorkOrders, repPage, repPageSize]);

  const handleStartVerification = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.startProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.verificationStarted'));
      fetchDashboard(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handleStartProductionProcess = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.startProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.processStarted', { defaultValue: 'Production process step started' }));
      fetchDashboard(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handlePauseProcess = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.pauseProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.processPaused', { defaultValue: 'Production process step paused' }));
      fetchDashboard(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handleResumeProcess = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.resumeProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.processResumed', { defaultValue: 'Production process step resumed' }));
      fetchDashboard(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handleCompleteProductionProcess = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.completeProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.processCompleted', { defaultValue: 'Production process step completed' }));
      fetchDashboard(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handleOpenVerifyModal = (item: LabAdminVerificationAlertItem) => {
    setVerifyModal({
      open: true,
      workOrderId: item.workOrderId,
      folioNumber: item.folioNumber,
      patient: item.patient || '',
      processId: item.processId,
      processName: item.processName,
      processType: item.processType,
      doctorName: item.doctorName || null,
      doctorType: item.doctorType || 'LOCAL',
    });
  };

  const handleOpenWhatsapp = (item: {
    folioNumber: string;
    patient?: string | null;
    doctorName?: string | null;
    doctorPhone?: string | null;
    boxNumber?: string | null;
    processName?: string | null;
    qrToken?: string | null;
  }) => {
    if (!item.doctorPhone) return;
    setWhatsappTarget({
      folioNumber: item.folioNumber,
      patient: item.patient,
      doctorName: item.doctorName,
      doctorPhone: item.doctorPhone,
      boxNumber: item.boxNumber,
      processName: item.processName,
      qrToken: item.qrToken,
    });
  };

  const firstName = user?.name ? user.name.split(' ')[0] : 'Admin';
  const currentHour = new Date().getHours();
  const greetingText =
    currentHour < 12
      ? t('dashboard.labAdmin.greetingMorning', { name: firstName, defaultValue: `Good morning, ${firstName}!` })
      : currentHour < 18
        ? t('dashboard.labAdmin.greetingAfternoon', { name: firstName, defaultValue: `Good afternoon, ${firstName}!` })
        : t('dashboard.labAdmin.greetingEvening', { name: firstName, defaultValue: `Good evening, ${firstName}!` });

  if (loading && !data) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '300px',
          color: 'var(--text-muted)',
          fontSize: '15px',
        }}
      >
        <RefreshCw size={20} style={{ marginRight: '8px', animation: 'spin 1s linear infinite' }} />
        {t('dashboard.labAdmin.loading')}
      </div>
    );
  }

  const stats = data?.stats;
  const alerts = data?.pendingVerificationAlerts || [];
  const myProductionTasks = data?.myProductionTasks || [];
  const isDefaultAdmin = data?.isDefaultAdmin ?? true;
  const branchLabel =
    data?.branch?.code ||
    data?.branch?.name ||
    user?.availableBranches?.find((b) => b.id === user?.activeBranchId)?.code ||
    user?.availableBranches?.find((b) => b.id === user?.activeBranchId)?.name ||
    'LAB';

  // Cap Priority Tasks & Alerts cards to latest 3 per tab
  const displayedProductionTasks = myProductionTasks.slice(0, 3);
  const displayedVerificationAlerts = alerts.slice(0, 3);

  const kpiCards = [
    {
      key: 'active',
      label: t('dashboard.labAdmin.activeOrders'),
      value: stats?.activeOrders ?? 0,
      pillText: t('dashboard.labAdmin.inProduction', {
        count: stats?.activeOrdersBreakdown?.inProduction ?? 0,
        defaultValue: `${stats?.activeOrdersBreakdown?.inProduction ?? 0} in production`,
      }),
      pillBg: 'rgba(37, 99, 235, 0.1)',
      pillColor: '#2563eb',
      icon: <Activity size={17} />,
      iconBg: 'rgba(37, 99, 235, 0.1)',
      iconColor: '#2563eb',
      footerLeft: t('dashboard.labAdmin.assignedCount', {
        count: stats?.activeOrdersBreakdown?.assigned ?? 0,
        defaultValue: `Assigned: ${stats?.activeOrdersBreakdown?.assigned ?? 0}`,
      }),
      footerRight: t('dashboard.labAdmin.createdCount', {
        count: stats?.activeOrdersBreakdown?.created ?? 0,
        defaultValue: `Created: ${stats?.activeOrdersBreakdown?.created ?? 0}`,
      }),
    },
    {
      key: 'verifications',
      label: t('dashboard.labAdmin.pendingVerifications'),
      value: stats?.pendingVerifications ?? 0,
      pillText: t('dashboard.labAdmin.actionRequiredBadge', 'Action Req.'),
      pillBg: 'rgba(239, 68, 68, 0.1)',
      pillColor: '#e11d48',
      icon: <ShieldCheck size={17} />,
      iconBg: 'rgba(139, 92, 246, 0.1)',
      iconColor: '#7c3aed',
      footerLeft: t('dashboard.labAdmin.internalCount', {
        count: stats?.pendingVerificationsBreakdown?.internal ?? 0,
        defaultValue: `${stats?.pendingVerificationsBreakdown?.internal ?? 0} Internal`,
      }),
      footerRight: t('dashboard.labAdmin.externalCount', {
        count: stats?.pendingVerificationsBreakdown?.external ?? 0,
        defaultValue: `${stats?.pendingVerificationsBreakdown?.external ?? 0} External`,
      }),
    },
    {
      key: 'techSteps',
      label: t('dashboard.labAdmin.pendingTechSteps'),
      value: stats?.pendingTechSteps ?? 0,
      pillText: t('dashboard.labAdmin.readyQueueBadge', 'Ready Queue'),
      pillBg: 'rgba(245, 158, 11, 0.12)',
      pillColor: '#d97706',
      icon: <Clock size={17} />,
      iconBg: 'rgba(245, 158, 11, 0.12)',
      iconColor: '#d97706',
      footerLeft: t('dashboard.labAdmin.assignedCount', {
        count: stats?.pendingTechStepsBreakdown?.assigned ?? 0,
        defaultValue: `Assigned: ${stats?.pendingTechStepsBreakdown?.assigned ?? 0}`,
      }),
      footerRight: t('dashboard.labAdmin.unassignedCount', {
        count: stats?.pendingTechStepsBreakdown?.unassigned ?? 0,
        defaultValue: `Unassigned: ${stats?.pendingTechStepsBreakdown?.unassigned ?? 0}`,
      }),
    },
    {
      key: 'completed',
      label: t('dashboard.labAdmin.completedToday'),
      value: stats?.completedToday ?? 0,
      pillText: t('dashboard.labAdmin.allTimeCount', {
        count: stats?.completedTodayBreakdown?.allTimeCompleted ?? 0,
        defaultValue: `All-time: ${stats?.completedTodayBreakdown?.allTimeCompleted ?? 0}`,
      }),
      pillBg: 'rgba(16, 185, 129, 0.12)',
      pillColor: '#059669',
      icon: <CheckCircle2 size={17} />,
      iconBg: 'rgba(16, 185, 129, 0.12)',
      iconColor: '#059669',
      footerLeft: t('dashboard.labAdmin.techStepsToday', {
        count: stats?.completedTodayBreakdown?.techStepsCompletedToday ?? 0,
        defaultValue: `${stats?.completedTodayBreakdown?.techStepsCompletedToday ?? 0} tech steps today`,
      }),
      footerRight: t('dashboard.labAdmin.completedLabel', 'Completed'),
    },
  ];

  const renderStatusPill = (status: string) => {
    const isInProgress = status === 'IN_PROGRESS';
    const isPaused = status === 'PAUSED';
    const dotColor = isInProgress ? '#0284c7' : isPaused ? '#d97706' : '#94a3b8';
    const bg = isInProgress
      ? 'rgba(14, 165, 233, 0.12)'
      : isPaused
        ? 'rgba(245, 158, 11, 0.14)'
        : 'rgba(148, 163, 184, 0.14)';
    const color = isInProgress
      ? '#0284c7'
      : isPaused
        ? '#b45309'
        : 'var(--text-muted)';
    const label = isInProgress
      ? t('dashboard.labAdmin.statusInProgress', 'In Progress')
      : isPaused
        ? t('dashboard.labAdmin.statusPaused', 'Paused')
        : t('dashboard.labAdmin.statusNotStarted', 'Not Started');

    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          fontSize: '11.5px',
          fontWeight: 700,
          padding: '3px 9px',
          borderRadius: '999px',
          backgroundColor: bg,
          color,
          whiteSpace: 'nowrap',
        }}
      >
        <span
          style={{
            width: '6px',
            height: '6px',
            borderRadius: '50%',
            backgroundColor: dotColor,
            flexShrink: 0,
          }}
        />
        <span>{label}</span>
      </span>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* ─── 1. UNIFIED HEADER BANNER CARD ──────────────────────────────── */}
      <div
        className="lab-dashboard-header-card"
        style={{
          borderRadius: '16px',
          padding: '22px 26px',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ minWidth: 0, flex: '1 1 280px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1
              className="text-xl sm:text-2xl"
              style={{
                margin: 0,
                fontWeight: 800,
                color: 'var(--text-heading)',
                letterSpacing: '-0.02em',
                lineHeight: 1.25,
              }}
            >
              {greetingText} 👋
            </h1>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 12px',
                borderRadius: '999px',
                backgroundColor: 'rgba(14, 165, 233, 0.12)',
                color: '#0284c7',
                fontSize: '12px',
                fontWeight: 700,
                border: '1px solid rgba(14, 165, 233, 0.2)',
                whiteSpace: 'nowrap',
              }}
            >
              <span
                style={{
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  backgroundColor: '#0284c7',
                }}
              />
              {data?.branch
                ? t('dashboard.labAdmin.branchScoped', 'Branch Scoped')
                : t('dashboard.labAdmin.organizationScoped', 'All Branches')}
            </span>
          </div>
          <p
            style={{
              margin: '6px 0 0',
              fontSize: '13.5px',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              flexWrap: 'wrap',
            }}
          >
            <span>{t('dashboard.labAdmin.branchManagementConsole', 'Branch Management Console')}</span>
            <span>•</span>
            <strong style={{ color: 'var(--text-heading)' }}>{branchLabel}</strong>
            <span>•</span>
            <span>{t('dashboard.labAdmin.realtimeMonitoring', 'Real-time Active Monitoring')}</span>
          </p>
        </div>

        <div
          className="lab-dashboard-header-actions"
          style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}
        >
          <button
            type="button"
            onClick={() => navigate('/lab/work-orders')}
            className="btn btn-primary"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 18px',
              minHeight: '42px',
              borderRadius: '10px',
              fontSize: '13.5px',
              fontWeight: 700,
              boxShadow: '0 4px 12px rgba(37, 99, 235, 0.22)',
            }}
          >
            <ClipboardList size={16} />
            <span>{t('dashboard.labAdmin.workOrdersBtn', 'Work Orders')}</span>
          </button>

          <Tooltip content={t('common.refresh', 'Refresh')}>
            <button
              type="button"
              onClick={() => fetchDashboard(true)}
              disabled={refreshing}
              className="lab-dashboard-refresh-btn"
              aria-label={t('common.refresh', 'Refresh')}
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '10px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-heading)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: refreshing ? 'wait' : 'pointer',
              }}
            >
              <RefreshCw
                size={16}
                style={{ animation: refreshing ? 'spin 0.9s linear infinite' : undefined }}
              />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* ─── 2. 4-COLUMN KPI SUMMARY CARDS ──────────────────────────────── */}
      <div className="grid-kpi-4" style={{ marginBottom: 0 }}>
        {kpiCards.map((card) => (
          <div
            key={card.key}
            style={{
              borderRadius: '14px',
              padding: '18px 20px',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              boxShadow: 'var(--shadow-sm)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <span
                style={{
                  fontSize: '11.5px',
                  fontWeight: 800,
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                {card.label}
              </span>
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '9px',
                  backgroundColor: card.iconBg,
                  color: card.iconColor,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {card.icon}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                gap: '10px',
                flexWrap: 'wrap',
                marginTop: '10px',
              }}
            >
              <span
                style={{
                  fontSize: '30px',
                  fontWeight: 800,
                  color: 'var(--text-heading)',
                  lineHeight: 1.1,
                }}
              >
                {card.value}
              </span>
              <span
                style={{
                  fontSize: '11.5px',
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: '999px',
                  backgroundColor: card.pillBg,
                  color: card.pillColor,
                  whiteSpace: 'nowrap',
                }}
              >
                {card.pillText}
              </span>
            </div>

            <div
              style={{
                marginTop: '14px',
                paddingTop: '10px',
                borderTop: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                fontSize: '12px',
              }}
            >
              <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>{card.footerLeft}</span>
              <span style={{ color: 'var(--text-heading)', fontWeight: 700 }}>{card.footerRight}</span>
            </div>
          </div>
        ))}
      </div>

      {/* ─── MY REMINDERS & LAB DOCTOR PROXY FOLLOW-UPS ─── */}
      <MyRemindersWidget moduleKey="LAB" showProxyTab />

      {/* ─── 3. PRIORITY TASKS & ALERTS (LATEST 3 CARDS PER TAB) ────────── */}
      <div
        style={{
          borderRadius: '16px',
          padding: '20px 22px',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        {/* Card Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
            marginBottom: '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '11px',
                backgroundColor: 'rgba(139, 92, 246, 0.1)',
                color: '#7c3aed',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Wrench size={19} />
            </div>
            <div>
              <h2
                style={{
                  margin: 0,
                  fontSize: '17px',
                  fontWeight: 800,
                  color: 'var(--text-heading)',
                  lineHeight: 1.25,
                }}
              >
                {t('dashboard.labAdmin.priorityTasksTitle', 'Priority Tasks & Alerts')}
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: 'var(--text-muted)' }}>
                {t('dashboard.labAdmin.priorityTasksSubtitle', 'Technician pipeline & verification queues')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate(`/lab/tasks?tab=${activeQueueTab}`)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              minHeight: '38px',
              borderRadius: '10px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-surface)',
              color: '#2563eb',
              fontSize: '12.5px',
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <span>{t('dashboard.labAdmin.viewAllTasks', 'View All Tasks')}</span>
            <ArrowRight size={14} />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '4px',
            borderRadius: '12px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            marginBottom: '18px',
            maxWidth: '100%',
            overflowX: 'auto',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveQueueTab('production')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 14px',
              minHeight: '38px',
              borderRadius: '9px',
              border:
                activeQueueTab === 'production'
                  ? '1px solid var(--border-color)'
                  : '1px solid transparent',
              backgroundColor:
                activeQueueTab === 'production' ? 'var(--bg-card)' : 'transparent',
              color:
                activeQueueTab === 'production' ? '#2563eb' : 'var(--text-muted)',
              boxShadow: activeQueueTab === 'production' ? 'var(--shadow-sm)' : 'none',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <ClipboardList size={15} />
            <span>{t('dashboard.labAdmin.productionTasksTab', 'Production Tasks')}</span>
            <span
              style={{
                padding: '1px 7px',
                borderRadius: '6px',
                fontSize: '11.5px',
                fontWeight: 800,
                backgroundColor:
                  activeQueueTab === 'production'
                    ? 'rgba(37, 99, 235, 0.12)'
                    : 'rgba(148, 163, 184, 0.18)',
                color:
                  activeQueueTab === 'production' ? '#2563eb' : 'var(--text-muted)',
              }}
            >
              {myProductionTasks.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveQueueTab('verification')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 14px',
              minHeight: '38px',
              borderRadius: '9px',
              border:
                activeQueueTab === 'verification'
                  ? '1px solid var(--border-color)'
                  : '1px solid transparent',
              backgroundColor:
                activeQueueTab === 'verification' ? 'var(--bg-card)' : 'transparent',
              color:
                activeQueueTab === 'verification' ? '#7c3aed' : 'var(--text-muted)',
              boxShadow: activeQueueTab === 'verification' ? 'var(--shadow-sm)' : 'none',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <ShieldCheck size={15} />
            <span>{t('dashboard.labAdmin.verificationAlertsTab', 'Verification Alerts')}</span>
            <span
              style={{
                padding: '1px 7px',
                borderRadius: '6px',
                fontSize: '11.5px',
                fontWeight: 800,
                backgroundColor:
                  activeQueueTab === 'verification'
                    ? 'rgba(139, 92, 246, 0.12)'
                    : 'rgba(148, 163, 184, 0.18)',
                color:
                  activeQueueTab === 'verification' ? '#7c3aed' : 'var(--text-muted)',
              }}
            >
              {alerts.length}
            </span>
          </button>
        </div>

        {/* ─── TAB CONTENT: PRODUCTION TASKS (MAX 3 CARDS) ─── */}
        {activeQueueTab === 'production' && (
          <>
            {displayedProductionTasks.length === 0 ? (
              <div
                style={{
                  padding: '32px 16px',
                  textAlign: 'center',
                  borderRadius: '12px',
                  border: '1px dashed var(--border-color)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <Inbox size={30} style={{ color: 'var(--text-muted)', marginBottom: '8px' }} />
                <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)' }}>
                  {t('dashboard.labAdmin.noProductionTasks')}
                </div>
                <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {t('dashboard.labAdmin.noProductionTasksDesc')}
                </div>
              </div>
            ) : (
              <div className="lab-priority-cards-grid">
                {displayedProductionTasks.map((task: LabAdminProductionTaskItem) => {
                  const isBusy = actionLoadingProcessId === task.processId;
                  return (
                    <div
                      key={task.processId}
                      style={{
                        borderRadius: '14px',
                        padding: '16px 18px',
                        backgroundColor: 'var(--bg-card)',
                        border: '1px solid var(--border-color)',
                        boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      {/* Top badges */}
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
                              fontSize: '12px',
                              fontWeight: 800,
                              color: '#2563eb',
                              backgroundColor: 'rgba(37, 99, 235, 0.08)',
                              padding: '3px 9px',
                              borderRadius: '6px',
                              letterSpacing: '0.02em',
                            }}
                          >
                            {task.folioNumber}
                          </span>
                          {renderStatusPill(task.status)}
                        </div>

                        {(task.repetitionActive || task.reworkActive) && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '10.5px',
                              fontWeight: 800,
                              padding: '2px 7px',
                              borderRadius: '999px',
                              backgroundColor: task.repetitionActive
                                ? 'rgba(139, 92, 246, 0.12)'
                                : 'rgba(239, 68, 68, 0.12)',
                              color: task.repetitionActive ? '#7c3aed' : '#e11d48',
                            }}
                          >
                            {task.repetitionActive ? <Repeat size={10} /> : <AlertTriangle size={10} />}
                            <span>
                              {task.repetitionActive
                                ? t('repetition.activeBadge', 'Repetition Active')
                                : t('rework.activeBadge', 'Rework Active')}
                            </span>
                          </span>
                        )}
                      </div>

                      {/* Patient */}
                      <div
                        style={{
                          marginTop: '10px',
                          fontSize: '15.5px',
                          fontWeight: 800,
                          color: 'var(--text-heading)',
                          lineHeight: 1.3,
                        }}
                      >
                        {task.patient || '—'}
                      </div>

                      {/* Doctor */}
                      <div
                        style={{
                          marginTop: '4px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '12.5px',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <Stethoscope size={13} style={{ flexShrink: 0 }} />
                        <span>
                          {t('dashboard.labAdmin.doctor')}:{' '}
                          <strong style={{ color: 'var(--text-main)', fontWeight: 600 }}>
                            {task.doctorName || '—'}
                          </strong>
                        </span>
                      </div>

                      {/* Assigned Process Box */}
                      <div
                        style={{
                          marginTop: '12px',
                          padding: '10px 12px',
                          borderRadius: '10px',
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div
                          style={{
                            fontSize: '10.5px',
                            fontWeight: 800,
                            color: '#2563eb',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                          }}
                        >
                          {t('dashboard.labAdmin.assignedProcessLabel', 'Assigned Process')}:
                        </div>
                        <div
                          style={{
                            marginTop: '4px',
                            fontSize: '12.5px',
                            fontWeight: 600,
                            color: 'var(--text-heading)',
                            lineHeight: 1.4,
                          }}
                        >
                          {task.processName} (#{task.sequence})
                        </div>
                      </div>

                      {/* Action Footer */}
                      <div
                        className="lab-priority-card-actions"
                        style={{
                          marginTop: 'auto',
                          paddingTop: '14px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => setDetailModal({ workOrderId: task.workOrderId })}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              padding: '7px 10px',
                              minHeight: '36px',
                              borderRadius: '8px',
                              border: '1px solid var(--border-color)',
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--text-heading)',
                              fontSize: '12px',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <Eye size={13} />
                            <span>{t('dashboard.labAdmin.viewWO', 'View WO')}</span>
                          </button>

                          {task.doctorPhone && (
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenWhatsapp({
                                  folioNumber: task.folioNumber,
                                  patient: task.patient,
                                  doctorName: task.doctorName,
                                  doctorPhone: task.doctorPhone,
                                  boxNumber: task.boxNumber,
                                  processName: task.processName,
                                  qrToken: task.qrToken,
                                })
                              }
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '7px 10px',
                                minHeight: '36px',
                                borderRadius: '8px',
                                border: '1px solid rgba(16, 185, 129, 0.28)',
                                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                                color: '#059669',
                                fontSize: '12px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              <MessageCircle size={13} />
                              <span>{t('dashboard.labAdmin.whatsappBtn', 'WhatsApp')}</span>
                            </button>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          {task.status === 'NOT_STARTED' && (
                            <button
                              type="button"
                              disabled={!task.isReadyToStart || isBusy}
                              onClick={() => handleStartProductionProcess(task.workOrderId, task.processId)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '7px 13px',
                                minHeight: '36px',
                                borderRadius: '8px',
                                border: 'none',
                                backgroundColor: task.isReadyToStart ? '#2563eb' : 'rgba(148, 163, 184, 0.25)',
                                color: task.isReadyToStart ? '#ffffff' : 'var(--text-muted)',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                cursor: task.isReadyToStart && !isBusy ? 'pointer' : 'not-allowed',
                                opacity: isBusy ? 0.7 : 1,
                              }}
                            >
                              {task.isReadyToStart ? <Play size={13} /> : <Lock size={13} />}
                              <span>
                                {task.isReadyToStart
                                  ? t('dashboard.labAdmin.startProcess', 'Start Process')
                                  : t('dashboard.labAdmin.waitingPriorStep', 'Waiting Prior Step')}
                              </span>
                            </button>
                          )}

                          {task.status === 'IN_PROGRESS' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handlePauseProcess(task.workOrderId, task.processId)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '7px 11px',
                                  minHeight: '36px',
                                  borderRadius: '8px',
                                  border: '1px solid rgba(245, 158, 11, 0.3)',
                                  backgroundColor: 'rgba(245, 158, 11, 0.14)',
                                  color: '#b45309',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  cursor: isBusy ? 'wait' : 'pointer',
                                  opacity: isBusy ? 0.7 : 1,
                                }}
                              >
                                <Pause size={13} />
                                <span>{t('dashboard.labAdmin.pauseProcessBtn', 'Pause Process')}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleCompleteProductionProcess(task.workOrderId, task.processId)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '7px 12px',
                                  minHeight: '36px',
                                  borderRadius: '8px',
                                  border: 'none',
                                  backgroundColor: '#059669',
                                  color: '#ffffff',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  cursor: isBusy ? 'wait' : 'pointer',
                                  opacity: isBusy ? 0.7 : 1,
                                }}
                              >
                                <CheckCircle2 size={13} />
                                <span>{t('dashboard.labAdmin.endProcessBtn', 'End Process')}</span>
                              </button>
                            </>
                          )}

                          {task.status === 'PAUSED' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleResumeProcess(task.workOrderId, task.processId)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '7px 11px',
                                  minHeight: '36px',
                                  borderRadius: '8px',
                                  border: 'none',
                                  backgroundColor: '#2563eb',
                                  color: '#ffffff',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  cursor: isBusy ? 'wait' : 'pointer',
                                  opacity: isBusy ? 0.7 : 1,
                                }}
                              >
                                <Play size={13} />
                                <span>{t('dashboard.labAdmin.resumeProcessBtn', 'Resume Process')}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleCompleteProductionProcess(task.workOrderId, task.processId)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '7px 12px',
                                  minHeight: '36px',
                                  borderRadius: '8px',
                                  border: 'none',
                                  backgroundColor: '#059669',
                                  color: '#ffffff',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  cursor: isBusy ? 'wait' : 'pointer',
                                  opacity: isBusy ? 0.7 : 1,
                                }}
                              >
                                <CheckCircle2 size={13} />
                                <span>{t('dashboard.labAdmin.endProcessBtn', 'End Process')}</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ─── TAB CONTENT: VERIFICATION ALERTS (MAX 3 CARDS) ─── */}
        {activeQueueTab === 'verification' && (
          <>
            {displayedVerificationAlerts.length === 0 ? (
              <div
                style={{
                  padding: '32px 16px',
                  textAlign: 'center',
                  borderRadius: '12px',
                  border: '1px dashed var(--border-color)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <ShieldCheck size={30} style={{ color: 'var(--text-muted)', marginBottom: '8px' }} />
                <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)' }}>
                  {t('dashboard.labAdmin.noVerificationAlerts')}
                </div>
                <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {t('dashboard.labAdmin.noVerificationAlertsDesc')}
                </div>
              </div>
            ) : (
              <div className="lab-priority-cards-grid">
                {displayedVerificationAlerts.map((alertItem: LabAdminVerificationAlertItem) => {
                  const isBusy = actionLoadingProcessId === alertItem.processId;
                  const isExternal = alertItem.processType === 'EXTERNAL_VERIFICATION';
                  const isAutoStartedLocalExternal =
                    isExternal && alertItem.doctorType === 'LOCAL' && isDefaultAdmin;

                  return (
                    <div
                      key={alertItem.processId}
                      style={{
                        borderRadius: '14px',
                        padding: '16px 18px',
                        backgroundColor: 'var(--bg-card)',
                        border: '1px solid var(--border-color)',
                        boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      {/* Top badges */}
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
                              fontSize: '12px',
                              fontWeight: 800,
                              color: '#2563eb',
                              backgroundColor: 'rgba(37, 99, 235, 0.08)',
                              padding: '3px 9px',
                              borderRadius: '6px',
                            }}
                          >
                            {alertItem.folioNumber}
                          </span>
                          {renderStatusPill(alertItem.status)}
                        </div>

                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            backgroundColor: isExternal
                              ? 'rgba(245, 158, 11, 0.14)'
                              : 'rgba(139, 92, 246, 0.12)',
                            color: isExternal ? '#d97706' : '#7c3aed',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {isExternal
                            ? t('dashboard.labAdmin.externalVerification')
                            : t('dashboard.labAdmin.internalVerification')}
                        </span>
                      </div>

                      {/* Patient */}
                      <div
                        style={{
                          marginTop: '10px',
                          fontSize: '15.5px',
                          fontWeight: 800,
                          color: 'var(--text-heading)',
                          lineHeight: 1.3,
                        }}
                      >
                        {alertItem.patient || '—'}
                      </div>

                      {/* Doctor */}
                      <div
                        style={{
                          marginTop: '4px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '12.5px',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <Stethoscope size={13} style={{ flexShrink: 0 }} />
                        <span>
                          {t('dashboard.labAdmin.doctor')}:{' '}
                          <strong style={{ color: 'var(--text-main)', fontWeight: 600 }}>
                            {alertItem.doctorName || '—'}
                          </strong>
                        </span>
                      </div>

                      {/* Verification Stage Box */}
                      <div
                        style={{
                          marginTop: '12px',
                          padding: '10px 12px',
                          borderRadius: '10px',
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div
                          style={{
                            fontSize: '10.5px',
                            fontWeight: 800,
                            color: '#7c3aed',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                          }}
                        >
                          {t('dashboard.labAdmin.verificationStageLabel', 'Verification Stage')}:
                        </div>
                        <div
                          style={{
                            marginTop: '4px',
                            fontSize: '12.5px',
                            fontWeight: 600,
                            color: 'var(--text-heading)',
                            lineHeight: 1.4,
                          }}
                        >
                          {alertItem.processName}
                          {alertItem.sequence ? ` (#${alertItem.sequence})` : ''}
                          {alertItem.boxNumber ? ` • #${alertItem.boxNumber}` : ''}
                        </div>
                        {isAutoStartedLocalExternal && (
                          <div style={{ marginTop: '4px', fontSize: '11px', color: '#059669', fontWeight: 600 }}>
                            {t('dashboard.labAdmin.autoStartedNotice')}
                          </div>
                        )}
                      </div>

                      {/* Action Footer */}
                      <div
                        className="lab-priority-card-actions"
                        style={{
                          marginTop: 'auto',
                          paddingTop: '14px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => setDetailModal({ workOrderId: alertItem.workOrderId })}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              padding: '7px 10px',
                              minHeight: '36px',
                              borderRadius: '8px',
                              border: '1px solid var(--border-color)',
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--text-heading)',
                              fontSize: '12px',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <Eye size={13} />
                            <span>{t('dashboard.labAdmin.viewWO', 'View WO')}</span>
                          </button>

                          {alertItem.doctorPhone && (
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenWhatsapp({
                                  folioNumber: alertItem.folioNumber,
                                  patient: alertItem.patient,
                                  doctorName: alertItem.doctorName,
                                  doctorPhone: alertItem.doctorPhone,
                                  boxNumber: alertItem.boxNumber,
                                  processName: alertItem.processName,
                                  qrToken: alertItem.qrToken,
                                })
                              }
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                padding: '7px 10px',
                                minHeight: '36px',
                                borderRadius: '8px',
                                border: '1px solid rgba(16, 185, 129, 0.28)',
                                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                                color: '#059669',
                                fontSize: '12px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              <MessageCircle size={13} />
                              <span>{t('dashboard.labAdmin.whatsappBtn', 'WhatsApp')}</span>
                            </button>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          {alertItem.status === 'NOT_STARTED' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleStartVerification(alertItem.workOrderId, alertItem.processId)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '7px 13px',
                                minHeight: '36px',
                                borderRadius: '8px',
                                border: 'none',
                                backgroundColor: '#7c3aed',
                                color: '#ffffff',
                                fontSize: '12.5px',
                                fontWeight: 700,
                                cursor: isBusy ? 'wait' : 'pointer',
                                opacity: isBusy ? 0.7 : 1,
                              }}
                            >
                              <Play size={13} />
                              <span>{t('dashboard.labAdmin.startVerification', 'Start Verification')}</span>
                            </button>
                          )}

                          {alertItem.status === 'IN_PROGRESS' && (
                            <>
                              {!isAutoStartedLocalExternal && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handlePauseProcess(alertItem.workOrderId, alertItem.processId)}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    padding: '7px 11px',
                                    minHeight: '36px',
                                    borderRadius: '8px',
                                    border: '1px solid rgba(245, 158, 11, 0.3)',
                                    backgroundColor: 'rgba(245, 158, 11, 0.14)',
                                    color: '#b45309',
                                    fontSize: '12px',
                                    fontWeight: 700,
                                    cursor: isBusy ? 'wait' : 'pointer',
                                    opacity: isBusy ? 0.7 : 1,
                                  }}
                                >
                                  <Pause size={13} />
                                  <span>{t('dashboard.labAdmin.pauseProcessBtn', 'Pause Process')}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleOpenVerifyModal(alertItem)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '7px 12px',
                                  minHeight: '36px',
                                  borderRadius: '8px',
                                  border: 'none',
                                  backgroundColor: '#059669',
                                  color: '#ffffff',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  cursor: isBusy ? 'wait' : 'pointer',
                                  opacity: isBusy ? 0.7 : 1,
                                }}
                              >
                                <CheckCircle2 size={13} />
                                <span>{t('dashboard.labAdmin.endProcessBtn', 'End Process')}</span>
                              </button>
                            </>
                          )}

                          {alertItem.status === 'PAUSED' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleResumeProcess(alertItem.workOrderId, alertItem.processId)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '7px 11px',
                                  minHeight: '36px',
                                  borderRadius: '8px',
                                  border: 'none',
                                  backgroundColor: '#2563eb',
                                  color: '#ffffff',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  cursor: isBusy ? 'wait' : 'pointer',
                                  opacity: isBusy ? 0.7 : 1,
                                }}
                              >
                                <Play size={13} />
                                <span>{t('dashboard.labAdmin.resumeProcessBtn', 'Resume Process')}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleOpenVerifyModal(alertItem)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '7px 12px',
                                  minHeight: '36px',
                                  borderRadius: '8px',
                                  border: 'none',
                                  backgroundColor: '#059669',
                                  color: '#ffffff',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  cursor: isBusy ? 'wait' : 'pointer',
                                  opacity: isBusy ? 0.7 : 1,
                                }}
                              >
                                <CheckCircle2 size={13} />
                                <span>{t('dashboard.labAdmin.endProcessBtn', 'End Process')}</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* ─── 4. BOTTOM 2-COLUMN ANALYTICS & TRACKING SPLIT ──────────────── */}
      <div className="grid-split-2">
        {/* LEFT CARD: Technician Activity & Involvement */}
        <div
          style={{
            borderRadius: '16px',
            padding: '20px 22px',
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            boxShadow: 'var(--shadow-sm)',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(14, 165, 233, 0.12)',
                  color: '#0284c7',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Wrench size={16} />
              </div>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-heading)' }}>
                {t('dashboard.labAdmin.technicianActivityTitle', 'Technician Activity & Involvement')}
              </h2>
            </div>

            <span
              style={{
                fontSize: '11.5px',
                fontWeight: 700,
                padding: '4px 10px',
                borderRadius: '999px',
                backgroundColor: 'rgba(14, 165, 233, 0.1)',
                color: '#0284c7',
                whiteSpace: 'nowrap',
              }}
            >
              {t('dashboard.labAdmin.realtimeMonitoring', 'Real-time Active Monitoring')}
            </span>
          </div>

          {technicianActivity.length === 0 ? (
            <div
              style={{
                padding: '28px 16px',
                textAlign: 'center',
                borderRadius: '12px',
                border: '1px dashed var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-muted)',
                fontSize: '13px',
              }}
            >
              {t('dashboard.labAdmin.noTechniciansFound', 'No active technicians found in this branch.')}
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="lab-tech-activity-desktop" style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr
                      style={{
                        borderBottom: '1px solid var(--border-color)',
                        textAlign: 'left',
                      }}
                    >
                      <th
                        style={{
                          padding: '10px 8px',
                          fontSize: '11px',
                          fontWeight: 800,
                          color: 'var(--text-muted)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                        }}
                      >
                        {t('dashboard.labAdmin.colTechnician', 'Technician')}
                      </th>
                      <th
                        style={{
                          padding: '10px 8px',
                          fontSize: '11px',
                          fontWeight: 800,
                          color: 'var(--text-muted)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          textAlign: 'center',
                        }}
                      >
                        {t('dashboard.labAdmin.colCompleted', 'Completed')}
                      </th>
                      <th
                        style={{
                          padding: '10px 8px',
                          fontSize: '11px',
                          fontWeight: 800,
                          color: 'var(--text-muted)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          textAlign: 'center',
                        }}
                      >
                        {t('dashboard.labAdmin.colReworks', 'Reworks')}
                      </th>
                      <th
                        style={{
                          padding: '10px 8px',
                          fontSize: '11px',
                          fontWeight: 800,
                          color: 'var(--text-muted)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          textAlign: 'center',
                        }}
                      >
                        {t('dashboard.labAdmin.colRepetitions', 'Repetitions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedTechRows.map((row) => (
                      <tr
                        key={row.technicianId}
                        onClick={() => setSelectedTechnicianId(row.technicianId)}
                        style={{
                          borderBottom: '1px solid var(--border-subtle)',
                          cursor: 'pointer',
                          transition: 'background-color 0.15s ease',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = 'var(--bg-surface)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = 'transparent';
                        }}
                      >
                        <td style={{ padding: '13px 8px', fontWeight: 700, color: 'var(--text-heading)' }}>
                          <Tooltip
                            content={t(
                              'dashboard.labAdmin.viewTechnicianActivityTooltip',
                              'Click to view technician orders & repetition details',
                            )}
                          >
                            <span>{row.name}</span>
                          </Tooltip>
                        </td>
                        <td style={{ padding: '13px 8px', textAlign: 'center', fontWeight: 700, color: 'var(--text-heading)' }}>
                          {row.allTimeCompleted}
                        </td>
                        <td style={{ padding: '13px 8px', textAlign: 'center' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minWidth: '28px',
                              padding: '3px 9px',
                              borderRadius: '999px',
                              fontSize: '12px',
                              fontWeight: 700,
                              backgroundColor:
                                row.reworksCount > 0 ? 'rgba(239, 68, 68, 0.12)' : 'var(--bg-surface)',
                              color: row.reworksCount > 0 ? '#e11d48' : 'var(--text-muted)',
                            }}
                          >
                            {row.reworksCount}
                          </span>
                        </td>
                        <td style={{ padding: '13px 8px', textAlign: 'center' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              minWidth: '28px',
                              padding: '3px 9px',
                              borderRadius: '999px',
                              fontSize: '12px',
                              fontWeight: 700,
                              backgroundColor:
                                row.repetitionsCount > 0 ? 'rgba(139, 92, 246, 0.12)' : 'var(--bg-surface)',
                              color: row.repetitionsCount > 0 ? '#7c3aed' : 'var(--text-muted)',
                            }}
                          >
                            {row.repetitionsCount}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards (< 768px) */}
              <div className="lab-tech-activity-mobile">
                {paginatedTechRows.map((row) => (
                  <button
                    key={'mob-' + row.technicianId}
                    type="button"
                    onClick={() => setSelectedTechnicianId(row.technicianId)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      border: '1px solid var(--border-color)',
                      backgroundColor: 'var(--bg-surface)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-heading)' }}>
                      {row.name}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-main)' }}>
                        {t('dashboard.labAdmin.colCompleted', 'Completed')}: {row.allTimeCompleted}
                      </span>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: '999px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          backgroundColor: row.reworksCount > 0 ? 'rgba(239, 68, 68, 0.12)' : 'var(--bg-card)',
                          color: row.reworksCount > 0 ? '#e11d48' : 'var(--text-muted)',
                        }}
                      >
                        {t('dashboard.labAdmin.colReworks', 'Reworks')}: {row.reworksCount}
                      </span>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: '999px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          backgroundColor: row.repetitionsCount > 0 ? 'rgba(139, 92, 246, 0.12)' : 'var(--bg-card)',
                          color: row.repetitionsCount > 0 ? '#7c3aed' : 'var(--text-muted)',
                        }}
                      >
                        {t('dashboard.labAdmin.colRepetitions', 'Repetitions')}: {row.repetitionsCount}
                      </span>
                    </div>
                  </button>
                ))}
              </div>

              <Pagination
                currentPage={techPage}
                totalPages={techTotalPages}
                totalItems={technicianActivity.length}
                pageSize={techPageSize}
                pageSizeOptions={[10, 25, 50, 100]}
                onPageChange={(p) => setTechPage(p)}
                onPageSizeChange={(sz) => {
                  setTechPageSize(sz);
                  setTechPage(1);
                }}
              />
            </>
          )}
        </div>

        {/* RIGHT CARD: Repetition Work Orders (WO) */}
        <div
          style={{
            borderRadius: '16px',
            padding: '20px 22px',
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            boxShadow: 'var(--shadow-sm)',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(239, 68, 68, 0.12)',
                  color: '#e11d48',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <History size={16} />
              </div>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: 'var(--text-heading)' }}>
                {t('dashboard.labAdmin.repetitionWorkOrdersTitle', 'Repetition Work Orders (WO)')}
              </h2>
              <span
                style={{
                  padding: '2px 9px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  fontWeight: 800,
                  backgroundColor: 'rgba(239, 68, 68, 0.12)',
                  color: '#e11d48',
                }}
              >
                {repetitionWorkOrders.length}
              </span>
            </div>
          </div>

          {repetitionWorkOrders.length === 0 ? (
            <div
              style={{
                padding: '28px 16px',
                textAlign: 'center',
                borderRadius: '12px',
                border: '1px dashed var(--border-color)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <Repeat size={28} style={{ color: 'var(--text-muted)', marginBottom: '6px' }} />
              <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--text-heading)' }}>
                {t('dashboard.labAdmin.noActiveRepetitions', 'No active repetition work orders.')}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                {t(
                  'dashboard.labAdmin.noActiveRepetitionsDesc',
                  'Work orders flagged for repetition will appear here for real-time tracking.',
                )}
              </div>
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {paginatedRepOrders.map((rep) => (
                  <div
                    key={rep.id}
                    style={{
                      borderRadius: '12px',
                      padding: '14px 16px',
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    {/* Header row */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontSize: '12.5px',
                            fontWeight: 800,
                            color: '#e11d48',
                          }}
                        >
                          {rep.folioNumber}
                        </span>
                        <span
                          style={{
                            fontSize: '14px',
                            fontWeight: 800,
                            color: 'var(--text-heading)',
                          }}
                        >
                          {rep.patient || '—'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontSize: '11.5px',
                            fontWeight: 700,
                            padding: '3px 9px',
                            borderRadius: '999px',
                            backgroundColor: 'rgba(139, 92, 246, 0.12)',
                            color: '#7c3aed',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {t('dashboard.labAdmin.repetitionCycleBadge', {
                            count: rep.cycleNumber,
                            defaultValue: `Repetition #${rep.cycleNumber}`,
                          })}
                        </span>
                        {rep.repetitionScope === 'TECHNICIAN_STEP' && (
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '999px',
                              backgroundColor: 'rgba(14, 165, 233, 0.12)',
                              color: '#0284c7',
                            }}
                          >
                            {t('repetition.scopeLabels.TECHNICIAN_STEP', 'Tech Step')}
                          </span>
                        )}
                        <Tooltip content={t('dashboard.labAdmin.viewWO', 'View WO')}>
                          <button
                            type="button"
                            onClick={() =>
                              setDetailModal({ workOrderId: rep.workOrderId, initialTab: 'reworks' })
                            }
                            aria-label={t('dashboard.labAdmin.viewWO', 'View WO')}
                            style={{
                              width: '32px',
                              height: '32px',
                              borderRadius: '8px',
                              border: '1px solid var(--border-color)',
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--text-main)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                            }}
                          >
                            <Eye size={14} />
                          </button>
                        </Tooltip>
                      </div>
                    </div>

                    {/* Metadata row */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                        fontSize: '12px',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span>
                        {t('dashboard.labAdmin.triggeredBy', 'Triggered By')}:{' '}
                        <strong style={{ color: 'var(--text-heading)' }}>
                          {rep.triggeredByName || '—'}
                        </strong>
                      </span>
                      <span>
                        {t('dashboard.labAdmin.triggeredAt', 'Triggered At')}:{' '}
                        <strong style={{ color: 'var(--text-heading)' }}>
                          {rep.triggeredAt ? formatDateTime(rep.triggeredAt) : '—'}
                        </strong>
                      </span>
                    </div>

                    {rep.responsibleTechnicianName && (
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {t('dashboard.labAdmin.responsibleTechLabel', 'Technician')}:{' '}
                        <strong style={{ color: '#6d28d9' }}>{rep.responsibleTechnicianName}</strong>
                      </div>
                    )}

                    {/* Stage + Reset Steps Callout Box */}
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '12px',
                        color: 'var(--text-main)',
                        lineHeight: 1.5,
                      }}
                    >
                      <strong>{t('dashboard.labAdmin.stageLabel', 'Stage')}:</strong>{' '}
                      {rep.triggeringStage} •{' '}
                      <strong>{t('dashboard.labAdmin.resetStepsLabel', 'Reset Steps')}:</strong>{' '}
                      {rep.resetSteps?.length
                        ? rep.resetSteps.map((s) => s.processName).join(', ')
                        : rep.step1ProcessName || '—'}
                    </div>
                  </div>
                ))}
              </div>

              <Pagination
                currentPage={repPage}
                totalPages={repTotalPages}
                totalItems={repetitionWorkOrders.length}
                pageSize={repPageSize}
                pageSizeOptions={[10, 25, 50, 100]}
                onPageChange={(p) => setRepPage(p)}
                onPageSizeChange={(sz) => {
                  setRepPageSize(sz);
                  setRepPage(1);
                }}
              />
            </>
          )}
        </div>
      </div>

      {/* ─── MODALS ─────────────────────────────────────────────────────── */}
      {verifyModal?.open && (
        <VerifyWorkOrderModal
          isOpen={verifyModal.open}
          onClose={() => setVerifyModal(null)}
          workOrderId={verifyModal.workOrderId}
          folioNumber={verifyModal.folioNumber}
          patient={verifyModal.patient}
          processId={verifyModal.processId}
          processName={verifyModal.processName}
          processType={verifyModal.processType}
          doctorName={verifyModal.doctorName}
          doctorType={verifyModal.doctorType}
          onComplete={() => {
            setVerifyModal(null);
            fetchDashboard(true);
          }}
        />
      )}

      <SendWhatsappModal
        isOpen={Boolean(whatsappTarget)}
        onClose={() => setWhatsappTarget(null)}
        target={whatsappTarget}
      />

      <TechnicianActivityModal
        isOpen={Boolean(selectedTechnicianId)}
        onClose={() => setSelectedTechnicianId(null)}
        technicianId={selectedTechnicianId}
        onViewWorkOrder={(woId) => {
          setSelectedTechnicianId(null);
          setDetailModal({ workOrderId: woId });
        }}
        onInitiateRepetition={(woId, techId) => {
          setSelectedTechnicianId(null);
          setRepetitionModal({ workOrderId: woId, technicianId: techId, scope: 'TECHNICIAN_STEP' });
        }}
      />

      <InitiateRepetitionModal
        isOpen={Boolean(repetitionModal)}
        onClose={() => setRepetitionModal(null)}
        workOrderId={repetitionModal?.workOrderId || null}
        initialTechnicianId={repetitionModal?.technicianId || null}
        initialScope={repetitionModal?.scope || 'WORK_ORDER'}
        onSuccess={() => {
          setRepetitionModal(null);
          fetchDashboard(true);
        }}
      />

      {detailModal && (
        <ViewWorkOrderModal
          workOrderId={detailModal.workOrderId}
          initialTab={detailModal.initialTab}
          isOpen={Boolean(detailModal)}
          onClose={() => setDetailModal(null)}
          onOrderUpdated={() => fetchDashboard(true)}
          onNavigateToEdit={(wo) => {
            setDetailModal(null);
            setOrderToEdit(wo);
          }}
        />
      )}

      {orderToEdit && (
        <EditWorkOrderModal
          workOrder={orderToEdit}
          isOpen={Boolean(orderToEdit)}
          onClose={() => setOrderToEdit(null)}
          onSuccess={() => {
            setOrderToEdit(null);
            fetchDashboard(true);
          }}
        />
      )}
    </div>
  );
};
