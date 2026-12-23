import api from './api';
import { ClinicBranchContact, ClinicReceiptMeta } from './clinicAdvancePaymentService';
import type { PatientPrescriptionRecord } from './clinicPrescriptionService';

export interface PatientRecord {
  id: string;
  tenantId: string;
  branchId?: string | null;
  recordNumber: string;
  firstName: string;
  fatherLastName?: string | null;
  motherLastName?: string | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  height?: number | null;
  weight?: number | null;
  email?: string | null;
  phoneCountryCode?: string | null;
  phoneNumber?: string | null;
  address?: string | null;
  emergencyContactName?: string | null;
  emergencyContactRelation?: string | null;
  emergencyContactCountryCode?: string | null;
  emergencyContactPhone?: string | null;
  medications?: string | null;
  allergies?: string | null;
  referralSource?: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string | null;
  createdById?: string | null;
  createdAt: string;
  updatedAt: string;
  branch?: ClinicBranchContact | null;
  createdBy?: {
    id: string;
    name?: string | null;
    email?: string | null;
  } | null;
  tenant?: {
    id: string;
    name: string;
    settings?: Record<string, any> | null;
  } | null;
}

export interface PatientProfileStats {
  appointments: {
    total: number;
    scheduled: number;
    inProgress: number;
    completed: number;
    cancelled: number;
  };
  products: {
    totalQuantity: number;
    totalRecordsCount: number;
    totalSpent: number;
  };
  services: {
    totalLinesCount: number;
    completedCount: number;
    pendingCount: number;
    totalQuantity: number;
    totalAllQuantity: number;
    completedAmount: number;
  };
  clinical: {
    notesCount: number;
    odontogramDiagnosticsCount: number;
    odontogramTreatmentsCount: number;
    treatmentPlansCount: number;
  };
  prescriptions?: {
    totalCount: number;
    totalItemsCount: number;
    lastPrescribedDate?: string | null;
  };
  advances: {
    totalCount: number;
    totalDeposited: number;
    availableBalance: number;
    totalUsed: number;
  };
  financials: {
    totalBilled: number;
    totalPaid: number;
    pendingBalance: number;
    directPaid: number;
    advanceApplied: number;
    paymentsCount: number;
    invoicesCount: number;
  };
}

export interface PatientProfileOverviewResponse {
  patient: PatientRecord;
  clinic: ClinicReceiptMeta;
  stats: PatientProfileStats;
  recentPrescriptions?: PatientPrescriptionRecord[];
}

export interface PatientAppointmentItem {
  id: string;
  appointmentNumber: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  actualStartTime?: string | null;
  actualEndTime?: string | null;
  type: string;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  reason?: string | null;
  notes?: string | null;
  cancellationReason?: string | null;
  treatmentPlanGroupName?: string | null;
  doctor?: {
    id: string;
    name: string;
    email?: string | null;
    colorCode?: string | null;
  } | null;
  branch?: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
  appointmentServices?: Array<{
    id: string;
    serviceId: string;
    serviceName: string;
    unitPrice: number | string;
    quantity: number;
  }>;
  incomeRecord?: {
    id: string;
    incomeNumber?: string | null;
    status: string;
    grandTotal: number | string;
    totalPaid: number | string;
    balanceDue: number | string;
  } | null;
}

export interface PatientAppointmentsResponse {
  appointments: PatientAppointmentItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PatientProductHistoryItem {
  id: string;
  incomeRecordId: string;
  inventoryItemId: string;
  productName: string;
  quantity: number;
  unitPrice: number | string;
  lineTotal: number | string;
  paymentStatus: 'PENDING' | 'PAID';
  createdAt: string;
  inventoryItem?: {
    id: string;
    name: string;
    sku: string;
    brand?: string | null;
    category?: {
      id: string;
      name: string;
    } | null;
  } | null;
  incomeRecord: {
    id: string;
    incomeNumber?: string | null;
    incomeType: 'APPOINTMENT' | 'INVENTORY';
    incomeDate: string;
    status: string;
    appointmentId?: string | null;
    appointment?: {
      id: string;
      appointmentNumber: string;
      date: string;
    } | null;
    doctor?: {
      id: string;
      name: string;
      colorCode?: string | null;
    } | null;
  };
}

export interface PatientProductsResponse {
  items: PatientProductHistoryItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    totalQuantity: number;
    totalItems: number;
    totalAmount: number;
  };
}

export interface PatientServiceHistoryItem {
  id: string;
  incomeRecordId: string;
  doctorId: string;
  serviceId: string;
  serviceName: string;
  quantity: number;
  unitPrice: number | string;
  discountType: 'PERCENTAGE' | 'FIXED';
  discountValue: number | string;
  discountAmount: number | string;
  lineTotal: number | string;
  isFromAppointment: boolean;
  isCompleted: boolean;
  completedAt?: string | null;
  paymentStatus: 'PENDING' | 'PAID';
  createdAt: string;
  service?: {
    id: string;
    name: string;
  } | null;
  doctor?: {
    id: string;
    name: string;
    colorCode?: string | null;
  } | null;
  completedBy?: {
    id: string;
    name: string;
  } | null;
  incomeRecord: {
    id: string;
    incomeNumber?: string | null;
    incomeType: 'APPOINTMENT' | 'INVENTORY';
    incomeDate: string;
    status: string;
    appointmentId?: string | null;
    appointment?: {
      id: string;
      appointmentNumber: string;
      date: string;
    } | null;
  };
}

export interface PatientServicesResponse {
  items: PatientServiceHistoryItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    totalLines: number;
    completedCount: number;
    pendingCount: number;
    totalQuantity: number;
    completedAmount: number;
  };
}

export interface PatientPaymentTransactionItem {
  id: string;
  incomeRecordId: string;
  paymentDate: string;
  paymentMethodId?: string | null;
  paymentMethodName: string;
  amount: number | string;
  advanceUsed: number | string;
  advancePaymentId?: string | null;
  allocation: 'SERVICES' | 'PRODUCTS' | 'BOTH';
  notes?: string | null;
  createdAt: string;
  incomeRecord: {
    id: string;
    incomeNumber?: string | null;
    incomeType: 'APPOINTMENT' | 'INVENTORY';
    incomeDate: string;
    grandTotal: number | string;
    balanceDue: number | string;
    appointmentId?: string | null;
    appointment?: {
      id: string;
      appointmentNumber: string;
      date: string;
    } | null;
    doctor?: {
      id: string;
      name: string;
      colorCode?: string | null;
    } | null;
  };
  advancePayment?: {
    id: string;
    receiptNumber: string;
  } | null;
  advanceUsages?: Array<{
    id: string;
    amountUsed: number | string;
    advancePayment?: {
      id: string;
      receiptNumber: string;
    } | null;
  }>;
  createdBy?: {
    id: string;
    name: string;
  } | null;
}

export interface PatientInvoiceSummaryItem {
  id: string;
  incomeNumber?: string | null;
  incomeType: 'APPOINTMENT' | 'INVENTORY';
  incomeDate: string;
  appointmentId?: string | null;
  status: string;
  totalServices: number | string;
  totalProducts: number | string;
  totalDiscount: number | string;
  grandTotal: number | string;
  totalPaid: number | string;
  balanceDue: number | string;
  createdAt: string;
  appointment?: {
    id: string;
    appointmentNumber: string;
    date: string;
    status: string;
  } | null;
  doctor?: {
    id: string;
    name: string;
    colorCode?: string | null;
  } | null;
  _count?: {
    serviceLines: number;
    productLines: number;
    payments: number;
  };
}

export interface PatientPaymentsResponse<T = PatientPaymentTransactionItem | PatientInvoiceSummaryItem> {
  view: 'transactions' | 'invoices';
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    totalBilled: number;
    totalPaid: number;
    directPaid: number;
    advanceApplied: number;
    pendingBalance: number;
    invoicesCount: number;
    transactionsCount: number;
  };
}

export interface PatientClinicalHistoryResponse {
  odontogram: {
    id: string;
    teethModel: 'ADULT' | 'CHILD' | 'COMPLETE';
    notes?: string | null;
    updatedAt: string;
  } | null;
  diagnostics: Array<{
    id: string;
    toothNumber: number;
    surface: string;
    diagnosticName: string;
    color: string;
    notes?: string | null;
    diagnosedAt: string;
    diagnosedBy?: {
      id: string;
      name: string;
      email?: string | null;
    } | null;
  }>;
  treatments: Array<{
    id: string;
    toothNumber: number;
    surface: string;
    treatmentName: string;
    color: string;
    status: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
    cost?: number | string | null;
    notes?: string | null;
    plannedDate?: string | null;
    completedDate?: string | null;
    createdAt: string;
    createdBy?: {
      id: string;
      name: string;
      email?: string | null;
    } | null;
  }>;
  treatmentPlans: Array<{
    id: string;
    name: string;
    status: string;
    confirmed: boolean;
    itemsCount: number;
    totalAmount: number;
    items: Array<{
      id: string;
      treatmentName: string;
      otTeethNumber?: string;
      toothNumbers?: number[];
      quantity: number;
      unitPrice: number;
      subtotal: number;
      doctorName?: string | null;
      serviceName?: string | null;
    }>;
  }>;
}

export interface PatientNoteRecord {
  id: string;
  patientId: string;
  createdById: string;
  noteDate: string;
  topic?: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: {
    id: string;
    name?: string | null;
    email?: string | null;
  } | null;
}

export interface PatientNotesResponse {
  notes: PatientNoteRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type PatientBulkRowErrorCode =
  | 'REQUIRED_FIELD'
  | 'MAX_LENGTH'
  | 'INVALID_DATE'
  | 'FUTURE_DATE'
  | 'DATE_TOO_OLD'
  | 'INVALID_PHONE'
  | 'INVALID_COUNTRY_CODE'
  | 'INVALID_EMAIL'
  | 'INVALID_NUMBER'
  | 'INVALID_ENUM'
  | 'DUPLICATE_IN_DB'
  | 'DUPLICATE_IN_FILE';

export type PatientBulkStructureErrorCode =
  | 'INVALID_FILE_TYPE'
  | 'FILE_PARSE_ERROR'
  | 'SHEET_MISSING'
  | 'HEADER_MISMATCH'
  | 'EMPTY_FILE'
  | 'TOO_MANY_ROWS';

export interface PatientBulkFieldError {
  column: string;
  field: string;
  code: PatientBulkRowErrorCode;
  value?: string;
  params?: Record<string, string | number>;
  message: string;
}

export interface PatientBulkRowFailure {
  row: number;
  patientName: string;
  phoneNumber?: string;
  email?: string;
  category: 'VALIDATION' | 'DUPLICATE';
  reasons: PatientBulkFieldError[];
  summaryMessage: string;
}

export interface PatientBulkCreatedSummary {
  id: string;
  recordNumber: string;
  fullName: string;
  phoneNumber: string;
}

export interface PatientBulkValidationResponse {
  structureValid: boolean;
  structureErrorCode?: PatientBulkStructureErrorCode;
  structureError?: string;
  expectedHeaders: string[];
  foundHeaders?: string[];
  valid: boolean;
  branchId: string;
  branchName: string;
  totalRows: number;
  validCount: number;
  failedCount: number;
  invalidCount: number;
  duplicateCount: number;
  failures: PatientBulkRowFailure[];
}

export interface PatientBulkImportResponse {
  success: boolean;
  message: string;
  branchId: string;
  branchName: string;
  totalRows: number;
  successCount: number;
  failedCount: number;
  invalidCount: number;
  duplicateCount: number;
  createdPatients: PatientBulkCreatedSummary[];
  failures: PatientBulkRowFailure[];
}

const buildActivityParams = (params?: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  incomeType?: 'ALL' | 'APPOINTMENT' | 'INVENTORY';
  view?: 'transactions' | 'invoices';
}) => {
  const query = new URLSearchParams();
  if (params?.page) query.append('page', String(params.page));
  if (params?.limit) query.append('limit', String(params.limit));
  if (params?.search?.trim()) query.append('search', params.search.trim());
  if (params?.status && params.status !== 'ALL') query.append('status', params.status);
  if (params?.incomeType && params.incomeType !== 'ALL') query.append('incomeType', params.incomeType);
  if (params?.view) query.append('view', params.view);
  const qs = query.toString();
  return qs ? `?${qs}` : '';
};

export const clinicPatientService = {
  getProfileOverview: async (patientId: string): Promise<PatientProfileOverviewResponse> => {
    const res = await api.get<PatientProfileOverviewResponse>(
      `/clinic/patients/${patientId}/profile-overview`,
    );
    return res.data;
  },

  getAppointments: async (
    patientId: string,
    params?: { page?: number; limit?: number; search?: string; status?: string },
  ): Promise<PatientAppointmentsResponse> => {
    const res = await api.get<PatientAppointmentsResponse>(
      `/clinic/patients/${patientId}/appointments${buildActivityParams(params)}`,
    );
    return res.data;
  },

  getProducts: async (
    patientId: string,
    params?: { page?: number; limit?: number; search?: string; status?: string },
  ): Promise<PatientProductsResponse> => {
    const res = await api.get<PatientProductsResponse>(
      `/clinic/patients/${patientId}/products${buildActivityParams(params)}`,
    );
    return res.data;
  },

  getServices: async (
    patientId: string,
    params?: { page?: number; limit?: number; search?: string; status?: string },
  ): Promise<PatientServicesResponse> => {
    const res = await api.get<PatientServicesResponse>(
      `/clinic/patients/${patientId}/services${buildActivityParams(params)}`,
    );
    return res.data;
  },

  getPayments: async <T = PatientPaymentTransactionItem | PatientInvoiceSummaryItem>(
    patientId: string,
    params?: {
      page?: number;
      limit?: number;
      search?: string;
      status?: string;
      incomeType?: 'ALL' | 'APPOINTMENT' | 'INVENTORY';
      view?: 'transactions' | 'invoices';
    },
  ): Promise<PatientPaymentsResponse<T>> => {
    const res = await api.get<PatientPaymentsResponse<T>>(
      `/clinic/patients/${patientId}/payments${buildActivityParams(params)}`,
    );
    return res.data;
  },

  getClinicalHistory: async (patientId: string): Promise<PatientClinicalHistoryResponse> => {
    const res = await api.get<PatientClinicalHistoryResponse>(
      `/clinic/patients/${patientId}/clinical-history`,
    );
    return res.data;
  },

  getNotes: async (
    patientId: string,
    params?: { page?: number; limit?: number; search?: string },
  ): Promise<PatientNotesResponse> => {
    const res = await api.get<PatientNotesResponse>(
      `/clinic/patients/${patientId}/notes${buildActivityParams(params)}`,
    );
    return res.data;
  },

  deleteNote: async (patientId: string, noteId: string): Promise<void> => {
    await api.delete(`/clinic/patients/${patientId}/notes/${noteId}`);
  },

  downloadBulkTemplate: async (
    format: 'xlsx' | 'csv' = 'xlsx',
  ): Promise<{ blob: Blob; fileName: string }> => {
    const res = await api.get(`/clinic/patients/bulk-upload/template?format=${format}`, {
      responseType: 'blob',
    });

    let fileName =
      format === 'csv'
        ? 'Clinic_Patients_Upload_Template.csv'
        : 'Clinic_Patients_Upload_Template.xlsx';
    const disposition = res.headers['content-disposition'];
    if (disposition && disposition.includes('filename=')) {
      const match = disposition.match(/filename="?([^";]+)"?/);
      if (match && match[1]) {
        fileName = match[1];
      }
    }

    return { blob: new Blob([res.data]), fileName };
  },

  validateBulkUpload: async (file: File): Promise<PatientBulkValidationResponse> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post<PatientBulkValidationResponse>(
      '/clinic/patients/bulk-upload/validate',
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
      },
    );
    return res.data;
  },

  executeBulkUpload: async (file: File): Promise<PatientBulkImportResponse> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post<PatientBulkImportResponse>(
      '/clinic/patients/bulk-upload',
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
      },
    );
    return res.data;
  },
};
