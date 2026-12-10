import api from './api';
import type {
  BranchPartnerInfo,
  ConnectExistingPartnerPayload,
  ConnectionActionMode,
  ConnectionScopeType,
  IncomingRequestsResponse,
  PartnerConnectionStatus,
  SameTenantBranchesResponse,
  VerifiedPartnerTarget,
  VerifyPartnerTargetPayload,
} from './labClinicService';

export interface ClinicLabItem {
  id: string;
  tenantId: string;
  branchId?: string | null;
  moduleKey: string;
  name: string;
  websiteUrl: string;
  address?: string | null;
  phone?: string | null;
  partnerCode?: string | null;
  notes?: string | null;
  connectionStatus: PartnerConnectionStatus;
  connectionId?: string | null;
  remoteTenantId?: string | null;
  remoteBranchId?: string | null;
  remoteTenantName?: string | null;
  remoteBranchName?: string | null;
  isSameTenant: boolean;
  integrationDate?: string | null;
  requestedAt?: string | null;
  rejectedReason?: string | null;
  disconnectedAt?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  branch?: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
}

export interface ClinicLabStats {
  totalLabs: number;
  connectedCount: number;
  pendingCount: number;
  notConnectedCount: number;
  rejectedCount: number;
  disconnectedCount: number;
  incomingRequestsCount: number;
}

export interface ClinicLabListResponse {
  items: ClinicLabItem[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  stats: ClinicLabStats;
  branchPartnerInfo: BranchPartnerInfo;
}

export interface CreateClinicLabPayload {
  name?: string;
  websiteUrl?: string;
  address?: string;
  phone?: string;
  partnerCode?: string;
  notes?: string;
  actionMode: ConnectionActionMode;
  connectionScope?: ConnectionScopeType;
  targetBranchId?: string;
}

export interface UpdateClinicLabPayload {
  name?: string;
  websiteUrl?: string;
  address?: string;
  phone?: string;
  partnerCode?: string;
  notes?: string;
  isActive?: boolean;
}

export const clinicLabService = {
  getAll: async (params?: {
    search?: string;
    status?: 'ALL' | PartnerConnectionStatus;
    page?: number;
    limit?: number;
  }): Promise<ClinicLabListResponse> => {
    const res = await api.get('/clinic/labs', { params });
    return res.data;
  },

  getIncomingRequests: async (params?: {
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<IncomingRequestsResponse> => {
    const res = await api.get('/clinic/labs/incoming-requests', { params });
    return res.data;
  },

  getSameTenantBranches: async (): Promise<SameTenantBranchesResponse> => {
    const res = await api.get('/clinic/labs/same-tenant-branches');
    return res.data;
  },

  verifyTarget: async (payload: VerifyPartnerTargetPayload): Promise<VerifiedPartnerTarget> => {
    const res = await api.post('/clinic/labs/verify-target', payload);
    return res.data;
  },

  getById: async (id: string): Promise<ClinicLabItem> => {
    const res = await api.get(`/clinic/labs/${id}`);
    return res.data;
  },

  create: async (payload: CreateClinicLabPayload): Promise<ClinicLabItem> => {
    const res = await api.post('/clinic/labs', payload);
    return res.data;
  },

  update: async (id: string, payload: UpdateClinicLabPayload): Promise<ClinicLabItem> => {
    const res = await api.patch(`/clinic/labs/${id}`, payload);
    return res.data;
  },

  connect: async (id: string, payload: ConnectExistingPartnerPayload): Promise<ClinicLabItem> => {
    const res = await api.post(`/clinic/labs/${id}/connect`, payload);
    return res.data;
  },

  acceptRequest: async (connectionId: string): Promise<ClinicLabItem> => {
    const res = await api.post(`/clinic/labs/requests/${connectionId}/accept`);
    return res.data;
  },

  rejectRequest: async (connectionId: string, reason?: string): Promise<any> => {
    const res = await api.post(`/clinic/labs/requests/${connectionId}/reject`, { reason });
    return res.data;
  },

  cancelRequest: async (id: string): Promise<ClinicLabItem> => {
    const res = await api.post(`/clinic/labs/${id}/cancel-request`);
    return res.data;
  },

  disconnect: async (id: string): Promise<ClinicLabItem> => {
    const res = await api.post(`/clinic/labs/${id}/disconnect`);
    return res.data;
  },

  delete: async (id: string): Promise<{ success: boolean; message: string }> => {
    const res = await api.delete(`/clinic/labs/${id}`);
    return res.data;
  },
};
