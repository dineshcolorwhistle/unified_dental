import api from './api';

export type MedicineStatus = 'ACTIVE' | 'INACTIVE';

export interface ClinicMedicineItem {
  id: string;
  tenantId: string;
  branchId?: string | null;
  name: string;
  category?: string | null;
  dosageForm?: string | null;
  dosage?: string | null;
  defaultFrequency?: string | null;
  defaultDuration?: string | null;
  instructions?: string | null;
  description?: string | null;
  status: MedicineStatus;
  createdById?: string | null;
  createdAt: string;
  updatedAt: string;
  branch?: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
  createdBy?: {
    id: string;
    name?: string | null;
    email?: string | null;
  } | null;
}

export interface MedicineStatsResponse {
  total: number;
  active: number;
  inactive: number;
  categoriesCount: number;
  categories: string[];
}

export interface QueryMedicinesParams {
  search?: string;
  status?: 'ALL' | MedicineStatus;
  category?: string;
  dosageForm?: string;
  branchId?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedMedicinesResponse {
  medicines: ClinicMedicineItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CreateMedicinePayload {
  name: string;
  category?: string;
  dosageForm?: string;
  dosage?: string;
  defaultFrequency?: string;
  defaultDuration?: string;
  instructions?: string;
  description?: string;
  branchId?: string;
}

export interface UpdateMedicinePayload extends Partial<CreateMedicinePayload> {
  status?: MedicineStatus;
}

export const MEDICINE_CATEGORIES = [
  { value: 'Antibiotic', labelKey: 'clinicMedicines.options.categories.antibiotic' },
  { value: 'Analgesic', labelKey: 'clinicMedicines.options.categories.analgesic' },
  { value: 'Anti-inflammatory', labelKey: 'clinicMedicines.options.categories.antiInflammatory' },
  { value: 'Antiseptic', labelKey: 'clinicMedicines.options.categories.antiseptic' },
  { value: 'Anesthetic', labelKey: 'clinicMedicines.options.categories.anesthetic' },
  { value: 'Antifungal', labelKey: 'clinicMedicines.options.categories.antifungal' },
  { value: 'Corticosteroid', labelKey: 'clinicMedicines.options.categories.corticosteroid' },
  { value: 'Muscle Relaxant', labelKey: 'clinicMedicines.options.categories.muscleRelaxant' },
  { value: 'Vitamin / Supplement', labelKey: 'clinicMedicines.options.categories.vitamin' },
  { value: 'Other', labelKey: 'clinicMedicines.options.categories.other' },
];

export const MEDICINE_DOSAGE_FORMS = [
  { value: 'Tablet', labelKey: 'clinicMedicines.options.forms.tablet' },
  { value: 'Capsule', labelKey: 'clinicMedicines.options.forms.capsule' },
  { value: 'Syrup / Suspension', labelKey: 'clinicMedicines.options.forms.syrup' },
  { value: 'Gel', labelKey: 'clinicMedicines.options.forms.gel' },
  { value: 'Mouthwash / Rinse', labelKey: 'clinicMedicines.options.forms.mouthwash' },
  { value: 'Cream / Ointment', labelKey: 'clinicMedicines.options.forms.cream' },
  { value: 'Drops', labelKey: 'clinicMedicines.options.forms.drops' },
  { value: 'Spray', labelKey: 'clinicMedicines.options.forms.spray' },
  { value: 'Injection', labelKey: 'clinicMedicines.options.forms.injection' },
  { value: 'Powder', labelKey: 'clinicMedicines.options.forms.powder' },
  { value: 'Other', labelKey: 'clinicMedicines.options.forms.other' },
];


export const MEDICINE_FREQUENCIES = [
  { value: 'Once daily (every 24 hours)', labelKey: 'clinicMedicines.options.frequencies.onceDaily' },
  { value: 'Twice daily (every 12 hours)', labelKey: 'clinicMedicines.options.frequencies.twiceDaily' },
  { value: 'Every 8 hours (3 times daily)', labelKey: 'clinicMedicines.options.frequencies.every8Hours' },
  { value: 'Every 6 hours (4 times daily)', labelKey: 'clinicMedicines.options.frequencies.every6Hours' },
  { value: 'Every 4 hours', labelKey: 'clinicMedicines.options.frequencies.every4Hours' },
  { value: 'As needed for pain (PRN)', labelKey: 'clinicMedicines.options.frequencies.asNeeded' },
  { value: 'After meals', labelKey: 'clinicMedicines.options.frequencies.afterMeals' },
  { value: 'At bedtime', labelKey: 'clinicMedicines.options.frequencies.atBedtime' },
];

export const MEDICINE_DURATIONS = [
  { value: '3 days', labelKey: 'clinicMedicines.options.durations.3days' },
  { value: '5 days', labelKey: 'clinicMedicines.options.durations.5days' },
  { value: '7 days', labelKey: 'clinicMedicines.options.durations.7days' },
  { value: '10 days', labelKey: 'clinicMedicines.options.durations.10days' },
  { value: '14 days', labelKey: 'clinicMedicines.options.durations.14days' },
  { value: '1 month', labelKey: 'clinicMedicines.options.durations.1month' },
  { value: 'Single dose', labelKey: 'clinicMedicines.options.durations.singleDose' },
  { value: 'Until finished', labelKey: 'clinicMedicines.options.durations.untilFinished' },
];

export const clinicMedicineService = {
  getStats: async (branchId?: string): Promise<MedicineStatsResponse> => {
    const params: Record<string, string> = {};
    if (branchId && branchId !== 'ALL' && branchId !== 'all') {
      params.branchId = branchId;
    }
    const res = await api.get<MedicineStatsResponse>('/clinic/medicines/stats', { params });
    return res.data;
  },

  getAll: async (params?: QueryMedicinesParams): Promise<PaginatedMedicinesResponse> => {
    const query: Record<string, any> = {};
    if (params?.page) query.page = params.page;
    if (params?.limit) query.limit = params.limit;
    if (params?.search?.trim()) query.search = params.search.trim();
    if (params?.status && params.status !== 'ALL') query.status = params.status;
    if (params?.category && params.category !== 'ALL') query.category = params.category;
    if (params?.dosageForm && params.dosageForm !== 'ALL') query.dosageForm = params.dosageForm;
    if (params?.branchId && params.branchId !== 'ALL' && params.branchId !== 'all') {
      query.branchId = params.branchId;
    }
    const res = await api.get<PaginatedMedicinesResponse>('/clinic/medicines', { params: query });
    return res.data;
  },

  getActiveOptions: async (): Promise<ClinicMedicineItem[]> => {
    const res = await api.get<PaginatedMedicinesResponse>('/clinic/medicines', {
      params: { status: 'ACTIVE', page: 1, limit: 100 },
    });
    return res.data?.medicines || [];
  },

  getById: async (id: string): Promise<ClinicMedicineItem> => {
    const res = await api.get<ClinicMedicineItem>(`/clinic/medicines/${id}`);
    return res.data;
  },

  create: async (payload: CreateMedicinePayload): Promise<ClinicMedicineItem> => {
    const res = await api.post<ClinicMedicineItem>('/clinic/medicines', payload);
    return res.data;
  },

  update: async (id: string, payload: UpdateMedicinePayload): Promise<ClinicMedicineItem> => {
    const res = await api.patch<ClinicMedicineItem>(`/clinic/medicines/${id}`, payload);
    return res.data;
  },

  delete: async (id: string): Promise<{ success: boolean; message: string }> => {
    const res = await api.delete<{ success: boolean; message: string }>(`/clinic/medicines/${id}`);
    return res.data;
  },
};
