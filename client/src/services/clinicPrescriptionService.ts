import api from './api';
import { ClinicBranchContact, ClinicReceiptMeta } from './clinicAdvancePaymentService';

export interface PrescriptionItemInput {
  medicineId?: string | null;
  medicineName: string;
  category?: string;
  dosageForm?: string;
  dosage?: string;
  frequency?: string;
  duration?: string;
  quantity?: string;
  instructions?: string;
  description?: string;
  sortOrder?: number;
}

export interface PrescriptionItemRecord {
  id: string;
  tenantId: string;
  prescriptionId: string;
  medicineId?: string | null;
  medicineName: string;
  category?: string | null;
  dosageForm?: string | null;
  dosage?: string | null;
  frequency?: string | null;
  duration?: string | null;
  quantity?: string | null;
  instructions?: string | null;
  description?: string | null;
  sortOrder: number;
  createdAt: string;
  medicine?: {
    id: string;
    name: string;
    status: string;
  } | null;
}

export interface PatientPrescriptionRecord {
  id: string;
  tenantId: string;
  branchId?: string | null;
  patientId: string;
  doctorId?: string | null;
  createdById: string;
  prescriptionNumber: string;
  prescriptionDate: string;
  diagnosis?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  branch?: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
  doctor?: {
    id: string;
    name: string;
    email?: string | null;
    colorCode?: string | null;
    specialization?: string | null;
    qualification?: string | null;
    licenseNumber?: string | null;
  } | null;
  createdBy?: {
    id: string;
    name?: string | null;
    email?: string | null;
  } | null;
  items: PrescriptionItemRecord[];
  clinic?: ClinicReceiptMeta;
  patient?: {
    id: string;
    recordNumber?: string;
    firstName: string;
    fatherLastName?: string | null;
    motherLastName?: string | null;
    phoneCountryCode?: string | null;
    phoneNumber?: string | null;
    email?: string | null;
    dateOfBirth?: string | null;
    gender?: string | null;
    allergies?: string | null;
    branch?: ClinicBranchContact | null;
  } | null;
}

export interface PatientPrescriptionsResponse {
  prescriptions: PatientPrescriptionRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: {
    totalPrescriptions: number;
    totalMedicinesCount: number;
    lastPrescribedDate?: string | null;
  };
  patient?: PatientPrescriptionRecord['patient'];
  clinic?: ClinicReceiptMeta;
}

export interface CreatePrescriptionPayload {
  patientId?: string;
  prescriptionDate: string;
  doctorId?: string;
  diagnosis?: string;
  notes?: string;
  items: PrescriptionItemInput[];
}

export interface UpdatePrescriptionPayload {
  prescriptionDate?: string;
  doctorId?: string | null;
  diagnosis?: string;
  notes?: string;
  items?: PrescriptionItemInput[];
}

export const clinicPrescriptionService = {
  getPatientPrescriptions: async (
    patientId: string,
    params?: { page?: number; limit?: number; search?: string },
  ): Promise<PatientPrescriptionsResponse> => {
    const query = new URLSearchParams();
    if (params?.page) query.append('page', String(params.page));
    if (params?.limit) query.append('limit', String(params.limit));
    if (params?.search?.trim()) query.append('search', params.search.trim());
    const qs = query.toString();
    const res = await api.get<PatientPrescriptionsResponse>(
      `/clinic/patients/${patientId}/prescriptions${qs ? `?${qs}` : ''}`,
    );
    return res.data;
  },

  getPrescriptionById: async (
    patientId: string,
    prescriptionId: string,
  ): Promise<PatientPrescriptionRecord> => {
    const res = await api.get<PatientPrescriptionRecord>(
      `/clinic/patients/${patientId}/prescriptions/${prescriptionId}`,
    );
    return res.data;
  },

  createForPatient: async (
    patientId: string,
    payload: CreatePrescriptionPayload,
  ): Promise<PatientPrescriptionRecord> => {
    const res = await api.post<PatientPrescriptionRecord>(
      `/clinic/patients/${patientId}/prescriptions`,
      payload,
    );
    return res.data;
  },

  updatePrescription: async (
    patientId: string,
    prescriptionId: string,
    payload: UpdatePrescriptionPayload,
  ): Promise<PatientPrescriptionRecord> => {
    const res = await api.patch<PatientPrescriptionRecord>(
      `/clinic/patients/${patientId}/prescriptions/${prescriptionId}`,
      payload,
    );
    return res.data;
  },

  deletePrescription: async (
    patientId: string,
    prescriptionId: string,
  ): Promise<{ success: boolean; message: string }> => {
    const res = await api.delete<{ success: boolean; message: string }>(
      `/clinic/patients/${patientId}/prescriptions/${prescriptionId}`,
    );
    return res.data;
  },
};
