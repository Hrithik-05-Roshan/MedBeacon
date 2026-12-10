// @ts-check
/**
 * Prototype-safe data guards, own-property lookup, URL sanitization, and CSV escaping.
 */

const FORMULA_CHARS = new Set(['=', '+', '-', '@', '\t', '\r', '\n']);
const PCT_SCALE = 100;
const SAFE_LOCAL_PATH_RE = /^\/(?![/\\])/;

/**
 * Checks whether val is a non-null plain object record.
 * @param {unknown} val
 * @returns {val is Record<string, unknown>}
 */
export function isRecord(val) {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/**
 * Performs an own-property dictionary lookup safely avoiding prototype pollution.
 * @template T
 * @param {Record<string, T>} map
 * @param {string | null | undefined} key
 * @param {T} fallback
 * @returns {T}
 */
export function lookup(map, key, fallback) {
  if (typeof key === 'string' && Object.hasOwn(map, key)) {
    const val = map[key];
    return val !== undefined ? val : fallback;
  }
  return fallback;
}

/**
 * Normalizes an unknown value into an array safely.
 * @template T
 * @param {T[] | readonly T[] | null | undefined} val
 * @returns {T[]}
 */
export function list(val) {
  return Array.isArray(val) ? [...val] : [];
}

/**
 * Coerces an unknown value into a trimmed fallback-safe string.
 * @param {unknown} val
 * @param {string} [fallback]
 * @returns {string}
 */
export function str(val, fallback = '') {
  if (typeof val === 'string') {
    return val;
  }
  if (typeof val === 'number' || typeof val === 'boolean') {
    return String(val);
  }
  return fallback;
}

/**
 * Extracts Error.message when available, otherwise returns a safe contextual fallback.
 * @param {unknown} err
 * @param {string} fallback
 * @returns {string}
 */
export function errorMessage(err, fallback) {
  return err instanceof Error ? err.message : fallback;
}

/**
 * Formats a ratio in [0, 1] as a percentage string.
 * @param {number | null | undefined} ratio
 * @returns {string}
 */
export function percent(ratio) {
  if (typeof ratio !== 'number' || Number.isNaN(ratio)) {
    return 'N/A';
  }
  return `${String(Math.round(ratio * PCT_SCALE))}%`;
}

/**
 * Validates that a URL string is a safe local path or http(s) URL (blocking javascript: / data:).
 * @param {string} url
 * @returns {string}
 */
export function safeHttpUrl(url) {
  const trimmed = url.trim();
  if (SAFE_LOCAL_PATH_RE.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return '/app';
  }
  return '/app';
}

/**
 * Neutralizes potential spreadsheet formula injection in CSV export cells.
 * @param {string | number | boolean | null | undefined} val
 * @returns {string}
 */
export function sanitizeCsvCell(val) {
  const raw = val === null || val === undefined ? '' : String(val);
  const isFormula = FORMULA_CHARS.has(raw.charAt(0)) || FORMULA_CHARS.has(raw.trimStart().charAt(0));
  const safe = isFormula ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return escaped.includes(',') || escaped.includes('"') || escaped.includes('\n') ? `"${escaped}"` : escaped;
}
