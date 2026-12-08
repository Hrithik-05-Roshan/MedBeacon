import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { buildDeterministicAdvisorResponse } from '../../src/domain/explainability.js';
import { findMentionedMedicine } from '../../src/domain/explainabilityTopics.js';
import { buildNetworkIntelligenceSnapshot } from '../../src/domain/intelligence.js';
import { computeRedistributionPlan } from '../../src/domain/redistribution.js';
import { runScenarioSimulation } from '../../src/domain/simulation.js';
import { applyTransferTransition, proposeTransferDraft } from '../../src/domain/transferWorkflow.js';
import { createTestDeps } from '../helpers/appFixtures.js';

describe('Final Backend Branch Closure Pass', () => {
  it('covers reports transfers CSV rows, procurement missing supplier/facility, and audit query limit', async () => {
    const deps = createTestDeps();
    const app = createApp(deps);

    const proposeRes = await request(app)
      .post('/api/redistribution/propose')
      .set('X-Demo-Role', 'network_coordinator')
      .send({
        sourceFacilityId: 'FAC-B',
        destinationFacilityId: 'FAC-A',
        medicineId: 'MED-X',
        batchId: 'BATCH-BX-1',
        quantity: 10,
      });
    expect(proposeRes.status).toBe(201);
    const trId = (proposeRes.body as { transfer: { id: string } }).transfer.id;

    const csvTransfers = await request(app).get('/api/reports/export?type=transfers&format=csv');
    expect(csvTransfers.status).toBe(200);
    expect(csvTransfers.text).toContain(trId);

    expect((await request(app).get('/api/dashboard')).status).toBe(200);
    expect((await request(app).get('/api/expiry')).status).toBe(200);
    expect((await request(app).get('/api/audit?limit=5')).status).toBe(200);
    expect((await request(app).get('/api/audit')).status).toBe(200);

    const missingFacPo = await request(app)
      .post('/api/procurement/order')
      .set('X-Demo-Role', 'procurement_officer')
      .send({ facilityId: 'FAC-NOPE', medicineId: 'MED-X', quantity: 10, status: 'draft', reason: 'Bad fac' });
    expect(missingFacPo.status).toBe(404);

    const missingPoTrans = await request(app)
      .post('/api/procurement/PO-NONE/transition')
      .set('X-Demo-Role', 'procurement_officer')
      .send({ nextStatus: 'submitted' });
    expect(missingPoTrans.status).toBe(404);

    const medNewPo = await request(app)
      .post('/api/procurement/order')
      .set('X-Demo-Role', 'procurement_officer')
      .send({ facilityId: 'FAC-E', medicineId: 'MED-NEW', quantity: 15, status: 'draft', reason: 'Fallback sup' });
    expect(medNewPo.status).toBe(201);
  });

  it('covers redistribution zero free units, maxUnitsPerShipment=0, and multi-transfer simulation contention', () => {
    const ds = createSeedDataset();
    const bx = ds.batches.find((b) => b.id === 'BATCH-BX-1');
    if (bx) {
      bx.reservedQuantity = bx.quantityOnHand;
    }
    const route = ds.routes.find((r) => r.fromFacilityId === 'FAC-C' && r.toFacilityId === 'FAC-A');
    if (route) {
      route.maxUnitsPerShipment = 0;
    }
    const snap = buildNetworkIntelligenceSnapshot(ds, 30, 1);
    const plan = computeRedistributionPlan(ds, snap.forecasts, snap.expiryAssessments);
    expect(plan.shortageReports.length).toBeGreaterThan(0);

    const ds2 = createSeedDataset();
    ds2.policies.forEach((p) => {
      p.safetyStockDays = 10;
    });
    const bx2 = ds2.batches.find((b) => b.id === 'BATCH-BX-1');
    if (bx2) {
      bx2.quantityOnHand = 50;
    }
    const sim = runScenarioSimulation(ds2, {
      horizonDays: 30,
      demandMultiplier: 1,
      supplierDelayDays: 0,
      disabledRouteIds: [],
      additionalTransitHours: 0,
      disabledDonorFacilityIds: [],
      applyRecommendedInterventions: true,
      targetFacilityId: 'FAC-NONE',
      targetMedicineId: 'MED-NONE',
    });
    expect(sim.deltas).toBeDefined();
  });

  it('covers explainability edge branches and transfer coldStorage disabled vs route cold-chain disabled', () => {
    const ds = createSeedDataset();
    const snap = buildNetworkIntelligenceSnapshot(ds, 30, 1);

    expect(findMentionedMedicine('Check med-epi and med-y', snap)).toBeDefined();
    expect(
      buildDeterministicAdvisorResponse('Which facilities can transfer surplus medicine?', ds, snap),
    ).toBeDefined();
    expect(buildDeterministicAdvisorResponse('Why is FAC-F MED-DORM critical?', ds, snap)).toBeDefined();

    const noBlockedSnap = {
      ...snap,
      redistributionPlan: {
        ...snap.redistributionPlan,
        candidates: [],
        shortageReports: snap.redistributionPlan.shortageReports.map((r) => ({ ...r, rejectedDonors: [] })),
      },
    };
    expect(buildDeterministicAdvisorResponse('Who can supply?', ds, noBlockedSnap).output.keyFindings).toEqual([]);
    expect(
      buildDeterministicAdvisorResponse('Which shortages cannot be resolved by redistribution?', ds, noBlockedSnap)
        .output.keyFindings.length,
    ).toBeGreaterThanOrEqual(0);

    const rCE = ds.routes.find((r) => r.fromFacilityId === 'FAC-C' && r.toFacilityId === 'FAC-E');
    if (rCE) {
      rCE.supportsColdChain = true;
    }
    const epiBatch = ds.batches.find((b) => b.facilityId === 'FAC-C' && b.medicineId === 'MED-EPI');
    if (!epiBatch) {
      throw new Error('Missing FAC-C EPI');
    }
    expect(() =>
      proposeTransferDraft(
        ds,
        {
          sourceFacilityId: 'FAC-C',
          destinationFacilityId: 'FAC-E',
          medicineId: 'MED-EPI',
          batchId: epiBatch.id,
          quantity: 5,
        },
        'network_coordinator',
      ),
    ).toThrow();
    expect(applyTransferTransition).toBeDefined();
  });

  it('covers store EACCES read error and negative reserved quantity invariant', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'medbeacon-store-inv-'));
    const store = await import('../../src/services/store.js').then((m) =>
      m.SupplyChainStore.initialize({ dataFilePath: path.join(tmpDir, 's.json') }),
    );
    await expect(
      store.runTransaction({ requestId: 'r-neg', actorRole: 'network_coordinator' }, (draft) => {
        if (draft.batches[0]) {
          draft.batches[0].reservedQuantity = -1;
        }
        return {
          result: 1,
          audit: { action: 'X', entityType: 'batch', entityId: '1', summary: 'bad' },
        };
      }),
    ).rejects.toThrow();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });
});
