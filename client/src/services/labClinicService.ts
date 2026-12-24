import api from './api';

export type PartnerConnectionStatus =
  | 'CONNECTED'
  | 'NOT_CONNECTED'
  | 'PENDING'
  | 'REJECTED'
  | 'DISCONNECTED';

export type LabClinicConnectionStatus = PartnerConnectionStatus;

export type ConnectionActionMode = 'CONNECT_NOW' | 'SAVE_FOR_LATER';
export type ConnectionScopeType = 'SAME_TENANT' | 'CROSS_TENANT';

export interface BranchPartnerInfo {
  branchId: string;
  branchName: string;
  branchCode?: string | null;
  moduleKey: string;
  partnerCode: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  websiteUrl: string;
}

export interface SameTenantBranchOption {
  branchId: string;
  name: string;
  code?: string | null;
  partnerCode: string;
  address?: string | null;
  phone?: string | null;
  websiteUrl: string;
  hasActiveAdmin: boolean;
  existingConnectionId?: string | null;
  existingConnectionStatus?: PartnerConnectionStatus | null;
  opposingPending: boolean;
}

export interface SameTenantBranchesResponse {
  isCombinedTenant: boolean;
  branches: SameTenantBranchOption[];
}

export interface VerifiedPartnerTarget {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  websiteUrl: string;
  branchId: string;
  branchName: string;
  branchCode?: string | null;
  partnerCode: string;
  address?: string | null;
  phone?: string | null;
  isSameTenant: boolean;
  existingConnectionId?: string | null;
  existingConnectionStatus?: PartnerConnectionStatus | null;
  opposingPending: boolean;
}

export interface IncomingConnectionRequest {
  connectionId: string;
  status: PartnerConnectionStatus;
  initiatedBySide: 'LAB' | 'CLINIC';
  isSameTenant: boolean;
  requestedAt: string;
  initiatedByName: string;
  partnerTenantId: string;
  partnerTenantName: string;
  partnerTenantSlug: string;
  partnerBranchId: string;
  partnerBranchName: string;
  partnerBranchCode?: string | null;
  partnerCode?: string | null;
  websiteUrl: string;
  address?: string | null;
  phone?: string | null;
}

export interface IncomingRequestsResponse {
  items: IncomingConnectionRequest[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface VerifyPartnerTargetPayload {
  connectionScope: ConnectionScopeType;
  targetBranchId?: string;
  websiteUrl?: string;
  partnerCode?: string;
}

export interface ConnectExistingPartnerPayload extends VerifyPartnerTargetPayload {
  name?: string;
  address?: string;
  phone?: string;
  notes?: string;
}

export interface LabClinicDoctorSummary {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  specialization?: string | null;
  type: 'LOCAL' | 'INTEGRATED';
  isActive: boolean;
  ordersCount: number;
  pendingPayment: number;
}

export interface LabClinicItem {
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
  connectionStatus: LabClinicConnectionStatus;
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
  prosthesisTypesCount: number;
  doctorsCount: number;
  totalOrders: number;
  pendingPayment: number;
  doctors: LabClinicDoctorSummary[];
}

export interface LabClinicStats {
  totalClinics: number;
  connectedCount: number;
  pendingCount: number;
  notConnectedCount: number;
  rejectedCount: number;
  disconnectedCount: number;
  incomingRequestsCount: number;
  totalOrders: number;
}

export interface LabClinicListResponse {
  items: LabClinicItem[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  stats: LabClinicStats;
  branchPartnerInfo: BranchPartnerInfo;
}

export interface CreateLabClinicPayload {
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

export interface UpdateLabClinicPayload {
  name?: string;
  websiteUrl?: string;
  address?: string;
  phone?: string;
  partnerCode?: string;
  notes?: string;
  isActive?: boolean;
}

export const labClinicService = {
  getAll: async (params?: {
    search?: string;
    status?: 'ALL' | LabClinicConnectionStatus;
    page?: number;
    limit?: number;
  }): Promise<LabClinicListResponse> => {
    const res = await api.get('/lab/clinics', { params });
    return res.data;
  },

  getIncomingRequests: async (params?: {
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<IncomingRequestsResponse> => {
    const res = await api.get('/lab/clinics/incoming-requests', { params });
    return res.data;
  },

  getSameTenantBranches: async (): Promise<SameTenantBranchesResponse> => {
    const res = await api.get('/lab/clinics/same-tenant-branches');
    return res.data;
  },

  verifyTarget: async (payload: VerifyPartnerTargetPayload): Promise<VerifiedPartnerTarget> => {
    const res = await api.post('/lab/clinics/verify-target', payload);
    return res.data;
  },

  getById: async (id: string): Promise<LabClinicItem> => {
    const res = await api.get(`/lab/clinics/${id}`);
    return res.data;
  },

  create: async (payload: CreateLabClinicPayload): Promise<LabClinicItem> => {
    const res = await api.post('/lab/clinics', payload);
    return res.data;
  },

  update: async (id: string, payload: UpdateLabClinicPayload): Promise<LabClinicItem> => {
    const res = await api.patch(`/lab/clinics/${id}`, payload);
    return res.data;
  },

  connect: async (id: string, payload: ConnectExistingPartnerPayload): Promise<LabClinicItem> => {
    const res = await api.post(`/lab/clinics/${id}/connect`, payload);
    return res.data;
  },

  acceptRequest: async (connectionId: string): Promise<LabClinicItem> => {
    const res = await api.post(`/lab/clinics/requests/${connectionId}/accept`);
    return res.data;
  },

  rejectRequest: async (connectionId: string, reason?: string): Promise<any> => {
    const res = await api.post(`/lab/clinics/requests/${connectionId}/reject`, { reason });
    return res.data;
  },

  cancelRequest: async (id: string): Promise<LabClinicItem> => {
    const res = await api.post(`/lab/clinics/${id}/cancel-request`);
    return res.data;
  },

  disconnect: async (id: string): Promise<LabClinicItem> => {
    const res = await api.post(`/lab/clinics/${id}/disconnect`);
    return res.data;
  },

  delete: async (id: string): Promise<{ success: boolean; message: string }> => {
    const res = await api.delete(`/lab/clinics/${id}`);
    return res.data;
  },

  getProsthesisSettings: async (
    id: string,
  ): Promise<LabClinicProsthesisSettingsResponse> => {
    const res = await api.get(`/lab/clinics/${id}/prosthesis-settings`);
    return res.data;
  },

  updateProsthesisSettings: async (
    id: string,
    assignments: UpdateLabClinicProsthesisAssignment[],
  ): Promise<LabClinicProsthesisSettingsResponse> => {
    const res = await api.put(`/lab/clinics/${id}/prosthesis-settings`, {
      assignments,
    });
    return res.data;
  },
};

export interface LabClinicProsthesisSettingItem {
  prosthesisTypeId: string;
  name: string;
  description?: string | null;
  defaultPrice: number;
  assigned: boolean;
  customPrice: number;
}

export interface LabClinicProsthesisSettingsResponse {
  clinic: {
    id: string;
    name: string;
    connectionStatus: PartnerConnectionStatus;
  };
  items: LabClinicProsthesisSettingItem[];
}

export interface UpdateLabClinicProsthesisAssignment {
  prosthesisTypeId: string;
  price: number;
}
