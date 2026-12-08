/**
 * Isolated What-If Scenario Simulation engine.
 * Runs baseline vs shocked/intervened evaluations on deep clones without mutating store state.
 */

import { addDays } from './dates.js';
import { assessBatchExpiries } from './expiry.js';
import { forecastAllPairs } from './forecasting.js';
import { computeProcurementRecommendations } from './procurement.js';
import { computeRedistributionPlan } from './redistribution.js';
import { applyScenarioShocks } from './simulationShocks.js';
import type { SimulationRequest } from './apiSchema.js';
import type {
  RedistributionCandidate,
  ScenarioSimulationResult,
  SimulationOutcomeSummary,
  StockoutForecast,
} from './intelligenceTypes.js';
import type { SupplyChainDataset } from './schema.js';

const DEFAULT_SAMPLE_FACILITY = 'FAC-A';
const DEFAULT_SAMPLE_MEDICINE = 'MED-X';
const PRECISION_TWO = 100;

function stageTransferCandidate(
  dataset: SupplyChainDataset,
  cand: RedistributionCandidate,
): { savedUnits: number; savedUsd: number } {
  const batch = dataset.batches.find((b) => b.id === cand.batchId);
  if (!batch || batch.quantityOnHand - batch.reservedQuantity < cand.quantity) {
    return { savedUnits: 0, savedUsd: 0 };
  }
  batch.reservedQuantity += cand.quantity;
  dataset.transfers.push({
    id: `SIM-${cand.candidateId}`,
    sourceFacilityId: cand.sourceFacilityId,
    destinationFacilityId: cand.destinationFacilityId,
    medicineId: cand.medicineId,
    batchId: cand.batchId,
    lotNumber: cand.lotNumber,
    quantity: cand.quantity,
    status: 'approved',
    score: cand.score,
    transitHours: cand.transitHours,
    estimatedArrivalDate: cand.estimatedArrivalDate,
    simulatedTransportCostUsd: cand.simulatedTransportCostUsd,
    remainingShelfLifeAtArrivalDays: cand.remainingShelfLifeAtArrivalDays,
    donorStockAfterTransfer: cand.donorStockAfterTransfer,
    recipientDaysGained: cand.recipientDaysGained,
    wastageAvoidedUnits: cand.wastageAvoidedUnits,
    explanation: cand.explanation,
    createdByRole: 'network_coordinator',
    createdAt: `${dataset.referenceDate}T00:00:00.000Z`,
    updatedAt: `${dataset.referenceDate}T00:00:00.000Z`,
  });
  return { savedUnits: cand.wastageAvoidedUnits, savedUsd: cand.wastageAvoidedUsd };
}

function applyInterventionsToDraft(
  dataset: SupplyChainDataset,
  forecasts: readonly StockoutForecast[],
  expiryAssessments: ReturnType<typeof assessBatchExpiries>,
): { wastageSavedUnits: number; wastageSavedUsd: number } {
  const plan = computeRedistributionPlan(dataset, forecasts, expiryAssessments);
  let wastageSavedUnits = 0;
  let wastageSavedUsd = 0;

  for (const cand of plan.candidates) {
    const res = stageTransferCandidate(dataset, cand);
    wastageSavedUnits += res.savedUnits;
    wastageSavedUsd += res.savedUsd;
  }
  for (const rec of computeProcurementRecommendations(dataset, forecasts, plan)) {
    dataset.purchaseOrders.push({
      id: `SIM-${rec.recommendationId}`,
      facilityId: rec.facilityId,
      medicineId: rec.medicineId,
      supplierId: rec.supplierId,
      quantity: rec.recommendedOrderQty,
      estimatedCostUsd: rec.estimatedCostUsd,
      status: 'confirmed',
      orderDate: dataset.referenceDate,
      expectedArrivalDate: addDays(dataset.referenceDate, rec.leadTimeDays),
      reason: 'Simulated procurement intervention',
      createdByRole: 'network_coordinator',
      createdAt: `${dataset.referenceDate}T00:00:00.000Z`,
      updatedAt: `${dataset.referenceDate}T00:00:00.000Z`,
    });
  }
  return { wastageSavedUnits, wastageSavedUsd: Math.round(wastageSavedUsd * PRECISION_TWO) / PRECISION_TWO };
}

function summarizeRun(
  dataset: SupplyChainDataset,
  horizonDays: SimulationRequest['horizonDays'],
  sampleFacId: string,
  sampleMedId: string,
): { forecasts: StockoutForecast[]; summary: SimulationOutcomeSummary } {
  const forecasts = forecastAllPairs(dataset, horizonDays);
  const expiries = assessBatchExpiries(dataset, forecasts);
  const plan = computeRedistributionPlan(dataset, forecasts, expiries);
  const proc = computeProcurementRecommendations(dataset, forecasts, plan);
  const atRiskExpiry = expiries.filter((e) => !e.excludedFromUsableStock && e.daysToExpiry <= horizonDays);
  const sample = forecasts.find((f) => f.facilityId === sampleFacId && f.medicineId === sampleMedId) ?? forecasts[0];

  return {
    forecasts,
    summary: {
      criticalAlerts: forecasts.filter((f) => f.urgency === 'critical').length,
      highAlerts: forecasts.filter((f) => f.urgency === 'high').length,
      totalShortageUnits: forecasts.reduce((s, f) => s + f.expectedShortageUnits, 0),
      unitsAtExpiryRisk: atRiskExpiry.reduce((s, e) => s + e.unitsAtRisk, 0),
      estimatedExpiryLossUsd:
        Math.round(atRiskExpiry.reduce((s, e) => s + e.estimatedLossUsd, 0) * PRECISION_TWO) / PRECISION_TWO,
      totalProcurementUnits: proc.reduce((s, p) => s + p.recommendedOrderQty, 0),
      totalProcurementCostUsd:
        Math.round(proc.reduce((s, p) => s + p.estimatedCostUsd, 0) * PRECISION_TWO) / PRECISION_TWO,
      samplePairDaysRemaining: sample?.daysOfStockRemaining ?? null,
      samplePairTrajectory: sample?.trajectory ?? [],
    },
  };
}

function buildPairComparisons(
  baselineForecasts: readonly StockoutForecast[],
  simForecasts: readonly StockoutForecast[],
  applyInterventions: boolean,
): ScenarioSimulationResult['facilityMedicineComparisons'] {
  const baselineMap = new Map(baselineForecasts.map((f) => [`${f.facilityId}::${f.medicineId}`, f]));
  const actionApplied = applyInterventions ? 'Redistribution + PO staged' : 'Shock only (no intervention)';
  return simForecasts.map((sf) => {
    const bf = baselineMap.get(`${sf.facilityId}::${sf.medicineId}`);
    return {
      facilityId: sf.facilityId,
      medicineId: sf.medicineId,
      baselineDaysRemaining: bf?.daysOfStockRemaining ?? null,
      simulatedDaysRemaining: sf.daysOfStockRemaining,
      baselineShortageUnits: bf?.expectedShortageUnits ?? 0,
      simulatedShortageUnits: sf.expectedShortageUnits,
      actionApplied,
    };
  });
}

/** Executes an isolated baseline vs scenario simulation without altering the live store. */
export function runScenarioSimulation(
  baseDataset: SupplyChainDataset,
  params: SimulationRequest,
): ScenarioSimulationResult {
  const sampleFacId = params.targetFacilityId ?? DEFAULT_SAMPLE_FACILITY;
  const sampleMedId = params.targetMedicineId ?? DEFAULT_SAMPLE_MEDICINE;
  const baselineRun = summarizeRun(baseDataset, params.horizonDays, sampleFacId, sampleMedId);
  const simDataset = applyScenarioShocks(baseDataset, params);
  let savedWastage = { wastageSavedUnits: 0, wastageSavedUsd: 0 };
  if (params.applyRecommendedInterventions) {
    const preForecasts = forecastAllPairs(simDataset, params.horizonDays);
    savedWastage = applyInterventionsToDraft(simDataset, preForecasts, assessBatchExpiries(simDataset, preForecasts));
  }
  const simRun = summarizeRun(simDataset, params.horizonDays, sampleFacId, sampleMedId);
  const baseAlerts = baselineRun.summary.criticalAlerts + baselineRun.summary.highAlerts;
  const simAlerts = simRun.summary.criticalAlerts + simRun.summary.highAlerts;

  return {
    params,
    baseline: baselineRun.summary,
    simulated: simRun.summary,
    deltas: {
      stockoutsPrevented: baseAlerts - simAlerts,
      shortageUnitsReduced: baselineRun.summary.totalShortageUnits - simRun.summary.totalShortageUnits,
      expiryWastageUnitsAvoided: savedWastage.wastageSavedUnits,
      expiryLossUsdAvoided: savedWastage.wastageSavedUsd,
      procurementCostDeltaUsd:
        Math.round(
          (simRun.summary.totalProcurementCostUsd - baselineRun.summary.totalProcurementCostUsd) * PRECISION_TWO,
        ) / PRECISION_TWO,
      samplePairDaysDelta:
        (simRun.summary.samplePairDaysRemaining ?? 0) - (baselineRun.summary.samplePairDaysRemaining ?? 0),
    },
    facilityMedicineComparisons: buildPairComparisons(
      baselineRun.forecasts,
      simRun.forecasts,
      params.applyRecommendedInterventions,
    ),
    disclaimer: 'Simulated projection computed on isolated copy; live inventory and transfer records remain unchanged.',
  };
}
