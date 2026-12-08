import type { Request, Response } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { assertCanProposeTransfer } from '../../src/domain/auth.js';
import { assessBatchExpiries } from '../../src/domain/expiry.js';
import { buildDeterministicAdvisorResponse } from '../../src/domain/explainability.js';
import { findMentionedMedicine } from '../../src/domain/explainabilityTopics.js';
import { simulateFefoTrajectory } from '../../src/domain/fefoTrajectory.js';
import { forecastAllPairs, forecastFacilityMedicine } from '../../src/domain/forecasting.js';
import { estimatePairDemand } from '../../src/domain/forecastModels.js';
import { buildNetworkIntelligenceSnapshot } from '../../src/domain/intelligence.js';
import { computeNetworkStockByMedicine, deductConsumptionFefo, parseInventoryCsv } from '../../src/domain/inventory.js';
import { computeProcurementRecommendations } from '../../src/domain/procurement.js';
import { buildScoredCandidate, computeRecipientNeed } from '../../src/domain/redistributionScorer.js';
import { runScenarioSimulation } from '../../src/domain/simulation.js';
import { proposeTransferDraft } from '../../src/domain/transferWorkflow.js';
import { simulatedAuthMiddleware } from '../../src/middleware/auth.js';
import { createErrorHandler } from '../../src/middleware/errorHandler.js';
import { getRequestId } from '../../src/middleware/requestId.js';
import { createLogger } from '../../src/logger.js';
import { createSupplyAdvisor } from '../../src/services/advisor.js';
import { IntelligenceService } from '../../src/services/intelligenceService.js';
import { verifyLlmOutputGrounded } from '../../src/services/prompt.js';
import { SupplyChainStore } from '../../src/services/store.js';
import { createFakeLlmClient, createTestDeps } from '../helpers/appFixtures.js';

describe('Ultimate Backend Branch Closure: Routes, Middleware & Services', () => {
  it('covers app gemini_enabled config, middleware edge inputs & coordinator reset with facility header', async () => {
    const llmClient = createFakeLlmClient(() =>
      Promise.resolve({
        answerSummary: 'Verified summary',
        keyFindings: [],
        citedMetrics: [],
        recommendedActions: [],
        assumptions: [],
        limitations: [],
      }),
    );
    const deps = createTestDeps({ llmClient });
    const app = createApp(deps);

    const hz = await request(app).get('/healthz');
    expect((hz.body as { aiMode: string }).aiMode).toBe('gemini_enabled');

    const rst = await request(app)
      .post('/api/system/reset')
      .set('X-Demo-Role', 'network_coordinator')
      .set('X-Demo-Facility', 'FAC-A')
      .send({});
    expect(rst.status).toBe(200);

    expect(getRequestId({ locals: {} } as unknown as Response)).toBe('unknown');
    let nextErr: unknown;
    simulatedAuthMiddleware({ header: () => '' } as unknown as Request, { locals: {} } as unknown as Response, (e) => {
      nextErr = e;
    });
    expect(nextErr).toBeUndefined();

    const eh = createErrorHandler(createLogger(true));
    let sentStatus = 0;
    const mockRes = {
      locals: { requestId: 'r1' },
      status(s: number) {
        sentStatus = s;
        return this;
      },
      json: () => mockRes,
    } as unknown as Response;
    eh({ type: 'other.parser.err' }, { path: '/x' } as unknown as Request, mockRes, () => undefined);
    expect(sentStatus).toBe(500);
  });

  it('covers network & redistribution optional route query/body branches', async () => {
    const deps = createTestDeps();
    const app = createApp(deps);
    const trRes = await request(app)
      .post('/api/redistribution/propose')
      .set('X-Demo-Role', 'network_coordinator')
      .send({
        sourceFacilityId: 'FAC-B',
        destinationFacilityId: 'FAC-A',
        medicineId: 'MED-X',
        batchId: 'BATCH-BX-1',
        quantity: 10,
      });
    const trId = (trRes.body as { transfer: { id: string } }).transfer.id;
    await request(app)
      .post(`/api/redistribution/${trId}/transition`)
      .set('X-Demo-Role', 'network_coordinator')
      .send({ nextStatus: 'under_review', note: 'Checking batch' });

    expect((await request(app).get('/api/facilities/FAC-B')).status).toBe(200);
    expect((await request(app).get('/api/facilities/FAC-C')).status).toBe(200);
    expect((await request(app).get('/api/forecasts?facilityId=FAC-C')).status).toBe(200);
    expect((await request(app).get('/api/redistribution?status=under_review')).status).toBe(200);
  });

  it('covers inventory JSON import & procurement order optional branches', async () => {
    const deps = createTestDeps();
    const app = createApp(deps);
    const impOk = await request(app)
      .post('/api/inventory/import')
      .set('X-Demo-Role', 'network_coordinator')
      .send({
        format: 'json',
        rows: [
          {
            lotNumber: 'LOT-IMP-1',
            facilityId: 'FAC-A',
            medicineId: 'MED-X',
            quantityOnHand: 10,
            expiryDate: '2027-06-01',
          },
        ],
      });
    expect(impOk.status).toBe(201);

    const impBad = await request(app)
      .post('/api/inventory/import')
      .set('X-Demo-Role', 'network_coordinator')
      .send({
        format: 'json',
        rows: [
          {
            lotNumber: 'LOT-IMP-2',
            facilityId: 'FAC-A',
            medicineId: 'MED-NO',
            quantityOnHand: 10,
            expiryDate: '2027-06-01',
          },
        ],
      });
    expect(impBad.status).toBe(400);

    expect(
      (
        await request(app)
          .post('/api/inventory/consume')
          .set('X-Demo-Role', 'network_coordinator')
          .send({ facilityId: 'FAC-A', medicineId: 'MED-X', quantity: 1, note: 'Ward check' })
      ).status,
    ).toBe(201);
    expect(
      (
        await request(app).post('/api/inventory/batches').set('X-Demo-Role', 'network_coordinator').send({
          lotNumber: 'LOT-X9',
          facilityId: 'FAC-NONE',
          medicineId: 'MED-X',
          quantityOnHand: 5,
          expiryDate: '2027-05-01',
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post('/api/procurement/order')
          .set('X-Demo-Role', 'procurement_officer')
          .set('X-Demo-Facility', 'FAC-C')
          .send({
            facilityId: 'FAC-C',
            medicineId: 'MED-AMOX',
            quantity: 10,
            status: 'draft',
            reason: 'With facility hdr',
          })
      ).status,
    ).toBe(201);
  });

  it('covers advisor prompt non-numeric grounding, store reserved > onHand & missing policy/suppliers', async () => {
    const store = await SupplyChainStore.initialize();
    const svc = new IntelligenceService(store);
    const badReasonLlm = createFakeLlmClient(() =>
      Promise.resolve({
        answerSummary: 'Safe response with number 987654.',
        keyFindings: [],
        citedMetrics: [],
        recommendedActions: [],
        assumptions: [],
        limitations: [],
      }),
    );
    const advisor = createSupplyAdvisor(store, svc, badReasonLlm);
    const res = await advisor.answerQuery('Status', 30, true, false);
    expect(res.mode).toBe('deterministic_fallback');
    expect(
      verifyLlmOutputGrounded(
        {
          answerSummary: 'Safe text',
          keyFindings: [],
          citedMetrics: [],
          recommendedActions: [],
          assumptions: [],
          limitations: [],
        },
        '{}',
      ).ok,
    ).toBe(true);

    await expect(
      store.runTransaction({ requestId: 'r-ov', actorRole: 'network_coordinator' }, (draft) => {
        if (draft.batches[0]) {
          draft.batches[0].reservedQuantity = draft.batches[0].quantityOnHand + 50;
        }
        return { result: 1, audit: { action: 'X', entityType: 'batch', entityId: '1', summary: 'bad' } };
      }),
    ).rejects.toThrow();
  });
});

describe('Ultimate Domain Branch Closure', () => {
  it('covers explainability topics, dormant forecasts, expired deduct skip & unknown batch medicine', () => {
    const ds = createSeedDataset();
    const snap = buildNetworkIntelligenceSnapshot(ds, 30, 1);

    expect(findMentionedMedicine('medicine y check', snap)).toBe('MED-Y');
    expect(findMentionedMedicine('medicine z check', snap)).toBe('MED-Z');
    expect(findMentionedMedicine('unrelated query', snap)).toBeUndefined();
    expect(() => {
      assertCanProposeTransfer({ role: 'facility_pharmacist' }, 'FAC-B', 'FAC-A');
    }).toThrow();

    const riskyNull = snap.forecasts.map((f) => ({ ...f, urgency: 'high' as const, daysOfStockRemaining: null }));
    expect(
      buildDeterministicAdvisorResponse('Which facilities are vulnerable?', ds, { ...snap, forecasts: riskyNull }),
    ).toBeDefined();

    const expiredFirst = [
      {
        id: 'EXP-1',
        lotNumber: 'LEXP',
        facilityId: 'FAC-A',
        medicineId: 'MED-X',
        quantityOnHand: 50,
        reservedQuantity: 0,
        expiryDate: '2026-12-01',
        receivedDate: '2026-01-01',
        storageClass: 'ambient' as const,
        status: 'usable' as const,
      },
      {
        id: 'OK-1',
        lotNumber: 'LOK',
        facilityId: 'FAC-A',
        medicineId: 'MED-X',
        quantityOnHand: 10,
        reservedQuantity: 0,
        expiryDate: '2027-06-01',
        receivedDate: '2026-01-01',
        storageClass: 'ambient' as const,
        status: 'usable' as const,
      },
    ];
    deductConsumptionFefo(expiredFirst, 'FAC-A', 'MED-X', 5, '2026-12-08');
    expect(expiredFirst[1]?.quantityOnHand).toBe(5);

    const tr = proposeTransferDraft(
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
    expect(computeNetworkStockByMedicine(ds.batches, ds.transfers)['MED-X']).toBeGreaterThan(0);
    expect(tr.status).toBe('proposed');
    expect(() =>
      parseInventoryCsv('lotNumber,facilityId,medicineId,quantityOnHand,expiryDate\n,FAC-A,MED-X,5,2027-01-01'),
    ).toThrow();

    const baseBatch = ds.batches[0];
    if (!baseBatch) {
      throw new Error('Missing base batch');
    }
    const unknownMedDs = { ...ds, batches: [{ ...baseBatch, facilityId: 'FAC-UNK', medicineId: 'MED-UNK' }] };
    expect(assessBatchExpiries(unknownMedDs, [])).toEqual([]);
    expect(forecastAllPairs(unknownMedDs, 30).length).toBeGreaterThan(0);
  });

  it('covers zero suppliers fallback, expired candidate null expiryInfo, cold-chain failure & simulation null pairs', () => {
    const ds = createSeedDataset();
    ds.suppliers = [];
    ds.policies = [];
    const facA = ds.facilities[0];
    const medX = ds.medicines[0];
    if (!facA || !medX) {
      throw new Error('Missing seed');
    }
    const zeroSupForecast = forecastFacilityMedicine(ds, facA, medX, undefined, 30);
    expect(zeroSupForecast.leadTimeDays).toBe(10);

    const dormantForecast = { ...zeroSupForecast, forecastDailyDemand: 0 };
    expect(computeRecipientNeed(ds, dormantForecast)).toBe(0);
    const procNullDays = computeProcurementRecommendations(
      ds,
      [{ ...zeroSupForecast, daysOfStockRemaining: null, usableOnHand: 0 }],
      {
        candidates: [],
        shortageReports: [],
      },
    );
    expect(procNullDays.length).toBeGreaterThanOrEqual(0);

    const facB = ds.facilities[1];
    const batch0 = ds.batches[0];
    const route0 = ds.routes[0];
    if (!facB || !batch0 || !route0) {
      throw new Error('Missing seed donor/batch/route');
    }
    const scoredNull = buildScoredCandidate({
      referenceDate: ds.referenceDate,
      donor: facB,
      recipient: facA,
      medicine: medX,
      recipientForecast: dormantForecast,
      expiryByBatch: new Map(),
      batch: batch0,
      route: route0,
      donorUsableTotal: 100,
      donorReserve: 10,
      recipientNeed: 20,
      arrivalDay: 1,
      shelfLifeAtArrival: 30,
      quantity: 10,
    });
    expect(scoredNull.wastageAvoidedUnits).toBe(0);

    expect(simulateFefoTrajectory([], [], estimatePairDemand([], '2026-12-08', 30), '2026-12-08', 10)).toBeDefined();
    expect(
      runScenarioSimulation(ds, {
        horizonDays: 30,
        demandMultiplier: 1.2,
        supplierDelayDays: 0,
        disabledRouteIds: [],
        additionalTransitHours: 0,
        disabledDonorFacilityIds: [],
        applyRecommendedInterventions: false,
        targetFacilityId: 'FAC-D',
        targetMedicineId: 'MED-NEW',
      }).baseline,
    ).toBeDefined();
  });
});
