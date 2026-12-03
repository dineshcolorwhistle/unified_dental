import api from './api';

export type LabTeethModel = 'ADULT' | 'CHILD' | 'COMPLETE';

export interface LabOdontogramConfigItem {
  id?: string;
  tenantId: string;
  branchId: string;
  moduleKey?: string;
  defaultTeethModel: LabTeethModel;
  createdAt?: string;
  updatedAt?: string;
  branch?: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
}

export interface UpdateLabOdontogramConfigPayload {
  defaultTeethModel: LabTeethModel;
  branchId?: string;
}

export interface LabOdontogramCatalogItem {
  id: string;
  tenantId: string;
  branchId: string;
  moduleKey?: string;
  name: string;
  description: string | null;
  color: string;
  appliesToWholeTooth: boolean;
  createdAt: string;
  updatedAt: string;
  branch?: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
}

export interface CreateLabOdontogramItemPayload {
  name: string;
  description?: string;
  color: string;
  appliesToWholeTooth: boolean;
  branchId?: string;
}

export interface UpdateLabOdontogramItemPayload {
  name?: string;
  description?: string;
  color?: string;
  appliesToWholeTooth?: boolean;
}

// ─── Work Order Odontogram Interfaces ──────────────────────

export interface WorkOrderOdontogramDiagnosticItem {
  id: string;
  tenantId: string;
  odontogramId: string;
  workOrderId: string;
  branchId: string;
  toothNumber: number;
  surface: string;
  diagnosticId: string | null;
  diagnosticName: string;
  color: string;
  notes: string | null;
  diagnosedAt: string;
  diagnosedById: string | null;
  createdAt: string;
  updatedAt: string;
  diagnostic?: LabOdontogramCatalogItem | null;
  diagnosedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface WorkOrderOdontogramTreatmentItem {
  id: string;
  tenantId: string;
  odontogramId: string;
  workOrderId: string;
  branchId: string;
  toothNumber: number;
  surface: string;
  treatmentId: string | null;
  treatmentName: string;
  color: string;
  notes: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  treatment?: LabOdontogramCatalogItem | null;
  createdBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface WorkOrderOdontogramHeader {
  id: string;
  tenantId: string;
  workOrderId: string;
  branchId: string;
  moduleKey: string;
  teethModel: LabTeethModel;
  notes: string | null;
  createdById: string | null;
  updatedById: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
  updatedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface WorkOrderOdontogramResponse {
  workOrder: {
    id: string;
    tenantId: string;
    branchId: string;
    moduleKey: string;
    folioNumber: string;
    patient: string | null;
    status: string;
    createdById: string;
    doctor?: {
      id: string;
      name: string;
      clinicName?: string | null;
    } | null;
    prosthesisType?: {
      id: string;
      name: string;
    } | null;
    branch?: {
      id: string;
      name: string;
      code?: string | null;
    } | null;
  };
  odontogram: WorkOrderOdontogramHeader | null;
  diagnostics: WorkOrderOdontogramDiagnosticItem[];
  treatments: WorkOrderOdontogramTreatmentItem[];
  config: LabOdontogramConfigItem;
  catalogDiagnostics: LabOdontogramCatalogItem[];
  catalogTreatments: LabOdontogramCatalogItem[];
  canModify: boolean;
}

export interface SaveWorkOrderDiagnosticInput {
  toothNumber: number;
  surface: string;
  diagnosticName: string;
  color?: string;
  notes?: string;
  diagnosticId?: string;
}

export interface SaveWorkOrderTreatmentInput {
  toothNumber: number;
  surface: string;
  treatmentName: string;
  color?: string;
  notes?: string;
  treatmentId?: string;
}

export interface SaveWorkOrderOdontogramPayload {
  teethModel?: LabTeethModel;
  notes?: string;
  diagnostics?: SaveWorkOrderDiagnosticInput[];
  treatments?: SaveWorkOrderTreatmentInput[];
}

export const labOdontogramService = {
  getConfig: async (branchId?: string): Promise<LabOdontogramConfigItem> => {
    const res = await api.get('/lab/odontogram/config', {
      params: branchId ? { branchId } : undefined,
    });
    return res.data;
  },

  updateConfig: async (
    payload: UpdateLabOdontogramConfigPayload,
  ): Promise<LabOdontogramConfigItem> => {
    const res = await api.put('/lab/odontogram/config', payload);
    return res.data;
  },

  getTreatments: async (branchId?: string): Promise<LabOdontogramCatalogItem[]> => {
    const res = await api.get('/lab/odontogram/treatments', {
      params: branchId ? { branchId } : undefined,
    });
    return res.data;
  },

  createTreatment: async (
    payload: CreateLabOdontogramItemPayload,
  ): Promise<LabOdontogramCatalogItem> => {
    const res = await api.post('/lab/odontogram/treatments', payload);
    return res.data;
  },

  updateTreatment: async (
    id: string,
    payload: UpdateLabOdontogramItemPayload,
  ): Promise<LabOdontogramCatalogItem> => {
    const res = await api.patch(`/lab/odontogram/treatments/${id}`, payload);
    return res.data;
  },

  deleteTreatment: async (id: string): Promise<{ success: boolean; message: string }> => {
    const res = await api.delete(`/lab/odontogram/treatments/${id}`);
    return res.data;
  },

  getDiagnostics: async (branchId?: string): Promise<LabOdontogramCatalogItem[]> => {
    const res = await api.get('/lab/odontogram/diagnostics', {
      params: branchId ? { branchId } : undefined,
    });
    return res.data;
  },

  createDiagnostic: async (
    payload: CreateLabOdontogramItemPayload,
  ): Promise<LabOdontogramCatalogItem> => {
    const res = await api.post('/lab/odontogram/diagnostics', payload);
    return res.data;
  },

  updateDiagnostic: async (
    id: string,
    payload: UpdateLabOdontogramItemPayload,
  ): Promise<LabOdontogramCatalogItem> => {
    const res = await api.patch(`/lab/odontogram/diagnostics/${id}`, payload);
    return res.data;
  },

  deleteDiagnostic: async (id: string): Promise<{ success: boolean; message: string }> => {
    const res = await api.delete(`/lab/odontogram/diagnostics/${id}`);
    return res.data;
  },

  getWorkOrderOdontogram: async (workOrderId: string): Promise<WorkOrderOdontogramResponse> => {
    const res = await api.get(`/lab/odontogram/work-orders/${workOrderId}`);
    return res.data;
  },

  saveWorkOrderOdontogram: async (
    workOrderId: string,
    payload: SaveWorkOrderOdontogramPayload,
  ): Promise<WorkOrderOdontogramResponse> => {
    const res = await api.post(`/lab/odontogram/work-orders/${workOrderId}/save`, payload);
    return res.data;
  },
};
