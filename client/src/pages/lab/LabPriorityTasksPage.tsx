import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ClipboardList,
  ShieldCheck,
  Stethoscope,
  Play,
  Pause,
  Lock,
  Eye,
  MessageCircle,
  CheckCircle2,
  RefreshCw,
  Search,
  X,
  Inbox,
  Wrench,
  Calendar,
  Clock,
  Repeat,
  AlertTriangle,
  Box,
} from 'lucide-react';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { formatDate } from '../../core/utils/dateUtils';
import {
  workOrderService,
  LabAdminDashboardData,
  LabAdminProductionTaskItem,
  LabAdminVerificationAlertItem,
  WorkOrderListItem,
} from '../../services/workOrderService';
import {
  VerifyWorkOrderModal,
  ViewWorkOrderModal,
  EditWorkOrderModal,
  SendWhatsappModal,
  WhatsappTargetData,
} from '../../components/lab';
import { Tooltip } from '../../components/common/Tooltip';
import { Pagination } from '../../components/common/Pagination';

type ProductionCategory =
  | 'ALL'
  | 'IN_PROGRESS'
  | 'PAUSED'
  | 'READY'
  | 'WAITING'
  | 'REWORK_REP';

type VerificationCategory =
  | 'ALL'
  | 'INTERNAL'
  | 'EXTERNAL'
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'PAUSED';

function formatActiveDuration(seconds?: number): string {
  const total = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export const LabPriorityTasksPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { toast } = useToast();
  const { socket } = useNotifications();

  const initialTab =
    searchParams.get('tab') === 'verification' ? 'verification' : 'production';

  const [activeTab, setActiveTab] = useState<'production' | 'verification'>(initialTab);
  const [prodCategory, setProdCategory] = useState<ProductionCategory>('ALL');
  const [verifCategory, setVerifCategory] = useState<VerificationCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [data, setData] = useState<LabAdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoadingProcessId, setActionLoadingProcessId] = useState<string | null>(null);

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
  const [detailWOId, setDetailWOId] = useState<string | null>(null);
  const [orderToEdit, setOrderToEdit] = useState<WorkOrderListItem | null>(null);

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab === 'verification' || paramTab === 'production') {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  const handleTabSwitch = (nextTab: 'production' | 'verification') => {
    setActiveTab(nextTab);
    setPage(1);
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  const fetchTasks = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const result = await workOrderService.getLabAdminDashboard();
        setData(result);
      } catch (err: any) {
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
    fetchTasks();
    const interval = setInterval(() => fetchTasks(true), 30_000);
    return () => clearInterval(interval);
  }, [fetchTasks]);

  useEffect(() => {
    if (!socket) return;
    const onSync = () => fetchTasks(true);
    socket.on('work_order:updated', onSync);
    socket.on('work_order:created', onSync);
    socket.on('work_order:process_updated', onSync);
    return () => {
      socket.off('work_order:updated', onSync);
      socket.off('work_order:created', onSync);
      socket.off('work_order:process_updated', onSync);
    };
  }, [socket, fetchTasks]);

  const productionTasks = data?.myProductionTasks || [];
  const verificationAlerts = data?.pendingVerificationAlerts || [];
  const isDefaultAdmin = data?.isDefaultAdmin ?? true;
  const branchLabel =
    data?.branch?.code ||
    data?.branch?.name ||
    user?.availableBranches?.find((b) => b.id === user?.activeBranchId)?.code ||
    user?.availableBranches?.find((b) => b.id === user?.activeBranchId)?.name ||
    'LAB';

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // Category counts for Production
  const prodCounts = useMemo(
    () => ({
      ALL: productionTasks.length,
      IN_PROGRESS: productionTasks.filter((p) => p.status === 'IN_PROGRESS').length,
      PAUSED: productionTasks.filter((p) => p.status === 'PAUSED').length,
      READY: productionTasks.filter((p) => p.status === 'NOT_STARTED' && p.isReadyToStart).length,
      WAITING: productionTasks.filter((p) => p.status === 'NOT_STARTED' && !p.isReadyToStart).length,
      REWORK_REP: productionTasks.filter((p) => Boolean(p.reworkActive || p.repetitionActive)).length,
    }),
    [productionTasks],
  );

  // Category counts for Verification
  const verifCounts = useMemo(
    () => ({
      ALL: verificationAlerts.length,
      INTERNAL: verificationAlerts.filter((v) => v.processType === 'INTERNAL_VERIFICATION').length,
      EXTERNAL: verificationAlerts.filter((v) => v.processType === 'EXTERNAL_VERIFICATION').length,
      NOT_STARTED: verificationAlerts.filter((v) => v.status === 'NOT_STARTED').length,
      IN_PROGRESS: verificationAlerts.filter((v) => v.status === 'IN_PROGRESS').length,
      PAUSED: verificationAlerts.filter((v) => v.status === 'PAUSED').length,
    }),
    [verificationAlerts],
  );

  const filteredProductionTasks = useMemo(() => {
    return productionTasks.filter((task) => {
      if (prodCategory === 'IN_PROGRESS' && task.status !== 'IN_PROGRESS') return false;
      if (prodCategory === 'PAUSED' && task.status !== 'PAUSED') return false;
      if (prodCategory === 'READY' && !(task.status === 'NOT_STARTED' && task.isReadyToStart)) {
        return false;
      }
      if (prodCategory === 'WAITING' && !(task.status === 'NOT_STARTED' && !task.isReadyToStart)) {
        return false;
      }
      if (prodCategory === 'REWORK_REP' && !(task.reworkActive || task.repetitionActive)) {
        return false;
      }

      if (!normalizedQuery) return true;
      return Boolean(
        task.folioNumber?.toLowerCase().includes(normalizedQuery) ||
          task.patient?.toLowerCase().includes(normalizedQuery) ||
          task.doctorName?.toLowerCase().includes(normalizedQuery) ||
          task.boxNumber?.toLowerCase().includes(normalizedQuery) ||
          task.processName?.toLowerCase().includes(normalizedQuery) ||
          task.prosthesisName?.toLowerCase().includes(normalizedQuery),
      );
    });
  }, [productionTasks, prodCategory, normalizedQuery]);

  const filteredVerificationAlerts = useMemo(() => {
    return verificationAlerts.filter((item) => {
      if (verifCategory === 'INTERNAL' && item.processType !== 'INTERNAL_VERIFICATION') return false;
      if (verifCategory === 'EXTERNAL' && item.processType !== 'EXTERNAL_VERIFICATION') return false;
      if (verifCategory === 'NOT_STARTED' && item.status !== 'NOT_STARTED') return false;
      if (verifCategory === 'IN_PROGRESS' && item.status !== 'IN_PROGRESS') return false;
      if (verifCategory === 'PAUSED' && item.status !== 'PAUSED') return false;

      if (!normalizedQuery) return true;
      return Boolean(
        item.folioNumber?.toLowerCase().includes(normalizedQuery) ||
          item.patient?.toLowerCase().includes(normalizedQuery) ||
          item.doctorName?.toLowerCase().includes(normalizedQuery) ||
          item.boxNumber?.toLowerCase().includes(normalizedQuery) ||
          item.processName?.toLowerCase().includes(normalizedQuery) ||
          item.prosthesisName?.toLowerCase().includes(normalizedQuery),
      );
    });
  }, [verificationAlerts, verifCategory, normalizedQuery]);

  const totalItems =
    activeTab === 'production'
      ? filteredProductionTasks.length
      : filteredVerificationAlerts.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginatedProduction = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredProductionTasks.slice(start, start + pageSize);
  }, [filteredProductionTasks, page, pageSize]);

  const paginatedVerifications = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredVerificationAlerts.slice(start, start + pageSize);
  }, [filteredVerificationAlerts, page, pageSize]);

  const handleStartVerification = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.startProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.verificationStarted'));
      fetchTasks(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handleStartProduction = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.startProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.processStarted'));
      fetchTasks(true);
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
      toast.success(t('dashboard.labAdmin.processPaused'));
      fetchTasks(true);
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
      toast.success(t('dashboard.labAdmin.processResumed'));
      fetchTasks(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const handleCompleteProduction = async (workOrderId: string, processId: string) => {
    setActionLoadingProcessId(processId);
    try {
      await workOrderService.completeProcess(workOrderId, processId);
      toast.success(t('dashboard.labAdmin.processCompleted'));
      fetchTasks(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || t('dashboard.labAdmin.actionFailed'));
    } finally {
      setActionLoadingProcessId(null);
    }
  };

  const renderStatusPill = (status: string) => {
    const isInProgress = status === 'IN_PROGRESS';
    const isPaused = status === 'PAUSED';
    const dotColor = isInProgress ? '#0284c7' : isPaused ? '#d97706' : '#94a3b8';
    const bg = isInProgress
      ? 'rgba(14, 165, 233, 0.12)'
      : isPaused
        ? 'rgba(245, 158, 11, 0.14)'
        : 'rgba(148, 163, 184, 0.14)';
    const color = isInProgress ? '#0284c7' : isPaused ? '#b45309' : 'var(--text-muted)';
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
          }}
        />
        <span>{label}</span>
      </span>
    );
  };

  const renderEmptyOrClear = () => (
    <div
      style={{
        padding: '44px 16px',
        textAlign: 'center',
        borderRadius: '14px',
        border: '1px dashed var(--border-color)',
        backgroundColor: 'var(--bg-card)',
      }}
    >
      <Inbox size={34} style={{ color: 'var(--text-muted)', marginBottom: '10px' }} />
      <div style={{ fontSize: '15px', fontWeight: 800, color: 'var(--text-heading)' }}>
        {t('priorityTasksPage.noMatchingTasks', 'No tasks match your filters')}
      </div>
      <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px' }}>
        {t('priorityTasksPage.noMatchingTasksDesc', 'Try adjusting your category filter or search query.')}
      </div>
      {(searchQuery || prodCategory !== 'ALL' || verifCategory !== 'ALL') && (
        <button
          type="button"
          onClick={() => {
            setSearchQuery('');
            setProdCategory('ALL');
            setVerifCategory('ALL');
            setPage(1);
          }}
          className="btn btn-secondary"
          style={{ marginTop: '14px', minHeight: '40px', fontWeight: 700 }}
        >
          {t('priorityTasksPage.clearFilters', 'Clear Filters')}
        </button>
      )}
    </div>
  );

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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* ─── 1. PAGE HEADER CARD ────────────────────────────────────────── */}
      <div
        className="lab-dashboard-header-card"
        style={{
          borderRadius: '16px',
          padding: '20px 24px',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '14px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: '1 1 280px' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              backgroundColor: 'rgba(139, 92, 246, 0.1)',
              color: '#7c3aed',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Wrench size={20} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <h1
                className="text-lg sm:text-xl md:text-2xl"
                style={{
                  margin: 0,
                  fontWeight: 800,
                  color: 'var(--text-heading)',
                  lineHeight: 1.25,
                }}
              >
                {t('priorityTasksPage.title', 'Priority Tasks & Alerts')}
              </h1>
              <span
                style={{
                  padding: '3px 10px',
                  borderRadius: '999px',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  backgroundColor: 'rgba(14, 165, 233, 0.12)',
                  color: '#0284c7',
                }}
              >
                {branchLabel}
              </span>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
              {t(
                'priorityTasksPage.subtitle',
                'Complete branch queue for assigned production steps and verification alerts',
              )}
            </p>
          </div>
        </div>

        <div
          className="lab-dashboard-header-actions"
          style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}
        >
          <button
            type="button"
            onClick={() => navigate('/')}
            className="btn btn-secondary"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              minHeight: '40px',
              padding: '8px 14px',
              borderRadius: '10px',
              fontSize: '13px',
              fontWeight: 700,
            }}
          >
            <ArrowLeft size={15} />
            <span>{t('priorityTasksPage.backToDashboard', 'Back to Dashboard')}</span>
          </button>

          <Tooltip content={t('common.refresh', 'Refresh')}>
            <button
              type="button"
              onClick={() => fetchTasks(true)}
              disabled={refreshing}
              className="lab-dashboard-refresh-btn"
              aria-label={t('common.refresh', 'Refresh')}
              style={{
                width: '40px',
                height: '40px',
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
                size={15}
                style={{ animation: refreshing ? 'spin 0.9s linear infinite' : undefined }}
              />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* ─── 2. TABS, CATEGORY PILLS & SEARCH BAR ───────────────────────── */}
      <div
        style={{
          borderRadius: '16px',
          padding: '16px 20px',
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
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          {/* Main Segmented Tabs */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px',
              borderRadius: '12px',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              maxWidth: '100%',
              overflowX: 'auto',
            }}
          >
            <button
              type="button"
              onClick={() => handleTabSwitch('production')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 14px',
                minHeight: '38px',
                borderRadius: '9px',
                border:
                  activeTab === 'production'
                    ? '1px solid var(--border-color)'
                    : '1px solid transparent',
                backgroundColor:
                  activeTab === 'production' ? 'var(--bg-card)' : 'transparent',
                color: activeTab === 'production' ? '#2563eb' : 'var(--text-muted)',
                boxShadow: activeTab === 'production' ? 'var(--shadow-sm)' : 'none',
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
                    activeTab === 'production'
                      ? 'rgba(37, 99, 235, 0.12)'
                      : 'rgba(148, 163, 184, 0.18)',
                  color: activeTab === 'production' ? '#2563eb' : 'var(--text-muted)',
                }}
              >
                {productionTasks.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleTabSwitch('verification')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 14px',
                minHeight: '38px',
                borderRadius: '9px',
                border:
                  activeTab === 'verification'
                    ? '1px solid var(--border-color)'
                    : '1px solid transparent',
                backgroundColor:
                  activeTab === 'verification' ? 'var(--bg-card)' : 'transparent',
                color: activeTab === 'verification' ? '#7c3aed' : 'var(--text-muted)',
                boxShadow: activeTab === 'verification' ? 'var(--shadow-sm)' : 'none',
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
                    activeTab === 'verification'
                      ? 'rgba(139, 92, 246, 0.12)'
                      : 'rgba(148, 163, 184, 0.18)',
                  color: activeTab === 'verification' ? '#7c3aed' : 'var(--text-muted)',
                }}
              >
                {verificationAlerts.length}
              </span>
            </button>
          </div>

          {/* Search Bar */}
          <div
            className="filter-search-fluid"
            style={{
              position: 'relative',
              flex: '1 1 260px',
              maxWidth: '400px',
              minWidth: '200px',
            }}
          >
            <Search
              size={15}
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
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder={t(
                'priorityTasksPage.searchPlaceholder',
                'Search by folio, patient, doctor, box #, or process...',
              )}
              className="form-input"
              style={{
                width: '100%',
                minHeight: '40px',
                paddingLeft: '36px',
                paddingRight: searchQuery ? '34px' : '12px',
                fontSize: '13px',
                borderRadius: '10px',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPage(1);
                }}
                aria-label={t('dashboard.labAdmin.clearSearch', 'Clear search')}
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  width: '24px',
                  height: '24px',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: 'var(--text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {activeTab === 'production'
            ? (
                [
                  { id: 'ALL', label: t('priorityTasksPage.categories.all', 'All'), count: prodCounts.ALL },
                  { id: 'IN_PROGRESS', label: t('priorityTasksPage.categories.inProgress', 'In Progress'), count: prodCounts.IN_PROGRESS },
                  { id: 'PAUSED', label: t('priorityTasksPage.categories.paused', 'Paused'), count: prodCounts.PAUSED },
                  { id: 'READY', label: t('priorityTasksPage.categories.readyToStart', 'Ready to Start'), count: prodCounts.READY },
                  { id: 'WAITING', label: t('priorityTasksPage.categories.waitingPriorStep', 'Waiting Prior Step'), count: prodCounts.WAITING },
                  { id: 'REWORK_REP', label: t('priorityTasksPage.categories.reworkOrRepetition', 'Rework / Repetition'), count: prodCounts.REWORK_REP },
                ] as const
              ).map((cat) => {
                const isActive = prodCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setProdCategory(cat.id);
                      setPage(1);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '7px 12px',
                      minHeight: '36px',
                      borderRadius: '999px',
                      border: isActive ? '1px solid #2563eb' : '1px solid var(--border-color)',
                      backgroundColor: isActive ? 'rgba(37, 99, 235, 0.1)' : 'var(--bg-surface)',
                      color: isActive ? '#2563eb' : 'var(--text-main)',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <span>{cat.label}</span>
                    <span
                      style={{
                        padding: '1px 6px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: 800,
                        backgroundColor: isActive ? '#2563eb' : 'rgba(148, 163, 184, 0.2)',
                        color: isActive ? '#ffffff' : 'var(--text-muted)',
                      }}
                    >
                      {cat.count}
                    </span>
                  </button>
                );
              })
            : (
                [
                  { id: 'ALL', label: t('priorityTasksPage.categories.all', 'All'), count: verifCounts.ALL },
                  { id: 'INTERNAL', label: t('priorityTasksPage.categories.internalVerification', 'Internal Verification'), count: verifCounts.INTERNAL },
                  { id: 'EXTERNAL', label: t('priorityTasksPage.categories.externalVerification', 'External Verification'), count: verifCounts.EXTERNAL },
                  { id: 'NOT_STARTED', label: t('priorityTasksPage.categories.notStarted', 'Not Started'), count: verifCounts.NOT_STARTED },
                  { id: 'IN_PROGRESS', label: t('priorityTasksPage.categories.inProgress', 'In Progress'), count: verifCounts.IN_PROGRESS },
                  { id: 'PAUSED', label: t('priorityTasksPage.categories.paused', 'Paused'), count: verifCounts.PAUSED },
                ] as const
              ).map((cat) => {
                const isActive = verifCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setVerifCategory(cat.id);
                      setPage(1);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '7px 12px',
                      minHeight: '36px',
                      borderRadius: '999px',
                      border: isActive ? '1px solid #7c3aed' : '1px solid var(--border-color)',
                      backgroundColor: isActive ? 'rgba(139, 92, 246, 0.1)' : 'var(--bg-surface)',
                      color: isActive ? '#7c3aed' : 'var(--text-main)',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <span>{cat.label}</span>
                    <span
                      style={{
                        padding: '1px 6px',
                        borderRadius: '999px',
                        fontSize: '11px',
                        fontWeight: 800,
                        backgroundColor: isActive ? '#7c3aed' : 'rgba(148, 163, 184, 0.2)',
                        color: isActive ? '#ffffff' : 'var(--text-muted)',
                      }}
                    >
                      {cat.count}
                    </span>
                  </button>
                );
              })}
        </div>
      </div>

      {/* ─── 3. FULL CARDS LIST ─────────────────────────────────────────── */}
      {activeTab === 'production' && (
        <>
          {filteredProductionTasks.length === 0 ? (
            renderEmptyOrClear()
          ) : (
            <div className="lab-priority-cards-grid">
              {paginatedProduction.map((task: LabAdminProductionTaskItem) => {
                const isBusy = actionLoadingProcessId === task.processId;
                return (
                  <div
                    key={task.processId}
                    style={{
                      borderRadius: '14px',
                      padding: '16px 18px',
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-color)',
                      boxShadow: 'var(--shadow-sm)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    {/* Header */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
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
                            padding: '2px 8px',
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

                    {/* Patient & Doctor */}
                    <div>
                      <div style={{ fontSize: '15.5px', fontWeight: 800, color: 'var(--text-heading)' }}>
                        {task.patient || '—'}
                      </div>
                      <div
                        style={{
                          marginTop: '3px',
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
                    </div>

                    {/* Metadata Grid */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                        gap: '6px 10px',
                        padding: '8px 10px',
                        borderRadius: '10px',
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '11.5px',
                      }}
                    >
                      <div style={{ color: 'var(--text-muted)' }}>
                        <span>{t('priorityTasksPage.prosthesisLabel', 'Prosthesis')}: </span>
                        <strong style={{ color: 'var(--text-heading)' }}>
                          {task.prosthesisName || '—'}
                        </strong>
                      </div>
                      <div style={{ color: 'var(--text-muted)' }}>
                        <span>{t('priorityTasksPage.shadeLabel', 'Shade')}: </span>
                        <strong style={{ color: 'var(--text-heading)' }}>{task.color || '—'}</strong>
                      </div>
                      <div style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Calendar size={11} />
                        <span>
                          {t('priorityTasksPage.deliveryDateLabel', 'Delivery')}:{' '}
                          <strong style={{ color: 'var(--text-heading)' }}>
                            {task.deliveryDate ? formatDate(task.deliveryDate) : '—'}
                          </strong>
                        </span>
                      </div>
                      <div style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Clock size={11} />
                        <span>
                          {t('priorityTasksPage.activeTimeLabel', 'Active Time')}:{' '}
                          <strong style={{ color: 'var(--text-heading)' }}>
                            {formatActiveDuration(task.totalActiveDuration)}
                          </strong>
                        </span>
                      </div>
                      {task.boxNumber && (
                        <div style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', gridColumn: '1 / -1' }}>
                          <Box size={11} />
                          <strong>{t('dashboard.labAdmin.boxNumber', { box: task.boxNumber })}</strong>
                        </div>
                      )}
                    </div>

                    {/* Assigned Process */}
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                        <span
                          style={{
                            fontSize: '10.5px',
                            fontWeight: 800,
                            color: '#2563eb',
                            textTransform: 'uppercase',
                            letterSpacing: '0.04em',
                          }}
                        >
                          {t('dashboard.labAdmin.assignedProcessLabel', 'Assigned Process')}:
                        </span>
                        {task.totalSteps && (
                          <span style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)' }}>
                            {t('priorityTasksPage.stepOfTotal', {
                              step: task.sequence,
                              total: task.totalSteps,
                              defaultValue: `Step ${task.sequence} of ${task.totalSteps}`,
                            })}
                          </span>
                        )}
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

                    {/* Actions */}
                    <div
                      className="lab-priority-card-actions"
                      style={{
                        marginTop: 'auto',
                        paddingTop: '6px',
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
                          onClick={() => setDetailWOId(task.workOrderId)}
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
                              setWhatsappTarget({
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
                            onClick={() => handleStartProduction(task.workOrderId, task.processId)}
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
                              }}
                            >
                              <Pause size={13} />
                              <span>{t('dashboard.labAdmin.pauseProcessBtn', 'Pause Process')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleCompleteProduction(task.workOrderId, task.processId)}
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
                              }}
                            >
                              <Play size={13} />
                              <span>{t('dashboard.labAdmin.resumeProcessBtn', 'Resume Process')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleCompleteProduction(task.workOrderId, task.processId)}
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

      {activeTab === 'verification' && (
        <>
          {filteredVerificationAlerts.length === 0 ? (
            renderEmptyOrClear()
          ) : (
            <div className="lab-priority-cards-grid">
              {paginatedVerifications.map((item: LabAdminVerificationAlertItem) => {
                const isBusy = actionLoadingProcessId === item.processId;
                const isExternal = item.processType === 'EXTERNAL_VERIFICATION';
                const isAutoStartedLocalExternal =
                  isExternal && item.doctorType === 'LOCAL' && isDefaultAdmin;

                return (
                  <div
                    key={item.processId}
                    style={{
                      borderRadius: '14px',
                      padding: '16px 18px',
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border-color)',
                      boxShadow: 'var(--shadow-sm)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    {/* Header */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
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
                          {item.folioNumber}
                        </span>
                        {renderStatusPill(item.status)}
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
                        }}
                      >
                        {isExternal
                          ? t('dashboard.labAdmin.externalVerification')
                          : t('dashboard.labAdmin.internalVerification')}
                      </span>
                    </div>

                    {/* Patient & Doctor */}
                    <div>
                      <div style={{ fontSize: '15.5px', fontWeight: 800, color: 'var(--text-heading)' }}>
                        {item.patient || '—'}
                      </div>
                      <div
                        style={{
                          marginTop: '3px',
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
                            {item.doctorName || '—'}
                          </strong>
                        </span>
                      </div>
                    </div>

                    {/* Metadata Grid */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                        gap: '6px 10px',
                        padding: '8px 10px',
                        borderRadius: '10px',
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '11.5px',
                      }}
                    >
                      <div style={{ color: 'var(--text-muted)' }}>
                        <span>{t('priorityTasksPage.prosthesisLabel', 'Prosthesis')}: </span>
                        <strong style={{ color: 'var(--text-heading)' }}>
                          {item.prosthesisName || '—'}
                        </strong>
                      </div>
                      <div style={{ color: 'var(--text-muted)' }}>
                        <span>{t('dashboard.labAdmin.assignedEvaluator', 'Assigned Evaluator')}: </span>
                        <strong style={{ color: 'var(--text-heading)' }}>
                          {item.evaluatorName || '—'}
                        </strong>
                      </div>
                      <div style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Calendar size={11} />
                        <span>
                          {t('priorityTasksPage.deliveryDateLabel', 'Delivery')}:{' '}
                          <strong style={{ color: 'var(--text-heading)' }}>
                            {item.deliveryDate ? formatDate(item.deliveryDate) : '—'}
                          </strong>
                        </span>
                      </div>
                      <div style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Clock size={11} />
                        <span>
                          {t('priorityTasksPage.activeTimeLabel', 'Active Time')}:{' '}
                          <strong style={{ color: 'var(--text-heading)' }}>
                            {formatActiveDuration(item.totalActiveDuration)}
                          </strong>
                        </span>
                      </div>
                    </div>

                    {/* Verification Stage Box */}
                    <div
                      style={{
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
                        {item.processName}
                        {item.sequence ? ` (#${item.sequence})` : ''}
                        {item.boxNumber ? ` • #${item.boxNumber}` : ''}
                      </div>
                      {isAutoStartedLocalExternal && (
                        <div style={{ marginTop: '4px', fontSize: '11px', color: '#059669', fontWeight: 600 }}>
                          {t('dashboard.labAdmin.autoStartedNotice')}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div
                      className="lab-priority-card-actions"
                      style={{
                        marginTop: 'auto',
                        paddingTop: '6px',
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
                          onClick={() => setDetailWOId(item.workOrderId)}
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

                        {item.doctorPhone && (
                          <button
                            type="button"
                            onClick={() =>
                              setWhatsappTarget({
                                folioNumber: item.folioNumber,
                                patient: item.patient,
                                doctorName: item.doctorName,
                                doctorPhone: item.doctorPhone,
                                boxNumber: item.boxNumber,
                                processName: item.processName,
                                qrToken: item.qrToken,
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
                        {item.status === 'NOT_STARTED' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleStartVerification(item.workOrderId, item.processId)}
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
                            }}
                          >
                            <Play size={13} />
                            <span>{t('dashboard.labAdmin.startVerification', 'Start Verification')}</span>
                          </button>
                        )}

                        {item.status === 'IN_PROGRESS' && (
                          <>
                            {!isAutoStartedLocalExternal && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handlePauseProcess(item.workOrderId, item.processId)}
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
                                }}
                              >
                                <Pause size={13} />
                                <span>{t('dashboard.labAdmin.pauseProcessBtn', 'Pause Process')}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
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
                                })
                              }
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
                              }}
                            >
                              <CheckCircle2 size={13} />
                              <span>{t('dashboard.labAdmin.endProcessBtn', 'End Process')}</span>
                            </button>
                          </>
                        )}

                        {item.status === 'PAUSED' && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleResumeProcess(item.workOrderId, item.processId)}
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
                              }}
                            >
                              <Play size={13} />
                              <span>{t('dashboard.labAdmin.resumeProcessBtn', 'Resume Process')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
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
                                })
                              }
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

      {/* ─── MANDATORY PAGINATION (Rule 11: render whenever totalItems > 0) ─── */}
      {totalItems > 0 && (
        <div
          style={{
            borderRadius: '14px',
            padding: '12px 16px',
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={totalItems}
            pageSize={pageSize}
            pageSizeOptions={[10, 25, 50, 100]}
            onPageChange={(p) => setPage(p)}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setPage(1);
            }}
          />
        </div>
      )}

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
            fetchTasks(true);
          }}
        />
      )}

      <SendWhatsappModal
        isOpen={Boolean(whatsappTarget)}
        onClose={() => setWhatsappTarget(null)}
        target={whatsappTarget}
      />

      {detailWOId && (
        <ViewWorkOrderModal
          workOrderId={detailWOId}
          isOpen={Boolean(detailWOId)}
          onClose={() => setDetailWOId(null)}
          onOrderUpdated={() => fetchTasks(true)}
          onNavigateToEdit={(wo) => {
            setDetailWOId(null);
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
            fetchTasks(true);
          }}
        />
      )}
    </div>
  );
};

export default LabPriorityTasksPage;
