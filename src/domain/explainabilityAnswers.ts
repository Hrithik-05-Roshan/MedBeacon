/**
 * Deterministic expiry, facility pair diagnosis, and vulnerability summary formatters for Explainable AI.
 */

import type { AdvisorOutput } from './apiSchema.js';
import type { NetworkIntelligenceSnapshot, StockoutForecast } from './intelligenceTypes.js';

export const MAX_ADVISOR_FINDINGS = 5;

function formatPairFindings(target: StockoutForecast): string[] {
  const daysRem = target.daysOfStockRemaining !== null ? String(target.daysOfStockRemaining) : '90+';
  return [
    `Predicted stockout date: ${target.estimatedStockoutDate ?? 'None within horizon'} (${daysRem}d remaining)`,
    `Forecasted daily demand: ${String(target.forecastDailyDemand)} units/day via ${target.modelUsed}`,
    ...target.contributingFactors,
  ].slice(0, MAX_ADVISOR_FINDINGS);
}

function buildPairCitedMetrics(target: StockoutForecast): {
  label: string;
  value: string;
  facilityId: string;
  medicineId: string;
}[] {
  const daysVal = target.daysOfStockRemaining !== null ? `${String(target.daysOfStockRemaining)}d` : '>90d';
  return [
    {
      label: 'Usable Stock',
      value: String(target.usableOnHand),
      facilityId: target.facilityId,
      medicineId: target.medicineId,
    },
    { label: 'Days Remaining', value: daysVal, facilityId: target.facilityId, medicineId: target.medicineId },
    {
      label: 'Safety Stock',
      value: String(target.safetyStockUnits),
      facilityId: target.facilityId,
      medicineId: target.medicineId,
    },
  ];
}

/** Formats deterministic batch expiry and excluded-stock findings. */
export function answerExpiry(facId: string | undefined, snapshot: NetworkIntelligenceSnapshot): AdvisorOutput {
  const atRisk = snapshot.expiryAssessments.filter(
    (e) => !e.excludedFromUsableStock && e.unitsAtRisk > 0 && (!facId || e.facilityId === facId),
  );
  const excluded = snapshot.expiryAssessments.filter(
    (e) => e.excludedFromUsableStock && (!facId || e.facilityId === facId),
  );
  const totalRisk = atRisk.reduce((s, e) => s + e.unitsAtRisk, 0);
  return {
    answerSummary: `${String(atRisk.length)} usable batch(es) project unconsumed expiry wastage (${String(totalRisk)} units); ${String(excluded.length)} expired/quarantined batch(es) are excluded.`,
    keyFindings: atRisk
      .slice(0, MAX_ADVISOR_FINDINGS)
      .map(
        (e) =>
          `${e.facilityId} · ${e.medicineId} (${e.lotNumber}): ${String(e.unitsAtRisk)} units at risk in ${String(e.daysToExpiry)}d ($${String(e.estimatedLossUsd)})`,
      ),
    citedMetrics: [
      { label: 'Units At Expiry Risk', value: String(totalRisk) },
      { label: 'Excluded Batches', value: String(excluded.length) },
    ],
    recommendedActions: [
      {
        title: 'Inspect Expiry Intelligence',
        routePath: '/app/expiry',
        rationale: 'Prioritize FEFO dispensing or redistribute excess before expiration.',
      },
    ],
    assumptions: ['Expired and quarantined batches are never counted toward usable stock.'],
    limitations: [],
  };
}

/** Formats pair-specific FEFO stockout diagnosis. */
export function answerPairDiagnosis(
  facId: string | undefined,
  medId: string | undefined,
  snapshot: NetworkIntelligenceSnapshot,
): AdvisorOutput {
  const target =
    snapshot.forecasts.find((f) => (!facId || f.facilityId === facId) && (!medId || f.medicineId === medId)) ??
    snapshot.forecasts[0];
  if (!target) {
    return {
      answerSummary: 'No active forecast items matched.',
      keyFindings: ['No matching pair in store.'],
      citedMetrics: [],
      recommendedActions: [],
      assumptions: [],
      limitations: [],
    };
  }
  return {
    answerSummary: target.explanation.summary,
    keyFindings: formatPairFindings(target),
    citedMetrics: buildPairCitedMetrics(target),
    recommendedActions: [
      {
        title: 'Open Stockout Forecasts',
        routePath: `/app/forecasts?facility=${encodeURIComponent(target.facilityId)}`,
        rationale: 'Inspect FEFO burn trajectory and backtest accuracy.',
      },
    ],
    assumptions: target.explanation.assumptions,
    limitations:
      target.calibrationMethod === 'insufficient_history'
        ? ['Stockout probability withheld due to limited validation residuals.']
        : [],
  };
}

/** Summarizes highest-urgency network vulnerabilities across facilities. */
export function answerVulnerableFacilities(snapshot: NetworkIntelligenceSnapshot): AdvisorOutput {
  const risky = snapshot.forecasts.filter((f) => f.urgency === 'critical' || f.urgency === 'high');
  return {
    answerSummary: `${String(snapshot.kpis.criticalStockoutAlerts)} critical and ${String(snapshot.kpis.highStockoutAlerts)} high stockout alerts detected across ${String(snapshot.kpis.facilitiesMonitored)} facilities.`,
    keyFindings: risky
      .slice(0, MAX_ADVISOR_FINDINGS)
      .map(
        (f) =>
          `${f.facilityId} · ${f.medicineId}: ${String(f.usableOnHand)} usable (${String(f.daysOfStockRemaining ?? 0)}d left, ${f.urgency})`,
      ),
    citedMetrics: [
      { label: 'Critical Alerts', value: String(snapshot.kpis.criticalStockoutAlerts) },
      { label: 'High Alerts', value: String(snapshot.kpis.highStockoutAlerts) },
      { label: 'Transfer Opportunities', value: String(snapshot.kpis.activeRedistributionOpportunities) },
    ],
    recommendedActions: [
      {
        title: 'Open Command Center',
        routePath: '/app',
        rationale: 'Review prioritized redistribution and procurement actions.',
      },
    ],
    assumptions: ['Calculated from live FEFO burn simulation excluding expired/quarantined batches.'],
    limitations: [],
  };
}
