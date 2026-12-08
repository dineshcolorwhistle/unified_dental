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

export interface OccurrenceLike {
  occurrenceKey: string;
  scheduledAt: Date | string;
  status: ReminderExecutionStatus | string;
  completedAt?: Date | string | null;
  startedAt?: Date | string | null;
  notified2hAt?: Date | string | null;
  overdueNotifiedAt?: Date | string | null;
  completions?: Array<{
    assigneeId: string;
    completedById?: string | null;
    completedAt?: Date | string | null;
  }>;
}

export interface AssigneeLike {
  id: string;
  userId?: string | null;
  doctorId?: string | null;
}

/**
 * Resolves the authoritative execution status of a single occurrence given:
 * - Current assignees (N assignees)
 * - Per-assignee completion rows for this occurrence
 * - Whether scheduled time has been reached (now >= scheduledAtUtc)
 *
 * Rules:
 * - If cancelled -> CANCELLED
 * - If all assignees completed (or legacy COMPLETED row with 0 per-assignee completion rows) -> COMPLETED
 * - If >= 1 assignee completed (but < all) OR now >= scheduledAtUtc OR persisted IN_PROGRESS -> IN_PROGRESS
 * - Otherwise -> PENDING
 */
export function resolveOccurrenceEffectiveStatus(
  occ: OccurrenceLike | undefined,
  scheduledAtUtc: Date,
  assignees: AssigneeLike[] | undefined,
  now: Date = new Date(),
  isSeriesCancelled = false,
): 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' {
  if (isSeriesCancelled || occ?.status === ReminderExecutionStatus.CANCELLED || occ?.status === 'CANCELLED') {
    return 'CANCELLED';
  }

  const currentAssigneeIds = new Set((assignees || []).map((a) => a.id));
  const totalAssignees = currentAssigneeIds.size;
  const occCompletions = occ?.completions || [];
  const completedAssigneeIds = new Set(
    occCompletions
      .filter((c) => currentAssigneeIds.has(c.assigneeId))
      .map((c) => c.assigneeId),
  );

  // Completed when ALL assigned users complete, or legacy single-user COMPLETED row with no per-assignee records
  if (
    (totalAssignees > 0 && completedAssigneeIds.size >= totalAssignees) ||
    ((occ?.status === ReminderExecutionStatus.COMPLETED || occ?.status === 'COMPLETED') &&
      occCompletions.length === 0)
  ) {
    return 'COMPLETED';
  }

  // Partial completion OR scheduled time reached -> IN_PROGRESS
  if (
    completedAssigneeIds.size > 0 ||
    now.getTime() >= scheduledAtUtc.getTime() ||
    occ?.status === ReminderExecutionStatus.IN_PROGRESS ||
    occ?.status === 'IN_PROGRESS'
  ) {
    return 'IN_PROGRESS';
  }

  return 'PENDING';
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
  // Actor-specific summary fields when actorId is supplied
  myAssigneeId?: string | null;
  myActiveOccurrenceKey?: string | null;
  myNextScheduledAtUtc?: Date | null;
  myPendingActionable?: boolean;
  myCompletedCount?: number;
  myOverdueCount?: number;
  myOverdueMinutes?: number;
  myDueTodayCount?: number;
  myActiveStatus?: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'WAITING_OTHERS' | 'CANCELLED';
}

/**
 * Evaluates execution status, multi-assignee per-occurrence completion, overdue state,
 * automatic transition to IN_PROGRESS at scheduled time, and actor-specific actionability.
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
    assignees?: AssigneeLike[];
    occurrences?: OccurrenceLike[];
  },
  tz: string = DEFAULT_TIMEZONE,
  now: Date = new Date(),
  actorId?: string,
): ComputedReminderStatusResult {
  const sentCount =
    reminder.notificationLogs !== undefined
      ? reminder.notificationLogs.length
      : reminder._count?.notificationLogs ?? 0;

  const occMap = new Map<string, OccurrenceLike>();
  for (const occ of reminder.occurrences || []) {
    occMap.set(occ.occurrenceKey, occ);
  }

  const assignees = reminder.assignees || [];
  const actorAssignee = actorId ? assignees.find((a) => a.userId === actorId) : undefined;

  const didActorCompleteOcc = (occ: OccurrenceLike | undefined, effectiveState: string): boolean => {
    if (effectiveState === 'COMPLETED') return true;
    if (!actorAssignee || !occ) return false;
    return (occ.completions || []).some((c) => c.assigneeId === actorAssignee.id);
  };

  // 1. Manually cancelled / deactivated
  if (!reminder.isActive || reminder.status === ReminderExecutionStatus.CANCELLED || reminder.status === 'CANCELLED') {
    return {
      computedStatus: 'CANCELLED',
      isOverdue: false,
      overdueMinutes: 0,
      overdueCount: 0,
      completedCount: Array.from(occMap.values()).filter(
        (o) => resolveOccurrenceEffectiveStatus(o, new Date(o.scheduledAt), assignees, now, false) === 'COMPLETED',
      ).length,
      sentCount,
      canCancel: false,
      isStarted: sentCount > 0,
      targetOccurrences: reminder.endOccurrences || null,
      myAssigneeId: actorAssignee?.id || null,
      myActiveOccurrenceKey: null,
      myNextScheduledAtUtc: null,
      myPendingActionable: false,
      myCompletedCount: 0,
      myOverdueCount: 0,
      myOverdueMinutes: 0,
      myDueTodayCount: 0,
      myActiveStatus: 'CANCELLED',
    };
  }

  const startDateKey = getDateKeyInTz(reminder.startDate, tz);
  const normTime = normalizeReminderTime(reminder.reminderTime);
  const todayKey = getDateKeyInTz(now, tz);

  // 2. ONE_TIME Reminder
  if (reminder.recurrence === ReminderRecurrence.ONE_TIME || reminder.recurrence === 'ONE_TIME') {
    const occKey = buildOccurrenceKey(startDateKey, normTime);
    const scheduledAtUtc = computeScheduledUtcForDateKey(startDateKey, normTime, tz);
    const persistedOcc = occMap.get(occKey);
    let effectiveState = resolveOccurrenceEffectiveStatus(
      persistedOcc,
      scheduledAtUtc,
      assignees,
      now,
      false,
    );

    if (!persistedOcc && (reminder.status === ReminderExecutionStatus.COMPLETED || reminder.status === 'COMPLETED')) {
      effectiveState = 'COMPLETED';
    }

    const actorDone = didActorCompleteOcc(persistedOcc, effectiveState);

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
        myAssigneeId: actorAssignee?.id || null,
        myActiveOccurrenceKey: null,
        myNextScheduledAtUtc: scheduledAtUtc,
        myPendingActionable: false,
        myCompletedCount: actorAssignee ? 1 : 0,
        myOverdueCount: 0,
        myOverdueMinutes: 0,
        myDueTodayCount: 0,
        myActiveStatus: 'COMPLETED',
      };
    }

    const isOverdue = now.getTime() > scheduledAtUtc.getTime();
    const overdueMinutes = isOverdue
      ? Math.max(1, Math.floor((now.getTime() - scheduledAtUtc.getTime()) / 60000))
      : 0;

    const myPendingActionable = Boolean(actorAssignee && !actorDone);
    const myOverdue = myPendingActionable && isOverdue;
    const myDueToday = myPendingActionable && startDateKey === todayKey;

    return {
      computedStatus: effectiveState === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'PENDING',
      isOverdue,
      overdueMinutes,
      overdueCount: isOverdue ? 1 : 0,
      completedCount: 0,
      activeOccurrenceKey: occKey,
      nextOccurrenceKey: occKey,
      nextScheduledAtUtc: scheduledAtUtc,
      sentCount,
      canCancel: !isOverdue && now.getTime() < scheduledAtUtc.getTime(),
      isStarted: effectiveState === 'IN_PROGRESS' || sentCount > 0 || isOverdue,
      scheduledAtUtc,
      targetOccurrences: 1,
      myAssigneeId: actorAssignee?.id || null,
      myActiveOccurrenceKey: myPendingActionable ? occKey : null,
      myNextScheduledAtUtc: scheduledAtUtc,
      myPendingActionable,
      myCompletedCount: actorDone ? 1 : 0,
      myOverdueCount: myOverdue ? 1 : 0,
      myOverdueMinutes: myOverdue ? overdueMinutes : 0,
      myDueTodayCount: myDueToday ? 1 : 0,
      myActiveStatus: actorDone
        ? 'WAITING_OTHERS'
        : effectiveState === 'IN_PROGRESS'
        ? 'IN_PROGRESS'
        : 'PENDING',
    };
  }

  // 3. RECURRING Reminder — evaluate occurrences up to +366 days ahead
  const futureHorizonKey = addDaysToDateKey(todayKey, 366);
  const { points, reachedSeriesEnd } = generateSchedulePoints(reminder, tz, futureHorizonKey, 365);

  let completedCount = 0;
  let inProgressCount = 0;
  let overdueCount = 0;
  let earliestOverdueDate: Date | null = null;
  let earliestOverdueKey: string | null = null;
  let activeInProgressKey: string | null = null;
  let nextUpcomingPoint: GeneratedOccurrencePoint | null = null;

  // Actor-specific trackers
  let myCompletedCount = 0;
  let myOverdueCount = 0;
  let myDueTodayCount = 0;
  let myEarliestOverdueDate: Date | null = null;
  let myEarliestInProgressPoint: GeneratedOccurrencePoint | null = null;
  let myFirstUncompletedPoint: GeneratedOccurrencePoint | null = null;
  let myFirstUncompletedState: 'PENDING' | 'IN_PROGRESS' = 'PENDING';

  for (const pt of points) {
    const persisted = occMap.get(pt.occurrenceKey);
    const state = resolveOccurrenceEffectiveStatus(persisted, pt.scheduledAtUtc, assignees, now, false);

    const actorDone = didActorCompleteOcc(persisted, state);
    if (actorAssignee && actorDone) {
      myCompletedCount++;
    }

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

    if (actorAssignee && !actorDone) {
      if (!myFirstUncompletedPoint) {
        myFirstUncompletedPoint = pt;
        myFirstUncompletedState = state === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'PENDING';
      }
      if (state === 'IN_PROGRESS' && !myEarliestInProgressPoint) {
        myEarliestInProgressPoint = pt;
      }
      if (pt.scheduledAtUtc.getTime() < now.getTime()) {
        myOverdueCount++;
        if (!myEarliestOverdueDate) {
          myEarliestOverdueDate = pt.scheduledAtUtc;
        }
      } else if (pt.dateKey === todayKey) {
        myDueTodayCount++;
      }
    }
  }

  if (completedCount === 0) {
    completedCount = Array.from(occMap.values()).filter(
      (o) => resolveOccurrenceEffectiveStatus(o, new Date(o.scheduledAt), assignees, now, false) === 'COMPLETED',
    ).length;
  }

  const allPlannedCompleted =
    reachedSeriesEnd &&
    points.length > 0 &&
    points.every((pt) => {
      const s = resolveOccurrenceEffectiveStatus(occMap.get(pt.occurrenceKey), pt.scheduledAtUtc, assignees, now, false);
      return s === 'COMPLETED' || s === 'CANCELLED';
    }) &&
    overdueCount === 0 &&
    !nextUpcomingPoint;

  if (allPlannedCompleted) {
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
      myAssigneeId: actorAssignee?.id || null,
      myActiveOccurrenceKey: null,
      myNextScheduledAtUtc: null,
      myPendingActionable: false,
      myCompletedCount: actorAssignee ? myCompletedCount : 0,
      myOverdueCount: 0,
      myOverdueMinutes: 0,
      myDueTodayCount: 0,
      myActiveStatus: 'COMPLETED',
    };
  }

  const isOverdue = overdueCount > 0;
  const overdueMinutes = earliestOverdueDate
    ? Math.max(1, Math.floor((now.getTime() - earliestOverdueDate.getTime()) / 60000))
    : 0;

  const myOverdueMinutes = myEarliestOverdueDate
    ? Math.max(1, Math.floor((now.getTime() - myEarliestOverdueDate.getTime()) / 60000))
    : 0;

  const myTargetPoint = myEarliestInProgressPoint || myFirstUncompletedPoint;
  const myPendingActionable = Boolean(actorAssignee && myTargetPoint);

  // Check if the overall active occurrence (activeInProgressKey || earliestOverdueKey) was completed by this user while waiting for others
  const overallCurrentKey = activeInProgressKey || earliestOverdueKey || nextUpcomingPoint?.occurrenceKey || null;
  const overallCurrentOcc = overallCurrentKey ? occMap.get(overallCurrentKey) : undefined;
  const overallCurrentPoint = overallCurrentKey ? points.find((p) => p.occurrenceKey === overallCurrentKey) : undefined;
  const overallCurrentState = overallCurrentPoint
    ? resolveOccurrenceEffectiveStatus(overallCurrentOcc, overallCurrentPoint.scheduledAtUtc, assignees, now, false)
    : 'PENDING';
  const completedCurrentWaitingOthers = Boolean(
    actorAssignee &&
      overallCurrentOcc &&
      overallCurrentState === 'IN_PROGRESS' &&
      didActorCompleteOcc(overallCurrentOcc, overallCurrentState),
  );

  const myActiveStatus: ComputedReminderStatusResult['myActiveStatus'] = completedCurrentWaitingOthers
    ? 'WAITING_OTHERS'
    : myPendingActionable
    ? myFirstUncompletedState
    : actorAssignee
    ? 'COMPLETED'
    : inProgressCount > 0
    ? 'IN_PROGRESS'
    : 'PENDING';

  return {
    computedStatus: inProgressCount > 0 ? 'IN_PROGRESS' : 'PENDING',
    isOverdue,
    overdueMinutes,
    overdueCount,
    completedCount,
    activeOccurrenceKey: overallCurrentKey,
    nextOccurrenceKey: nextUpcomingPoint?.occurrenceKey || earliestOverdueKey || null,
    nextScheduledAtUtc: nextUpcomingPoint?.scheduledAtUtc || earliestOverdueDate || null,
    scheduledAtUtc: nextUpcomingPoint?.scheduledAtUtc || earliestOverdueDate || undefined,
    sentCount,
    canCancel: !isOverdue && points.length > 0,
    isStarted: inProgressCount > 0 || sentCount > 0 || completedCount > 0 || isOverdue,
    targetOccurrences: reminder.endOccurrences || null,
    myAssigneeId: actorAssignee?.id || null,
    myActiveOccurrenceKey: myTargetPoint?.occurrenceKey || null,
    myNextScheduledAtUtc: myTargetPoint?.scheduledAtUtc || null,
    myPendingActionable,
    myCompletedCount: actorAssignee ? myCompletedCount : 0,
    myOverdueCount,
    myOverdueMinutes,
    myDueTodayCount,
    myActiveStatus,
  };
}

export interface AssigneeOccurrenceItem {
  id: string;
  reminderId: string;
  occurrenceKey: string;
  occurrenceDateKey: string;
  title: string;
  description: string | null;
  priority: string;
  recurrence: string;
  reminderTime: string;
  scheduledAtUtc: Date;
  startDate: Date | string;
  moduleKey: string;
  branch?: { id: string; name: string; code?: string | null } | null;
  isActive: boolean;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'WAITING_OTHERS' | 'CANCELLED';
  overallStatus: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  isOverdue: boolean;
  overdueMinutes: number;
  myCompleted: boolean;
  myCompletedAt: Date | string | null;
  isDueToday: boolean;
  canComplete: boolean;
}

/**
 * Expands a single reminder into individual per-occurrence task records
 * from the perspective of a specific assigned user (`actorId`).
 * Only occurrences whose respective notification has been sent (`PRE_2H` or `OVERDUE`)
 * or that the assignee has already completed are returned.
 */
export function buildAssigneeOccurrences(
  reminder: {
    id: string;
    title: string;
    description?: string | null;
    priority: string;
    moduleKey: string;
    branch?: { id: string; name: string; code?: string | null } | null;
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
    assignees?: AssigneeLike[];
    occurrences?: OccurrenceLike[];
    notificationLogs?: Array<{ occurrenceKey: string; alertType?: string | null }>;
  },
  tz: string = DEFAULT_TIMEZONE,
  now: Date = new Date(),
  actorId?: string,
): AssigneeOccurrenceItem[] {
  const assignees = reminder.assignees || [];
  const actorAssignee = actorId ? assignees.find((a) => a.userId === actorId) : undefined;
  const normTime = normalizeReminderTime(reminder.reminderTime);
  const todayKey = getDateKeyInTz(now, tz);
  const isSeriesCancelled =
    !reminder.isActive ||
    reminder.status === ReminderExecutionStatus.CANCELLED ||
    reminder.status === 'CANCELLED';

  const occMap = new Map<string, OccurrenceLike>();
  for (const occ of reminder.occurrences || []) {
    occMap.set(occ.occurrenceKey, occ);
  }

  const notifiedLogKeys = new Set<string>(
    (reminder.notificationLogs || [])
      .filter((log) => !log.alertType || log.alertType === 'PRE_2H' || log.alertType === 'OVERDUE')
      .map((log) => log.occurrenceKey),
  );

  let selectedPoints: GeneratedOccurrencePoint[] = [];

  if (reminder.recurrence === ReminderRecurrence.ONE_TIME || reminder.recurrence === 'ONE_TIME') {
    const startDateKey = getDateKeyInTz(reminder.startDate, tz);
    selectedPoints = [
      {
        dateKey: startDateKey,
        occurrenceKey: buildOccurrenceKey(startDateKey, normTime),
        scheduledAtUtc: computeScheduledUtcForDateKey(startDateKey, normTime, tz),
      },
    ];
  } else if (
    (reminder.endType === ReminderEndType.AFTER_OCCURRENCES ||
      reminder.endType === 'AFTER_OCCURRENCES') &&
    typeof reminder.endOccurrences === 'number' &&
    reminder.endOccurrences > 0
  ) {
    selectedPoints = generateSchedulePoints(
      reminder,
      tz,
      undefined,
      Math.min(reminder.endOccurrences, 365),
    ).points;
  } else if (
    (reminder.endType === ReminderEndType.ON_DATE || reminder.endType === 'ON_DATE') &&
    reminder.endDate
  ) {
    selectedPoints = generateSchedulePoints(reminder, tz, undefined, 365).points;
  } else {
    // NEVER-ending series: show past/today occurrences + a rolling 12-occurrence upcoming window
    const { points } = generateSchedulePoints(reminder, tz, addDaysToDateKey(todayKey, 1095), 365);
    const pastOrToday = points.filter((p) => p.dateKey <= todayKey);
    const future = points.filter((p) => p.dateKey > todayKey);
    const todayCount = pastOrToday.filter((p) => p.dateKey === todayKey).length;
    const futureWindow = Math.max(0, 12 - todayCount);

    let trimmedPastOrToday = pastOrToday;
    if (pastOrToday.length > 30) {
      const completedPast: GeneratedOccurrencePoint[] = [];
      const actionableOrToday: GeneratedOccurrencePoint[] = [];
      for (const pt of pastOrToday) {
        const persisted = occMap.get(pt.occurrenceKey);
        const eff = resolveOccurrenceEffectiveStatus(
          persisted,
          pt.scheduledAtUtc,
          assignees,
          now,
          isSeriesCancelled,
        );
        const actorDone =
          eff === 'COMPLETED' ||
          Boolean(
            actorAssignee &&
              (persisted?.completions || []).some((c) => c.assigneeId === actorAssignee.id),
          );
        if (pt.dateKey === todayKey || !actorDone) {
          actionableOrToday.push(pt);
        } else {
          completedPast.push(pt);
        }
      }
      const recentCompleted = completedPast.slice(-30);
      const allowedKeys = new Set([
        ...recentCompleted.map((p) => p.occurrenceKey),
        ...actionableOrToday.map((p) => p.occurrenceKey),
      ]);
      trimmedPastOrToday = pastOrToday.filter((p) => allowedKeys.has(p.occurrenceKey));
    }

    selectedPoints = [...trimmedPastOrToday, ...future.slice(0, futureWindow)];
  }

  // Include any persisted notified or completed occurrences not covered above (e.g. post-edit history)
  const pointKeySet = new Set(selectedPoints.map((p) => p.occurrenceKey));
  for (const persisted of reminder.occurrences || []) {
    if (pointKeySet.has(persisted.occurrenceKey)) continue;
    const wasNotified = Boolean(
      persisted.notified2hAt ||
        persisted.overdueNotifiedAt ||
        notifiedLogKeys.has(persisted.occurrenceKey),
    );
    const hasActorCompletion = Boolean(
      actorAssignee && (persisted.completions || []).some((c) => c.assigneeId === actorAssignee.id),
    );
    if (wasNotified || hasActorCompletion) {
      const dateKey = getDateKeyInTz(persisted.scheduledAt, tz);
      selectedPoints.push({
        dateKey,
        occurrenceKey: persisted.occurrenceKey,
        scheduledAtUtc: new Date(persisted.scheduledAt),
      });
      pointKeySet.add(persisted.occurrenceKey);
    }
  }

  const results: AssigneeOccurrenceItem[] = [];

  for (const pt of selectedPoints) {
    const persisted = occMap.get(pt.occurrenceKey);
    const overallStatus = resolveOccurrenceEffectiveStatus(
      persisted,
      pt.scheduledAtUtc,
      assignees,
      now,
      isSeriesCancelled,
    );

    const actorCompletion = actorAssignee
      ? (persisted?.completions || []).find((c) => c.assigneeId === actorAssignee.id)
      : undefined;

    const legacyCompleted =
      !actorCompletion &&
      persisted?.status === 'COMPLETED' &&
      (persisted?.completions?.length ?? 0) === 0;

    const legacyOneTimeCompleted =
      (reminder.recurrence === ReminderRecurrence.ONE_TIME || reminder.recurrence === 'ONE_TIME') &&
      !persisted &&
      (reminder.status === ReminderExecutionStatus.COMPLETED || reminder.status === 'COMPLETED');

    const myCompleted = Boolean(
      actorCompletion || legacyCompleted || legacyOneTimeCompleted || overallStatus === 'COMPLETED',
    );

    const isNotified = Boolean(
      persisted?.notified2hAt ||
        persisted?.overdueNotifiedAt ||
        notifiedLogKeys.has(pt.occurrenceKey),
    );

    // Only expose occurrences to the assignee once their notification has been sent (or already completed)
    if (!isNotified && !myCompleted) {
      continue;
    }

    let status: AssigneeOccurrenceItem['status'];
    if (isSeriesCancelled || overallStatus === 'CANCELLED') {
      status = 'CANCELLED';
    } else if (overallStatus === 'COMPLETED') {
      status = 'COMPLETED';
    } else if (myCompleted) {
      status = 'WAITING_OTHERS';
    } else if (overallStatus === 'IN_PROGRESS') {
      status = 'IN_PROGRESS';
    } else {
      status = 'PENDING';
    }

    const isOverdue = Boolean(
      !isSeriesCancelled && !myCompleted && now.getTime() > pt.scheduledAtUtc.getTime(),
    );
    const overdueMinutes = isOverdue
      ? Math.max(1, Math.floor((now.getTime() - pt.scheduledAtUtc.getTime()) / 60000))
      : 0;

    const isDueToday = pt.dateKey === todayKey;
    const canComplete = Boolean(!isSeriesCancelled && !myCompleted);

    results.push({
      id: `${reminder.id}__${pt.occurrenceKey}`,
      reminderId: reminder.id,
      occurrenceKey: pt.occurrenceKey,
      occurrenceDateKey: pt.dateKey,
      title: reminder.title,
      description: reminder.description || null,
      priority: reminder.priority,
      recurrence: String(reminder.recurrence),
      reminderTime: normTime,
      scheduledAtUtc: pt.scheduledAtUtc,
      startDate: reminder.startDate,
      moduleKey: reminder.moduleKey,
      branch: reminder.branch || null,
      isActive: reminder.isActive,
      status,
      overallStatus,
      isOverdue,
      overdueMinutes,
      myCompleted,
      myCompletedAt:
        actorCompletion?.completedAt ||
        (myCompleted ? persisted?.completedAt || reminder.completedAt || null : null),
      isDueToday,
      canComplete,
    });
  }

  return results;
}
