/**
 * Statistical demand forecasting models and chronological rolling-origin backtesting.
 */

import { buildContinuousSeries, detectDemandSpike, roundTwo, type DemandSpikeInfo } from './demandSeries.js';
import type { BacktestMetrics, ForecastModelKind, ObservedSeriesPoint } from './intelligenceTypes.js';
import type { ConsumptionRecord } from './schema.js';

export { buildContinuousSeries } from './demandSeries.js';
export { computeLeadTimeStockoutProbability, normalCdf, trajectoryConfidenceHalfWidth } from './forecastProbability.js';

const WMA_WINDOW = 14;
const MIN_OBSERVED_STANDARD = 7;
const MIN_OBSERVED_BACKTEST = 21;
const BACKTEST_ORIGINS = 14;
const BACKTEST_HORIZON = 7;
const HOLT_ALPHA = 0.35;
const HOLT_BETA = 0.12;
const HOLT_DAMPING = 0.85;
const WAPE_TIE_EPSILON = 0.005;
const TRAILING_ACTIVE_DAYS = 30;

/** Result of demand model estimation and backtesting for one facility-medicine pair. */
export interface DemandEstimate {
  readonly modelUsed: ForecastModelKind;
  readonly forecastDailyDemand: number;
  readonly horizonDailyDemands: readonly number[];
  readonly dataQuality: 'sufficient' | 'insufficient_history' | 'dormant';
  readonly observedDaysCount: number;
  readonly missingDaysCount: number;
  readonly spikeDetected: boolean;
  readonly spikeRatio: number | null;
  readonly spikeZScore: number | null;
  readonly backtest: BacktestMetrics;
  readonly observedSeries: readonly ObservedSeriesPoint[];
}

/** Computes linearly weighted moving average over trailing up to 14 values. */
export function forecastWma(values: readonly number[]): number {
  const slice = values.slice(-WMA_WINDOW);
  if (slice.length === 0) {
    return 0;
  }
  let weightedSum = 0;
  let weightTotal = 0;
  for (const [idx, val] of slice.entries()) {
    const weight = idx + 1;
    weightedSum += weight * val;
    weightTotal += weight;
  }
  return weightedSum / weightTotal;
}

/** Computes multi-step damped Holt linear trend forecast starting after the input series. */
export function forecastDampedHolt(values: readonly number[], steps: number): number[] {
  const [first, second] = values;
  if (first === undefined) {
    return Array.from({ length: steps }, () => 0);
  }
  let level = first;
  let trend = second !== undefined ? second - first : 0;
  for (const obs of values.slice(1)) {
    const nextLevel = HOLT_ALPHA * obs + (1 - HOLT_ALPHA) * (level + HOLT_DAMPING * trend);
    const nextTrend = HOLT_BETA * (nextLevel - level) + (1 - HOLT_BETA) * HOLT_DAMPING * trend;
    level = nextLevel;
    trend = nextTrend;
  }
  const output: number[] = [];
  let phiPowerSum = 0;
  let phiPower = HOLT_DAMPING;
  for (let h = 1; h <= steps; h += 1) {
    phiPowerSum += phiPower;
    phiPower *= HOLT_DAMPING;
    output.push(Math.max(0, level + trend * phiPowerSum));
  }
  return output;
}

function summarizeResiduals(errors: readonly number[], actuals: readonly number[]): BacktestMetrics {
  const count = errors.length;
  let absSum = 0;
  let sqSum = 0;
  let actualSum = 0;
  for (const [idx, err] of errors.entries()) {
    absSum += Math.abs(err);
    sqSum += err * err;
    actualSum += Number(actuals[idx]);
  }
  return {
    windowDays: BACKTEST_ORIGINS,
    residualCount: count,
    mae: roundTwo(absSum / count),
    rmse: roundTwo(Math.sqrt(sqSum / count)),
    wape: actualSum > 0 ? roundTwo(absSum / actualSum) : null,
  };
}

function evaluateRollingBacktest(values: readonly number[]): { wma: BacktestMetrics; holt: BacktestMetrics } {
  const n = values.length;
  const firstOrigin = Math.max(MIN_OBSERVED_STANDARD, n - BACKTEST_ORIGINS - 1);
  const wmaErrs: number[] = [];
  const holtErrs: number[] = [];
  const actuals: number[] = [];

  for (let origin = firstOrigin; origin < n - 1; origin += 1) {
    const train = values.slice(0, origin + 1);
    const maxStep = Math.min(BACKTEST_HORIZON, n - 1 - origin);
    const wmaPred = forecastWma(train);
    const holtPreds = forecastDampedHolt(train, maxStep);
    for (const [idx, actual] of values.slice(origin + 1, origin + 1 + maxStep).entries()) {
      actuals.push(actual);
      wmaErrs.push(actual - wmaPred);
      holtErrs.push(actual - Number(holtPreds[idx]));
    }
  }
  return { wma: summarizeResiduals(wmaErrs, actuals), holt: summarizeResiduals(holtErrs, actuals) };
}

function selectBestModel(observed: readonly number[]): { modelUsed: ForecastModelKind; backtest: BacktestMetrics } {
  const emptyMetrics: BacktestMetrics = {
    windowDays: BACKTEST_ORIGINS,
    residualCount: 0,
    mae: null,
    rmse: null,
    wape: null,
  };
  if (observed.length < MIN_OBSERVED_BACKTEST) {
    return { modelUsed: 'wma_14', backtest: emptyMetrics };
  }
  const evalResult = evaluateRollingBacktest(observed);
  const wmaWape = evalResult.wma.wape;
  const holtWape = evalResult.holt.wape;
  const holtWins = holtWape !== null && wmaWape !== null && holtWape < wmaWape - WAPE_TIE_EPSILON;
  return holtWins
    ? { modelUsed: 'damped_holt', backtest: evalResult.holt }
    : { modelUsed: 'wma_14', backtest: evalResult.wma };
}

function selectStandardEstimate(
  observed: readonly number[],
  horizonDays: number,
  spikeInfo: DemandSpikeInfo,
): { modelUsed: ForecastModelKind; dailyDemand: number; horizonDemands: number[]; backtest: BacktestMetrics } {
  const wmaDaily = forecastWma(observed);
  const holtSeries = forecastDampedHolt(observed, horizonDays);
  const { modelUsed, backtest } = selectBestModel(observed);
  const baseDaily = modelUsed === 'damped_holt' ? Number(holtSeries[0]) : wmaDaily;
  const finalDaily = spikeInfo.spikeDetected ? Math.max(baseDaily, spikeInfo.recentMean) : baseDaily;
  const useHoltCurve = modelUsed === 'damped_holt' && !spikeInfo.spikeDetected;
  const horizonDemands = useHoltCurve ? holtSeries : Array.from({ length: horizonDays }, () => finalDaily);
  return { modelUsed, dailyDemand: roundTwo(finalDaily), horizonDemands, backtest };
}

function buildNonStandardEstimate(ctx: {
  modelUsed: 'zero_demand' | 'sparse_mean';
  dailyDemand: number;
  horizonDays: number;
  observedDaysCount: number;
  missingDaysCount: number;
  observedSeries: readonly ObservedSeriesPoint[];
}): DemandEstimate {
  return {
    modelUsed: ctx.modelUsed,
    forecastDailyDemand: roundTwo(ctx.dailyDemand),
    horizonDailyDemands: Array.from({ length: ctx.horizonDays }, () => ctx.dailyDemand),
    dataQuality: ctx.modelUsed === 'zero_demand' ? 'dormant' : 'insufficient_history',
    observedDaysCount: ctx.observedDaysCount,
    missingDaysCount: ctx.missingDaysCount,
    spikeDetected: false,
    spikeRatio: null,
    spikeZScore: null,
    backtest: { windowDays: BACKTEST_ORIGINS, residualCount: 0, mae: null, rmse: null, wape: null },
    observedSeries: ctx.observedSeries,
  };
}

/** Runs demand preprocessing, model selection, backtest, and spike detection for one pair. */
export function estimatePairDemand(
  records: readonly ConsumptionRecord[],
  referenceDate: string,
  horizonDays: number,
): DemandEstimate {
  const observedSeries = buildContinuousSeries(records, referenceDate);
  const nonMissing = observedSeries.filter((p) => !p.missing).map((p) => p.quantity);
  const missingDaysCount = observedSeries.length - nonMissing.length;
  const trailing30Sum = nonMissing.slice(-TRAILING_ACTIVE_DAYS).reduce((a, b) => a + b, 0);

  if (nonMissing.length === 0 || (nonMissing.length >= MIN_OBSERVED_STANDARD && trailing30Sum === 0)) {
    return buildNonStandardEstimate({
      modelUsed: 'zero_demand',
      dailyDemand: 0,
      horizonDays,
      observedDaysCount: nonMissing.length,
      missingDaysCount,
      observedSeries,
    });
  }
  if (nonMissing.length < MIN_OBSERVED_STANDARD) {
    const mean = nonMissing.reduce((a, b) => a + b, 0) / nonMissing.length;
    return buildNonStandardEstimate({
      modelUsed: 'sparse_mean',
      dailyDemand: mean,
      horizonDays,
      observedDaysCount: nonMissing.length,
      missingDaysCount,
      observedSeries,
    });
  }

  const spikeInfo = detectDemandSpike(nonMissing);
  const std = selectStandardEstimate(nonMissing, horizonDays, spikeInfo);
  return {
    modelUsed: std.modelUsed,
    forecastDailyDemand: std.dailyDemand,
    horizonDailyDemands: std.horizonDemands,
    dataQuality: 'sufficient',
    observedDaysCount: nonMissing.length,
    missingDaysCount,
    spikeDetected: spikeInfo.spikeDetected,
    spikeRatio: spikeInfo.spikeRatio,
    spikeZScore: spikeInfo.spikeZScore,
    backtest: std.backtest,
    observedSeries,
  };
}
