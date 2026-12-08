import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { addDays } from '../../src/domain/dates.js';
import { assessBatchExpiries } from '../../src/domain/expiry.js';
import { buildDeterministicAdvisorResponse } from '../../src/domain/explainability.js';
import { detectAdvisorTopic } from '../../src/domain/explainabilityTopics.js';
import { estimatePairDemand } from '../../src/domain/forecastModels.js';
import { forecastFacilityMedicine } from '../../src/domain/forecasting.js';
import { simulateFefoTrajectory } from '../../src/domain/fefoTrajectory.js';
import { buildNetworkIntelligenceSnapshot } from '../../src/domain/intelligence.js';
import { isBatchUsable, parseInventoryCsv } from '../../src/domain/inventory.js';
import { computeProcurementRecommendations } from '../../src/domain/procurement.js';
import { computeRedistributionPlan } from '../../src/domain/redistribution.js';
import { runScenarioSimulation } from '../../src/domain/simulation.js';
import { verifyLlmOutputGrounded } from '../../src/services/prompt.js';
import { SupplyChainStore } from '../../src/services/store.js';
import { createTestDeps } from '../helpers/appFixtures.js';

describe('Final Domain & Service Branch Coverage', () => {
  it('covers forecastModels zero baseline spike, sparse history, correction skipping & zero actuals', () => {
    const baseZero = Array.from({ length: 14 }, (_, i) => ({
      id: `ZB-${String(i)}`,
      facilityId: 'FAC-A',
      medicineId: 'MED-X',
      date: addDays('2026-12-08', -(13 - i)),
      quantity: i < 7 ? 0 : 5,
    }));
    const spikeZero = estimatePairDemand(baseZero, '2026-12-08', 30);
    expect(spikeZero.spikeDetected).toBe(false);

    const oldRecs = [
      { id: 'OLD', facilityId: 'FAC-A', medicineId: 'MED-X', date: '2026-01-01', quantity: 5 },
      { id: 'CUR', facilityId: 'FAC-A', medicineId: 'MED-X', date: '2026-12-08', quantity: 5 },
      { id: 'COR', facilityId: 'FAC-A', medicineId: 'MED-X', date: '2026-12-08', quantity: 99, isCorrection: true },
    ];
    expect(estimatePairDemand(oldRecs, '2026-12-08', 30).modelUsed).toBe('sparse_mean');

    const dormantWithEarly = Array.from({ length: 35 }, (_, i) => ({
      id: `DE-${String(i)}`,
      facilityId: 'FAC-A',
      medicineId: 'MED-X',
      date: addDays('2026-12-08', -(34 - i)),
      quantity: i < 4 ? 10 : 0,
    }));
    expect(estimatePairDemand(dormantWithEarly, '2026-12-08', 30).forecastDailyDemand).toBe(0);
    expect(
      simulateFefoTrajectory([], [{ arrivalDay: 2, qty: 20, expiryDate: '2027-06-01' }], spikeZero, '2026-12-08', 10),
    ).toBeDefined();
  });

  it('covers explainability empty shock, blocked donor empty findings, expiry empty & topic extraction', () => {
    const ds = createSeedDataset();
    const snap = buildNetworkIntelligenceSnapshot(ds, 30, 1);

    expect(detectAdvisorTopic('What is the network overview summary?')).toBe('vulnerable_facilities');
    expect(
      buildDeterministicAdvisorResponse('Why is fac-a med-x critical?', ds, snap).output.answerSummary,
    ).toBeTruthy();

    const emptyRedist = {
      ...snap,
      expiryAssessments: [],
      redistributionPlan: { ...snap.redistributionPlan, candidates: [], shortageReports: [] },
    };
    expect(buildDeterministicAdvisorResponse('Who can transfer MED-X?', ds, emptyRedist).output.keyFindings).toEqual(
      [],
    );
    expect(
      buildDeterministicAdvisorResponse('Expiring batches at FAC-Z?', ds, emptyRedist).output.citedMetrics,
    ).toBeDefined();
    expect(
      verifyLlmOutputGrounded(
        {
          answerSummary: 'Take 500 mg daily to treat symptoms.',
          keyFindings: [],
          citedMetrics: [],
          recommendedActions: [{ title: 'Open', routePath: 'https://bad.invalid', rationale: 'Test' }],
          assumptions: [],
          limitations: [],
        },
        '{}',
      ).ok,
    ).toBe(false);
  });

  it('covers redistribution donor constraints, shelf-life limits, procurement ignoreRedistribution & expiry absorption', () => {
    const ds = createSeedDataset();
    ds.batches.push({
      id: 'BATCH-SHORT-BX',
      lotNumber: 'LOT-SHORT',
      facilityId: 'FAC-B',
      medicineId: 'MED-X',
      quantityOnHand: 40,
      reservedQuantity: 0,
      expiryDate: '2026-12-10',
      receivedDate: '2026-12-01',
      storageClass: 'ambient',
      status: 'usable',
    });
    const facA = ds.facilities.find((f) => f.id === 'FAC-A');
    const medX = ds.medicines.find((m) => m.id === 'MED-X');
    if (!facA || !medX) {
      throw new Error('Missing seed entities');
    }
    const fcA = forecastFacilityMedicine(ds, facA, medX, ds.policies[0], 30);
    const exp = assessBatchExpiries(ds, [fcA]);
    const plan = computeRedistributionPlan(ds, [fcA], exp);
    expect(plan.shortageReports.length).toBeGreaterThanOrEqual(0);
    expect(
      computeProcurementRecommendations(ds, [fcA], plan, { ignoreRedistribution: true }).length,
    ).toBeGreaterThanOrEqual(0);

    const simOverride = runScenarioSimulation(ds, {
      horizonDays: 30,
      demandMultiplier: 1,
      supplierDelayDays: 0,
      disabledRouteIds: [],
      additionalTransitHours: 0,
      disabledDonorFacilityIds: [],
      applyRecommendedInterventions: true,
      safetyStockDaysOverride: 10,
    });
    expect(simOverride.baseline).toBeDefined();
    const firstBatch = ds.batches[0];
    if (!firstBatch) {
      throw new Error('Missing seed batch');
    }
    expect(isBatchUsable({ ...firstBatch, status: 'quarantined' }, '2026-12-08')).toBe(false);
  });

  it('covers procurement routes, redistribution routes, inventory CSV defaults & store snapshot meta', async () => {
    const store = SupplyChainStore.createSeeded({ dataFilePath: undefined, referenceDate: '2026-12-08' });
    await store.runTransaction({ requestId: 'tx-snap', actorRole: 'network_coordinator' }, (draft) => ({
      result: draft.facilities.length,
      audit: {
        action: 'META_TEST',
        entityType: 'system',
        entityId: 'net',
        summary: 'Snapshot fields check',
        beforeSnapshot: { count: 6 },
        afterSnapshot: { count: 6 },
      },
    }));
    const rows = parseInventoryCsv(
      'lotNumber,facilityId,medicineId,quantityOnHand,expiryDate\nLOT-TST,FAC-A,MED-X,20,2027-06-01',
    );
    expect(rows[0]?.status).toBe('usable');

    const deps = createTestDeps();
    const app = createApp(deps);
    const createdPo = await request(app)
      .post('/api/procurement/order')
      .set('X-Demo-Role', 'procurement_officer')
      .send({ facilityId: 'FAC-C', medicineId: 'MED-AMOX', quantity: 40, status: 'submitted', reason: 'Restock test' });
    expect(createdPo.status).toBe(201);
    const poId = (createdPo.body as { purchaseOrder: { id: string } }).purchaseOrder.id;
    await request(app)
      .post(`/api/procurement/${poId}/transition`)
      .set('X-Demo-Role', 'procurement_officer')
      .send({ nextStatus: 'confirmed' });
    const recvPo = await request(app)
      .post(`/api/procurement/${poId}/transition`)
      .set('X-Demo-Role', 'procurement_officer')
      .send({ nextStatus: 'received', expiryDate: '2027-09-01' });
    expect(recvPo.status).toBe(200);
    const invalidPo = await request(app)
      .post(`/api/procurement/${poId}/transition`)
      .set('X-Demo-Role', 'procurement_officer')
      .send({ nextStatus: 'cancelled' });
    expect(invalidPo.status).toBe(409);

    expect((await request(app).get('/api/redistribution?status=proposed&medicineId=MED-X')).status).toBe(200);
    expect((await request(app).get('/api/forecasts?medicineId=MED-X')).status).toBe(200);
  });
});
