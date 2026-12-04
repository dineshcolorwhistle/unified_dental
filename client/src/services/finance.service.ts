import api from './api';

// ──────────────── Types ────────────────

export type TrendRange = '3M' | '6M' | '1Y';

export interface FinanceOverviewKpis {
  totalRevenue: number;
  totalCollected: number;
  outstanding: number;
  completedWoOutstanding: number;
  completedPendingCount: number;
  outstandingPercentage: number;
  completedOutstandingPercentage: number;
  collectionPercentage: number;
  paidCount: number;
  pendingPayments: number;
  totalOrders: number;
  avgMonthlyRevenue: number;
  doctorsWithPending: number;
  totalDoctorLists: number;
  branchCode: string | null;
  branchName: string | null;
}

export interface MonthlyTrendPoint {
  month: string;
  quoted: number;
  collected: number;
}

export interface PaymentDistribution {
  totalOrders: number;
  paidCount: number;
  pendingCount: number;
  paidPercentage: number;
  pendingPercentage: number;
}

export interface BranchPerformanceItem {
  branchId: string;
  branchName: string;
  branchCode?: string | null;
  quoted: number;
  collected: number;
  outstanding: number;
  completedWoOutstanding: number;
  collectionPercentage: number;
  paidCount: number;
  pendingCount: number;
}

export interface BranchCharts {
  revenueByBranch: { branchName: string; revenue: number }[];
  collectionsVsOutstandingByBranch: { branchName: string; collected: number; outstanding: number }[];
}

export interface FinanceOverviewResponse {
  kpis: FinanceOverviewKpis;
  monthlyTrend: MonthlyTrendPoint[];
  paymentDistribution: PaymentDistribution;
  branchPerformance: BranchPerformanceItem[];
  branchCharts: BranchCharts | null;
  isAllBranches: boolean;
}

export interface PendingWorkOrderItem {
  id: string;
  folioNumber: string;
  patient: string;
  doctorId: string;
  doctorName: string;
  clinicName: string | null;
  branchId: string;
  branchName: string;
  branchCode: string | null;
  quoted: number;
  collected: number;
  outstanding: number;
  deliveryDate: string | null;
  status: string;
  createdAt: string;
}

export interface PendingOrdersSummary {
  totalPendingCount: number;
  totalPendingAmount: number;
  completedPendingCount: number;
  completedPendingAmount: number;
}

export interface PendingOrdersResponse {
  summary: PendingOrdersSummary;
  items: PendingWorkOrderItem[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}

export interface DoctorBalanceItem {
  id: string;
  name: string;
  clinicName: string | null;
  phone: string | null;
  colorCode: string | null;
  totalOrders: number;
  quoted: number;
  collected: number;
  outstanding: number;
  completedWoOutstanding: number;
  pendingCount: number;
  completedPendingCount: number;
  status: 'PENDING' | 'SETTLED';
}

export interface DoctorBalancesKpis {
  totalOutstandingBalance: number;
  completedWoOutstanding: number;
  collectionPercentage: number;
  completedOutstandingPercentage: number;
  doctorsWithPending: number;
  totalDoctors: number;
  quotedRevenue: number;
  totalCollected: number;
}

export interface DoctorBalancesSubtotal {
  totalOrders: number;
  quoted: number;
  collected: number;
  outstanding: number;
  completedWoOutstanding: number;
}

export interface DoctorBalancesResponse {
  kpis: DoctorBalancesKpis;
  items: DoctorBalanceItem[];
  subtotal: DoctorBalancesSubtotal;
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}

export interface DoctorOrderItem {
  id: string;
  folioNumber: string;
  patient: string;
  prosthesisType: string;
  quoted: number;
  collected: number;
  outstanding: number;
  completedWoOutstanding: number;
  workOrderStatus: string;
  deliveryDate: string | null;
  status: 'PENDING' | 'SETTLED';
  createdAt: string;
}

export interface DoctorOrdersResponse {
  doctor: {
    id: string;
    name: string;
    clinicName: string | null;
    phone?: string | null;
  };
  summary: {
    quoted: number;
    collected: number;
    outstanding: number;
    completedWoOutstanding: number;
  };
  counts: {
    pending: number;
    completedPending: number;
    all: number;
  };
  orders: DoctorOrderItem[];
}

export interface DoctorListFinanceItem {
  id: string;
  name: string;
  description: string | null;
  memberCount: number;
  totalOrders: number;
  quoted: number;
  collected: number;
  outstanding: number;
  completedWoOutstanding: number;
  pendingCount: number;
  completedPendingCount: number;
  status: 'PENDING' | 'SETTLED';
}

export interface DoctorListsKpis {
  totalOutstandingBalance: number;
  completedWoOutstanding: number;
  collectionPercentage: number;
  completedOutstandingPercentage: number;
  listsWithPending: number;
  totalLists: number;
  quotedRevenue: number;
  totalCollected: number;
}

export interface DoctorListsSubtotal {
  totalMembers: number;
  totalOrders: number;
  quoted: number;
  collected: number;
  outstanding: number;
  completedWoOutstanding: number;
}

export interface DoctorListsResponse {
  kpis: DoctorListsKpis;
  items: DoctorListFinanceItem[];
  subtotal: DoctorListsSubtotal;
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}

export interface DoctorListBreakdownMember {
  id: string;
  name: string;
  clinicName: string | null;
  phone: string | null;
  totalOrders: number;
  quoted: number;
  collected: number;
  outstanding: number;
  completedWoOutstanding: number;
}

export interface DoctorListBreakdownResponse {
  list: {
    id: string;
    name: string;
    description: string | null;
  };
  summary: {
    quoted: number;
    collected: number;
    outstanding: number;
    completedWoOutstanding: number;
  };
  members: DoctorListBreakdownMember[];
}

export interface MarkAsPaidResponse {
  success: boolean;
  orderId: string;
  folioNumber: string;
  amountPaid: number;
  newTotalPaid: number;
}

// ──────────────── API Service ────────────────

export const financeService = {
  getOverview: async (params: {
    branchId?: string;
    moduleKey?: string;
    startDate?: string;
    endDate?: string;
    trendRange?: TrendRange;
  }): Promise<FinanceOverviewResponse> => {
    const { data } = await api.get('/finance/overview', { params });
    return data;
  },

  getPendingOrders: async (params: {
    branchId?: string;
    moduleKey?: string;
    startDate?: string;
    endDate?: string;
    status?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PendingOrdersResponse> => {
    const { data } = await api.get('/finance/pending-orders', { params });
    return data;
  },

  getDoctorBalances: async (params: {
    branchId?: string;
    moduleKey?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    onlyPending?: boolean;
    page?: number;
    pageSize?: number;
  }): Promise<DoctorBalancesResponse> => {
    const { data } = await api.get('/finance/doctor-balances', { params });
    return data;
  },

  getDoctorOrders: async (
    doctorId: string,
    params: {
      filter?: 'pending' | 'completedPending' | 'all';
      branchId?: string;
      moduleKey?: string;
      startDate?: string;
      endDate?: string;
    },
  ): Promise<DoctorOrdersResponse> => {
    const { data } = await api.get(`/finance/doctor-balances/${doctorId}/orders`, { params });
    return data;
  },

  markOrderAsPaid: async (orderId: string): Promise<MarkAsPaidResponse> => {
    const { data } = await api.post(`/finance/orders/${orderId}/mark-as-paid`);
    return data;
  },

  getDoctorLists: async (params: {
    branchId?: string;
    moduleKey?: string;
    startDate?: string;
    endDate?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<DoctorListsResponse> => {
    const { data } = await api.get('/finance/doctor-lists', { params });
    return data;
  },

  getDoctorListBreakdown: async (
    listId: string,
    params?: {
      moduleKey?: string;
      branchId?: string;
      startDate?: string;
      endDate?: string;
    },
  ): Promise<DoctorListBreakdownResponse> => {
    const { data } = await api.get(`/finance/doctor-lists/${listId}/breakdown`, { params });
    return data;
  },
};

// ──────────────── Clinic Finance Types & Service ────────────────

export type ClinicAppointmentPaymentState =
  | 'PAID'
  | 'PARTIAL'
  | 'PENDING'
  | 'NOT_STARTED'
  | 'IN_PROGRESS';

export interface ClinicFinanceScope {
  isTenantAdmin: boolean;
  isClinicAdmin: boolean;
  isAllBranches: boolean;
  branchId: string | null;
  branchCode: string | null;
  branchName: string | null;
  currency: string;
  timezone: string;
}

export interface ClinicAppointmentSummary {
  totalAppointments: number;
  totalQuoted: number;
  plannedExpectedTotal: number;
  actualBilledTotal: number;
  totalCollected: number;
  directCollected: number;
  advanceCollected: number;
  directInventorySalesCollected: number;
  totalPending: number;
  billedPendingAmount: number;
  unbilledPendingAmount: number;
  completedPendingAmount: number;
  completedPendingCount: number;
  collectionRate: number;
  pendingRate: number;
  paidCount: number;
  partialCount: number;
  pendingUnpaidCount: number;
  scheduledOrActiveCount: number;
}

export interface ClinicInventoryExpenseSummary {
  periodInventoryStockInCost: number;
  periodUnitsAdded: number;
  periodInventoryConsumedCost: number;
  periodUnitsConsumed: number;
  currentStockValue: number;
  totalUnitsOnHand: number;
  totalItemsCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  totalExpenses: number;
  expenseCount: number;
  avgExpense: number;
  totalOutflows: number;
  totalRevenueCollected: number;
  netClinicBalance: number;
}

export interface ClinicMonthlyTrendPoint {
  month: string;
  quoted: number;
  collected: number;
  appointmentCollected: number;
  inventorySalesCollected: number;
  expenses: number;
  inventoryCost: number;
  outflows: number;
}

export interface ClinicPaymentDistribution {
  totalAppointments: number;
  paidCount: number;
  partialCount: number;
  pendingUnpaidCount: number;
  scheduledOrActiveCount: number;
  paidPercentage: number;
  partialPercentage: number;
  pendingUnpaidPercentage: number;
  scheduledPercentage: number;
}

export interface ClinicExpenseCategoryBreakdown {
  categoryId: string;
  categoryName: string;
  amount: number;
  count: number;
  percentage: number;
}

export interface ClinicInventoryTypeBreakdown {
  productType: string;
  stockInCost: number;
  consumedCost: number;
  currentStockValue: number;
  unitsAdded: number;
  unitsConsumed: number;
  percentage: number;
}

export interface ClinicPaymentMethodBreakdown {
  method: string;
  amount: number;
  count: number;
  percentage: number;
}

export interface ClinicBranchPerformanceItem {
  branchId: string;
  branchName: string;
  branchCode: string | null;
  appointmentsCount: number;
  quoted: number;
  collected: number;
  pending: number;
  completedPending: number;
  inventoryCost: number;
  expenses: number;
  outflows: number;
  netBalance: number;
  collectionRate: number;
}

export interface ClinicBranchCharts {
  revenueVsOutflowsByBranch: Array<{
    branchName: string;
    collected: number;
    outflows: number;
  }>;
  collectionsVsPendingByBranch: Array<{
    branchName: string;
    collected: number;
    pending: number;
  }>;
}

export interface ClinicDoctorOption {
  id: string;
  name: string;
  email: string;
  colorCode?: string | null;
}

export interface ClinicFinanceOverviewResponse {
  scope: ClinicFinanceScope;
  appointmentSummary: ClinicAppointmentSummary;
  inventoryExpenseSummary: ClinicInventoryExpenseSummary;
  monthlyTrend: ClinicMonthlyTrendPoint[];
  paymentDistribution: ClinicPaymentDistribution;
  expensesByCategory: ClinicExpenseCategoryBreakdown[];
  inventoryByProductType: ClinicInventoryTypeBreakdown[];
  paymentMethodBreakdown: ClinicPaymentMethodBreakdown[];
  branchPerformance: ClinicBranchPerformanceItem[];
  branchCharts: ClinicBranchCharts | null;
  doctors: ClinicDoctorOption[];
}

export interface ClinicPendingPaymentItem {
  id: string;
  appointmentId: string;
  appointmentNumber: string;
  incomeRecordId: string | null;
  incomeNumber: string | null;
  date: string;
  startTime: string;
  endTime: string;
  patientId: string;
  patientName: string;
  patientRecordNumber: string;
  patientPhone: string | null;
  doctorId: string;
  doctorName: string;
  doctorColor: string | null;
  branchId: string | null;
  branchName: string | null;
  branchCode: string | null;
  quoted: number;
  totalServices: number;
  totalProducts: number;
  totalDiscount: number;
  collected: number;
  directPaid: number;
  advanceUsed: number;
  pending: number;
  paymentState: ClinicAppointmentPaymentState;
  paymentMethods: string[];
}

export interface ClinicPendingPaymentsResponse {
  summary: {
    totalPendingCount: number;
    unpaidCount: number;
    partialCount: number;
    totalBilledAmount: number;
    totalCollectedAmount: number;
    totalPendingAmount: number;
    filteredPendingAmount: number;
  };
  items: ClinicPendingPaymentItem[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}

export const clinicFinanceService = {
  getOverview: async (params: {
    branchId?: string;
    startDate?: string;
    endDate?: string;
    trendRange?: TrendRange;
  }): Promise<ClinicFinanceOverviewResponse> => {
    const { data } = await api.get('/finance/clinic/overview', { params });
    return data;
  },

  getPendingPayments: async (params: {
    branchId?: string;
    startDate?: string;
    endDate?: string;
    paymentState?: 'ALL' | 'UNPAID' | 'PARTIAL';
    doctorId?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  }): Promise<ClinicPendingPaymentsResponse> => {
    const { data } = await api.get('/finance/clinic/pending-payments', { params });
    return data;
  },
};
