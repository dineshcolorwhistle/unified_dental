import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardList,
  Plus,
  Search,
  Trash2,
  AlertTriangle,
  Clock,
  PlayCircle,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  CircleDot,
  Loader2,
  RefreshCw,
  Building2,
  Calendar,
  Layers,
  Eye,
  Pencil,
  MessageSquare,
  QrCode,
  DollarSign,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { SearchableSelect } from '../../components/common/SearchableSelect';
import { Tooltip } from '../../components/common/Tooltip';
import { ToothIcon } from '../../components/common/ToothIcon';
import { Pagination } from '../../components/common/Pagination';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { CalendarView, CalendarEvent } from '../../components/common/CalendarView';
import { workOrderService, WorkOrderListItem } from '../../services/workOrderService';
import { CreateWorkOrderModal } from '../../components/lab/CreateWorkOrderModal';
import { ViewWorkOrderModal } from '../../components/lab/ViewWorkOrderModal';
import { EditWorkOrderModal } from '../../components/lab/EditWorkOrderModal';
import { QrCodeModal } from '../../components/lab/QrCodeModal';
import { formatDate, formatCurrency } from '../../core/utils/dateUtils';
import api from '../../services/api';

export const LabWorkOrdersPage: React.FC = () => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { user, isTenantAdmin, isLabAdmin, isLabTechnician } = useAuth();

  // View mode: list or calendar
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');

  // Role permissions: Lab Admins and Technicians can create Work Orders
  const canCreate = isLabAdmin || isLabTechnician;
  const canDelete = isTenantAdmin || Boolean(user?.isSuperAdmin);

  // Data state
  const [orders, setOrders] = useState<WorkOrderListItem[]>([]);
  const [totalOrders, setTotalOrders] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedBranch, setSelectedBranch] = useState('ALL');
  const [unreadChatFilter, setUnreadChatFilter] = useState(false);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [orderToView, setOrderToView] = useState<WorkOrderListItem | null>(null);
  const [modalInitialTab, setModalInitialTab] = useState<'general' | 'chat'>('general');
  const [unreadChatCounts, setUnreadChatCounts] = useState<Record<string, number>>({});
  const [orderToEdit, setOrderToEdit] = useState<WorkOrderListItem | null>(null);
  const [orderToDelete, setOrderToDelete] = useState<WorkOrderListItem | null>(null);
  const [qrOrderToView, setQrOrderToView] = useState<WorkOrderListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  // Fetch branches for branch switcher (if Tenant Admin)
  useEffect(() => {
    if (isTenantAdmin || user?.isSuperAdmin) {
      api
        .get('/branches', { params: { moduleKey: 'LAB' } })
        .then((res) => {
          const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
          setBranches(list.map((b: any) => ({ id: b.id, name: b.name })));
        })
        .catch(() => setBranches([]));
    }
  }, [isTenantAdmin, user?.isSuperAdmin]);

  // Total count of work orders with at least one unread chat message
  const totalUnreadOrdersCount = useMemo(() => {
    return Object.values(unreadChatCounts).filter((c) => c > 0).length;
  }, [unreadChatCounts]);

  // Fetch work orders
  const fetchWorkOrders = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await workOrderService.getAll({
        search: search.trim() || undefined,
        status: selectedStatus !== 'ALL' ? selectedStatus : undefined,
        branchId: selectedBranch !== 'ALL' ? selectedBranch : undefined,
        hasUnreadChat: unreadChatFilter ? true : undefined,
        page: currentPage,
        limit: pageSize,
      });
      const items = Array.isArray(res) ? res : res?.data || [];
      const total = res?.meta?.total ?? items.length;
      const pages = res?.meta?.totalPages ?? 1;
      setOrders(items);
      setTotalOrders(total);
      setTotalPages(pages);

      // Fetch unread chat counts for all accessible orders
      workOrderService.getUnreadChatCounts().then((counts) => {
        setUnreadChatCounts(counts || {});
      }).catch(() => {});
    } catch (err) {
      console.error('Failed to load work orders', err);
      if (!silent) toast.error(t('workOrders.alerts.loadFailed', 'Failed to load work orders'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [search, selectedStatus, selectedBranch, unreadChatFilter, currentPage, pageSize, t]);

  useEffect(() => {
    fetchWorkOrders();
  }, [fetchWorkOrders]);

  // Real-time socket listener for instant WO and process status updates
  useEffect(() => {
    if (!socket) return;
    const handleRealtimeWorkOrderSync = () => {
      fetchWorkOrders(true);
    };

    socket.on('work_order:updated', handleRealtimeWorkOrderSync);
    socket.on('work_order:created', handleRealtimeWorkOrderSync);
    socket.on('work_order:process_updated', handleRealtimeWorkOrderSync);
    socket.on('work_order:odontogram_updated', handleRealtimeWorkOrderSync);

    return () => {
      socket.off('work_order:updated', handleRealtimeWorkOrderSync);
      socket.off('work_order:created', handleRealtimeWorkOrderSync);
      socket.off('work_order:process_updated', handleRealtimeWorkOrderSync);
      socket.off('work_order:odontogram_updated', handleRealtimeWorkOrderSync);
    };
  }, [socket, fetchWorkOrders]);

  // Handle delete order
  const handleDeleteOrder = async () => {
    if (!orderToDelete) return;
    setDeleting(true);
    try {
      await workOrderService.delete(orderToDelete.id);
      toast.success(
        t('workOrders.alerts.deleteSuccess', {
          folio: orderToDelete.folioNumber,
          defaultValue: `Work Order ${orderToDelete.folioNumber} deleted.`,
        }),
      );
      setOrderToDelete(null);
      fetchWorkOrders();
    } finally {
      setDeleting(false);
    }
  };

  // Status Badge Configuration
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'CREATED':
        return {
          label: t('enums.workOrderStatus.CREATED', 'Created'),
          bg: 'rgba(107, 114, 128, 0.12)',
          color: '#6b7280',
          icon: <CircleDot size={12} />,
        };
      case 'ASSIGNED':
        return {
          label: t('enums.workOrderStatus.ASSIGNED', 'Assigned'),
          bg: 'rgba(59, 130, 246, 0.12)',
          color: '#3b82f6',
          icon: <Clock size={12} />,
        };
      case 'IN_PROGRESS':
        return {
          label: t('enums.workOrderStatus.IN_PROGRESS', 'In Progress'),
          bg: 'rgba(245, 158, 11, 0.12)',
          color: '#f59e0b',
          icon: <PlayCircle size={12} />,
        };
      case 'INTERNAL_VERIFICATION':
        return {
          label: t('enums.workOrderStatus.INTERNAL_VERIFICATION', 'Internal Verification'),
          bg: 'rgba(139, 92, 246, 0.12)',
          color: '#8b5cf6',
          icon: <ShieldCheck size={12} />,
        };
      case 'EXTERNAL_VERIFICATION':
        return {
          label: t('enums.workOrderStatus.EXTERNAL_VERIFICATION', 'External Verification'),
          bg: 'rgba(99, 102, 241, 0.12)',
          color: '#6366f1',
          icon: <ShieldCheck size={12} />,
        };
      case 'COMPLETED':
        return {
          label: t('enums.workOrderStatus.COMPLETED', 'Completed'),
          bg: 'rgba(16, 185, 129, 0.12)',
          color: '#10b981',
          icon: <CheckCircle2 size={12} />,
        };
      case 'CANCELLED':
        return {
          label: t('enums.workOrderStatus.CANCELLED', 'Cancelled'),
          bg: 'rgba(239, 68, 68, 0.12)',
          color: '#ef4444',
          icon: <XCircle size={12} />,
        };
      default:
        return {
          label: status,
          bg: 'var(--badge-neutral-bg)',
          color: 'var(--text-muted)',
          icon: <CircleDot size={12} />,
        };
    }
  };

  // Status Filter Options
  const statusOptions = [
    { value: 'ALL', label: t('common.allStatuses', 'All Statuses') },
    { value: 'CREATED', label: t('enums.workOrderStatus.CREATED', 'Created') },
    { value: 'ASSIGNED', label: t('enums.workOrderStatus.ASSIGNED', 'Assigned') },
    { value: 'IN_PROGRESS', label: t('enums.workOrderStatus.IN_PROGRESS', 'In Progress') },
    { value: 'INTERNAL_VERIFICATION', label: t('enums.workOrderStatus.INTERNAL_VERIFICATION', 'Internal Verification') },
    { value: 'EXTERNAL_VERIFICATION', label: t('enums.workOrderStatus.EXTERNAL_VERIFICATION', 'External Verification') },
    { value: 'COMPLETED', label: t('enums.workOrderStatus.COMPLETED', 'Completed') },
    { value: 'CANCELLED', label: t('enums.workOrderStatus.CANCELLED', 'Cancelled') },
  ];

  // Branch Filter Options
  const branchOptions = useMemo(() => {
    return [
      { value: 'ALL', label: t('common.allBranches', 'All Branches') },
      ...branches.map((b) => ({ value: b.id, label: b.name })),
    ];
  }, [branches, t]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* ─── PAGE HEADER ────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              backgroundColor: 'rgba(37, 99, 235, 0.12)',
              color: 'var(--primary-600)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ClipboardList size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: '22px', fontWeight: 800, color: 'var(--text-heading)', margin: 0 }}>
              {t('workOrders.pageTitle', 'Work Orders')}
            </h1>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
              {t('workOrders.pageSubtitle', 'Manage and track dental lab work order production processes')}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {/* Calendar View Toggle */}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setViewMode(viewMode === 'list' ? 'calendar' : 'list')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600, fontSize: '13px' }}
          >
            <Calendar size={15} />
            <span>{viewMode === 'list' ? t('calendar.calendarView', 'Calendar View') : t('calendar.listView', 'List View')}</span>
          </button>

          {/* New Work Order: Lab Admin Only */}
          {canCreate ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setIsCreateModalOpen(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}
            >
              <Plus size={16} />
              <span>{t('workOrders.newWorkOrderBtn', 'New Work Order')}</span>
            </button>
          ) : (
            <Tooltip content={t('workOrders.adminOnlyCreateNotice', 'Only Lab Administrators and Technicians can create Work Orders.')}>
              <span style={{ display: 'inline-block' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled
                  style={{ opacity: 0.6, cursor: 'not-allowed', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                >
                  <Plus size={16} />
                  <span>{t('workOrders.newWorkOrderBtn', 'New Work Order')}</span>
                </button>
              </span>
            </Tooltip>
          )}
        </div>
      </div>

      {viewMode === 'list' ? (
      <>
      {/* ─── KPI METRICS ────────────────────────────────────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px' }}>
        <div className="card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              backgroundColor: 'rgba(37, 99, 235, 0.1)',
              color: 'var(--primary-600)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ClipboardList size={18} />
          </div>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              {t('workOrders.stats.total', 'Total Orders')}
            </div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-heading)' }}>
              {totalOrders}
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              backgroundColor: 'rgba(245, 158, 11, 0.1)',
              color: '#f59e0b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <PlayCircle size={18} />
          </div>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              {t('workOrders.stats.inProgress', 'In Progress')}
            </div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-heading)' }}>
              {orders.filter((o) => o.status === 'IN_PROGRESS').length}
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              backgroundColor: 'rgba(139, 92, 246, 0.1)',
              color: '#8b5cf6',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ShieldCheck size={18} />
          </div>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              {t('workOrders.stats.verifications', 'Verifications')}
            </div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-heading)' }}>
              {
                orders.filter(
                  (o) => o.status === 'INTERNAL_VERIFICATION' || o.status === 'EXTERNAL_VERIFICATION',
                ).length
              }
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              backgroundColor: 'rgba(16, 185, 129, 0.1)',
              color: '#10b981',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CheckCircle2 size={18} />
          </div>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              {t('workOrders.stats.completed', 'Completed')}
            </div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-heading)' }}>
              {orders.filter((o) => o.status === 'COMPLETED').length}
            </div>
          </div>
        </div>
      </div>

      {/* ─── FILTERS & SEARCH ───────────────────────────────────── */}
      <div
        className="card"
        style={{
          padding: '14px 18px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        <div className="filter-search-fluid">
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
          />
          <input
            type="text"
            className="form-input"
            placeholder={t('workOrders.searchPlaceholder', 'Search by folio, patient, doctor, box...')}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            style={{ paddingLeft: '36px' }}
          />
        </div>

        <div className="filter-select-fluid">
          <SearchableSelect
            options={statusOptions}
            value={selectedStatus}
            onChange={(val) => {
              setSelectedStatus(val);
              setCurrentPage(1);
            }}
            placeholder={t('common.status', 'Status')}
          />
        </div>

        {(isTenantAdmin || user?.isSuperAdmin) && branches.length > 0 && (
          <div className="filter-select-fluid">
            <SearchableSelect
              options={branchOptions}
              value={selectedBranch}
              onChange={(val) => {
                setSelectedBranch(val);
                setCurrentPage(1);
              }}
              placeholder={t('common.branch', 'Branch')}
            />
          </div>
        )}

        {/* Unread Chat Filter Toggle Button */}
        <button
          type="button"
          onClick={() => {
            setUnreadChatFilter((prev) => !prev);
            setCurrentPage(1);
          }}
          className="btn"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            height: '38px',
            borderRadius: '8px',
            padding: '0 14px',
            fontSize: '13px',
            fontWeight: 600,
            backgroundColor: unreadChatFilter ? 'var(--primary-600)' : 'var(--bg-surface)',
            color: unreadChatFilter ? '#ffffff' : 'var(--text-main)',
            border: unreadChatFilter ? '1px solid var(--primary-600)' : '1px solid var(--border-color)',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <MessageSquare size={16} />
            {totalUnreadOrdersCount > 0 && !unreadChatFilter && (
              <span
                style={{
                  position: 'absolute',
                  top: '-3px',
                  right: '-3px',
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  backgroundColor: '#ef4444',
                }}
              />
            )}
          </div>
          <span>{t('workOrders.filters.unreadChat', 'Unread Chat')}</span>
          {totalUnreadOrdersCount > 0 && (
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '1px 6px',
                borderRadius: '999px',
                backgroundColor: unreadChatFilter ? 'rgba(255, 255, 255, 0.25)' : '#ef4444',
                color: '#ffffff',
              }}
            >
              {totalUnreadOrdersCount}
            </span>
          )}
        </button>

        <Tooltip content={t('common.refresh', 'Refresh')}>
          <button
            type="button"
            onClick={() => fetchWorkOrders()}
            className="btn-icon"
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-main)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={16} className={loading ? 'spinner' : ''} />
          </button>
        </Tooltip>
      </div>

      {/* ─── DATA TABLE ─────────────────────────────────────────── */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '60px 0',
              gap: '12px',
            }}
          >
            <Loader2 size={32} className="spinner" style={{ color: 'var(--primary-600)' }} />
            <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              {t('common.loading', 'Loading work orders...')}
            </span>
          </div>
        ) : orders.length === 0 ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '60px 24px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: '52px',
                height: '52px',
                borderRadius: '12px',
                backgroundColor: 'rgba(37, 99, 235, 0.1)',
                color: 'var(--primary-600)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '14px',
              }}
            >
              <ClipboardList size={26} />
            </div>
            <h3 style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-heading)', margin: '0 0 6px' }}>
              {t('workOrders.table.noOrdersTitle', 'No Work Orders Found')}
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '0 0 16px', maxWidth: '380px' }}>
              {canCreate
                ? t('workOrders.table.noOrdersLabAdminDesc', 'Get started by creating your first dental lab work order.')
                : t('workOrders.table.noOrdersDesc', 'No work orders currently match the selected criteria.')}
            </p>
            {canCreate && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setIsCreateModalOpen(true)}
                style={{ fontWeight: 700 }}
              >
                <Plus size={14} />
                <span>{t('workOrders.newWorkOrderBtn', 'New Work Order')}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="table-responsive" style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', minWidth: '920px', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left' }}>
                  <th style={{ padding: '12px 18px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                    {t('workOrders.table.folio', 'Folio')}
                  </th>
                  <th style={{ padding: '12px 18px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                    {t('workOrders.table.patient', 'Patient')}
                  </th>
                  <th style={{ padding: '12px 18px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                    {t('workOrders.table.doctor', 'Doctor')}
                  </th>

                  <th style={{ padding: '12px 18px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                    {t('workOrders.table.status', 'Status')}
                  </th>
                  <th style={{ padding: '12px 18px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                    {t('workOrders.table.paymentStatus', 'Payment Status')}
                  </th>
                  <th style={{ padding: '12px 18px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                    {t('workOrders.table.quotedPrice', 'Quoted Price')}
                  </th>
                  <th style={{ padding: '12px 18px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                    {t('workOrders.table.createdBy', 'Created By')}
                  </th>
                  <th style={{ padding: '12px 18px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                    {t('workOrders.table.createdAt', 'Created At')}
                  </th>
                  <th style={{ padding: '12px 18px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)', textAlign: 'right' }}>
                    {t('common.actions', 'Actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const badge = getStatusBadge(order.status);

                  return (
                    <tr
                      key={order.id}
                      style={{
                        borderBottom: '1px solid var(--border-color)',
                        transition: 'background-color 0.15s ease',
                      }}
                    >
                      {/* 1. Folio */}
                      <td style={{ padding: '14px 18px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span
                            style={{
                              fontSize: '13px',
                              fontWeight: 800,
                              fontFamily: 'monospace',
                              color: 'var(--primary-600)',
                            }}
                          >
                            {order.folioNumber}
                          </span>
                        </div>
                        {order.boxNumber && (
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: '4px',
                              backgroundColor: 'var(--bg-surface)',
                              color: 'var(--text-muted)',
                              border: '1px solid var(--border-color)',
                              display: 'inline-block',
                              marginTop: '3px',
                            }}
                          >
                            {order.boxNumber}
                          </span>
                        )}
                      </td>

                      {/* 2. Patient */}
                      <td style={{ padding: '14px 18px' }}>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-heading)' }}>
                          {order.patient || '—'}
                        </div>
                        {order.fileNumber && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {t('workOrders.file', 'File')}: {order.fileNumber}
                          </div>
                        )}
                      </td>

                      {/* 3. Doctor */}
                      <td style={{ padding: '14px 18px' }}>
                        <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-heading)' }}>
                          {order.doctor?.name || '—'}
                        </div>
                        {order.doctor?.clinicName && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {order.doctor.clinicName}
                          </div>
                        )}
                      </td>

                      {/* 4. Status */}
                      <td style={{ padding: '14px 18px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '3px 9px',
                            borderRadius: '6px',
                            fontSize: '11px',
                            fontWeight: 700,
                            backgroundColor: badge.bg,
                            color: badge.color,
                          }}
                        >
                          {badge.icon}
                          <span>{badge.label}</span>
                        </span>
                      </td>

                      {/* 5. Payment Status */}
                      <td style={{ padding: '14px 18px' }}>
                        {(() => {
                          const totalQuoteNum = Number(order.totalQuote) || 0;
                          const totalPaidNum =
                            order.payments && order.payments.length > 0
                              ? order.payments
                                  .filter((p: any) => p.status === 'SETTLED')
                                  .reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0)
                              : Number(order.initialPayment || 0);
                          const isPartiallyPaid = totalPaidNum > 0 && totalPaidNum < totalQuoteNum;
                          const pendingAmount = Math.max(0, totalQuoteNum - totalPaidNum);

                          let payLabel = t('workOrders.paymentStatus.pending', 'Pending');
                          let payBg = 'var(--bg-surface)';
                          let payColor = 'var(--text-muted)';
                          let payIcon = <DollarSign size={11} />;
                          if (totalPaidNum >= totalQuoteNum && totalQuoteNum > 0) {
                            payLabel = t('workOrders.paymentStatus.paid', 'Paid');
                            payBg = 'var(--badge-success-bg)';
                            payColor = 'var(--badge-success-text)';
                          } else if (isPartiallyPaid) {
                            payLabel = t('workOrders.paymentStatus.partiallyPaid', 'Partially Paid');
                            payBg = 'rgba(245, 158, 11, 0.12)';
                            payColor = '#d97706';
                          }
                          return (
                            <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '3px 8px',
                                  borderRadius: '6px',
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  backgroundColor: payBg,
                                  color: payColor,
                                }}
                              >
                                {payIcon}
                                <span>{payLabel}</span>
                              </span>
                              {isPartiallyPaid && (
                                <span
                                  style={{
                                    fontSize: '11px',
                                    fontWeight: 700,
                                    color: '#ef4444',
                                    marginTop: '3px',
                                    letterSpacing: '0.01em',
                                  }}
                                >
                                  -{formatCurrency(pendingAmount, undefined, i18n.language)}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* 6. Quoted Price */}
                      <td style={{ padding: '14px 18px' }}>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-heading)' }}>
                          {order.totalQuote !== null && order.totalQuote !== undefined
                            ? formatCurrency(Number(order.totalQuote))
                            : '—'}
                        </div>
                      </td>

                      {/* 7. Created By */}
                      <td style={{ padding: '14px 18px' }}>
                        <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main)' }}>
                          {order.createdBy?.name || '—'}
                        </div>
                      </td>

                      {/* 8. Created At */}
                      <td style={{ padding: '14px 18px' }}>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {order.createdAt ? formatDate(order.createdAt) : '—'}
                        </div>
                      </td>

                      {/* 9. Actions */}
                      <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          {/* View Work Order (for Lab Admin and Admin roles) */}
                          <Tooltip content={t('workOrders.table.viewTooltip', 'View Work Order Details')}>
                            <button
                              type="button"
                              onClick={() => {
                                setModalInitialTab('general');
                                setOrderToView(order);
                              }}
                              className="btn-icon"
                              style={{
                                width: '32px',
                                height: '32px',
                                borderRadius: '8px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                border: '1px solid var(--border-color)',
                                backgroundColor: 'var(--bg-surface)',
                                color: 'var(--primary-600)',
                                cursor: 'pointer',
                              }}
                            >
                              <Eye size={14} />
                            </button>
                          </Tooltip>

                          {/* Work Order Odontogram */}
                          {(() => {
                            const diagCount = order.odontogram?._count?.diagnostics || 0;
                            const treatCount = order.odontogram?._count?.treatments || 0;
                            const hasOdontogramData = Boolean(order.odontogram?.id) && (diagCount + treatCount > 0);
                            const tooltipText =
                              diagCount + treatCount > 0
                                ? t('workOrders.table.odontogramSummaryTooltip', {
                                    diagnostics: diagCount,
                                    treatments: treatCount,
                                  })
                                : t('workOrders.table.odontogramTooltip');
                            return (
                              <Tooltip content={tooltipText}>
                                <button
                                  type="button"
                                  onClick={() => navigate(`/lab/work-orders/${order.id}/odontogram`)}
                                  className="btn-icon"
                                  aria-label={t('workOrders.table.odontogramTooltip')}
                                  style={{
                                    width: '32px',
                                    height: '32px',
                                    borderRadius: '8px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    border: hasOdontogramData
                                      ? '1px solid rgba(2, 132, 199, 0.4)'
                                      : '1px solid var(--border-color)',
                                    backgroundColor: hasOdontogramData
                                      ? 'rgba(2, 132, 199, 0.1)'
                                      : 'var(--bg-surface)',
                                    color: hasOdontogramData ? '#0284c7' : 'var(--primary-600)',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <ToothIcon size={14} />
                                </button>
                              </Tooltip>
                            );
                          })()}

                          {/* Chat Work Order */}
                          {(() => {
                            const unread = unreadChatCounts[order.id] || 0;
                            return (
                              <Tooltip
                                content={
                                  unread > 0
                                    ? t('workOrders.table.unreadCountTooltip', {
                                        count: unread,
                                        defaultValue: `${unread} unread messages`,
                                      })
                                    : t('workOrders.table.chatTooltip', 'Order Chat')
                                }
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModalInitialTab('chat');
                                    setOrderToView(order);
                                    setUnreadChatCounts((prev) => ({ ...prev, [order.id]: 0 }));
                                  }}
                                  className="btn-icon"
                                  style={{
                                    width: '32px',
                                    height: '32px',
                                    borderRadius: '8px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    border: unread > 0 ? '1px solid var(--primary-500, #0284c7)' : '1px solid var(--border-color)',
                                    backgroundColor: unread > 0 ? 'rgba(2, 132, 199, 0.08)' : 'var(--bg-surface)',
                                    color: unread > 0 ? 'var(--primary-600, #0284c7)' : 'var(--text-main)',
                                    cursor: 'pointer',
                                    position: 'relative',
                                  }}
                                >
                                  <MessageSquare size={14} />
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
                                        boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
                                        lineHeight: 1,
                                      }}
                                    >
                                      {unread > 9 ? '9+' : unread}
                                    </span>
                                  )}
                                </button>
                              </Tooltip>
                            );
                          })()}

                          {/* QR Code Action Button */}
                          <Tooltip content={t('workOrders.table.qrTooltip', 'View QR Code')}>
                            <button
                              type="button"
                              onClick={() => setQrOrderToView(order)}
                              className="btn-icon"
                              style={{
                                width: '32px',
                                height: '32px',
                                borderRadius: '8px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                border: '1px solid var(--border-color)',
                                backgroundColor: 'var(--bg-surface)',
                                color: 'var(--text-main)',
                                cursor: 'pointer',
                              }}
                              aria-label={t('workOrders.table.qrTooltip', 'View QR Code')}
                            >
                              <QrCode size={14} />
                            </button>
                          </Tooltip>

                          {/* Edit Work Order (Lab Admin role) - Disabled for Completed orders */}
                          {isLabAdmin && (
                            <Tooltip
                              content={
                                order.status === 'COMPLETED'
                                  ? t('workOrders.table.cannotEditCompleted', 'Completed Work Orders cannot be edited (view only)')
                                  : t('workOrders.table.editTooltip', 'Edit Work Order')
                              }
                            >
                              <button
                                type="button"
                                onClick={() => order.status !== 'COMPLETED' && setOrderToEdit(order)}
                                disabled={order.status === 'COMPLETED'}
                                className="btn-icon"
                                style={{
                                  width: '32px',
                                  height: '32px',
                                  borderRadius: '8px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  border: '1px solid var(--border-color)',
                                  backgroundColor: 'var(--bg-surface)',
                                  color: order.status === 'COMPLETED' ? 'var(--text-muted)' : 'var(--text-main)',
                                  cursor: order.status === 'COMPLETED' ? 'not-allowed' : 'pointer',
                                  opacity: order.status === 'COMPLETED' ? 0.45 : 1,
                                }}
                                aria-label={t('workOrders.table.editTooltip', 'Edit Work Order')}
                              >
                                <Pencil size={14} />
                              </button>
                            </Tooltip>
                          )}

                          {/* Delete (Platform & Tenant Admin Only) */}
                          {canDelete && (
                            <Tooltip content={t('workOrders.deleteTooltip', 'Delete Work Order')}>
                              <button
                                type="button"
                                onClick={() => setOrderToDelete(order)}
                                className="btn-icon"
                                style={{
                                  width: '32px',
                                  height: '32px',
                                  borderRadius: '8px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  border: '1px solid var(--border-color)',
                                  backgroundColor: 'var(--bg-surface)',
                                  color: 'var(--rose-500)',
                                  cursor: 'pointer',
                                }}
                              >
                                <Trash2 size={14} />
                              </button>
                            </Tooltip>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={totalOrders}
          pageSize={pageSize}
          pageSizeOptions={[10, 25, 50, 100]}
          onPageChange={(page) => setCurrentPage(page)}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
        />
      </div>
      </>
      ) : (
        /* ─── CALENDAR VIEW ───────────────────────────────────── */
        <CalendarView
          title={t('calendar.workOrdersTitle', 'Work Orders Calendar')}
          subtitle={t('calendar.workOrdersSubtitle', 'Overview of work orders scheduled by delivery date')}
          events={orders
            .filter((o) => o.deliveryDate)
            .map((o): CalendarEvent => {
              const badge = getStatusBadge(o.status);
              return {
                id: o.id,
                date: o.deliveryDate!,
                title: o.folioNumber,
                subtitle: `${o.patient || ''} ${o.doctor?.name ? `• ${o.doctor.name}` : ''}`.trim(),
                badgeLabel: badge.label,
                badgeBg: badge.bg,
                badgeColor: badge.color,
                meta: o,
              };
            })}
          onEventClick={(ev) => {
            const order = orders.find((o) => o.id === ev.id);
            if (order) {
              setModalInitialTab('general');
              setOrderToView(order);
            }
          }}
          onListViewClick={() => setViewMode('list')}
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setCurrentPage(1);
          }}
          searchPlaceholder={t('calendar.searchWorkOrders', 'Search work orders...')}
          filterControls={
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <div className="filter-select-fluid">
                <SearchableSelect
                  options={statusOptions}
                  value={selectedStatus}
                  onChange={(val) => {
                    setSelectedStatus(val);
                    setCurrentPage(1);
                  }}
                  placeholder={t('common.status', 'Status')}
                />
              </div>
            </div>
          }
          icon={<ClipboardList size={20} />}
          loading={loading}
        />
      )}

      {/* ─── CREATE WORK ORDER MODAL ────────────────────────────── */}
      <CreateWorkOrderModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={() => {
          fetchWorkOrders();
        }}
        branchId={selectedBranch !== 'ALL' ? selectedBranch : undefined}
      />

      {/* ─── VIEW WORK ORDER MODAL ──────────────────────────────── */}
      <ViewWorkOrderModal
        workOrder={orderToView}
        isOpen={Boolean(orderToView)}
        initialTab={modalInitialTab}
        onClose={() => setOrderToView(null)}
        onOrderUpdated={fetchWorkOrders}
        onNavigateToEdit={(order) => {
          setOrderToView(null);
          setOrderToEdit(order);
        }}
      />

      {/* ─── EDIT WORK ORDER MODAL ──────────────────────────────── */}
      <EditWorkOrderModal
        workOrder={orderToEdit}
        isOpen={Boolean(orderToEdit)}
        onClose={() => setOrderToEdit(null)}
        onSuccess={fetchWorkOrders}
      />

      {/* ─── DELETE CONFIRMATION MODAL ──────────────────────────── */}
      <DeleteConfirmationModal
        isOpen={Boolean(orderToDelete)}
        onClose={() => !deleting && setOrderToDelete(null)}
        onConfirm={handleDeleteOrder}
        title={t('workOrders.deleteModal.title', 'Delete Work Order')}
        entityName={orderToDelete?.folioNumber}
        message={t('workOrders.deleteModal.confirm', {
          folio: orderToDelete?.folioNumber || '',
          defaultValue: `Are you sure you want to delete ${orderToDelete?.folioNumber || ''}?`,
        })}
        warning={t(
          'workOrders.deleteModal.warning',
          'This will delete all associated process records and notes. This action cannot be undone.',
        )}
        confirmText={t('common.delete', 'Delete')}
        loading={deleting}
        zIndex={1070}
      />

      {/* QR Code Modal */}
      {qrOrderToView && (
        <QrCodeModal
          order={qrOrderToView}
          onClose={() => setQrOrderToView(null)}
        />
      )}
    </div>
  );
};
