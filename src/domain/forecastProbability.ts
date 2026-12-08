/**
 * Normal CDF and empirical residual-based uncertainty intervals / exceedance probabilities.
 */

import type { BacktestMetrics } from './intelligenceTypes.js';

const MIN_RESIDUALS_FOR_PROB = 10;
const Z_EIGHTY_PERCENT = 1.2816;
const HALF = 0.5;
const SQRT_TWO = Math.SQRT2;
const ERF_P = 0.3275911;
const ERF_A1 = 0.254829592;
const ERF_A2 = -0.284496736;
const ERF_A3 = 1.421413741;
const ERF_A4 = -1.453152027;
const ERF_A5 = 1.061405429;
const PRECISION_TWO = 100;

function roundTwo(value: number): number {
  return Math.round(value * PRECISION_TWO) / PRECISION_TWO;
}

/** Standard normal CDF using Abramowitz & Stegun approximation. */
export function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const absX = Math.abs(z) / SQRT_TWO;
  const t = 1 / (1 + ERF_P * absX);
  const poly = ((((ERF_A5 * t + ERF_A4) * t + ERF_A3) * t + ERF_A2) * t + ERF_A1) * t;
  const erf = 1 - poly * Math.exp(-absX * absX);
  return HALF * (1 + sign * erf);
}

/** Computes empirical stockout probability over lead time when enough residuals exist. */
export function computeLeadTimeStockoutProbability(
  backtest: BacktestMetrics,
  leadTimeDays: number,
  dailyDemand: number,
  effectiveStockOverLeadTime: number,
): { stockoutProbability: number | null; calibrationMethod: 'empirical_residual' | 'insufficient_history' } {
  if (backtest.residualCount < MIN_RESIDUALS_FOR_PROB || backtest.rmse === null || backtest.rmse <= 0) {
    return { stockoutProbability: null, calibrationMethod: 'insufficient_history' };
  }
  const sigmaLead = backtest.rmse * Math.sqrt(leadTimeDays);
  const expectedDemandLead = dailyDemand * leadTimeDays;
  const z = (effectiveStockOverLeadTime - expectedDemandLead) / sigmaLead;
  const prob = Math.min(1, Math.max(0, 1 - normalCdf(z)));
  return { stockoutProbability: roundTwo(prob), calibrationMethod: 'empirical_residual' };
}

/** Empirical 80% interval half-width at step h when residuals are calibrated. */
export function trajectoryConfidenceHalfWidth(backtest: BacktestMetrics, dayIndex: number): number | null {
  if (backtest.residualCount < MIN_RESIDUALS_FOR_PROB || backtest.rmse === null || backtest.rmse <= 0) {
    return null;
  }
  return roundTwo(Z_EIGHTY_PERCENT * backtest.rmse * Math.sqrt(dayIndex));
}
