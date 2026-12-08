import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { addDays, toEpochDay } from '../../src/domain/dates.js';
import { forecastDampedHolt, forecastWma } from '../../src/domain/forecastModels.js';
import { forecastAllPairs, forecastFacilityMedicine } from '../../src/domain/forecasting.js';
import { buildNetworkIntelligenceSnapshot } from '../../src/domain/intelligence.js';
import { computeNetworkStockByMedicine, deductConsumptionFefo, isBatchUsable } from '../../src/domain/inventory.js';
import { buildPairMaps, computeRecipientNeed } from '../../src/domain/redistributionScorer.js';
import type { HealthcareFacility, SupplyChainDataset, TransportationRoute } from '../../src/domain/schema.js';
import { applyTransferTransition, proposeTransferDraft } from '../../src/domain/transferWorkflow.js';

function createSeededPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function buildTenXStressDataset(): SupplyChainDataset {
  const base = createSeedDataset();
  const facilities: HealthcareFacility[] = [];
  const policies = [];
  const batches = [];
  const consumptionHistory = [];
  const routes: TransportationRoute[] = [];

  for (let copy = 0; copy < 10; copy += 1) {
    const suffix = copy === 0 ? '' : `-S${String(copy)}`;
    for (const f of base.facilities) {
      facilities.push({ ...f, id: `${f.id}${suffix}`, code: `${f.code}${suffix}` });
    }
    for (const p of base.policies) {
      policies.push({ ...p, facilityId: `${p.facilityId}${suffix}` });
    }
    for (const b of base.batches) {
      batches.push({ ...b, id: `${b.id}${suffix}`, facilityId: `${b.facilityId}${suffix}` });
    }
    for (const c of base.consumptionHistory) {
      consumptionHistory.push({ ...c, id: `${c.id}${suffix}`, facilityId: `${c.facilityId}${suffix}` });
    }
    for (const r of base.routes) {
      routes.push({
        ...r,
        id: `${r.id}${suffix}`,
        fromFacilityId: `${r.fromFacilityId}${suffix}`,
        toFacilityId: `${r.toFacilityId}${suffix}`,
      });
    }
  }
  return { ...base, facilities, policies, batches, consumptionHistory, routes };
}

describe('Mathematical Verification, 3-Facility Scenario, Invariants & 10x Scalability', () => {
  it('matches hand-derived WMA-14 and Damped Holt formulas analytically', () => {
    expect(forecastWma([10, 20, 30])).toBeCloseTo(140 / 6, 8);
    expect(forecastWma([])).toBe(0);

    const holt = forecastDampedHolt([10, 12, 14], 2);
    expect(holt[0]).toBeCloseTo(14.78320765, 6);
    expect(holt[1]).toBeGreaterThan(Number(holt[0]));
  });

  it('verifies canonical 3-facility demo scenario (FAC-A shortage, FAC-B expiring surplus, non-usable exclusion)', () => {
    const ds = createSeedDataset();
    const snap = buildNetworkIntelligenceSnapshot(ds, 30, 1);

    const facAMedX = snap.forecasts.find((f) => f.facilityId === 'FAC-A' && f.medicineId === 'MED-X');
    expect(facAMedX?.urgency).toBe('critical');
    expect(facAMedX?.daysOfStockRemaining).toBe(4);

    const facBExpiring = snap.expiryAssessments.find((e) => e.batchId === 'BATCH-BX-1');
    expect(facBExpiring?.category).toBe('near_expiry');
    expect(facBExpiring?.unitsAtRisk).toBe(18);

    const nonUsable = ds.batches.filter((b) => !isBatchUsable(b, ds.referenceDate));
    expect(nonUsable.length).toBeGreaterThanOrEqual(3);
    for (const b of nonUsable) {
      expect(snap.redistributionPlan.candidates.some((c) => c.batchId === b.id)).toBe(false);
    }

    const topCand = snap.redistributionPlan.candidates[0];
    expect(topCand?.sourceFacilityId).toBe('FAC-B');
    expect(topCand?.destinationFacilityId).toBe('FAC-A');
    expect(topCand?.medicineId).toBe('MED-X');
    expect(topCand?.quantity).toBe(15);
    expect(Number(topCand?.donorStockAfterTransfer)).toBeGreaterThanOrEqual(Number(topCand?.donorRequiredReserve));
  });

  it('produces bit-identical results between indexed forecastAllPairs and unindexed single-pair evaluations', () => {
    const ds = createSeedDataset();
    const pendingTr = proposeTransferDraft(
      ds,
      {
        sourceFacilityId: 'FAC-B',
        destinationFacilityId: 'FAC-A',
        medicineId: 'MED-X',
        batchId: 'BATCH-BX-1',
        quantity: 5,
      },
      'network_coordinator',
    );
    const approvedTr = proposeTransferDraft(
      ds,
      {
        sourceFacilityId: 'FAC-B',
        destinationFacilityId: 'FAC-A',
        medicineId: 'MED-X',
        batchId: 'BATCH-BX-2',
        quantity: 6,
      },
      'network_coordinator',
    );
    applyTransferTransition(ds, approvedTr.id, 'approved', 'network_coordinator');
    expect(pendingTr.status).toBe('proposed');

    const indexed = forecastAllPairs(ds, 30);
    const policyMap = new Map(ds.policies.map((p) => [`${p.facilityId}::${p.medicineId}`, p]));
    const facMap = new Map(ds.facilities.map((f) => [f.id, f]));
    const medMap = new Map(ds.medicines.map((m) => [m.id, m]));

    for (const f of indexed) {
      const fac = facMap.get(f.facilityId);
      const med = medMap.get(f.medicineId);
      if (!fac || !med) {
        throw new Error('Missing entity');
      }
      const unindexed = forecastFacilityMedicine(ds, fac, med, policyMap.get(`${f.facilityId}::${f.medicineId}`), 30);
      expect(f).toEqual(unindexed);
    }
    const facAMedX = indexed.find((f) => f.facilityId === 'FAC-A' && f.medicineId === 'MED-X');
    if (!facAMedX) {
      throw new Error('Missing FAC-A MED-X forecast');
    }
    const maps = buildPairMaps(ds, indexed, []);
    expect(computeRecipientNeed(ds, facAMedX)).toBe(computeRecipientNeed(ds, facAMedX, maps.pendingTransfersByPair));
  });

  it('preserves supply-chain safety and mass-conservation invariants across 25 randomized simulation seeds', () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const rand = createSeededPrng(seed);
      const ds = createSeedDataset();
      for (const b of ds.batches) {
        if (b.status === 'usable') {
          b.quantityOnHand = Math.max(b.reservedQuantity + 5, Math.floor(b.quantityOnHand * (0.5 + rand() * 1.4)));
        }
      }
      const beforeMedX = computeNetworkStockByMedicine(ds.batches, ds.transfers)['MED-X'] ?? 0;
      deductConsumptionFefo(ds.batches, 'FAC-B', 'MED-X', 3, ds.referenceDate);
      expect(computeNetworkStockByMedicine(ds.batches, ds.transfers)['MED-X']).toBe(beforeMedX - 3);

      const snap = buildNetworkIntelligenceSnapshot(ds, 30, seed);
      for (const cand of snap.redistributionPlan.candidates) {
        expect(cand.donorStockAfterTransfer).toBeGreaterThanOrEqual(cand.donorRequiredReserve);
        const donorBatch = ds.batches.find((b) => b.id === cand.batchId);
        expect(donorBatch ? isBatchUsable(donorBatch, ds.referenceDate) : false).toBe(true);
      }

      const first = snap.redistributionPlan.candidates[0];
      if (first) {
        const beforeTotal = computeNetworkStockByMedicine(ds.batches, ds.transfers)[first.medicineId] ?? 0;
        const tr = proposeTransferDraft(
          ds,
          {
            sourceFacilityId: first.sourceFacilityId,
            destinationFacilityId: first.destinationFacilityId,
            medicineId: first.medicineId,
            batchId: first.batchId,
            quantity: first.quantity,
          },
          'network_coordinator',
        );
        applyTransferTransition(ds, tr.id, 'approved', 'network_coordinator');
        applyTransferTransition(ds, tr.id, 'in_transit', 'network_coordinator');
        applyTransferTransition(ds, tr.id, 'completed', 'network_coordinator');
        expect(computeNetworkStockByMedicine(ds.batches, ds.transfers)[first.medicineId]).toBe(beforeTotal);
      }
    }
  });

  it('keeps bounded epoch-day cache valid and completes 10x stress intelligence computation well under budget', () => {
    for (let i = 0; i < 4250; i += 1) {
      const iso = addDays('2020-01-01', i);
      expect(toEpochDay(iso)).toBe(toEpochDay('2020-01-01') + i);
    }

    const stressDs = buildTenXStressDataset();
    expect(stressDs.facilities).toHaveLength(60);
    expect(stressDs.consumptionHistory.length).toBeGreaterThanOrEqual(15000);

    const t0 = performance.now();
    const snap = buildNetworkIntelligenceSnapshot(stressDs, 30, 1);
    const elapsedMs = performance.now() - t0;

    expect(snap.forecasts).toHaveLength(220);
    expect(elapsedMs).toBeLessThan(2000);
  });
});
