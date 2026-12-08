/**
 * Intelligent procurement planning engine.
 * Computes inventory position, safety stock, lead-time demand, ROP,
 * deduplicates against confirmed POs and valid redistribution proposals,
 * and caps order quantities against expiry velocity.
 */

import { addDays } from './dates.js';
import type { ProcurementRecommendation, RedistributionPlan, StockoutForecast } from './intelligenceTypes.js';
import { buildProcurementExplanation, buildRedistributionContextText } from './procurementExplanation.js';
import type { FacilityMedicinePolicy, Medicine, SupplyChainDataset } from './schema.js';

const REVIEW_BUFFER_DAYS = 7;
const EXPIRY_ABSORPTION_FACTOR = 0.75;
const PRECISION_TWO = 100;

/** Options controlling procurement planning behavior. */
export interface ProcurementOptions {
  readonly ignoreRedistribution?: boolean;
}

interface PairProcurementCtx {
  readonly dataset: SupplyChainDataset;
  readonly forecast: StockoutForecast;
  readonly medicine: Medicine;
  readonly plan: RedistributionPlan;
  readonly supplierId: string;
  readonly ignoreRedistribution: boolean;
}

interface ProcurementMetrics {
  readonly inventoryPosition: number;
  readonly covered: number;
  readonly effectivePosition: number;
  readonly reservedOut: number;
  readonly leadTimeDemand: number;
  readonly reorderPoint: number;
  readonly rawGap: number;
}

function roundUpToMultiple(value: number, minQty: number, multiple: number): number {
  return Math.ceil(Math.max(value, minQty) / multiple) * multiple;
}

function sumOutboundReserved(dataset: SupplyChainDataset, facilityId: string, medicineId: string): number {
  return dataset.transfers
    .filter((t) => t.sourceFacilityId === facilityId && t.medicineId === medicineId && t.status === 'approved')
    .reduce((sum, t) => sum + t.quantity, 0);
}

function sumPlannedRedistributionInbound(
  dataset: SupplyChainDataset,
  plan: RedistributionPlan,
  facilityId: string,
  medicineId: string,
): number {
  const fromCandidates = plan.candidates
    .filter((c) => c.destinationFacilityId === facilityId && c.medicineId === medicineId)
    .reduce((sum, c) => sum + c.quantity, 0);
  const fromProposedTransfers = dataset.transfers
    .filter(
      (t) =>
        t.destinationFacilityId === facilityId &&
        t.medicineId === medicineId &&
        (t.status === 'proposed' || t.status === 'under_review'),
    )
    .reduce((sum, t) => sum + t.quantity, 0);
  return fromCandidates + fromProposedTransfers;
}

function computeOrderQtyAndTiming(
  ctx: PairProcurementCtx,
  rawGap: number,
): {
  recommendedOrderQty: number;
  estimatedCostUsd: number;
  suggestedOrderDate: string;
  expectedReplenishmentDate: string;
} {
  const { forecast, medicine } = ctx;
  const maxAbsorb = Math.floor(
    forecast.forecastDailyDemand * medicine.standardShelfLifeDays * EXPIRY_ABSORPTION_FACTOR,
  );
  const cappedGap = maxAbsorb >= medicine.minOrderQty ? Math.min(rawGap, maxAbsorb) : rawGap;
  const recommendedOrderQty = roundUpToMultiple(cappedGap, medicine.minOrderQty, medicine.orderMultiple);
  const estimatedCostUsd = Math.round(recommendedOrderQty * medicine.unitCostUsd * PRECISION_TWO) / PRECISION_TWO;
  const days = forecast.daysOfStockRemaining;
  const orderDate =
    days !== null && days <= forecast.leadTimeDays
      ? ctx.dataset.referenceDate
      : addDays(ctx.dataset.referenceDate, Math.max(0, (days ?? forecast.leadTimeDays) - forecast.leadTimeDays));
  return {
    recommendedOrderQty,
    estimatedCostUsd,
    suggestedOrderDate: orderDate === ctx.dataset.referenceDate ? 'IMMEDIATE' : orderDate,
    expectedReplenishmentDate: addDays(orderDate, forecast.leadTimeDays),
  };
}

function buildProcurementRecord(ctx: PairProcurementCtx, m: ProcurementMetrics): ProcurementRecommendation {
  const { forecast, medicine, plan, supplierId } = ctx;
  const orderInfo = computeOrderQtyAndTiming(ctx, m.rawGap);
  const redistributionEvaluation = buildRedistributionContextText(
    plan,
    m.covered,
    forecast.facilityId,
    forecast.medicineId,
  );
  const explanation = buildProcurementExplanation({
    facilityId: forecast.facilityId,
    medicine,
    inventoryPosition: m.inventoryPosition,
    reorderPoint: m.reorderPoint,
    coveredByRedistribution: m.covered,
    recommendedOrderQty: orderInfo.recommendedOrderQty,
    estimatedCostUsd: orderInfo.estimatedCostUsd,
    urgency: forecast.urgency,
    redistributionEvaluation,
    suggestedOrderDate: orderInfo.suggestedOrderDate,
  });
  return {
    recommendationId: `PROC-${forecast.facilityId}-${forecast.medicineId}`,
    facilityId: forecast.facilityId,
    medicineId: forecast.medicineId,
    supplierId,
    usableOnHand: forecast.usableOnHand,
    incomingConfirmedPoUnits: forecast.incomingConfirmedPoUnits,
    approvedInboundTransferUnits: forecast.incomingApprovedTransferUnits,
    reservedOutboundTransferUnits: m.reservedOut,
    coveredByRedistributionUnits: m.covered,
    inventoryPosition: m.inventoryPosition,
    effectivePositionAfterRedistribution: m.effectivePosition,
    safetyStockUnits: forecast.safetyStockUnits,
    leadTimeDemandUnits: m.leadTimeDemand,
    reorderPoint: m.reorderPoint,
    leadTimeDays: forecast.leadTimeDays,
    ...orderInfo,
    urgency: forecast.urgency,
    redistributionEvaluation,
    reason: `${redistributionEvaluation} Inventory position (${String(m.effectivePosition)}) < ROP (${String(m.reorderPoint)}).`,
    explanation,
  };
}

function evaluatePairProcurement(ctx: PairProcurementCtx): ProcurementRecommendation | null {
  const { dataset, forecast, plan, ignoreRedistribution } = ctx;
  const reservedOut = sumOutboundReserved(dataset, forecast.facilityId, forecast.medicineId);
  const inventoryPosition =
    forecast.usableOnHand + forecast.incomingConfirmedPoUnits + forecast.incomingApprovedTransferUnits - reservedOut;
  const covered = ignoreRedistribution
    ? 0
    : sumPlannedRedistributionInbound(dataset, plan, forecast.facilityId, forecast.medicineId);
  const effectivePosition = inventoryPosition + covered;
  const leadTimeDemand = Math.ceil(forecast.forecastDailyDemand * forecast.leadTimeDays);
  const reorderPoint = leadTimeDemand + forecast.safetyStockUnits;
  const stockoutSoon =
    forecast.daysOfStockRemaining !== null &&
    forecast.daysOfStockRemaining <= forecast.leadTimeDays + REVIEW_BUFFER_DAYS &&
    covered === 0;
  if (effectivePosition >= reorderPoint && !stockoutSoon) {
    return null;
  }
  const rawGap = Math.max(
    0,
    reorderPoint + Math.ceil(forecast.forecastDailyDemand * REVIEW_BUFFER_DAYS) - effectivePosition,
  );
  return rawGap > 0
    ? buildProcurementRecord(ctx, {
        inventoryPosition,
        covered,
        effectivePosition,
        reservedOut,
        leadTimeDemand,
        reorderPoint,
        rawGap,
      })
    : null;
}

function resolveSupplierId(
  dataset: SupplyChainDataset,
  policyMap: ReadonlyMap<string, FacilityMedicinePolicy>,
  pairKey: string,
): string {
  const policySupplier = policyMap.get(pairKey)?.supplierId;
  return policySupplier ?? dataset.suppliers[0]?.id ?? 'SUP-1';
}

/** Generates deduplicated procurement recommendations unresolved by existing stock or redistribution. */
export function computeProcurementRecommendations(
  dataset: SupplyChainDataset,
  forecasts: readonly StockoutForecast[],
  redistributionPlan: RedistributionPlan,
  options: ProcurementOptions = {},
): ProcurementRecommendation[] {
  const medicineMap = new Map(dataset.medicines.map((m) => [m.id, m]));
  const policyMap = new Map(dataset.policies.map((p) => [`${p.facilityId}::${p.medicineId}`, p]));
  const recs: ProcurementRecommendation[] = [];
  const ignoreRedistribution = Boolean(options.ignoreRedistribution);

  for (const forecast of forecasts) {
    const medicine = forecast.forecastDailyDemand > 0 ? medicineMap.get(forecast.medicineId) : undefined;
    if (!medicine) {
      continue;
    }
    const supplierId = resolveSupplierId(dataset, policyMap, `${forecast.facilityId}::${forecast.medicineId}`);
    const rec = evaluatePairProcurement({
      dataset,
      forecast,
      medicine,
      plan: redistributionPlan,
      supplierId,
      ignoreRedistribution,
    });
    if (rec) {
      recs.push(rec);
    }
  }
  return recs;
}
