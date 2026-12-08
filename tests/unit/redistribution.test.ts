import { describe, expect, it } from 'vitest';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { addDays } from '../../src/domain/dates.js';
import { assessBatchExpiries } from '../../src/domain/expiry.js';
import { forecastAllPairs } from '../../src/domain/forecasting.js';
import { computeNetworkStockByMedicine } from '../../src/domain/inventory.js';
import { computeRedistributionPlan } from '../../src/domain/redistribution.js';
import { applyTransferTransition, proposeTransferDraft } from '../../src/domain/transferWorkflow.js';

describe('Smart Resource Redistribution Engine', () => {
  it('recommends Facility B (BATCH-BX-1) -> Facility A (15 units) while preserving donor safety stock', () => {
    const dataset = createSeedDataset();
    const forecasts = forecastAllPairs(dataset, 30);
    const expiries = assessBatchExpiries(dataset, forecasts);
    const plan = computeRedistributionPlan(dataset, forecasts, expiries);

    const medXTransfer = plan.candidates.find(
      (c) => c.sourceFacilityId === 'FAC-B' && c.destinationFacilityId === 'FAC-A' && c.medicineId === 'MED-X',
    );
    expect(medXTransfer).toBeDefined();
    expect(medXTransfer?.batchId).toBe('BATCH-BX-1');
    expect(medXTransfer?.quantity).toBe(15);
    expect(medXTransfer?.donorStockAfterTransfer).toBeGreaterThanOrEqual(medXTransfer?.donorRequiredReserve ?? 0);
    expect(medXTransfer?.wastageAvoidedUnits).toBe(15);
    expect(medXTransfer?.constraints.every((ch) => ch.passed)).toBe(true);

    // Facility C has 20 units vs 36 reserve -> explicitly rejected
    const facXReport = plan.shortageReports.find(
      (r) => r.destinationFacilityId === 'FAC-A' && r.medicineId === 'MED-X',
    );
    expect(facXReport?.rejectedDonors.some((d) => d.donorFacilityId === 'FAC-C')).toBe(true);
  });

  it('rejects cold-chain transfer on non-cold-chain route and documents failure', () => {
    const dataset = createSeedDataset();
    const forecasts = forecastAllPairs(dataset, 30);
    const expiries = assessBatchExpiries(dataset, forecasts);
    const plan = computeRedistributionPlan(dataset, forecasts, expiries);

    const oxyToFacE = plan.candidates.find((c) => c.destinationFacilityId === 'FAC-E' && c.medicineId === 'MED-OXY');
    expect(oxyToFacE).toBeUndefined();

    const oxyReport = plan.shortageReports.find(
      (r) => r.destinationFacilityId === 'FAC-E' && r.medicineId === 'MED-OXY',
    );
    expect(oxyReport?.unresolvedUnits).toBeGreaterThan(0);
    expect(
      oxyReport?.rejectedDonors.some((d) => d.donorFacilityId === 'FAC-A' && d.reason.includes('Cold-chain')),
    ).toBe(true);
  });

  it('prevents double allocation when multiple facilities compete for the same donor batch', () => {
    const dataset = createSeedDataset();
    // Create a second critical shortage of MED-Z at FAC-E while FAC-A and FAC-B compete for FAC-C
    dataset.batches = dataset.batches.map((b) => (b.id === 'BATCH-CZ-1' ? { ...b, quantityOnHand: 42 } : b));
    const forecasts = forecastAllPairs(dataset, 30);
    const expiries = assessBatchExpiries(dataset, forecasts);
    const plan = computeRedistributionPlan(dataset, forecasts, expiries);

    const batchAllocated = new Map<string, number>();
    for (const c of plan.candidates) {
      batchAllocated.set(c.batchId, (batchAllocated.get(c.batchId) ?? 0) + c.quantity);
    }
    for (const [batchId, qty] of batchAllocated.entries()) {
      const batch = dataset.batches.find((b) => b.id === batchId);
      expect(qty).toBeLessThanOrEqual((batch?.quantityOnHand ?? 0) - (batch?.reservedQuantity ?? 0));
    }
  });

  it('rejects batches with insufficient remaining shelf life at arrival', () => {
    const dataset = createSeedDataset();
    dataset.batches = dataset.batches.map((b) =>
      b.id === 'BATCH-BX-1' ? { ...b, expiryDate: addDays(dataset.referenceDate, 4) } : b,
    );
    const forecasts = forecastAllPairs(dataset, 30);
    const expiries = assessBatchExpiries(dataset, forecasts);
    const plan = computeRedistributionPlan(dataset, forecasts, expiries);

    const bx1Used = plan.candidates.find((c) => c.batchId === 'BATCH-BX-1');
    expect(bx1Used).toBeUndefined();
  });

  it('enforces transfer state machine, reservation release on cancel, and strict inventory conservation', () => {
    const dataset = createSeedDataset();
    const initialTotals = computeNetworkStockByMedicine(dataset.batches, dataset.transfers);

    const tr = proposeTransferDraft(
      dataset,
      {
        sourceFacilityId: 'FAC-B',
        destinationFacilityId: 'FAC-A',
        medicineId: 'MED-X',
        batchId: 'BATCH-BX-1',
        quantity: 15,
      },
      'network_coordinator',
    );
    expect(tr.status).toBe('proposed');

    // Invalid jump straight to completed throws
    expect(() => applyTransferTransition(dataset, tr.id, 'completed', 'network_coordinator')).toThrow();

    applyTransferTransition(dataset, tr.id, 'under_review', 'facility_pharmacist');
    applyTransferTransition(dataset, tr.id, 'approved', 'network_coordinator');
    const sourceBatchAfterApprove = dataset.batches.find((b) => b.id === 'BATCH-BX-1');
    expect(sourceBatchAfterApprove?.reservedQuantity).toBe(15);
    expect(computeNetworkStockByMedicine(dataset.batches, dataset.transfers)).toEqual(initialTotals);

    applyTransferTransition(dataset, tr.id, 'in_transit', 'facility_pharmacist');
    expect(sourceBatchAfterApprove?.quantityOnHand).toBe(25);
    expect(sourceBatchAfterApprove?.reservedQuantity).toBe(0);
    expect(computeNetworkStockByMedicine(dataset.batches, dataset.transfers)).toEqual(initialTotals);

    applyTransferTransition(dataset, tr.id, 'completed', 'facility_pharmacist');
    expect(computeNetworkStockByMedicine(dataset.batches, dataset.transfers)).toEqual(initialTotals);

    // Cancellation after approval releases reservation
    const tr2 = proposeTransferDraft(
      dataset,
      {
        sourceFacilityId: 'FAC-B',
        destinationFacilityId: 'FAC-A',
        medicineId: 'MED-X',
        batchId: 'BATCH-BX-1',
        quantity: 5,
      },
      'network_coordinator',
    );
    applyTransferTransition(dataset, tr2.id, 'approved', 'network_coordinator');
    expect(sourceBatchAfterApprove?.reservedQuantity).toBe(5);
    applyTransferTransition(dataset, tr2.id, 'cancelled', 'network_coordinator');
    expect(sourceBatchAfterApprove?.reservedQuantity).toBe(0);
  });
});
