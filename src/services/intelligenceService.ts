/**
 * Memoized intelligence snapshot cache invalidated whenever SupplyChainStore.version increments.
 */

import { buildNetworkIntelligenceSnapshot } from '../domain/intelligence.js';
import type { HorizonDays } from '../domain/apiSchema.js';
import type { NetworkIntelligenceSnapshot } from '../domain/intelligenceTypes.js';
import type { SupplyChainStore } from './store.js';

const DEFAULT_HORIZON: HorizonDays = 30;

/** Caches NetworkIntelligenceSnapshot keyed by (store.version, horizonDays). */
export class IntelligenceService {
  private readonly store: SupplyChainStore;
  private cachedVersion = -1;
  private readonly cacheByHorizon = new Map<HorizonDays, NetworkIntelligenceSnapshot>();

  public constructor(store: SupplyChainStore) {
    this.store = store;
  }

  /** Returns a memoized intelligence snapshot for the requested horizon, recomputing only on version change. */
  public getSnapshot(horizonDays: HorizonDays = DEFAULT_HORIZON): NetworkIntelligenceSnapshot {
    const version = this.store.version;
    if (this.cachedVersion !== version) {
      this.cacheByHorizon.clear();
      this.cachedVersion = version;
    }
    const existing = this.cacheByHorizon.get(horizonDays);
    if (existing) {
      return existing;
    }
    const dataset = this.store.getSnapshot();
    const computed = buildNetworkIntelligenceSnapshot(dataset, horizonDays, version);
    this.cacheByHorizon.set(horizonDays, computed);
    return computed;
  }
}
