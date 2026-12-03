import api from './api';

export type LabClinicConnectionStatus = 'CONNECTED' | 'NOT_CONNECTED';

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
  connectionStatus: LabClinicConnectionStatus;
  integrationDate?: string | null;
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
  notConnectedCount: number;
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
}

export interface CreateLabClinicPayload {
  name: string;
  websiteUrl: string;
  address?: string;
  phone?: string;
  branchId?: string;
}

export const labClinicService = {
  getAll: async (params?: {
    branchId?: string;
    search?: string;
    status?: 'ALL' | LabClinicConnectionStatus;
    page?: number;
    limit?: number;
  }): Promise<LabClinicListResponse> => {
    const res = await api.get('/lab/clinics', { params });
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

  delete: async (id: string): Promise<{ success: boolean; message: string }> => {
    const res = await api.delete(`/lab/clinics/${id}`);
    return res.data;
  },
};
