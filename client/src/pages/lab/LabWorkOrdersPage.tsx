import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { SearchableSelect } from '../../components/common/SearchableSelect';
import { Tooltip } from '../../components/common/Tooltip';
import { ToothIcon } from '../../components/common/ToothIcon';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { CalendarView, CalendarEvent } from '../../components/common/CalendarView';
import {
  PageHeader,
  KpiStatCard,
  TableFilterBar,
  DataTableShell,
  StageBadge,
  ActionWellButton,
  AppIcon,
  type StageVariant,
  type TableDensity,
  type StageFilterOption,
} from '../../components/ui';
import { workOrderService, WorkOrderListItem } from '../../services/workOrderService';
import { CreateWorkOrderModal } from '../../components/lab/CreateWorkOrderModal';
import { PublicWorkOrderLinkModal } from '../../components/lab/PublicWorkOrderLinkModal';
import { ViewWorkOrderModal } from '../../components/lab/ViewWorkOrderModal';
import { EditWorkOrderModal } from '../../components/lab/EditWorkOrderModal';
import { QrCodeModal } from '../../components/lab/QrCodeModal';
import { formatDate, formatCurrency } from '../../core/utils/dateUtils';
import api from '../../services/api';

type PaymentFilterValue = 'ALL' | 'PAID' | 'PARTIAL' | 'PENDING';
type WoTypeFilterValue = 'ALL' | 'LOCAL' | 'INTEGRATED';
type SortField = 'folioNumber' | 'patient' | 'totalQuote' | 'createdAt';
type SortDirection = 'asc' | 'desc';

const WORK_ORDER_STAGES = [
  'CREATED',
  'ASSIGNED',
  'IN_PROGRESS',
  'INTERNAL_VERIFICATION',
  'EXTERNAL_VERIFICATION',
  'COMPLETED',
  'CANCELLED',
] as const;

const getStatusMeta = (
  status: string,
  t: TFunction,
): {
  label: string;
  variant: StageVariant;
  icon: string;
  calendarBg: string;
  calendarColor: string;
} => {
  switch (status) {
    case 'CREATED':
      return {
        label: t('enums.workOrderStatus.CREATED', 'Created'),
        variant: 'slate',
        icon: 'radio_button_checked',
        calendarBg: 'rgba(100, 116, 139, 0.14)',
        calendarColor: '#475569',
      };
    case 'ASSIGNED':
      return {
        label: t('enums.workOrderStatus.ASSIGNED', 'Assigned'),
        variant: 'blue',
        icon: 'schedule',
        calendarBg: 'rgba(37, 99, 235, 0.14)',
        calendarColor: '#2563eb',
      };
    case 'IN_PROGRESS':
      return {
        label: t('enums.workOrderStatus.IN_PROGRESS', 'In Progress'),
        variant: 'amber',
        icon: 'play_circle',
        calendarBg: 'rgba(245, 158, 11, 0.14)',
        calendarColor: '#d97706',
      };
    case 'INTERNAL_VERIFICATION':
      return {
        label: t('enums.workOrderStatus.INTERNAL_VERIFICATION', 'Internal Verification'),
        variant: 'violet',
        icon: 'verified_user',
        calendarBg: 'rgba(124, 58, 237, 0.14)',
        calendarColor: '#7c3aed',
      };
    case 'EXTERNAL_VERIFICATION':
      return {
        label: t('enums.workOrderStatus.EXTERNAL_VERIFICATION', 'External Verification'),
        variant: 'violet',
        icon: 'clinical_notes',
        calendarBg: 'rgba(99, 102, 241, 0.14)',
        calendarColor: '#4f46e5',
      };
    case 'COMPLETED':
      return {
        label: t('enums.workOrderStatus.COMPLETED', 'Completed'),
        variant: 'emerald',
        icon: 'check_circle',
        calendarBg: 'rgba(16, 185, 129, 0.14)',
        calendarColor: '#059669',
      };
    case 'CANCELLED':
    case 'FAILED':
      return {
        label:
          status === 'FAILED'
            ? t('enums.workOrderStatus.FAILED', 'Failed')
            : t('enums.workOrderStatus.CANCELLED', 'Cancelled'),
        variant: 'rose',
        icon: 'cancel',
        calendarBg: 'rgba(225, 29, 72, 0.14)',
        calendarColor: '#e11d48',
      };
    default:
      return {
        label: status,
        variant: 'slate',
        icon: 'radio_button_checked',
        calendarBg: 'rgba(100, 116, 139, 0.12)',
        calendarColor: '#64748b',
      };
  }
};

const computePaymentSummary = (order: WorkOrderListItem) => {
  const totalQuoteNum = Number(order.totalQuote) || 0;
  const totalPaidNum =
    order.payments && order.payments.length > 0
      ? order.payments
          .filter((p) => p.status === 'SETTLED')
          .reduce((sum, p) => sum + Number(p.amount || 0), 0)
      : Number(order.initialPayment || 0);
  const isPaid = totalQuoteNum > 0 && totalPaidNum >= totalQuoteNum;
  const isPartiallyPaid = totalPaidNum > 0 && totalPaidNum < totalQuoteNum;
  const pendingAmount = Math.max(0, totalQuoteNum - totalPaidNum);
  const statusKey: Exclude<PaymentFilterValue, 'ALL'> = isPaid
    ? 'PAID'
    : isPartiallyPaid
    ? 'PARTIAL'
    : 'PENDING';

  return {
    totalQuoteNum,
    totalPaidNum,
    isPaid,
    isPartiallyPaid,
    pendingAmount,
    statusKey,
  };
};

export const LabWorkOrdersPage: React.FC = () => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { user, isTenantAdmin, isLabAdmin, isLabTechnician } = useAuth();
  const { socket } = useNotifications();

  // View & display state
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [density, setDensity] = useState<TableDensity>('standard');
  const [sortField, setSortField] = useState<SortField>('createdAt');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // Role permissions: Lab Admins and Technicians can create Work Orders; Public WO link is strictly Lab Admin only
  const canCreate = isLabAdmin || isLabTechnician;
  const canGeneratePublicWo = isLabAdmin && !isTenantAdmin && !user?.isSuperAdmin;
  const canDelete = isTenantAdmin || Boolean(user?.isSuperAdmin);

  // Data state
  const [orders, setOrders] = useState<WorkOrderListItem[]>([]);
  const [totalOrders, setTotalOrders] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [stageCounts, setStageCounts] = useState<Record<string, number>>({});

  // Filters
  const [search, setSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedBranch, setSelectedBranch] = useState('ALL');
  const [selectedPaymentStatus, setSelectedPaymentStatus] = useState<PaymentFilterValue>('ALL');
  const [selectedWoType, setSelectedWoType] = useState<WoTypeFilterValue>('ALL');
  const [unreadChatFilter, setUnreadChatFilter] = useState(false);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isPublicWoModalOpen, setIsPublicWoModalOpen] = useState(false);
  const [orderToView, setOrderToView] = useState<WorkOrderListItem | null>(null);
  const [modalInitialTab, setModalInitialTab] = useState<'general' | 'chat'>('general');
  const [unreadChatCounts, setUnreadChatCounts] = useState<Record<string, number>>({});
  const [orderToEdit, setOrderToEdit] = useState<WorkOrderListItem | null>(null);
  const [orderToDelete, setOrderToDelete] = useState<WorkOrderListItem | null>(null);
  const [qrOrderToView, setQrOrderToView] = useState<WorkOrderListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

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

  // Fetch branches for branch switcher (if Tenant Admin / Super Admin)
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

  // Fetch exact per-stage total counts from backend (branch-scoped / user-scoped)
  const fetchStageSummary = useCallback(async () => {
    try {
      const branchParam = selectedBranch !== 'ALL' ? selectedBranch : undefined;
      const woTypeParam = selectedWoType !== 'ALL' ? selectedWoType : undefined;
      const queries = [
        workOrderService.getAll({ branchId: branchParam, woType: woTypeParam, page: 1, limit: 1 }),
        ...WORK_ORDER_STAGES.map((st) =>
          workOrderService.getAll({
            status: st,
            branchId: branchParam,
            woType: woTypeParam,
            page: 1,
            limit: 1,
          }),
        ),
      ];
      const results = await Promise.allSettled(queries);
      const nextCounts: Record<string, number> = {};
      const keys = ['ALL', ...WORK_ORDER_STAGES];
      results.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
          const items = Array.isArray(res.value) ? res.value : res.value?.data || [];
          nextCounts[keys[idx]] = res.value?.meta?.total ?? items.length;
        }
      });
      setStageCounts(nextCounts);
    } catch {
      // Leave previous summary intact on silent error
    }
  }, [selectedBranch, selectedWoType]);

  useEffect(() => {
    fetchStageSummary();
  }, [fetchStageSummary]);

  // Fetch work orders
  const fetchWorkOrders = useCallback(
    async (silent = false) => {
      try {
        if (!silent) setLoading(true);
        const res = await workOrderService.getAll({
          search: search.trim() || undefined,
          status: selectedStatus !== 'ALL' ? selectedStatus : undefined,
          branchId: selectedBranch !== 'ALL' ? selectedBranch : undefined,
          woType: selectedWoType !== 'ALL' ? selectedWoType : undefined,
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

        workOrderService
          .getUnreadChatCounts()
          .then((counts) => {
            setUnreadChatCounts(counts || {});
          })
          .catch(() => {});
      } catch (err) {
        console.error('Failed to load work orders', err);
        if (!silent) toast.error(t('workOrders.alerts.loadFailed', 'Failed to load work orders'));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [
      search,
      selectedStatus,
      selectedBranch,
      selectedWoType,
      unreadChatFilter,
      currentPage,
      pageSize,
      t,
      toast,
    ],
  );

  useEffect(() => {
    fetchWorkOrders();
  }, [fetchWorkOrders]);

  // Real-time socket listener for instant WO and process status updates
  useEffect(() => {
    if (!socket) return;
    const handleRealtimeWorkOrderSync = () => {
      fetchWorkOrders(true);
      fetchStageSummary();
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
  }, [socket, fetchWorkOrders, fetchStageSummary]);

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
      fetchStageSummary();
    } finally {
      setDeleting(false);
    }
  };

  // Status Filter Options (for Calendar & dropdowns)
  const statusOptions = useMemo(
    () => [
      { value: 'ALL', label: t('common.allStatuses', 'All Statuses') },
      { value: 'CREATED', label: t('enums.workOrderStatus.CREATED', 'Created') },
      { value: 'ASSIGNED', label: t('enums.workOrderStatus.ASSIGNED', 'Assigned') },
      { value: 'IN_PROGRESS', label: t('enums.workOrderStatus.IN_PROGRESS', 'In Progress') },
      { value: 'INTERNAL_VERIFICATION', label: t('enums.workOrderStatus.INTERNAL_VERIFICATION', 'Internal Verification') },
      { value: 'EXTERNAL_VERIFICATION', label: t('enums.workOrderStatus.EXTERNAL_VERIFICATION', 'External Verification') },
      { value: 'COMPLETED', label: t('enums.workOrderStatus.COMPLETED', 'Completed') },
      { value: 'CANCELLED', label: t('enums.workOrderStatus.CANCELLED', 'Cancelled') },
    ],
    [t],
  );

  // Horizontal stage pills with real database totals
  const stageFilterOptions: StageFilterOption<string>[] = useMemo(
    () => [
      { key: 'ALL', label: t('common.all', 'All'), count: stageCounts.ALL ?? totalOrders, variant: 'slate' },
      { key: 'CREATED', label: t('enums.workOrderStatus.CREATED', 'Created'), count: stageCounts.CREATED ?? 0, variant: 'slate' },
      { key: 'ASSIGNED', label: t('enums.workOrderStatus.ASSIGNED', 'Assigned'), count: stageCounts.ASSIGNED ?? 0, variant: 'blue' },
      { key: 'IN_PROGRESS', label: t('enums.workOrderStatus.IN_PROGRESS', 'In Progress'), count: stageCounts.IN_PROGRESS ?? 0, variant: 'amber' },
      {
        key: 'INTERNAL_VERIFICATION',
        label: t('enums.workOrderStatus.INTERNAL_VERIFICATION', 'Internal Verification'),
        count: stageCounts.INTERNAL_VERIFICATION ?? 0,
        variant: 'violet',
      },
      {
        key: 'EXTERNAL_VERIFICATION',
        label: t('enums.workOrderStatus.EXTERNAL_VERIFICATION', 'External Verification'),
        count: stageCounts.EXTERNAL_VERIFICATION ?? 0,
        variant: 'violet',
      },
      { key: 'COMPLETED', label: t('enums.workOrderStatus.COMPLETED', 'Completed'), count: stageCounts.COMPLETED ?? 0, variant: 'emerald' },
      { key: 'CANCELLED', label: t('enums.workOrderStatus.CANCELLED', 'Cancelled'), count: stageCounts.CANCELLED ?? 0, variant: 'rose' },
    ],
    [t, stageCounts, totalOrders],
  );

  // Branch Filter Options
  const branchOptions = useMemo(() => {
    return [
      { value: 'ALL', label: t('common.allBranches', 'All Branches') },
      ...branches.map((b) => ({ value: b.id, label: b.name })),
    ];
  }, [branches, t]);

  // Payment Status Filter Options
  const paymentFilterOptions = useMemo(
    () => [
      { value: 'ALL', label: t('workOrders.paymentFilter.all', 'All Payments') },
      { value: 'PAID', label: t('workOrders.paymentStatus.paid', 'Paid') },
      { value: 'PARTIAL', label: t('workOrders.paymentStatus.partiallyPaid', 'Partially Paid') },
      { value: 'PENDING', label: t('workOrders.paymentStatus.pending', 'Pending') },
    ],
    [t],
  );

  // WO Origin Type Filter Options (Local vs Integrated)
  const woTypeFilterOptions = useMemo(
    () => [
      { value: 'ALL', label: t('workOrders.woTypeFilter.all', 'All WO Types') },
      { value: 'LOCAL', label: t('workOrders.woType.local', 'Local') },
      { value: 'INTEGRATED', label: t('workOrders.woType.integrated', 'Integrated') },
    ],
    [t],
  );

  const renderWoTypeBadge = (order: WorkOrderListItem) => {
    const isIntegrated = order.woType
      ? order.woType === 'INTEGRATED'
      : Boolean(order.sourceClinicTenantId || order.sourceConnectionId);

    if (isIntegrated) {
      return (
        <StageBadge variant="violet" size="sm">
          <span className="inline-flex items-center gap-1">
            <AppIcon name="link" size={12} />
            <span>{t('workOrders.woType.integrated', 'Integrated')}</span>
          </span>
        </StageBadge>
      );
    }

    return (
      <StageBadge variant="emerald" size="sm" showDot>
        {t('workOrders.woType.local', 'Local')}
      </StageBadge>
    );
  };

  // Apply optional payment status filter + sort over loaded records
  const displayedOrders = useMemo(() => {
    const filtered =
      selectedPaymentStatus === 'ALL'
        ? orders
        : orders.filter((order) => computePaymentSummary(order).statusKey === selectedPaymentStatus);

    return [...filtered].sort((a, b) => {
      const dir = sortDirection === 'asc' ? 1 : -1;
      if (sortField === 'totalQuote') {
        return ((Number(a.totalQuote) || 0) - (Number(b.totalQuote) || 0)) * dir;
      }
      if (sortField === 'createdAt') {
        return (new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()) * dir;
      }
      const valA = (sortField === 'patient' ? a.patient : a.folioNumber) || '';
      const valB = (sortField === 'patient' ? b.patient : b.folioNumber) || '';
      return valA.localeCompare(valB) * dir;
    });
  }, [orders, selectedPaymentStatus, sortField, sortDirection]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'createdAt' ? 'desc' : 'asc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <AppIcon name="unfold_more" size="sm" className="text-light-on-surface-variant/60" />;
    }
    return (
      <AppIcon
        name={sortDirection === 'asc' ? 'arrow_upward' : 'arrow_downward'}
        size="sm"
        className="text-light-primary"
      />
    );
  };

  const cellPad = density === 'compact' ? 'px-3.5 py-2' : 'px-4 py-3.5';
  const showBranchCol = isTenantAdmin || Boolean(user?.isSuperAdmin) || branches.length > 1;
  const totalStageAll = stageCounts.ALL ?? totalOrders;
  const verificationsCount =
    (stageCounts.INTERNAL_VERIFICATION ?? 0) + (stageCounts.EXTERNAL_VERIFICATION ?? 0);

  const renderOrderActions = (order: WorkOrderListItem, fullTouchMobile = false) => {
    const diagCount = order.odontogram?._count?.diagnostics || 0;
    const treatCount = order.odontogram?._count?.treatments || 0;
    const hasOdontogramData = Boolean(order.odontogram?.id) && diagCount + treatCount > 0;
    const odontogramTooltip =
      diagCount + treatCount > 0
        ? t('workOrders.table.odontogramSummaryTooltip', {
            diagnostics: diagCount,
            treatments: treatCount,
          })
        : t('workOrders.table.odontogramTooltip', 'Work Order Odontogram');
    const unread = unreadChatCounts[order.id] || 0;
    const chatTooltip =
      unread > 0
        ? t('workOrders.table.unreadCountTooltip', {
            count: unread,
            defaultValue: `${unread} unread messages`,
          })
        : t('workOrders.table.chatTooltip', 'Order Chat');

    const btnDim = fullTouchMobile ? 'min-h-[40px] min-w-[40px]' : '';

    return (
      <div className="inline-flex items-center gap-1.5 flex-wrap">
        <Tooltip content={t('workOrders.table.viewTooltip', 'View Work Order Details')}>
          <ActionWellButton
            icon="visibility"
            variant="blue"
            label={t('workOrders.table.viewTooltip', 'View Work Order Details')}
            className={btnDim}
            onClick={() => {
              setModalInitialTab('general');
              setOrderToView(order);
            }}
          />
        </Tooltip>

        <Tooltip content={odontogramTooltip}>
          <button
            type="button"
            onClick={() => navigate(`/lab/work-orders/${order.id}/odontogram`)}
            aria-label={t('workOrders.table.odontogramTooltip', 'Work Order Odontogram')}
            className={`${
              hasOdontogramData ? 'ui-action-well-emerald' : 'ui-action-well-slate'
            } min-h-[36px] min-w-[36px] sm:min-h-[32px] sm:min-w-[32px] ${btnDim}`.trim()}
          >
            <ToothIcon size={14} />
          </button>
        </Tooltip>

        <Tooltip content={chatTooltip}>
          <button
            type="button"
            onClick={() => {
              setModalInitialTab('chat');
              setOrderToView(order);
              setUnreadChatCounts((prev) => ({ ...prev, [order.id]: 0 }));
            }}
            aria-label={t('workOrders.table.chatTooltip', 'Order Chat')}
            className={`relative ${
              unread > 0 ? 'ui-action-well-blue' : 'ui-action-well-slate'
            } min-h-[36px] min-w-[36px] sm:min-h-[32px] sm:min-w-[32px] ${btnDim}`.trim()}
          >
            <AppIcon name="chat_bubble_outline" size="md" />
            {unread > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-light-error text-white text-[9px] font-bold flex items-center justify-center shadow-sm tabular-nums leading-none">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </button>
        </Tooltip>

        <Tooltip content={t('workOrders.table.qrTooltip', 'View QR Code')}>
          <ActionWellButton
            icon="qr_code_2"
            variant="slate"
            label={t('workOrders.table.qrTooltip', 'View QR Code')}
            className={btnDim}
            onClick={() => setQrOrderToView(order)}
          />
        </Tooltip>

        {isLabAdmin && (
          <Tooltip
            content={
              order.status === 'COMPLETED'
                ? t(
                    'workOrders.table.cannotEditCompleted',
                    'Completed Work Orders cannot be edited (view only)',
                  )
                : t('workOrders.table.editTooltip', 'Edit Work Order')
            }
          >
            <ActionWellButton
              icon="edit"
              variant="blue"
              label={t('workOrders.table.editTooltip', 'Edit Work Order')}
              disabled={order.status === 'COMPLETED'}
              className={`${btnDim} ${
                order.status === 'COMPLETED' ? 'opacity-45 cursor-not-allowed' : ''
              }`.trim()}
              onClick={() => order.status !== 'COMPLETED' && setOrderToEdit(order)}
            />
          </Tooltip>
        )}

        {canDelete && (
          <Tooltip content={t('workOrders.deleteTooltip', 'Delete Work Order')}>
            <ActionWellButton
              icon="delete"
              variant="rose"
              label={t('workOrders.deleteTooltip', 'Delete Work Order')}
              className={btnDim}
              onClick={() => setOrderToDelete(order)}
            />
          </Tooltip>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header */}
      <PageHeader
        leadingIcon="assignment"
        title={t('workOrders.pageTitle', 'Work Orders')}
        subtitle={t(
          'workOrders.pageSubtitle',
          'Manage and track dental lab work order production processes',
        )}
        badge={{
          label: t('workOrders.liveProductionCore', 'Live Production Core'),
          variant: 'emerald',
          showDot: true,
        }}
        elevated
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="ui-btn-secondary"
              onClick={() => setViewMode(viewMode === 'list' ? 'calendar' : 'list')}
            >
              <AppIcon
                name={viewMode === 'list' ? 'calendar_month' : 'view_list'}
                size="md"
              />
              <span>
                {viewMode === 'list'
                  ? t('calendar.calendarView', 'Calendar View')
                  : t('calendar.listView', 'List View')}
              </span>
            </button>

            {canGeneratePublicWo && (
              <button
                type="button"
                className="ui-btn-secondary"
                onClick={() => setIsPublicWoModalOpen(true)}
              >
                <AppIcon name="link" size="md" />
                <span>{t('workOrders.publicLinkBtn', 'Public WO')}</span>
              </button>
            )}

            {canCreate ? (
              <button
                type="button"
                className="ui-btn-primary"
                onClick={() => setIsCreateModalOpen(true)}
              >
                <AppIcon name="add" size="md" />
                <span>{t('workOrders.newWorkOrderBtn', 'New Work Order')}</span>
              </button>
            ) : (
              <Tooltip
                content={t(
                  'workOrders.adminOnlyCreateNotice',
                  'Only Lab Administrators and Technicians can create Work Orders.',
                )}
              >
                <span className="inline-block">
                  <button
                    type="button"
                    disabled
                    className="ui-btn-secondary opacity-60 cursor-not-allowed"
                  >
                    <AppIcon name="add" size="md" />
                    <span>{t('workOrders.newWorkOrderBtn', 'New Work Order')}</span>
                  </button>
                </span>
              </Tooltip>
            )}
          </div>
        }
      />

      {viewMode === 'list' ? (
        <>
          {/* 4-Card KPI Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            <KpiStatCard
              label={t('workOrders.stats.total', 'Total Orders')}
              value={totalStageAll}
              icon="assignment"
              variant="blue"
              pill={{ label: t('workOrders.allActive', 'All Records'), variant: 'blue' }}
              footerLeft={`${t('enums.workOrderStatus.CREATED', 'Created')}: ${stageCounts.CREATED ?? 0}`}
              footerRight={`${t('enums.workOrderStatus.ASSIGNED', 'Assigned')}: ${stageCounts.ASSIGNED ?? 0}`}
              onClick={() => {
                setSelectedStatus('ALL');
                setCurrentPage(1);
              }}
            />

            <KpiStatCard
              label={t('workOrders.stats.inProgress', 'In Progress')}
              value={
                stageCounts.IN_PROGRESS ??
                orders.filter((o) => o.status === 'IN_PROGRESS').length
              }
              icon="play_circle"
              variant="amber"
              pill={{ label: t('workOrders.stats.activeProduction', 'Production'), variant: 'amber' }}
              footerLeft={t('workOrders.stats.techSteps', 'Active lab bench')}
              footerRight={`${stageCounts.ASSIGNED ?? 0} ${t('enums.workOrderStatus.ASSIGNED', 'Assigned')}`}
              onClick={() => {
                setSelectedStatus('IN_PROGRESS');
                setCurrentPage(1);
              }}
            />

            <KpiStatCard
              label={t('workOrders.stats.verifications', 'Verifications')}
              value={
                verificationsCount ||
                orders.filter(
                  (o) =>
                    o.status === 'INTERNAL_VERIFICATION' ||
                    o.status === 'EXTERNAL_VERIFICATION',
                ).length
              }
              icon="verified_user"
              variant="violet"
              pill={{ label: t('workOrders.stats.qcQueue', 'QC Queue'), variant: 'violet' }}
              footerLeft={`${stageCounts.INTERNAL_VERIFICATION ?? 0} ${t('labDashboard.internal', 'Internal')}`}
              footerRight={`${stageCounts.EXTERNAL_VERIFICATION ?? 0} ${t('labDashboard.external', 'External')}`}
              onClick={() => {
                setSelectedStatus('INTERNAL_VERIFICATION');
                setCurrentPage(1);
              }}
            />

            <KpiStatCard
              label={t('workOrders.stats.completed', 'Completed')}
              value={
                stageCounts.COMPLETED ??
                orders.filter((o) => o.status === 'COMPLETED').length
              }
              icon="task_alt"
              variant="emerald"
              pill={{ label: t('common.completed', 'Completed'), variant: 'emerald' }}
              footerLeft={t('workOrders.stats.readyDelivery', 'Finished orders')}
              footerRight={`${stageCounts.CANCELLED ?? 0} ${t('enums.workOrderStatus.CANCELLED', 'Cancelled')}`}
              onClick={() => {
                setSelectedStatus('COMPLETED');
                setCurrentPage(1);
              }}
            />
          </div>

          {/* Filter & Stage Tabs Bar */}
          <TableFilterBar
            searchValue={search}
            onSearchChange={(val) => {
              setSearch(val);
              setCurrentPage(1);
            }}
            searchPlaceholder={t(
              'workOrders.searchPlaceholder',
              'Search by folio, patient, doctor, box...',
            )}
            topRightActions={
              <>
                <button
                  type="button"
                  onClick={() => {
                    setUnreadChatFilter((prev) => !prev);
                    setCurrentPage(1);
                  }}
                  aria-pressed={unreadChatFilter}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 rounded-sm font-label text-label-md font-semibold border transition-colors ${
                    unreadChatFilter
                      ? 'bg-light-primary text-light-on-primary border-transparent shadow-bento'
                      : 'bg-light-surface text-light-on-surface border-hairline-border hover:bg-slate-well'
                  }`}
                >
                  <span className="relative inline-flex items-center">
                    <AppIcon name="chat_bubble_outline" size="md" />
                    {totalUnreadOrdersCount > 0 && !unreadChatFilter && (
                      <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-light-error" />
                    )}
                  </span>
                  <span>{t('workOrders.filters.unreadChat', 'Unread Chat')}</span>
                  {totalUnreadOrdersCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono font-bold tabular-nums leading-none ${
                        unreadChatFilter
                          ? 'bg-white/20 text-white'
                          : 'bg-light-error text-white'
                      }`}
                    >
                      {totalUnreadOrdersCount}
                    </span>
                  )}
                </button>

                <Tooltip content={t('common.refresh', 'Refresh')}>
                  <button
                    type="button"
                    onClick={() => {
                      fetchWorkOrders();
                      fetchStageSummary();
                    }}
                    className="ui-btn-icon"
                    aria-label={t('common.refresh', 'Refresh')}
                  >
                    <AppIcon
                      name="refresh"
                      size="lg"
                      className={loading ? 'animate-spin text-light-primary' : ''}
                    />
                  </button>
                </Tooltip>
              </>
            }
            stageFilters={stageFilterOptions}
            activeStage={selectedStatus}
            onStageChange={(stage) => {
              setSelectedStatus(stage);
              setCurrentPage(1);
            }}
            dropdownFilters={
              <>
                {(isTenantAdmin || user?.isSuperAdmin) && branches.length > 0 && (
                  <div className="w-full sm:w-[205px]">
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

                <div className="w-full sm:w-[175px]">
                  <SearchableSelect
                    options={woTypeFilterOptions}
                    value={selectedWoType}
                    onChange={(val) => {
                      setSelectedWoType((val as WoTypeFilterValue) || 'ALL');
                      setCurrentPage(1);
                    }}
                    placeholder={t('workOrders.woTypeFilter.placeholder', 'WO Type')}
                  />
                </div>

                <div className="w-full sm:w-[185px]">
                  <SearchableSelect
                    options={paymentFilterOptions}
                    value={selectedPaymentStatus}
                    onChange={(val) =>
                      setSelectedPaymentStatus((val as PaymentFilterValue) || 'ALL')
                    }
                    placeholder={t('workOrders.table.paymentStatus', 'Payment Status')}
                  />
                </div>
              </>
            }
            density={density}
            onDensityChange={setDensity}
          />

          {/* Work Orders Table + Mobile Stacked Cards + Rule-11 Pagination */}
          <DataTableShell
            loading={loading}
            isEmpty={displayedOrders.length === 0}
            emptyState={{
              icon: 'assignment',
              title: t('workOrders.table.noOrdersTitle', 'No Work Orders Found'),
              description: canCreate
                ? t(
                    'workOrders.table.noOrdersLabAdminDesc',
                    'Get started by creating your first dental lab work order.',
                  )
                : t(
                    'workOrders.table.noOrdersDesc',
                    'No work orders currently match the selected criteria.',
                  ),
              action: canCreate ? (
                <button
                  type="button"
                  className="ui-btn-primary"
                  onClick={() => setIsCreateModalOpen(true)}
                >
                  <AppIcon name="add" size="md" />
                  <span>{t('workOrders.newWorkOrderBtn', 'New Work Order')}</span>
                </button>
              ) : undefined,
            }}
            pagination={{
              currentPage,
              totalPages,
              totalItems: totalOrders,
              pageSize,
              pageSizeOptions: [10, 25, 50, 100],
              onPageChange: (page) => setCurrentPage(page),
              onPageSizeChange: (size) => {
                setPageSize(size);
                setCurrentPage(1);
              },
            }}
            mobileCards={displayedOrders.map((order) => {
              const statusMeta = getStatusMeta(order.status, t);
              const pay = computePaymentSummary(order);
              const payVariant: StageVariant = pay.isPaid
                ? 'emerald'
                : pay.isPartiallyPaid
                ? 'amber'
                : 'slate';
              const payLabel = pay.isPaid
                ? t('workOrders.paymentStatus.paid', 'Paid')
                : pay.isPartiallyPaid
                ? t('workOrders.paymentStatus.partiallyPaid', 'Partially Paid')
                : t('workOrders.paymentStatus.pending', 'Pending');

              return (
                <div key={order.id} className="p-4 space-y-3 bg-light-surface">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-body-md font-bold text-light-primary">
                          {order.folioNumber}
                        </span>
                        {renderWoTypeBadge(order)}
                        {order.boxNumber && (
                          <StageBadge variant="slate" size="sm" mono>
                            {order.boxNumber}
                          </StageBadge>
                        )}
                        {showBranchCol && (order.branch?.code || order.branch?.name) && (
                          <StageBadge variant="blue" size="sm" mono>
                            {order.branch.code || order.branch.name}
                          </StageBadge>
                        )}
                      </div>
                      <p className="font-display text-title-sm font-semibold text-light-on-surface mt-1 truncate">
                        {order.patient || '—'}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                        {order.doctor?.name || '—'}
                        {order.doctor?.clinicName ? ` · ${order.doctor.clinicName}` : ''}
                      </p>
                    </div>
                    <StageBadge variant={statusMeta.variant} showDot size="sm">
                      {statusMeta.label}
                    </StageBadge>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-hairline-border text-body-sm">
                    <div>
                      <span className="block text-label-sm uppercase font-semibold text-light-on-surface-variant">
                        {t('workOrders.table.quotedPrice', 'Quoted Price')}
                      </span>
                      <span className="font-mono font-bold tabular-nums text-light-on-surface">
                        {order.totalQuote !== null && order.totalQuote !== undefined
                          ? formatCurrency(Number(order.totalQuote), undefined, i18n.language)
                          : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-label-sm uppercase font-semibold text-light-on-surface-variant">
                        {t('workOrders.table.paymentStatus', 'Payment Status')}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                        <StageBadge variant={payVariant} size="sm">
                          {payLabel}
                        </StageBadge>
                        {pay.isPartiallyPaid && (
                          <span className="font-mono text-label-sm font-bold text-light-error tabular-nums">
                            -{formatCurrency(pay.pendingAmount, undefined, i18n.language)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div>
                      <span className="block text-label-sm uppercase font-semibold text-light-on-surface-variant">
                        {t('workOrders.table.createdBy', 'Created By')}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-light-on-surface font-medium truncate">
                          {order.createdByDoctor?.name || order.createdBy?.name || '—'}
                        </span>
                        {(order.createdByDoctorId || order.createdBy?.isDoctor) && (
                          <StageBadge variant="blue" size="sm">
                            {t('workOrders.createdByDoctorBadge', 'Doctor')}
                          </StageBadge>
                        )}
                      </div>
                    </div>
                    <div>
                      <span className="block text-label-sm uppercase font-semibold text-light-on-surface-variant">
                        {t('workOrders.table.createdAt', 'Created At')}
                      </span>
                      <span className="font-mono text-label-md text-light-on-surface-variant tabular-nums">
                        {order.createdAt ? formatDate(order.createdAt) : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-hairline-border flex items-center justify-between gap-2">
                    {renderOrderActions(order, true)}
                  </div>
                </div>
              );
            })}
          >
            <table className="w-full min-w-[1060px] border-collapse">
              <thead>
                <tr className="bg-slate-well border-b border-hairline-border text-left">
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    <button
                      type="button"
                      onClick={() => handleSort('folioNumber')}
                      className="inline-flex items-center gap-1 hover:text-light-on-surface transition-colors"
                    >
                      <span>{t('workOrders.table.folio', 'Folio')}</span>
                      {renderSortIcon('folioNumber')}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant whitespace-nowrap">
                    {t('workOrders.table.woType', 'WO Type')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    <button
                      type="button"
                      onClick={() => handleSort('patient')}
                      className="inline-flex items-center gap-1 hover:text-light-on-surface transition-colors"
                    >
                      <span>{t('workOrders.table.patient', 'Patient')}</span>
                      {renderSortIcon('patient')}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('workOrders.table.doctor', 'Doctor')}
                  </th>
                  {showBranchCol && (
                    <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                      {t('common.branch', 'Branch')}
                    </th>
                  )}
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('workOrders.table.status', 'Status')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('workOrders.table.paymentStatus', 'Payment Status')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    <button
                      type="button"
                      onClick={() => handleSort('totalQuote')}
                      className="inline-flex items-center gap-1 hover:text-light-on-surface transition-colors"
                    >
                      <span>{t('workOrders.table.quotedPrice', 'Quoted Price')}</span>
                      {renderSortIcon('totalQuote')}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('workOrders.table.createdBy', 'Created By')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    <button
                      type="button"
                      onClick={() => handleSort('createdAt')}
                      className="inline-flex items-center gap-1 hover:text-light-on-surface transition-colors"
                    >
                      <span>{t('workOrders.table.createdAt', 'Created At')}</span>
                      {renderSortIcon('createdAt')}
                    </button>
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                    {t('common.actions', 'Actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline-border">
                {displayedOrders.map((order) => {
                  const statusMeta = getStatusMeta(order.status, t);
                  const pay = computePaymentSummary(order);
                  const payVariant: StageVariant = pay.isPaid
                    ? 'emerald'
                    : pay.isPartiallyPaid
                    ? 'amber'
                    : 'slate';
                  const payLabel = pay.isPaid
                    ? t('workOrders.paymentStatus.paid', 'Paid')
                    : pay.isPartiallyPaid
                    ? t('workOrders.paymentStatus.partiallyPaid', 'Partially Paid')
                    : t('workOrders.paymentStatus.pending', 'Pending');

                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-slate-well/60 transition-colors duration-state-change"
                    >
                      {/* 1. Folio */}
                      <td className={cellPad}>
                        <div className="flex flex-col items-start gap-1">
                          <span className="font-mono text-body-md font-bold text-light-primary tabular-nums">
                            {order.folioNumber}
                          </span>
                          {order.boxNumber && (
                            <StageBadge variant="slate" size="sm" mono>
                              {order.boxNumber}
                            </StageBadge>
                          )}
                        </div>
                      </td>

                      {/* 2. WO Type (Local vs Integrated) */}
                      <td className={`${cellPad} whitespace-nowrap`}>
                        {renderWoTypeBadge(order)}
                      </td>

                      {/* 3. Patient */}
                      <td className={cellPad}>
                        <div className="font-body text-body-md font-semibold text-light-on-surface">
                          {order.patient || '—'}
                        </div>
                        {order.fileNumber && (
                          <div className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                            {t('workOrders.file', 'File')}: {order.fileNumber}
                          </div>
                        )}
                      </td>

                      {/* 3. Doctor */}
                      <td className={cellPad}>
                        <div className="font-body text-body-md font-medium text-light-on-surface">
                          {order.doctor?.name || '—'}
                        </div>
                        {order.doctor?.clinicName && (
                          <div className="font-body text-label-sm text-light-on-surface-variant mt-0.5">
                            {order.doctor.clinicName}
                          </div>
                        )}
                      </td>

                      {/* 4. Branch */}
                      {showBranchCol && (
                        <td className={cellPad}>
                          {order.branch?.code || order.branch?.name ? (
                            <StageBadge variant="slate" size="sm" mono>
                              {order.branch.code || order.branch.name}
                            </StageBadge>
                          ) : (
                            <span className="text-light-on-surface-variant">—</span>
                          )}
                        </td>
                      )}

                      {/* 5. Status */}
                      <td className={cellPad}>
                        <StageBadge variant={statusMeta.variant} showDot size="sm">
                          {statusMeta.label}
                        </StageBadge>
                      </td>

                      {/* 6. Payment Status */}
                      <td className={cellPad}>
                        <div className="inline-flex flex-col items-start gap-1">
                          <StageBadge variant={payVariant} size="sm">
                            {payLabel}
                          </StageBadge>
                          {pay.isPartiallyPaid && (
                            <span className="font-mono text-label-sm font-bold text-light-error tabular-nums">
                              -{formatCurrency(pay.pendingAmount, undefined, i18n.language)}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 7. Quoted Price */}
                      <td className={cellPad}>
                        <span className="font-mono text-body-md font-bold text-light-on-surface tabular-nums whitespace-nowrap">
                          {order.totalQuote !== null && order.totalQuote !== undefined
                            ? formatCurrency(Number(order.totalQuote), undefined, i18n.language)
                            : '—'}
                        </span>
                      </td>

                      {/* 8. Created By */}
                      <td className={cellPad}>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-body text-body-sm font-medium text-light-on-surface">
                            {order.createdByDoctor?.name || order.createdBy?.name || '—'}
                          </span>
                          {(order.createdByDoctorId || order.createdBy?.isDoctor) && (
                            <StageBadge variant="blue" size="sm">
                              {t('workOrders.createdByDoctorBadge', 'Doctor')}
                            </StageBadge>
                          )}
                        </div>
                      </td>

                      {/* 9. Created At */}
                      <td className={cellPad}>
                        <span className="font-mono text-label-md text-light-on-surface-variant whitespace-nowrap tabular-nums">
                          {order.createdAt ? formatDate(order.createdAt) : '—'}
                        </span>
                      </td>

                      {/* 10. Actions */}
                      <td className={`${cellPad} text-right`}>
                        {renderOrderActions(order)}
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
          title={t('calendar.workOrdersTitle', 'Work Orders Calendar')}
          subtitle={t(
            'calendar.workOrdersSubtitle',
            'Overview of work orders scheduled by delivery date',
          )}
          events={orders
            .filter((o) => o.deliveryDate)
            .map((o): CalendarEvent => {
              const statusMeta = getStatusMeta(o.status, t);
              return {
                id: o.id,
                date: o.deliveryDate!,
                title: o.folioNumber,
                subtitle: `${o.patient || ''} ${o.doctor?.name ? `• ${o.doctor.name}` : ''}`.trim(),
                badgeLabel: statusMeta.label,
                badgeBg: statusMeta.calendarBg,
                badgeColor: statusMeta.calendarColor,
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
            <div className="flex flex-wrap gap-2">
              <div className="min-w-[180px]">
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
          icon={<AppIcon name="assignment" size="lg" />}
          loading={loading}
        />
      )}

      {/* Create Work Order Modal */}
      <CreateWorkOrderModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={() => {
          fetchWorkOrders();
          fetchStageSummary();
        }}
        branchId={selectedBranch !== 'ALL' ? selectedBranch : undefined}
      />

      {/* Public Work Order Link Modal (Strictly Lab Admin only) */}
      {canGeneratePublicWo && (
        <PublicWorkOrderLinkModal
          isOpen={isPublicWoModalOpen}
          onClose={() => setIsPublicWoModalOpen(false)}
        />
      )}

      {/* View Work Order Modal */}
      <ViewWorkOrderModal
        workOrder={orderToView}
        isOpen={Boolean(orderToView)}
        initialTab={modalInitialTab}
        onClose={() => setOrderToView(null)}
        onOrderUpdated={() => {
          fetchWorkOrders();
          fetchStageSummary();
        }}
        onNavigateToEdit={(order) => {
          setOrderToView(null);
          setOrderToEdit(order);
        }}
      />

      {/* Edit Work Order Modal */}
      <EditWorkOrderModal
        workOrder={orderToEdit}
        isOpen={Boolean(orderToEdit)}
        onClose={() => setOrderToEdit(null)}
        onSuccess={() => {
          fetchWorkOrders();
          fetchStageSummary();
        }}
      />

      {/* Delete Confirmation Modal */}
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
