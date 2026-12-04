import api from './api';

export interface ClinicDashboardMeta {
  todayDate: string;
  timezone: string;
  currency: string;
  branch: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
}

export interface ClinicPatientStats {
  totalPatients: number;
  activePatients: number;
  inactivePatients: number;
  newThisMonth: number;
}

export interface ClinicAppointmentStats {
  totalAppointments: number;
  allScheduled: number;
  allInProgress: number;
  allCompleted: number;
  allCancelled: number;
  todayAppointments: number;
  todayAllWithCancelled: number;
  todayCompleted: number;
  todayPending: number;
  todayScheduled: number;
  todayInProgress: number;
  todayCancelled: number;
  completionRate: number;
}

export interface ClinicFinancialOverview {
  todayExpectedAmount: number;
  todayCollectedAmount: number;
  todayPendingAmount: number;
  plannedExpectedTotal: number;
  actualBilledTotal: number;
  directCollected: number;
  advanceCollected: number;
  billedPendingAmount: number;
  unbilledPendingAmount: number;
  collectionRate: number;
}

export interface ClinicDoctorTodaySummary {
  doctorId: string;
  doctorName: string;
  colorCode?: string | null;
  totalToday: number;
  completed: number;
  pending: number;
  expectedAmount: number;
  collectedAmount: number;
  pendingAmount: number;
}

export interface ClinicTodayQueueItem {
  id: string;
  appointmentNumber: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  type: string;
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  patient: {
    id: string;
    recordNumber: string;
    firstName: string;
    fatherLastName?: string | null;
    motherLastName?: string | null;
    phoneCountryCode?: string | null;
    phoneNumber?: string | null;
  } | null;
  doctor: {
    id: string;
    name: string;
    colorCode?: string | null;
  } | null;
  servicesCount: number;
  incomeRecordId: string | null;
  plannedAmount: number;
  expectedAmount: number;
  collectedAmount: number;
  pendingAmount: number;
}

export interface ClinicDashboardResponse {
  meta: ClinicDashboardMeta;
  patientStats: ClinicPatientStats;
  appointmentStats: ClinicAppointmentStats;
  financialOverview: ClinicFinancialOverview;
  doctorSummary: ClinicDoctorTodaySummary[];
  todayQueue: {
    items: ClinicTodayQueueItem[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    counts: {
      all: number;
      pending: number;
      scheduled: number;
      inProgress: number;
      completed: number;
      cancelled: number;
    };
  };
}

export type ClinicQueueFilterStatus =
  | 'ALL'
  | 'PENDING'
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export const clinicDashboardService = {
  async getDashboard(params?: {
    status?: ClinicQueueFilterStatus;
    page?: number;
    limit?: number;
  }): Promise<ClinicDashboardResponse> {
    const res = await api.get<ClinicDashboardResponse>('/clinic/dashboard', {
      params,
    });
    return res.data;
  },
};
