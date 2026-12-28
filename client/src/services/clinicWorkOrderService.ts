import api from './api';

export interface ClinicWorkOrderCreateContextLab {
  clinicLabId: string;
  name: string;
  labTenantId: string;
  labTenantName?: string | null;
  labBranchId: string;
  labBranchName?: string | null;
  currency?: string;
}

export interface ClinicWorkOrderAssignedProsthesis {
  id: string;
  name: string;
  description?: string | null;
  price: number;
}

export interface ClinicWorkOrderPatientOption {
  id: string;
  recordNumber: string;
  fullName: string;
  phone?: string | null;
}

export interface ClinicWorkOrderDoctorOption {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  specialization?: string | null;
}

export interface ClinicWorkOrderConnectedLabOption {
  id: string;
  name: string;
  partnerCode?: string | null;
  isSameTenant?: boolean;
  labTenantName?: string | null;
  labBranchName?: string | null;
  labBranchCode?: string | null;
}

export interface ClinicWorkOrderCreateInitResponse {
  labs: ClinicWorkOrderConnectedLabOption[];
  patients: ClinicWorkOrderPatientOption[];
  doctors: ClinicWorkOrderDoctorOption[];
}

export interface ClinicWorkOrderCreateContext {
  lab: ClinicWorkOrderCreateContextLab;
  folioNumber: string;
  prosthesisTypes: ClinicWorkOrderAssignedProsthesis[];
  patients: ClinicWorkOrderPatientOption[];
  doctors: ClinicWorkOrderDoctorOption[];
}

export interface CreateClinicWorkOrderPayload {
  clinicLabId: string;
  prosthesisTypeId: string;
  patientId: string;
  doctorId: string;
  color: string;
  specification: string;
  notes?: string;
  deliveryDate?: string;
}

export interface ClinicWorkOrderProcessAuditAttempt {
  attemptNumber: number;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'FAILED' | 'COMPLETED';
  startedAt?: string | null;
  startedByName?: string | null;
  endedAt?: string | null;
  outcome?: 'SUCCESS' | 'FAILURE' | null;
  notes?: string | null;
  completedByName?: string | null;
  resetType?: 'REWORK' | 'REPETITION' | null;
  resetAt?: string | null;
  resetByName?: string | null;
  resetNotes?: string | null;
  approvedAt?: string | null;
  approvedByName?: string | null;
  isLatest: boolean;
}

export interface ClinicWorkOrderProcessItem {
  id: string;
  processName: string;
  processType: 'PRODUCTION' | 'INTERNAL_VERIFICATION' | 'EXTERNAL_VERIFICATION';
  sequence: number;
  isVerification: boolean;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'PAUSED' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  startedAt?: string | null;
  endedAt?: string | null;
  totalActiveDuration: number;
  reworkCount: number;
  reworkActive: boolean;
  repetitionCount: number;
  repetitionActive: boolean;
  externalResult?: 'SUCCESS' | 'FAILURE' | null;
  externalNotes?: string | null;
  externalCompletedAt?: string | null;
  externalCompletedBy?: {
    id: string;
    name: string;
  } | null;
  technician?: {
    id: string;
    name: string;
  } | null;
  doctor?: {
    id: string;
    name: string;
  } | null;
  isAssignedToCurrentDoctor?: boolean;
  canDoctorStart?: boolean;
  canDoctorEnd?: boolean;
  awaitingPriorSteps?: boolean;
  blockingProcessNames?: string[];
  auditHistory?: ClinicWorkOrderProcessAuditAttempt[];
}

export interface ClinicWorkOrderNoteItem {
  id: string;
  note: string;
  createdAt: string;
  user?: {
    id: string;
    name: string;
  } | null;
  doctor?: {
    id: string;
    name: string;
  } | null;
  isAssignedToCurrentDoctor?: boolean;
  canDoctorStart?: boolean;
  canDoctorEnd?: boolean;
}

export interface ClinicWorkOrderItem {
  id: string;
  tenantId: string;
  branchId: string;
  folioNumber: string;
  fileNumber?: string | null;
  boxNumber?: string | null;
  patient?: string | null;
  doctorId: string;
  prosthesisTypeId: string;
  specification: string;
  color: string;
  notes?: string | null;
  deliveryDate?: string | null;
  status: string;
  completedAt?: string | null;
  repetitionCount: number;
  repetitionActive: boolean;
  sourceConnectionId?: string | null;
  sourceClinicTenantId?: string | null;
  sourceClinicBranchId?: string | null;
  woSource?: 'CREATED_FROM_CLINIC' | 'ASSIGNED_FROM_LAB';
  woType?: 'LOCAL' | 'INTEGRATED';
  createdAt: string;
  updatedAt: string;
  lab: {
    tenantId: string;
    tenantName?: string | null;
    branchId: string;
    branchName?: string | null;
    branchCode?: string | null;
  };
  doctor?: {
    id: string;
    name: string;
    clinicName?: string | null;
    email?: string | null;
    phone?: string | null;
    type: 'LOCAL' | 'INTEGRATED';
    externalId?: string | null;
  } | null;
  prosthesisType?: {
    id: string;
    name: string;
    price?: number;
  } | null;
  processes: ClinicWorkOrderProcessItem[];
  canDoctorActOnExtVerif: boolean;
  activeExternalVerificationProcessId?: string | null;
  currency?: string;
  totalQuote?: number;
  paidAmount?: number;
  outstandingBalance?: number;
  notesHistory?: ClinicWorkOrderNoteItem[];
}

export interface ClinicWorkOrdersListResponse {
  items: ClinicWorkOrderItem[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  stats: {
    total: number;
    pendingExternalVerification: number;
    inProgress: number;
    completed: number;
  };
}

export const clinicWorkOrderService = {
  getCreateInit: async (): Promise<ClinicWorkOrderCreateInitResponse> => {
    const res = await api.get('/clinic/work-orders/create-init');
    return res.data;
  },

  getCreateContext: async (
    clinicLabId: string,
  ): Promise<ClinicWorkOrderCreateContext> => {
    const res = await api.get(
      `/clinic/work-orders/labs/${encodeURIComponent(clinicLabId)}/context`,
    );
    return res.data;
  },

  createWorkOrder: async (
    payload: CreateClinicWorkOrderPayload,
  ): Promise<ClinicWorkOrderItem> => {
    const res = await api.post('/clinic/work-orders', payload);
    return res.data;
  },

  findAll: async (params?: {
    search?: string;
    status?: string;
    source?: 'ALL' | 'LOCAL' | 'INTEGRATED' | 'CREATED_FROM_CLINIC' | 'ASSIGNED_FROM_LAB' | string;
    woType?: 'ALL' | 'LOCAL' | 'INTEGRATED' | string;
    pendingVerificationOnly?: boolean;
    page?: number;
    limit?: number;
  }): Promise<ClinicWorkOrdersListResponse> => {
    const res = await api.get('/clinic/work-orders', { params });
    const raw = res.data as any;
    if (Array.isArray(raw)) {
      const limit = params?.limit || 10;
      const meta = (res as any).meta || {
        total: raw.length,
        page: params?.page || 1,
        limit,
        totalPages: Math.max(1, Math.ceil(raw.length / limit)),
      };
      return {
        items: raw,
        meta,
        stats: {
          total: meta.total ?? raw.length,
          pendingExternalVerification: 0,
          inProgress: 0,
          completed: 0,
        },
      };
    }
    const items: ClinicWorkOrderItem[] = raw?.items || raw?.data || [];
    return {
      items,
      meta: raw?.meta ||
        (res as any).meta || {
          total: items.length,
          page: params?.page || 1,
          limit: params?.limit || 10,
          totalPages: 1,
        },
      stats: raw?.stats || {
        total: items.length,
        pendingExternalVerification: 0,
        inProgress: 0,
        completed: 0,
      },
    };
  },

  findOne: async (id: string): Promise<ClinicWorkOrderItem> => {
    const res = await api.get(`/clinic/work-orders/${encodeURIComponent(id)}`);
    return res.data;
  },

  startExternalVerification: async (
    workOrderId: string,
    processId: string,
  ): Promise<ClinicWorkOrderItem> => {
    const res = await api.post(
      `/clinic/work-orders/${encodeURIComponent(workOrderId)}/processes/${encodeURIComponent(processId)}/external-verification/start`,
    );
    return res.data;
  },

  completeExternalVerification: async (
    workOrderId: string,
    processId: string,
    payload: { result: 'SUCCESS' | 'FAILURE'; notes?: string },
  ): Promise<ClinicWorkOrderItem> => {
    const res = await api.post(
      `/clinic/work-orders/${encodeURIComponent(workOrderId)}/processes/${encodeURIComponent(processId)}/external-verification/complete`,
      payload,
    );
    return res.data;
  },
};
