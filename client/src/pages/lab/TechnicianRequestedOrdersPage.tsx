import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useToast } from '../../core/context/ToastContext';
import { SearchableSelect } from '../../components/common/SearchableSelect';
import { Tooltip } from '../../components/common/Tooltip';
import { ToothIcon } from '../../components/common/ToothIcon';
import { workOrderService, WorkOrderListItem } from '../../services/workOrderService';
import { TechnicianCreateWorkOrderModal } from '../../components/lab/TechnicianCreateWorkOrderModal';
import { ViewWorkOrderModal } from '../../components/lab/ViewWorkOrderModal';
import { formatDate } from '../../core/utils/dateUtils';
import {
  PageHeader,
  TableFilterBar,
  DataTableShell,
  StageBadge,
  ActionWellButton,
  AppIcon,
  type StageVariant,
} from '../../components/ui';

const getRequestedStatusMeta = (
  status: string,
  t: TFunction,
): { label: string; variant: StageVariant } => {
  switch (status) {
    case 'CREATED':
      return { label: t('enums.workOrderStatus.CREATED', 'Created'), variant: 'slate' };
    case 'ASSIGNED':
      return { label: t('enums.workOrderStatus.ASSIGNED', 'Assigned'), variant: 'blue' };
    case 'IN_PROGRESS':
      return { label: t('enums.workOrderStatus.IN_PROGRESS', 'In Progress'), variant: 'amber' };
    case 'INTERNAL_VERIFICATION':
      return {
        label: t('enums.workOrderStatus.INTERNAL_VERIFICATION', 'Internal Verification'),
        variant: 'violet',
      };
    case 'EXTERNAL_VERIFICATION':
      return {
        label: t('enums.workOrderStatus.EXTERNAL_VERIFICATION', 'External Verification'),
        variant: 'violet',
      };
    case 'COMPLETED':
      return { label: t('enums.workOrderStatus.COMPLETED', 'Completed'), variant: 'emerald' };
    case 'CANCELLED':
      return { label: t('enums.workOrderStatus.CANCELLED', 'Cancelled'), variant: 'rose' };
    default:
      return { label: status, variant: 'slate' };
  }
};

export const TechnicianRequestedOrdersPage: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { toast } = useToast();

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

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [orderToView, setOrderToView] = useState<WorkOrderListItem | null>(null);

  // Fetch requested work orders (filtered to logged-in user's requested orders)
  const fetchRequestedOrders = useCallback(async () => {
    try {
      setLoading(true);
      const res = await workOrderService.getAll({
        search: search.trim() || undefined,
        status: selectedStatus !== 'ALL' ? selectedStatus : undefined,
        myRequestedOnly: true,
        page: currentPage,
        limit: pageSize,
      });
      const items = Array.isArray(res) ? res : res?.data || [];
      const total = res?.meta?.total ?? items.length;
      const pages = res?.meta?.totalPages ?? 1;
      setOrders(items);
      setTotalOrders(total);
      setTotalPages(pages);
    } catch (err) {
      console.error('Failed to load requested work orders', err);
      toast.error(
        t('technician.errors.loadOrdersFailed', 'Failed to load requested work orders'),
      );
    } finally {
      setLoading(false);
    }
  }, [search, selectedStatus, currentPage, pageSize, t, toast]);

  // Debounce search / filter changes
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchRequestedOrders();
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchRequestedOrders]);

  const statusOptions = useMemo(
    () => [
      { value: 'ALL', label: t('technician.requestedOrders.allStatuses', 'All Statuses') },
      { value: 'CREATED', label: t('enums.workOrderStatus.CREATED', 'Created') },
      { value: 'ASSIGNED', label: t('enums.workOrderStatus.ASSIGNED', 'Assigned') },
      { value: 'IN_PROGRESS', label: t('enums.workOrderStatus.IN_PROGRESS', 'In Progress') },
      {
        value: 'INTERNAL_VERIFICATION',
        label: t('enums.workOrderStatus.INTERNAL_VERIFICATION', 'Internal Verification'),
      },
      {
        value: 'EXTERNAL_VERIFICATION',
        label: t('enums.workOrderStatus.EXTERNAL_VERIFICATION', 'External Verification'),
      },
      { value: 'COMPLETED', label: t('enums.workOrderStatus.COMPLETED', 'Completed') },
    ],
    [t],
  );

  const renderRowActions = (wo: WorkOrderListItem) => {
    const hasOdontogram =
      (wo.odontogram?._count?.diagnostics || 0) + (wo.odontogram?._count?.treatments || 0) > 0;

    return (
      <div className="inline-flex items-center gap-1.5">
        <Tooltip content={t('technician.requestedOrders.table.viewDetails', 'View Details')}>
          <ActionWellButton
            icon="visibility"
            variant="blue"
            label={t('technician.requestedOrders.table.viewDetails', 'View Details')}
            onClick={() => setOrderToView(wo)}
          />
        </Tooltip>

        <Tooltip content={t('workOrders.table.odontogramTooltip')}>
          <button
            type="button"
            onClick={() => navigate(`/lab/work-orders/${wo.id}/odontogram`)}
            aria-label={t('workOrders.table.odontogramTooltip')}
            className={`${
              hasOdontogram ? 'ui-action-well-blue' : 'ui-action-well-slate'
            } min-h-[36px] min-w-[36px] sm:min-h-[32px] sm:min-w-[32px]`}
          >
            <ToothIcon size={15} />
          </button>
        </Tooltip>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header */}
      <PageHeader
        leadingIcon="pending_actions"
        title={t('technician.requestedOrders.title', 'Requested Orders')}
        subtitle={t(
          'technician.requestedOrders.subtitle',
          'Track and manage dental work orders you requested',
        )}
        badge={{
          label: `${totalOrders} ${t('common.total', 'Total')}`,
          variant: 'blue',
          showDot: true,
        }}
        elevated
        onRefresh={fetchRequestedOrders}
        refreshing={loading}
        actions={
          <button
            type="button"
            onClick={() => setIsCreateModalOpen(true)}
            className="ui-btn-primary"
          >
            <AppIcon name="add" size="md" />
            <span>{t('technician.requestedOrders.newRequestBtn', 'New Request')}</span>
          </button>
        }
      />

      {/* Search & Filter Bar */}
      <TableFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setCurrentPage(1);
        }}
        searchPlaceholder={t(
          'technician.requestedOrders.searchPlaceholder',
          'Search by folio, patient, doctor, box...',
        )}
        topRightActions={
          <div className="min-w-[190px] sm:w-[220px]">
            <SearchableSelect
              options={statusOptions}
              value={selectedStatus}
              onChange={(val) => {
                setSelectedStatus(val);
                setCurrentPage(1);
              }}
              placeholder={t('technician.requestedOrders.allStatuses', 'All Statuses')}
            />
          </div>
        }
      />

      {/* Table + Mobile Cards + Rule-11 Pagination */}
      <DataTableShell
        loading={loading}
        isEmpty={orders.length === 0}
        emptyState={{
          icon: 'pending_actions',
          title: t('technician.requestedOrders.noOrdersFound', 'No requested orders found'),
          description: t(
            'technician.requestedOrders.noOrdersDesc',
            'You have not submitted any work order requests yet, or none match your search.',
          ),
          action: (
            <button
              type="button"
              onClick={() => setIsCreateModalOpen(true)}
              className="ui-btn-primary"
            >
              <AppIcon name="add" size="md" />
              <span>
                {t('technician.requestedOrders.submitFirstRequest', 'Submit New Request')}
              </span>
            </button>
          ),
        }}
        pagination={{
          currentPage,
          totalPages,
          totalItems: totalOrders,
          pageSize,
          pageSizeOptions: [10, 25, 50, 100],
          onPageChange: (p) => setCurrentPage(p),
          onPageSizeChange: (sz) => {
            setPageSize(sz);
            setCurrentPage(1);
          },
        }}
        mobileCards={orders.map((wo) => {
          const statusMeta = getRequestedStatusMeta(wo.status, t);

          return (
            <div key={wo.id} className="p-4 space-y-3 bg-light-surface">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-body-md font-bold text-light-primary tabular-nums">
                      {wo.folioNumber}
                    </span>
                    {wo.boxNumber && (
                      <StageBadge variant="slate" size="sm" mono>
                        Box: {wo.boxNumber}
                      </StageBadge>
                    )}
                    {wo.fileNumber && (
                      <StageBadge variant="slate" size="sm" mono>
                        File: {wo.fileNumber}
                      </StageBadge>
                    )}
                  </div>
                  <p className="font-display text-title-sm font-semibold text-light-on-surface mt-1 truncate">
                    {wo.patient || '—'}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                    {wo.doctor?.name || '—'}
                    {wo.doctor?.clinicName ? ` · ${wo.doctor.clinicName}` : ''}
                  </p>
                </div>
                <StageBadge variant={statusMeta.variant} showDot size="sm">
                  {statusMeta.label}
                </StageBadge>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-hairline-border text-body-sm">
                <div>
                  <span className="block text-label-sm uppercase font-semibold text-light-on-surface-variant">
                    {t('technician.requestedOrders.table.prosthesis', 'PROSTHESIS TYPE')}
                  </span>
                  <span className="font-medium text-light-on-surface truncate block">
                    {wo.prosthesisType?.name || '—'}
                  </span>
                </div>
                <div>
                  <span className="block text-label-sm uppercase font-semibold text-light-on-surface-variant">
                    {t('technician.requestedOrders.table.color', 'COLOR')}
                  </span>
                  <span className="font-mono text-body-sm font-semibold text-light-on-surface">
                    {wo.color || '—'}
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-hairline-border flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 font-mono text-label-md text-light-on-surface-variant tabular-nums">
                  <AppIcon name="calendar_today" size="sm" />
                  {formatDate(wo.createdAt)}
                </span>
                {renderRowActions(wo)}
              </div>
            </div>
          );
        })}
      >
        <table className="w-full min-w-[780px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('technician.requestedOrders.table.folio', 'FOLIO')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('technician.requestedOrders.table.patient', 'PATIENT')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('technician.requestedOrders.table.doctor', 'DOCTOR')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('technician.requestedOrders.table.prosthesis', 'PROSTHESIS TYPE')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('technician.requestedOrders.table.color', 'COLOR')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('technician.requestedOrders.table.status', 'STATUS')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('technician.requestedOrders.table.requestedDate', 'REQUESTED DATE')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right">
                {t('technician.requestedOrders.table.actions', 'ACTIONS')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {orders.map((wo) => {
              const statusMeta = getRequestedStatusMeta(wo.status, t);

              return (
                <tr key={wo.id} className="hover:bg-slate-well/60 transition-colors">
                  <td className="px-4 py-3.5 align-middle">
                    <div className="flex flex-col items-start gap-1">
                      <span className="font-mono text-body-md font-bold text-light-primary tabular-nums">
                        {wo.folioNumber}
                      </span>
                      {(wo.boxNumber || wo.fileNumber) && (
                        <div className="flex items-center gap-1 flex-wrap">
                          {wo.boxNumber && (
                            <StageBadge variant="slate" size="sm" mono>
                              Box: {wo.boxNumber}
                            </StageBadge>
                          )}
                          {wo.fileNumber && (
                            <StageBadge variant="slate" size="sm" mono>
                              File: {wo.fileNumber}
                            </StageBadge>
                          )}
                        </div>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <span className="font-body text-body-md font-semibold text-light-on-surface">
                      {wo.patient || '—'}
                    </span>
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <div className="font-body text-body-md font-medium text-light-on-surface">
                      {wo.doctor?.name || '—'}
                    </div>
                    {wo.doctor?.clinicName && (
                      <div className="font-body text-label-sm text-light-on-surface-variant mt-0.5">
                        {wo.doctor.clinicName}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <div className="inline-flex items-center gap-1.5 font-body text-body-md font-medium text-light-on-surface">
                      <AppIcon name="layers" size="md" className="text-light-on-surface-variant" />
                      <span>{wo.prosthesisType?.name || '—'}</span>
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <StageBadge variant="slate" size="sm" mono>
                      {wo.color || '—'}
                    </StageBadge>
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <StageBadge variant={statusMeta.variant} showDot size="sm">
                      {statusMeta.label}
                    </StageBadge>
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <span className="inline-flex items-center gap-1.5 font-mono text-label-md text-light-on-surface-variant whitespace-nowrap tabular-nums">
                      <AppIcon name="calendar_today" size="sm" />
                      <span>{formatDate(wo.createdAt)}</span>
                    </span>
                  </td>

                  <td className="px-4 py-3.5 align-middle text-right">
                    {renderRowActions(wo)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </DataTableShell>

      {/* Create Request Modal */}
      <TechnicianCreateWorkOrderModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={fetchRequestedOrders}
      />

      {/* View Work Order Modal */}
      <ViewWorkOrderModal
        workOrder={orderToView}
        isOpen={Boolean(orderToView)}
        onClose={() => setOrderToView(null)}
        onOrderUpdated={fetchRequestedOrders}
      />
    </div>
  );
};
