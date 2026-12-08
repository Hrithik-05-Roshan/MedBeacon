import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  fromEpochDay,
  isValidIsoDate,
  parseIsoDate,
  toEpochDay,
} from '../../src/domain/dates.js';

describe('UTC calendar date arithmetic', () => {
  it('parses valid calendar dates and rejects invalid dates', () => {
    expect(parseIsoDate('2026-12-08')).toEqual({ year: 2026, month: 12, day: 8 });
    expect(isValidIsoDate('2026-02-28')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('not-a-date')).toBe(false);
    expect(() => parseIsoDate('2026-02-30')).toThrow(RangeError);
    expect(() => parseIsoDate('2026-13-01')).toThrow(RangeError);
    expect(() => parseIsoDate('12-08-2026')).toThrow(RangeError);
  });

  it('maintains zero DST off-by-one drift across year and DST boundaries', () => {
    const spring = '2026-03-07';
    expect(addDays(spring, 2)).toBe('2026-03-09');
    expect(daysBetween(spring, '2026-03-09')).toBe(2);

    const yearEnd = '2026-12-30';
    expect(addDays(yearEnd, 5)).toBe('2027-01-04');
    expect(daysBetween(yearEnd, '2027-01-04')).toBe(5);
    expect(daysBetween('2026-12-08', '2026-12-04')).toBe(-4);

    const epoch = toEpochDay('2026-12-08');
    expect(fromEpochDay(epoch)).toBe('2026-12-08');
  });
});
