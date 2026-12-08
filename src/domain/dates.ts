/**
 * Pure UTC calendar date arithmetic using ISO YYYY-MM-DD strings.
 * Avoids local timezone and daylight-saving-time off-by-one drift.
 */

const MS_PER_DAY = 86_400_000;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const PAD_TWO = 2;
const PAD_FOUR = 4;
const MAX_EPOCH_CACHE = 4096;

const epochDayCache = new Map<string, number>();

/** Parsed UTC calendar date parts. */
export interface DateParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** Validates and parses a strict YYYY-MM-DD calendar date. */
export function parseIsoDate(isoDate: string): DateParts {
  const match = ISO_DATE_PATTERN.exec(isoDate);
  if (!match) {
    throw new RangeError(`Invalid ISO date format: ${isoDate}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const roundTripMatches = utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day;
  if (!roundTripMatches) {
    throw new RangeError(`Non-existent calendar date: ${isoDate}`);
  }
  return { year, month, day };
}

/** Returns true when value is a valid YYYY-MM-DD calendar date. */
export function isValidIsoDate(value: string): boolean {
  try {
    parseIsoDate(value);
    return true;
  } catch {
    return false;
  }
}

/** Converts an ISO YYYY-MM-DD date string to integer UTC epoch days. */
export function toEpochDay(isoDate: string): number {
  const cached = epochDayCache.get(isoDate);
  if (cached !== undefined) {
    return cached;
  }
  const { year, month, day } = parseIsoDate(isoDate);
  const epoch = Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
  if (epochDayCache.size >= MAX_EPOCH_CACHE) {
    const oldestKey = epochDayCache.keys().next().value;
    if (oldestKey !== undefined) {
      epochDayCache.delete(oldestKey);
    }
  }
  epochDayCache.set(isoDate, epoch);
  return epoch;
}

/** Converts integer UTC epoch days back into an ISO YYYY-MM-DD date string. */
export function fromEpochDay(epochDay: number): string {
  const utc = new Date(epochDay * MS_PER_DAY);
  const year = String(utc.getUTCFullYear()).padStart(PAD_FOUR, '0');
  const month = String(utc.getUTCMonth() + 1).padStart(PAD_TWO, '0');
  const day = String(utc.getUTCDate()).padStart(PAD_TWO, '0');
  return `${year}-${month}-${day}`;
}

/** Adds deltaDays (positive or negative) to an ISO YYYY-MM-DD date string. */
export function addDays(isoDate: string, deltaDays: number): string {
  return fromEpochDay(toEpochDay(isoDate) + Math.trunc(deltaDays));
}

/** Computes whole calendar days from fromIso to toIso (positive when toIso > fromIso). */
export function daysBetween(fromIso: string, toIso: string): number {
  return toEpochDay(toIso) - toEpochDay(fromIso);
}
