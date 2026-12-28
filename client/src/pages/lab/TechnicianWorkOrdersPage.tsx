import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
import {
  PageHeader,
  TableFilterBar,
  BentoCard,
  StageBadge,
  ActionWellButton,
  EmptyState,
  AppIcon,
  type StageVariant,
  type StageFilterOption,
} from '../../components/ui';

type FilterTabKey = 'ALL' | 'NOT_STARTED' | 'IN_PROGRESS_PAUSED' | 'COMPLETED';

const formatDurationDisplay = (totalSec: number) => {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
};

export const TechnicianWorkOrdersPage: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { toast } = useToast();
  const { socket } = useNotifications();

  const [orders, setOrders] = useState<WorkOrderListItem[]>([]);
  const [totalOrders, setTotalOrders] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterTabKey>('ALL');
  const [unreadChatFilter, setUnreadChatFilter] = useState(false);

  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<string | null>(null);
  const [chatWorkOrder, setChatWorkOrder] = useState<WorkOrderListItem | null>(null);
  const [unreadChatCounts, setUnreadChatCounts] = useState<Record<string, number>>({});
  const [qrWorkOrder, setQrWorkOrder] = useState<WorkOrderListItem | null>(null);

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

  const fetchOrders = useCallback(
    async (silent = false) => {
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
          workOrderService
            .getUnreadChatCounts(ids)
            .then((counts) => {
              setUnreadChatCounts(counts || {});
            })
            .catch(() => {});
        }
      } catch (err: any) {
        console.error('Failed to load technician work orders:', err);
        if (!silent) {
          toast.error(
            err?.response?.data?.message ||
              t('technician.errors.loadOrdersFailed', {
                defaultValue: 'Failed to load work orders',
              }),
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [search, activeFilter, unreadChatFilter, currentPage, pageSize, toast, t],
  );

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

  const totalUnreadOrdersCount = useMemo(
    () => Object.values(unreadChatCounts).filter((c) => c > 0).length,
    [unreadChatCounts],
  );

  const stageFilters: StageFilterOption<FilterTabKey>[] = useMemo(
    () => [
      {
        key: 'ALL',
        label: t('technician.filters.allAssigned', { defaultValue: 'All Assigned' }),
        variant: 'slate',
      },
      {
        key: 'NOT_STARTED',
        label: t('technician.filters.notStarted', { defaultValue: 'Not Started' }),
        variant: 'blue',
      },
      {
        key: 'IN_PROGRESS_PAUSED',
        label: t('technician.filters.inProgressPaused', { defaultValue: 'In Progress / Paused' }),
        variant: 'amber',
      },
      {
        key: 'COMPLETED',
        label: t('technician.filters.completed', { defaultValue: 'Completed' }),
        variant: 'emerald',
      },
    ],
    [t],
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header */}
      <PageHeader
        leadingIcon="assignment_ind"
        title={t('technician.workOrders.title', { defaultValue: 'Work Orders' })}
        subtitle={t('technician.workOrders.subtitle', {
          defaultValue: 'Manage and track your assigned process stages',
        })}
        badge={{
          label: `${totalOrders} ${t('common.assigned', 'Assigned')}`,
          variant: 'blue',
          showDot: true,
        }}
        elevated
        onRefresh={() => fetchOrders()}
        refreshing={loading}
      />

      {/* Search & Stage Filters */}
      <TableFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setCurrentPage(1);
        }}
        searchPlaceholder={t('technician.workOrders.searchPlaceholder', {
          defaultValue: 'Search by Folio, Patient or Doctor...',
        })}
        stageFilters={stageFilters}
        activeStage={activeFilter}
        onStageChange={(tab) => {
          setActiveFilter(tab);
          setCurrentPage(1);
        }}
        topRightActions={
          <button
            type="button"
            onClick={() => {
              setUnreadChatFilter((prev) => !prev);
              setCurrentPage(1);
            }}
            aria-pressed={unreadChatFilter}
            className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 rounded-sm font-label text-label-md font-semibold border transition-colors ${
              unreadChatFilter
                ? 'bg-light-error text-white border-transparent shadow-bento'
                : 'bg-light-surface text-light-on-surface border-hairline-border hover:bg-slate-well'
            }`}
          >
            <AppIcon name="chat_bubble_outline" size="md" />
            <span>{t('technician.filters.unreadChat', { defaultValue: 'Unread Chat' })}</span>
            {totalUnreadOrdersCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono font-bold tabular-nums leading-none ${
                  unreadChatFilter ? 'bg-white/25 text-white' : 'bg-light-error text-white'
                }`}
              >
                {totalUnreadOrdersCount}
              </span>
            )}
          </button>
        }
      />

      {/* Work Orders Card Grid */}
      {loading ? (
        <BentoCard className="py-14 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
          <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
          <span className="font-body text-body-sm">
            {t('common.loading', { defaultValue: 'Loading assigned work orders...' })}
          </span>
        </BentoCard>
      ) : orders.length === 0 ? (
        <BentoCard>
          <EmptyState
            icon="assignment"
            title={t('technician.workOrders.noOrdersFound', {
              defaultValue: 'No work orders found',
            })}
            description={t('technician.workOrders.noOrdersDesc', {
              defaultValue: 'There are no work orders matching this filter or search query.',
            })}
          />
        </BentoCard>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {orders.map((order) => {
              const myProcess = order.myProcess || null;
              const stepName = myProcess?.processName || '—';
              const stepStatus = myProcess?.status || 'NOT_STARTED';
              const totalSteps = Array.isArray(order.processes) ? order.processes.length : 0;
              const currentStepNumber = myProcess ? myProcess.sequence + 1 : 0;

              const priorIncomplete =
                myProcess && Array.isArray(order.processes)
                  ? order.processes.find(
                      (p) => p.sequence < myProcess.sequence && p.status !== 'COMPLETED',
                    )
                  : null;
              const isReadyToStart = Boolean(myProcess && !priorIncomplete);

              let topBorderClass = 'border-t-slate-400';
              let badgeVariant: StageVariant = 'slate';
              let statusLabel = t('technician.status.notStartedUpper', {
                defaultValue: 'NOT STARTED',
              });

              if (stepStatus === 'COMPLETED') {
                topBorderClass = 'border-t-success';
                badgeVariant = 'emerald';
                statusLabel = t('technician.status.completed', { defaultValue: 'COMPLETED' });
              } else if (stepStatus === 'IN_PROGRESS') {
                topBorderClass = 'border-t-light-primary';
                badgeVariant = 'blue';
                statusLabel = t('technician.status.inProgressUpper', {
                  defaultValue: 'IN PROGRESS',
                });
              } else if (stepStatus === 'PAUSED') {
                topBorderClass = 'border-t-warning';
                badgeVariant = 'amber';
                statusLabel = t('technician.status.pausedUpper', { defaultValue: 'PAUSED' });
              } else if (isReadyToStart) {
                topBorderClass = 'border-t-teal-500';
                badgeVariant = 'emerald';
              }

              const unread = unreadChatCounts[order.id] || 0;
              const hasOdontogramData =
                (order.odontogram?._count?.diagnostics || 0) +
                  (order.odontogram?._count?.treatments || 0) >
                0;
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
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedWorkOrderId(order.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedWorkOrderId(order.id);
                    }
                  }}
                  className={`bg-light-surface rounded-lg border border-hairline-border border-t-[3px] ${topBorderClass} p-4 sm:p-5 flex flex-col gap-3.5 shadow-bento hover:shadow-bento-lg transition-all duration-state-change cursor-pointer text-left`}
                >
                  {/* 1. Card Header: Folio + Status + Chat/Odontogram/QR Utilities + Patient */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <StageBadge variant="blue" size="sm" mono>
                          {order.folioNumber}
                        </StageBadge>
                        {order.woType === 'INTEGRATED' ||
                        Boolean(order.sourceClinicTenantId || order.sourceConnectionId) ? (
                          <StageBadge variant="violet" size="sm">
                            <span className="inline-flex items-center gap-1">
                              <AppIcon name="link" size={12} />
                              <span>{t('workOrders.woType.integrated', 'Integrated')}</span>
                            </span>
                          </StageBadge>
                        ) : (
                          <StageBadge variant="emerald" size="sm" showDot>
                            {t('workOrders.woType.local', 'Local')}
                          </StageBadge>
                        )}
                        <StageBadge variant={badgeVariant} showDot size="sm">
                          {statusLabel}
                        </StageBadge>
                      </div>

                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Tooltip
                          content={
                            unread > 0
                              ? t('workOrders.table.unreadCountTooltip', {
                                  count: unread,
                                  defaultValue: `${unread} unread messages`,
                                })
                              : t('technician.chatTooltip', { defaultValue: 'Order Chat' })
                          }
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setChatWorkOrder(order);
                              setUnreadChatCounts((prev) => ({ ...prev, [order.id]: 0 }));
                            }}
                            aria-label={t('technician.chatTooltip', { defaultValue: 'Order Chat' })}
                            className={`relative ${
                              unread > 0 ? 'ui-action-well-blue' : 'ui-action-well-slate'
                            } min-h-[34px] min-w-[34px]`}
                          >
                            <AppIcon name="chat_bubble_outline" size="md" />
                            {unread > 0 && (
                              <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-light-error text-white text-[9px] font-bold flex items-center justify-center tabular-nums leading-none">
                                {unread > 9 ? '9+' : unread}
                              </span>
                            )}
                          </button>
                        </Tooltip>

                        <Tooltip content={t('workOrders.table.odontogramTooltip')}>
                          <button
                            type="button"
                            onClick={() => navigate(`/lab/work-orders/${order.id}/odontogram`)}
                            aria-label={t('workOrders.table.odontogramTooltip')}
                            className={`${
                              hasOdontogramData ? 'ui-action-well-blue' : 'ui-action-well-slate'
                            } min-h-[34px] min-w-[34px]`}
                          >
                            <ToothIcon size={14} />
                          </button>
                        </Tooltip>

                        <Tooltip content={t('workOrders.table.qrTooltip', 'View QR Code')}>
                          <ActionWellButton
                            icon="qr_code_2"
                            variant="slate"
                            label={t('workOrders.table.qrTooltip', 'View QR Code')}
                            onClick={() => setQrWorkOrder(order)}
                          />
                        </Tooltip>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <h3
                        title={order.patient || undefined}
                        className={`m-0 font-display text-title-sm font-bold leading-snug ${
                          order.patient ? 'text-light-on-surface' : 'text-light-on-surface-variant'
                        }`}
                      >
                        {order.patient ||
                          t('technician.noPatient', { defaultValue: 'No Patient Specified' })}
                      </h3>

                      {order.repetitionActive && (
                        <StageBadge variant="violet" size="sm">
                          <span className="inline-flex items-center gap-1">
                            <AppIcon name="repeat" size="sm" />
                            {t('repetition.activeAlertTitle', {
                              count: order.repetitionCount || 1,
                              defaultValue: `Repetition Active (Cycle #${order.repetitionCount || 1})`,
                            })}
                          </span>
                        </StageBadge>
                      )}

                      {!order.repetitionActive && (order.repetitionCount || 0) > 0 && (
                        <StageBadge variant="violet" size="sm">
                          <span className="inline-flex items-center gap-1">
                            <AppIcon name="repeat" size="sm" />
                            {t('repetition.repeatedBadge', {
                              count: order.repetitionCount,
                              defaultValue: `Repeated (${order.repetitionCount}x)`,
                            })}
                          </span>
                        </StageBadge>
                      )}
                    </div>
                  </div>

                  {/* 2. Structured 2x2 Key-Value Metadata Grid */}
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 p-3 rounded-md bg-slate-well border border-hairline-border">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 font-label text-label-sm font-semibold uppercase tracking-wide text-light-on-surface-variant">
                        <AppIcon name="layers" size="sm" />
                        <span>{t('technician.prosthesis', { defaultValue: 'Prosthesis' })}</span>
                      </div>
                      <div
                        title={order.prosthesisType?.name || undefined}
                        className="font-body text-body-sm font-semibold text-light-on-surface mt-0.5 truncate"
                      >
                        {order.prosthesisType?.name || '—'}
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1 font-label text-label-sm font-semibold uppercase tracking-wide text-light-on-surface-variant">
                        <AppIcon name="stethoscope" size="sm" />
                        <span>{t('technician.doctor', { defaultValue: 'Doctor' })}</span>
                      </div>
                      <div
                        title={
                          order.doctor?.name
                            ? `${order.doctor.name}${order.doctor.clinicName ? ` (${order.doctor.clinicName})` : ''}`
                            : undefined
                        }
                        className="font-body text-body-sm font-medium text-light-on-surface mt-0.5 truncate"
                      >
                        {order.doctor?.name || '—'}
                        {order.doctor?.clinicName ? ` (${order.doctor.clinicName})` : ''}
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1 font-label text-label-sm font-semibold uppercase tracking-wide text-light-on-surface-variant">
                        <AppIcon name="inventory_2" size="sm" />
                        <span>{t('technician.boxNo', { defaultValue: 'Box No.' })}</span>
                      </div>
                      <div className="font-mono text-body-sm font-semibold text-light-on-surface mt-0.5">
                        {order.boxNumber || '—'}
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1 font-label text-label-sm font-semibold uppercase tracking-wide text-light-on-surface-variant">
                        <AppIcon name="event" size="sm" />
                        <span>{t('technician.deliveryDate', { defaultValue: 'Delivery Date' })}</span>
                      </div>
                      <div
                        className={`font-mono text-body-sm font-bold mt-0.5 tabular-nums ${
                          order.deliveryDate ? 'text-light-primary' : 'text-light-on-surface-variant'
                        }`}
                      >
                        {order.deliveryDate ? formatDate(order.deliveryDate) : '—'}
                      </div>
                    </div>
                  </div>

                  {/* 3. Assigned Process Stage Box */}
                  <div className="rounded-md p-3 bg-light-surface border border-hairline-border flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-label text-label-sm font-bold uppercase tracking-wider text-light-on-surface-variant">
                        {t('technician.myStepAssignment', { defaultValue: 'My Step Assignment' })}
                      </span>

                      <div className="flex items-center gap-1.5">
                        {stepProgressLabel && (
                          <StageBadge variant="slate" size="sm" mono>
                            {stepProgressLabel}
                          </StageBadge>
                        )}
                        {(myProcess?.totalActiveDuration || 0) > 0 && (
                          <StageBadge variant="emerald" size="sm" mono>
                            <span className="inline-flex items-center gap-1">
                              <AppIcon name="schedule" size="sm" />
                              {formatDurationDisplay(myProcess!.totalActiveDuration!)}
                            </span>
                          </StageBadge>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-body text-body-md font-bold text-light-on-surface">
                        {stepName}
                      </span>

                      {myProcess?.reworkActive && (
                        <StageBadge variant="rose" size="sm">
                          <span className="inline-flex items-center gap-1">
                            <AppIcon name="rotate_left" size="sm" />
                            {t('rework.activeAlertTitle', {
                              count: myProcess.reworkCount || 1,
                              defaultValue: `Rework Active (Cycle #${myProcess.reworkCount || 1})`,
                            })}
                          </span>
                        </StageBadge>
                      )}

                      {!myProcess?.reworkActive && (myProcess?.reworkCount || 0) > 0 && (
                        <StageBadge variant="amber" size="sm">
                          <span className="inline-flex items-center gap-1">
                            <AppIcon name="rotate_left" size="sm" />
                            {t('rework.repeatedBadge', {
                              count: myProcess.reworkCount,
                              defaultValue: `Reworked (${myProcess.reworkCount}x)`,
                            })}
                          </span>
                        </StageBadge>
                      )}
                    </div>

                    {stepStatus === 'NOT_STARTED' && !isReadyToStart && priorIncomplete && (
                      <div className="flex items-center gap-1.5 font-body text-label-md text-light-on-surface-variant mt-0.5">
                        <AppIcon name="lock" size="sm" className="shrink-0" />
                        <span>
                          {t('technician.workOrders.lockedByStep', {
                            step: priorIncomplete.processName,
                            defaultValue: `Waiting for "${priorIncomplete.processName}"`,
                          })}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* 4. Card Footer */}
                  <div className="flex items-center justify-between gap-2 flex-wrap mt-auto pt-2.5 border-t border-hairline-border">
                    <span className="font-mono text-label-md text-light-on-surface-variant tabular-nums">
                      {t('technician.createdDate', { defaultValue: 'Created' })}:{' '}
                      {formatDate(order.createdAt)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedWorkOrderId(order.id);
                      }}
                      className="inline-flex items-center gap-1 text-light-primary hover:underline font-label text-label-md font-semibold"
                    >
                      <AppIcon name="visibility" size="sm" />
                      <span>{t('technician.viewDetails', { defaultValue: 'View Details' })}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {totalOrders > 0 && (
            <BentoCard padding="none" className="overflow-hidden">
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
            </BentoCard>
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
