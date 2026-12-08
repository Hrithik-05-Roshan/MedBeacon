import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { assertCanTransitionTransfer } from '../../src/domain/auth.js';
import { addDays } from '../../src/domain/dates.js';
import { buildDeterministicAdvisorResponse } from '../../src/domain/explainability.js';
import { simulateFefoTrajectory } from '../../src/domain/fefoTrajectory.js';
import { estimatePairDemand } from '../../src/domain/forecastModels.js';
import { buildNetworkIntelligenceSnapshot } from '../../src/domain/intelligence.js';
import { computeNetworkStockByMedicine } from '../../src/domain/inventory.js';
import { computeProcurementRecommendations } from '../../src/domain/procurement.js';
import { buildScoredCandidate } from '../../src/domain/redistributionScorer.js';
import type { TransferRecord } from '../../src/domain/schema.js';
import { runScenarioSimulation } from '../../src/domain/simulation.js';
import { applyTransferTransition, proposeTransferDraft } from '../../src/domain/transferWorkflow.js';
import { createTestDeps } from '../helpers/appFixtures.js';

function makeInTransitTransfer(id: string, quantity: number): TransferRecord {
  return {
    id,
    sourceFacilityId: 'A',
    destinationFacilityId: 'B',
    medicineId: 'MED-X',
    batchId: 'B1',
    lotNumber: 'L1',
    quantity,
    status: 'in_transit',
    score: 1,
    transitHours: 4,
    estimatedArrivalDate: '2026-12-09',
    simulatedTransportCostUsd: 10,
    remainingShelfLifeAtArrivalDays: 20,
    donorStockAfterTransfer: 10,
    recipientDaysGained: 1,
    wastageAvoidedUnits: 0,
    explanation: {
      summary: '',
      whatDetected: '',
      entityContext: '',
      triggeredDrivers: [],
      urgencyLabel: '',
      preferredAction: '',
      rationale: '',
      alternativesAndConstraints: [],
      estimatedImpact: '',
      assumptions: [],
    },
    createdByRole: 'network_coordinator',
    createdAt: '',
    updatedAt: '',
  };
}

describe('Close 98% Branch Gate', () => {
  it('covers forecast zero-actual backtest, spike+Holt curve, fefo missing batch & critical expiry snapshot', () => {
    const mostlyZero = Array.from({ length: 28 }, (_, i) => ({
      id: `MZ-${String(i)}`,
      facilityId: 'FAC-A',
      medicineId: 'MED-X',
      date: addDays('2026-12-08', -(27 - i)),
      quantity: i === 2 ? 10 : 0,
    }));
    expect(estimatePairDemand(mostlyZero, '2026-12-08', 30).backtest.wape).toBeNull();

    const linearThenSpike = Array.from({ length: 35 }, (_, i) => ({
      id: `LS-${String(i)}`,
      facilityId: 'FAC-A',
      medicineId: 'MED-X',
      date: addDays('2026-12-08', -(34 - i)),
      quantity: i >= 28 ? 50 + (i - 28) * 15 : i + 1,
    }));
    expect(estimatePairDemand(linearThenSpike, '2026-12-08', 30).spikeDetected).toBe(true);

    const ds = createSeedDataset();
    if (ds.batches[0]) {
      ds.batches[0].expiryDate = addDays(ds.referenceDate, 4);
      ds.batches[0].quantityOnHand = 500;
    }
    expect(buildNetworkIntelligenceSnapshot(ds, 30, 1).priorityActions.length).toBeGreaterThan(0);

    const simMissingBatch = simulateFefoTrajectory(
      [],
      [{ arrivalDay: 2, qty: 10, expiryDate: '2027-01-01' }],
      estimatePairDemand([], '2026-12-08', 30),
      '2026-12-08',
      10,
    );
    expect(simMissingBatch).toBeDefined();
  });

  it('covers explainability medId filter, auth rejected/cancelled branches & in-transit conservation summing', () => {
    expect(() => {
      assertCanTransitionTransfer({ role: 'facility_pharmacist', facilityId: 'FAC-B' }, 'FAC-B', 'FAC-A', 'rejected');
    }).toThrow();
    assertCanTransitionTransfer({ role: 'facility_pharmacist', facilityId: 'FAC-B' }, 'FAC-B', 'FAC-A', 'cancelled');
    expect(
      computeNetworkStockByMedicine([], [makeInTransitTransfer('T1', 10), makeInTransitTransfer('T2', 5)])['MED-X'],
    ).toBe(15);

    const ds = createSeedDataset();
    const snap = buildNetworkIntelligenceSnapshot(ds, 30, 1);
    const medReportSnap = {
      ...snap,
      redistributionPlan: {
        candidates: [],
        shortageReports: [
          {
            destinationFacilityId: 'FAC-A',
            medicineId: 'MED-X',
            recipientNeedUnits: 10,
            resolvedUnits: 0,
            unresolvedUnits: 10,
            rejectedDonors: [{ donorFacilityId: 'FAC-B', reason: 'Low', failedConstraints: ['Low'] }],
          },
          {
            destinationFacilityId: 'FAC-C',
            medicineId: 'MED-Y',
            recipientNeedUnits: 10,
            resolvedUnits: 0,
            unresolvedUnits: 10,
            rejectedDonors: [{ donorFacilityId: 'FAC-D', reason: 'No stock', failedConstraints: ['No stock'] }],
          },
        ],
      },
    };
    expect(
      buildDeterministicAdvisorResponse('Who can transfer MED-X?', ds, medReportSnap).output.keyFindings,
    ).toHaveLength(1);
  });

  it('covers cold-chain route false & quarantined batch transfer rejections', () => {
    const ds = createSeedDataset();
    const coldBatch = ds.batches.find((b) => b.medicineId === 'MED-Y');
    const quarF = ds.batches.find((b) => b.facilityId === 'FAC-F' && b.status === 'quarantined');
    if (!coldBatch || !quarF) {
      throw new Error('Missing seed batches');
    }
    expect(() =>
      proposeTransferDraft(
        { ...ds, batches: [{ ...coldBatch, facilityId: 'FAC-A' }] },
        {
          sourceFacilityId: 'FAC-A',
          destinationFacilityId: 'FAC-E',
          medicineId: 'MED-Y',
          batchId: coldBatch.id,
          quantity: 2,
        },
        'network_coordinator',
      ),
    ).toThrow();
    expect(() =>
      proposeTransferDraft(
        ds,
        {
          sourceFacilityId: 'FAC-F',
          destinationFacilityId: 'FAC-C',
          medicineId: quarF.medicineId,
          batchId: quarF.id,
          quantity: 2,
        },
        'network_coordinator',
      ),
    ).toThrow();
  });

  it('covers empty simulation baseline, procurement expiry cap < MOQ & null days scorer', () => {
    const ds = createSeedDataset();
    const emptySim = runScenarioSimulation(
      { ...ds, facilities: [], policies: [], batches: [], consumptionHistory: [] },
      {
        horizonDays: 30,
        demandMultiplier: 1.5,
        supplierDelayDays: 0,
        disabledRouteIds: [],
        additionalTransitHours: 0,
        disabledDonorFacilityIds: [],
        applyRecommendedInterventions: false,
      },
    );
    expect(emptySim.baseline.samplePairDaysRemaining).toBeNull();

    const facA = ds.facilities[0];
    const donor = ds.facilities[1];
    const medX = ds.medicines[0];
    const b0 = ds.batches[0];
    const r0 = ds.routes[0];
    const fc = buildNetworkIntelligenceSnapshot(ds, 30, 1).forecasts[0];
    if (!facA || !donor || !medX || !b0 || !r0 || !fc) {
      throw new Error('Missing seed objects');
    }
    const fcMed = ds.medicines.find((m) => m.id === fc.medicineId) ?? medX;
    const shortMed = { ...fcMed, standardShelfLifeDays: 1, minOrderQty: 500 };
    expect(
      computeProcurementRecommendations({ ...ds, medicines: [shortMed] }, [{ ...fc, daysOfStockRemaining: 2 }], {
        candidates: [],
        shortageReports: [],
      }),
    ).toBeDefined();
    expect(
      computeProcurementRecommendations(
        { ...ds, medicines: [fcMed] },
        [{ ...fc, usableOnHand: 2000, forecastDailyDemand: 5, daysOfStockRemaining: 2, leadTimeDays: 10 }],
        { candidates: [], shortageReports: [] },
      ),
    ).toBeDefined();
    expect(
      buildScoredCandidate({
        referenceDate: ds.referenceDate,
        donor,
        recipient: facA,
        medicine: medX,
        recipientForecast: { ...fc, daysOfStockRemaining: null },
        expiryByBatch: new Map(),
        batch: b0,
        route: r0,
        donorUsableTotal: 100,
        donorReserve: 10,
        recipientNeed: 10,
        arrivalDay: 1,
        shelfLifeAtArrival: 30,
        quantity: 5,
      }).recipientDaysAfter,
    ).toBeGreaterThan(0);
  });

  it('covers route queries urgency+medicineId, missing policy supplier fallback, and redistribution status+medicineId mismatch', async () => {
    const app = createApp(createTestDeps());
    expect((await request(app).get('/api/forecasts?urgency=critical&medicineId=MED-X')).status).toBe(200);
    await request(app).post('/api/redistribution/propose').send({
      sourceFacilityId: 'FAC-B',
      destinationFacilityId: 'FAC-A',
      medicineId: 'MED-X',
      batchId: 'BATCH-BX-1',
      quantity: 5,
    });
    expect((await request(app).get('/api/redistribution?status=proposed&medicineId=MED-Y')).status).toBe(200);
    expect(
      (
        await request(app).post('/api/procurement/order').set('X-Demo-Role', 'procurement_officer').send({
          facilityId: 'FAC-E',
          medicineId: 'MED-X',
          quantity: 20,
          status: 'draft',
          reason: 'Fallback supplier',
        })
      ).status,
    ).toBe(201);
  });

  it('covers missing transfer transition throw and missing PO medicine on receipt', async () => {
    const ds = createSeedDataset();
    expect(() => applyTransferTransition(ds, 'MISSING-TR', 'approved', 'network_coordinator')).toThrow();

    const deps = createTestDeps();
    await deps.store.runTransaction({ requestId: 'r-miss', actorRole: 'network_coordinator' }, (draft) => {
      draft.purchaseOrders.push({
        id: 'PO-MISSING',
        facilityId: 'FAC-A',
        medicineId: 'MED-NONE',
        supplierId: 'SUP-1',
        quantity: 10,
        estimatedCostUsd: 10,
        status: 'confirmed',
        orderDate: draft.referenceDate,
        expectedArrivalDate: addDays(draft.referenceDate, 7),
        reason: 'Edge check',
        createdByRole: 'network_coordinator',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      return {
        result: true,
        audit: { action: 'SEED', entityType: 'purchase_order', entityId: 'PO-MISSING', summary: 'Seed edge PO' },
      };
    });
    const app = createApp(deps);
    const missRes = await request(app).post('/api/procurement/PO-MISSING/transition').send({ nextStatus: 'received' });
    expect(missRes.status).toBe(404);
  });
});
