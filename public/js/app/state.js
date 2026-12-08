// @ts-check
/**
 * Client-side simulated role/facility/filter session state store.
 */

import { DEFAULT_HORIZON } from './config.js';

/**
 * Creates observable session state container for workspace controllers.
 */
export function createAppState() {
  /** @type {import('../types.js').SessionState} */
  let state = {
    role: 'network_coordinator',
    facilityId: 'FAC-A',
    horizonDays: DEFAULT_HORIZON,
    searchQuery: '',
  };

  /** @type {Set<(next: import('../types.js').SessionState) => void>} */
  const listeners = new Set();

  return {
    /** @returns {import('../types.js').SessionState} */
    get() {
      return { ...state };
    },
    /** @param {Partial<import('../types.js').SessionState>} patch */
    update(patch) {
      state = { ...state, ...patch };
      for (const listener of listeners) {
        listener({ ...state });
      }
    },
    /** @param {(next: import('../types.js').SessionState) => void} fn */
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
