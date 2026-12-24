import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../core/context/AuthContext';
import { useNotifications } from '../../core/context/NotificationContext';
import { useToast } from '../../core/context/ToastContext';
import {
  labClinicService,
  type BranchPartnerInfo,
  type IncomingConnectionRequest,
  type LabClinicItem,
  type LabClinicStats,
  type PartnerConnectionStatus,
  type SameTenantBranchesResponse,
} from '../../services/labClinicService';
import { Tooltip } from '../../components/common/Tooltip';
import { DeleteConfirmationModal } from '../../components/common/DeleteConfirmationModal';
import { formatDate, formatCurrency } from '../../core/utils/dateUtils';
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
  Building2,
  Plus,
  ChevronDown,
  ChevronUp,
  Globe,
  Calendar,
  Link2,
  Trash2,
  Eye,
  Stethoscope,
  Edit2,
  Unlink,
  RotateCcw,
  XCircle,
  Inbox,
  ListChecks,
  Settings,
} from 'lucide-react';
import { ClinicProsthesisSettingsModal } from '../../components/lab/ClinicProsthesisSettingsModal';

type StatusFilter = 'ALL' | PartnerConnectionStatus;
type PageViewTab = 'directory' | 'incoming';

export const LabClinicsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { socket } = useNotifications();
  const { toast } = useToast();
  const toastRef = React.useRef(toast);
  toastRef.current = toast;
  const [searchParams, setSearchParams] = useSearchParams();

  const currency = user?.activeTenant?.settings?.currency || 'MXN';
  const currencyLocale = i18n.language?.startsWith('en') ? 'en' : 'es-MX';
  const fmtMoney = useCallback(
    (val: number | string | null | undefined) => formatCurrency(val, currency, currencyLocale),
    [currency, currencyLocale],
  );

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
  const [clinics, setClinics] = useState<LabClinicItem[]>([]);
  const [branchPartnerInfo, setBranchPartnerInfo] = useState<BranchPartnerInfo | null>(null);
  const [sameTenantInfo, setSameTenantInfo] = useState<SameTenantBranchesResponse | null>(null);
  const [stats, setStats] = useState<LabClinicStats>({
    totalClinics: 0,
    connectedCount: 0,
    pendingCount: 0,
    notConnectedCount: 0,
    rejectedCount: 0,
    disconnectedCount: 0,
    incomingRequestsCount: 0,
    totalOrders: 0,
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
    record: LabClinicItem | null;
  }>({ isOpen: false, mode: 'CREATE', record: null });
  const [viewingClinic, setViewingClinic] = useState<LabClinicItem | null>(null);
  const [deletingClinic, setDeletingClinic] = useState<LabClinicItem | null>(null);
  const [rejectingRequest, setRejectingRequest] = useState<IncomingConnectionRequest | null>(null);
  const [disconnectingClinic, setDisconnectingClinic] = useState<LabClinicItem | null>(null);
  const [cancellingClinic, setCancellingClinic] = useState<LabClinicItem | null>(null);
  const [settingsClinic, setSettingsClinic] = useState<LabClinicItem | null>(null);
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
      const data = await labClinicService.getSameTenantBranches();
      setSameTenantInfo(data);
    } catch {
      setSameTenantInfo(null);
    }
  }, []);

  const fetchClinics = useCallback(async () => {
    setLoading(true);
    try {
      const response = await labClinicService.getAll({
        search: debouncedSearch || undefined,
        status: statusFilter,
        page,
        limit,
      });

      setClinics(response.items || []);
      setTotalItems(response.meta?.total || 0);
      setTotalPages(response.meta?.totalPages || 1);
      if (response.stats) setStats(response.stats);
      if (response.branchPartnerInfo) setBranchPartnerInfo(response.branchPartnerInfo);
    } catch (err) {
      toastRef.current.error(getApiErrorMessage(err, t('labClinics.alerts.loadFailed')));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, page, limit, t]);

  const fetchIncomingRequests = useCallback(async () => {
    setIncomingLoading(true);
    try {
      const response = await labClinicService.getIncomingRequests({
        search: debouncedIncomingSearch || undefined,
        page: incomingPage,
        limit: incomingLimit,
      });
      setIncomingRequests(response.items || []);
      setIncomingTotalItems(response.meta?.total || 0);
      setIncomingTotalPages(response.meta?.totalPages || 1);
    } catch (err) {
      toastRef.current.error(getApiErrorMessage(err, t('labClinics.alerts.loadFailed')));
    } finally {
      setIncomingLoading(false);
    }
  }, [debouncedIncomingSearch, incomingPage, incomingLimit, t]);

  useEffect(() => {
    fetchClinics();
  }, [fetchClinics]);

  useEffect(() => {
    fetchSameTenantInfo();
  }, [fetchSameTenantInfo]);

  useEffect(() => {
    if (activeViewTab === 'incoming') {
      fetchIncomingRequests();
    }
  }, [activeViewTab, fetchIncomingRequests]);

  // Real-time refresh when connection notification arrives
  useEffect(() => {
    if (!socket) return;
    const onNewNotification = (notification: any) => {
      if (notification?.type?.startsWith('CONNECTION_')) {
        fetchClinics();
        fetchSameTenantInfo();
        if (activeViewTab === 'incoming') {
          fetchIncomingRequests();
        }
      }
    };
    socket.on('notification:new', onNewNotification);
    return () => {
      socket.off('notification:new', onNewNotification);
    };
  }, [socket, activeViewTab, fetchClinics, fetchIncomingRequests, fetchSameTenantInfo]);

  const handleRefreshAll = async () => {
    await Promise.all([
      fetchClinics(),
      fetchSameTenantInfo(),
      ...(activeViewTab === 'incoming' ? [fetchIncomingRequests()] : []),
    ]);
  };

  const stageFilterOptions: StageFilterOption<StatusFilter>[] = useMemo(
    () => [
      { key: 'ALL', label: t('labClinics.tabAllClinics'), count: stats.totalClinics, variant: 'blue' },
      {
        key: 'CONNECTED',
        label: t('labClinics.tabConnected'),
        count: stats.connectedCount,
        variant: 'emerald',
      },
      {
        key: 'PENDING',
        label: t('labClinics.tabPending'),
        count: stats.pendingCount,
        variant: 'amber',
      },
      {
        key: 'NOT_CONNECTED',
        label: t('labClinics.tabNotConnected'),
        count: stats.notConnectedCount,
        variant: 'slate',
      },
      {
        key: 'REJECTED',
        label: t('labClinics.tabRejected'),
        count: stats.rejectedCount,
        variant: 'rose',
      },
      {
        key: 'DISCONNECTED',
        label: t('labClinics.tabDisconnected'),
        count: stats.disconnectedCount,
        variant: 'violet',
      },
    ],
    [t, stats],
  );

  const toggleExpand = (clinicId: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [clinicId]: !prev[clinicId],
    }));
  };

  const handleModalSubmit = async (payload: PartnerFormSubmitPayload) => {
    const { mode, record } = formModalState;
    try {
      if (mode === 'CREATE') {
        const created = await labClinicService.create({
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
            t('labClinics.alerts.createSuccess', { name: created.name }),
          );
        }
        setPage(1);
      } else if (mode === 'CONNECT_EXISTING' && record) {
        const updated = await labClinicService.connect(record.id, {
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
        await labClinicService.update(record.id, {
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
      await Promise.all([fetchClinics(), fetchSameTenantInfo()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('labClinics.alerts.createFailed')));
    }
  };

  const handleAcceptRequest = async (req: IncomingConnectionRequest) => {
    setProcessingConnectionId(req.connectionId);
    try {
      await labClinicService.acceptRequest(req.connectionId);
      toast.success(
        t('partnerConnections.alerts.acceptSuccess', { name: req.partnerBranchName }),
      );
      await Promise.all([fetchClinics(), fetchIncomingRequests(), fetchSameTenantInfo()]);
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
      await labClinicService.rejectRequest(rejectingRequest.connectionId, reason);
      toast.success(
        t('partnerConnections.alerts.rejectSuccess', {
          name: rejectingRequest.partnerBranchName,
        }),
      );
      setRejectingRequest(null);
      await Promise.all([fetchClinics(), fetchIncomingRequests(), fetchSameTenantInfo()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('partnerConnections.alerts.rejectFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCancelRequest = async () => {
    if (!cancellingClinic) return;
    setSubmitting(true);
    try {
      await labClinicService.cancelRequest(cancellingClinic.id);
      toast.success(t('partnerConnections.alerts.cancelSuccess'));
      setCancellingClinic(null);
      await Promise.all([fetchClinics(), fetchSameTenantInfo()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('partnerConnections.alerts.cancelFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDisconnect = async () => {
    if (!disconnectingClinic) return;
    setSubmitting(true);
    try {
      await labClinicService.disconnect(disconnectingClinic.id);
      toast.success(
        t('partnerConnections.alerts.disconnectSuccess', {
          name: disconnectingClinic.name,
        }),
      );
      setDisconnectingClinic(null);
      await Promise.all([fetchClinics(), fetchSameTenantInfo()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('partnerConnections.alerts.disconnectFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteClinic = async () => {
    if (!deletingClinic) return;
    setSubmitting(true);
    try {
      await labClinicService.delete(deletingClinic.id);
      toast.success(t('labClinics.alerts.deleteSuccess'));
      setDeletingClinic(null);
      if (clinics.length === 1 && page > 1) {
        setPage((p) => p - 1);
        await fetchSameTenantInfo();
      } else {
        await Promise.all([fetchClinics(), fetchSameTenantInfo()]);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, t('labClinics.alerts.deleteFailed')));
    } finally {
      setSubmitting(false);
    }
  };

  const renderExpandedDoctorsPanel = (clinic: LabClinicItem, includeBranchName = false) => (
    <PartnerDetailsCard
      title={t('labClinics.doctorsAndActivity', { name: clinic.name })}
      icon={<Building2 size={16} className="text-sky-500 shrink-0" />}
      remoteTenantName={clinic.remoteTenantName}
      branchName={includeBranchName ? clinic.branch?.name : undefined}
      isSameTenant={clinic.isSameTenant}
      hasConnectionContext={Boolean(clinic.connectionId)}
      connectionStatus={clinic.connectionStatus}
      partnerCode={clinic.partnerCode}
      websiteUrl={clinic.websiteUrl}
      websiteUrlLabel={t('labClinics.clinicWebsiteUrl')}
      integrationDate={clinic.integrationDate}
      requestedAt={clinic.requestedAt}
      rejectedReason={clinic.rejectedReason}
      address={clinic.address}
      addressLabel={t('labClinics.addressLabel')}
      phone={clinic.phone}
      contactLabel={t('labClinics.contactLabel')}
      notes={clinic.notes}
    >
      {/* Doctors List / Empty State */}
      {clinic.doctors.length === 0 ? (
        <div className="py-4 px-3 text-center text-[13px] text-light-on-surface-variant border-t border-hairline-border">
          {t('labClinics.noDoctorsRegistered')}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-hairline-border">
          {clinic.doctors.map((doc) => (
            <div
              key={doc.id}
              className="p-3 rounded-xl border border-hairline-border bg-light-surface-container-low flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Stethoscope size={14} className="text-light-primary shrink-0" />
                  <span className="text-[13px] font-bold text-light-on-surface truncate">
                    {doc.name}
                  </span>
                </div>
                <StageBadge variant={doc.type === 'INTEGRATED' ? 'blue' : 'violet'} size="sm">
                  {doc.type === 'INTEGRATED'
                    ? t('labClinics.doctorTypeIntegrated')
                    : t('labClinics.doctorTypeLocal')}
                </StageBadge>
              </div>

              {(doc.specialization || doc.email || doc.phone) && (
                <div className="text-[11.5px] text-light-on-surface-variant truncate">
                  {[doc.specialization, doc.email, doc.phone].filter(Boolean).join(' · ')}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-hairline-border text-[11.5px] font-semibold">
                <span className="text-stage-emerald-text">
                  {t('labClinics.doctorOrdersCount', { count: doc.ordersCount })}
                </span>
                <span
                  className={
                    doc.pendingPayment > 0 ? 'text-stage-rose-text' : 'text-stage-emerald-text'
                  }
                >
                  {t('labClinics.doctorPendingPayment', {
                    amount: fmtMoney(doc.pendingPayment),
                  })}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </PartnerDetailsCard>
  );

  const renderRowActions = (clinic: LabClinicItem, isMobile = false) => {
    const status = clinic.connectionStatus;
    const canConnect =
      status === 'NOT_CONNECTED' || status === 'REJECTED' || status === 'DISCONNECTED';
    const isPending = status === 'PENDING';
    const isConnected = status === 'CONNECTED';
    const deleteTooltip = isConnected
      ? t('partnerConnections.deleteDisabledConnected')
      : t('labClinics.deleteClinic');

    if (isMobile) {
      return (
        <div className="flex flex-wrap items-center justify-end gap-2 w-full">
          {canConnect && (
            <button
              type="button"
              onClick={() =>
                setFormModalState({ isOpen: true, mode: 'CONNECT_EXISTING', record: clinic })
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
              onClick={() => setCancellingClinic(clinic)}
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
                onClick={() => setSettingsClinic(clinic)}
                className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-stage-blue-border bg-stage-blue-bg text-stage-blue-text text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer"
              >
                <Settings size={14} />
                <span>{t('labClinics.settingsBtn')}</span>
              </button>
              <button
                type="button"
                onClick={() => setDisconnectingClinic(clinic)}
                className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-stage-amber-border bg-stage-amber-bg text-stage-amber-text text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 hover:brightness-95 transition-all cursor-pointer"
              >
                <Unlink size={14} />
                <span>{t('partnerConnections.actionDisconnect')}</span>
              </button>
            </>
          )}

          <ActionWellButton
            icon={<Eye size={15} />}
            label={t('labClinics.viewDetails')}
            variant="blue"
            onClick={() => setViewingClinic(clinic)}
            className="!min-h-[42px] !min-w-[42px]"
          />

          {canConnect && (
            <ActionWellButton
              icon={<Edit2 size={15} />}
              label={t('partnerConnections.actionEdit')}
              variant="slate"
              onClick={() => setFormModalState({ isOpen: true, mode: 'EDIT', record: clinic })}
              className="!min-h-[42px] !min-w-[42px]"
            />
          )}

          <Tooltip content={deleteTooltip}>
            <ActionWellButton
              icon={<Trash2 size={15} />}
              label={deleteTooltip}
              variant="rose"
              disabled={isConnected}
              onClick={() => !isConnected && setDeletingClinic(clinic)}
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
          <Tooltip content={t('labClinics.connectTooltip')}>
            <button
              type="button"
              onClick={() =>
                setFormModalState({ isOpen: true, mode: 'CONNECT_EXISTING', record: clinic })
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
              onClick={() => setCancellingClinic(clinic)}
              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-stage-amber-border bg-stage-amber-bg text-stage-amber-text text-[12px] font-bold inline-flex items-center justify-center gap-1 hover:brightness-95 transition-all cursor-pointer whitespace-nowrap"
            >
              <XCircle size={13} />
              <span>{t('partnerConnections.actionCancelRequest')}</span>
            </button>
          </Tooltip>
        )}

        {isConnected && (
          <>
            <Tooltip content={t('labClinics.settingsTooltip')}>
              <ActionWellButton
                icon={<Settings size={15} />}
                label={t('labClinics.settingsTooltip')}
                variant="blue"
                onClick={() => setSettingsClinic(clinic)}
              />
            </Tooltip>
            <Tooltip content={t('partnerConnections.actionDisconnect')}>
              <ActionWellButton
                icon={<Unlink size={15} />}
                label={t('partnerConnections.actionDisconnect')}
                variant="amber"
                onClick={() => setDisconnectingClinic(clinic)}
              />
            </Tooltip>
          </>
        )}

        <Tooltip content={t('labClinics.viewDetails')}>
          <ActionWellButton
            icon={<Eye size={15} />}
            label={t('labClinics.viewDetails')}
            variant="blue"
            onClick={() => setViewingClinic(clinic)}
          />
        </Tooltip>

        {canConnect && (
          <Tooltip content={t('partnerConnections.actionEdit')}>
            <ActionWellButton
              icon={<Edit2 size={15} />}
              label={t('partnerConnections.actionEdit')}
              variant="slate"
              onClick={() => setFormModalState({ isOpen: true, mode: 'EDIT', record: clinic })}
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
            onClick={() => !isConnected && setDeletingClinic(clinic)}
          />
        </Tooltip>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {/* ─── Header Row ─────────────────────────────────── */}
      <PageHeader
        title={t('labClinics.pageTitle')}
        subtitle={t('labClinics.pageSubtitle')}
        leadingIcon={<IconWell icon="apartment" variant="blue" size="lg" />}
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
            <span>{t('labClinics.addClinic')}</span>
          </button>
        }
      />

      {/* ─── Branch Partner Code & Subdomain Banner ─────── */}
      <PartnerIdentityBanner info={branchPartnerInfo} />

      {/* ─── KPI Summary Cards ──────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiStatCard
          label={t('labClinics.kpiTotalClinics')}
          value={stats.totalClinics}
          icon="apartment"
          variant="blue"
          onClick={() => {
            handleTabChange('directory');
            setStatusFilter('ALL');
          }}
        />
        <KpiStatCard
          label={t('labClinics.kpiConnected')}
          value={stats.connectedCount}
          icon="check_circle"
          variant="emerald"
          onClick={() => {
            handleTabChange('directory');
            setStatusFilter('CONNECTED');
          }}
        />
        <KpiStatCard
          label={t('labClinics.kpiPending')}
          value={stats.pendingCount}
          icon="schedule"
          variant="amber"
          onClick={() => {
            handleTabChange('directory');
            setStatusFilter('PENDING');
          }}
        />
        <KpiStatCard
          label={t('labClinics.kpiNotConnected')}
          value={stats.notConnectedCount}
          icon="link_off"
          variant="slate"
          onClick={() => {
            handleTabChange('directory');
            setStatusFilter('NOT_CONNECTED');
          }}
        />
        <KpiStatCard
          label={t('labClinics.kpiIncoming')}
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
              count: stats.totalClinics,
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
            searchPlaceholder={t('labClinics.searchPlaceholder')}
            stageFilters={stageFilterOptions}
            activeStage={statusFilter}
            onStageChange={setStatusFilter}
          />

          <DataTableShell
            loading={loading}
            isEmpty={!loading && clinics.length === 0}
            disableHorizontalScroll
            tableBreakpoint="lg"
            emptyState={{
              icon: 'apartment',
              title: t('labClinics.emptyTitle'),
              description: t('labClinics.emptyDesc'),
              action: (
                <button
                  type="button"
                  className="ui-btn-primary"
                  onClick={() =>
                    setFormModalState({ isOpen: true, mode: 'CREATE', record: null })
                  }
                >
                  <Plus size={16} />
                  <span>{t('labClinics.emptyAction')}</span>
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
            mobileCards={clinics.map((clinic) => {
              const isExpanded = Boolean(expandedIds[clinic.id]);
              const connectedOrRequestedDate =
                clinic.integrationDate ||
                (clinic.connectionStatus === 'PENDING' ? clinic.requestedAt : null);
              return (
                <div
                  key={clinic.id}
                  className="rounded-xl border border-hairline-border bg-light-surface p-4 flex flex-col gap-3 shadow-bento"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Building2 size={15} className="text-sky-500 shrink-0" />
                        <span className="text-[14.5px] font-bold text-light-on-surface">
                          {clinic.name}
                        </span>
                      </div>
                      {clinic.remoteTenantName && (
                        <div className="text-[12px] text-light-on-surface-variant mt-0.5">
                          {clinic.remoteTenantName}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 text-[12px] text-light-on-surface-variant mt-1">
                        <Globe size={12} className="opacity-65 shrink-0" />
                        <span className="break-all">{getDisplayHost(clinic.websiteUrl)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <ConnectionStatusBadge status={clinic.connectionStatus} t={t} />
                      <button
                        type="button"
                        onClick={() => toggleExpand(clinic.id)}
                        aria-expanded={isExpanded}
                        aria-label={clinic.name}
                        className="w-10 h-10 rounded-lg border border-hairline-border bg-slate-well text-light-on-surface-variant inline-flex items-center justify-center cursor-pointer"
                      >
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-between gap-2 text-[12px] text-light-on-surface-variant">
                    <span className="font-mono font-semibold text-light-primary">
                      {clinic.partnerCode || '—'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={12} />
                      {connectedOrRequestedDate
                        ? formatDate(connectedOrRequestedDate, { format: 'medium' })
                        : t('partnerConnections.notYetConnectedDate')}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-light-surface-container-low border border-hairline-border">
                    <div>
                      <div className="text-[11px] text-light-on-surface-variant">
                        {t('labClinics.colProsthesisTypes')}
                      </div>
                      <div className="text-[14px] font-bold text-light-on-surface tabular-nums">
                        {clinic.prosthesisTypesCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-light-on-surface-variant">
                        {t('labClinics.colDoctors')}
                      </div>
                      <div className="text-[14px] font-bold text-light-on-surface tabular-nums">
                        {clinic.doctorsCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-light-on-surface-variant">
                        {t('labClinics.colTotalOrders')}
                      </div>
                      <div className="text-[14px] font-bold text-stage-emerald-text tabular-nums">
                        {clinic.totalOrders}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-light-on-surface-variant">
                        {t('labClinics.colPendingPayment')}
                      </div>
                      <div
                        className={`text-[14px] font-bold font-mono tabular-nums ${
                          clinic.pendingPayment > 0
                            ? 'text-stage-rose-text'
                            : 'text-stage-emerald-text'
                        }`}
                      >
                        {fmtMoney(clinic.pendingPayment)}
                      </div>
                    </div>
                  </div>

                  {isExpanded && renderExpandedDoctorsPanel(clinic)}

                  <div className="pt-2 border-t border-hairline-border">
                    {renderRowActions(clinic, true)}
                  </div>
                </div>
              );
            })}
          >
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-slate-well border-b border-hairline-border text-left">
                  <th className="w-[44px] pl-3.5 pr-1 py-3" />
                  <th className="px-3 xl:px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('labClinics.colClinicName')}
                  </th>
                  <th className="px-3 xl:px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant">
                    {t('labClinics.colStatus')}
                  </th>
                  <th className="px-2.5 xl:px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                    {t('labClinics.colProsthesisTypes')}
                  </th>
                  <th className="px-2.5 xl:px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                    {t('labClinics.colDoctors')}
                  </th>
                  <th className="px-2.5 xl:px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-center">
                    {t('labClinics.colTotalOrders')}
                  </th>
                  <th className="px-2.5 xl:px-3 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right">
                    {t('labClinics.colPendingPayment')}
                  </th>
                  <th className="px-3 xl:px-4 py-3 font-label text-label-sm uppercase tracking-wider font-semibold text-light-on-surface-variant text-right whitespace-nowrap">
                    {t('labClinics.colActions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline-border">
                {clinics.map((clinic) => {
                  const isExpanded = Boolean(expandedIds[clinic.id]);
                  return (
                    <React.Fragment key={clinic.id}>
                      <tr className="hover:bg-slate-well/60 transition-colors duration-state-change">
                        <td className="pl-3.5 pr-1 py-3.5 align-middle">
                          <button
                            type="button"
                            onClick={() => toggleExpand(clinic.id)}
                            aria-expanded={isExpanded}
                            aria-label={clinic.name}
                            className="w-8 h-8 rounded-lg border border-hairline-border bg-slate-well text-light-on-surface-variant inline-flex items-center justify-center hover:text-light-on-surface cursor-pointer transition-colors"
                          >
                            {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                          </button>
                        </td>

                        <td className="px-3 xl:px-4 py-3.5 align-middle">
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Building2 size={14} className="text-sky-500 shrink-0" />
                              <span className="font-bold text-[13.5px] text-light-on-surface">
                                {clinic.name}
                              </span>
                              {clinic.remoteTenantName && (
                                <span className="text-[11.5px] text-light-on-surface-variant">
                                  ({clinic.remoteTenantName})
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[12px] text-light-on-surface-variant">
                              <Globe size={12} className="opacity-65 shrink-0" />
                              <span className="truncate">{getDisplayHost(clinic.websiteUrl)}</span>
                            </div>
                          </div>
                        </td>

                        <td className="px-3 xl:px-4 py-3.5 align-middle">
                          <div className="flex flex-col gap-1 items-start">
                            <ConnectionStatusBadge status={clinic.connectionStatus} t={t} />
                            {clinic.connectionId && (
                              <span className="text-[10.5px] font-semibold text-light-on-surface-variant whitespace-nowrap">
                                {clinic.isSameTenant
                                  ? t('partnerConnections.sameOrgBadge')
                                  : t('partnerConnections.crossTenantBadge')}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-2.5 xl:px-3 py-3.5 align-middle text-center">
                          <StageBadge
                            variant={clinic.prosthesisTypesCount === 0 ? 'amber' : 'blue'}
                            size="sm"
                            mono
                          >
                            {clinic.prosthesisTypesCount}
                          </StageBadge>
                        </td>

                        <td className="px-2.5 xl:px-3 py-3.5 align-middle text-center">
                          <span className="font-bold text-[13px] text-light-on-surface tabular-nums">
                            {clinic.doctorsCount}
                          </span>
                        </td>

                        <td className="px-2.5 xl:px-3 py-3.5 align-middle text-center">
                          <StageBadge variant="emerald" size="sm" mono>
                            {clinic.totalOrders}
                          </StageBadge>
                        </td>

                        <td className="px-2.5 xl:px-3 py-3.5 align-middle text-right whitespace-nowrap">
                          <StageBadge
                            variant={clinic.pendingPayment > 0 ? 'rose' : 'emerald'}
                            size="sm"
                            mono
                          >
                            {fmtMoney(clinic.pendingPayment)}
                          </StageBadge>
                        </td>

                        <td className="px-3 xl:px-4 py-3.5 align-middle text-right">
                          {renderRowActions(clinic)}
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-light-surface-container-low/60">
                          <td colSpan={8} className="p-3.5">
                            {renderExpandedDoctorsPanel(clinic)}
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

      {/* ─── ADD / CONNECT / EDIT CLINIC MODAL ───────────── */}
      <PartnerConnectionFormModal
        isOpen={formModalState.isOpen}
        onClose={() =>
          setFormModalState({ isOpen: false, mode: 'CREATE', record: null })
        }
        side="LAB"
        mode={formModalState.mode}
        initialRecord={formModalState.record}
        sameTenantInfo={sameTenantInfo}
        onVerifyTarget={(payload) => labClinicService.verifyTarget(payload)}
        onSubmit={handleModalSubmit}
      />

      {/* ─── CLINIC PROSTHESIS SETTINGS MODAL ────────────── */}
      <ClinicProsthesisSettingsModal
        isOpen={Boolean(settingsClinic)}
        onClose={() => setSettingsClinic(null)}
        clinic={settingsClinic}
        currency={currency}
        onSaved={fetchClinics}
      />

      {/* ─── VIEW CLINIC DETAILS MODAL ───────────────────── */}
      <ModalShell
        isOpen={Boolean(viewingClinic)}
        onClose={() => setViewingClinic(null)}
        title={viewingClinic?.name || ''}
        subtitle={t('labClinics.viewModal.subtitle')}
        icon="apartment"
        iconVariant="blue"
        size="lg"
        zIndex={1100}
        footer={
          <div className="flex w-full justify-end">
            <button
              type="button"
              className="ui-btn-secondary w-full sm:w-auto min-h-[42px]"
              onClick={() => setViewingClinic(null)}
            >
              {t('labClinics.viewModal.closeBtn')}
            </button>
          </div>
        }
      >
        {viewingClinic && renderExpandedDoctorsPanel(viewingClinic, true)}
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
        isOpen={Boolean(disconnectingClinic)}
        onClose={() => setDisconnectingClinic(null)}
        partnerName={disconnectingClinic?.name || ''}
        submitting={submitting}
        onConfirm={handleConfirmDisconnect}
      />

      {/* ─── CANCEL PENDING REQUEST MODAL ────────────────── */}
      <CancelConnectionRequestModal
        isOpen={Boolean(cancellingClinic)}
        onClose={() => setCancellingClinic(null)}
        partnerName={cancellingClinic?.name || ''}
        submitting={submitting}
        onConfirm={handleConfirmCancelRequest}
      />

      {/* ─── DELETE LOCAL CLINIC MODAL ───────────────────── */}
      <DeleteConfirmationModal
        isOpen={Boolean(deletingClinic)}
        onClose={() => !submitting && setDeletingClinic(null)}
        onConfirm={handleDeleteClinic}
        title={t('labClinics.deleteModal.title')}
        entityName={deletingClinic?.name}
        message={t('labClinics.deleteModal.confirm', { name: deletingClinic?.name || '' })}
        warning={t('labClinics.deleteModal.warning')}
        confirmText={t('labClinics.deleteModal.confirmBtn')}
        loading={submitting}
        isBlocked={Boolean(
          deletingClinic && (deletingClinic.doctorsCount > 0 || deletingClinic.totalOrders > 0),
        )}
        blockedMessage={
          deletingClinic
            ? t('labClinics.deleteModal.blockedMessage', { name: deletingClinic.name })
            : undefined
        }
        dependencies={
          deletingClinic
            ? [
                {
                  label: t('labClinics.deleteModal.doctorsDepLabel'),
                  count: deletingClinic.doctorsCount,
                },
                {
                  label: t('labClinics.deleteModal.ordersDepLabel'),
                  count: deletingClinic.totalOrders,
                },
              ]
            : undefined
        }
      />
    </div>
  );
};
