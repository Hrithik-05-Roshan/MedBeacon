/**
 * Deterministic grounded Explainable AI Q&A engine.
 * Answers operational supply-chain queries strictly from live computed snapshot figures.
 */

import {
  answerExpiry,
  answerPairDiagnosis,
  answerVulnerableFacilities,
  MAX_ADVISOR_FINDINGS,
} from './explainabilityAnswers.js';
import {
  detectAdvisorTopic,
  findMentionedFacility,
  findMentionedMedicine,
  type AdvisorTopic,
} from './explainabilityTopics.js';
import { runScenarioSimulation } from './simulation.js';
import type { AdvisorOutput } from './apiSchema.js';
import type { NetworkIntelligenceSnapshot } from './intelligenceTypes.js';
import type { SupplyChainDataset } from './schema.js';

const SHOCK_DEFAULT_MULT = 1.25;
const PERCENT_DIV = 100;
const MIN_SHOCK_PCT = 5;
const MAX_SHOCK_PCT = 100;

function answerDemandShock(
  query: string,
  dataset: SupplyChainDataset,
  snapshot: NetworkIntelligenceSnapshot,
): AdvisorOutput {
  const pctMatch = /(\d+)\s*%/.exec(query);
  const rawPct = pctMatch?.[1] ? Number(pctMatch[1]) : 0;
  const clampedPct = rawPct >= MIN_SHOCK_PCT && rawPct <= MAX_SHOCK_PCT ? rawPct : 0;
  const mult = clampedPct > 0 ? 1 + clampedPct / PERCENT_DIV : SHOCK_DEFAULT_MULT;
  const sim = runScenarioSimulation(dataset, {
    horizonDays: snapshot.horizonDays,
    demandMultiplier: mult,
    supplierDelayDays: 0,
    disabledRouteIds: [],
    additionalTransitHours: 0,
    disabledDonorFacilityIds: [],
    applyRecommendedInterventions: true,
  });
  const pctDisplay = Math.round((mult - 1) * PERCENT_DIV);
  return {
    answerSummary: `Simulating +${String(pctDisplay)}% demand with recommended interventions leaves ${String(sim.simulated.criticalAlerts)} critical alerts and saves ${String(sim.deltas.shortageUnitsReduced)} shortage units relative to unmitigated baseline.`,
    keyFindings: [
      `Baseline critical alerts: ${String(sim.baseline.criticalAlerts)}; simulated with interventions: ${String(sim.simulated.criticalAlerts)}`,
      `Net shortage units reduced: ${String(sim.deltas.shortageUnitsReduced)} units`,
      `Expiry wastage avoided by staged transfers: ${String(sim.deltas.expiryWastageUnitsAvoided)} units ($${String(sim.deltas.expiryLossUsdAvoided)})`,
    ],
    citedMetrics: [
      { label: 'Demand Multiplier', value: `+${String(pctDisplay)}%` },
      { label: 'Shortage Units Reduced', value: String(sim.deltas.shortageUnitsReduced) },
      { label: 'Procurement Cost Delta', value: `$${String(sim.deltas.procurementCostDeltaUsd)}` },
    ],
    recommendedActions: [
      {
        title: 'Open What-If Simulator',
        routePath: '/app/simulate',
        rationale: 'Explore route outages and supplier delays interactively.',
      },
    ],
    assumptions: [sim.disclaimer],
    limitations: ['Isolated simulation does not alter live facility stock or active purchase orders.'],
  };
}

function answerBlockedDonors(medId: string | undefined, snapshot: NetworkIntelligenceSnapshot): AdvisorOutput {
  const blocked = snapshot.redistributionPlan.shortageReports.filter(
    (r) => (!medId || r.medicineId === medId) && r.rejectedDonors.length > 0,
  );
  return {
    answerSummary: `No eligible donor facility satisfies all safety-stock, cold-chain, and shelf-life constraints${medId ? ` for ${medId}` : ''}.`,
    keyFindings: blocked
      .slice(0, MAX_ADVISOR_FINDINGS)
      .map((b) => `${b.destinationFacilityId} (${b.medicineId}): ${String(b.rejectedDonors[0]?.reason)}`),
    citedMetrics: [{ label: 'Eligible Candidates', value: '0', ...(medId ? { medicineId: medId } : {}) }],
    recommendedActions: [
      {
        title: 'Open Procurement Planner',
        routePath: '/app/procurement',
        rationale: 'Escalate unresolved deficits to simulated PO drafts.',
      },
    ],
    assumptions: ['Donors retain full lead-time protection demand plus safety stock.'],
    limitations: [],
  };
}

function answerRedistribution(medId: string | undefined, snapshot: NetworkIntelligenceSnapshot): AdvisorOutput {
  const matches = snapshot.redistributionPlan.candidates.filter((c) => !medId || c.medicineId === medId);
  const top = matches[0];
  if (!top) {
    return answerBlockedDonors(medId, snapshot);
  }
  return {
    answerSummary: `${String(matches.length)} constraint-verified transfer candidate(s) available${medId ? ` for ${medId}` : ''}. Top transfer: ${top.sourceFacilityId} -> ${top.destinationFacilityId} (${String(top.quantity)} units).`,
    keyFindings: matches
      .slice(0, MAX_ADVISOR_FINDINGS)
      .map(
        (c) =>
          `${c.sourceFacilityId} -> ${c.destinationFacilityId} (${c.medicineId}, ${c.lotNumber}): ${String(c.quantity)} units, ${String(c.transitHours)}h transit, donor keeps ${String(c.donorStockAfterTransfer)} units, avoids ${String(c.wastageAvoidedUnits)} expiring units.`,
      ),
    citedMetrics: matches.slice(0, 2).map((c) => ({
      label: `${c.sourceFacilityId} -> ${c.destinationFacilityId}`,
      value: `${String(c.quantity)} units`,
      facilityId: c.sourceFacilityId,
      medicineId: c.medicineId,
    })),
    recommendedActions: [
      {
        title: 'Review Redistribution Center',
        routePath: '/app/redistribution',
        rationale: 'Inspect all 8 constraint checks and approve stock reservation.',
      },
    ],
    assumptions: ['Transit hours and batch expiry dates reflect current snapshot.'],
    limitations: [],
  };
}

function answerNonRedistributable(snapshot: NetworkIntelligenceSnapshot): AdvisorOutput {
  const unresolved = snapshot.redistributionPlan.shortageReports.filter((r) => r.unresolvedUnits > 0);
  return {
    answerSummary: `${String(unresolved.length)} facility-medicine shortage(s) cannot be fully resolved by redistribution and require external procurement.`,
    keyFindings: unresolved
      .slice(0, MAX_ADVISOR_FINDINGS)
      .map(
        (u) =>
          `${u.destinationFacilityId} · ${u.medicineId}: ${String(u.unresolvedUnits)} unresolved units (${u.rejectedDonors[0]?.reason ?? 'Insufficient network surplus'})`,
      ),
    citedMetrics: unresolved.slice(0, 2).map((u) => ({
      label: `${u.destinationFacilityId} ${u.medicineId}`,
      value: `${String(u.unresolvedUnits)} unresolved`,
      facilityId: u.destinationFacilityId,
      medicineId: u.medicineId,
    })),
    recommendedActions: [
      {
        title: 'View Procurement Recommendations',
        routePath: '/app/procurement',
        rationale: 'Approve deduplicated simulated purchase orders.',
      },
    ],
    assumptions: ['Evaluated against active routes and donor safety-stock locks.'],
    limitations: [],
  };
}

/** Answers an operational query deterministically from computed intelligence outputs. */
export function buildDeterministicAdvisorResponse(
  query: string,
  dataset: SupplyChainDataset,
  snapshot: NetworkIntelligenceSnapshot,
): { output: AdvisorOutput; detectedTopic: AdvisorTopic } {
  const lower = query.toLowerCase();
  const topic = detectAdvisorTopic(lower);
  const medId = findMentionedMedicine(lower, snapshot);
  const facId = findMentionedFacility(lower, snapshot);

  const handlers: Readonly<Record<AdvisorTopic, () => AdvisorOutput>> = {
    demand_shock: () => answerDemandShock(query, dataset, snapshot),
    redistribution_supply: () => answerRedistribution(medId, snapshot),
    non_redistributable: () => answerNonRedistributable(snapshot),
    procurement_plan: () => answerNonRedistributable(snapshot),
    expiry_wastage: () => answerExpiry(facId, snapshot),
    pair_diagnosis: () => answerPairDiagnosis(facId, medId, snapshot),
    vulnerable_facilities: () =>
      facId || medId ? answerPairDiagnosis(facId, medId, snapshot) : answerVulnerableFacilities(snapshot),
  };

  return { output: handlers[topic](), detectedTopic: topic };
}
