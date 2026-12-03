import {
  ReminderItem,
  ReminderOccurrenceRecord,
  ReminderOccurrenceCompletionRecord,
} from '../services/reminderService';
import {
  DEFAULT_TIMEZONE,
  getActiveTimezone,
  getTodayDateString,
} from '../core/utils/dateUtils';

export interface AssigneeOccurrenceStatus {
  assigneeId: string;
  userId?: string | null;
  doctorId?: string | null;
  name: string;
  profession: string;
  isLocalDoctor: boolean;
  completed: boolean;
  completedAt?: string | null;
  completedByName?: string | null;
  completionNote?: string | null;
  completedLate?: boolean;
  isProxy?: boolean;
}

export interface ScheduledOccurrence {
  index: number;
  dateKey: string;
  occurrenceKey: string;
  date: Date;
  dateFormatted: string;
  time: string;
  status: 'COMPLETED' | 'IN_PROGRESS' | 'CURRENT_DUE' | 'UPCOMING' | 'CANCELLED';
  isOverdue: boolean;
  completedAt?: string | null;
  completedByName?: string | null;
  startedByName?: string | null;
  proxyForName?: string | null;
  completionNote?: string | null;
  completedLate?: boolean;
  completedAssigneeCount: number;
  totalAssigneeCount: number;
  myCompleted: boolean;
  myCompletedAt?: string | null;
  assigneeStatuses: AssigneeOccurrenceStatus[];
}

export interface OccurrenceScheduleResult {
  occurrences: ScheduledOccurrence[];
  completedCount: number;
  overdueCount: number;
  totalCount: number;
}

function getTimePartsInTz(date: Date, tz: string) {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const map: Record<string, string> = {};
    for (const part of parts) {
      if (part.type !== 'literal') map[part.type] = part.value;
    }
    return {
      year: parseInt(map.year, 10),
      month: parseInt(map.month, 10),
      day: parseInt(map.day, 10),
      hour: parseInt(map.hour === '24' ? '0' : map.hour, 10),
      minute: parseInt(map.minute, 10),
      second: parseInt(map.second, 10),
    };
  } catch {
    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
      second: date.getUTCSeconds(),
    };
  }
}

function createUtcDateFromTzParts(
  year: number,
  month1Based: number,
  day: number,
  hour: number,
  minute: number,
  tz: string = DEFAULT_TIMEZONE,
): Date {
  const approx = new Date(Date.UTC(year, month1Based - 1, day, hour, minute, 0));
  const parts = getTimePartsInTz(approx, tz);
  const diffMs =
    Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) -
    Date.UTC(year, month1Based - 1, day, hour, minute, 0);
  return new Date(approx.getTime() - diffMs);
}

/**
 * Safely parse date parts (year, month 0-based, day) from string or Date to avoid timezone shift
 */
export function parseDateParts(d: string | Date): { year: number; month: number; day: number } {
  if (typeof d === 'string') {
    const match = d.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return {
        year: parseInt(match[1], 10),
        month: parseInt(match[2], 10) - 1,
        day: parseInt(match[3], 10),
      };
    }
  }
  const tz = getActiveTimezone();
  const dateObj = new Date(d);
  const parts = getTimePartsInTz(dateObj, tz);
  return {
    year: parts.year,
    month: parts.month - 1,
    day: parts.day,
  };
}

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeTime(timeStr?: string | null): string {
  const raw = (timeStr || '09:00').trim();
  const [hStr, mStr] = raw.split(':');
  const h = Math.min(23, Math.max(0, parseInt(hStr, 10) || 0));
  const m = Math.min(59, Math.max(0, parseInt(mStr, 10) || 0));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function matchesMonthlyRankDay(date: Date, rank?: string, weekdayName?: string): boolean {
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
  if (date.getDay() !== targetDayOfWeek) return false;

  const dayOfMonth = date.getDate();
  const rankUpper = rank?.toUpperCase() || 'FIRST';

  if (rankUpper === 'FIRST') return dayOfMonth <= 7;
  if (rankUpper === 'SECOND') return dayOfMonth > 7 && dayOfMonth <= 14;
  if (rankUpper === 'THIRD') return dayOfMonth > 14 && dayOfMonth <= 21;
  if (rankUpper === 'FOURTH') return dayOfMonth > 21 && dayOfMonth <= 28;
  if (rankUpper === 'LAST') {
    const nextWeek = new Date(date.getTime() + 7 * 24 * 60 * 60 * 1000);
    return nextWeek.getMonth() !== date.getMonth();
  }
  return false;
}

/**
 * Format a date in the format: "Tue, Nov 17, 2026"
 */
export function formatOccurrenceDate(date: Date, locale = 'en-US'): string {
  try {
    return date.toLocaleDateString(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${weekdays[date.getDay()]}, ${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  }
}

/**
 * Format elapsed overdue minutes neatly ("15m", "2h 10m", "3d 4h")
 */
export function formatOverdueDuration(overdueMinutes: number, isSpanish = false): string {
  if (!overdueMinutes || overdueMinutes <= 0) return isSpanish ? '0m' : '0m';
  const days = Math.floor(overdueMinutes / (60 * 24));
  const hours = Math.floor((overdueMinutes % (60 * 24)) / 60);
  const mins = overdueMinutes % 60;
  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return `${mins}m`;
}

/**
 * Determines whether an active reminder can be cancelled.
 * Overdue, completed, cancelled, or past-scheduled reminders cannot be cancelled.
 */
export function isReminderCancellable(
  item: ReminderItem | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!item) return false;
  if (item.isActive === false) return false;
  if (item.computedStatus === 'COMPLETED' || item.computedStatus === 'CANCELLED') {
    return false;
  }
  if (item.isOverdue) return false;
  if (!item.canCancel) return false;

  const nextScheduled = item.nextScheduledAtUtc || item.scheduledAtUtc;
  if (nextScheduled) {
    const scheduledMs = new Date(nextScheduled).getTime();
    if (!Number.isNaN(scheduledMs) && now.getTime() >= scheduledMs) {
      return false;
    }
  } else if (item.recurrence === 'ONE_TIME' && item.startDate) {
    const { year, month, day } = parseDateParts(item.startDate);
    const timeStr = normalizeTime(item.reminderTime);
    const [hStr, mStr] = timeStr.split(':');
    const tz = getActiveTimezone();
    const scheduledUtc = createUtcDateFromTzParts(
      year,
      month + 1,
      day,
      parseInt(hStr, 10) || 0,
      parseInt(mStr, 10) || 0,
      tz,
    );
    if (now.getTime() >= scheduledUtc.getTime()) {
      return false;
    }
  }

  return true;
}

/**
 * Generate full schedule breakdown merging persisted execution records and per-assignee completions.
 * Occurrences automatically move to IN_PROGRESS once their scheduled time in tenant timezone is reached,
 * remain IN_PROGRESS until all assignees complete, and transition to COMPLETED once every assignee completes.
 */
export function generateOccurrenceSchedule(
  reminder: ReminderItem,
  locale = 'en-US',
  now: Date = new Date(),
  currentUserId?: string | null,
): OccurrenceScheduleResult {
  if (!reminder || !reminder.startDate) {
    return { occurrences: [], completedCount: 0, overdueCount: 0, totalCount: 0 };
  }

  const tz = getActiveTimezone();
  const todayKey = getTodayDateString(tz);

  const { year, month, day } = parseDateParts(reminder.startDate);
  const timeStr = normalizeTime(reminder.reminderTime);
  const [hourStr, minStr] = timeStr.split(':');
  const hour = parseInt(hourStr, 10) || 0;
  const minute = parseInt(minStr, 10) || 0;

  const occMap = new Map<string, ReminderOccurrenceRecord>();
  for (const rec of reminder.occurrences || []) {
    occMap.set(rec.occurrenceKey, rec);
  }

  const isSeriesCancelled = reminder.isActive === false || reminder.computedStatus === 'CANCELLED';

  if (reminder.recurrence === 'ONE_TIME') {
    const occDate = new Date(year, month, day);
    const single = buildOccurrence(
      1,
      occDate,
      timeStr,
      hour,
      minute,
      reminder,
      occMap,
      todayKey,
      tz,
      now,
      locale,
      isSeriesCancelled,
      currentUserId,
    );

    return {
      occurrences: [single],
      completedCount: single.status === 'COMPLETED' ? 1 : 0,
      overdueCount: single.isOverdue ? 1 : 0,
      totalCount: 1,
    };
  }

  const occurrences: ScheduledOccurrence[] = [];
  const repeatEvery = Math.max(1, Number(reminder.recurrenceConfig?.repeatEvery) || 1);

  let targetCount: number | null = null;
  let endMidnight: number | null = null;

  if (reminder.endType === 'AFTER_OCCURRENCES' && reminder.endOccurrences && reminder.endOccurrences > 0) {
    targetCount = reminder.endOccurrences;
  } else if (reminder.endType === 'ON_DATE' && reminder.endDate) {
    const endParts = parseDateParts(reminder.endDate);
    endMidnight = new Date(endParts.year, endParts.month, endParts.day).getTime();
  } else {
    targetCount = 12;
  }

  const startDateObj = new Date(year, month, day);

  if (reminder.recurrence === 'DAILY') {
    const cur = new Date(startDateObj);
    let count = 0;
    while (true) {
      count++;
      if (targetCount !== null && count > targetCount) break;
      if (endMidnight !== null && cur.getTime() > endMidnight) break;
      if (count > 200) break;

      occurrences.push(
        buildOccurrence(
          count,
          new Date(cur),
          timeStr,
          hour,
          minute,
          reminder,
          occMap,
          todayKey,
          tz,
          now,
          locale,
          isSeriesCancelled,
          currentUserId,
        ),
      );
      cur.setDate(cur.getDate() + repeatEvery);
    }
  } else if (reminder.recurrence === 'WEEKLY') {
    const repeatOnDays: number[] =
      Array.isArray(reminder.recurrenceConfig?.repeatOnDays) && reminder.recurrenceConfig.repeatOnDays.length > 0
        ? [...reminder.recurrenceConfig.repeatOnDays].sort((a, b) => a - b)
        : [startDateObj.getDay()];

    const cur = new Date(startDateObj);
    let count = 0;
    let safetyDays = 0;

    while (true) {
      safetyDays++;
      if (safetyDays > 730) break;

      const dayOfWeek = cur.getDay();
      if (repeatOnDays.includes(dayOfWeek) && cur.getTime() >= startDateObj.getTime()) {
        count++;
        if (targetCount !== null && count > targetCount) break;
        if (endMidnight !== null && cur.getTime() > endMidnight) break;

        occurrences.push(
          buildOccurrence(
            count,
            new Date(cur),
            timeStr,
            hour,
            minute,
            reminder,
            occMap,
            todayKey,
            tz,
            now,
            locale,
            isSeriesCancelled,
            currentUserId,
          ),
        );
      }

      if (dayOfWeek === 6 && repeatEvery > 1) {
        cur.setDate(cur.getDate() + (repeatEvery - 1) * 7 + 1);
      } else {
        cur.setDate(cur.getDate() + 1);
      }

      if (targetCount !== null && count >= targetCount) break;
      if (endMidnight !== null && cur.getTime() > endMidnight) break;
    }
  } else if (reminder.recurrence === 'MONTHLY') {
    const monthlyType = reminder.recurrenceConfig?.monthlyType || 'ON_DAY';
    const monthlyDay = Number(reminder.recurrenceConfig?.monthlyDay) || startDateObj.getDate();
    const monthlyRank = reminder.recurrenceConfig?.monthlyRank;
    const monthlyWeekday = reminder.recurrenceConfig?.monthlyWeekday;

    const cur = new Date(startDateObj);
    let count = 0;
    let safetyDays = 0;

    while (safetyDays <= 1100) {
      safetyDays++;
      if (endMidnight !== null && cur.getTime() > endMidnight) break;

      const monthDiff = (cur.getFullYear() - year) * 12 + (cur.getMonth() - month);
      const matchesMonth = monthDiff >= 0 && monthDiff % repeatEvery === 0;
      const matchesDay =
        monthlyType === 'ON_THE'
          ? matchesMonthlyRankDay(cur, monthlyRank, monthlyWeekday)
          : cur.getDate() === monthlyDay;

      if (matchesMonth && matchesDay) {
        count++;
        if (targetCount !== null && count > targetCount) break;

        occurrences.push(
          buildOccurrence(
            count,
            new Date(cur),
            timeStr,
            hour,
            minute,
            reminder,
            occMap,
            todayKey,
            tz,
            now,
            locale,
            isSeriesCancelled,
            currentUserId,
          ),
        );

        if (targetCount !== null && count >= targetCount) break;
      }

      cur.setDate(cur.getDate() + 1);
    }
  } else if (reminder.recurrence === 'YEARLY') {
    const cur = new Date(startDateObj);
    let count = 0;
    while (true) {
      count++;
      if (targetCount !== null && count > targetCount) break;
      if (endMidnight !== null && cur.getTime() > endMidnight) break;
      if (count > 50) break;

      occurrences.push(
        buildOccurrence(
          count,
          new Date(cur),
          timeStr,
          hour,
          minute,
          reminder,
          occMap,
          todayKey,
          tz,
          now,
          locale,
          isSeriesCancelled,
          currentUserId,
        ),
      );
      cur.setFullYear(cur.getFullYear() + repeatEvery);
    }
  } else {
    occurrences.push(
      buildOccurrence(
        1,
        startDateObj,
        timeStr,
        hour,
        minute,
        reminder,
        occMap,
        todayKey,
        tz,
        now,
        locale,
        isSeriesCancelled,
        currentUserId,
      ),
    );
  }

  const completedCount = occurrences.filter((o) => o.status === 'COMPLETED').length;
  const overdueCount = occurrences.filter((o) => o.isOverdue).length;
  const totalCount = targetCount !== null ? Math.max(targetCount, occurrences.length) : occurrences.length;

  return {
    occurrences,
    completedCount,
    overdueCount,
    totalCount,
  };
}

function buildOccurrence(
  index: number,
  date: Date,
  timeStr: string,
  hour: number,
  minute: number,
  reminder: ReminderItem,
  occMap: Map<string, ReminderOccurrenceRecord>,
  todayKey: string,
  tz: string,
  now: Date,
  locale: string,
  isSeriesCancelled: boolean,
  currentUserId?: string | null,
): ScheduledOccurrence {
  const dateKey = toDateKey(date);
  const occurrenceKey = `${dateKey}_${timeStr}`;
  const persisted = occMap.get(occurrenceKey);

  const occUtcTime = createUtcDateFromTzParts(
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
    hour,
    minute,
    tz,
  ).getTime();

  const isScheduledReached = now.getTime() >= occUtcTime;
  const isPastScheduled = now.getTime() > occUtcTime;

  const completionsByAssignee = new Map<string, ReminderOccurrenceCompletionRecord>();
  for (const comp of persisted?.completions || []) {
    completionsByAssignee.set(comp.assigneeId, comp);
  }

  const assignees = reminder.assignees || [];
  const assigneeStatuses: AssigneeOccurrenceStatus[] = assignees.map((a) => {
    const comp = completionsByAssignee.get(a.id);
    const legacyFallbackCompleted =
      !comp &&
      persisted?.status === 'COMPLETED' &&
      (persisted?.completions?.length ?? 0) === 0;

    return {
      assigneeId: a.id,
      userId: a.userId,
      doctorId: a.doctorId,
      name: a.name,
      profession: a.profession,
      isLocalDoctor: Boolean(!a.userId && a.doctorId),
      completed: Boolean(comp || legacyFallbackCompleted),
      completedAt: comp?.completedAt || (legacyFallbackCompleted ? persisted?.completedAt : null),
      completedByName:
        comp?.completedBy?.name || (legacyFallbackCompleted ? persisted?.completedBy?.name : null),
      completionNote:
        comp?.completionNote || (legacyFallbackCompleted ? persisted?.completionNote : null),
      completedLate: comp?.completedLate ?? (legacyFallbackCompleted ? persisted?.completedLate : false),
      isProxy: comp?.isProxy ?? false,
    };
  });

  const totalAssigneeCount = assigneeStatuses.length;
  const completedAssigneeCount = assigneeStatuses.filter((a) => a.completed).length;

  const myStatusEntry = currentUserId
    ? assigneeStatuses.find((a) => a.userId === currentUserId)
    : undefined;

  const fallbackOneTimeCompleted =
    reminder.recurrence === 'ONE_TIME' &&
    !persisted &&
    (reminder.computedStatus === 'COMPLETED' || reminder.status === 'COMPLETED');

  const legacyOccCompleted =
    persisted?.status === 'COMPLETED' && (persisted?.completions?.length ?? 0) === 0;

  let status: ScheduledOccurrence['status'];
  let isOverdue = false;

  if (isSeriesCancelled || persisted?.status === 'CANCELLED') {
    status = 'CANCELLED';
  } else if (
    (totalAssigneeCount > 0 && completedAssigneeCount >= totalAssigneeCount) ||
    legacyOccCompleted ||
    fallbackOneTimeCompleted
  ) {
    status = 'COMPLETED';
  } else if (
    completedAssigneeCount > 0 ||
    isScheduledReached ||
    persisted?.status === 'IN_PROGRESS' ||
    persisted?.effectiveStatus === 'IN_PROGRESS'
  ) {
    status = 'IN_PROGRESS';
    isOverdue = isPastScheduled;
  } else if (dateKey === todayKey) {
    status = 'CURRENT_DUE';
  } else {
    status = 'UPCOMING';
  }

  return {
    index,
    dateKey,
    occurrenceKey,
    date,
    dateFormatted: formatOccurrenceDate(date, locale),
    time: timeStr,
    status,
    isOverdue,
    completedAt: persisted?.completedAt || (fallbackOneTimeCompleted ? reminder.completedAt : null),
    completedByName:
      persisted?.completedBy?.name ||
      (fallbackOneTimeCompleted ? reminder.completedBy?.name : null),
    startedByName: persisted?.startedBy?.name || null,
    proxyForName: persisted?.proxyForAssignee?.name || null,
    completionNote:
      persisted?.completionNote || (fallbackOneTimeCompleted ? reminder.completionNote : null),
    completedLate: persisted?.completedLate || false,
    completedAssigneeCount,
    totalAssigneeCount,
    myCompleted: Boolean(
      myStatusEntry?.completed || status === 'COMPLETED',
    ),
    myCompletedAt: myStatusEntry?.completedAt || null,
    assigneeStatuses,
  };
}
