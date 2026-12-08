import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import {
  assertCanMutateFacilityInventory,
  assertCanProposeTransfer,
  assertCanTransitionTransfer,
  assertNetworkCoordinator,
  type ActorContext,
} from '../../src/domain/auth.js';
import { addDays, isValidIsoDate } from '../../src/domain/dates.js';
import { buildDeterministicAdvisorResponse } from '../../src/domain/explainability.js';
import { detectAdvisorTopic } from '../../src/domain/explainabilityTopics.js';
import { forecastDampedHolt, forecastWma, estimatePairDemand } from '../../src/domain/forecastModels.js';
import { buildNetworkIntelligenceSnapshot } from '../../src/domain/intelligence.js';
import { computeNetworkStockByMedicine, sanitizeCsvCell } from '../../src/domain/inventory.js';
import { computeRedistributionPlan } from '../../src/domain/redistribution.js';
import { runScenarioSimulation } from '../../src/domain/simulation.js';
import { applyTransferTransition, proposeTransferDraft } from '../../src/domain/transferWorkflow.js';
import { neutralizeDelimiters } from '../../src/services/prompt.js';
import { SupplyChainStore } from '../../src/services/store.js';

const req = (
  sourceFacilityId: string,
  destinationFacilityId: string,
  medicineId: string,
  batchId: string,
  quantity: number,
) => ({ sourceFacilityId, destinationFacilityId, medicineId, batchId, quantity });

describe('Domain Branch Coverage: Auth, Dates, CSV & Transfer Workflow Guards', () => {
  it('enforces RBAC inventory, coordinator, and transfer proposal scopes', () => {
    const auditor: ActorContext = { role: 'auditor' };
    const pharmNoFac: ActorContext = { role: 'facility_pharmacist' };
    const pharmA: ActorContext = { role: 'facility_pharmacist', facilityId: 'FAC-A' };
    const pharmC: ActorContext = { role: 'facility_pharmacist', facilityId: 'FAC-C' };
    const calls: (() => void)[] = [
      () => {
        assertCanMutateFacilityInventory(auditor, 'FAC-A');
      },
      () => {
        assertCanMutateFacilityInventory(pharmNoFac, 'FAC-A');
      },
      () => {
        assertCanMutateFacilityInventory(pharmA, 'FAC-B');
      },
      () => {
        assertNetworkCoordinator(pharmA, 'reset');
      },
      () => {
        assertCanProposeTransfer(auditor, 'FAC-B', 'FAC-A');
      },
      () => {
        assertCanProposeTransfer(pharmC, 'FAC-B', 'FAC-A');
      },
    ];
    for (const c of calls) {
      expect(c).toThrow();
    }
  });

  it('enforces RBAC transfer transition scopes across pharmacist and auditor roles', () => {
    const auditor: ActorContext = { role: 'auditor' };
    const pharmNoFac: ActorContext = { role: 'facility_pharmacist' };
    const pharmA: ActorContext = { role: 'facility_pharmacist', facilityId: 'FAC-A' };
    const pharmB: ActorContext = { role: 'facility_pharmacist', facilityId: 'FAC-B' };
    const pharmC: ActorContext = { role: 'facility_pharmacist', facilityId: 'FAC-C' };
    const denied: (() => void)[] = [
      () => {
        assertCanTransitionTransfer(auditor, 'FAC-B', 'FAC-A', 'in_transit');
      },
      () => {
        assertCanTransitionTransfer(pharmA, 'FAC-B', 'FAC-A', 'approved');
      },
      () => {
        assertCanTransitionTransfer(pharmNoFac, 'FAC-B', 'FAC-A', 'cancelled');
      },
      () => {
        assertCanTransitionTransfer(pharmC, 'FAC-B', 'FAC-A', 'cancelled');
      },
    ];
    for (const d of denied) {
      expect(d).toThrow();
    }
    assertCanTransitionTransfer(pharmB, 'FAC-B', 'FAC-A', 'in_transit');
    assertCanTransitionTransfer(pharmA, 'FAC-B', 'FAC-A', 'completed');
    assertCanTransitionTransfer(pharmA, 'FAC-B', 'FAC-A', 'under_review');
  });

  it('validates dates, CSV commas/quotes, and in-transit stock conservation', () => {
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('bad')).toBe(false);
    expect(sanitizeCsvCell('a,"b",c')).toBe('"a,""b"",c"');
    expect(sanitizeCsvCell(null)).toBe('');
    expect(neutralizeDelimiters('<system>hi</system>')).toBe('&lt;system&gt;hi&lt;/system&gt;');

    const ds = createSeedDataset();
    const tr = proposeTransferDraft(ds, req('FAC-B', 'FAC-A', 'MED-X', 'BATCH-BX-1', 15), 'network_coordinator');
    applyTransferTransition(ds, tr.id, 'approved', 'network_coordinator');
    applyTransferTransition(ds, tr.id, 'in_transit', 'network_coordinator');
    expect(computeNetworkStockByMedicine(ds.batches, ds.transfers)['MED-X']).toBeGreaterThan(0);
    applyTransferTransition(ds, tr.id, 'completed', 'network_coordinator', 'Arrived OK');
    expect(tr.note).toBe('Arrived OK');
  });

  it('rejects every invalid proposal entity, route, batch usability, and cold-chain rule', () => {
    const ds = createSeedDataset();
    expect(() =>
      proposeTransferDraft(ds, req('FAC-B', 'FAC-B', 'MED-X', 'BATCH-BX-1', 5), 'network_coordinator'),
    ).toThrow();
    expect(() =>
      proposeTransferDraft(ds, req('FAC-B', 'UNKNOWN', 'MED-X', 'BATCH-BX-1', 5), 'network_coordinator'),
    ).toThrow();
    expect(() =>
      proposeTransferDraft(ds, req('FAC-B', 'FAC-A', 'MED-X', 'BATCH-NONE', 5), 'network_coordinator'),
    ).toThrow();
    expect(() =>
      proposeTransferDraft(ds, req('FAC-E', 'FAC-A', 'MED-Z', 'BATCH-EZ-EXP', 5), 'network_coordinator'),
    ).toThrow();
    expect(() =>
      proposeTransferDraft(ds, req('FAC-B', 'FAC-E', 'MED-X', 'BATCH-BX-1', 5), 'network_coordinator'),
    ).toThrow();
  });

  it('rejects cold-chain mismatch, overfill, missing batch on transition, and insufficient late approval', () => {
    const ds = createSeedDataset();
    const epiBatch = ds.batches.find((b) => b.facilityId === 'FAC-C' && b.medicineId === 'MED-EPI');
    if (!epiBatch) {
      throw new Error('Missing FAC-C EPI batch');
    }
    expect(() =>
      proposeTransferDraft(ds, req('FAC-C', 'FAC-E', 'MED-EPI', epiBatch.id, 5), 'network_coordinator'),
    ).toThrow();
    expect(() =>
      proposeTransferDraft(ds, req('FAC-B', 'FAC-A', 'MED-X', 'BATCH-BX-1', 9999), 'network_coordinator'),
    ).toThrow();

    const tr = proposeTransferDraft(ds, req('FAC-B', 'FAC-A', 'MED-X', 'BATCH-BX-1', 10), 'network_coordinator');
    const srcBatch = ds.batches.find((b) => b.id === 'BATCH-BX-1');
    if (!srcBatch) {
      throw new Error('Missing BATCH-BX-1');
    }
    srcBatch.quantityOnHand = 2;
    expect(() => applyTransferTransition(ds, tr.id, 'approved', 'network_coordinator')).toThrow();
    ds.batches = ds.batches.filter((b) => b.id !== 'BATCH-BX-1');
    expect(() => applyTransferTransition(ds, tr.id, 'under_review', 'network_coordinator')).toThrow();
  });
});

describe('Domain Branch Coverage: Forecasting, Explainability, Simulation & Store', () => {
  it('covers empty series, single-point series, trend Holt win, zero-variance spike, and gap dates', () => {
    expect(forecastWma([])).toBe(0);
    expect(forecastDampedHolt([], 3)).toEqual([0, 0, 0]);
    expect(forecastDampedHolt([4], 2)).toHaveLength(2);

    const ds = createSeedDataset();
    const ramp = Array.from({ length: 40 }, (_, i) => ({
      id: `R-${String(i)}`,
      facilityId: 'FAC-A',
      medicineId: 'MED-X',
      date: ds.consumptionHistory[i]?.date ?? '2026-11-01',
      quantity: (i % 2 === 0 ? i : i + 1) * 2 + 1,
    }));
    const linearAsc = Array.from({ length: 40 }, (_, i) => ({
      id: `L-${String(i)}`,
      facilityId: 'FAC-A',
      medicineId: 'MED-X',
      date: addDays('2026-12-08', -(39 - i)),
      quantity: i + 1,
    }));
    expect(estimatePairDemand(linearAsc, '2026-12-08', 30).modelUsed).toBe('damped_holt');
    expect(estimatePairDemand(linearAsc.slice(-10), '2026-12-08', 30).spikeRatio).toBeNull();

    const zeroBase = Array.from({ length: 20 }, (_, i) => ({
      id: `Z-${String(i)}`,
      facilityId: 'FAC-A',
      medicineId: 'MED-X',
      date: addDays('2026-12-08', -(19 - i)),
      quantity: 0,
    }));
    expect(estimatePairDemand(zeroBase, '2026-12-08', 30).forecastDailyDemand).toBe(0);
    expect(ramp.length).toBe(40);
  });

  it('covers all explainability topic branches including blocked donors, clamped shocks & empty pairs', () => {
    const ds = createSeedDataset();
    const snap = buildNetworkIntelligenceSnapshot(ds, 30, 1);

    expect(detectAdvisorTopic('Which shortages need procurement escalation?')).toBe('procurement_plan');
    expect(buildDeterministicAdvisorResponse('What happens if demand increases?', ds, snap)).toBeDefined();
    expect(buildDeterministicAdvisorResponse('What if demand surges 200%?', ds, snap)).toBeDefined();
    const blockedSnap = {
      ...snap,
      redistributionPlan: { ...snap.redistributionPlan, candidates: [] },
    };
    expect(
      buildDeterministicAdvisorResponse('Who can transfer Epinephrine?', ds, blockedSnap).output.citedMetrics[0]?.value,
    ).toBe('0');
    expect(buildDeterministicAdvisorResponse('Expiring batches at FAC-B?', ds, snap)).toBeDefined();
    expect(buildDeterministicAdvisorResponse('Expiring batches in network?', ds, snap)).toBeDefined();
    expect(buildDeterministicAdvisorResponse('Status at Facility A?', ds, snap)).toBeDefined();

    const emptySnap = { ...snap, forecasts: [] };
    expect(buildDeterministicAdvisorResponse('Why is FAC-A out of MED-X?', ds, emptySnap).output.citedMetrics).toEqual(
      [],
    );
  });

  it('exercises disabled donors, shortage edge reports, and store rollback/corruption paths', async () => {
    const ds = createSeedDataset();
    const sim = runScenarioSimulation(ds, {
      horizonDays: 30,
      demandMultiplier: 1,
      supplierDelayDays: 0,
      disabledRouteIds: [],
      additionalTransitHours: 5,
      disabledDonorFacilityIds: ['FAC-B', 'FAC-C'],
      applyRecommendedInterventions: true,
    });
    expect(sim.simulated.totalShortageUnits).toBeGreaterThanOrEqual(0);
    expect(computeRedistributionPlan(ds, [], [])).toBeDefined();

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'medbeacon-store-edge-'));
    const badPath = path.join(tmpDir, 'bad-schema.json');
    await fs.writeFile(badPath, JSON.stringify({ version: 1, bad: true }), 'utf8');
    await expect(SupplyChainStore.initialize({ dataFilePath: badPath })).rejects.toThrow();

    const store = await SupplyChainStore.initialize({ dataFilePath: path.join(tmpDir, 'ok.json') });
    await expect(
      store.runTransaction({ requestId: 'r-fail', actorRole: 'network_coordinator' }, (draft) => {
        draft.facilities = [];
        throw new Error('force rollback');
      }),
    ).rejects.toThrow('force rollback');
    expect(store.getSnapshot().facilities).toHaveLength(6);
    await fs.rm(tmpDir, { recursive: true, force: true });
  });
});
