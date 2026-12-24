import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useNotifications } from '../../core/context/NotificationContext';
import { useToast } from '../../core/context/ToastContext';
import { clinicLabService, type ClinicLabItem, type ClinicLabStats } from '../../services/clinicLabService';
import type {
  BranchPartnerInfo,
  IncomingConnectionRequest,
  PartnerConnectionStatus,
  SameTenantBranchesResponse,
} from '../../services/labClinicService';
import { Tooltip } from '../../components/common/Tooltip';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { formatDate } from '../../core/utils/dateUtils';
import { getApiErrorMessage } from '../../core/utils/apiError';
import {
  PageHeader,
  KpiStatCard,
  TableFilterBar,
  DataTableShell,
  ModalShell,
  SegmentedTabs,
  StageBadge,
  IconWell,
  ActionWellButton,
  type StageFilterOption,
} from '../../components/ui';
import {
  PartnerIdentityBanner,
  PartnerDetailsCard,
  PartnerConnectionFormModal,
  RejectConnectionModal,
  DisconnectConnectionModal,
  CancelConnectionRequestModal,
  IncomingRequestsView,
  ConnectionStatusBadge,
  getDisplayHost,
  type PartnerModalMode,
  type PartnerFormSubmitPayload,
} from '../../components/connections';
import {
  FlaskConical,
  Plus,
  ChevronDown,
  ChevronUp,
  Globe,
  Calendar,
  Link2,
  Trash2,
  Eye,
  Edit2,
  Unlink,
  RotateCcw,
  XCircle,
  Inbox,
  ListChecks,
  FilePlus2,
} from 'lucide-react';
import { CreateClinicWorkOrderModal } from '../../components/clinic/CreateClinicWorkOrderModal';

type StatusFilter = 'ALL' | PartnerConnectionStatus;
type PageViewTab = 'directory' | 'incoming';

export const ClinicLabsPage: React.FC = () => {
  const { t } = useTranslation();
  const { socket } = useNotifications();
  const { toast } = useToast();
  const toastRef = React.useRef(toast);
  toastRef.current = toast;
  const [searchParams, setSearchParams] = useSearchParams();

  // Active Page Tab ('directory' | 'incoming')
  const [activeViewTab, setActiveViewTab] = useState<PageViewTab>(() =>
    searchParams.get('tab') === 'incoming' ? 'incoming' : 'directory',
  );

  useEffect(() => {
    if (searchParams.get('tab') === 'incoming') {
      setActiveViewTab('incoming');
    }
  }, [searchParams]);

  const handleTabChange = (tab: PageViewTab) => {
    setActiveViewTab(tab);
    const next = new URLSearchParams(searchParams);
    if (tab === 'incoming') {
      next.set('tab', 'incoming');
    } else {
      next.delete('tab');
    }
    setSearchParams(next, { replace: true });
  };

  // Directory State
  const [labs, setLabs] = useState<ClinicLabItem[]>([]);
  const [branchPartnerInfo, setBranchPartnerInfo] = useState<BranchPartnerInfo | null>(null);
  const [sameTenantInfo, setSameTenantInfo] = useState<SameTenantBranchesResponse | null>(null);
  const [stats, setStats] = useState<ClinicLabStats>({
    totalLabs: 0,
    connectedCount: 0,
    pendingCount: 0,
    notConnectedCount: 0,
    rejectedCount: 0,
    disconnectedCount: 0,
    incomingRequestsCount: 0,
  });
  const [loading, setLoading] = useState(true);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Incoming Requests State
  const [incomingRequests, setIncomingRequests] = useState<IncomingConnectionRequest[]>([]);
  const [incomingLoading, setIncomingLoading] = useState(false);
  const [incomingSearchInput, setIncomingSearchInput] = useState('');
  const [debouncedIncomingSearch, setDebouncedIncomingSearch] = useState('');
  const [incomingPage, setIncomingPage] = useState(1);
  const [incomingLimit, setIncomingLimit] = useState(10);
  const [incomingTotalItems, setIncomingTotalItems] = useState(0);
  const [incomingTotalPages, setIncomingTotalPages] = useState(1);

  // Expandable rows
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Modals State
  const [formModalState, setFormModalState] = useState<{
    isOpen: boolean;
    mode: PartnerModalMode;
    record: ClinicLabItem | null;
  }>({ isOpen: false, mode: 'CREATE', record: null });
  const [viewingLab, setViewingLab] = useState<ClinicLabItem | null>(null);
  const [deletingLab, setDeletingLab] = useState<ClinicLabItem | null>(null);
  const [rejectingRequest, setRejectingRequest] = useState<IncomingConnectionRequest | null>(null);
  const [disconnectingLab, setDisconnectingLab] = useState<ClinicLabItem | null>(null);
  const [cancellingLab, setCancellingLab] = useState<ClinicLabItem | null>(null);
  const [createWoLab, setCreateWoLab] = useState<ClinicLabItem | null>(null);
  const [processingConnectionId, setProcessingConnectionId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Debounce Searches
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedIncomingSearch(incomingSearchInput.trim()),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [incomingSearchInput]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter]);

  useEffect(() => {
    setIncomingPage(1);
  }, [debouncedIncomingSearch]);

  const fetchSameTenantInfo = useCallback(async () => {
    try {
      const data = await clinicLabService.getSameTenantBranches();
      setSameTenantInfo(data);
    } catch {
      setSameTenantInfo(null);
    }
  }, []);

  const fetchLabs = useCallback(async () => {
    setLoading(true);
    try {
      const response = await clinicLabService.getAll({
        search: debouncedSearch || undefined,
        status: statusFilter,
        page,
        limit,
      });

      setLabs(response.items || []);
      setTotalItems(response.meta?.total || 0);
      setTotalPages(response.meta?.totalPages || 1);
      if (response.stats) setStats(response.stats);
      if (response.branchPartnerInfo) setBranchPartnerInfo(response.branchPartnerInfo);
    } catch (err) {
      toastRef.current.error(getApiErrorMessage(err, t('clinicLabs.alerts.loadFailed')));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, page, limit, t]);

  const fetchIncomingRequests = useCallback(async () => {
    setIncomingLoading(true);
    try {
      const response = await clinicLabService.getIncomingRequests({
        search: debouncedIncomingSearch || undefined,
        page: incomingPage,
        limit: incomingLimit,
      });
      setIncomingRequests(response.items || []);
      setIncomingTotalItems(response.meta?.total || 0);
      setIncomingTotalPages(response.meta?.totalPages || 1);
    } catch (err) {
      toastRef.current.error(getApiErrorMessage(err, t('clinicLabs.alerts.loadFailed')));
    } finally {
      setIncomingLoading(false);
    }
  }, [debouncedIncomingSearch, incomingPage, incomingLimit, t]);

  useEffect(() => {
    fetchLabs();
  }, [fetchLabs]);

  useEffect(() => {
    fetchSameTenantInfo();
  }, [fetchSameTenantInfo]);

  useEffect(() => {
    if (activeViewTab === 'incoming') {
      fetchIncomingRequests();
    }
  }, [activeViewTab, fetchIncomingRequests]);

  // Real-time refresh when connection notification or prosthesis update arrives
  useEffect(() => {
    if (!socket) return;
    const onNewNotification = (notification: any) => {
      if (notification?.type?.startsWith('CONNECTION_')) {
        fetchLabs();
        fetchSameTenantInfo();
        if (activeViewTab === 'incoming') {
          fetchIncomingRequests();
        }
      }
    };
    const onProsthesisUpdated = () => {
      fetchLabs();
    };
    socket.on('notification:new', onNewNotification);
    socket.on('clinic_lab:prosthesis_updated', onProsthesisUpdated);
    return () => {
      socket.off('notification:new', onNewNotification);
      socket.off('clinic_lab:prosthesis_updated', onProsthesisUpdated);
    };
  }, [socket, activeViewTab, fetchLabs, fetchIncomingRequests, fetchSameTenantInfo]);

  const handleRefreshAll = async () => {
    await Promise.all([
      fetchLabs(),
      fetchSameTenantInfo(),
      ...(activeViewTab === 'incoming' ? [fetchIncomingRequests()] : []),
    ]);
  };

  const stageFilterOptions: StageFilterOption<StatusFilter>[] = useMemo(
    () => [
      { key: 'ALL', label: t('clinicLabs.tabAllLabs'), count: stats.totalLabs, variant: 'blue' },
      {
        key: 'CONNECTED',
        label: t('clinicLabs.tabConnected'),
        count: stats.connectedCount,
        variant: 'emerald',
      },
      {
        key: 'PENDING',
        label: t('clinicLabs.tabPending'),
        count: stats.pendingCount,
        variant: 'amber',
      },
      {
        key: 'NOT_CONNECTED',
        label: t('clinicLabs.tabNotConnected'),
        count: stats.notConnectedCount,
        variant: 'slate',
      },
      {
        key: 'REJECTED',
        label: t('clinicLabs.tabRejected'),
        count: stats.rejectedCount,
        variant: 'rose',
      },
      {
        key: 'DISCONNECTED',
        label: t('clinicLabs.tabDisconnected'),
        count: stats.disconnectedCount,
        variant: 'violet',
      },
    ],
    [t, stats],
  );

  const toggleExpand = (labId: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [labId]: !prev[labId],
    }));
  };

  const handleModalSubmit = async (payload: PartnerFormSubmitPayload) => {
    const { mode, record } = formModalState;
    try {
      if (mode === 'CREATE') {
        const created = await clinicLabService.create({
          name: payload.name,
          websiteUrl: payload.websiteUrl,
          address: payload.address,
          phone: payload.phone,
          partnerCode: payload.partnerCode,
          notes: payload.notes,
          actionMode: payload.actionMode,
          connectionScope: payload.connectionScope,
          targetBranchId: payload.targetBranchId,
        });
        if (payload.actionMode === 'CONNECT_NOW') {
          toast.success(
            t('partnerConnections.alerts.requestSent', { name: created.name }),
          );
        } else {
          toast.success(
            t('clinicLabs.alerts.createSuccess', { name: created.name }),
          );
        }
        setPage(1);
      } else if (mode === 'CONNECT_EXISTING' && record) {
        const updated = await clinicLabService.connect(record.id, {
          connectionScope: payload.connectionScope || 'CROSS_TENANT',
          targetBranchId: payload.targetBranchId,
          websiteUrl: payload.websiteUrl,
          partnerCode: payload.partnerCode,
          name: payload.name,
          address: payload.address,
          phone: payload.phone,
          notes: payload.notes,
        });
        toast.success(
          t('partnerConnections.alerts.requestSent', { name: updated.name }),
        );
      } else if (mode === 'EDIT' && record) {
        await clinicLabService.update(record.id, {
          name: payload.name,
          websiteUrl: payload.websiteUrl,
          address: payload.address,
          phone: payload.phone,
          partnerCode: payload.partnerCode,
          notes: payload.notes,
        });
        toast.success(t('partnerConnections.alerts.updateSuccess'));
      }

      setFormModalState({ isOpen: false, mode: 'CREATE', record: null });
      await Promise.all([fetchLabs(), fetchSameTenantInfo()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('clinicLabs.alerts.createFailed')));
    }
  };

  const handleAcceptRequest = async (req: IncomingConnectionRequest) => {
    setProcessingConnectionId(req.connectionId);
    try {
      await clinicLabService.acceptRequest(req.connectionId);
      toast.success(
        t('partnerConnections.alerts.acceptSuccess', { name: req.partnerBranchName }),
      );
      await Promise.all([fetchLabs(), fetchIncomingRequests(), fetchSameTenantInfo()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('partnerConnections.alerts.acceptFailed')));
    } finally {
      setProcessingConnectionId(null);
    }
  };

  const handleConfirmReject = async (reason?: string) => {
    if (!rejectingRequest) return;
    setSubmitting(true);
    try {
      await clinicLabService.rejectRequest(rejectingRequest.connectionId, reason);
      toast.success(
        t('partnerConnections.alerts.rejectSuccess', {
          name: rejectingRequest.partnerBranchName,
        }),
      );
      setRejectingRequest(null);
      await Promise.all([fetchLabs(), fetchIncomingRequests(), fetchSameTenantInfo()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('partnerConnections.alerts.rejectFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCancelRequest = async () => {
    if (!cancellingLab) return;
    setSubmitting(true);
    try {
      await clinicLabService.cancelRequest(cancellingLab.id);
      toast.success(t('partnerConnections.alerts.cancelSuccess'));
      setCancellingLab(null);
      await Promise.all([fetchLabs(), fetchSameTenantInfo()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('partnerConnections.alerts.cancelFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDisconnect = async () => {
    if (!disconnectingLab) return;
    setSubmitting(true);
    try {
      await clinicLabService.disconnect(disconnectingLab.id);
      toast.success(
        t('partnerConnections.alerts.disconnectSuccess', {
          name: disconnectingLab.name,
        }),
      );
      setDisconnectingLab(null);
      await Promise.all([fetchLabs(), fetchSameTenantInfo()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('partnerConnections.alerts.disconnectFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteLab = async () => {
    if (!deletingLab) return;
    setSubmitting(true);
    try {
      await clinicLabService.delete(deletingLab.id);
      toast.success(t('clinicLabs.alerts.deleteSuccess'));
      setDeletingLab(null);
      if (labs.length === 1 && page > 1) {
        setPage((p) => p - 1);
        await fetchSameTenantInfo();
      } else {
        await Promise.all([fetchLabs(), fetchSameTenantInfo()]);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('clinicLabs.alerts.deleteFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  const renderExpandedDetailsPanel = (lab: ClinicLabItem, includeBranchName = false) => (
    <PartnerDetailsCard
      title={lab.name}
      icon={<FlaskConical size={16} className="text-sky-500 shrink-0" />}
      remoteTenantName={lab.remoteTenantName}
      branchName={includeBranchName ? lab.branch?.name : undefined}
      isSameTenant={lab.isSameTenant}
      hasConnectionContext={Boolean(lab.connectionId)}
      connectionStatus={lab.connectionStatus}
      partnerCode={lab.partnerCode}
      websiteUrl={lab.websiteUrl}
      websiteUrlLabel={t('clinicLabs.labWebsiteUrl')}
      integrationDate={lab.integrationDate}
      requestedAt={lab.requestedAt}
      rejectedReason={lab.rejectedReason}
      address={lab.address}
      addressLabel={t('clinicLabs.addressLabel')}
      phone={lab.phone}
      contactLabel={t('clinicLabs.contactLabel')}
      notes={lab.notes}
    />
  );

  const renderRowActions = (lab: ClinicLabItem, isMobile = false) => {
    const status = lab.connectionStatus;
    const canConnect =
      status === 'NOT_CONNECTED' || status === 'REJECTED' || status === 'DISCONNECTED';
    const isPending = status === 'PENDING';
    const isConnected = status === 'CONNECTED';
    const deleteTooltip = isConnected
      ? t('partnerConnections.deleteDisabledConnected')
      : t('clinicLabs.deleteLab');

    if (isMobile) {
      return (
        <div className="flex flex-wrap items-center justify-end gap-2 w-full">
          {canConnect && (
            <button
              type="button"
              onClick={() =>
                setFormModalState({ isOpen: true, mode: 'CONNECT_EXISTING', record: lab })
              }
              className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-stage-blue-border bg-stage-blue-bg text-stage-blue-text text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer"
            >
              {status === 'NOT_CONNECTED' ? <Link2 size={14} /> : <RotateCcw size={14} />}
              <span>
                {status === 'NOT_CONNECTED'
                  ? t('partnerConnections.actionConnect')
                  : t('partnerConnections.actionReconnect')}
              </span>
            </button>
          )}
          {isPending && (
            <button
              type="button"
              onClick={() => setCancellingLab(lab)}
              className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-stage-amber-border bg-stage-amber-bg text-stage-amber-text text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer"
            >
              <XCircle size={14} />
              <span>{t('partnerConnections.actionCancelRequest')}</span>
            </button>
          )}
          {isConnected && (
            <>
              <button
                type="button"
                onClick={() => setCreateWoLab(lab)}
                className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer"
              >
                <FilePlus2 size={14} />
                <span>{t('clinicLabs.createWoBtn')}</span>
              </button>
              <button
                type="button"
                onClick={() => setDisconnectingLab(lab)}
                className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-stage-amber-border bg-stage-amber-bg text-stage-amber-text text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer"
              >
                <Unlink size={14} />
                <span>{t('partnerConnections.actionDisconnect')}</span>
              </button>
            </>
          )}

          <ActionWellButton
            icon={<Eye size={15} />}
            label={t('clinicLabs.viewDetails')}
            variant="blue"
            onClick={() => setViewingLab(lab)}
            className="!min-h-[42px] !min-w-[42px]"
          />

          {canConnect && (
            <ActionWellButton
              icon={<Edit2 size={15} />}
              label={t('partnerConnections.actionEdit')}
              variant="slate"
              onClick={() => setFormModalState({ isOpen: true, mode: 'EDIT', record: lab })}
              className="!min-h-[42px] !min-w-[42px]"
            />
          )}

          <Tooltip content={deleteTooltip}>
            <ActionWellButton
              icon={<Trash2 size={15} />}
              label={deleteTooltip}
              variant="rose"
              disabled={isConnected}
              onClick={() => !isConnected && setDeletingLab(lab)}
              className={`!min-h-[42px] !min-w-[42px] ${
                isConnected ? 'opacity-45 cursor-not-allowed' : ''
              }`.trim()}
            />
          </Tooltip>
        </div>
      );
    }

    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        {canConnect && (
          <Tooltip content={t('partnerConnections.actionConnect')}>
            <button
              type="button"
              onClick={() =>
                setFormModalState({ isOpen: true, mode: 'CONNECT_EXISTING', record: lab })
              }
              className="min-h-[32px] px-3 py-1 rounded-lg border border-stage-blue-border bg-stage-blue-bg text-stage-blue-text text-[12px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer whitespace-nowrap"
            >
              {status === 'NOT_CONNECTED' ? <Link2 size={13} /> : <RotateCcw size={13} />}
              <span>
                {status === 'NOT_CONNECTED'
                  ? t('partnerConnections.actionConnect')
                  : t('partnerConnections.actionReconnect')}
              </span>
            </button>
          </Tooltip>
        )}

        {isPending && (
          <Tooltip content={t('partnerConnections.actionCancelRequest')}>
            <button
              type="button"
              onClick={() => setCancellingLab(lab)}
              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-stage-amber-border bg-stage-amber-bg text-stage-amber-text text-[12px] font-bold inline-flex items-center justify-center gap-1 hover:brightness-95 transition-all cursor-pointer whitespace-nowrap"
            >
              <XCircle size={13} />
              <span>{t('partnerConnections.actionCancelRequest')}</span>
            </button>
          </Tooltip>
        )}

        {isConnected && (
          <>
            <Tooltip content={t('clinicLabs.createWoTooltip')}>
              <button
                type="button"
                onClick={() => setCreateWoLab(lab)}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-stage-emerald-border bg-stage-emerald-bg text-stage-emerald-text text-[12px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer whitespace-nowrap"
              >
                <FilePlus2 size={13} />
                <span>{t('clinicLabs.createWoBtn')}</span>
              </button>
            </Tooltip>
            <Tooltip content={t('partnerConnections.actionDisconnect')}>
              <ActionWellButton
                icon={<Unlink size={15} />}
                label={t('partnerConnections.actionDisconnect')}
                variant="amber"
                onClick={() => setDisconnectingLab(lab)}
              />
            </Tooltip>
          </>
        )}

        <Tooltip content={t('clinicLabs.viewDetails')}>
          <ActionWellButton
            icon={<Eye size={15} />}
            label={t('clinicLabs.viewDetails')}
            variant="blue"
            onClick={() => setViewingLab(lab)}
          />
        </Tooltip>

        {canConnect && (
          <Tooltip content={t('partnerConnections.actionEdit')}>
            <ActionWellButton
              icon={<Edit2 size={15} />}
              label={t('partnerConnections.actionEdit')}
              variant="slate"
              onClick={() => setFormModalState({ isOpen: true, mode: 'EDIT', record: lab })}
            />
          </Tooltip>
        )}

        <Tooltip content={deleteTooltip}>
          <ActionWellButton
            icon={<Trash2 size={15} />}
            label={deleteTooltip}
            variant="rose"
            disabled={isConnected}
            className={isConnected ? 'opacity-45 cursor-not-allowed' : undefined}
            onClick={() => !isConnected && setDeletingLab(lab)}
          />
        </Tooltip>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* ─── Header Row ─────────────────────────────────── */}
      <PageHeader
        title={t('clinicLabs.pageTitle')}
        subtitle={t('clinicLabs.pageSubtitle')}
        leadingIcon={<IconWell icon="science" variant="blue" size="lg" />}
        onRefresh={handleRefreshAll}
        refreshing={loading || incomingLoading}
        actions={
          <button
            type="button"
            className="ui-btn-primary w-full sm:w-auto min-h-[42px]"
            onClick={() =>
              setFormModalState({ isOpen: true, mode: 'CREATE', record: null })
            }
          >
            <Plus size={16} />
            <span>{t('clinicLabs.addLab')}</span>
          </button>
        }
      />

      {/* ─── Clinic Branch Partner Code & Portal URL Banner */}
      <PartnerIdentityBanner info={branchPartnerInfo} />

      {/* ─── KPI Summary Cards ──────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiStatCard
          label={t('clinicLabs.kpiTotalLabs')}
          value={stats.totalLabs}
          icon="science"
          variant="blue"
          onClick={() => {
            handleTabChange('directory');
            setStatusFilter('ALL');
          }}
        />
        <KpiStatCard
          label={t('clinicLabs.kpiConnected')}
          value={stats.connectedCount}
          icon="check_circle"
          variant="emerald"
          onClick={() => {
            handleTabChange('directory');
            setStatusFilter('CONNECTED');
          }}
        />
        <KpiStatCard
          label={t('clinicLabs.kpiPending')}
          value={stats.pendingCount}
          icon="schedule"
          variant="amber"
          onClick={() => {
            handleTabChange('directory');
            setStatusFilter('PENDING');
          }}
        />
        <KpiStatCard
          label={t('clinicLabs.kpiNotConnected')}
          value={stats.notConnectedCount}
          icon="link_off"
          variant="slate"
          onClick={() => {
            handleTabChange('directory');
            setStatusFilter('NOT_CONNECTED');
          }}
        />
        <KpiStatCard
          label={t('clinicLabs.kpiIncoming')}
          value={stats.incomingRequestsCount}
          icon="move_to_inbox"
          variant="violet"
          onClick={() => handleTabChange('incoming')}
        />
      </div>

      {/* ─── Directory vs Incoming Requests View Tabs ───── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs<PageViewTab>
          value={activeViewTab}
          onChange={handleTabChange}
          items={[
            {
              key: 'directory',
              label: t('partnerConnections.tabDirectory'),
              icon: <ListChecks size={15} />,
              count: stats.totalLabs,
            },
            {
              key: 'incoming',
              label: t('partnerConnections.tabIncomingRequests'),
              icon: <Inbox size={15} />,
              count: stats.incomingRequestsCount,
            },
          ]}
        />
      </div>

      {activeViewTab === 'incoming' ? (
        <IncomingRequestsView
          requests={incomingRequests}
          loading={incomingLoading}
          searchValue={incomingSearchInput}
          onSearchChange={setIncomingSearchInput}
          page={incomingPage}
          limit={incomingLimit}
          totalItems={incomingTotalItems}
          totalPages={incomingTotalPages}
          onPageChange={setIncomingPage}
          onPageSizeChange={(sz) => {
            setIncomingLimit(sz);
            setIncomingPage(1);
          }}
          processingConnectionId={processingConnectionId}
          onAccept={handleAcceptRequest}
          onReject={(req) => setRejectingRequest(req)}
        />
      ) : (
        <>
          <TableFilterBar<StatusFilter>
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder={t('clinicLabs.searchPlaceholder')}
            stageFilters={stageFilterOptions}
            activeStage={statusFilter}
            onStageChange={setStatusFilter}
          />

          <DataTableShell
            loading={loading}
            isEmpty={!loading && labs.length === 0}
            disableHorizontalScroll
            tableBreakpoint="lg"
            emptyState={{
              icon: 'science',
              title: t('clinicLabs.emptyTitle'),
              description: t('clinicLabs.emptyDesc'),
              action: (
                <button
                  type="button"
                  className="ui-btn-primary"
                  onClick={() =>
                    setFormModalState({ isOpen: true, mode: 'CREATE', record: null })
                  }
                >
                  <Plus size={16} />
                  <span>{t('clinicLabs.emptyAction')}</span>
                </button>
              ),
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
            mobileCards={labs.map((lab) => {
              const isExpanded = Boolean(expandedIds[lab.id]);
              const connectedOrRequestedDate =
                lab.integrationDate ||
                (lab.connectionStatus === 'PENDING' ? lab.requestedAt : null);
              return (
                <div
                  key={lab.id}
                  className="rounded-xl border border-hairline-border bg-light-surface p-4 flex flex-col gap-3 shadow-bento"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <FlaskConical size={15} className="text-sky-500 shrink-0" />
                        <span className="text-[14.5px] font-bold text-light-on-surface">
                          {lab.name}
                        </span>
                      </div>
                      {lab.remoteTenantName && (
                        <div className="text-[12px] text-light-on-surface-variant mt-0.5">
                          {lab.remoteTenantName}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 text-[12px] text-light-on-surface-variant mt-1">
                        <Globe size={12} className="opacity-65 shrink-0" />
                        <span className="break-all">{getDisplayHost(lab.websiteUrl)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <ConnectionStatusBadge status={lab.connectionStatus} t={t} />
                      <button
                        type="button"
                        onClick={() => toggleExpand(lab.id)}
                        aria-expanded={isExpanded}
                        aria-label={lab.name}
                        className="w-10 h-10 rounded-lg border border-hairline-border bg-slate-well text-light-on-surface-variant inline-flex items-center justify-center cursor-pointer"
                      >
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-between gap-2 text-[12px] text-light-on-surface-variant">
                    <span className="font-mono font-semibold text-light-primary">
                      {lab.partnerCode || '—'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={12} />
                      {connectedOrRequestedDate
                        ? formatDate(connectedOrRequestedDate, { format: 'medium' })
                        : t('partnerConnections.notYetConnectedDate')}
                    </span>
                  </div>

                  {isExpanded && renderExpandedDetailsPanel(lab)}

                  <div className="pt-2 border-t border-hairline-border">
                    {renderRowActions(lab, true)}
                  </div>
                </div>
              );
            })}
          >
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-slate-well border-b border-hairline-border text-left">
                  <th className="w-[44px] pl-3.5 pr-1 py-3" />
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('clinicLabs.colLabName')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('clinicLabs.colStatus')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('clinicLabs.colScope')}
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                    {t('clinicLabs.colActions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline-border">
                {labs.map((lab) => {
                  const isExpanded = Boolean(expandedIds[lab.id]);
                  return (
                    <React.Fragment key={lab.id}>
                      <tr className="hover:bg-slate-well/60 transition-colors duration-state-change">
                        <td className="pl-3.5 pr-1 py-3.5 align-middle">
                          <button
                            type="button"
                            onClick={() => toggleExpand(lab.id)}
                            aria-expanded={isExpanded}
                            aria-label={lab.name}
                            className="w-8 h-8 rounded-lg border border-hairline-border bg-slate-well text-light-on-surface-variant inline-flex items-center justify-center hover:text-light-on-surface cursor-pointer transition-colors"
                          >
                            {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                          </button>
                        </td>

                        <td className="px-4 py-3.5 align-middle">
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <FlaskConical size={14} className="text-sky-500 shrink-0" />
                              <span className="font-bold text-[13.5px] text-light-on-surface">
                                {lab.name}
                              </span>
                              {lab.remoteTenantName && (
                                <span className="text-[11.5px] text-light-on-surface-variant">
                                  ({lab.remoteTenantName})
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[12px] text-light-on-surface-variant">
                              <Globe size={12} className="opacity-65 shrink-0" />
                              <span className="truncate">{getDisplayHost(lab.websiteUrl)}</span>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-middle">
                          <ConnectionStatusBadge status={lab.connectionStatus} t={t} />
                        </td>

                        <td className="px-4 py-3.5 align-middle">
                          {lab.connectionId ? (
                            <StageBadge variant={lab.isSameTenant ? 'blue' : 'violet'} size="sm">
                              {lab.isSameTenant
                                ? t('partnerConnections.sameOrgBadge')
                                : t('partnerConnections.crossTenantBadge')}
                            </StageBadge>
                          ) : (
                            <span className="text-[12px] text-light-on-surface-variant">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-middle text-right">
                          {renderRowActions(lab)}
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-light-surface-container-low/60">
                          <td colSpan={5} className="p-3.5">
                            {renderExpandedDetailsPanel(lab)}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </DataTableShell>
        </>
      )}

      {/* ─── ADD / CONNECT / EDIT LAB MODAL ──────────────── */}
      <PartnerConnectionFormModal
        isOpen={formModalState.isOpen}
        onClose={() =>
          setFormModalState({ isOpen: false, mode: 'CREATE', record: null })
        }
        side="CLINIC"
        mode={formModalState.mode}
        initialRecord={formModalState.record}
        sameTenantInfo={sameTenantInfo}
        onVerifyTarget={(payload) => clinicLabService.verifyTarget(payload)}
        onSubmit={handleModalSubmit}
      />

      {/* ─── CREATE WORK ORDER MODAL ─────────────────────── */}
      <CreateClinicWorkOrderModal
        isOpen={Boolean(createWoLab)}
        onClose={() => setCreateWoLab(null)}
        lab={createWoLab}
      />

      {/* ─── VIEW LAB DETAILS MODAL ──────────────────────── */}
      <ModalShell
        isOpen={Boolean(viewingLab)}
        onClose={() => setViewingLab(null)}
        title={viewingLab?.name || ''}
        subtitle={t('clinicLabs.viewModal.subtitle')}
        icon="science"
        iconVariant="blue"
        size="lg"
        zIndex={1100}
        footer={
          <div className="flex w-full justify-end">
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto min-h-[42px]"
              onClick={() => setViewingLab(null)}
            >
              {t('clinicLabs.viewModal.closeBtn')}
            </button>
          </div>
        }
      >
        {viewingLab && renderExpandedDetailsPanel(viewingLab, true)}
      </ModalShell>

      {/* ─── REJECT INCOMING REQUEST MODAL ───────────────── */}
      <RejectConnectionModal
        isOpen={Boolean(rejectingRequest)}
        onClose={() => setRejectingRequest(null)}
        partnerName={rejectingRequest?.partnerBranchName || ''}
        submitting={submitting}
        onConfirm={handleConfirmReject}
      />

      {/* ─── DISCONNECT MODAL ────────────────────────────── */}
      <DisconnectConnectionModal
        isOpen={Boolean(disconnectingLab)}
        onClose={() => setDisconnectingLab(null)}
        partnerName={disconnectingLab?.name || ''}
        submitting={submitting}
        onConfirm={handleConfirmDisconnect}
      />

      {/* ─── CANCEL PENDING REQUEST MODAL ────────────────── */}
      <CancelConnectionRequestModal
        isOpen={Boolean(cancellingLab)}
        onClose={() => setCancellingLab(null)}
        partnerName={cancellingLab?.name || ''}
        submitting={submitting}
        onConfirm={handleConfirmCancelRequest}
      />

      {/* ─── DELETE LOCAL LAB MODAL ──────────────────────── */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingLab)}
        onClose={() => !submitting && setDeletingLab(null)}
        onConfirm={handleDeleteLab}
        title={t('clinicLabs.deleteModal.title')}
        entityName={deletingLab?.name}
        message={t('clinicLabs.deleteModal.confirm', { name: deletingLab?.name || '' })}
        warning={t('clinicLabs.deleteModal.warning')}
        confirmText={t('clinicLabs.deleteModal.confirmBtn')}
        loading={submitting}
      />
    </div>
  );
};
