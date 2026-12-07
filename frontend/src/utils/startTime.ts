import { applyTimeFormat, type TimeFormat } from './date';

/**
 * When a queued job should start, as typed into the queue card's start picker.
 *
 * The picker takes a bare clock time ("1am", "9", "21:30") and starts the job
 * the next time that clock time comes round: 9 AM typed at 7 AM is today, at
 * 10 PM it is tomorrow. The old date + time fields made every overnight job a
 * two-field edit, and quietly kept the previous time when the date still said
 * today and the typed time had passed.
 */

type Translate = (key: string, options?: Record<string, unknown>) => string;

export interface ClockTime {
  hours: number;
  minutes: number;
}

/**
 * Parse a clock time the way people type one.
 *
 * Accepts "9", "9am", "9 a.m.", "9p", "9:30", "930pm", "0930", "21:30", "2130",
 * "noon" and "midnight". `ambiguous` marks an hour from 1 to 12 with no AM or
 * PM and no leading zero, which a 12-hour reader may mean either way.
 */
export function parseClockTime(input: string): (ClockTime & { ambiguous: boolean }) | null {
  const text = input.trim().toLowerCase().replace(/[\s.]/g, '');
  if (!text) return null;
  if (text === 'noon') return { hours: 12, minutes: 0, ambiguous: false };
  if (text === 'midnight') return { hours: 0, minutes: 0, ambiguous: false };

  const match = text.match(/^(\d{1,2})(?::?(\d{2}))?(a|am|p|pm)?$/);
  if (!match) return null;

  let hours = parseInt(match[1], 10);
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  const meridiem = match[3]?.[0];
  if (minutes > 59) return null;

  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'p' && hours < 12) hours += 12;
    if (meridiem === 'a' && hours === 12) hours = 0;
    return { hours, minutes, ambiguous: false };
  }

  if (hours > 23) return null;
  const ambiguous = hours >= 1 && hours <= 12 && !match[1].startsWith('0');
  return { hours, minutes, ambiguous };
}

/** The next moment the clock reads `hours:minutes`, strictly after `now`. */
export function nextOccurrence({ hours, minutes }: ClockTime, now: Date): Date {
  const at = new Date(now);
  at.setHours(hours, minutes, 0, 0);
  if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
  return at;
}

/** Whether times read as 12-hour for this user. */
export function prefers12Hour(timeFormat: TimeFormat): boolean {
  if (timeFormat === '12h') return true;
  if (timeFormat === '24h') return false;
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 ?? false;
}

/**
 * The start moment for what the user typed, or null when it is not a time.
 *
 * For a 12-hour reader a bare "9" is whichever of 9 AM and 9 PM comes first;
 * the picker shows the day and time it resolved to before anything is saved.
 */
export function resolveTypedStart(input: string, now: Date, timeFormat: TimeFormat): Date | null {
  const parsed = parseClockTime(input);
  if (!parsed) return null;
  if (!parsed.ambiguous || !prefers12Hour(timeFormat)) return nextOccurrence(parsed, now);
  const morning = nextOccurrence({ hours: parsed.hours % 12, minutes: parsed.minutes }, now);
  const evening = nextOccurrence({ hours: (parsed.hours % 12) + 12, minutes: parsed.minutes }, now);
  return morning.getTime() < evening.getTime() ? morning : evening;
}

function startOfDay(date: Date): number {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

/** "Today 9:00 AM", "Tomorrow 1:00 AM", "Wed 9:00 AM", or a dated time further out. */
export function formatStartTime(date: Date, timeFormat: TimeFormat, t: Translate, now: Date): string {
  const time = date.toLocaleTimeString([], applyTimeFormat({ hour: 'numeric', minute: '2-digit' }, timeFormat));
  const days = Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000);
  if (days === 0) return `${t('common.today')} ${time}`;
  if (days === 1) return `${t('common.tomorrow')} ${time}`;
  if (days > 1 && days < 7) return `${date.toLocaleDateString([], { weekday: 'short' })} ${time}`;
  return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
}

/** How long until `date`, as "3h 20m", "45m" or "2d 4h". */
export function formatTimeUntil(date: Date, now: Date): string {
  const totalMinutes = Math.max(0, Math.ceil((date.getTime() - now.getTime()) / 60_000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  return `${minutes}m`;
}

const RECENT_KEY = 'bambuddy.queue.recentStartTimes';
const RECENT_MAX = 3;

/** Clock times recently picked, newest first, so the usual ones are one click. */
export function recentStartTimes(): ClockTime[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    if (!Array.isArray(stored)) return [];
    return stored
      .filter((v): v is string => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v))
      .slice(0, RECENT_MAX)
      .map((v) => ({ hours: parseInt(v.slice(0, 2), 10), minutes: parseInt(v.slice(3), 10) }));
  } catch {
    return [];
  }
}

export function rememberStartTime(date: Date): void {
  const key = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const others = recentStartTimes()
    .map(({ hours, minutes }) => `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`)
    .filter((v) => v !== key);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([key, ...others].slice(0, RECENT_MAX)));
  } catch {
    // Private mode or a full store: the chips are a convenience.
  }
}
