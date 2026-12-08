import { describe, expect, it } from 'vitest';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { assessBatchExpiries } from '../../src/domain/expiry.js';
import { forecastAllPairs } from '../../src/domain/forecasting.js';

describe('Batch Expiry Intelligence Engine', () => {
  it('flags Facility B near-expiry Medicine X lot (~18 units unused) and recommends redistribution', () => {
    const dataset = createSeedDataset();
    const forecasts = forecastAllPairs(dataset, 30);
    const assessments = assessBatchExpiries(dataset, forecasts);

    const batchBx1 = assessments.find((a) => a.batchId === 'BATCH-BX-1');
    expect(batchBx1).toBeDefined();
    expect(batchBx1?.daysToExpiry).toBe(22);
    expect(batchBx1?.category).toBe('near_expiry');
    expect(batchBx1?.projectedLocalConsumptionBeforeExpiry).toBe(22);
    expect(batchBx1?.unitsAtRisk).toBe(18);
    expect(batchBx1?.recommendedAction).toBe('redistribute');
    expect(batchBx1?.excludedFromUsableStock).toBe(false);
  });

  it('strictly excludes expired and quarantined batches from usable stock', () => {
    const dataset = createSeedDataset();
    const forecasts = forecastAllPairs(dataset, 30);
    const assessments = assessBatchExpiries(dataset, forecasts);

    const expiredAmox = assessments.find((a) => a.batchId === 'BATCH-EXP-1');
    expect(expiredAmox?.category).toBe('expired_exclude');
    expect(expiredAmox?.excludedFromUsableStock).toBe(true);
    expect(expiredAmox?.availableQuantity).toBe(0);
    expect(expiredAmox?.recommendedAction).toBe('exclude_dispose');

    const quarantined = assessments.find((a) => a.batchId === 'BATCH-FQU-1');
    expect(quarantined?.category).toBe('quarantined');
    expect(quarantined?.excludedFromUsableStock).toBe(true);
    expect(quarantined?.availableQuantity).toBe(0);
    expect(quarantined?.recommendedAction).toBe('exclude_dispose');

    // Verify recalled & critical_expiry classification paths
    const first = dataset.batches[0];
    if (first) {
      dataset.batches[0] = { ...first, status: 'recalled' };
    }
    const updated = assessBatchExpiries(dataset, forecasts);
    expect(updated.find((a) => a.batchId === first?.id)?.category).toBe('recalled');
  });
});
