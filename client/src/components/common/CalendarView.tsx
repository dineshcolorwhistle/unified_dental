import React, { useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { AppIcon } from '../ui/AppIcon';
import { IconWell } from '../ui/StageBadge';
import { BentoCard } from '../ui/BentoCard';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { EmptyState } from '../ui/AlertBanner';

// ─── TYPES ───────────────────────────────────────────────────
export interface CalendarEvent {
  id: string;
  date: string; // ISO date string (the date to plot on)
  title: string;
  subtitle?: string;
  badgeLabel?: string;
  badgeBg?: string;
  badgeColor?: string;
  priorityColor?: string; // small dot color
  meta?: any; // original data for onClick
}

export type CalendarViewMode = 'month' | 'week' | 'day';

interface CalendarViewProps {
  /** Page title for the calendar */
  title: string;
  /** Page subtitle */
  subtitle: string;
  /** The events to display */
  events: CalendarEvent[];
  /** Called when user clicks an event */
  onEventClick: (event: CalendarEvent) => void;
  /** Called when user clicks "List View" to go back */
  onListViewClick: () => void;
  /** Search value */
  searchValue?: string;
  /** Called when search changes */
  onSearchChange?: (value: string) => void;
  /** Search placeholder */
  searchPlaceholder?: string;
  /** Optional filter controls to render on the right of the filter bar */
  filterControls?: React.ReactNode;
  /** Icon component for page header */
  icon?: React.ReactNode;
  /** Loading state */
  loading?: boolean;
}

// ─── HELPERS ─────────────────────────────────────────────────

/**
 * Normalize a date to YYYY-MM-DD string in local time
 * Handles UTC noon dates correctly for Western Hemisphere timezones
 */
function toDateKey(dateStr: string): string {
  if (!dateStr) return '';
  // If it's just a date (no T), return as-is
  if (dateStr.length === 10 && !dateStr.includes('T')) return dateStr;
  // Parse and extract date parts to avoid timezone shifting
  const d = new Date(dateStr);
  // Use UTC date for dates stored at noon UTC (calendar dates)
  const hours = d.getUTCHours();
  if (hours >= 10 && hours <= 14) {
    // Likely a calendar date stored at UTC noon
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  // Otherwise use local date
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number): number {
  return new Date(year, month, 1).getDay(); // 0 = Sunday
}

function isSameDay(d1: Date, d2: Date): boolean {
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

function formatMonthYear(date: Date, locale: string): string {
  return date.toLocaleDateString(locale === 'es' ? 'es-MX' : 'en-US', {
    month: 'long',
    year: 'numeric',
  });
}

function getWeekDates(date: Date): Date[] {
  const day = date.getDay();
  const start = new Date(date);
  start.setDate(start.getDate() - day);
  const dates: Date[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    dates.push(d);
  }
  return dates;
}

const MAX_VISIBLE_EVENTS = 3;

// ─── COMPONENT ───────────────────────────────────────────────

export const CalendarView: React.FC<CalendarViewProps> = ({
  title,
  subtitle,
  events,
  onEventClick,
  onListViewClick,
  searchValue = '',
  onSearchChange,
  searchPlaceholder,
  filterControls,
  icon,
  loading = false,
}) => {
  const { t, i18n } = useTranslation();
  const locale = i18n.language || 'en';

  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [expandedDay, setExpandedDay] = useState<string | null>(null);

  const today = useMemo(() => new Date(), []);

  // ─── EVENT MAP ───────────────────────────────────────────
  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    for (const ev of events) {
      const key = toDateKey(ev.date);
      if (!key) continue;
      if (!map[key]) map[key] = [];
      map[key].push(ev);
    }
    return map;
  }, [events]);

  // ─── NAVIGATION ──────────────────────────────────────────
  const goToToday = useCallback(() => {
    setCurrentDate(new Date());
    setExpandedDay(null);
  }, []);

  const goPrev = useCallback(() => {
    setCurrentDate((prev) => {
      const d = new Date(prev);
      if (viewMode === 'month') {
        d.setMonth(d.getMonth() - 1);
      } else if (viewMode === 'week') {
        d.setDate(d.getDate() - 7);
      } else {
        d.setDate(d.getDate() - 1);
      }
      return d;
    });
    setExpandedDay(null);
  }, [viewMode]);

  const goNext = useCallback(() => {
    setCurrentDate((prev) => {
      const d = new Date(prev);
      if (viewMode === 'month') {
        d.setMonth(d.getMonth() + 1);
      } else if (viewMode === 'week') {
        d.setDate(d.getDate() + 7);
      } else {
        d.setDate(d.getDate() + 1);
      }
      return d;
    });
    setExpandedDay(null);
  }, [viewMode]);

  // ─── DAY NAMES ───────────────────────────────────────────
  const dayNames = useMemo(() => {
    if (locale === 'es') {
      return ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
    }
    return ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  }, [locale]);

  // ─── MONTH GRID ──────────────────────────────────────────
  const monthGrid = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfWeek(year, month);

    const cells: Array<{ date: Date; isCurrentMonth: boolean; dateKey: string }> = [];

    // Previous month overflow
    const prevMonthDays = getDaysInMonth(year, month - 1);
    for (let i = firstDay - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthDays - i);
      cells.push({
        date: d,
        isCurrentMonth: false,
        dateKey: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      });
    }

    // Current month days
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      cells.push({
        date: d,
        isCurrentMonth: true,
        dateKey: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      });
    }

    // Next month overflow to fill 6 rows (42 cells)
    const remaining = 42 - cells.length;
    for (let i = 1; i <= remaining; i++) {
      const d = new Date(year, month + 1, i);
      cells.push({
        date: d,
        isCurrentMonth: false,
        dateKey: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      });
    }

    return cells;
  }, [currentDate]);

  // ─── WEEK DATES ──────────────────────────────────────────
  const weekDates = useMemo(() => getWeekDates(currentDate), [currentDate]);

  // ─── RENDER EVENT PILL ───────────────────────────────────
  const renderEventPill = (ev: CalendarEvent) => (
    <div
      key={ev.id}
      onClick={(e) => {
        e.stopPropagation();
        onEventClick(ev);
      }}
      style={{
        backgroundColor: ev.badgeBg || 'var(--ui-primary-container)',
        color: ev.badgeColor || 'var(--ui-on-primary-container)',
      }}
      className="px-2 py-1 rounded-sm text-[11px] font-semibold cursor-pointer truncate flex items-center gap-1.5 hover:opacity-85 transition-opacity leading-tight"
    >
      {ev.priorityColor && (
        <span
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: ev.priorityColor }}
        />
      )}
      <span className="truncate">{ev.title}</span>
    </div>
  );

  // ─── RENDER MONTH VIEW ───────────────────────────────────
  const renderMonthView = () => (
    <BentoCard padding="none" className="overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-7 bg-light-surface-container-low border-b border-hairline-border">
            {dayNames.map((name) => (
              <div
                key={name}
                className="py-2.5 px-2 font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider text-center"
              >
                {name}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {monthGrid.map((cell, idx) => {
              const isToday = isSameDay(cell.date, today);
              const dayEvents = eventsByDate[cell.dateKey] || [];
              const visibleEvents = dayEvents.slice(0, MAX_VISIBLE_EVENTS);
              const overflowCount = dayEvents.length - MAX_VISIBLE_EVENTS;
              const isExpanded = expandedDay === cell.dateKey;

              return (
                <div
                  key={idx}
                  onClick={() => {
                    if (dayEvents.length > MAX_VISIBLE_EVENTS) {
                      setExpandedDay(isExpanded ? null : cell.dateKey);
                    }
                  }}
                  className={`min-h-[115px] p-2 transition-colors ${
                    (idx + 1) % 7 !== 0 ? 'border-r border-hairline-border' : ''
                  } ${idx < 35 ? 'border-b border-hairline-border' : ''} ${
                    isToday
                      ? 'bg-stage-blue-bg'
                      : !cell.isCurrentMonth
                      ? 'bg-light-surface-container-low/60'
                      : 'bg-light-surface'
                  } ${dayEvents.length > MAX_VISIBLE_EVENTS ? 'cursor-pointer' : ''}`}
                >
                  <div className="flex justify-start mb-1.5">
                    <span
                      className={`inline-flex items-center justify-center font-mono text-body-sm tabular-nums ${
                        isToday
                          ? 'w-7 h-7 rounded-full bg-light-primary text-light-on-primary font-bold'
                          : cell.isCurrentMonth
                          ? 'font-semibold text-light-on-surface'
                          : 'text-light-on-surface-variant/60'
                      }`}
                    >
                      {cell.date.getDate()}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1">
                    {(isExpanded ? dayEvents : visibleEvents).map(renderEventPill)}

                    {!isExpanded && overflowCount > 0 && (
                      <div className="text-[11px] font-semibold text-light-primary px-1 py-0.5 cursor-pointer">
                        {t('calendar.moreEvents', {
                          count: overflowCount,
                          defaultValue: `+${overflowCount} more`,
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </BentoCard>
  );

  // ─── RENDER WEEK VIEW ────────────────────────────────────
  const renderWeekView = () => (
    <BentoCard padding="none" className="overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-7 bg-light-surface-container-low border-b border-hairline-border">
            {weekDates.map((d, i) => {
              const isToday = isSameDay(d, today);
              return (
                <div
                  key={i}
                  className={`py-2.5 px-2 text-center ${
                    i < 6 ? 'border-r border-hairline-border' : ''
                  }`}
                >
                  <div className="font-label text-label-sm text-light-on-surface-variant uppercase tracking-wider mb-1">
                    {dayNames[d.getDay()]}
                  </div>
                  <span
                    className={`inline-flex items-center justify-center font-mono text-body-md tabular-nums ${
                      isToday
                        ? 'w-8 h-8 rounded-full bg-light-primary text-light-on-primary font-bold'
                        : 'font-semibold text-light-on-surface'
                    }`}
                  >
                    {d.getDate()}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-7">
            {weekDates.map((d, i) => {
              const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
                2,
                '0',
              )}-${String(d.getDate()).padStart(2, '0')}`;
              const dayEvents = eventsByDate[dateKey] || [];
              return (
                <div
                  key={i}
                  className={`min-h-[300px] p-2 ${
                    i < 6 ? 'border-r border-hairline-border' : ''
                  } ${isSameDay(d, today) ? 'bg-stage-blue-bg' : 'bg-light-surface'}`}
                >
                  <div className="flex flex-col gap-1.5">
                    {dayEvents.map(renderEventPill)}
                    {dayEvents.length === 0 && (
                      <div className="text-[11px] text-light-on-surface-variant/60 text-center pt-5">
                        —
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </BentoCard>
  );

  // ─── RENDER DAY VIEW ─────────────────────────────────────
  const renderDayView = () => {
    const dateKey = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(
      2,
      '0',
    )}-${String(currentDate.getDate()).padStart(2, '0')}`;
    const dayEvents = eventsByDate[dateKey] || [];
    const isToday = isSameDay(currentDate, today);

    return (
      <BentoCard padding="none" className="overflow-hidden">
        <div
          className={`px-5 py-4 border-b border-hairline-border flex items-center gap-3 ${
            isToday ? 'bg-stage-blue-bg' : 'bg-light-surface-container-low'
          }`}
        >
          {isToday && (
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-primary text-light-on-primary font-mono text-body-md font-bold shrink-0">
              {currentDate.getDate()}
            </span>
          )}
          <div>
            <div className="font-headline text-title-md text-light-on-surface capitalize">
              {currentDate.toLocaleDateString(locale === 'es' ? 'es-MX' : 'en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })}
            </div>
            <div className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              {dayEvents.length}{' '}
              {dayEvents.length === 1
                ? t('calendar.event', 'event')
                : t('calendar.events', 'events')}
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {dayEvents.length === 0 ? (
            <EmptyState
              icon="event_busy"
              title={t('calendar.noEventsForDay', 'No events scheduled for this day.')}
            />
          ) : (
            <div className="flex flex-col gap-2">
              {dayEvents.map((ev) => (
                <div
                  key={ev.id}
                  onClick={() => onEventClick(ev)}
                  className="px-4 py-3 rounded-lg border border-hairline-border bg-stage-slate-bg hover:border-light-primary/50 hover:bg-slate-well cursor-pointer flex items-center gap-3 transition-all duration-state-change"
                >
                  {ev.priorityColor && (
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: ev.priorityColor }}
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="font-body text-body-md font-semibold text-light-on-surface">
                      {ev.title}
                    </div>
                    {ev.subtitle && (
                      <div className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                        {ev.subtitle}
                      </div>
                    )}
                  </div>
                  {ev.badgeLabel && (
                    <span
                      style={{
                        backgroundColor: ev.badgeBg || 'var(--ui-primary-container)',
                        color: ev.badgeColor || 'var(--ui-on-primary-container)',
                      }}
                      className="px-2.5 py-1 rounded-full font-label text-[11px] font-semibold uppercase whitespace-nowrap"
                    >
                      {ev.badgeLabel}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </BentoCard>
    );
  };

  // ─── VIEW MODE LABELS ────────────────────────────────────
  const viewModes: { key: CalendarViewMode; label: string }[] = [
    { key: 'month', label: t('calendar.month', 'Month') },
    { key: 'week', label: t('calendar.week', 'Week') },
    { key: 'day', label: t('calendar.day', 'Day') },
  ];

  // ─── RENDER ──────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-4">
      <BentoCard padding="sm" className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {icon ? (
            <span className="w-9 h-9 rounded-md bg-stage-blue-bg text-stage-blue-text flex items-center justify-center shrink-0">
              {icon}
            </span>
          ) : (
            <IconWell icon="calendar_month" variant="blue" size="md" />
          )}
          <div className="min-w-0">
            <h1 className="font-headline text-headline-md sm:text-headline-lg text-light-on-surface truncate">
              {title}
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant">{subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" onClick={onListViewClick} className="ui-btn-secondary">
            <AppIcon name="view_list" size="md" />
            <span>{t('calendar.listView', 'List View')}</span>
          </button>

          <button type="button" onClick={goToToday} className="ui-btn-secondary">
            <span>{t('calendar.today', 'Today')}</span>
          </button>

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={goPrev}
              aria-label={t('common.prevPage', 'Previous')}
              className="w-9 h-9 rounded-md border border-hairline-border bg-light-surface text-light-on-surface-variant hover:bg-slate-well hover:text-light-on-surface flex items-center justify-center transition-colors"
            >
              <AppIcon name="chevron_left" size="md" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label={t('common.nextPage', 'Next')}
              className="w-9 h-9 rounded-md border border-hairline-border bg-light-surface text-light-on-surface-variant hover:bg-slate-well hover:text-light-on-surface flex items-center justify-center transition-colors"
            >
              <AppIcon name="chevron_right" size="md" />
            </button>
          </div>

          <span className="font-headline text-title-md text-light-on-surface min-w-[130px] text-center capitalize">
            {formatMonthYear(currentDate, locale)}
          </span>

          <SegmentedTabs
            items={viewModes}
            value={viewMode}
            onChange={(mode) => {
              setViewMode(mode);
              setExpandedDay(null);
            }}
          />
        </div>
      </BentoCard>

      {(onSearchChange || filterControls) && (
        <BentoCard padding="sm" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {onSearchChange && (
            <div className="relative flex-1 max-w-md">
              <AppIcon
                name="search"
                size="lg"
                className="text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="search"
                className="ui-input pl-10 pr-4"
                placeholder={searchPlaceholder || t('calendar.searchPlaceholder', 'Search...')}
                value={searchValue}
                onChange={(e) => onSearchChange(e.target.value)}
              />
            </div>
          )}

          {filterControls && (
            <div className="flex flex-wrap items-center gap-2.5">
              <AppIcon name="filter_list" size="md" className="text-light-on-surface-variant" />
              {filterControls}
            </div>
          )}
        </BentoCard>
      )}

      {loading ? (
        <BentoCard padding="lg" className="py-14 text-center flex flex-col items-center gap-3">
          <AppIcon name="progress_activity" size="xl" className="animate-spin text-light-primary" />
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {t('common.loading', 'Loading...')}
          </span>
        </BentoCard>
      ) : (
        <>
          {viewMode === 'month' && renderMonthView()}
          {viewMode === 'week' && renderWeekView()}
          {viewMode === 'day' && renderDayView()}
        </>
      )}
    </div>
  );
};
