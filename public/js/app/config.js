// @ts-check
/**
 * Public workspace configuration defaults and normalizer.
 */

import { isRecord, list, str } from '../safe.js';

const HORIZON_14 = 14;
const HORIZON_30 = 30;
const HORIZON_60 = 60;
const HORIZON_90 = 90;
const EXPIRY_7 = 7;
const EXPIRY_15 = 15;
const EXPIRY_30 = 30;
const EXPIRY_60 = 60;
const EXPIRY_90 = 90;

const DEFAULT_HORIZON = HORIZON_30;
const HORIZONS_DEFAULT = [HORIZON_14, HORIZON_30, HORIZON_60, HORIZON_90];
const EXPIRY_WINDOWS_DEFAULT = [EXPIRY_7, EXPIRY_15, EXPIRY_30, EXPIRY_60, EXPIRY_90];

/**
 * @typedef {object} PublicConfig
 * @property {string} referenceDate
 * @property {number[]} horizons
 * @property {number[]} expiryWindows
 * @property {boolean} aiAvailable
 * @property {string} simulatedAuthNotice
 */

/**
 * Normalizes /api/config response with safe defaults.
 * @param {unknown} raw
 * @returns {PublicConfig}
 */
export function normalizePublicConfig(raw) {
  if (!isRecord(raw)) {
    return {
      referenceDate: '2026-12-08',
      horizons: [...HORIZONS_DEFAULT],
      expiryWindows: [...EXPIRY_WINDOWS_DEFAULT],
      aiAvailable: false,
      simulatedAuthNotice: 'Simulated RBAC role context for synthetic decision support.',
    };
  }
  const horizons = list(/** @type {number[] | undefined} */ (raw.horizons)).filter((n) => typeof n === 'number');
  const expiryWindows = list(/** @type {number[] | undefined} */ (raw.expiryWindows)).filter(
    (n) => typeof n === 'number',
  );
  return {
    referenceDate: str(raw.referenceDate, '2026-12-08'),
    horizons: horizons.length > 0 ? horizons : [...HORIZONS_DEFAULT],
    expiryWindows: expiryWindows.length > 0 ? expiryWindows : [...EXPIRY_WINDOWS_DEFAULT],
    aiAvailable: Boolean(raw.aiAvailable),
    simulatedAuthNotice: str(raw.simulatedAuthNotice, 'Simulated RBAC role context for synthetic decision support.'),
  };
}

export { DEFAULT_HORIZON };
