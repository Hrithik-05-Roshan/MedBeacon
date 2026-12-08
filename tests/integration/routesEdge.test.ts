import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { addDays, daysBetween } from '../../src/domain/dates.js';
import { assessBatchExpiries } from '../../src/domain/expiry.js';
import { buildDeterministicAdvisorResponse } from '../../src/domain/explainability.js';
import { simulateFefoTrajectory } from '../../src/domain/fefoTrajectory.js';
import { forecastFacilityMedicine } from '../../src/domain/forecasting.js';
import { estimatePairDemand } from '../../src/domain/forecastModels.js';
import { buildNetworkIntelligenceSnapshot } from '../../src/domain/intelligence.js';
import { deductConsumptionFefo, parseInventoryCsv, sanitizeCsvCell } from '../../src/domain/inventory.js';
import { computeProcurementRecommendations } from '../../src/domain/procurement.js';
import { computeRedistributionPlan } from '../../src/domain/redistribution.js';
import { runScenarioSimulation } from '../../src/domain/simulation.js';
import { applyTransferTransition, proposeTransferDraft } from '../../src/domain/transferWorkflow.js';
import { createTestDeps } from '../helpers/appFixtures.js';

describe('API Route Edge Cases, Reports & Domain Corner Coverage', () => {
  it('exports CSV and JSON across all report types and validates query inputs', async () => {
    const deps = createTestDeps();
    const app = createApp(deps);

    const types = ['stockout', 'expiry', 'transfers', 'procurement', 'audit'] as const;
    for (const t of types) {
      const jsonRes = await request(app).get(`/api/reports/export?type=${t}&format=json`);
      expect(jsonRes.status).toBe(200);
      const csvRes = await request(app).get(`/api/reports/export?type=${t}&format=csv`);
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers['content-type']).toContain('text/csv');
    }
    expect((await request(app).get('/api/reports/export?type=bogus')).status).toBe(400);
    expect((await request(app).get('/api/meta/openapi')).status).toBe(404);
    expect((await request(app).get('/api/facilities/UNKNOWN')).status).toBe(404);
  });

  it('exercises inventory and procurement validation and filter branches', async () => {
    const deps = createTestDeps();
    const app = createApp(deps);
    expect((await request(app).get('/api/expiry?windowDays=14&facilityId=FAC-B')).status).toBe(200);
    expect((await request(app).get('/api/forecasts?horizonDays=90&facilityId=FAC-A')).status).toBe(200);
    expect((await request(app).get('/api/inventory/batches?facilityId=FAC-B&medicineId=MED-X')).status).toBe(200);

    const badImport = await request(app)
      .post('/api/inventory/import')
      .set('X-Demo-Role', 'network_coordinator')
      .send({ format: 'csv', csvText: '' });
    expect(badImport.status).toBe(400);

    const badJsonImp = await request(app)
      .post('/api/inventory/import')
      .set('X-Demo-Role', 'network_coordinator')
      .send({ format: 'json', rows: [] });
    expect(badJsonImp.status).toBe(400);

    const unknownFac = await request(app)
      .post('/api/inventory/consume')
      .set('X-Demo-Role', 'network_coordinator')
      .send({ facilityId: 'FAC-NONE', medicineId: 'MED-X', quantity: 5 });
    expect(unknownFac.status).toBe(404);

    const badSupplier = await request(app)
      .post('/api/procurement/order')
      .set('X-Demo-Role', 'procurement_officer')
      .send({
        facilityId: 'FAC-A',
        medicineId: 'MED-X',
        supplierId: 'SUP-MISSING',
        quantity: 20,
        status: 'draft',
        reason: 'Test error path',
      });
    expect(badSupplier.status).toBe(404);

    const badTransfer = await request(app)
      .post('/api/redistribution/TR-MISSING/transition')
      .set('X-Demo-Role', 'network_coordinator')
      .send({ nextStatus: 'approved' });
    expect(badTransfer.status).toBe(404);
  });

  it('handles domain dates, CSV safety, zero-history forecasts, and expiry classification', () => {
    const ds = createSeedDataset();
    expect(() => addDays('bad-date', 1)).toThrow();
    expect(daysBetween('2026-12-08', '2026-12-10')).toBe(2);
    expect(sanitizeCsvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(() =>
      parseInventoryCsv('facilityId,medicineId,lotNumber,quantityOnHand,expiryDate\nFAC-A,MED-X,LOT,abc,2027-01-01'),
    ).toThrow();
    expect(() => {
      deductConsumptionFefo([], 'FAC-A', 'MED-X', 5, '2026-12-08');
    }).toThrow();

    const zeroHist = estimatePairDemand([], '2026-12-08', 30);
    expect(zeroHist.forecastDailyDemand).toBe(0);
    expect(simulateFefoTrajectory([], [], zeroHist, '2026-12-08', 30).daysOfStockRemaining).toBeNull();

    const expiredBatches = ds.batches.filter((b) => b.status === 'expired');
    const assess = assessBatchExpiries({ ...ds, batches: expiredBatches }, []);
    expect(assess[0]?.category).toBe('expired_exclude');
  });

  it('exercises transfer cancellation, zero-demand planning, explainability, and isolated simulation modes', () => {
    const ds = createSeedDataset();
    const facA = ds.facilities.find((f) => f.id === 'FAC-A');
    const medD = ds.medicines.find((m) => m.id === 'MED-DORM');
    if (!facA || !medD) {
      throw new Error('Missing FAC-A or MED-DORM');
    }
    const zeroForecast = forecastFacilityMedicine(ds, facA, medD, undefined, 30);
    expect(zeroForecast.urgency).toBe('low');

    const tr = proposeTransferDraft(
      ds,
      {
        sourceFacilityId: 'FAC-B',
        destinationFacilityId: 'FAC-A',
        medicineId: 'MED-X',
        batchId: 'BATCH-BX-1',
        quantity: 10,
      },
      'network_coordinator',
    );
    applyTransferTransition(ds, tr.id, 'approved', 'network_coordinator');
    applyTransferTransition(ds, tr.id, 'cancelled', 'network_coordinator');
    expect(() => applyTransferTransition(ds, tr.id, 'approved', 'network_coordinator')).toThrow();

    const snap = buildNetworkIntelligenceSnapshot(ds, 30, 1);
    const plan = computeRedistributionPlan(ds, [zeroForecast], []);
    expect(computeProcurementRecommendations(ds, [zeroForecast], plan)).toHaveLength(0);
    expect(buildDeterministicAdvisorResponse('unknown topic query', ds, snap)).toBeDefined();

    const sim = runScenarioSimulation(ds, {
      demandMultiplier: 1.5,
      supplierDelayDays: 7,
      disabledRouteIds: ['ROUTE-B-A'],
      additionalTransitHours: 0,
      disabledDonorFacilityIds: [],
      applyRecommendedInterventions: false,
      horizonDays: 30,
    });
    expect(sim.simulated.totalShortageUnits).toBeGreaterThanOrEqual(sim.baseline.totalShortageUnits);
  });
});
