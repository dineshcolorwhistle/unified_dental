import api from './api';

export type ReminderExecutionStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface ReminderAssigneeRecord {
  id: string;
  userId?: string | null;
  doctorId?: string | null;
  name: string;
  email?: string | null;
  profession: string;
  doctor?: {
    id: string;
    name: string;
    phone?: string | null;
    clinicName?: string | null;
    type: 'LOCAL' | 'INTEGRATED';
    moduleKey?: string;
  } | null;
}

export interface ReminderOccurrenceCompletionRecord {
  id: string;
  occurrenceId: string;
  assigneeId: string;
  completedById?: string | null;
  completedAt: string;
  completionNote?: string | null;
  completedLate?: boolean;
  isProxy?: boolean;
  assignee?: {
    id: string;
    userId?: string | null;
    doctorId?: string | null;
    name: string;
    profession: string;
  } | null;
  completedBy?: {
    id: string;
    name: string;
    email?: string | null;
  } | null;
}

export interface ReminderAuditLogRecord {
  id: string;
  action: string;
  userId?: string | null;
  user?: {
    id: string;
    name: string;
    email?: string | null;
  } | null;
  oldValues?: any;
  newValues?: any;
  createdAt: string;
}

export interface ReminderOccurrenceRecord {
  id: string;
  reminderId: string;
  occurrenceKey: string;
  scheduledAt: string;
  status: ReminderExecutionStatus;
  effectiveStatus?: ReminderExecutionStatus;
  startedAt?: string | null;
  startedById?: string | null;
  startedBy?: { id: string; name: string } | null;
  completedAt?: string | null;
  completedById?: string | null;
  completedBy?: { id: string; name: string } | null;
  proxyForAssigneeId?: string | null;
  proxyForAssignee?: { id: string; name: string; profession: string } | null;
  completionNote?: string | null;
  completedLate?: boolean;
  notified2hAt?: string | null;
  overdueNotifiedAt?: string | null;
  completions?: ReminderOccurrenceCompletionRecord[];
}

export interface ReminderNotificationLogRecord {
  id: string;
  occurrenceKey: string;
  alertType?: 'ASSIGNED' | 'PRE_2H' | 'OVERDUE';
  scheduledAt: string;
  notifiedAt: string;
  recipientCount: number;
  status: string;
}

export interface ReminderItem {
  id: string;
  title: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  category?: string;
  description?: string;
  recurrence: 'ONE_TIME' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  startDate: string;
  reminderTime: string;
  recurrenceConfig?: {
    repeatEvery?: number;
    repeatOnDays?: number[];
    monthlyType?: 'ON_DAY' | 'ON_THE';
    monthlyDay?: number;
    monthlyRank?: 'FIRST' | 'SECOND' | 'THIRD' | 'FOURTH' | 'LAST';
    monthlyWeekday?: string;
  };
  endType?: 'ON_DATE' | 'AFTER_OCCURRENCES' | 'NEVER';
  endDate?: string;
  endOccurrences?: number;
  branchId?: string;
  moduleKey?: string;
  status?: ReminderExecutionStatus;
  isActive?: boolean;
  computedStatus?: ReminderExecutionStatus;
  isOverdue?: boolean;
  overdueMinutes?: number;
  overdueCount?: number;
  completedCount?: number;
  activeOccurrenceKey?: string | null;
  nextOccurrenceKey?: string | null;
  nextScheduledAtUtc?: string | null;
  sentCount?: number;
  canCancel?: boolean;
  isStarted?: boolean;
  targetOccurrences?: number | null;
  scheduledAtUtc?: string;
  completedAt?: string | null;
  completedBy?: { id: string; name: string; email?: string } | null;
  completionNote?: string | null;
  creator?: { id: string; name: string; email?: string } | null;
  createdBy?: string | null;
  createdAt?: string;
  branch?: { id: string; name: string; code?: string | null } | null;
  occurrences?: ReminderOccurrenceRecord[];
  notificationLogs?: ReminderNotificationLogRecord[];
  auditHistory?: ReminderAuditLogRecord[];
  assignees: ReminderAssigneeRecord[];
  // Current user actionability metadata
  myAssigneeId?: string | null;
  myActiveOccurrenceKey?: string | null;
  myNextScheduledAtUtc?: string | null;
  myPendingActionable?: boolean;
  myCompletedCount?: number;
  myOverdueCount?: number;
  myOverdueMinutes?: number;
  myDueTodayCount?: number;
  myActiveStatus?: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'WAITING_OTHERS' | 'CANCELLED';
}

export interface AssignedOccurrenceItem {
  id: string;
  reminderId: string;
  occurrenceKey: string;
  occurrenceDateKey: string;
  title: string;
  description?: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  recurrence: 'ONE_TIME' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  reminderTime: string;
  scheduledAtUtc: string;
  startDate: string;
  moduleKey?: string;
  branch?: { id: string; name: string; code?: string | null } | null;
  isActive?: boolean;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'WAITING_OTHERS' | 'CANCELLED';
  overallStatus: ReminderExecutionStatus;
  isOverdue: boolean;
  overdueMinutes: number;
  myCompleted: boolean;
  myCompletedAt?: string | null;
  isDueToday: boolean;
  canComplete: boolean;
}

export interface ReminderSummaryResponse {
  pendingCount: number;
  inProgressCount: number;
  overdueCount: number;
  dueTodayCount: number;
  totalActionable: number;
  items: AssignedOccurrenceItem[];
  proxyPendingCount: number;
  proxyOverdueCount: number;
  proxyItems: ReminderItem[];
}

export interface UpdateReminderStatusPayload {
  status: 'PENDING' | 'COMPLETED';
  occurrenceKey?: string;
  completionNote?: string;
  proxyForAssigneeId?: string;
}

export const reminderService = {
  async list(params: Record<string, any>) {
    const res = await api.get('/reminders', { params });
    return res;
  },

  async getById(id: string): Promise<ReminderItem> {
    const res = await api.get(`/reminders/${id}`);
    return res.data;
  },

  async getMySummary(moduleKey?: string): Promise<ReminderSummaryResponse> {
    const res = await api.get('/reminders/my-summary', {
      params: moduleKey ? { moduleKey } : undefined,
    });
    return res.data;
  },

  async updateStatus(id: string, payload: UpdateReminderStatusPayload): Promise<ReminderItem> {
    const res = await api.patch(`/reminders/${id}/status`, payload);
    return res.data;
  },

  async cancel(id: string): Promise<ReminderItem> {
    const res = await api.patch(`/reminders/${id}/cancel`);
    return res.data;
  },

  async remove(id: string) {
    const res = await api.delete(`/reminders/${id}`);
    return res.data;
  },
};
