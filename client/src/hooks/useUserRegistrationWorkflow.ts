import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useToast } from '../core/context/ToastContext';
import { useNotifications } from '../core/context/NotificationContext';
import { getApiErrorMessage } from '../core/utils/apiError';
import {
  approveRegistrationRequest,
  getRegistrationQr,
  getRegistrationRequests,
  regenerateRegistrationQr,
  rejectRegistrationRequest,
  type ApproveRegistrationPayload,
  type RegistrationQrInfo,
  type RegistrationRequestItem,
  type RegistrationRequestStatusFilter,
  type RegistrationTargetRole,
} from '../services/userRegistrationService';

export type UserManagementTab = 'directory' | 'incoming';

export interface UseUserRegistrationWorkflowOptions {
  targetRole: RegistrationTargetRole;
  canViewRequests: boolean;
  canManageQr: boolean;
  onUserApproved?: () => void | Promise<void>;
}

export function useUserRegistrationWorkflow({
  targetRole,
  canViewRequests,
  canManageQr,
  onUserApproved,
}: UseUserRegistrationWorkflowOptions) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const { socket } = useNotifications();
  const [searchParams, setSearchParams] = useSearchParams();

  const onUserApprovedRef = useRef(onUserApproved);
  onUserApprovedRef.current = onUserApproved;

  const [activeTab, setActiveTab] = useState<UserManagementTab>(() =>
    searchParams.get('tab') === 'incoming' ? 'incoming' : 'directory',
  );

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab === 'incoming' && canViewRequests) {
      setActiveTab('incoming');
    } else if (!paramTab) {
      setActiveTab('directory');
    }
  }, [searchParams, canViewRequests]);

  const handleTabChange = useCallback(
    (tab: UserManagementTab) => {
      setActiveTab(tab);
      const next = new URLSearchParams(searchParams);
      if (tab === 'incoming') {
        next.set('tab', 'incoming');
      } else {
        next.delete('tab');
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  // QR Info State
  const [qrInfo, setQrInfo] = useState<RegistrationQrInfo | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [regeneratingQr, setRegeneratingQr] = useState(false);

  // Incoming Requests State
  const [requests, setRequests] = useState<RegistrationRequestItem[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<RegistrationRequestStatusFilter>('PENDING');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [counts, setCounts] = useState({
    all: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const [serverCanManage, setServerCanManage] = useState(false);

  // Review Modals State
  const [approvingRequest, setApprovingRequest] = useState<RegistrationRequestItem | null>(null);
  const [rejectingRequest, setRejectingRequest] = useState<RegistrationRequestItem | null>(null);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, debouncedSearch, branchFilter]);

  const fetchQr = useCallback(async () => {
    if (!canManageQr) {
      setQrInfo(null);
      return;
    }
    setQrLoading(true);
    try {
      const info = await getRegistrationQr(targetRole);
      setQrInfo(info);
    } catch (err) {
      toastRef.current.error(
        getApiErrorMessage(err, t('userRegistration.qrModal.alerts.loadError')),
      );
    } finally {
      setQrLoading(false);
    }
  }, [canManageQr, targetRole, t]);

  const fetchRequests = useCallback(async () => {
    if (!canViewRequests) {
      setRequests([]);
      return;
    }
    setRequestsLoading(true);
    try {
      const res = await getRegistrationRequests({
        targetRole,
        status: statusFilter,
        branchId: branchFilter !== 'all' ? branchFilter : undefined,
        search: debouncedSearch || undefined,
        page,
        limit,
      });
      setRequests(res.items || []);
      setTotalItems(res.meta?.total || 0);
      setTotalPages(res.meta?.totalPages || 1);
      setCounts(res.counts || { all: 0, pending: 0, approved: 0, rejected: 0 });
      setServerCanManage(Boolean(res.canManage));
    } catch (err) {
      toastRef.current.error(
        getApiErrorMessage(err, t('userRegistration.incoming.alerts.loadFailed')),
      );
    } finally {
      setRequestsLoading(false);
    }
  }, [canViewRequests, targetRole, statusFilter, branchFilter, debouncedSearch, page, limit, t]);

  useEffect(() => {
    fetchQr();
  }, [fetchQr]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  // Real-time notification listener
  useEffect(() => {
    if (!socket || !canViewRequests) return;
    const onNotification = (notification: any) => {
      if (
        notification?.type === 'USER_REGISTRATION_REQUEST' &&
        notification?.data?.targetRole === targetRole
      ) {
        fetchRequests();
      }
    };
    socket.on('notification:new', onNotification);
    return () => {
      socket.off('notification:new', onNotification);
    };
  }, [socket, canViewRequests, targetRole, fetchRequests]);

  const handleRegenerateQr = useCallback(async () => {
    if (!canManageQr) return;
    setRegeneratingQr(true);
    try {
      const updated = await regenerateRegistrationQr(targetRole);
      setQrInfo(updated);
      toastRef.current.success(t('userRegistration.qrModal.alerts.regenerateSuccess'));
    } catch (err) {
      toastRef.current.error(
        getApiErrorMessage(err, t('userRegistration.qrModal.alerts.regenerateError')),
      );
    } finally {
      setRegeneratingQr(false);
    }
  }, [canManageQr, targetRole, t]);

  const handleConfirmApprove = useCallback(
    async (payload: ApproveRegistrationPayload) => {
      if (!approvingRequest) return;
      setReviewSubmitting(true);
      try {
        await approveRegistrationRequest(approvingRequest.id, payload);
        toastRef.current.success(
          t('userRegistration.incoming.alerts.approveSuccess', {
            name: approvingRequest.fullName,
          }),
        );
        setApprovingRequest(null);
        await fetchRequests();
        if (onUserApprovedRef.current) {
          await onUserApprovedRef.current();
        }
      } catch (err) {
        toastRef.current.error(
          getApiErrorMessage(err, t('userRegistration.incoming.alerts.approveFailed')),
        );
      } finally {
        setReviewSubmitting(false);
      }
    },
    [approvingRequest, fetchRequests, t],
  );

  const handleConfirmReject = useCallback(
    async (reason?: string) => {
      if (!rejectingRequest) return;
      setReviewSubmitting(true);
      try {
        await rejectRegistrationRequest(rejectingRequest.id, reason);
        toastRef.current.success(
          t('userRegistration.incoming.alerts.rejectSuccess', {
            name: rejectingRequest.fullName,
          }),
        );
        setRejectingRequest(null);
        await fetchRequests();
      } catch (err) {
        toastRef.current.error(
          getApiErrorMessage(err, t('userRegistration.incoming.alerts.rejectFailed')),
        );
      } finally {
        setReviewSubmitting(false);
      }
    },
    [rejectingRequest, fetchRequests, t],
  );

  const refreshRegistrationWorkflow = useCallback(async () => {
    await Promise.all([
      ...(canManageQr ? [fetchQr()] : []),
      ...(canViewRequests ? [fetchRequests()] : []),
    ]);
  }, [canManageQr, canViewRequests, fetchQr, fetchRequests]);

  return {
    activeTab,
    setActiveTab: handleTabChange,
    qrInfo,
    qrLoading,
    qrModalOpen,
    setQrModalOpen,
    regeneratingQr,
    handleRegenerateQr,
    requests,
    requestsLoading,
    statusFilter,
    setStatusFilter,
    searchInput,
    setSearchInput,
    branchFilter,
    setBranchFilter,
    page,
    setPage,
    limit,
    setLimit,
    totalItems,
    totalPages,
    counts,
    canManageRequests: serverCanManage,
    approvingRequest,
    setApprovingRequest,
    rejectingRequest,
    setRejectingRequest,
    reviewSubmitting,
    handleConfirmApprove,
    handleConfirmReject,
    refreshRegistrationWorkflow,
  };
}
