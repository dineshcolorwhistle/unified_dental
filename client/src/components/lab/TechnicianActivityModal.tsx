import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Wrench, Eye, RotateCcw, Loader2, ClipboardList } from 'lucide-react';
import { useToast } from '../../core/context/ToastContext';
import {
  workOrderService,
  TechnicianActivityDetailData,
} from '../../services/workOrderService';
import { Pagination } from '../common/Pagination';
import { formatDateTime } from '../../core/utils/dateUtils';
import {
  ModalShell,
  StageBadge,
  SegmentedTabs,
  EmptyState,
} from '../ui';

interface TechnicianActivityModalProps {
  isOpen: boolean;
  onClose: () => void;
  technicianId: string | null;
  onViewWorkOrder: (workOrderId: string) => void;
  onInitiateRepetition: (workOrderId: string, technicianId: string) => void;
}

export const TechnicianActivityModal: React.FC<TechnicianActivityModalProps> = ({
  isOpen,
  onClose,
  technicianId,
  onViewWorkOrder,
  onInitiateRepetition,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();

  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<TechnicianActivityDetailData | null>(null);
  const [activeTab, setActiveTab] = useState<'orders' | 'repetitions'>('orders');
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersPageSize, setOrdersPageSize] = useState(10);
  const [repPage, setRepPage] = useState(1);
  const [repPageSize, setRepPageSize] = useState(10);

  useEffect(() => {
    if (!isOpen || !technicianId) {
      setDetail(null);
      return;
    }

    setActiveTab('orders');
    setOrdersPage(1);
    setRepPage(1);

    let cancelled = false;
    setLoading(true);
    workOrderService
      .getTechnicianActivityDetail(technicianId)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(err?.response?.data?.message || t('dashboard.labAdmin.loadFailed'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, technicianId, toast, t]);

  if (!isOpen || !technicianId) return null;

  const ordersList = detail?.workOrders || [];
  const ordersTotalPages = Math.max(1, Math.ceil(ordersList.length / ordersPageSize));
  const paginatedOrders = ordersList.slice(
    (ordersPage - 1) * ordersPageSize,
    ordersPage * ordersPageSize,
  );

  const repList = detail?.repetitions || [];
  const repTotalPages = Math.max(1, Math.ceil(repList.length / repPageSize));
  const paginatedReps = repList.slice(
    (repPage - 1) * repPageSize,
    repPage * repPageSize,
  );

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={detail?.technician.name || t('repetition.technicianActivityModalTitle')}
      subtitle={detail?.technician.email || t('repetition.technicianActivityModalTitle')}
      icon={<Wrench size={18} />}
      iconVariant="blue"
      size="xl"
      zIndex={1060}
      footer={
        <div className="flex w-full justify-end">
          <button
            type="button"
            onClick={onClose}
            className="ui-btn-secondary w-full sm:w-auto"
          >
            {t('common.close', 'Close')}
          </button>
        </div>
      }
    >
      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
          <Loader2 size={24} className="animate-spin text-blue-600 dark:text-blue-400" />
          <div className="text-[13px]">{t('common.loading', 'Loading...')}</div>
        </div>
      ) : detail ? (
        <div className="flex flex-col gap-4">
          {/* Summary Stat Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-slate-50/70 dark:bg-[#0C1324] px-3.5 py-2.5">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {t('repetition.summaryCompleted')}
              </div>
              <div className="text-[20px] font-extrabold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                {detail.summary.allTimeCompleted}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-slate-50/70 dark:bg-[#0C1324] px-3.5 py-2.5">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {t('repetition.summaryReworks')}
              </div>
              <div className="text-[20px] font-extrabold text-rose-600 dark:text-rose-400 mt-0.5 tabular-nums">
                {detail.summary.totalReworks}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-slate-50/70 dark:bg-[#0C1324] px-3.5 py-2.5">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {t('repetition.summaryRepetitions')}
              </div>
              <div className="text-[20px] font-extrabold text-violet-600 dark:text-violet-400 mt-0.5 tabular-nums">
                {detail.summary.totalRepetitions}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-slate-50/70 dark:bg-[#0C1324] px-3.5 py-2.5">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {t('repetition.summaryAssignedOrders')}
              </div>
              <div className="text-[20px] font-extrabold text-blue-600 dark:text-blue-400 mt-0.5 tabular-nums">
                {detail.summary.assignedWorkOrdersCount}
              </div>
            </div>
          </div>

          {/* Segmented Tabs */}
          <SegmentedTabs<'orders' | 'repetitions'>
            value={activeTab}
            onChange={setActiveTab}
            items={[
              {
                key: 'orders',
                label: t('repetition.assignedOrdersTab'),
                icon: <ClipboardList size={14} />,
                badge: ordersList.length,
              },
              {
                key: 'repetitions',
                label: t('repetition.repetitionHistoryTab'),
                icon: <RotateCcw size={14} />,
                badge: repList.length,
              },
            ]}
          />

          {/* Tab 1: Assigned Work Orders */}
          {activeTab === 'orders' && (
            <div className="flex flex-col gap-2.5">
              {ordersList.length === 0 ? (
                <EmptyState
                  icon={<ClipboardList size={22} />}
                  title={t('repetition.noAssignedOrders')}
                />
              ) : (
                <>
                  {paginatedOrders.map((wo) => {
                    const hasStartedOrCompleted =
                      wo.steps.some((s) => s.status !== 'NOT_STARTED') ||
                      wo.workOrderStatus === 'COMPLETED';
                    return (
                      <div
                        key={wo.workOrderId}
                        className="rounded-xl border border-slate-200 dark:border-[#1E2A42] bg-slate-50/60 dark:bg-[#0C1324] p-3.5 flex flex-col gap-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <StageBadge variant="blue" size="sm" mono>
                              {wo.folioNumber}
                            </StageBadge>
                            <strong className="text-[13.5px] text-slate-900 dark:text-slate-100">
                              {wo.patient || '—'}
                            </strong>
                            {wo.repetitionCount > 0 && (
                              <StageBadge variant="violet" size="sm">
                                {t('repetition.repeatedBadge', { count: wo.repetitionCount })}
                              </StageBadge>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onViewWorkOrder(wo.workOrderId)}
                              className="ui-btn-secondary !min-h-[36px] !px-3 !py-1.5 text-[12px]"
                            >
                              <Eye size={13} />
                              <span>{t('dashboard.labAdmin.viewWO')}</span>
                            </button>
                            {hasStartedOrCompleted && (
                              <button
                                type="button"
                                onClick={() => onInitiateRepetition(wo.workOrderId, technicianId)}
                                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[12px] font-bold transition-colors cursor-pointer"
                              >
                                <RotateCcw size={13} />
                                <span>{t('repetition.initiateBtn')}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {wo.steps.map((s) => (
                            <span
                              key={s.processId}
                              className="text-[11.5px] font-semibold px-2.5 py-1 rounded-lg bg-white dark:bg-[#131B2E] border border-slate-200 dark:border-[#1E2A42] text-slate-700 dark:text-slate-200"
                            >
                              #{s.sequence} {s.processName} ({t(`enums.processStatus.${s.status}`, s.status)})
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  <Pagination
                    currentPage={ordersPage}
                    totalPages={ordersTotalPages}
                    totalItems={ordersList.length}
                    pageSize={ordersPageSize}
                    pageSizeOptions={[10, 25, 50, 100]}
                    onPageChange={setOrdersPage}
                    onPageSizeChange={(sz) => {
                      setOrdersPageSize(sz);
                      setOrdersPage(1);
                    }}
                  />
                </>
              )}
            </div>
          )}

          {/* Tab 2: Repetition History */}
          {activeTab === 'repetitions' && (
            <div className="flex flex-col gap-2.5">
              {repList.length === 0 ? (
                <EmptyState
                  icon={<RotateCcw size={22} />}
                  title={t('repetition.noTechRepetitions')}
                />
              ) : (
                <>
                  {paginatedReps.map((rep) => (
                    <div
                      key={rep.id}
                      className="rounded-xl border border-rose-500/25 bg-slate-50/60 dark:bg-[#0C1324] p-3.5 flex flex-col gap-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <StageBadge variant="rose" size="sm" mono>
                            {rep.folioNumber}
                          </StageBadge>
                          <strong className="text-[13.5px] text-slate-900 dark:text-slate-100">
                            {rep.patient || '—'}
                          </strong>
                          <StageBadge variant="violet" size="sm">
                            {t('dashboard.labAdmin.repetitionCycleBadge', { count: rep.cycleNumber })}
                          </StageBadge>
                        </div>
                        <button
                          type="button"
                          onClick={() => onViewWorkOrder(rep.workOrderId)}
                          className="ui-btn-secondary !min-h-[36px] !px-3 !py-1.5 text-[12px]"
                        >
                          <Eye size={13} />
                          <span>{t('dashboard.labAdmin.viewWO')}</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap justify-between gap-2 text-[12px] text-slate-500 dark:text-slate-400">
                        <span>
                          {t('dashboard.labAdmin.triggeredBy')}:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">{rep.initiatedByName}</strong>
                        </span>
                        <span>
                          {t('dashboard.labAdmin.triggeredAt')}:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {rep.initiatedAt ? formatDateTime(rep.initiatedAt) : '—'}
                          </strong>
                        </span>
                      </div>

                      <div className="text-[12px] text-slate-700 dark:text-slate-300">
                        <strong>{t('dashboard.labAdmin.stageLabel')}:</strong> {rep.triggeringStage}
                        {rep.step1ProcessName
                          ? ` • ${t('repetition.columns.restartedFrom')}: ${rep.step1ProcessName}`
                          : ''}
                      </div>
                    </div>
                  ))}

                  <Pagination
                    currentPage={repPage}
                    totalPages={repTotalPages}
                    totalItems={repList.length}
                    pageSize={repPageSize}
                    pageSizeOptions={[10, 25, 50, 100]}
                    onPageChange={setRepPage}
                    onPageSizeChange={(sz) => {
                      setRepPageSize(sz);
                      setRepPage(1);
                    }}
                  />
                </>
              )}
            </div>
          )}
        </div>
      ) : null}
    </ModalShell>
  );
};
