import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { useAuth } from '../core/context/AuthContext';
import { useToast } from '../core/context/ToastContext';
import { formatDateTime } from '../core/utils/dateUtils';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { Tooltip } from '../components/common/Tooltip';
import { DeleteConfirmationModal } from '../components/common/DeleteConfirmationModal';
import {
  AppIcon,
  PageHeader,
  KpiStatCard,
  CountSummaryPill,
  TableFilterBar,
  DataTableShell,
  StageBadge,
  ModalShell,
} from '../components/ui';
import type { StageVariant } from '../components/ui/StageBadge';
import type { StageFilterOption } from '../components/ui/TableFilterBar';

interface QrInquiryItem {
  id: string;
  tenantId: string;
  workOrderId: string;
  workOrderFolio: string;
  name: string;
  email: string;
  phone: string;
  message?: string | null;
  status: string;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  tenant: {
    id: string;
    name: string;
    slug: string;
    logoUrl?: string | null;
  };
  workOrder?: {
    id: string;
    folioNumber: string;
    status: string;
    patient?: string | null;
  } | null;
}

type InquiryStatusFilter = 'ALL' | 'NEW' | 'CONTACTED' | 'CLOSED';

export const QrInquiriesPage: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isSuperAdmin = Boolean(user?.isSuperAdmin);
  const toast = useToast();

  const [inquiries, setInquiries] = useState<QrInquiryItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Filters
  const [search, setSearch] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<InquiryStatusFilter>('ALL');
  const [selectedTenant, setSelectedTenant] = useState<string>('ALL');
  const [tenantsList, setTenantsList] = useState<Array<{ value: string; label: string }>>([]);

  // Modals
  const [inquiryToView, setInquiryToView] = useState<QrInquiryItem | null>(null);
  const [inquiryToDelete, setInquiryToDelete] = useState<QrInquiryItem | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);

  useEffect(() => {
    if (!isSuperAdmin) return;
    api
      .get('/tenants')
      .then((res) => {
        const items = Array.isArray(res.data) ? res.data : res.data?.data || [];
        setTenantsList([
          { value: 'ALL', label: t('qrInquiries.filters.allTenants', 'All Tenants') },
          ...items.map((ten: any) => ({
            value: ten.id,
            label: `${ten.name} (${ten.slug})`,
          })),
        ]);
      })
      .catch(() => {});
  }, [isSuperAdmin, t]);

  const fetchInquiries = useCallback(async () => {
    try {
      setLoading(true);
      const params: any = {
        page: currentPage,
        limit: pageSize,
      };
      if (search.trim()) params.search = search.trim();
      if (selectedStatus !== 'ALL') params.status = selectedStatus;
      if (isSuperAdmin && selectedTenant !== 'ALL') params.tenantId = selectedTenant;

      const res = await api.get('/platform/qr-inquiries', { params });
      const raw = res.data;
      const data: QrInquiryItem[] = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.data)
          ? raw.data
          : [];
      const meta = (res as any).meta || raw?.meta || {};

      setInquiries(data);
      const total = meta.total !== undefined ? meta.total : data.length;
      setTotalCount(total);
      setTotalPages(meta.totalPages || Math.max(1, Math.ceil(total / pageSize)));
    } catch (err) {
      console.error('Failed to load QR inquiries:', err);
      toast.error(t('qrInquiries.loadFailed', 'Failed to load QR inquiries'));
    } finally {
      setLoading(false);
    }
  }, [currentPage, isSuperAdmin, pageSize, search, selectedStatus, selectedTenant, t, toast]);

  useEffect(() => {
    fetchInquiries();
  }, [fetchInquiries]);

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    try {
      setUpdatingStatus(true);
      await api.patch(`/platform/qr-inquiries/${id}/status`, { status: newStatus });
      toast.success(t('qrInquiries.statusUpdated', 'Inquiry status updated'));
      if (inquiryToView && inquiryToView.id === id) {
        setInquiryToView({ ...inquiryToView, status: newStatus });
      }
      fetchInquiries();
    } catch (err: any) {
      console.error('Failed to update status:', err);
      toast.error(
        err?.response?.data?.message ||
          t('qrInquiries.statusUpdateFailed', 'Failed to update status'),
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleDeleteInquiry = async () => {
    if (!inquiryToDelete) return;
    try {
      setDeleting(true);
      await api.delete(`/platform/qr-inquiries/${inquiryToDelete.id}`);
      toast.success(t('qrInquiries.deleteSuccess', 'Inquiry deleted successfully'));
      setInquiryToDelete(null);
      fetchInquiries();
    } finally {
      setDeleting(false);
    }
  };

  const getStatusMeta = (status: string): { label: string; variant: StageVariant } => {
    switch (status) {
      case 'NEW':
        return { label: t('qrInquiries.statusNew', 'New Lead'), variant: 'blue' };
      case 'CONTACTED':
        return { label: t('qrInquiries.statusContacted', 'Contacted'), variant: 'amber' };
      case 'CLOSED':
        return { label: t('qrInquiries.statusClosed', 'Closed'), variant: 'emerald' };
      default:
        return { label: status, variant: 'slate' };
    }
  };

  const statusStageFilters: StageFilterOption<InquiryStatusFilter>[] = useMemo(
    () => [
      { key: 'ALL', label: t('common.allStatuses', 'All Statuses'), variant: 'slate' },
      { key: 'NEW', label: t('qrInquiries.statusNew', 'New Lead'), variant: 'blue' },
      { key: 'CONTACTED', label: t('qrInquiries.statusContacted', 'Contacted'), variant: 'amber' },
      { key: 'CLOSED', label: t('qrInquiries.statusClosed', 'Closed'), variant: 'emerald' },
    ],
    [t],
  );

  const newLeadsCount = inquiries.filter((i) => i.status === 'NEW').length;
  const contactedCount = inquiries.filter((i) => i.status === 'CONTACTED').length;

  return (
    <div className="flex flex-col gap-5 pb-10">
      <PageHeader
        title={t('qrInquiries.title', 'QR Tracking Inquiries & Leads')}
        subtitle={t(
          'qrInquiries.subtitle',
          'Review and manage prospective client inquiries submitted via public Work Order QR tracking pages.',
        )}
        leadingIcon={<AppIcon name="qr_code_2" size="lg" />}
        badge={{
          label: String(totalCount),
          variant: 'blue',
        }}
        onRefresh={fetchInquiries}
        refreshing={loading}
      />

      {/* KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiStatCard
          label={t('qrInquiries.stats.total', 'Total Inquiries')}
          value={totalCount}
          icon={<AppIcon name="inbox" size="md" />}
          variant="blue"
        />
        <KpiStatCard
          label={t('qrInquiries.stats.newLeads', 'New Leads')}
          value={newLeadsCount}
          icon={<AppIcon name="schedule" size="md" />}
          variant="violet"
        />
        <KpiStatCard
          label={t('qrInquiries.stats.contacted', 'Contacted')}
          value={contactedCount}
          icon={<AppIcon name="chat_bubble_outline" size="md" />}
          variant="amber"
        />
      </div>

      {/* Filters & Search Bar */}
      <TableFilterBar<InquiryStatusFilter>
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setCurrentPage(1);
        }}
        searchPlaceholder={t(
          'qrInquiries.searchPlaceholder',
          'Search by name, email, phone, or folio...',
        )}
        stageFilters={statusStageFilters}
        activeStage={selectedStatus}
        onStageChange={(st) => {
          setSelectedStatus(st);
          setCurrentPage(1);
        }}
        topRightActions={
          <CountSummaryPill
            icon="inbox"
            label={t('qrInquiries.stats.total', 'Total Inquiries')}
            count={totalCount}
          />
        }
        dropdownFilters={
          isSuperAdmin ? (
            <div className="w-full sm:max-w-xs">
              <SearchableSelect
                options={tenantsList}
                value={selectedTenant}
                onChange={(val) => {
                  setSelectedTenant(val);
                  setCurrentPage(1);
                }}
                placeholder={t('qrInquiries.filters.tenantPlaceholder', 'Filter by Tenant')}
              />
            </div>
          ) : undefined
        }
      />

      {/* Inquiries DataTableShell */}
      <DataTableShell
        loading={loading}
        isEmpty={inquiries.length === 0}
        emptyState={{
          icon: 'inbox',
          title: t('qrInquiries.noInquiriesFound', 'No QR inquiries found'),
          description: t(
            'qrInquiries.noInquiriesDesc',
            'Leads submitted via the public QR tracking page will appear here.',
          ),
        }}
        pagination={{
          currentPage,
          totalPages,
          totalItems: totalCount,
          pageSize,
          pageSizeOptions: [10, 25, 50, 100],
          onPageChange: setCurrentPage,
          onPageSizeChange: (sz) => {
            setPageSize(sz);
            setCurrentPage(1);
          },
        }}
        mobileCards={inquiries.map((inquiry) => {
          const statusMeta = getStatusMeta(inquiry.status);

          return (
            <div key={inquiry.id} className="p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StageBadge variant="blue" size="sm" mono>
                      {inquiry.workOrderFolio}
                    </StageBadge>
                    <StageBadge variant={statusMeta.variant} size="sm" showDot>
                      {statusMeta.label}
                    </StageBadge>
                  </div>
                  <div className="font-headline font-bold text-title-md text-light-on-surface mt-1.5">
                    {inquiry.name}
                  </div>
                  <div className="font-label text-label-sm text-light-on-surface-variant">
                    {inquiry.tenant?.name || '—'}
                    {inquiry.workOrder?.patient ? ` • ${inquiry.workOrder.patient}` : ''}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1 text-body-sm text-light-on-surface-variant">
                <div className="flex items-center gap-1.5">
                  <AppIcon name="mail" size="xs" className="shrink-0" />
                  <span className="truncate">{inquiry.email}</span>
                </div>
                {inquiry.phone && (
                  <div className="flex items-center gap-1.5 font-mono">
                    <AppIcon name="call" size="xs" className="shrink-0" />
                    <span>{inquiry.phone}</span>
                  </div>
                )}
              </div>

              {inquiry.message && (
                <p className="font-body text-body-sm text-light-on-surface bg-light-surface-container-low border border-hairline-border rounded-lg p-2.5 m-0 line-clamp-2">
                  {inquiry.message}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-hairline-border">
                <span className="font-mono text-label-sm text-light-on-surface-variant">
                  {formatDateTime(inquiry.createdAt)}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInquiryToView(inquiry)}
                    aria-label={t('qrInquiries.viewTooltip', 'View Lead Details')}
                    className="ui-btn-icon !w-10 !h-10 text-light-primary"
                  >
                    <AppIcon name="visibility" size="md" />
                  </button>

                  {inquiry.status === 'NEW' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus(inquiry.id, 'CONTACTED')}
                      aria-label={t('qrInquiries.markContactedTooltip', 'Mark as Contacted')}
                      className="ui-btn-icon !w-10 !h-10 text-stage-amber-text hover:bg-stage-amber-bg"
                    >
                      <AppIcon name="check_circle" size="md" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setInquiryToDelete(inquiry)}
                    aria-label={t('common.delete', 'Delete Lead')}
                    className="ui-btn-icon !w-10 !h-10 text-light-error hover:bg-stage-rose-bg"
                  >
                    <AppIcon name="delete" size="md" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      >
        <table className="w-full min-w-[960px] border-collapse text-left text-body-sm">
          <thead>
            <tr className="bg-slate-well border-b border-hairline-border">
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('qrInquiries.table.tenant', 'Tenant Organization')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('qrInquiries.table.workOrder', 'WO Folio')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant">
                {t('qrInquiries.table.contact', 'Contact Lead')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                {t('qrInquiries.table.phone', 'Phone')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant w-[240px] max-w-[240px]">
                {t('qrInquiries.table.message', 'Message')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                {t('qrInquiries.table.date', 'Submitted At')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant whitespace-nowrap">
                {t('qrInquiries.table.status', 'Status')}
              </th>
              <th className="px-4 py-3 font-label text-label-sm font-semibold uppercase tracking-wider text-light-on-surface-variant text-right whitespace-nowrap">
                {t('common.actions', 'Actions')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline-border">
            {inquiries.map((inquiry) => {
              const statusMeta = getStatusMeta(inquiry.status);

              return (
                <tr key={inquiry.id} className="hover:bg-light-surface-container-low transition-colors">
                  <td className="px-4 py-3.5 align-middle">
                    <div className="flex items-center gap-2">
                      <AppIcon name="apartment" size="sm" className="text-light-primary shrink-0" />
                      <div className="min-w-0">
                        <div className="font-bold text-light-on-surface">
                          {inquiry.tenant?.name || '—'}
                        </div>
                        <div className="font-mono text-label-sm text-light-on-surface-variant">
                          {inquiry.tenant?.slug}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <StageBadge variant="blue" size="sm" mono>
                      {inquiry.workOrderFolio}
                    </StageBadge>
                    {inquiry.workOrder?.patient && (
                      <div className="text-label-sm text-light-on-surface-variant mt-1">
                        {inquiry.workOrder.patient}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3.5 align-middle">
                    <div className="font-bold text-light-on-surface">{inquiry.name}</div>
                    <div className="flex items-center gap-1 text-label-sm text-light-on-surface-variant mt-0.5">
                      <AppIcon name="mail" size="xs" />
                      <span>{inquiry.email}</span>
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5 font-mono font-semibold text-light-on-surface">
                      <AppIcon name="call" size="xs" className="text-light-on-surface-variant" />
                      <span>{inquiry.phone || '—'}</span>
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-middle w-[240px] max-w-[240px] overflow-hidden">
                    {inquiry.message ? (
                      <Tooltip
                        content={
                          <div className="max-w-[280px] leading-relaxed break-words">
                            {inquiry.message}
                          </div>
                        }
                      >
                        <div className="truncate text-light-on-surface-variant cursor-help max-w-[240px]">
                          {inquiry.message}
                        </div>
                      </Tooltip>
                    ) : (
                      <span className="italic text-label-sm text-light-on-surface-variant">
                        {t('common.none', 'None')}
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-3.5 align-middle whitespace-nowrap font-mono text-label-md text-light-on-surface-variant">
                    {formatDateTime(inquiry.createdAt)}
                  </td>

                  <td className="px-4 py-3.5 align-middle whitespace-nowrap">
                    <StageBadge variant={statusMeta.variant} showDot size="sm">
                      {statusMeta.label}
                    </StageBadge>
                  </td>

                  <td className="px-4 py-3.5 align-middle text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <Tooltip content={t('qrInquiries.viewTooltip', 'View Lead Details')}>
                        <button
                          type="button"
                          onClick={() => setInquiryToView(inquiry)}
                          aria-label={t('qrInquiries.viewTooltip', 'View Lead Details')}
                          className="ui-btn-icon !w-9 !h-9 text-light-primary"
                        >
                          <AppIcon name="visibility" size="sm" />
                        </button>
                      </Tooltip>

                      {inquiry.status === 'NEW' && (
                        <Tooltip content={t('qrInquiries.markContactedTooltip', 'Mark as Contacted')}>
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(inquiry.id, 'CONTACTED')}
                            aria-label={t('qrInquiries.markContactedTooltip', 'Mark as Contacted')}
                            className="ui-btn-icon !w-9 !h-9 text-stage-amber-text hover:bg-stage-amber-bg"
                          >
                            <AppIcon name="check_circle" size="sm" />
                          </button>
                        </Tooltip>
                      )}

                      <Tooltip content={t('common.delete', 'Delete Lead')}>
                        <button
                          type="button"
                          onClick={() => setInquiryToDelete(inquiry)}
                          aria-label={t('common.delete', 'Delete Lead')}
                          className="ui-btn-icon !w-9 !h-9 text-light-error hover:bg-stage-rose-bg hover:border-stage-rose-border"
                        >
                          <AppIcon name="delete" size="sm" />
                        </button>
                      </Tooltip>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </DataTableShell>

      {/* MODAL: INQUIRY DETAILS & STATUS UPDATE */}
      <ModalShell
        isOpen={Boolean(inquiryToView)}
        onClose={() => setInquiryToView(null)}
        title={t('qrInquiries.detailsTitle', 'Lead Inquiry Details')}
        subtitle={t('qrInquiries.detailsSubtitle', 'Submitted via Work Order QR public tracking page')}
        icon={<AppIcon name="qr_code_2" size="md" />}
        iconVariant="blue"
        size="md"
        footer={
          <div className="flex justify-end w-full">
            <button
              type="button"
              onClick={() => setInquiryToView(null)}
              className="ui-btn-secondary w-full sm:w-auto justify-center min-h-[42px]"
            >
              {t('common.close', 'Close')}
            </button>
          </div>
        }
      >
        {inquiryToView && (
          <div className="flex flex-col gap-4">
            {/* Context Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-light-surface-container-low border border-hairline-border">
              <div>
                <div className="font-label text-label-sm font-bold uppercase text-light-on-surface-variant">
                  {t('qrInquiries.table.tenant', 'Tenant Organization')}
                </div>
                <div className="font-body text-body-md font-bold text-light-on-surface mt-0.5">
                  {inquiryToView.tenant?.name}
                </div>
                <div className="font-mono text-label-sm text-light-on-surface-variant">
                  slug: {inquiryToView.tenant?.slug}
                </div>
              </div>

              <div>
                <div className="font-label text-label-sm font-bold uppercase text-light-on-surface-variant">
                  {t('qrInquiries.table.workOrder', 'Work Order')}
                </div>
                <div className="font-mono text-body-md font-bold text-light-primary mt-0.5">
                  {inquiryToView.workOrderFolio}
                </div>
                {inquiryToView.workOrder?.patient && (
                  <div className="font-body text-label-sm text-light-on-surface-variant">
                    {inquiryToView.workOrder.patient}
                  </div>
                )}
              </div>
            </div>

            {/* Lead Contact Info */}
            <div className="flex flex-col gap-3">
              <div>
                <div className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                  {t('qrInquiries.contactName', 'Contact Name')}
                </div>
                <div className="font-headline text-title-md font-bold text-light-on-surface">
                  {inquiryToView.name}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                    {t('qrInquiries.email', 'Email Address')}
                  </div>
                  <a
                    href={`mailto:${inquiryToView.email}`}
                    className="font-body text-body-sm font-semibold text-light-primary hover:underline break-all"
                  >
                    {inquiryToView.email}
                  </a>
                </div>

                <div>
                  <div className="font-label text-label-sm font-semibold text-light-on-surface-variant">
                    {t('qrInquiries.phone', 'Phone Number')}
                  </div>
                  {inquiryToView.phone ? (
                    <a
                      href={`tel:${inquiryToView.phone}`}
                      className="font-mono text-body-sm font-semibold text-light-primary hover:underline"
                    >
                      {inquiryToView.phone}
                    </a>
                  ) : (
                    <span className="text-body-sm text-light-on-surface-variant">—</span>
                  )}
                </div>
              </div>

              {/* Message */}
              <div>
                <div className="font-label text-label-sm font-semibold text-light-on-surface-variant mb-1">
                  {t('qrInquiries.message', 'Message / Note')}
                </div>
                <div className="p-3.5 rounded-lg bg-light-surface-container-low border border-hairline-border font-body text-body-sm text-light-on-surface leading-relaxed min-h-[52px]">
                  {inquiryToView.message ||
                    t('common.noMessageProvided', 'No message provided by user.')}
                </div>
              </div>

              <div className="font-mono text-label-sm text-light-on-surface-variant">
                {t('qrInquiries.dateLabel', 'Received on')}:{' '}
                {formatDateTime(inquiryToView.createdAt)}
              </div>
            </div>

            {/* Status Update Row */}
            <div className="border-t border-hairline-border pt-4 flex flex-col gap-2.5">
              <div className="font-label text-label-md font-bold text-light-on-surface">
                {t('qrInquiries.updateStatus', 'Update Status')}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={updatingStatus || inquiryToView.status === 'NEW'}
                  onClick={() => handleUpdateStatus(inquiryToView.id, 'NEW')}
                  className={`min-h-[40px] px-3 py-2 rounded-lg font-label text-label-md font-semibold border transition-colors ${
                    inquiryToView.status === 'NEW'
                      ? 'bg-light-primary text-light-on-primary border-transparent shadow-bento'
                      : 'bg-light-surface border-stage-blue-border text-light-on-surface hover:bg-stage-blue-bg'
                  }`}
                >
                  {t('qrInquiries.statusNew', 'New')}
                </button>

                <button
                  type="button"
                  disabled={updatingStatus || inquiryToView.status === 'CONTACTED'}
                  onClick={() => handleUpdateStatus(inquiryToView.id, 'CONTACTED')}
                  className={`min-h-[40px] px-3 py-2 rounded-lg font-label text-label-md font-semibold border transition-colors ${
                    inquiryToView.status === 'CONTACTED'
                      ? 'bg-amber-500 text-slate-950 border-transparent shadow-bento'
                      : 'bg-light-surface border-stage-amber-border text-light-on-surface hover:bg-stage-amber-bg'
                  }`}
                >
                  {t('qrInquiries.statusContacted', 'Contacted')}
                </button>

                <button
                  type="button"
                  disabled={updatingStatus || inquiryToView.status === 'CLOSED'}
                  onClick={() => handleUpdateStatus(inquiryToView.id, 'CLOSED')}
                  className={`min-h-[40px] px-3 py-2 rounded-lg font-label text-label-md font-semibold border transition-colors ${
                    inquiryToView.status === 'CLOSED'
                      ? 'bg-emerald-600 text-white border-transparent shadow-bento'
                      : 'bg-light-surface border-stage-emerald-border text-light-on-surface hover:bg-stage-emerald-bg'
                  }`}
                >
                  {t('qrInquiries.statusClosed', 'Closed')}
                </button>
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* MODAL: DELETE CONFIRMATION */}
      <DeleteConfirmationModal
        isOpen={Boolean(inquiryToDelete)}
        onClose={() => !deleting && setInquiryToDelete(null)}
        onConfirm={handleDeleteInquiry}
        title={t('qrInquiries.deleteConfirmTitle', 'Delete Lead Inquiry?')}
        entityName={inquiryToDelete?.name}
        message={t('qrInquiries.deleteConfirmMsg', {
          name: inquiryToDelete?.name || '',
          defaultValue: `Are you sure you want to delete the inquiry from ${
            inquiryToDelete?.name || ''
          }? This action cannot be undone.`,
        })}
        confirmText={t('common.delete', 'Delete')}
        loading={deleting}
      />
    </div>
  );
};
