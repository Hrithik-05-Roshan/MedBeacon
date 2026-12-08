/**
 * Calendar demand series normalization and demand spike detection utilities.
 */

import { addDays, daysBetween } from './dates.js';
import type { ObservedSeriesPoint } from './intelligenceTypes.js';
import type { ConsumptionRecord } from './schema.js';

const MAX_HISTORY_WINDOW = 90;
const SPIKE_RECENT_DAYS = 7;
const SPIKE_BASELINE_DAYS = 30;
const SPIKE_RATIO_THRESHOLD = 1.35;
const SPIKE_Z_THRESHOLD = 1.75;
const MIN_SD_FLOOR = 0.25;
const PRECISION_TWO = 100;

/** Result of trailing 7-day vs 30-day demand spike detection. */
export interface DemandSpikeInfo {
  readonly spikeDetected: boolean;
  readonly recentMean: number;
  readonly spikeRatio: number | null;
  readonly spikeZScore: number | null;
}

/** Rounds a finite numeric metric to two decimal places. */
export function roundTwo(value: number): number {
  return Math.round(value * PRECISION_TWO) / PRECISION_TWO;
}

function indexDailyQuantities(
  valid: readonly ConsumptionRecord[],
  referenceDate: string,
): {
  byDate: Map<string, number>;
  earliest: string;
} {
  const byDate = new Map<string, number>();
  let earliest = referenceDate;
  for (const rec of valid) {
    if (rec.date < earliest) {
      earliest = rec.date;
    }
    byDate.set(rec.date, (byDate.get(rec.date) ?? 0) + rec.quantity);
  }
  return { byDate, earliest };
}

/** Builds a continuous daily calendar series ending on referenceDate, excluding correction entries. */
export function buildContinuousSeries(
  records: readonly ConsumptionRecord[],
  referenceDate: string,
): ObservedSeriesPoint[] {
  const valid = records.filter((r) => !r.isCorrection && r.date <= referenceDate);
  if (valid.length === 0) {
    return [];
  }
  const { byDate, earliest } = indexDailyQuantities(valid, referenceDate);
  const maxStart = addDays(referenceDate, -(MAX_HISTORY_WINDOW - 1));
  const startDate = earliest < maxStart ? maxStart : earliest;
  const totalDays = daysBetween(startDate, referenceDate) + 1;
  const series: ObservedSeriesPoint[] = [];

  for (let i = 0; i < totalDays; i += 1) {
    const date = addDays(startDate, i);
    const val = byDate.get(date);
    series.push({ date, quantity: val ?? 0, missing: val === undefined });
  }
  return series;
}

/** Evaluates whether the trailing 7-day mean represents a statistically significant surge over baseline. */
export function detectDemandSpike(values: readonly number[]): DemandSpikeInfo {
  if (values.length < SPIKE_RECENT_DAYS * 2) {
    return { spikeDetected: false, recentMean: 0, spikeRatio: null, spikeZScore: null };
  }
  const recent = values.slice(-SPIKE_RECENT_DAYS);
  const recentMean = recent.reduce((a, b) => a + b, 0) / recent.length;
  const baseStart = Math.max(0, values.length - SPIKE_RECENT_DAYS - SPIKE_BASELINE_DAYS);
  const baseline = values.slice(baseStart, values.length - SPIKE_RECENT_DAYS);
  const baseMean = baseline.reduce((a, b) => a + b, 0) / baseline.length;
  if (baseMean <= 0) {
    return { spikeDetected: false, recentMean, spikeRatio: null, spikeZScore: null };
  }
  const variance = baseline.reduce((acc, v) => acc + (v - baseMean) ** 2, 0) / Math.max(1, baseline.length - 1);
  const ratio = recentMean / baseMean;
  const zScore = (recentMean - baseMean) / Math.max(Math.sqrt(variance), MIN_SD_FLOOR);
  return {
    spikeDetected: ratio >= SPIKE_RATIO_THRESHOLD && zScore >= SPIKE_Z_THRESHOLD,
    recentMean,
    spikeRatio: roundTwo(ratio),
    spikeZScore: roundTwo(zScore),
  };
}
