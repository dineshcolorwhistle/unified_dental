import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit2,
  MessageSquare,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useToast } from '../../core/context/ToastContext';
import {
  supportService,
  SupportTicket,
  SupportTicketStatus,
} from '../../services/supportService';
import { CreateTicketModal } from '../../components/support/CreateTicketModal';
import { EditTicketModal } from '../../components/support/EditTicketModal';
import { DeleteTicketConfirmModal } from '../../components/support/DeleteTicketConfirmModal';
import { TicketDetailModal } from '../../components/support/TicketDetailModal';
import {
  ActionWellButton,
  DataTableShell,
  IconWell,
  PageHeader,
  StageBadge,
  TableFilterBar,
  type StageFilterOption,
} from '../../components/ui';
import { formatDate, formatTime } from '../../core/utils/dateUtils';

type SupportStatusFilter = 'ALL' | SupportTicketStatus;

export const LabSupportPortalPage: React.FC = () => {
  const { t } = useTranslation();
  const toast = useToast();
  const { user, isTenantAdmin, isLabAdmin } = useAuth();

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<SupportStatusFilter>('ALL');

  // Modals state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<SupportTicket | null>(null);
  const [deletingTicket, setDeletingTicket] = useState<SupportTicket | null>(null);
  const [activeDetailTicketId, setActiveDetailTicketId] = useState<string | null>(null);

  // Pagination (Rule 11 compliant)
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const canCreateAndEdit = Boolean(isLabAdmin || user?.isSuperAdmin);
  const canDelete = Boolean(isTenantAdmin || user?.isSuperAdmin);

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await supportService.getTickets({
        status: selectedStatus !== 'ALL' ? (selectedStatus as SupportTicketStatus) : undefined,
        search: search.trim() || undefined,
        page,
        limit: pageSize,
      });
      setTickets(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err: any) {
      console.error('Failed to load tickets:', err);
      toast.error(err?.response?.data?.message || t('support.loadError', 'Failed to load tickets.'));
    } finally {
      setLoading(false);
    }
  }, [selectedStatus, search, page, pageSize, t, toast]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const handleTicketCreated = () => {
    setPage(1);
    fetchTickets();
  };

  const handleTicketUpdated = (updated: SupportTicket) => {
    setTickets((prev) => prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
    if (editingTicket?.id === updated.id) {
      setEditingTicket(null);
    }
  };

  const handleTicketDeleted = (deletedId: string) => {
    setTickets((prev) => prev.filter((item) => item.id !== deletedId));
    setTotal((prev) => Math.max(0, prev - 1));
  };

  const renderStatusBadge = (status: SupportTicketStatus) => {
    switch (status) {
      case 'CREATED':
        return (
          <StageBadge variant="amber" size="sm">
            <Clock size={12} className="inline mr-1" />
            {t('support.statusCreated', 'Created')}
          </StageBadge>
        );
      case 'IN_PROGRESS':
        return (
          <StageBadge variant="blue" size="sm">
            <RefreshCw size={11} className="inline mr-1 animate-spin" />
            {t('support.statusInProgress', 'In Progress')}
          </StageBadge>
        );
      case 'COMPLETED':
        return (
          <StageBadge variant="emerald" size="sm">
            <CheckCircle2 size={12} className="inline mr-1" />
            {t('support.statusCompleted', 'Completed')}
          </StageBadge>
        );
    }
  };

  const stageFilters: StageFilterOption<SupportStatusFilter>[] = [
    { key: 'ALL', label: t('support.allTickets', 'All Tickets'), variant: 'blue' },
    { key: 'CREATED', label: t('support.statusCreated', 'Created'), variant: 'amber' },
    { key: 'IN_PROGRESS', label: t('support.statusInProgress', 'In Progress'), variant: 'blue' },
    { key: 'COMPLETED', label: t('support.statusCompleted', 'Completed'), variant: 'emerald' },
  ];

  return (
    <div className="lab-support-page flex flex-col gap-5">
      <PageHeader
        title={t('support.labPortalTitle', 'Dental Lab Support Portal')}
        subtitle={t(
          'support.labPortalSubtitle',
          'Raise technical tickets, track resolution progress, and communicate directly with Platform Admins.',
        )}
        leadingIcon={<IconWell icon="support_agent" variant="emerald" size="lg" iconSize="lg" />}
        onRefresh={() => fetchTickets()}
        refreshing={loading}
        actions={
          canCreateAndEdit ? (
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="ui-btn-primary whitespace-nowrap"
            >
              <Plus size={16} />
              <span>{t('support.createNewTicket', 'Create Ticket')}</span>
            </button>
          ) : (
            <StageBadge variant="amber" size="md">
              <Shield size={13} className="inline mr-1" />
              {t('support.tenantAdminNote', 'Tenant Admin (View & Delete mode)')}
            </StageBadge>
          )
        }
      />

      {/* Status Pills + Search Filter Bar */}
      <TableFilterBar<SupportStatusFilter>
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder={t('support.searchPlaceholder', 'Search ticket # or title...')}
        stageFilters={stageFilters}
        activeStage={selectedStatus}
        onStageChange={(val) => {
          setSelectedStatus(val);
          setPage(1);
        }}
      />

      {/* Responsive Tickets Table + Mobile Cards + Rule-11 Pagination */}
      <DataTableShell
        loading={loading}
        isEmpty={tickets.length === 0}
        emptyState={{
          icon: 'support_agent',
          title: t('support.noTicketsFound', 'No support tickets found'),
          description:
            search || selectedStatus !== 'ALL'
              ? t('support.noFilteredTickets', 'No tickets match your filter criteria.')
              : t(
                  'support.noTicketsIntro',
                  'Need help with work orders, integrations, or billing? Create a support ticket to get assistance.',
                ),
          action:
            canCreateAndEdit && !search && selectedStatus === 'ALL' ? (
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="ui-btn-primary"
              >
                <Plus size={16} />
                <span>{t('support.createFirstTicket', 'Create First Ticket')}</span>
              </button>
            ) : undefined,
        }}
        pagination={{
          currentPage: page,
          totalPages,
          pageSize,
          pageSizeOptions: [10, 25, 50, 100],
          totalItems: total,
          onPageChange: setPage,
          onPageSizeChange: (sz) => {
            setPageSize(sz);
            setPage(1);
          },
        }}
        mobileCards={
          <div className="divide-y divide-hairline-border">
            {tickets.map((tItem) => (
              <div
                key={tItem.id}
                onClick={() => setActiveDetailTicketId(tItem.id)}
                className="p-4 space-y-3 cursor-pointer hover:bg-slate-well/40 transition-colors"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <StageBadge variant="emerald" size="sm" mono>
                      #{tItem.ticketNumber}
                    </StageBadge>
                    {renderStatusBadge(tItem.status)}
                  </div>
                  <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant shrink-0">
                    <MessageSquare size={13} />
                    {tItem._count?.messages || 0}
                  </span>
                </div>

                <div>
                  <div className="font-body text-body-md font-semibold text-light-on-surface break-words">
                    {tItem.title}
                  </div>
                  {tItem.description && (
                    <div className="font-body text-body-sm text-light-on-surface-variant line-clamp-2 mt-0.5">
                      {tItem.description}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm text-light-on-surface-variant">
                  <span>
                    {tItem.branch?.name || t('support.allBranches', 'Main')} •{' '}
                    {tItem.createdBy?.name || 'User'}
                  </span>
                  <span className="tabular-nums">
                    {formatDate(tItem.createdAt, { format: 'medium' })} {formatTime(tItem.createdAt)}
                  </span>
                </div>

                <div
                  className="flex items-center justify-end gap-2 pt-2 border-t border-hairline-border"
                  onClick={(e) => e.stopPropagation()}
                >
                  <ActionWellButton
                    icon={<MessageSquare size={15} />}
                    variant="blue"
                    label={t('support.viewConversation', 'View Conversation')}
                    onClick={() => setActiveDetailTicketId(tItem.id)}
                  />
                  {canCreateAndEdit && (
                    <ActionWellButton
                      icon={<Edit2 size={15} />}
                      variant="slate"
                      label={t('common.edit', 'Edit Ticket')}
                      onClick={() => setEditingTicket(tItem)}
                    />
                  )}
                  {canDelete && (
                    <ActionWellButton
                      icon={<Trash2 size={15} />}
                      variant="rose"
                      label={t('common.delete', 'Delete Ticket')}
                      onClick={() => setDeletingTicket(tItem)}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        }
      >
        <table className="w-full min-w-[760px] border-collapse text-left">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 w-[130px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('support.ticketNumber', 'Ticket #')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('support.ticketName', 'Ticket Name')}
              </th>
              <th className="px-4 py-3 w-[140px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('common.status', 'Status')}
              </th>
              <th className="px-4 py-3 w-[140px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('support.branch', 'Branch')}
              </th>
              <th className="px-4 py-3 w-[170px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('support.createdBy', 'Created By')}
              </th>
              <th className="px-4 py-3 w-[160px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider">
                {t('support.creationDate', 'Date & Time')}
              </th>
              <th className="px-4 py-3 w-[90px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-center">
                {t('support.replies', 'Replies')}
              </th>
              <th className="px-4 py-3 w-[130px] font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-right">
                {t('common.actions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {tickets.map((tItem) => (
              <tr
                key={tItem.id}
                onClick={() => setActiveDetailTicketId(tItem.id)}
                className="hover:bg-slate-well/40 transition-colors cursor-pointer"
              >
                <td className="px-4 py-3">
                  <StageBadge variant="emerald" size="sm" mono>
                    #{tItem.ticketNumber}
                  </StageBadge>
                </td>

                <td className="px-4 py-3">
                  <div className="font-body text-body-md font-semibold text-light-on-surface">
                    {tItem.title}
                  </div>
                  <div className="font-body text-body-sm text-light-on-surface-variant truncate max-w-[340px] mt-0.5">
                    {tItem.description}
                  </div>
                </td>

                <td className="px-4 py-3">{renderStatusBadge(tItem.status)}</td>

                <td className="px-4 py-3 font-body text-body-sm text-light-on-surface">
                  {tItem.branch?.name || (
                    <span className="text-light-on-surface-variant italic">
                      {t('support.allBranches', 'Main')}
                    </span>
                  )}
                </td>

                <td className="px-4 py-3">
                  <div className="font-body text-body-sm font-medium text-light-on-surface">
                    {tItem.createdBy?.name || 'User'}
                  </div>
                  <div className="font-body text-xs text-light-on-surface-variant">
                    {tItem.createdBy?.email}
                  </div>
                </td>

                <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                  {formatDate(tItem.createdAt, { format: 'medium' })}{' '}
                  <span>{formatTime(tItem.createdAt)}</span>
                </td>

                <td className="px-4 py-3 text-center">
                  <span className="inline-flex items-center gap-1 font-label text-label-md text-light-on-surface-variant tabular-nums">
                    <MessageSquare size={13} />
                    {tItem._count?.messages || 0}
                  </span>
                </td>

                <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <ActionWellButton
                      icon={<MessageSquare size={14} />}
                      variant="blue"
                      label={t('support.viewConversation', 'View Conversation')}
                      onClick={() => setActiveDetailTicketId(tItem.id)}
                    />
                    {canCreateAndEdit && (
                      <ActionWellButton
                        icon={<Edit2 size={14} />}
                        variant="slate"
                        label={t('common.edit', 'Edit Ticket')}
                        onClick={() => setEditingTicket(tItem)}
                      />
                    )}
                    {canDelete && (
                      <ActionWellButton
                        icon={<Trash2 size={14} />}
                        variant="rose"
                        label={t('common.delete', 'Delete Ticket')}
                        onClick={() => setDeletingTicket(tItem)}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {/* Modals */}
      <CreateTicketModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSuccess={handleTicketCreated}
      />

      <EditTicketModal
        isOpen={Boolean(editingTicket)}
        ticket={editingTicket}
        onClose={() => setEditingTicket(null)}
        onSuccess={handleTicketUpdated}
      />

      <DeleteTicketConfirmModal
        isOpen={Boolean(deletingTicket)}
        ticket={deletingTicket}
        onClose={() => setDeletingTicket(null)}
        onSuccess={handleTicketDeleted}
      />

      <TicketDetailModal
        isOpen={Boolean(activeDetailTicketId)}
        ticketId={activeDetailTicketId}
        onClose={() => setActiveDetailTicketId(null)}
        onTicketUpdated={handleTicketUpdated}
      />
    </div>
  );
};
