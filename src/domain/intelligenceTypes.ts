/**
 * Domain intelligence snapshot types produced by forecasting, expiry,
 * redistribution, procurement, simulation, and explainability engines.
 */

import type { AdvisorOutput, HorizonDays, SimulationRequest } from './apiSchema.js';
import type { BatchExpiryAssessment, FefoTrajectoryPoint, StockoutForecast } from './forecastTypes.js';
import type { ProcurementRecommendation, RedistributionPlan } from './planningTypes.js';
import type { HealthcareFacility, Medicine, PurchaseOrder, TransferRecord, UrgencyTier } from './schema.js';

export * from './forecastTypes.js';
export * from './planningTypes.js';

/** Summary health metrics for a single healthcare facility. */
export interface FacilityHealthSummary {
  readonly facility: HealthcareFacility;
  readonly criticalCount: number;
  readonly highCount: number;
  readonly moderateCount: number;
  readonly healthyCount: number;
  readonly totalUsableUnits: number;
  readonly expiringUnits30d: number;
  readonly excludedUnits: number;
}

/** Network-wide KPIs displayed on the Command Center dashboard. */
export interface NetworkKpis {
  readonly facilitiesMonitored: number;
  readonly medicinesTracked: number;
  readonly criticalStockoutAlerts: number;
  readonly highStockoutAlerts: number;
  readonly unitsAtExpiryRisk30d: number;
  readonly estimatedExpiryLossUsd30d: number;
  readonly excludedExpiredOrQuarantinedUnits: number;
  readonly activeRedistributionOpportunities: number;
  readonly approvedOrInTransitTransfers: number;
  readonly pendingProcurementRecommendations: number;
  readonly stockoutDaysAvoidedByApproved: number;
  readonly wastageUnitsAvoidedByApproved: number;
}

/** Point on the 30-day network risk & expiry summary timeline. */
export interface NetworkTimelinePoint {
  readonly date: string;
  readonly dayOffset: number;
  readonly projectedStockoutsCount: number;
  readonly unitsExpiringOnDay: number;
}

/** Priority actionable item surfaced on the Command Center feed. */
export interface PriorityActionItem {
  readonly id: string;
  readonly kind: 'redistribution' | 'procurement' | 'expiry';
  readonly urgency: UrgencyTier;
  readonly title: string;
  readonly subtitle: string;
  readonly impactSummary: string;
  readonly routePath: string;
}

/** Complete memoizable intelligence snapshot for a dataset version and horizon. */
export interface NetworkIntelligenceSnapshot {
  readonly referenceDate: string;
  readonly horizonDays: HorizonDays;
  readonly storeVersion: number;
  readonly kpis: NetworkKpis;
  readonly facilityHealth: readonly FacilityHealthSummary[];
  readonly forecasts: readonly StockoutForecast[];
  readonly expiryAssessments: readonly BatchExpiryAssessment[];
  readonly redistributionPlan: RedistributionPlan;
  readonly procurementRecommendations: readonly ProcurementRecommendation[];
  readonly timeline: readonly NetworkTimelinePoint[];
  readonly priorityActions: readonly PriorityActionItem[];
  readonly activeTransfers: readonly TransferRecord[];
  readonly activePurchaseOrders: readonly PurchaseOrder[];
  readonly medicines: readonly Medicine[];
}

/** Side-by-side summary metrics for scenario simulation comparison. */
export interface SimulationOutcomeSummary {
  readonly criticalAlerts: number;
  readonly highAlerts: number;
  readonly totalShortageUnits: number;
  readonly unitsAtExpiryRisk: number;
  readonly estimatedExpiryLossUsd: number;
  readonly totalProcurementUnits: number;
  readonly totalProcurementCostUsd: number;
  readonly samplePairDaysRemaining: number | null;
  readonly samplePairTrajectory: readonly FefoTrajectoryPoint[];
}

/** Complete baseline vs simulated intervention comparison result. */
export interface ScenarioSimulationResult {
  readonly params: SimulationRequest;
  readonly baseline: SimulationOutcomeSummary;
  readonly simulated: SimulationOutcomeSummary;
  readonly deltas: {
    readonly stockoutsPrevented: number;
    readonly shortageUnitsReduced: number;
    readonly expiryWastageUnitsAvoided: number;
    readonly expiryLossUsdAvoided: number;
    readonly procurementCostDeltaUsd: number;
    readonly samplePairDaysDelta: number;
  };
  readonly facilityMedicineComparisons: readonly {
    readonly facilityId: string;
    readonly medicineId: string;
    readonly baselineDaysRemaining: number | null;
    readonly simulatedDaysRemaining: number | null;
    readonly baselineShortageUnits: number;
    readonly simulatedShortageUnits: number;
    readonly actionApplied: string;
  }[];
  readonly disclaimer: string;
}

/** Full AI advisor API response with provenance metadata. */
export interface AdvisorQueryResponse extends AdvisorOutput {
  readonly mode: 'deterministic' | 'gemini_verified' | 'deterministic_fallback';
  readonly notice?: string;
  readonly detectedTopic: string;
  readonly promptGuardTriggered: boolean;
}
