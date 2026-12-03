import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Search,
  QrCode,
  MessageSquare,
  ClipboardList,
  Eye,
  RotateCcw,
  Repeat,
  Lock,
  Layers,
  Stethoscope,
  Package,
  Calendar,
  Clock,
} from 'lucide-react';
import { useToast } from '../../core/context/ToastContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { formatDate } from '../../core/utils/dateUtils';
import {
  workOrderService,
  WorkOrderListItem,
} from '../../services/workOrderService';
import { ViewWorkOrderModal } from '../../components/lab/ViewWorkOrderModal';
import { TechnicianWorkOrderDetailModal } from '../../components/lab/TechnicianWorkOrderDetailModal';
import { QrCodeModal } from '../../components/lab/QrCodeModal';
import { Tooltip } from '../../components/common/Tooltip';
import { ToothIcon } from '../../components/common/ToothIcon';
import { Pagination } from '../../components/common/Pagination';

const formatDurationDisplay = (totalSec: number) => {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
};

export const TechnicianWorkOrdersPage: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { toast } = useToast();

  const [orders, setOrders] = useState<WorkOrderListItem[]>([]);
  const [totalOrders, setTotalOrders] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'NOT_STARTED' | 'IN_PROGRESS_PAUSED' | 'COMPLETED'>('ALL');
  const [unreadChatFilter, setUnreadChatFilter] = useState(false);

  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<string | null>(null);
  const [chatWorkOrder, setChatWorkOrder] = useState<WorkOrderListItem | null>(null);
  const [unreadChatCounts, setUnreadChatCounts] = useState<Record<string, number>>({});
  const [qrWorkOrder, setQrWorkOrder] = useState<WorkOrderListItem | null>(null);

  const { socket } = useNotifications();

  // Socket listener for real-time incoming chat messages
  useEffect(() => {
    if (!socket) return;
    const handleIncomingChatMessage = (payload: any) => {
      if (payload?.workOrderId) {
        setUnreadChatCounts((prev) => ({
          ...prev,
          [payload.workOrderId]: (prev[payload.workOrderId] || 0) + 1,
        }));
      }
    };
    socket.on('work_order:chat_message', handleIncomingChatMessage);
    return () => {
      socket.off('work_order:chat_message', handleIncomingChatMessage);
    };
  }, [socket]);

  const fetchOrders = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await workOrderService.getTechnicianWorkOrders({
        search: search.trim() || undefined,
        status: activeFilter === 'ALL' ? undefined : activeFilter,
        hasUnreadChat: unreadChatFilter ? true : undefined,
        page: currentPage,
        limit: pageSize,
      });
      const items = res.data || [];
      setOrders(items);
      setTotalOrders(res.meta?.total ?? items.length);
      setTotalPages(Math.max(1, res.meta?.totalPages ?? 1));

      if (items.length > 0) {
        const ids = items.map((o: any) => o.id);
        workOrderService.getUnreadChatCounts(ids).then((counts) => {
          setUnreadChatCounts(counts || {});
        }).catch(() => {});
      }
    } catch (err: any) {
      console.error('Failed to load technician work orders:', err);
      if (!silent) {
        toast.error(err?.response?.data?.message || t('technician.errors.loadOrdersFailed', { defaultValue: 'Failed to load work orders' }));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [search, activeFilter, unreadChatFilter, currentPage, pageSize, toast, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchOrders();
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchOrders]);

  // Real-time socket listener for instant assigned/process updates
  useEffect(() => {
    if (!socket) return;
    const handleRealtimeWorkOrdersSync = () => {
      fetchOrders(true);
    };

    socket.on('work_order:created', handleRealtimeWorkOrdersSync);
    socket.on('work_order:updated', handleRealtimeWorkOrdersSync);
    socket.on('work_order:process_updated', handleRealtimeWorkOrdersSync);
    socket.on('work_order:assigned', handleRealtimeWorkOrdersSync);
    socket.on('work_order:unassigned', handleRealtimeWorkOrdersSync);
    socket.on('work_order:odontogram_updated', handleRealtimeWorkOrdersSync);

    return () => {
      socket.off('work_order:created', handleRealtimeWorkOrdersSync);
      socket.off('work_order:updated', handleRealtimeWorkOrdersSync);
      socket.off('work_order:process_updated', handleRealtimeWorkOrdersSync);
      socket.off('work_order:assigned', handleRealtimeWorkOrdersSync);
      socket.off('work_order:unassigned', handleRealtimeWorkOrdersSync);
      socket.off('work_order:odontogram_updated', handleRealtimeWorkOrdersSync);
    };
  }, [socket, fetchOrders]);

  const filterTabs: Array<{ key: 'ALL' | 'NOT_STARTED' | 'IN_PROGRESS_PAUSED' | 'COMPLETED'; label: string }> = [
    { key: 'ALL', label: t('technician.filters.allAssigned', { defaultValue: 'All Assigned' }) },
    { key: 'NOT_STARTED', label: t('technician.filters.notStarted', { defaultValue: 'Not Started' }) },
    { key: 'IN_PROGRESS_PAUSED', label: t('technician.filters.inProgressPaused', { defaultValue: 'In Progress / Paused' }) },
    { key: 'COMPLETED', label: t('technician.filters.completed', { defaultValue: 'Completed' }) },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header & Search */}
      <div
        className="technician-page-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              backgroundColor: 'var(--badge-primary-bg)',
              color: 'var(--primary-600)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <ClipboardList size={23} />
          </div>
          <div>
            <h1
              style={{
                fontSize: '23px',
                fontWeight: 800,
                color: 'var(--text-heading)',
                margin: 0,
                fontFamily: 'var(--font-heading)',
              }}
            >
              {t('technician.workOrders.title', { defaultValue: 'Work Orders' })}
            </h1>
            <p style={{ margin: '2px 0 0', fontSize: '13.5px', color: 'var(--text-muted)' }}>
              {t('technician.workOrders.subtitle', { defaultValue: 'Manage and track your assigned process stages' })}
            </p>
          </div>
        </div>

        {/* Live Search Input */}
        <div className="technician-search-wrap" style={{ position: 'relative', width: '100%', maxWidth: '340px' }}>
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
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            placeholder={t('technician.workOrders.searchPlaceholder', { defaultValue: 'Search by Folio, Patient or Doctor...' })}
            style={{
              width: '100%',
              minHeight: '40px',
              padding: '9px 14px 9px 38px',
              borderRadius: '10px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-card)',
              color: 'var(--text-main)',
              fontSize: '13px',
              outline: 'none',
              boxSizing: 'border-box',
            }}
          />
        </div>
      </div>

      {/* Filter Tabs */}
      <div
        className="technician-filter-tabs tabs-header-scrollable"
        style={{
          display: 'flex',
          gap: '8px',
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        {filterTabs.map((tab) => {
          const isActive = activeFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setActiveFilter(tab.key);
                setCurrentPage(1);
              }}
              style={{
                padding: '8px 16px',
                minHeight: '38px',
                borderRadius: '999px',
                border: isActive ? '1px solid var(--primary-600)' : '1px solid var(--border-color)',
                backgroundColor: isActive ? 'var(--primary-600)' : 'var(--bg-card)',
                color: isActive ? '#ffffff' : 'var(--text-muted)',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              {tab.label}
            </button>
          );
        })}

        {/* Unread Chat Filter Tab */}
        <button
          type="button"
          onClick={() => {
            setUnreadChatFilter((prev) => !prev);
            setCurrentPage(1);
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 16px',
            minHeight: '38px',
            borderRadius: '999px',
            border: unreadChatFilter ? '1px solid #ef4444' : '1px solid var(--border-color)',
            backgroundColor: unreadChatFilter ? '#ef4444' : 'var(--bg-card)',
            color: unreadChatFilter ? '#ffffff' : 'var(--text-muted)',
            fontSize: '13px',
            fontWeight: 600,
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <MessageSquare size={14} />
          <span>{t('technician.filters.unreadChat', { defaultValue: 'Unread Chat' })}</span>
        </button>
      </div>

      {/* Work Orders Card Grid */}
      {loading ? (
        <div
          style={{
            backgroundColor: 'var(--bg-card)',
            borderRadius: '16px',
            border: '1px solid var(--border-color)',
            padding: '60px 24px',
            textAlign: 'center',
            color: 'var(--text-muted)',
            fontSize: '14px',
          }}
        >
          {t('common.loading', { defaultValue: 'Loading assigned work orders...' })}
        </div>
      ) : orders.length === 0 ? (
        <div
          style={{
            backgroundColor: 'var(--bg-card)',
            borderRadius: '16px',
            border: '1px dashed var(--border-color)',
            padding: '56px 24px',
            textAlign: 'center',
          }}
        >
          <ClipboardList size={36} style={{ color: 'var(--primary-500)', margin: '0 auto 12px' }} />
          <h3 style={{ margin: '0 0 6px', fontSize: '16px', fontWeight: 700, color: 'var(--text-heading)' }}>
            {t('technician.workOrders.noOrdersFound', { defaultValue: 'No work orders found' })}
          </h3>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-muted)' }}>
            {t('technician.workOrders.noOrdersDesc', { defaultValue: 'There are no work orders matching this filter or search query.' })}
          </p>
        </div>
      ) : (
        <>
          <div
            className="technician-wo-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 350px), 1fr))',
              gap: '20px',
            }}
          >
            {orders.map((order) => {
              const myProcess = order.myProcess || null;
              const stepName = myProcess?.processName || '—';
              const stepStatus = myProcess?.status || 'NOT_STARTED';
              const totalSteps = Array.isArray(order.processes) ? order.processes.length : 0;
              const currentStepNumber = myProcess ? myProcess.sequence + 1 : 0;

              const priorIncomplete =
                myProcess && Array.isArray(order.processes)
                  ? order.processes.find((p) => p.sequence < myProcess.sequence && p.status !== 'COMPLETED')
                  : null;
              const isReadyToStart = Boolean(myProcess && !priorIncomplete);

              const statusStyle =
                stepStatus === 'COMPLETED'
                  ? {
                      accent: '#10b981',
                      bg: 'var(--badge-success-bg)',
                      color: 'var(--badge-success-text, #15803d)',
                      label: t('technician.status.completed', { defaultValue: 'COMPLETED' }),
                    }
                  : stepStatus === 'IN_PROGRESS'
                  ? {
                      accent: '#0284c7',
                      bg: 'var(--badge-info-bg)',
                      color: 'var(--badge-info-text, #0284c7)',
                      label: t('technician.status.inProgressUpper', { defaultValue: 'IN PROGRESS' }),
                    }
                  : stepStatus === 'PAUSED'
                  ? {
                      accent: '#f59e0b',
                      bg: 'var(--badge-warning-bg)',
                      color: 'var(--badge-warning-text, #b45309)',
                      label: t('technician.status.pausedUpper', { defaultValue: 'PAUSED' }),
                    }
                  : isReadyToStart
                  ? {
                      accent: '#14b8a6',
                      bg: 'var(--badge-primary-bg)',
                      color: 'var(--badge-primary-text, #0f766e)',
                      label: t('technician.status.notStartedUpper', { defaultValue: 'NOT STARTED' }),
                    }
                  : {
                      accent: '#94a3b8',
                      bg: 'var(--bg-surface-hover)',
                      color: 'var(--text-muted)',
                      label: t('technician.status.notStartedUpper', { defaultValue: 'NOT STARTED' }),
                    };

              const unread = unreadChatCounts[order.id] || 0;
              const stepProgressLabel =
                totalSteps > 0 && currentStepNumber > 0
                  ? t('technician.queue.stepOf', {
                      current: currentStepNumber,
                      total: totalSteps,
                      defaultValue: `Step ${currentStepNumber} of ${totalSteps}`,
                    })
                  : null;

              return (
                <div
                  key={order.id}
                  className="technician-wo-card"
                  onClick={() => setSelectedWorkOrderId(order.id)}
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderRadius: '16px',
                    border: '1px solid var(--border-color)',
                    borderTop: `3px solid ${statusStyle.accent}`,
                    padding: '18px 20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                    boxShadow: 'var(--shadow-sm)',
                    position: 'relative',
                    cursor: 'pointer',
                  }}
                >
                  {/* 1. Card Header: Folio + Status + Chat/QR Utilities + Patient */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', minWidth: 0 }}>
                        <span
                          style={{
                            fontSize: '12.5px',
                            fontWeight: 800,
                            fontFamily: 'monospace',
                            color: 'var(--badge-info-text, #0284c7)',
                            backgroundColor: 'var(--badge-info-bg)',
                            padding: '3px 9px',
                            borderRadius: '6px',
                            letterSpacing: '0.02em',
                          }}
                        >
                          {order.folioNumber}
                        </span>

                        <span
                          style={{
                            backgroundColor: statusStyle.bg,
                            color: statusStyle.color,
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontSize: '10.5px',
                            fontWeight: 800,
                            letterSpacing: '0.04em',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {statusStyle.label}
                        </span>
                      </div>

                      {/* Utility Buttons: Chat + QR */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                        <Tooltip
                          content={
                            unread > 0
                              ? t('workOrders.table.unreadCountTooltip', { count: unread, defaultValue: `${unread} unread messages` })
                              : t('technician.chatTooltip', { defaultValue: 'Order Chat' })
                          }
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setChatWorkOrder(order);
                              setUnreadChatCounts((prev) => ({ ...prev, [order.id]: 0 }));
                            }}
                            aria-label={t('technician.chatTooltip', { defaultValue: 'Order Chat' })}
                            style={{
                              width: '34px',
                              height: '34px',
                              borderRadius: '9px',
                              border: '1px solid var(--border-color)',
                              backgroundColor: unread > 0 ? 'var(--badge-info-bg)' : 'var(--bg-surface-muted, var(--bg-surface))',
                              color: unread > 0 ? 'var(--badge-info-text, #0284c7)' : 'var(--text-muted)',
                              cursor: 'pointer',
                              position: 'relative',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <MessageSquare size={15} />
                            {unread > 0 && (
                              <span
                                style={{
                                  position: 'absolute',
                                  top: '-4px',
                                  right: '-4px',
                                  minWidth: '15px',
                                  height: '15px',
                                  padding: '0 3px',
                                  borderRadius: '999px',
                                  backgroundColor: '#ef4444',
                                  color: '#ffffff',
                                  fontSize: '9px',
                                  fontWeight: 800,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  lineHeight: 1,
                                }}
                              >
                                {unread > 9 ? '9+' : unread}
                              </span>
                            )}
                          </button>
                        </Tooltip>

                        <Tooltip content={t('workOrders.table.odontogramTooltip')}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/lab/work-orders/${order.id}/odontogram`);
                            }}
                            aria-label={t('workOrders.table.odontogramTooltip')}
                            style={{
                              width: '34px',
                              height: '34px',
                              borderRadius: '9px',
                              border:
                                (order.odontogram?._count?.diagnostics || 0) +
                                  (order.odontogram?._count?.treatments || 0) >
                                0
                                  ? '1px solid rgba(2, 132, 199, 0.4)'
                                  : '1px solid var(--border-color)',
                              backgroundColor:
                                (order.odontogram?._count?.diagnostics || 0) +
                                  (order.odontogram?._count?.treatments || 0) >
                                0
                                  ? 'rgba(2, 132, 199, 0.1)'
                                  : 'var(--bg-surface-muted, var(--bg-surface))',
                              color:
                                (order.odontogram?._count?.diagnostics || 0) +
                                  (order.odontogram?._count?.treatments || 0) >
                                0
                                  ? '#0284c7'
                                  : 'var(--text-muted)',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <ToothIcon size={15} />
                          </button>
                        </Tooltip>

                        <Tooltip content={t('workOrders.table.qrTooltip', 'View QR Code')}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setQrWorkOrder(order);
                            }}
                            aria-label={t('workOrders.table.qrTooltip', 'View QR Code')}
                            style={{
                              width: '34px',
                              height: '34px',
                              borderRadius: '9px',
                              border: '1px solid var(--border-color)',
                              backgroundColor: 'var(--bg-surface-muted, var(--bg-surface))',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <QrCode size={15} />
                          </button>
                        </Tooltip>
                      </div>
                    </div>

                    {/* Patient Name & Repetition Badges */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <h3
                        title={order.patient || undefined}
                        style={{
                          margin: 0,
                          fontSize: '16px',
                          fontWeight: 800,
                          color: order.patient ? 'var(--text-heading)' : 'var(--text-muted)',
                          fontFamily: 'var(--font-heading)',
                          lineHeight: 1.3,
                        }}
                      >
                        {order.patient || t('technician.noPatient', { defaultValue: 'No Patient Specified' })}
                      </h3>

                      {order.repetitionActive && (
                        <span
                          style={{
                            fontSize: '10px',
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
                              count: order.repetitionCount || 1,
                              defaultValue: `Repetition Active (Cycle #${order.repetitionCount || 1})`,
                            })}
                          </span>
                        </span>
                      )}
                      {!order.repetitionActive && (order.repetitionCount || 0) > 0 && (
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '6px',
                            backgroundColor: 'rgba(139, 92, 246, 0.08)',
                            color: '#7c3aed',
                            border: '1px solid rgba(139, 92, 246, 0.25)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <Repeat size={10} />
                          <span>
                            {t('repetition.repeatedBadge', {
                              count: order.repetitionCount,
                              defaultValue: `Repeated (${order.repetitionCount}x)`,
                            })}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 2. Structured 2x2 Key-Value Metadata Grid */}
                  <div
                    className="technician-wo-card-meta-grid"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      gap: '10px 12px',
                      padding: '12px',
                      borderRadius: '12px',
                      backgroundColor: 'var(--bg-surface-muted, var(--bg-surface))',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10.5px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)', letterSpacing: '0.03em' }}>
                        <Layers size={11} />
                        <span>{t('technician.prosthesis', { defaultValue: 'Prosthesis' })}</span>
                      </div>
                      <div
                        title={order.prosthesisType?.name || undefined}
                        style={{
                          fontSize: '12.5px',
                          fontWeight: 700,
                          color: 'var(--text-main)',
                          marginTop: '2px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {order.prosthesisType?.name || '—'}
                      </div>
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10.5px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)', letterSpacing: '0.03em' }}>
                        <Stethoscope size={11} />
                        <span>{t('technician.doctor', { defaultValue: 'Doctor' })}</span>
                      </div>
                      <div
                        title={
                          order.doctor?.name
                            ? `${order.doctor.name}${order.doctor.clinicName ? ` (${order.doctor.clinicName})` : ''}`
                            : undefined
                        }
                        style={{
                          fontSize: '12.5px',
                          fontWeight: 600,
                          color: 'var(--text-main)',
                          marginTop: '2px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {order.doctor?.name || '—'}
                        {order.doctor?.clinicName ? ` (${order.doctor.clinicName})` : ''}
                      </div>
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10.5px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)', letterSpacing: '0.03em' }}>
                        <Package size={11} />
                        <span>{t('technician.boxNo', { defaultValue: 'Box No.' })}</span>
                      </div>
                      <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)', marginTop: '2px' }}>
                        {order.boxNumber || '—'}
                      </div>
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10.5px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)', letterSpacing: '0.03em' }}>
                        <Calendar size={11} />
                        <span>{t('technician.deliveryDate', { defaultValue: 'Delivery Date' })}</span>
                      </div>
                      <div
                        style={{
                          fontSize: '12.5px',
                          fontWeight: 700,
                          color: order.deliveryDate ? '#0284c7' : 'var(--text-muted)',
                          marginTop: '2px',
                        }}
                      >
                        {order.deliveryDate ? formatDate(order.deliveryDate) : '—'}
                      </div>
                    </div>
                  </div>

                  {/* 3. Assigned Process Stage Box */}
                  <div
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderRadius: '12px',
                      padding: '12px 14px',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
                        {t('technician.myStepAssignment', { defaultValue: 'My Step Assignment' })}
                      </span>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {stepProgressLabel && (
                          <span
                            style={{
                              fontSize: '10.5px',
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: '5px',
                              backgroundColor: 'var(--bg-surface-hover)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {stepProgressLabel}
                          </span>
                        )}
                        {(myProcess?.totalActiveDuration || 0) > 0 && (
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              color: '#10b981',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                            }}
                          >
                            <Clock size={11} />
                            <span>{formatDurationDisplay(myProcess!.totalActiveDuration!)}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-heading)' }}>
                        {stepName}
                      </span>
                      {myProcess?.reworkActive && (
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 800,
                            padding: '2px 7px',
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
                              count: myProcess.reworkCount || 1,
                              defaultValue: `Rework Active (Cycle #${myProcess.reworkCount || 1})`,
                            })}
                          </span>
                        </span>
                      )}
                      {!myProcess?.reworkActive && (myProcess?.reworkCount || 0) > 0 && (
                        <span
                          style={{
                            fontSize: '10px',
                            fontWeight: 700,
                            padding: '2px 7px',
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
                              count: myProcess.reworkCount,
                              defaultValue: `Reworked (${myProcess.reworkCount}x)`,
                            })}
                          </span>
                        </span>
                      )}
                    </div>

                    {stepStatus === 'NOT_STARTED' && !isReadyToStart && priorIncomplete && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        <Lock size={11} style={{ flexShrink: 0 }} />
                        <span>
                          {t('technician.workOrders.lockedByStep', {
                            step: priorIncomplete.processName,
                            defaultValue: `Waiting for "${priorIncomplete.processName}"`,
                          })}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* 4. Card Footer: Created Date + View Details */}
                  <div
                    className="technician-wo-card-footer"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                      flexWrap: 'wrap',
                      marginTop: 'auto',
                      paddingTop: '10px',
                      borderTop: '1px solid var(--border-subtle)',
                    }}
                  >
                    <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                      {t('technician.createdDate', { defaultValue: 'Created' })}: {formatDate(order.createdAt)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedWorkOrderId(order.id);
                      }}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--primary-600)',
                        fontSize: '12px',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        cursor: 'pointer',
                        padding: '2px 4px',
                      }}
                    >
                      <Eye size={13} />
                      <span>{t('technician.viewDetails', { defaultValue: 'View Details' })}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Mandatory Pagination Bar (Rule 11: always shown when totalOrders > 0) */}
          {totalOrders > 0 && (
            <div
              className="technician-pagination-wrap"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderRadius: '14px',
                border: '1px solid var(--border-color)',
                overflow: 'hidden',
              }}
            >
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={totalOrders}
                pageSize={pageSize}
                pageSizeOptions={[10, 25, 50, 100]}
                onPageChange={(p) => setCurrentPage(p)}
                onPageSizeChange={(sz) => {
                  setPageSize(sz);
                  setCurrentPage(1);
                }}
              />
            </div>
          )}
        </>
      )}

      {/* Details Modal */}
      {selectedWorkOrderId && (
        <TechnicianWorkOrderDetailModal
          workOrderId={selectedWorkOrderId}
          onClose={() => setSelectedWorkOrderId(null)}
          onRefresh={() => fetchOrders(true)}
        />
      )}

      {/* Chat Tab in View Work Order Modal */}
      {chatWorkOrder && (
        <ViewWorkOrderModal
          workOrder={chatWorkOrder}
          isOpen={Boolean(chatWorkOrder)}
          initialTab="chat"
          onClose={() => setChatWorkOrder(null)}
          onOrderUpdated={() => fetchOrders(true)}
        />
      )}

      {/* QR Code Modal */}
      {qrWorkOrder && (
        <QrCodeModal order={qrWorkOrder} onClose={() => setQrWorkOrder(null)} />
      )}
    </div>
  );
};
