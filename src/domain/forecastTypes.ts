/**
 * Forecasting, FEFO trajectory, backtesting, and batch expiry assessment types.
 */

import type { HorizonDays } from './apiSchema.js';
import type { DecisionExplanation, ExpiryCategory, UrgencyTier } from './schema.js';

/** Forecast algorithm selected after rolling-origin validation or rule gating. */
export type ForecastModelKind = 'wma_14' | 'damped_holt' | 'sparse_mean' | 'zero_demand';

/** Empirical residual availability state for uncertainty calibration. */
export type CalibrationMethod = 'empirical_residual' | 'insufficient_history';

/** Daily observed historical point for a facility-medicine series. */
export interface ObservedSeriesPoint {
  readonly date: string;
  readonly quantity: number;
  readonly missing: boolean;
}

/** Single day along the FEFO projected inventory trajectory. */
export interface FefoTrajectoryPoint {
  readonly dayIndex: number;
  readonly date: string;
  readonly projectedDemand: number;
  readonly projectedInventory: number;
  readonly expiredOnDay: number;
  readonly inboundArrived: number;
  readonly lowerBound80: number | null;
  readonly upperBound80: number | null;
}

/** Chronological rolling-origin backtest error metrics. */
export interface BacktestMetrics {
  readonly windowDays: number;
  readonly residualCount: number;
  readonly mae: number | null;
  readonly rmse: number | null;
  readonly wape: number | null;
}

/** Predictive stockout assessment for one (facility, medicine) pair. */
export interface StockoutForecast {
  readonly facilityId: string;
  readonly medicineId: string;
  readonly referenceDate: string;
  readonly horizonDays: HorizonDays;
  readonly usableOnHand: number;
  readonly reservedOnHand: number;
  readonly excludedExpiredOrQuarantined: number;
  readonly incomingConfirmedPoUnits: number;
  readonly incomingApprovedTransferUnits: number;
  readonly safetyStockDays: number;
  readonly safetyStockUnits: number;
  readonly leadTimeDays: number;
  readonly forecastDailyDemand: number;
  readonly modelUsed: ForecastModelKind;
  readonly dataQuality: 'sufficient' | 'insufficient_history' | 'dormant';
  readonly observedDaysCount: number;
  readonly missingDaysCount: number;
  readonly spikeDetected: boolean;
  readonly spikeRatio: number | null;
  readonly spikeZScore: number | null;
  readonly daysOfStockRemaining: number | null;
  readonly exactDaysRemaining: number | null;
  readonly estimatedStockoutDate: string | null;
  readonly urgency: UrgencyTier;
  readonly expectedShortageUnits: number;
  readonly interventionDeadlineDate: string | null;
  readonly stockoutProbability: number | null;
  readonly calibrationMethod: CalibrationMethod;
  readonly backtest: BacktestMetrics;
  readonly contributingFactors: readonly string[];
  readonly observedSeries: readonly ObservedSeriesPoint[];
  readonly trajectory: readonly FefoTrajectoryPoint[];
  readonly explanation: DecisionExplanation;
}

/** Batch-level expiry risk and projected wastage assessment. */
export interface BatchExpiryAssessment {
  readonly batchId: string;
  readonly lotNumber: string;
  readonly facilityId: string;
  readonly medicineId: string;
  readonly expiryDate: string;
  readonly daysToExpiry: number;
  readonly quantityOnHand: number;
  readonly reservedQuantity: number;
  readonly availableQuantity: number;
  readonly status: 'usable' | 'expired' | 'quarantined' | 'recalled';
  readonly category: ExpiryCategory;
  readonly projectedLocalConsumptionBeforeExpiry: number;
  readonly unitsAtRisk: number;
  readonly estimatedLossUsd: number;
  readonly recommendedAction: 'redistribute' | 'prioritize_fefo' | 'defer_po' | 'exclude_dispose' | 'monitor';
  readonly excludedFromUsableStock: boolean;
  readonly explanation: DecisionExplanation;
}
