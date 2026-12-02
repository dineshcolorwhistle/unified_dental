import { ReminderItem, ReminderOccurrenceRecord } from '../services/reminderService';

export interface ScheduledOccurrence {
  index: number;
  dateKey: string;
  occurrenceKey: string;
  date: Date;
  dateFormatted: string;
  time: string;
  status: 'COMPLETED' | 'IN_PROGRESS' | 'OVERDUE' | 'CURRENT_DUE' | 'UPCOMING' | 'CANCELLED';
  isOverdue: boolean;
  completedAt?: string | null;
  completedByName?: string | null;
  startedByName?: string | null;
  proxyForName?: string | null;
  completionNote?: string | null;
  completedLate?: boolean;
}

export interface OccurrenceScheduleResult {
  occurrences: ScheduledOccurrence[];
  completedCount: number;
  overdueCount: number;
  totalCount: number;
}

/**
 * Safely parse date parts (year, month, day) from string or Date to avoid timezone shift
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
  const dateObj = new Date(d);
  return {
    year: dateObj.getFullYear(),
    month: dateObj.getMonth(),
    day: dateObj.getDate(),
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
    return hours > 0
      ? `${days}${isSpanish ? 'd' : 'd'} ${hours}h`
      : `${days}${isSpanish ? 'd' : 'd'}`;
  }
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return `${mins}m`;
}

/**
 * Generate full schedule breakdown merging persisted execution records.
 * Never auto-completes uncompleted past occurrences; marks them OVERDUE instead.
 */
export function generateOccurrenceSchedule(
  reminder: ReminderItem,
  locale = 'en-US',
  now: Date = new Date(),
): OccurrenceScheduleResult {
  if (!reminder || !reminder.startDate) {
    return { occurrences: [], completedCount: 0, overdueCount: 0, totalCount: 0 };
  }

  const { year, month, day } = parseDateParts(reminder.startDate);
  const timeStr = normalizeTime(reminder.reminderTime);
  const [hourStr, minStr] = timeStr.split(':');
  const hour = parseInt(hourStr, 10) || 0;
  const minute = parseInt(minStr, 10) || 0;

  const occMap = new Map<string, ReminderOccurrenceRecord>();
  for (const rec of reminder.occurrences || []) {
    occMap.set(rec.occurrenceKey, rec);
  }

  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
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
      todayMidnight,
      now,
      locale,
      isSeriesCancelled,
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
          todayMidnight,
          now,
          locale,
          isSeriesCancelled,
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
            todayMidnight,
            now,
            locale,
            isSeriesCancelled,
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
    const cur = new Date(startDateObj);
    let count = 0;
    while (true) {
      count++;
      if (targetCount !== null && count > targetCount) break;
      if (endMidnight !== null && cur.getTime() > endMidnight) break;
      if (count > 120) break;

      occurrences.push(
        buildOccurrence(
          count,
          new Date(cur),
          timeStr,
          hour,
          minute,
          reminder,
          occMap,
          todayMidnight,
          now,
          locale,
          isSeriesCancelled,
        ),
      );
      cur.setMonth(cur.getMonth() + repeatEvery);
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
          todayMidnight,
          now,
          locale,
          isSeriesCancelled,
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
        todayMidnight,
        now,
        locale,
        isSeriesCancelled,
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
  todayMidnight: number,
  now: Date,
  locale: string,
  isSeriesCancelled: boolean,
): ScheduledOccurrence {
  const dateKey = toDateKey(date);
  const occurrenceKey = `${dateKey}_${timeStr}`;
  const persisted = occMap.get(occurrenceKey);

  const occMidnight = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const occDateTime = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute, 0).getTime();
  const isPastScheduled = now.getTime() > occDateTime;

  const fallbackCompleted =
    reminder.recurrence === 'ONE_TIME' &&
    (reminder.computedStatus === 'COMPLETED' || reminder.status === 'COMPLETED');

  const persistedStatus =
    persisted?.status ||
    (fallbackCompleted
      ? 'COMPLETED'
      : reminder.recurrence === 'ONE_TIME' && (reminder.computedStatus === 'IN_PROGRESS' || reminder.status === 'IN_PROGRESS')
      ? 'IN_PROGRESS'
      : 'PENDING');

  let status: ScheduledOccurrence['status'];
  let isOverdue = false;

  if (persistedStatus === 'COMPLETED') {
    status = 'COMPLETED';
  } else if (isSeriesCancelled || persistedStatus === 'CANCELLED') {
    status = 'CANCELLED';
  } else if (persistedStatus === 'IN_PROGRESS') {
    status = 'IN_PROGRESS';
    isOverdue = isPastScheduled;
  } else if (isPastScheduled) {
    status = 'OVERDUE';
    isOverdue = true;
  } else if (occMidnight === todayMidnight) {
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
    completedAt: persisted?.completedAt || (fallbackCompleted ? reminder.completedAt : null),
    completedByName: persisted?.completedBy?.name || (fallbackCompleted ? reminder.completedBy?.name : null),
    startedByName: persisted?.startedBy?.name || null,
    proxyForName: persisted?.proxyForAssignee?.name || null,
    completionNote: persisted?.completionNote || (fallbackCompleted ? reminder.completionNote : null),
    completedLate: persisted?.completedLate || false,
  };
}
