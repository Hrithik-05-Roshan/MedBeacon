// @ts-check
/**
 * Frontend API response envelopes, controller stores, and RouteContext typedefs.
 */

/**
 * @typedef {object} AdvisorQueryResponse
 * @property {string} answerSummary
 * @property {string[]} keyFindings
 * @property {{ label: string; value: string }[]} citedMetrics
 * @property {{ title: string; routePath: string; rationale: string }[]} recommendedActions
 * @property {string[]} assumptions
 * @property {string[]} limitations
 * @property {string} mode
 * @property {string} [notice]
 * @property {boolean} promptGuardTriggered
 */

/**
 * @typedef {object} ScenarioSimulationResult
 * @property {{ criticalAlerts: number; highAlerts: number; totalShortageUnits: number; unitsAtExpiryRisk: number; estimatedExpiryLossUsd: number; totalProcurementUnits: number; totalProcurementCostUsd: number; samplePairDaysRemaining: number | null; samplePairTrajectory: import('../types.js').FefoTrajectoryPoint[] }} baseline
 * @property {{ criticalAlerts: number; highAlerts: number; totalShortageUnits: number; unitsAtExpiryRisk: number; estimatedExpiryLossUsd: number; totalProcurementUnits: number; totalProcurementCostUsd: number; samplePairDaysRemaining: number | null; samplePairTrajectory: import('../types.js').FefoTrajectoryPoint[] }} simulated
 * @property {{ stockoutsPrevented: number; shortageUnitsReduced: number; expiryWastageUnitsAvoided: number; expiryLossUsdAvoided: number; procurementCostDeltaUsd: number; samplePairDaysDelta: number }} deltas
 * @property {{ facilityId: string; medicineId: string; baselineDaysRemaining: number | null; simulatedDaysRemaining: number | null; baselineShortageUnits: number; simulatedShortageUnits: number; actionApplied: string }[]} facilityMedicineComparisons
 * @property {string} disclaimer
 */

/**
 * @typedef {object} ExpiryResponse
 * @property {number} windowDays
 * @property {{ totalBatchesFlagged: number; usableUnitsAtRisk: number; estimatedLossUsd: number; excludedUnits: number }} summary
 * @property {import('../types.js').BatchExpiryAssessment[]} assessments
 */

/**
 * @typedef {object} ForecastsResponse
 * @property {number} horizonDays
 * @property {import('../types.js').StockoutForecast[]} forecasts
 */

/**
 * @typedef {object} DashboardResponse
 * @property {string} referenceDate
 * @property {number} horizonDays
 * @property {number} storeVersion
 * @property {{ facilitiesMonitored: number; medicinesTracked: number; criticalStockoutAlerts: number; highStockoutAlerts: number; unitsAtExpiryRisk30d: number; estimatedExpiryLossUsd30d: number; excludedExpiredOrQuarantinedUnits: number; activeRedistributionOpportunities: number; approvedOrInTransitTransfers: number; pendingProcurementRecommendations: number; stockoutDaysAvoidedByApproved: number; wastageUnitsAvoidedByApproved: number }} kpis
 * @property {import('../types.js').FacilityHealthEntry[]} facilityHealth
 * @property {{ id: string; kind: string; urgency: import('../types.js').UrgencyTier; title: string; subtitle: string; impactSummary: string; routePath: string }[]} priorityActions
 * @property {{ date: string; dayOffset: number; projectedStockoutsCount: number; unitsExpiringOnDay: number }[]} timeline
 * @property {import('../types.js').StockoutForecast[]} [criticalForecasts]
 * @property {import('../types.js').RedistributionCandidate[]} [topRedistributions]
 * @property {import('../types.js').ProcurementRecommendation[]} [topProcurements]
 */

/**
 * @typedef {object} ApiClient
 * @property {<T = unknown>(path: string, signal?: AbortSignal) => Promise<T>} get
 * @property {<T = unknown>(path: string, body: unknown, signal?: AbortSignal) => Promise<T>} post
 */

/**
 * @typedef {object} AppStateStore
 * @property {() => import('../types.js').SessionState} get
 * @property {(patch: Partial<import('../types.js').SessionState>) => void} update
 * @property {(fn: (next: import('../types.js').SessionState) => void) => () => void} subscribe
 */

/**
 * @typedef {object} StatusNotifier
 * @property {(message: string) => void} announce
 * @property {(message: string, requestId?: string) => void} showError
 * @property {() => void} clearError
 */

/**
 * @typedef {object} RouteContext
 * @property {Document} doc
 * @property {Window} win
 * @property {import('./elements.js').ShellElements} els
 * @property {ApiClient} api
 * @property {AppStateStore} state
 * @property {StatusNotifier} status
 * @property {AbortSignal} signal
 * @property {HTMLElement} viewEl
 * @property {URL} url
 * @property {(critical: number, high: number) => void} updateAlertChip
 * @property {() => void} onReload
 */

export {};
