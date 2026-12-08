/**
 * Redistribution optimization and procurement planning output types.
 */

import type { DecisionExplanation, UrgencyTier } from './schema.js';

/** Outcome of evaluating one hard constraint during donor matching. */
export interface ConstraintCheckResult {
  readonly constraint: string;
  readonly passed: boolean;
  readonly detail: string;
}

/** Disqualified donor explanation for full redistribution transparency. */
export interface RejectedDonorCandidate {
  readonly donorFacilityId: string;
  readonly reason: string;
  readonly failedConstraints: readonly string[];
}

/** Scored, constraint-verified candidate transfer proposal. */
export interface RedistributionCandidate {
  readonly candidateId: string;
  readonly sourceFacilityId: string;
  readonly destinationFacilityId: string;
  readonly medicineId: string;
  readonly batchId: string;
  readonly lotNumber: string;
  readonly quantity: number;
  readonly score: number;
  readonly transitHours: number;
  readonly arrivalDay: number;
  readonly estimatedArrivalDate: string;
  readonly simulatedTransportCostUsd: number;
  readonly remainingShelfLifeAtArrivalDays: number;
  readonly donorStockBeforeTransfer: number;
  readonly donorRequiredReserve: number;
  readonly donorStockAfterTransfer: number;
  readonly recipientDaysBefore: number | null;
  readonly recipientDaysAfter: number;
  readonly recipientDaysGained: number;
  readonly wastageAvoidedUnits: number;
  readonly wastageAvoidedUsd: number;
  readonly arrivesAfterStockoutWarning: boolean;
  readonly constraints: readonly ConstraintCheckResult[];
  readonly explanation: DecisionExplanation;
}

/** Recipient shortage summary including unresolved gaps and disqualified donors. */
export interface RedistributionShortageReport {
  readonly destinationFacilityId: string;
  readonly medicineId: string;
  readonly recipientNeedUnits: number;
  readonly resolvedUnits: number;
  readonly unresolvedUnits: number;
  readonly rejectedDonors: readonly RejectedDonorCandidate[];
}

/** Complete output of the smart redistribution engine. */
export interface RedistributionPlan {
  readonly candidates: readonly RedistributionCandidate[];
  readonly shortageReports: readonly RedistributionShortageReport[];
}

/** Deduplicated procurement recommendation for a facility-medicine deficit. */
export interface ProcurementRecommendation {
  readonly recommendationId: string;
  readonly facilityId: string;
  readonly medicineId: string;
  readonly supplierId: string;
  readonly usableOnHand: number;
  readonly incomingConfirmedPoUnits: number;
  readonly approvedInboundTransferUnits: number;
  readonly reservedOutboundTransferUnits: number;
  readonly coveredByRedistributionUnits: number;
  readonly inventoryPosition: number;
  readonly effectivePositionAfterRedistribution: number;
  readonly safetyStockUnits: number;
  readonly leadTimeDemandUnits: number;
  readonly reorderPoint: number;
  readonly leadTimeDays: number;
  readonly recommendedOrderQty: number;
  readonly estimatedCostUsd: number;
  readonly suggestedOrderDate: string;
  readonly expectedReplenishmentDate: string;
  readonly urgency: UrgencyTier;
  readonly redistributionEvaluation: string;
  readonly reason: string;
  readonly explanation: DecisionExplanation;
}
