import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../core/context/ToastContext';
import api from '../services/api';
import {
  supportService,
  SupportTicket,
  SupportTicketStatus,
  SupportMetrics,
} from '../services/supportService';
import { TicketDetailModal } from '../components/support/TicketDetailModal';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { formatDate, formatTime } from '../core/utils/dateUtils';
import {
  AppIcon,
  PageHeader,
  KpiStatCard,
  CountSummaryPill,
  TableFilterBar,
  DataTableShell,
  StageBadge,
} from '../components/ui';
import type { StageFilterOption } from '../components/ui/TableFilterBar';

type SupportStatusFilter = 'ALL' | 'CREATED' | 'IN_PROGRESS' | 'COMPLETED';

export const PlatformSupportPortalPage: React.FC = () => {
  const { t } = useTranslation();
  const toast = useToast();

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [metrics, setMetrics] = useState<SupportMetrics>({
    total: 0,
    createdCount: 0,
    inProgressCount: 0,
    completedCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [tenants, setTenants] = useState<Array<{ id: string; name: string; slug: string }>>([]);

  // Filters
  const [selectedTenantId, setSelectedTenantId] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<SupportStatusFilter>('ALL');
  const [search, setSearch] = useState('');

  // Pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Active ticket for conversation
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  useEffect(() => {
    const fetchTenants = async () => {
      try {
        const res = await api.get('/tenants');
        setTenants(res.data?.items || res.data || []);
      } catch (e) {
        console.error('Failed to load tenants list:', e);
      }
    };
    fetchTenants();
  }, []);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    try {
      const [ticketsRes, metricsRes] = await Promise.all([
        supportService.getTickets({
          tenantId: selectedTenantId !== 'ALL' ? selectedTenantId : undefined,
          status: selectedStatus !== 'ALL' ? (selectedStatus as SupportTicketStatus) : undefined,
          search: search.trim() || undefined,
          page,
          limit: pageSize,
        }),
        supportService.getMetrics(selectedTenantId !== 'ALL' ? selectedTenantId : undefined),
      ]);

      setTickets(ticketsRes.items || []);
      setTotal(ticketsRes.total || 0);
      setTotalPages(ticketsRes.totalPages || 1);
      setMetrics(metricsRes);
    } catch (err: any) {
      console.error('Failed to load platform support tickets:', err);
      toast.error(err?.response?.data?.message || t('support.loadError', 'Failed to load tickets.'));
    } finally {
      setLoading(false);
    }
  }, [selectedTenantId, selectedStatus, search, page, pageSize, t, toast]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleStatusChange = async (ticketId: string, newStatus: SupportTicketStatus) => {
    setUpdatingStatusId(ticketId);
    try {
      const updated = await supportService.updateStatus(ticketId, newStatus);
      setTickets((prev) =>
        prev.map((tk) => (tk.id === ticketId ? { ...tk, status: updated.status } : tk)),
      );
      toast.success(
        t('support.statusUpdated', 'Ticket status updated to {{status}}', {
          status: newStatus.replace(/_/g, ' '),
        }),
      );
      const newMetrics = await supportService.getMetrics(
        selectedTenantId !== 'ALL' ? selectedTenantId : undefined,
      );
      setMetrics(newMetrics);
    } catch (err: any) {
      console.error('Failed to update status:', err);
      toast.error(
        err?.response?.data?.message ||
          t('support.statusUpdateError', 'Failed to update ticket status.'),
      );
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleTicketUpdated = (updated: SupportTicket) => {
    setTickets((prev) => prev.map((tk) => (tk.id === updated.id ? { ...tk, ...updated } : tk)));
  };

  const tenantFilterOptions = useMemo(
    () => [
      { value: 'ALL', label: t('support.allTenants', 'All Tenants') },
      ...tenants.map((ten) => ({ value: ten.id, label: ten.name })),
    ],
    [tenants, t],
  );

  const stageFilters: StageFilterOption<SupportStatusFilter>[] = useMemo(
    () => [
      { key: 'ALL', label: t('common.all', 'All'), variant: 'slate' },
      { key: 'CREATED', label: t('support.statusCreated', 'Created'), variant: 'amber' },
      { key: 'IN_PROGRESS', label: t('support.statusInProgress', 'In Progress'), variant: 'blue' },
      { key: 'COMPLETED', label: t('support.statusCompleted', 'Completed'), variant: 'emerald' },
    ],
    [t],
  );

  const getStatusSelectTextClass = (status: string) => {
    if (status === 'COMPLETED') return '!text-stage-emerald-text';
    if (status === 'IN_PROGRESS') return '!text-stage-blue-text';
    return '!text-stage-amber-text';
  };

  return (
    <div className="flex flex-col gap-5 pb-8">
      <PageHeader
        title={t('support.platformPortalTitle', 'Platform Support Portal')}
        subtitle={t(
          'support.platformPortalSubtitle',
          'Manage, respond to, and resolve technical support tickets raised by Lab Admins across all tenants.',
        )}
        leadingIcon={<AppIcon name="support_agent" size="lg" />}
        badge={{
          label: String(metrics.total),
          variant: 'blue',
        }}
        onRefresh={fetchDashboardData}
        refreshing={loading}
      />

      {/* KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiStatCard
          label={t('support.metricTotal', 'Total Tickets')}
          value={metrics.total}
          icon={<AppIcon name="inbox" size="md" />}
          variant="slate"
        />
        <KpiStatCard
          label={t('support.statusCreated', 'Awaiting Action')}
          value={metrics.createdCount}
          icon={<AppIcon name="schedule" size="md" />}
          variant="amber"
        />
        <KpiStatCard
          label={t('support.statusInProgress', 'In Progress')}
          value={metrics.inProgressCount}
          icon={<AppIcon name="autorenew" size="md" />}
          variant="blue"
        />
        <KpiStatCard
          label={t('support.statusCompleted', 'Completed')}
          value={metrics.completedCount}
          icon={<AppIcon name="check_circle" size="md" />}
          variant="emerald"
        />
      </div>

      {/* Filter Bar */}
      <TableFilterBar<SupportStatusFilter>
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder={t(
          'support.searchPlaceholderGlobal',
          'Search by ticket #, title, tenant...',
        )}
        stageFilters={stageFilters}
        activeStage={selectedStatus}
        onStageChange={(st) => {
          setSelectedStatus(st);
          setPage(1);
        }}
        topRightActions={
          <CountSummaryPill
            icon="support_agent"
            label={t('support.metricTotal', 'Total Tickets')}
            count={total}
          />
        }
        dropdownFilters={
          <div className="w-full sm:max-w-xs">
            <SearchableSelect
              options={tenantFilterOptions}
              value={selectedTenantId}
              onChange={(val) => {
                setSelectedTenantId(val);
                setPage(1);
              }}
              placeholder={t('support.allTenants', 'All Tenants')}
            />
          </div>
        }
      />

      {/* Tickets Table */}
      <DataTableShell
        loading={loading}
        isEmpty={tickets.length === 0}
        emptyState={{
          icon: 'support_agent',
          title: t('support.noTicketsPlatform', 'No support tickets found'),
          description: t(
            'support.noTicketsPlatformDesc',
            'Tickets submitted by Dental Lab Admins across tenants will appear here for review and response.',
          ),
        }}
        pagination={{
          currentPage: page,
          totalPages,
          totalItems: total,
          pageSize,
          pageSizeOptions: [10, 25, 50, 100],
          onPageChange: setPage,
          onPageSizeChange: (sz) => {
            setPageSize(sz);
            setPage(1);
          },
        }}
        mobileCards={tickets.map((tItem) => (
          <div
            key={tItem.id}
            onClick={() => setActiveTicketId(tItem.id)}
            className="p-4 flex flex-col gap-3 cursor-pointer hover:bg-light-surface-container-low transition-colors"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <StageBadge variant="blue" size="sm" mono>
                  #{tItem.ticketNumber}
                </StageBadge>
                <div className="min-w-0">
                  <div className="font-headline font-bold text-body-md text-light-on-surface truncate">
                    {tItem.tenant?.name || 'Unknown'}
                  </div>
                  <div className="font-label text-label-sm text-light-on-surface-variant">
                    {tItem.branch ? tItem.branch.name : t('support.mainBranch', 'Main')}
                  </div>
                </div>
              </div>

              <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                <select
                  value={tItem.status}
                  disabled={updatingStatusId === tItem.id}
                  onChange={(e) =>
                    handleStatusChange(tItem.id, e.target.value as SupportTicketStatus)
                  }
                  className={`ui-select !min-h-[36px] !py-1 !px-2.5 text-label-sm font-semibold ${getStatusSelectTextClass(
                    tItem.status,
                  )}`}
                >
                  <option value="CREATED">{t('support.statusCreated', 'Created')}</option>
                  <option value="IN_PROGRESS">
                    {t('support.statusInProgress', 'In Progress')}
                  </option>
                  <option value="COMPLETED">{t('support.statusCompleted', 'Completed')}</option>
                </select>
              </div>
            </div>

            <div>
              <div className="font-semibold text-body-md text-light-on-surface">{tItem.title}</div>
              {tItem.description && (
                <p className="font-body text-body-sm text-light-on-surface-variant m-0 mt-0.5 line-clamp-2">
                  {tItem.description}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-hairline-border text-label-sm text-light-on-surface-variant">
              <div className="flex flex-col">
                <span className="font-semibold text-light-on-surface">
                  {tItem.createdBy?.name || 'Lab Admin'}
                </span>
                <span className="font-mono">
                  {formatDate(tItem.createdAt, { format: 'medium' })} • {formatTime(tItem.createdAt)}
                </span>
              </div>

              <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                <StageBadge variant="slate" size="sm" mono>
                  <AppIcon name="chat_bubble_outline" size="xs" />
                  <span>{tItem._count?.messages || 0}</span>
                </StageBadge>

                <button
                  type="button"
                  onClick={() => setActiveTicketId(tItem.id)}
                  className="ui-btn-secondary !min-h-[38px] !px-3 !py-1.5 text-label-md"
                >
                  <span>{t('support.openAndReply', 'Open')}</span>
                  <AppIcon name="open_in_new" size="xs" />
                </button>
              </div>
            </div>
          </div>
        ))}
      >
        <table className="w-full min-w-[880px] border-collapse text-left text-body-sm">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant w-[110px]">
                {t('support.ticketNumber', 'Ticket #')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant w-[180px]">
                {t('support.tenant', 'Tenant')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('support.ticketName', 'Issue Summary')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant w-[160px]">
                {t('common.status', 'Status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant w-[170px]">
                {t('support.createdBy', 'Author')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant w-[160px]">
                {t('support.date', 'Submitted')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-center w-[90px]">
                {t('support.replies', 'Replies')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right w-[120px]">
                {t('common.actions', 'Action')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {tickets.map((tItem) => (
              <tr
                key={tItem.id}
                onClick={() => setActiveTicketId(tItem.id)}
                className="cursor-pointer hover:bg-light-surface-container-low transition-colors"
              >
                <td className="px-4 py-3.5 align-middle">
                  <StageBadge variant="blue" size="sm" mono>
                    #{tItem.ticketNumber}
                  </StageBadge>
                </td>

                <td className="px-4 py-3.5 align-middle">
                  <div className="font-semibold text-light-on-surface">
                    {tItem.tenant?.name || 'Unknown'}
                  </div>
                  <div className="font-label text-label-sm text-light-on-surface-variant">
                    {tItem.branch ? tItem.branch.name : t('support.mainBranch', 'Main')}
                  </div>
                </td>

                <td className="px-4 py-3.5 align-middle">
                  <div className="font-semibold text-light-on-surface">{tItem.title}</div>
                  <div className="text-label-sm text-light-on-surface-variant truncate max-w-[300px] mt-0.5">
                    {tItem.description}
                  </div>
                </td>

                <td className="px-4 py-3.5 align-middle" onClick={(e) => e.stopPropagation()}>
                  <select
                    value={tItem.status}
                    disabled={updatingStatusId === tItem.id}
                    onChange={(e) =>
                      handleStatusChange(tItem.id, e.target.value as SupportTicketStatus)
                    }
                    className={`ui-select !min-h-[36px] !py-1 !px-2.5 text-label-md font-semibold ${getStatusSelectTextClass(
                      tItem.status,
                    )}`}
                  >
                    <option value="CREATED">{t('support.statusCreated', 'Created')}</option>
                    <option value="IN_PROGRESS">
                      {t('support.statusInProgress', 'In Progress')}
                    </option>
                    <option value="COMPLETED">{t('support.statusCompleted', 'Completed')}</option>
                  </select>
                </td>

                <td className="px-4 py-3.5 align-middle">
                  <div className="font-medium text-light-on-surface">
                    {tItem.createdBy?.name || 'Lab Admin'}
                  </div>
                  <div className="text-label-sm text-light-on-surface-variant truncate max-w-[160px]">
                    {tItem.createdBy?.email}
                  </div>
                </td>

                <td className="px-4 py-3.5 align-middle whitespace-nowrap font-mono text-label-md text-light-on-surface-variant">
                  {formatDate(tItem.createdAt, { format: 'medium' })}{' '}
                  <span className="opacity-75">{formatTime(tItem.createdAt)}</span>
                </td>

                <td className="px-4 py-3.5 align-middle text-center">
                  <StageBadge variant="slate" size="sm" mono>
                    <AppIcon name="chat_bubble_outline" size="xs" />
                    <span>{tItem._count?.messages || 0}</span>
                  </StageBadge>
                </td>

                <td
                  className="px-4 py-3.5 align-middle text-right whitespace-nowrap"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => setActiveTicketId(tItem.id)}
                    className="ui-btn-secondary !min-h-[36px] !px-3 !py-1.5 text-label-md"
                  >
                    <span>{t('support.openAndReply', 'Open')}</span>
                    <AppIcon name="open_in_new" size="xs" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {/* Ticket Conversation & Details Modal */}
      <TicketDetailModal
        isOpen={Boolean(activeTicketId)}
        ticketId={activeTicketId}
        onClose={() => setActiveTicketId(null)}
        onTicketUpdated={handleTicketUpdated}
      />
    </div>
  );
};
