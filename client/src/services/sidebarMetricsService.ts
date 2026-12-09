import api from './api';

export interface SidebarMetricsResponse {
  moduleKey: 'LAB' | 'CLINIC';
  scope: 'ALL_BRANCHES' | 'BRANCH';
  branchId: string | null;
  currency: string;
  financeCollected: number | null;
  remindersCount: number | null;
  remindersOverdue: boolean;
  inventoryCount: number | null;
  expensesAmount: number | null;
  workOrdersCount: number | null;
  patientsCount: number | null;
  appointmentsCount: number | null;
}

export const sidebarMetricsService = {
  async getMetrics(moduleKey: 'LAB' | 'CLINIC'): Promise<SidebarMetricsResponse> {
    const res = await api.get<SidebarMetricsResponse>('/sidebar/metrics', {
      params: { moduleKey },
    });
    return res.data;
  },
};
