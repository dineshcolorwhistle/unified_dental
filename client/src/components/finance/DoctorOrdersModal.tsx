import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { financeService, type DoctorOrdersResponse } from '../../services/finance.service';
import { formatCurrency } from '../../core/utils/dateUtils';
import { useToast } from '../../core/context/ToastContext';
import { useAuth } from '../../core/context/AuthContext';
import { Pagination } from '../common/Pagination';
import {
  AppIcon,
  EmptyState,
  ModalShell,
  SegmentedTabs,
  StageBadge,
  type StageVariant,
} from '../ui';

interface Props {
  doctorId: string;
  doctorName: string;
  clinicName: string | null;
  branchId?: string;
  moduleKey?: string;
  startDate?: string;
  endDate?: string;
  zIndex?: number;
  onClose: () => void;
  onRefresh?: () => void;
}

function getWorkOrderStageVariant(woStatus: string): StageVariant {
  switch (woStatus) {
    case 'COMPLETED':
      return 'emerald';
    case 'IN_PROGRESS':
      return 'amber';
    case 'INTERNAL_VERIFICATION':
    case 'EXTERNAL_VERIFICATION':
      return 'violet';
    case 'ASSIGNED':
      return 'blue';
    default:
      return 'slate';
  }
}

export const DoctorOrdersModal: React.FC<Props> = ({
  doctorId,
  doctorName,
  clinicName,
  branchId,
  moduleKey,
  startDate,
  endDate,
  zIndex = 1050,
  onClose,
  onRefresh,
}) => {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { user } = useAuth();
  const [data, setData] = useState<DoctorOrdersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'pending' | 'completedPending' | 'all'>('pending');
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const currency = user?.activeTenant?.settings?.currency || 'MXN';
  const localeCode = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const fmtMoney = (v: number) => formatCurrency(v, currency, localeCode);

  const fetchOrders = async (filterVal: 'pending' | 'completedPending' | 'all') => {
    try {
      setLoading(true);
      const result = await financeService.getDoctorOrders(doctorId, {
        filter: filterVal,
        branchId,
        moduleKey,
        startDate,
        endDate,
      });
      setData(result);
      setPage(1);
    } catch {
      toast.error(t('finance.doctorOrders.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders(filter);
  }, [doctorId, filter]);

  const handleMarkAsPaid = async (orderId: string) => {
    try {
      setMarkingId(orderId);
      await financeService.markOrderAsPaid(orderId);
      toast.success(t('finance.doctorOrders.markSuccess'));
      await fetchOrders(filter);
      onRefresh?.();
    } catch {
      toast.error(t('finance.doctorOrders.markFailed'));
    } finally {
      setMarkingId(null);
    }
  };

  const tabItems = useMemo(
    () =>
      data
        ? [
            {
              key: 'pending' as const,
              label: t('finance.doctorOrders.pending'),
              count: data.counts.pending,
              countVariant: 'blue' as const,
            },
            {
              key: 'completedPending' as const,
              label: t('finance.doctorOrders.completedPending'),
              count: data.counts.completedPending,
              countVariant: 'amber' as const,
            },
            {
              key: 'all' as const,
              label: t('finance.doctorOrders.all'),
              count: data.counts.all,
              countVariant: 'slate' as const,
            },
          ]
        : [],
    [data, t],
  );

  const totalItems = data?.orders?.length || 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedOrders = useMemo(
    () => (data?.orders || []).slice((safePage - 1) * pageSize, safePage * pageSize),
    [data?.orders, safePage, pageSize],
  );

  return (
    <ModalShell
      isOpen
      onClose={onClose}
      title={doctorName}
      subtitle={clinicName || '—'}
      icon={<AppIcon name="group" size="md" />}
      iconVariant="blue"
      size="2xl"
      zIndex={zIndex}
      footer={
        <div className="flex justify-end w-full">
          <button
            type="button"
            onClick={onClose}
            className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
          >
            {t('finance.doctorOrders.close')}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {/* 4-Card Summary Strip */}
        {data && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-lg bg-stage-slate-bg border border-hairline-border">
            <div>
              <div className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                {t('finance.doctorOrders.quotedRevenue')}
              </div>
              <div className="font-mono text-headline-md font-bold text-light-on-surface tabular-nums mt-1">
                {fmtMoney(data.summary.quoted)}
              </div>
            </div>
            <div>
              <div className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                {t('finance.doctorOrders.totalCollected')}
              </div>
              <div className="font-mono text-headline-md font-bold text-stage-emerald-text tabular-nums mt-1">
                {fmtMoney(data.summary.collected)}
              </div>
            </div>
            <div>
              <div className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                {t('finance.doctorOrders.totalOutstandingBalance')}
              </div>
              <div
                className={`font-mono text-headline-md font-bold tabular-nums mt-1 ${
                  data.summary.outstanding > 0 ? 'text-light-error' : 'text-stage-emerald-text'
                }`}
              >
                {fmtMoney(data.summary.outstanding)}
              </div>
            </div>
            <div>
              <div className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
                {t('finance.doctorOrders.completedWoOutstanding')}
              </div>
              <div
                className={`font-mono text-headline-md font-bold tabular-nums mt-1 ${
                  data.summary.completedWoOutstanding > 0
                    ? 'text-stage-amber-text'
                    : 'text-light-on-surface-variant'
                }`}
              >
                {fmtMoney(data.summary.completedWoOutstanding)}
              </div>
            </div>
          </div>
        )}

        {/* Filter Tabs */}
        {data && (
          <SegmentedTabs<'pending' | 'completedPending' | 'all'>
            items={tabItems}
            value={filter}
            onChange={setFilter}
            ariaLabel={doctorName}
          />
        )}

        {/* Orders Table / Mobile Cards */}
        <div className="rounded-lg border border-hairline-border bg-light-surface overflow-hidden">
          {loading ? (
            <div className="py-12 px-4 flex flex-col items-center justify-center gap-2.5 text-light-on-surface-variant">
              <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
              <span className="font-body text-body-sm">{t('common.loading', 'Loading...')}</span>
            </div>
          ) : !data || data.orders.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon="receipt_long"
                title={t('common.noData', 'No data available')}
                className="py-6"
              />
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-left">
                  <thead>
                    <tr className="bg-slate-well border-b border-hairline-border">
                      <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                        {t('finance.doctorOrders.folio')}
                      </th>
                      <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                        {t('finance.doctorOrders.patient')}
                      </th>
                      <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                        {t('finance.doctorOrders.workOrderStatus')}
                      </th>
                      <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                        {t('finance.doctorOrders.quoted')}
                      </th>
                      <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                        {t('finance.doctorOrders.collected')}
                      </th>
                      <th className="py-3 px-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                        {t('finance.doctorOrders.outstanding')}
                      </th>
                      <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                        {t('finance.doctorOrders.actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border font-body text-body-sm">
                    {paginatedOrders.map((order) => (
                      <tr
                        key={order.id}
                        className="hover:bg-slate-well/50 transition-colors duration-state-change"
                      >
                        <td className="py-3 px-4 align-middle font-mono font-bold text-light-on-surface">
                          {order.folioNumber}
                        </td>
                        <td className="py-3 px-3 align-middle text-light-on-surface font-medium">
                          {order.patient}
                        </td>
                        <td className="py-3 px-3 align-middle">
                          <StageBadge
                            variant={getWorkOrderStageVariant(order.workOrderStatus)}
                            size="sm"
                            showDot
                          >
                            {t(`enums.workOrderStatus.${order.workOrderStatus}`, order.workOrderStatus)}
                          </StageBadge>
                        </td>
                        <td className="py-3 px-3 align-middle text-right font-mono tabular-nums text-light-on-surface">
                          {fmtMoney(order.quoted)}
                        </td>
                        <td className="py-3 px-3 align-middle text-right font-mono tabular-nums text-stage-emerald-text font-semibold">
                          {fmtMoney(order.collected)}
                        </td>
                        <td
                          className={`py-3 px-3 align-middle text-right font-mono font-bold tabular-nums ${
                            order.completedWoOutstanding > 0
                              ? 'text-stage-amber-text'
                              : order.outstanding > 0
                                ? 'text-light-error'
                                : 'text-stage-emerald-text'
                          }`}
                        >
                          {fmtMoney(order.outstanding)}
                        </td>
                        <td className="py-3 px-4 align-middle text-right">
                          {order.status === 'PENDING' ? (
                            <button
                              type="button"
                              disabled={markingId === order.id}
                              onClick={() => handleMarkAsPaid(order.id)}
                              className="ui-btn-primary !min-h-[36px] !px-3 !py-1.5 !text-[12px]"
                            >
                              <AppIcon name="credit_card" size="xs" />
                              <span>{t('finance.doctorOrders.markAsPaid')}</span>
                            </button>
                          ) : (
                            <StageBadge variant="emerald" size="sm" showDot>
                              {t('finance.doctorOrders.settled')}
                            </StageBadge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards (< md) */}
              <div className="md:hidden divide-y divide-hairline-border">
                {paginatedOrders.map((order) => (
                  <div key={`m-order-${order.id}`} className="p-4 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-mono font-bold text-body-md text-light-on-surface">
                        {order.folioNumber}
                      </span>
                      <StageBadge
                        variant={getWorkOrderStageVariant(order.workOrderStatus)}
                        size="sm"
                        showDot
                      >
                        {t(`enums.workOrderStatus.${order.workOrderStatus}`, order.workOrderStatus)}
                      </StageBadge>
                    </div>

                    <div className="font-body text-body-sm font-semibold text-light-on-surface">
                      {order.patient}
                    </div>

                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-md bg-stage-slate-bg border border-hairline-border text-label-sm">
                      <div>
                        <span className="text-light-on-surface-variant block">
                          {t('finance.doctorOrders.quoted')}
                        </span>
                        <span className="font-mono font-bold text-light-on-surface tabular-nums">
                          {fmtMoney(order.quoted)}
                        </span>
                      </div>
                      <div>
                        <span className="text-light-on-surface-variant block">
                          {t('finance.doctorOrders.collected')}
                        </span>
                        <span className="font-mono font-bold text-stage-emerald-text tabular-nums">
                          {fmtMoney(order.collected)}
                        </span>
                      </div>
                      <div>
                        <span className="text-light-on-surface-variant block">
                          {t('finance.doctorOrders.outstanding')}
                        </span>
                        <span
                          className={`font-mono font-bold tabular-nums ${
                            order.completedWoOutstanding > 0
                              ? 'text-stage-amber-text'
                              : order.outstanding > 0
                                ? 'text-light-error'
                                : 'text-stage-emerald-text'
                          }`}
                        >
                          {fmtMoney(order.outstanding)}
                        </span>
                      </div>
                    </div>

                    {order.status === 'PENDING' ? (
                      <button
                        type="button"
                        disabled={markingId === order.id}
                        onClick={() => handleMarkAsPaid(order.id)}
                        className="ui-btn-primary w-full !min-h-[42px]"
                      >
                        <AppIcon name="credit_card" size="sm" />
                        <span>{t('finance.doctorOrders.markAsPaid')}</span>
                      </button>
                    ) : (
                      <div className="flex justify-start">
                        <StageBadge variant="emerald" size="md" showDot>
                          {t('finance.doctorOrders.settled')}
                        </StageBadge>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {totalItems > 0 && (
            <Pagination
              currentPage={safePage}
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
          )}
        </div>
      </div>
    </ModalShell>
  );
};
