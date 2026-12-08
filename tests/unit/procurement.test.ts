import { describe, expect, it } from 'vitest';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { assessBatchExpiries } from '../../src/domain/expiry.js';
import { forecastAllPairs } from '../../src/domain/forecasting.js';
import { computeProcurementRecommendations } from '../../src/domain/procurement.js';
import { computeRedistributionPlan } from '../../src/domain/redistribution.js';

describe('Intelligent Procurement Planning Engine', () => {
  it('generates IMMEDIATE order for non-redistributable shortages while deduplicating covered items and confirmed POs', () => {
    const dataset = createSeedDataset();
    const forecasts = forecastAllPairs(dataset, 30);
    const expiries = assessBatchExpiries(dataset, forecasts);
    const plan = computeRedistributionPlan(dataset, forecasts, expiries);
    const recs = computeProcurementRecommendations(dataset, forecasts, plan);

    // MED-EPI at FAC-D has zero donors -> urgent IMMEDIATE procurement order
    const epiFacD = recs.find((r) => r.facilityId === 'FAC-D' && r.medicineId === 'MED-EPI');
    expect(epiFacD).toBeDefined();
    expect(epiFacD?.suggestedOrderDate).toBe('IMMEDIATE');
    expect(epiFacD?.recommendedOrderQty).toBeGreaterThanOrEqual(20);
    expect(epiFacD?.coveredByRedistributionUnits).toBe(0);

    // MED-OXY at FAC-E failed cold-chain redistribution -> procurement generated
    const oxyFacE = recs.find((r) => r.facilityId === 'FAC-E' && r.medicineId === 'MED-OXY');
    expect(oxyFacE).toBeDefined();
    expect(oxyFacE?.redistributionEvaluation).toContain('Cold-chain');

    // MED-X at FAC-A is resolved by FAC-B redistribution -> NO duplicate PO!
    const medXFacA = recs.find((r) => r.facilityId === 'FAC-A' && r.medicineId === 'MED-X');
    expect(medXFacA).toBeUndefined();

    // MED-AMOX at FAC-C already has confirmed PO-SEED-1 -> NO duplicate PO!
    const amoxFacC = recs.find((r) => r.facilityId === 'FAC-C' && r.medicineId === 'MED-AMOX');
    expect(amoxFacC).toBeUndefined();
  });

  it('orders Medicine X for Facility A when redistribution deduction is explicitly disabled', () => {
    const dataset = createSeedDataset();
    const forecasts = forecastAllPairs(dataset, 30);
    const expiries = assessBatchExpiries(dataset, forecasts);
    const plan = computeRedistributionPlan(dataset, forecasts, expiries);
    const recs = computeProcurementRecommendations(dataset, forecasts, plan, { ignoreRedistribution: true });

    const medXFacA = recs.find((r) => r.facilityId === 'FAC-A' && r.medicineId === 'MED-X');
    expect(medXFacA).toBeDefined();
    expect(medXFacA?.coveredByRedistributionUnits).toBe(0);
    expect(medXFacA?.recommendedOrderQty).toBeGreaterThanOrEqual(20);
  });
});
