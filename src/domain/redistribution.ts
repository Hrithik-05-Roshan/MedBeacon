/**
 * Constraint-aware smart inter-facility stock redistribution planner.
 * Orchestrates network-wide donor selection, non-double-allocation, and shortage reporting.
 */

import { evaluateBatchCandidate, type CandidateEvalCtx } from './redistributionConstraints.js';
import { buildPairMaps, computeDonorReserve, computeRecipientNeed, type PairMaps } from './redistributionScorer.js';
import type {
  BatchExpiryAssessment,
  RedistributionCandidate,
  RedistributionPlan,
  RedistributionShortageReport,
  RejectedDonorCandidate,
  StockoutForecast,
} from './intelligenceTypes.js';
import type { HealthcareFacility, SupplyChainDataset } from './schema.js';

function recordBatchResult(
  out: { candidate: RedistributionCandidate } | { failure: string },
  options: RedistributionCandidate[],
  failures: string[],
): void {
  if ('candidate' in out) {
    options.push(out.candidate);
  } else {
    failures.push(out.failure);
  }
}

function collectDonorOptions(
  ctx: CandidateEvalCtx,
  donor: HealthcareFacility,
): { options: RedistributionCandidate[]; rejected?: RejectedDonorCandidate } {
  const pairKey = `${donor.id}::${ctx.medicine.id}`;
  const donorBatches = ctx.maps.usableBatchesByPair.get(pairKey) ?? [];
  const donorUsableTotal = donorBatches.reduce(
    (sum, b) => sum + Math.max(0, b.quantityOnHand - b.reservedQuantity - (ctx.virtualBatchAllocated.get(b.id) ?? 0)),
    0,
  );
  const donorReserve = computeDonorReserve(ctx.maps.forecasts.get(pairKey));
  const options: RedistributionCandidate[] = [];
  const failures: string[] = [];
  for (const batch of donorBatches) {
    recordBatchResult(evaluateBatchCandidate(ctx, donor, batch, donorUsableTotal, donorReserve), options, failures);
  }
  if (donorBatches.length === 0) {
    failures.push(`No usable unexpired ${ctx.medicine.id} batches held at ${donor.id}`);
  }
  if (options.length === 0 && failures.length > 0) {
    return {
      options,
      rejected: { donorFacilityId: donor.id, reason: String(failures[0]), failedConstraints: failures },
    };
  }
  return { options };
}

function allocateOptions(
  options: RedistributionCandidate[],
  rawNeed: number,
  virtualBatchAllocated: Map<string, number>,
): { chosen: RedistributionCandidate[]; remainingNeed: number } {
  options.sort((a, b) => b.score - a.score);
  let remainingNeed = rawNeed;
  const chosen: RedistributionCandidate[] = [];
  for (const opt of options) {
    if (remainingNeed <= 0) {
      break;
    }
    const allocQty = Math.min(opt.quantity, remainingNeed);
    virtualBatchAllocated.set(opt.batchId, (virtualBatchAllocated.get(opt.batchId) ?? 0) + allocQty);
    remainingNeed -= allocQty;
    chosen.push(allocQty === opt.quantity ? opt : { ...opt, quantity: allocQty });
  }
  return { chosen, remainingNeed };
}

function emptyShortageReport(facilityId: string, medicineId: string): RedistributionShortageReport {
  return {
    destinationFacilityId: facilityId,
    medicineId,
    recipientNeedUnits: 0,
    resolvedUnits: 0,
    unresolvedUnits: 0,
    rejectedDonors: [],
  };
}

function gatherAllDonorCandidates(ctx: CandidateEvalCtx): {
  allOptions: RedistributionCandidate[];
  rejectedDonors: RejectedDonorCandidate[];
} {
  const allOptions: RedistributionCandidate[] = [];
  const rejectedDonors: RejectedDonorCandidate[] = [];
  for (const donor of ctx.dataset.facilities) {
    if (donor.id === ctx.recipient.id) {
      continue;
    }
    const res = collectDonorOptions(ctx, donor);
    allOptions.push(...res.options);
    if (res.rejected) {
      rejectedDonors.push(res.rejected);
    }
  }
  return { allOptions, rejectedDonors };
}

function planSingleShortage(
  dataset: SupplyChainDataset,
  maps: PairMaps,
  forecast: StockoutForecast,
  virtualBatchAllocated: Map<string, number>,
): { candidates: RedistributionCandidate[]; report: RedistributionShortageReport } {
  const medicine = maps.medicines.get(forecast.medicineId);
  const recipient = maps.facilities.get(forecast.facilityId);
  const rawNeed = computeRecipientNeed(dataset, forecast, maps.pendingTransfersByPair);
  if (!medicine || !recipient || rawNeed <= 0) {
    return { candidates: [], report: emptyShortageReport(forecast.facilityId, forecast.medicineId) };
  }
  const ctx: CandidateEvalCtx = {
    dataset,
    maps,
    recipientForecast: forecast,
    medicine,
    recipient,
    recipientNeed: rawNeed,
    virtualBatchAllocated,
  };
  const { allOptions, rejectedDonors } = gatherAllDonorCandidates(ctx);
  const { chosen, remainingNeed } = allocateOptions(allOptions, rawNeed, virtualBatchAllocated);
  return {
    candidates: chosen,
    report: {
      destinationFacilityId: recipient.id,
      medicineId: medicine.id,
      recipientNeedUnits: rawNeed,
      resolvedUnits: rawNeed - remainingNeed,
      unresolvedUnits: remainingNeed,
      rejectedDonors,
    },
  };
}

/** Plans non-double-allocating network-wide redistribution candidates across all shortages. */
export function computeRedistributionPlan(
  dataset: SupplyChainDataset,
  forecasts: readonly StockoutForecast[],
  expiryAssessments: readonly BatchExpiryAssessment[],
): RedistributionPlan {
  const maps = buildPairMaps(dataset, forecasts, expiryAssessments);
  const virtualBatchAllocated = new Map<string, number>();
  const allCandidates: RedistributionCandidate[] = [];
  const shortageReports: RedistributionShortageReport[] = [];

  for (const forecast of forecasts) {
    const isAtRisk =
      forecast.urgency === 'critical' ||
      forecast.urgency === 'high' ||
      (forecast.daysOfStockRemaining !== null &&
        forecast.daysOfStockRemaining <= forecast.leadTimeDays + forecast.safetyStockDays);
    if (!isAtRisk) {
      continue;
    }
    const { candidates, report } = planSingleShortage(dataset, maps, forecast, virtualBatchAllocated);
    allCandidates.push(...candidates);
    if (report.recipientNeedUnits > 0) {
      shortageReports.push(report);
    }
  }
  return { candidates: allCandidates, shortageReports };
}
