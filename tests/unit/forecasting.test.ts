import { describe, expect, it } from 'vitest';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { addDays } from '../../src/domain/dates.js';
import { forecastDampedHolt, forecastWma, normalCdf } from '../../src/domain/forecastModels.js';
import { forecastAllPairs, forecastFacilityMedicine } from '../../src/domain/forecasting.js';

describe('Predictive Stockout Intelligence Engine', () => {
  it('computes Facility A Medicine X stockout dynamically in 4 days', () => {
    const dataset = createSeedDataset();
    const forecasts = forecastAllPairs(dataset, 30);
    const facAMedX = forecasts.find((f) => f.facilityId === 'FAC-A' && f.medicineId === 'MED-X');

    expect(facAMedX).toBeDefined();
    expect(facAMedX?.usableOnHand).toBe(5);
    expect(facAMedX?.daysOfStockRemaining).toBe(4);
    expect(facAMedX?.estimatedStockoutDate).toBe(addDays(dataset.referenceDate, 4));
    expect(facAMedX?.urgency).toBe('critical');
    expect(facAMedX?.forecastDailyDemand).toBeGreaterThanOrEqual(1.2);
    expect(facAMedX?.forecastDailyDemand).toBeLessThanOrEqual(1.35);
    expect(facAMedX?.backtest.mae).not.toBeNull();
    expect(facAMedX?.backtest.rmse).not.toBeNull();
    expect(facAMedX?.backtest.wape).not.toBeNull();
    expect(facAMedX?.calibrationMethod).toBe('empirical_residual');
    expect(facAMedX?.stockoutProbability).not.toBeNull();
  });

  it('handles demand spikes, dormant medicines, and insufficient sparse histories gracefully', () => {
    const dataset = createSeedDataset();
    const forecasts = forecastAllPairs(dataset, 30);

    const spike = forecasts.find((f) => f.facilityId === 'FAC-D' && f.medicineId === 'MED-AZI');
    expect(spike?.spikeDetected).toBe(true);
    expect(spike?.spikeRatio).toBeGreaterThanOrEqual(1.35);
    expect(spike?.contributingFactors.some((d) => d.includes('surged above 30-day baseline'))).toBe(true);

    const dormant = forecasts.find((f) => f.facilityId === 'FAC-F' && f.medicineId === 'MED-DORM');
    expect(dormant?.modelUsed).toBe('zero_demand');
    expect(dormant?.daysOfStockRemaining).toBeNull();
    expect(dormant?.estimatedStockoutDate).toBeNull();
    expect(dormant?.urgency).toBe('low');

    const sparse = forecasts.find((f) => f.facilityId === 'FAC-D' && f.medicineId === 'MED-NEW');
    expect(sparse?.modelUsed).toBe('sparse_mean');
    expect(sparse?.dataQuality).toBe('insufficient_history');
    expect(sparse?.stockoutProbability).toBeNull();
    expect(sparse?.calibrationMethod).toBe('insufficient_history');
  });

  it('models FEFO batch expiry cliff causing earlier stockout before naive total/demand', () => {
    const dataset = createSeedDataset();
    // Replace FAC-A MED-X with 50 units expiring in 3 days!
    dataset.batches = dataset.batches.map((b) =>
      b.id === 'BATCH-AX-1' ? { ...b, quantityOnHand: 50, expiryDate: addDays(dataset.referenceDate, 3) } : b,
    );
    const facA = dataset.facilities.find((f) => f.id === 'FAC-A');
    const medX = dataset.medicines.find((m) => m.id === 'MED-X');
    if (!facA || !medX) {
      throw new Error('Missing seed fixture');
    }
    const policy = dataset.policies.find((p) => p.facilityId === 'FAC-A' && p.medicineId === 'MED-X');

    const result = forecastFacilityMedicine(dataset, facA, medX, policy, 30);
    // Naive 50 / 1.25 = 40 days, but FEFO expiry on day 3 destroys remaining stock!
    expect(result.daysOfStockRemaining).toBe(3);
    expect(result.estimatedStockoutDate).toBe(addDays(dataset.referenceDate, 3));
    expect(result.trajectory.some((pt) => pt.expiredOnDay > 0)).toBe(true);
  });

  it('excludes correction records, expired batches, and handles depleted zero-stock pairs', () => {
    const dataset = createSeedDataset();
    dataset.consumptionHistory.push({
      id: 'CORR-1',
      facilityId: 'FAC-A',
      medicineId: 'MED-X',
      date: dataset.referenceDate,
      quantity: 500,
      isCorrection: true,
    });
    dataset.batches = dataset.batches.filter((b) => !(b.facilityId === 'FAC-A' && b.medicineId === 'MED-X'));
    const facA = dataset.facilities.find((f) => f.id === 'FAC-A');
    const medX = dataset.medicines.find((m) => m.id === 'MED-X');
    if (!facA || !medX) {
      throw new Error('Missing seed fixture');
    }
    const policy = dataset.policies.find((p) => p.facilityId === 'FAC-A' && p.medicineId === 'MED-X');

    const res = forecastFacilityMedicine(dataset, facA, medX, policy, 14);
    expect(res.usableOnHand).toBe(0);
    expect(res.daysOfStockRemaining).toBe(0);
    expect(res.urgency).toBe('critical');
    expect(res.forecastDailyDemand).toBeLessThan(2);
  });

  it('computes damped Holt trend and standard normal CDF cleanly', () => {
    expect(forecastWma([])).toBe(0);
    expect(forecastDampedHolt([], 5)).toEqual([0, 0, 0, 0, 0]);
    const trending = Array.from({ length: 30 }, (_, i) => 1 + i * 0.25);
    const holt = forecastDampedHolt(trending, 5);
    expect(holt).toHaveLength(5);
    expect(holt[0]).toBeGreaterThan(7);
    expect(normalCdf(0)).toBeCloseTo(0.5, 4);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 2);
  });
});
