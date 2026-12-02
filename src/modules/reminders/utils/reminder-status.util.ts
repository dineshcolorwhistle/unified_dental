import {
  ReminderRecurrence,
  ReminderEndType,
  ReminderExecutionStatus,
} from '@prisma/client';
import {
  getDateKeyInTz,
  getTimePartsInTz,
  DEFAULT_TIMEZONE,
} from '../../../shared/common/utils/timezone.util';

export function createUtcDateFromTzParts(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  tz: string = DEFAULT_TIMEZONE,
): Date {
  const approx = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  const parts = getTimePartsInTz(approx, tz);
  const diffMs =
    Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) -
    Date.UTC(year, month - 1, day, hour, minute, 0);
  return new Date(approx.getTime() - diffMs);
}

export function normalizeReminderTime(reminderTime?: string | null): string {
  const raw = (reminderTime || '09:00').trim();
  const [hStr, mStr] = raw.split(':');
  const h = Math.min(23, Math.max(0, parseInt(hStr, 10) || 0));
  const m = Math.min(59, Math.max(0, parseInt(mStr, 10) || 0));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function buildOccurrenceKey(dateKey: string, reminderTime: string): string {
  return `${dateKey}_${normalizeReminderTime(reminderTime)}`;
}

export function computeScheduledUtcForDateKey(
  dateKey: string,
  reminderTime: string,
  tz: string = DEFAULT_TIMEZONE,
): Date {
  const [y, m, d] = dateKey.split('-').map((v) => parseInt(v, 10));
  const norm = normalizeReminderTime(reminderTime);
  const [h, min] = norm.split(':').map((v) => parseInt(v, 10));
  return createUtcDateFromTzParts(y, m, d, h, min, tz);
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map((v) => parseInt(v, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function matchesMonthlyRankDay(date: Date, rank?: string, weekdayName?: string): boolean {
  const weekdayMap: Record<string, number> = {
    SUNDAY: 0,
    MONDAY: 1,
    TUESDAY: 2,
    WEDNESDAY: 3,
    THURSDAY: 4,
    FRIDAY: 5,
    SATURDAY: 6,
  };

  const targetDayOfWeek = weekdayMap[weekdayName?.toUpperCase() || ''] ?? 1;
  if (date.getUTCDay() !== targetDayOfWeek) return false;

  const dayOfMonth = date.getUTCDate();
  const rankUpper = rank?.toUpperCase() || 'FIRST';

  if (rankUpper === 'FIRST') return dayOfMonth <= 7;
  if (rankUpper === 'SECOND') return dayOfMonth > 7 && dayOfMonth <= 14;
  if (rankUpper === 'THIRD') return dayOfMonth > 14 && dayOfMonth <= 21;
  if (rankUpper === 'FOURTH') return dayOfMonth > 21 && dayOfMonth <= 28;
  if (rankUpper === 'LAST') {
    const nextWeek = new Date(date.getTime() + 7 * 24 * 60 * 60 * 1000);
    return nextWeek.getUTCMonth() !== date.getUTCMonth();
  }
  return false;
}

/**
 * Determine whether a reminder matches the recurrence rule on a given YYYY-MM-DD dateKey in tz.
 * Note: Does NOT stop on notification log count so schedule computation stays deterministic.
 */
export function isOccurrenceOnDate(
  reminder: {
    recurrence: ReminderRecurrence | string;
    startDate: Date | string;
    recurrenceConfig?: any;
    endType?: ReminderEndType | string | null;
    endDate?: Date | string | null;
  },
  dateKey: string,
  tz: string = DEFAULT_TIMEZONE,
): boolean {
  const startDateKey = getDateKeyInTz(reminder.startDate, tz);
  if (dateKey < startDateKey) return false;

  if (
    (reminder.endType === ReminderEndType.ON_DATE || reminder.endType === 'ON_DATE') &&
    reminder.endDate
  ) {
    const endDateKey = getDateKeyInTz(reminder.endDate, tz);
    if (dateKey > endDateKey) return false;
  }

  const [y, m, d] = dateKey.split('-').map((v) => parseInt(v, 10));
  const [sy, sm, sd] = startDateKey.split('-').map((v) => parseInt(v, 10));
  const startParts = { year: sy, month: sm, day: sd };
  const targetDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const startObj = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day));
  const targetObj = new Date(Date.UTC(y, m - 1, d));
  const diffDays = Math.round((targetObj.getTime() - startObj.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return false;

  const config = (reminder.recurrenceConfig as any) || {};
  const repeatEvery = Math.max(1, Number(config.repeatEvery) || 1);

  switch (reminder.recurrence) {
    case ReminderRecurrence.ONE_TIME:
    case 'ONE_TIME':
      return dateKey === startDateKey;

    case ReminderRecurrence.DAILY:
    case 'DAILY':
      return diffDays % repeatEvery === 0;

    case ReminderRecurrence.WEEKLY:
    case 'WEEKLY': {
      const diffWeeks = Math.floor(diffDays / 7);
      if (diffWeeks % repeatEvery !== 0) return false;
      const dayOfWeek = targetObj.getUTCDay();
      const repeatOnDays: number[] =
        Array.isArray(config.repeatOnDays) && config.repeatOnDays.length > 0
          ? config.repeatOnDays
          : [startObj.getUTCDay()];
      return repeatOnDays.includes(dayOfWeek);
    }

    case ReminderRecurrence.MONTHLY:
    case 'MONTHLY': {
      const monthDiff = (y - startParts.year) * 12 + (m - startParts.month);
      if (monthDiff < 0 || monthDiff % repeatEvery !== 0) return false;

      if (config.monthlyType === 'ON_THE') {
        return matchesMonthlyRankDay(targetDate, config.monthlyRank, config.monthlyWeekday);
      }
      const targetDay = Number(config.monthlyDay) || startParts.day;
      return d === targetDay;
    }

    case ReminderRecurrence.YEARLY:
    case 'YEARLY': {
      const yearDiff = y - startParts.year;
      if (yearDiff < 0 || yearDiff % repeatEvery !== 0) return false;
      return m === startParts.month && d === startParts.day;
    }

    default:
      return false;
  }
}

export interface GeneratedOccurrencePoint {
  dateKey: string;
  occurrenceKey: string;
  scheduledAtUtc: Date;
}

/**
 * Generates deterministic occurrence schedule points from startDate up to maxDaysPastStart (or end boundary).
 */
export function generateSchedulePoints(
  reminder: {
    recurrence: ReminderRecurrence | string;
    startDate: Date | string;
    reminderTime: string;
    recurrenceConfig?: any;
    endType?: ReminderEndType | string | null;
    endDate?: Date | string | null;
    endOccurrences?: number | null;
  },
  tz: string = DEFAULT_TIMEZONE,
  horizonEndDateKey?: string,
  maxOccurrencesCap = 365,
): { points: GeneratedOccurrencePoint[]; reachedSeriesEnd: boolean } {
  const startDateKey = getDateKeyInTz(reminder.startDate, tz);
  const normTime = normalizeReminderTime(reminder.reminderTime);

  if (reminder.recurrence === ReminderRecurrence.ONE_TIME || reminder.recurrence === 'ONE_TIME') {
    return {
      points: [
        {
          dateKey: startDateKey,
          occurrenceKey: buildOccurrenceKey(startDateKey, normTime),
          scheduledAtUtc: computeScheduledUtcForDateKey(startDateKey, normTime, tz),
        },
      ],
      reachedSeriesEnd: true,
    };
  }

  const maxTargetCount =
    (reminder.endType === ReminderEndType.AFTER_OCCURRENCES ||
      reminder.endType === 'AFTER_OCCURRENCES') &&
    typeof reminder.endOccurrences === 'number' &&
    reminder.endOccurrences > 0
      ? Math.min(reminder.endOccurrences, maxOccurrencesCap)
      : maxOccurrencesCap;

  const endDateKey =
    (reminder.endType === ReminderEndType.ON_DATE || reminder.endType === 'ON_DATE') &&
    reminder.endDate
      ? getDateKeyInTz(reminder.endDate, tz)
      : null;

  const effectiveLimitKey =
    endDateKey && horizonEndDateKey
      ? endDateKey < horizonEndDateKey
        ? endDateKey
        : horizonEndDateKey
      : endDateKey || horizonEndDateKey || addDaysToDateKey(startDateKey, 1095);

  const points: GeneratedOccurrencePoint[] = [];
  let cursorKey = startDateKey;
  let safetyDays = 0;
  const maxDaysScan = 1100; // ~3 years

  while (cursorKey <= effectiveLimitKey && safetyDays <= maxDaysScan) {
    if (isOccurrenceOnDate(reminder, cursorKey, tz)) {
      points.push({
        dateKey: cursorKey,
        occurrenceKey: buildOccurrenceKey(cursorKey, normTime),
        scheduledAtUtc: computeScheduledUtcForDateKey(cursorKey, normTime, tz),
      });
      if (points.length >= maxTargetCount) {
        return {
          points,
          reachedSeriesEnd:
            (reminder.endType === ReminderEndType.AFTER_OCCURRENCES ||
              reminder.endType === 'AFTER_OCCURRENCES') &&
            typeof reminder.endOccurrences === 'number' &&
            points.length >= reminder.endOccurrences,
        };
      }
    }
    cursorKey = addDaysToDateKey(cursorKey, 1);
    safetyDays++;
  }

  const reachedDateEnd = Boolean(endDateKey && effectiveLimitKey >= endDateKey);
  return { points, reachedSeriesEnd: reachedDateEnd };
}

export interface ComputedReminderStatusResult {
  computedStatus: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  isOverdue: boolean;
  overdueMinutes: number;
  overdueCount: number;
  completedCount: number;
  nextOccurrenceKey?: string | null;
  nextScheduledAtUtc?: Date | null;
  activeOccurrenceKey?: string | null;
  sentCount: number;
  canCancel: boolean;
  isStarted: boolean;
  scheduledAtUtc?: Date;
  targetOccurrences?: number | null;
}

/**
 * Evaluates execution status, overdue state, and next actionable occurrence without
 * ever auto-completing uncompleted reminders when scheduled time passes.
 */
export function computeReminderStatus(
  reminder: {
    isActive: boolean;
    status?: ReminderExecutionStatus | string | null;
    recurrence: ReminderRecurrence | string;
    startDate: Date | string;
    reminderTime: string;
    recurrenceConfig?: any;
    endType?: ReminderEndType | string | null;
    endDate?: Date | string | null;
    endOccurrences?: number | null;
    completedAt?: Date | string | null;
    _count?: { notificationLogs: number };
    notificationLogs?: Array<any>;
    occurrences?: Array<{
      occurrenceKey: string;
      scheduledAt: Date | string;
      status: ReminderExecutionStatus | string;
      completedAt?: Date | string | null;
      startedAt?: Date | string | null;
    }>;
  },
  tz: string = DEFAULT_TIMEZONE,
  now: Date = new Date(),
): ComputedReminderStatusResult {
  const sentCount =
    reminder.notificationLogs !== undefined
      ? reminder.notificationLogs.length
      : reminder._count?.notificationLogs ?? 0;

  const occMap = new Map<string, { status: string; scheduledAt: Date }>();
  for (const occ of reminder.occurrences || []) {
    occMap.set(occ.occurrenceKey, {
      status: String(occ.status),
      scheduledAt: new Date(occ.scheduledAt),
    });
  }

  // 1. Manually cancelled / deactivated
  if (!reminder.isActive || reminder.status === ReminderExecutionStatus.CANCELLED || reminder.status === 'CANCELLED') {
    return {
      computedStatus: 'CANCELLED',
      isOverdue: false,
      overdueMinutes: 0,
      overdueCount: 0,
      completedCount: Array.from(occMap.values()).filter((o) => o.status === 'COMPLETED').length,
      sentCount,
      canCancel: false,
      isStarted: sentCount > 0,
      targetOccurrences: reminder.endOccurrences || null,
    };
  }

  const startDateKey = getDateKeyInTz(reminder.startDate, tz);
  const normTime = normalizeReminderTime(reminder.reminderTime);

  // 2. ONE_TIME Reminder — remains PENDING / IN_PROGRESS until explicitly COMPLETED
  if (reminder.recurrence === ReminderRecurrence.ONE_TIME || reminder.recurrence === 'ONE_TIME') {
    const occKey = buildOccurrenceKey(startDateKey, normTime);
    const scheduledAtUtc = computeScheduledUtcForDateKey(startDateKey, normTime, tz);
    const persistedOcc = occMap.get(occKey);
    const effectiveState = persistedOcc?.status || String(reminder.status || 'PENDING');

    if (effectiveState === 'COMPLETED') {
      return {
        computedStatus: 'COMPLETED',
        isOverdue: false,
        overdueMinutes: 0,
        overdueCount: 0,
        completedCount: 1,
        activeOccurrenceKey: occKey,
        nextOccurrenceKey: null,
        nextScheduledAtUtc: scheduledAtUtc,
        sentCount,
        canCancel: false,
        isStarted: true,
        scheduledAtUtc,
        targetOccurrences: 1,
      };
    }

    const isInProgress = effectiveState === 'IN_PROGRESS';
    const isOverdue = now.getTime() > scheduledAtUtc.getTime();
    const overdueMinutes = isOverdue
      ? Math.max(1, Math.floor((now.getTime() - scheduledAtUtc.getTime()) / 60000))
      : 0;

    return {
      computedStatus: isInProgress ? 'IN_PROGRESS' : 'PENDING',
      isOverdue,
      overdueMinutes,
      overdueCount: isOverdue ? 1 : 0,
      completedCount: 0,
      activeOccurrenceKey: occKey,
      nextOccurrenceKey: occKey,
      nextScheduledAtUtc: scheduledAtUtc,
      sentCount,
      canCancel: true,
      isStarted: isInProgress || sentCount > 0 || isOverdue,
      scheduledAtUtc,
      targetOccurrences: 1,
    };
  }

  // 3. RECURRING Reminder — evaluate occurrences up to +180 days ahead for next/overdue precision
  const todayKey = getDateKeyInTz(now, tz);
  const futureHorizonKey = addDaysToDateKey(todayKey, 366);
  const { points, reachedSeriesEnd } = generateSchedulePoints(reminder, tz, futureHorizonKey, 365);

  let completedCount = 0;
  let inProgressCount = 0;
  let overdueCount = 0;
  let earliestOverdueDate: Date | null = null;
  let earliestOverdueKey: string | null = null;
  let activeInProgressKey: string | null = null;
  let nextUpcomingPoint: GeneratedOccurrencePoint | null = null;

  for (const pt of points) {
    const persisted = occMap.get(pt.occurrenceKey);
    const state = persisted?.status || 'PENDING';

    if (state === 'COMPLETED') {
      completedCount++;
      continue;
    }
    if (state === 'CANCELLED') {
      continue;
    }

    if (state === 'IN_PROGRESS') {
      inProgressCount++;
      if (!activeInProgressKey) {
        activeInProgressKey = pt.occurrenceKey;
      }
    }

    if (pt.scheduledAtUtc.getTime() < now.getTime()) {
      overdueCount++;
      if (!earliestOverdueDate) {
        earliestOverdueDate = pt.scheduledAtUtc;
        earliestOverdueKey = pt.occurrenceKey;
      }
    } else if (!nextUpcomingPoint) {
      nextUpcomingPoint = pt;
    }
  }

  // Also include any persisted completed occurrences outside scan horizon
  if (completedCount === 0) {
    completedCount = Array.from(occMap.values()).filter((o) => o.status === 'COMPLETED').length;
  }

  const allPlannedCompleted =
    reachedSeriesEnd &&
    points.length > 0 &&
    points.every((pt) => {
      const s = occMap.get(pt.occurrenceKey)?.status;
      return s === 'COMPLETED' || s === 'CANCELLED';
    }) &&
    overdueCount === 0 &&
    !nextUpcomingPoint;

  if (allPlannedCompleted || reminder.status === ReminderExecutionStatus.COMPLETED || reminder.status === 'COMPLETED') {
    return {
      computedStatus: 'COMPLETED',
      isOverdue: false,
      overdueMinutes: 0,
      overdueCount: 0,
      completedCount,
      activeOccurrenceKey: null,
      nextOccurrenceKey: null,
      nextScheduledAtUtc: null,
      sentCount,
      canCancel: false,
      isStarted: true,
      targetOccurrences: reminder.endOccurrences || null,
    };
  }

  const isOverdue = overdueCount > 0;
  const overdueMinutes = earliestOverdueDate
    ? Math.max(1, Math.floor((now.getTime() - earliestOverdueDate.getTime()) / 60000))
    : 0;

  return {
    computedStatus: inProgressCount > 0 ? 'IN_PROGRESS' : 'PENDING',
    isOverdue,
    overdueMinutes,
    overdueCount,
    completedCount,
    activeOccurrenceKey:
      activeInProgressKey || earliestOverdueKey || nextUpcomingPoint?.occurrenceKey || null,
    nextOccurrenceKey: nextUpcomingPoint?.occurrenceKey || earliestOverdueKey || null,
    nextScheduledAtUtc: nextUpcomingPoint?.scheduledAtUtc || earliestOverdueDate || null,
    scheduledAtUtc: nextUpcomingPoint?.scheduledAtUtc || earliestOverdueDate || undefined,
    sentCount,
    canCancel: true,
    isStarted: inProgressCount > 0 || sentCount > 0 || completedCount > 0 || isOverdue,
    targetOccurrences: reminder.endOccurrences || null,
  };
}
