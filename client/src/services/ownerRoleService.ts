import api from './api';

export interface RoleContextOption {
  contextKey: string;
  mode: 'OWNER' | 'SCOPED_ROLE';
  userRoleId?: string;
  moduleKey: 'CLINIC' | 'LAB' | null;
  moduleLabel: string;
  roleSlug: string;
  roleName: string;
  branchId: string | null;
  branchName: string | null;
  branchCode?: string | null;
  displayLabel: string;
}

export interface OwnerRoleAssignment {
  id: string;
  moduleKey: 'CLINIC' | 'LAB';
  moduleLabel: string;
  branchId: string;
  branchName: string;
  branchCode?: string | null;
  roleId: string;
  roleSlug: string;
  roleName: string;
  displayLabel: string;
}

export interface OwnerRoleBranchOption {
  id: string;
  name: string;
  code?: string | null;
  moduleKey: 'CLINIC' | 'LAB';
  isDefault: boolean;
}

export interface OwnerRolesOverviewResponse {
  baseRole: {
    contextKey: string;
    moduleLabel: string;
    roleName: string;
    branchName: string | null;
    displayLabel: string;
  };
  enabledModules: Array<'CLINIC' | 'LAB'>;
  branches: OwnerRoleBranchOption[];
  availableRolesByModule: Record<'CLINIC' | 'LAB', Array<{ slug: string; name: string }>>;
  assignments: OwnerRoleAssignment[];
}

export interface AssignOwnerRolePayload {
  moduleKey: 'CLINIC' | 'LAB';
  branchId: string;
  roleSlug: 'clinic-admin' | 'clinic-doctor' | 'lab-admin';
}

export const ownerRoleService = {
  async getOverview(): Promise<OwnerRolesOverviewResponse> {
    const res = await api.get('/users/owner-roles');
    return res.data;
  },

  async assignRole(payload: AssignOwnerRolePayload): Promise<OwnerRoleAssignment> {
    const res = await api.post('/users/owner-roles', payload);
    return res.data;
  },

  async removeRole(userRoleId: string): Promise<{ success: boolean }> {
    const res = await api.delete(`/users/owner-roles/${userRoleId}`);
    return res.data;
  },
};
