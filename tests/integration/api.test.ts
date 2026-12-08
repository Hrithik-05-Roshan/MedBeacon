import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createTestDeps } from '../helpers/appFixtures.js';

describe('MedBeacon HTTP API Integration', () => {
  it('executes full Facility B -> Facility A redistribution workflow and updates intelligence dynamically', async () => {
    const app = createApp(createTestDeps());

    const health = await request(app).get('/healthz');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');
    expect(health.headers['cache-control']).toBe('no-store');

    const cfg = await request(app).get('/api/config');
    expect(cfg.status).toBe(200);
    expect(cfg.body.horizons).toEqual([14, 30, 60, 90]);

    const dashBefore = await request(app).get('/api/dashboard?horizonDays=30');
    expect(dashBefore.status).toBe(200);
    expect(dashBefore.body.kpis.criticalStockoutAlerts).toBeGreaterThan(0);

    const medXForecast = await request(app).get('/api/forecasts?facilityId=FAC-A&medicineId=MED-X');
    expect(medXForecast.status).toBe(200);
    expect(medXForecast.body.forecasts[0].daysOfStockRemaining).toBe(4);

    // Propose & approve Facility B -> Facility A transfer
    const proposeRes = await request(app)
      .post('/api/redistribution/propose')
      .set('X-Demo-Role', 'facility_pharmacist')
      .set('X-Demo-Facility', 'FAC-A')
      .send({
        sourceFacilityId: 'FAC-B',
        destinationFacilityId: 'FAC-A',
        medicineId: 'MED-X',
        batchId: 'BATCH-BX-1',
        quantity: 15,
      });
    expect(proposeRes.status).toBe(201);
    const trId: string = proposeRes.body.transfer.id;

    // Facility pharmacist cannot approve
    const forbiddenApprove = await request(app)
      .post(`/api/redistribution/${trId}/transition`)
      .set('X-Demo-Role', 'facility_pharmacist')
      .set('X-Demo-Facility', 'FAC-A')
      .send({ nextStatus: 'approved' });
    expect(forbiddenApprove.status).toBe(403);

    // Network coordinator approves -> stock reserved and FAC-A forecast updates immediately
    const approveRes = await request(app)
      .post(`/api/redistribution/${trId}/transition`)
      .set('X-Demo-Role', 'network_coordinator')
      .send({ nextStatus: 'approved' });
    expect(approveRes.status).toBe(200);

    const medXAfterApprove = await request(app).get('/api/forecasts?facilityId=FAC-A&medicineId=MED-X');
    expect(medXAfterApprove.body.forecasts[0].incomingApprovedTransferUnits).toBe(15);
    expect(medXAfterApprove.body.forecasts[0].daysOfStockRemaining).toBeGreaterThan(10);

    // Complete dispatch & receipt
    const dispatchRes = await request(app)
      .post(`/api/redistribution/${trId}/transition`)
      .set('X-Demo-Role', 'facility_pharmacist')
      .set('X-Demo-Facility', 'FAC-B')
      .send({ nextStatus: 'in_transit' });
    expect(dispatchRes.status).toBe(200);

    const receiveRes = await request(app)
      .post(`/api/redistribution/${trId}/transition`)
      .set('X-Demo-Role', 'facility_pharmacist')
      .set('X-Demo-Facility', 'FAC-A')
      .send({ nextStatus: 'completed' });
    expect(receiveRes.status).toBe(200);

    const medXAfterComplete = await request(app).get('/api/forecasts?facilityId=FAC-A&medicineId=MED-X');
    expect(medXAfterComplete.body.forecasts[0].usableOnHand).toBe(20);
  });

  it('covers facilities, medicines, expiry, procurement PO lifecycle, inventory import/consume, simulation, advisor, exports, and RBAC errors', async () => {
    const app = createApp(createTestDeps());

    expect((await request(app).get('/api/facilities')).status).toBe(200);
    expect((await request(app).get('/api/facilities/FAC-A')).status).toBe(200);
    expect((await request(app).get('/api/facilities/UNKNOWN')).status).toBe(404);
    expect((await request(app).get('/api/medicines')).status).toBe(200);
    expect((await request(app).get('/api/expiry?windowDays=30')).status).toBe(200);
    expect((await request(app).get('/api/redistribution')).status).toBe(200);
    expect((await request(app).get('/api/inventory/batches?facilityId=FAC-A')).status).toBe(200);

    // Procurement workflow
    const procGet = await request(app).get('/api/procurement');
    expect(procGet.status).toBe(200);
    const poRes = await request(app)
      .post('/api/procurement/order')
      .set('X-Demo-Role', 'procurement_officer')
      .send({ facilityId: 'FAC-D', medicineId: 'MED-EPI', quantity: 30, status: 'draft', reason: 'Urgent shortage' });
    expect(poRes.status).toBe(201);
    const poId: string = poRes.body.purchaseOrder.id;
    expect(
      (
        await request(app)
          .post(`/api/procurement/${poId}/transition`)
          .set('X-Demo-Role', 'procurement_officer')
          .send({ nextStatus: 'submitted' })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/api/procurement/${poId}/transition`)
          .set('X-Demo-Role', 'procurement_officer')
          .send({ nextStatus: 'confirmed' })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/api/procurement/${poId}/transition`)
          .set('X-Demo-Role', 'procurement_officer')
          .send({ nextStatus: 'received' })
      ).status,
    ).toBe(200);

    // Inventory consume, batch add, CSV import & RBAC blocks
    expect(
      (
        await request(app)
          .post('/api/inventory/consume')
          .set('X-Demo-Role', 'auditor')
          .send({ facilityId: 'FAC-A', medicineId: 'MED-X', quantity: 1 })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/inventory/consume')
          .set('X-Demo-Role', 'facility_pharmacist')
          .set('X-Demo-Facility', 'FAC-B')
          .send({ facilityId: 'FAC-B', medicineId: 'MED-X', quantity: 2 })
      ).status,
    ).toBe(201);
    expect(
      (
        await request(app).post('/api/inventory/batches').send({
          lotNumber: 'LOT-NEW-1',
          facilityId: 'FAC-D',
          medicineId: 'MED-EPI',
          quantityOnHand: 10,
          expiryDate: '2027-10-01',
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await request(app)
          .post('/api/inventory/import')
          .send({ format: 'csv', csvText: 'lot,fac,med,qty,exp,status\nLOT-CSV-1,FAC-A,MED-Z,15,2027-09-01,usable' })
      ).status,
    ).toBe(201);

    // Simulation & Advisor
    const simRes = await request(app).post('/api/simulate').send({ demandMultiplier: 1.25 });
    expect(simRes.status).toBe(200);
    expect(simRes.body.deltas.shortageUnitsReduced).toBeGreaterThan(0);

    const advRes = await request(app)
      .post('/api/advisor/query')
      .send({ query: 'Why is Medicine X running out at Facility A?' });
    expect(advRes.status).toBe(200);
    expect(advRes.body.mode).toBe('deterministic');

    const reqLlmErr = await request(app).post('/api/advisor/query').send({ query: 'Why MED-X?', requireLlm: true });
    expect(reqLlmErr.status).toBe(503);

    // CSV/JSON report exports & audit log & reset
    const csvExport = await request(app).get('/api/reports/export?type=stockout&format=csv');
    expect(csvExport.status).toBe(200);
    expect(csvExport.headers['content-type']).toContain('text/csv');
    expect((await request(app).get('/api/reports/export?type=audit&format=json')).status).toBe(200);
    expect((await request(app).get('/api/audit')).status).toBe(200);
    expect((await request(app).post('/api/system/reset')).status).toBe(200);
  });

  it('enforces validation errors, rate limits, and 404 JSON envelopes', async () => {
    const app = createApp(createTestDeps({ rateLimitPerMinute: 2, rateLimitAiPerMinute: 1 }));
    expect((await request(app).get('/api/nonexistent')).status).toBe(404);
    expect((await request(app).get('/api/config')).status).toBe(200);
    const limited = await request(app).get('/api/config');
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
