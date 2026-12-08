/**
 * Urgency classification, driver extraction, and structured decision explanations
 * for predictive FEFO stockout forecasts.
 */

import type { FefoSimulationResult } from './fefoTrajectory.js';
import type { DemandEstimate } from './forecastModels.js';
import type { DecisionExplanation, HealthcareFacility, Medicine, UrgencyTier } from './schema.js';

const DAYS_FIVE = 5;
const DAYS_TEN = 10;
const DAYS_TWENTY_ONE = 21;
const HALF = 0.5;
const PERCENT_SCALE = 100;

function isCriticalUrgency(usableOnHand: number, daysRemaining: number, leadTimeDays: number): boolean {
  return usableOnHand <= 0 || daysRemaining <= DAYS_FIVE || daysRemaining < leadTimeDays * HALF;
}

/** Classifies forecast urgency from remaining usable days relative to lead time and safety buffer. */
export function classifyForecastUrgency(
  usableOnHand: number,
  daysRemaining: number | null,
  leadTimeDays: number,
  safetyStockDays: number,
  dailyDemand: number,
): UrgencyTier {
  if (dailyDemand <= 0 || daysRemaining === null) {
    return 'low';
  }
  if (isCriticalUrgency(usableOnHand, daysRemaining, leadTimeDays)) {
    return 'critical';
  }
  if (daysRemaining <= leadTimeDays || daysRemaining <= DAYS_TEN) {
    return 'high';
  }
  return daysRemaining <= leadTimeDays + safetyStockDays || daysRemaining <= DAYS_TWENTY_ONE ? 'moderate' : 'low';
}

/** Extracts transparent natural-language risk drivers from demand and inventory signals. */
export function buildForecastDrivers(ctx: {
  usableOnHand: number;
  safetyStockUnits: number;
  daysRemaining: number | null;
  leadTimeDays: number;
  estimate: DemandEstimate;
  excludedUnits: number;
}): string[] {
  const spikePct = Math.round(((ctx.estimate.spikeRatio ?? 1) - 1) * PERCENT_SCALE);
  const rules: readonly [boolean, string][] = [
    [
      ctx.daysRemaining !== null && ctx.daysRemaining <= ctx.leadTimeDays,
      `Projected stockout in ${String(ctx.daysRemaining ?? 0)}d falls inside ${String(ctx.leadTimeDays)}d supplier lead time`,
    ],
    [
      ctx.usableOnHand < ctx.safetyStockUnits,
      `Usable stock (${String(ctx.usableOnHand)}) is below safety stock target (${String(ctx.safetyStockUnits)})`,
    ],
    [
      ctx.estimate.spikeDetected && ctx.estimate.spikeRatio !== null,
      `7-day demand (+${String(spikePct)}%) surged above 30-day baseline`,
    ],
    [ctx.excludedUnits > 0, `${String(ctx.excludedUnits)} expired or quarantined units excluded from usable coverage`],
    [
      ctx.estimate.dataQuality === 'insufficient_history',
      `Limited history (${String(ctx.estimate.observedDaysCount)} observed days); using simple mean`,
    ],
  ];
  const drivers = rules.filter(([matched]) => matched).map(([, msg]) => msg);
  return drivers.length > 0 ? drivers : ['Stock covers lead time and safety buffer over the selected horizon'];
}

/** Builds a structured decision explanation from verified FEFO forecast metrics. */
export function buildForecastExplanation(ctx: {
  facility: HealthcareFacility;
  medicine: Medicine;
  urgency: UrgencyTier;
  drivers: readonly string[];
  sim: FefoSimulationResult;
  usableOnHand: number;
  dailyDemand: number;
}): DecisionExplanation {
  const daysText =
    ctx.sim.daysOfStockRemaining !== null ? `${String(ctx.sim.daysOfStockRemaining)} days` : 'beyond 90 days';
  const stockoutText = ctx.sim.estimatedStockoutDate ?? 'none within 90-day horizon';
  return {
    summary: `${ctx.medicine.name} at ${ctx.facility.code}: ${String(ctx.usableOnHand)} ${ctx.medicine.unitOfMeasure} usable (~${daysText} remaining).`,
    whatDetected: ctx.sim.estimatedStockoutDate
      ? `Projected FEFO stockout on ${ctx.sim.estimatedStockoutDate}`
      : 'Adequate coverage over horizon',
    entityContext: `${ctx.facility.name} · ${ctx.medicine.name} (${ctx.medicine.strength})`,
    triggeredDrivers: [...ctx.drivers],
    urgencyLabel: ctx.urgency.toUpperCase(),
    preferredAction:
      ctx.urgency === 'critical' || ctx.urgency === 'high'
        ? 'Evaluate immediate inter-facility redistribution or place expedited procurement order.'
        : 'Continue routine FEFO dispensing and scheduled replenishment monitoring.',
    rationale: `Forecasted daily burn is ${String(ctx.dailyDemand)} ${ctx.medicine.unitOfMeasure}/day across verified usable batches; depletion date is ${stockoutText}.`,
    alternativesAndConstraints: [],
    estimatedImpact:
      ctx.sim.expectedShortageUnits > 0
        ? `Unmitigated shortage projects ${String(ctx.sim.expectedShortageUnits)} unmet ${ctx.medicine.unitOfMeasure} within horizon.`
        : 'Zero unmet demand projected within horizon.',
    assumptions: ['Assumes steady FEFO dispensing and excludes expired/quarantined lots.'],
  };
}
