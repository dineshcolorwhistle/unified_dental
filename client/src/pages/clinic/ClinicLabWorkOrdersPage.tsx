import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Eye,
  ShieldAlert,
  FlaskConical,
  Stethoscope,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../../core/context/AuthContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { useToast } from '../../core/context/ToastContext';
import { formatDate, formatCurrency } from '../../core/utils/dateUtils';
import { getApiErrorMessage } from '../../core/utils/apiError';
import {
  clinicWorkOrderService,
  type ClinicWorkOrderItem,
} from '../../services/clinicWorkOrderService';
import {
  PageHeader,
  KpiStatCard,
  TableFilterBar,
  DataTableShell,
  StageBadge,
  IconWell,
  type StageFilterOption,
  type StageVariant,
} from '../../components/ui';

type FilterTab =
  | 'ALL'
  | 'PENDING_VERIFICATION'
  | 'CREATED'
  | 'IN_PROGRESS'
  | 'EXTERNAL_VERIFICATION'
  | 'COMPLETED';

const STATUS_BADGE_MAP: Record<string, StageVariant> = {
  CREATED: 'slate',
  ASSIGNED: 'blue',
  IN_PROGRESS: 'blue',
  INTERNAL_VERIFICATION: 'violet',
  EXTERNAL_VERIFICATION: 'amber',
  COMPLETED: 'emerald',
  FAILED: 'rose',
  CANCELLED: 'rose',
};

export const ClinicLabWorkOrdersPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { isClinicDoctor } = useAuth();
  const { socket } = useNotifications();
  const { toast } = useToast();
  const toastRef = React.useRef(toast);
  toastRef.current = toast;

  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';

  const [orders, setOrders] = useState<ClinicWorkOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterTab>('ALL');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [stats, setStats] = useState({
    total: 0,
    pendingExternalVerification: 0,
    inProgress: 0,
    completed: 0,
  });

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(searchInput.trim()),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, activeFilter]);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await clinicWorkOrderService.findAll({
        search: debouncedSearch || undefined,
        status:
          activeFilter !== 'ALL' && activeFilter !== 'PENDING_VERIFICATION'
            ? activeFilter
            : undefined,
        pendingVerificationOnly:
          activeFilter === 'PENDING_VERIFICATION' ? true : undefined,
        page,
        limit,
      });

      setOrders(res.items || []);
      setTotalItems(res.meta?.total || 0);
      setTotalPages(res.meta?.totalPages || 1);
      if (res.stats) setStats(res.stats);
    } catch (err) {
      toastRef.current.error(
        getApiErrorMessage(err, t('clinicWorkOrders.alerts.loadFailed')),
      );
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, activeFilter, page, limit, t]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    if (!socket) return;
    const onSync = () => {
      fetchOrders();
    };
    socket.on('work_order:created', onSync);
    socket.on('work_order:updated', onSync);
    socket.on('work_order:process_updated', onSync);
    socket.on('notification:new', onSync);
    return () => {
      socket.off('work_order:created', onSync);
      socket.off('work_order:updated', onSync);
      socket.off('work_order:process_updated', onSync);
      socket.off('notification:new', onSync);
    };
  }, [socket, fetchOrders]);

  const stageFilterOptions: StageFilterOption<FilterTab>[] = useMemo(
    () => [
      {
        key: 'ALL',
        label: t('clinicWorkOrders.tabs.all'),
        count: stats.total,
        variant: 'blue',
      },
      {
        key: 'PENDING_VERIFICATION',
        label: t('clinicWorkOrders.tabs.pendingVerification'),
        count: stats.pendingExternalVerification,
        variant: 'amber',
      },
      {
        key: 'CREATED',
        label: t('clinicWorkOrders.tabs.created'),
        variant: 'slate',
      },
      {
        key: 'IN_PROGRESS',
        label: t('clinicWorkOrders.tabs.inProgress'),
        count: stats.inProgress,
        variant: 'blue',
      },
      {
        key: 'EXTERNAL_VERIFICATION',
        label: t('clinicWorkOrders.tabs.externalVerification'),
        variant: 'violet',
      },
      {
        key: 'COMPLETED',
        label: t('clinicWorkOrders.tabs.completed'),
        count: stats.completed,
        variant: 'emerald',
      },
    ],
    [stats, t],
  );

  const renderVerificationStateBadge = (wo: ClinicWorkOrderItem) => {
    const extProc = wo.processes?.find(
      (p) => p.processType === 'EXTERNAL_VERIFICATION',
    );
    if (!extProc) return <span className="text-light-on-surface-variant">—</span>;

    if (wo.canDoctorActOnExtVerif) {
      return (
        <StageBadge variant="amber" showDot size="sm">
          {t('clinicWorkOrders.badges.actionRequired')}
        </StageBadge>
      );
    }

    if (extProc.externalCompletedAt) {
      return (
        <StageBadge
          variant={extProc.externalResult === 'FAILURE' ? 'rose' : 'emerald'}
          size="sm"
        >
          {extProc.externalResult === 'FAILURE'
            ? t('clinicWorkOrders.badges.submittedFailure')
            : t('clinicWorkOrders.badges.submittedSuccess')}
        </StageBadge>
      );
    }

    return (
      <StageBadge variant="slate" size="sm">
        {t(`enums.processStatus.${extProc.status}`, extProc.status)}
      </StageBadge>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('clinicWorkOrders.pageTitle')}
        subtitle={
          isClinicDoctor
            ? t('clinicWorkOrders.pageSubtitleDoctor')
            : t('clinicWorkOrders.pageSubtitle')
        }
        leadingIcon={<IconWell icon="science" variant="blue" size="lg" />}
        onRefresh={fetchOrders}
        refreshing={loading}
      />

      {/* KPI Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <KpiStatCard
          label={t('clinicWorkOrders.kpiTotal')}
          value={stats.total}
          icon="assignment"
          variant="blue"
        />
        <KpiStatCard
          label={t('clinicWorkOrders.kpiPendingVerification')}
          value={stats.pendingExternalVerification}
          icon="verified_user"
          variant="amber"
        />
        <KpiStatCard
          label={t('clinicWorkOrders.kpiInProgress')}
          value={stats.inProgress}
          icon="precision_manufacturing"
          variant="violet"
        />
        <KpiStatCard
          label={t('clinicWorkOrders.kpiCompleted')}
          value={stats.completed}
          icon="check_circle"
          variant="emerald"
        />
      </section>

      {/* Filters */}
      <TableFilterBar
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder={t('clinicWorkOrders.searchPlaceholder')}
        stageFilters={stageFilterOptions}
        activeStage={activeFilter}
        onStageChange={(tab) => setActiveFilter(tab)}
      />

      {/* Table + Mobile Cards + Mandatory Rule-11 Pagination */}
      <DataTableShell
        tableBreakpoint="lg"
        loading={loading}
        isEmpty={!loading && orders.length === 0}
        emptyState={{
          icon: 'assignment',
          title: t('clinicWorkOrders.emptyTitle'),
          description: t('clinicWorkOrders.emptyDesc'),
        }}
        pagination={
          totalItems > 0
            ? {
                currentPage: page,
                totalPages,
                totalItems,
                pageSize: limit,
                pageSizeOptions: [10, 25, 50, 100],
                onPageChange: (p) => setPage(p),
                onPageSizeChange: (sz) => {
                  setLimit(sz);
                  setPage(1);
                },
              }
            : undefined
        }
        mobileCards={orders.map((wo) => (
          <div
            key={`mobile-cwo-${wo.id}`}
            onClick={() => navigate(`/clinic/labs/work-orders/${wo.id}`)}
            className={`rounded-xl border p-3.5 bg-light-surface flex flex-col gap-3 cursor-pointer transition-shadow hover:shadow-bento ${
              wo.canDoctorActOnExtVerif
                ? 'border-stage-amber-border ring-1 ring-stage-amber-border/50'
                : 'border-hairline-border'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <StageBadge variant="blue" size="sm" mono>
                  {wo.folioNumber}
                </StageBadge>
                <StageBadge
                  variant={STATUS_BADGE_MAP[wo.status] || 'slate'}
                  size="sm"
                  showDot
                >
                  {t(`enums.workOrderStatus.${wo.status}`, wo.status)}
                </StageBadge>
              </div>
              {renderVerificationStateBadge(wo)}
            </div>

            <div className="flex flex-col gap-1 min-w-0">
              <div className="font-bold text-[14px] text-light-on-surface truncate">
                {wo.patient || '—'}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-light-on-surface-variant">
                <span className="inline-flex items-center gap-1 truncate">
                  <FlaskConical size={12} className="shrink-0 text-sky-500" />
                  {wo.lab?.tenantName || wo.lab?.branchName || '—'}
                </span>
                <span className="inline-flex items-center gap-1 truncate">
                  <Stethoscope size={12} className="shrink-0" />
                  {wo.doctor?.name || '—'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-light-surface-container-low border border-hairline-border text-[12px]">
              <div className="truncate">
                <span className="text-light-on-surface-variant block text-[10.5px]">
                  {t('clinicWorkOrders.columns.prosthesis')}
                </span>
                <strong className="text-light-on-surface">
                  {wo.prosthesisType?.name || '—'}
                </strong>
              </div>
              <div>
                <span className="text-light-on-surface-variant block text-[10.5px]">
                  {t('clinicWorkOrders.columns.deliveryDate')}
                </span>
                <strong className="text-light-on-surface font-mono">
                  {wo.deliveryDate ? formatDate(wo.deliveryDate) : '—'}
                </strong>
              </div>
            </div>

            {!isClinicDoctor && typeof wo.totalQuote === 'number' && (
              <div className="flex items-center justify-between text-[12.5px] px-1">
                <span className="text-light-on-surface-variant font-medium">
                  {t('clinicWorkOrders.columns.quote')}
                </span>
                <span className="font-mono font-bold text-stage-emerald-text">
                  {formatCurrency(
                    wo.totalQuote,
                    wo.currency || 'MXN',
                    currencyLocale,
                  )}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/clinic/labs/work-orders/${wo.id}`);
              }}
              className="ui-btn-secondary w-full min-h-[42px] justify-center"
            >
              <Eye size={15} />
              <span>{t('clinicWorkOrders.viewDetailsBtn')}</span>
            </button>
          </div>
        ))}
      >
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border text-left">
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicWorkOrders.columns.folio')}
              </th>
              <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicWorkOrders.columns.lab')}
              </th>
              <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicWorkOrders.columns.patient')}
              </th>
              <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicWorkOrders.columns.doctor')}
              </th>
              <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicWorkOrders.columns.prosthesis')}
              </th>
              {!isClinicDoctor && (
                <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right whitespace-nowrap">
                  {t('clinicWorkOrders.columns.quote')}
                </th>
              )}
              <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicWorkOrders.columns.deliveryDate')}
              </th>
              <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicWorkOrders.columns.status')}
              </th>
              <th className="px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                {t('clinicWorkOrders.columns.verification')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right whitespace-nowrap">
                {t('clinicWorkOrders.columns.actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {orders.map((wo) => (
              <tr
                key={wo.id}
                onClick={() => navigate(`/clinic/labs/work-orders/${wo.id}`)}
                className={`cursor-pointer transition-colors hover:bg-slate-well/60 ${
                  wo.canDoctorActOnExtVerif ? 'bg-stage-amber-bg/15' : ''
                }`}
              >
                <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                  <StageBadge variant="blue" size="sm" mono>
                    {wo.folioNumber}
                  </StageBadge>
                </td>
                <td className="px-3 py-3.5 align-middle">
                  <div className="font-semibold text-[13px] text-light-on-surface">
                    {wo.lab?.tenantName || '—'}
                  </div>
                  {wo.lab?.branchName && (
                    <div className="text-[11.5px] text-light-on-surface-variant">
                      {wo.lab.branchName}
                    </div>
                  )}
                </td>
                <td className="px-3 py-3.5 align-middle">
                  <div className="font-semibold text-[13px] text-light-on-surface">
                    {wo.patient || '—'}
                  </div>
                  {wo.fileNumber && (
                    <div className="text-[11.5px] font-mono text-light-on-surface-variant">
                      {wo.fileNumber}
                    </div>
                  )}
                </td>
                <td className="px-3 py-3.5 align-middle text-[13px] text-light-on-surface">
                  {wo.doctor?.name || '—'}
                </td>
                <td className="px-3 py-3.5 align-middle text-[13px] text-light-on-surface">
                  <div>{wo.prosthesisType?.name || '—'}</div>
                  <div className="text-[11.5px] text-light-on-surface-variant">
                    {wo.color}
                  </div>
                </td>
                {!isClinicDoctor && (
                  <td className="px-3 py-3.5 align-middle text-right font-mono font-bold text-[13px] text-stage-emerald-text whitespace-nowrap">
                    {typeof wo.totalQuote === 'number'
                      ? formatCurrency(
                          wo.totalQuote,
                          wo.currency || 'MXN',
                          currencyLocale,
                        )
                      : '—'}
                  </td>
                )}
                <td className="px-3 py-3.5 align-middle whitespace-nowrap text-[12.5px] font-mono text-light-on-surface-variant">
                  <span className="inline-flex items-center gap-1">
                    <Calendar size={12} />
                    {wo.deliveryDate ? formatDate(wo.deliveryDate) : '—'}
                  </span>
                </td>
                <td className="px-3 py-3.5 align-middle whitespace-nowrap">
                  <StageBadge
                    variant={STATUS_BADGE_MAP[wo.status] || 'slate'}
                    size="sm"
                    showDot
                  >
                    {t(`enums.workOrderStatus.${wo.status}`, wo.status)}
                  </StageBadge>
                </td>
                <td className="px-3 py-3.5 align-middle whitespace-nowrap">
                  {renderVerificationStateBadge(wo)}
                </td>
                <td className="px-4 py-3.5 align-middle text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/clinic/labs/work-orders/${wo.id}`);
                    }}
                    className={`min-h-[34px] px-3 py-1.5 rounded-lg text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                      wo.canDoctorActOnExtVerif
                        ? 'bg-stage-amber-bg border border-stage-amber-border text-stage-amber-text hover:brightness-95'
                        : 'ui-btn-secondary'
                    }`}
                  >
                    {wo.canDoctorActOnExtVerif ? (
                      <ShieldAlert size={14} />
                    ) : (
                      <Eye size={14} />
                    )}
                    <span>{t('clinicWorkOrders.viewDetailsBtn')}</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>
    </div>
  );
};

export default ClinicLabWorkOrdersPage;
