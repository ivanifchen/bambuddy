import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  parseClockTime,
  nextOccurrence,
  resolveTypedStart,
  formatStartTime,
  formatTimeUntil,
  recentStartTimes,
  rememberStartTime,
} from '../../utils/startTime';

const t = (key: string) => ({ 'common.today': 'Today', 'common.tomorrow': 'Tomorrow' })[key] ?? key;

// Local wall-clock times, so the tests read the same in any timezone.
const at = (day: number, hours: number, minutes = 0) => new Date(2026, 11, day, hours, minutes, 0, 0);

describe('parseClockTime', () => {
  it.each([
    ['9am', 9, 0],
    ['9 AM', 9, 0],
    ['9 a.m.', 9, 0],
    ['1a', 1, 0],
    ['9pm', 21, 0],
    ['9:30pm', 21, 30],
    ['930pm', 21, 30],
    ['12am', 0, 0],
    ['12pm', 12, 0],
    ['21:30', 21, 30],
    ['2130', 21, 30],
    ['0930', 9, 30],
    ['noon', 12, 0],
    ['midnight', 0, 0],
  ])('reads %s as %i:%i', (input, hours, minutes) => {
    expect(parseClockTime(input)).toMatchObject({ hours, minutes });
  });

  it('marks a bare 12-hour hour as ambiguous, and nothing else', () => {
    expect(parseClockTime('9')?.ambiguous).toBe(true);
    expect(parseClockTime('9:30')?.ambiguous).toBe(true);
    expect(parseClockTime('09')?.ambiguous).toBe(false);
    expect(parseClockTime('21')?.ambiguous).toBe(false);
    expect(parseClockTime('9am')?.ambiguous).toBe(false);
  });

  it.each(['', 'soon', '25', '9:75', '13pm', '0am', '9:3'])('rejects %j', (input) => {
    expect(parseClockTime(input)).toBeNull();
  });
});

describe('nextOccurrence', () => {
  it('is today while the time is still ahead', () => {
    expect(nextOccurrence({ hours: 9, minutes: 0 }, at(6, 7))).toEqual(at(6, 9));
  });

  it('is tomorrow once the time has passed', () => {
    expect(nextOccurrence({ hours: 9, minutes: 0 }, at(6, 22))).toEqual(at(7, 9));
    expect(nextOccurrence({ hours: 1, minutes: 0 }, at(6, 22))).toEqual(at(7, 1));
  });

  it('is tomorrow at exactly that time', () => {
    expect(nextOccurrence({ hours: 9, minutes: 0 }, at(6, 9))).toEqual(at(7, 9));
  });
});

describe('resolveTypedStart', () => {
  it('starts at the next 1 AM, tonight', () => {
    expect(resolveTypedStart('1am', at(6, 22), '12h')).toEqual(at(7, 1));
  });

  it('takes whichever of AM and PM comes first for a bare hour in 12-hour time', () => {
    expect(resolveTypedStart('9', at(6, 7), '12h')).toEqual(at(6, 9));
    expect(resolveTypedStart('9', at(6, 12), '12h')).toEqual(at(6, 21));
    expect(resolveTypedStart('9', at(6, 22), '12h')).toEqual(at(7, 9));
  });

  it('reads a bare hour as 24-hour time for a 24-hour reader', () => {
    expect(resolveTypedStart('9', at(6, 12), '24h')).toEqual(at(7, 9));
  });

  it('is null for text that is not a time', () => {
    expect(resolveTypedStart('later', at(6, 12), '12h')).toBeNull();
  });
});

describe('formatStartTime', () => {
  it('names today and tomorrow', () => {
    expect(formatStartTime(at(6, 21), '12h', t, at(6, 12))).toMatch(/^Today 9:00\sPM$/);
    expect(formatStartTime(at(7, 1), '12h', t, at(6, 22))).toMatch(/^Tomorrow 1:00\sAM$/);
  });

  it('names the weekday within the week', () => {
    expect(formatStartTime(at(9, 9), '24h', t, at(6, 12))).toMatch(/^\S+ 09:00$/);
  });
});

describe('formatTimeUntil', () => {
  it('counts hours and minutes, rounding up', () => {
    expect(formatTimeUntil(at(7, 1), new Date(2026, 11, 6, 21, 40, 30))).toBe('3h 20m');
    expect(formatTimeUntil(at(6, 22), at(6, 21, 15))).toBe('45m');
    expect(formatTimeUntil(at(8, 13), at(6, 9))).toBe('2d 4h');
  });
});

describe('recent start times', () => {
  // The test setup stubs localStorage out; give it somewhere to keep things.
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.mocked(localStorage.getItem).mockImplementation((key: string) => store.get(key) ?? null);
    vi.mocked(localStorage.setItem).mockImplementation((key: string, value: string) => {
      store.set(key, value);
    });
  });

  it('keeps the last three distinct clock times, newest first', () => {
    rememberStartTime(at(6, 9));
    rememberStartTime(at(6, 1));
    rememberStartTime(at(7, 9));
    rememberStartTime(at(6, 22, 30));
    rememberStartTime(at(6, 6));
    expect(recentStartTimes()).toEqual([
      { hours: 6, minutes: 0 },
      { hours: 22, minutes: 30 },
      { hours: 9, minutes: 0 },
    ]);
  });

  it('ignores a store it cannot read', () => {
    localStorage.setItem('bambuddy.queue.recentStartTimes', '{oops');
    expect(recentStartTimes()).toEqual([]);
  });
});
