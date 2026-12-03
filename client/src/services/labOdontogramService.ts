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
};
