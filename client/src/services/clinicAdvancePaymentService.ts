import api from './api';

export interface TreatmentPlanDoctorItem {
  id: string;
  name: string;
  email?: string;
  specialization?: string;
}

export interface AdvancePaymentContextResponse {
  hasTreatmentPlan: boolean;
  treatmentPlanCount: number;
  doctors: TreatmentPlanDoctorItem[];
  branchId?: string | null;
}

export interface ClinicBranchContact {
  id: string;
  name: string;
  code?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface ClinicReceiptMeta {
  tenantName: string;
  logoUrl?: string | null;
  currency?: string;
  defaultBranch?: ClinicBranchContact | null;
}

export interface AdvanceUsageItem {
  id: string;
  incomeRecordId: string;
  incomePaymentId: string;
  amountUsed: number | string;
  balanceBefore: number | string;
  balanceAfter: number | string;
  createdAt: string;
  incomeRecord?: {
    id: string;
    incomeNumber?: string | null;
    incomeType: 'APPOINTMENT' | 'INVENTORY';
    incomeDate?: string | null;
    grandTotal?: number | string | null;
    status?: string | null;
    doctor?: {
      id: string;
      name: string;
    } | null;
    appointment?: {
      id?: string;
      appointmentNumber?: string | null;
      date?: string | null;
    } | null;
  } | null;
  incomePayment?: {
    id: string;
    paymentDate: string;
  } | null;
}

export interface PatientAdvancePaymentItem {
  id: string;
  tenantId: string;
  branchId?: string | null;
  patientId: string;
  doctorId?: string | null;
  receiptNumber: string;
  amount: number | string;
  balanceRemaining: number | string;
  paymentMethod?: string | null;
  paymentDate: string;
  status: 'AVAILABLE' | 'PARTIALLY_USED' | 'CONSUMED' | 'REFUNDED' | 'CANCELLED';
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  branch?: ClinicBranchContact | null;
  tenant?: {
    id: string;
    name: string;
    settings?: Record<string, any> | null;
  } | null;
  patient?: {
    id: string;
    recordNumber: string;
    firstName: string;
    fatherLastName?: string | null;
    motherLastName?: string | null;
    phoneCountryCode?: string | null;
    phoneNumber?: string | null;
    email?: string | null;
  } | null;
  clinic?: ClinicReceiptMeta;
  doctor?: {
    id: string;
    name: string;
    email?: string;
  } | null;
  createdBy?: {
    id: string;
    name: string;
    email?: string;
  } | null;
  advanceUsages?: AdvanceUsageItem[];
  incomePayments?: Array<{
    id: string;
    incomeRecordId: string;
    paymentDate: string;
    advanceUsed: number | string;
    incomeRecord?: {
      id: string;
      incomeNumber?: string | null;
      incomeType?: 'APPOINTMENT' | 'INVENTORY';
      incomeDate?: string | null;
      grandTotal?: number | string | null;
      status?: string | null;
      doctor?: {
        id: string;
        name: string;
      } | null;
      appointment?: {
        id?: string;
        appointmentNumber?: string | null;
        date?: string | null;
      } | null;
    } | null;
  }>;
}

export interface PatientAdvancePaymentListResponse {
  payments: PatientAdvancePaymentItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  totalAdvancesAmount: number;
  totalAvailableBalance: number;
  patient: {
    id: string;
    recordNumber: string;
    firstName: string;
    fatherLastName?: string | null;
    motherLastName?: string | null;
    phoneCountryCode?: string | null;
    phoneNumber?: string | null;
    email?: string | null;
    branchId?: string | null;
    branch?: ClinicBranchContact | null;
  };
  clinic?: ClinicReceiptMeta;
}

export interface CreateAdvancePaymentPayload {
  patientId?: string;
  doctorId?: string | null;
  amount: number;
  paymentMethod?: string;
  paymentDate?: string;
  notes?: string;
}

export const clinicAdvancePaymentService = {
  getAdvancePaymentContext: async (patientId: string): Promise<AdvancePaymentContextResponse> => {
    const res = await api.get<AdvancePaymentContextResponse>(
      `/clinic/patients/${patientId}/advance-payments/context`
    );
    return res.data;
  },

  getPatientAdvancePayments: async (
    patientId: string,
    params?: {
      page?: number;
      limit?: number;
      search?: string;
      doctorId?: string;
      status?: string;
      scope?: 'ALL' | 'APPOINTMENT' | 'INVENTORY';
      usableOnly?: boolean;
      sortOrder?: 'asc' | 'desc';
    }
  ): Promise<PatientAdvancePaymentListResponse> => {
    const query = new URLSearchParams();
    if (params?.page) query.append('page', params.page.toString());
    if (params?.limit) query.append('limit', params.limit.toString());
    if (params?.search?.trim()) query.append('search', params.search.trim());
    if (params?.doctorId) query.append('doctorId', params.doctorId);
    if (params?.status) query.append('status', params.status);
    if (params?.scope) query.append('scope', params.scope);
    if (params?.usableOnly !== undefined) query.append('usableOnly', String(params.usableOnly));
    if (params?.sortOrder) query.append('sortOrder', params.sortOrder);

    const queryString = query.toString();
    const url = `/clinic/patients/${patientId}/advance-payments${queryString ? `?${queryString}` : ''}`;
    const res = await api.get<PatientAdvancePaymentListResponse>(url);
    return res.data;
  },

  createAdvancePayment: async (
    patientId: string,
    payload: CreateAdvancePaymentPayload
  ): Promise<PatientAdvancePaymentItem> => {
    const res = await api.post<PatientAdvancePaymentItem>(
      `/clinic/patients/${patientId}/advance-payments`,
      payload
    );
    return res.data;
  },
};
