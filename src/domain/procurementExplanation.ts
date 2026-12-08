/**
 * Grounded explanation builders for intelligent procurement recommendations.
 */

import type { ProcurementRecommendation, RedistributionPlan } from './intelligenceTypes.js';
import type { DecisionExplanation, Medicine } from './schema.js';

/** Summarizes how planned inter-facility redistribution reduces or cannot cover demand. */
export function buildRedistributionContextText(
  plan: RedistributionPlan,
  coveredByRedistribution: number,
  facilityId: string,
  medicineId: string,
): string {
  if (coveredByRedistribution > 0) {
    return `Partially mitigated by ${String(coveredByRedistribution)} units via planned inter-facility redistribution.`;
  }
  const report = plan.shortageReports.find(
    (r) => r.destinationFacilityId === facilityId && r.medicineId === medicineId,
  );
  if (report && report.rejectedDonors.length > 0) {
    const sample = report.rejectedDonors
      .slice(0, 2)
      .map((d) => `${d.donorFacilityId}: ${d.reason}`)
      .join('; ');
    return `No eligible redistribution donor (${sample}).`;
  }
  return 'No surplus donor stock available across network facilities.';
}

/** Builds structured DecisionExplanation for a deduplicated procurement recommendation. */
export function buildProcurementExplanation(rec: {
  facilityId: string;
  medicine: Medicine;
  inventoryPosition: number;
  reorderPoint: number;
  coveredByRedistribution: number;
  recommendedOrderQty: number;
  estimatedCostUsd: number;
  urgency: ProcurementRecommendation['urgency'];
  redistributionEvaluation: string;
  suggestedOrderDate: string;
}): DecisionExplanation {
  return {
    summary: `Recommend ordering ${String(rec.recommendedOrderQty)} ${rec.medicine.unitOfMeasure} of ${rec.medicine.name} for ${rec.facilityId}.`,
    whatDetected: `Effective inventory position (${String(rec.inventoryPosition + rec.coveredByRedistribution)}) below reorder point (${String(rec.reorderPoint)})`,
    entityContext: `${rec.facilityId} · ${rec.medicine.name} (${rec.medicine.strength})`,
    triggeredDrivers: [
      `Current net position: ${String(rec.inventoryPosition)} units; redistribution covers: ${String(rec.coveredByRedistribution)} units`,
      `Reorder point (lead-time demand + safety stock): ${String(rec.reorderPoint)} units`,
      rec.redistributionEvaluation,
    ],
    urgencyLabel: rec.urgency.toUpperCase(),
    preferredAction: `Place simulated PO for ${String(rec.recommendedOrderQty)} ${rec.medicine.unitOfMeasure} (${rec.suggestedOrderDate}).`,
    rationale:
      'Triggered only after netting confirmed POs, approved transfers, and valid redistribution offers to avoid duplicate orders.',
    alternativesAndConstraints: [],
    estimatedImpact: `Simulated procurement cost $${String(rec.estimatedCostUsd)} restores full lead-time and safety buffer.`,
    assumptions: ['Order quantity capped against shelf-life absorption velocity to avoid future expiry wastage.'],
  };
}
