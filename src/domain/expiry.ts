/**
 * Batch-level medicine expiry intelligence engine.
 * Models FEFO local absorption before expiration, classifies batch risk categories,
 * strictly excludes expired/quarantined/recalled stock, and recommends actions.
 */

import { daysBetween } from './dates.js';
import type { BatchExpiryAssessment, StockoutForecast } from './intelligenceTypes.js';
import type { DecisionExplanation, ExpiryCategory, InventoryBatch, Medicine, SupplyChainDataset } from './schema.js';

const EXPIRY_WEEK_DAYS = 7;
const EXPIRY_CRITICAL_DAYS = 15;
const EXPIRY_NEAR_DAYS = 30;
const EXPIRY_WATCH_DAYS = 60;
const EXPIRY_MODERATE_DAYS = 90;
const PRECISION_TWO = 100;

/** Allowed configurable expiry inspection windows. */
export const EXPIRY_WINDOWS = [
  EXPIRY_WEEK_DAYS,
  EXPIRY_CRITICAL_DAYS,
  EXPIRY_NEAR_DAYS,
  EXPIRY_WATCH_DAYS,
  EXPIRY_MODERATE_DAYS,
] as const;

function classifyUsableExpiryWindow(daysToExpiry: number): ExpiryCategory {
  if (daysToExpiry <= EXPIRY_CRITICAL_DAYS) {
    return 'critical_expiry';
  }
  if (daysToExpiry <= EXPIRY_NEAR_DAYS) {
    return 'near_expiry';
  }
  if (daysToExpiry <= EXPIRY_WATCH_DAYS) {
    return 'watch_expiry';
  }
  return daysToExpiry <= EXPIRY_MODERATE_DAYS ? 'moderate_watch' : 'healthy';
}

function classifyBatchExpiry(batch: InventoryBatch, daysToExpiry: number): ExpiryCategory {
  if (batch.status === 'quarantined') {
    return 'quarantined';
  }
  if (batch.status === 'recalled') {
    return 'recalled';
  }
  if (batch.status === 'expired' || daysToExpiry <= 0) {
    return 'expired_exclude';
  }
  return classifyUsableExpiryWindow(daysToExpiry);
}

function chooseAction(
  category: ExpiryCategory,
  unitsAtRisk: number,
  daysToExpiry: number,
): BatchExpiryAssessment['recommendedAction'] {
  if (category === 'expired_exclude' || category === 'quarantined' || category === 'recalled') {
    return 'exclude_dispose';
  }
  if (unitsAtRisk > 0 && daysToExpiry <= EXPIRY_NEAR_DAYS) {
    return 'redistribute';
  }
  if (unitsAtRisk > 0) {
    return 'defer_po';
  }
  return daysToExpiry <= EXPIRY_NEAR_DAYS ? 'prioritize_fefo' : 'monitor';
}

function buildExpiryExplanation(ctx: {
  batch: InventoryBatch;
  medicine: Medicine;
  category: ExpiryCategory;
  daysToExpiry: number;
  unitsAtRisk: number;
  projectedConsumed: number;
  action: BatchExpiryAssessment['recommendedAction'];
}): DecisionExplanation {
  const excluded = ctx.category === 'expired_exclude' || ctx.category === 'quarantined' || ctx.category === 'recalled';
  return {
    summary: excluded
      ? `Lot ${ctx.batch.lotNumber} (${String(ctx.batch.quantityOnHand)} ${ctx.medicine.unitOfMeasure}) is excluded from usable stock.`
      : `Lot ${ctx.batch.lotNumber} expires in ${String(ctx.daysToExpiry)}d; ${String(ctx.unitsAtRisk)} ${ctx.medicine.unitOfMeasure} projected unused.`,
    whatDetected: excluded ? `Non-usable lot status: ${ctx.category}` : `Expiry exposure window: ${ctx.category}`,
    entityContext: `${ctx.batch.facilityId} · ${ctx.medicine.name} · Lot ${ctx.batch.lotNumber}`,
    triggeredDrivers: [
      `Batch expiry date: ${ctx.batch.expiryDate} (${String(ctx.daysToExpiry)} days from reference date)`,
      excluded
        ? `Status '${ctx.batch.status}' prohibits clinical dispensing or inter-facility transfer`
        : `FEFO local demand absorbs ${String(ctx.projectedConsumed)} of ${String(ctx.batch.quantityOnHand)} units before expiry`,
    ],
    urgencyLabel: ctx.category.toUpperCase(),
    preferredAction: ctx.action,
    rationale: excluded
      ? 'Hard safety invariant excludes expired, quarantined, and recalled batches from stock coverage and redistribution.'
      : `Projected local consumption leaves ${String(ctx.unitsAtRisk)} excess units unabsorbed before ${ctx.batch.expiryDate}.`,
    alternativesAndConstraints: [],
    estimatedImpact: `Avoidable expiry exposure valued at $${String(Math.round(ctx.unitsAtRisk * ctx.medicine.unitCostUsd * PRECISION_TWO) / PRECISION_TWO)}.`,
    assumptions: ['FEFO order depletes earliest-expiring usable lots first within the facility.'],
  };
}

function evaluateSingleBatch(
  batch: InventoryBatch,
  medicine: Medicine,
  dailyDemand: number,
  referenceDate: string,
  priorConsumed: number,
): { assessment: BatchExpiryAssessment; nextPriorConsumed: number } {
  const daysToExpiry = daysBetween(referenceDate, batch.expiryDate);
  const category = classifyBatchExpiry(batch, daysToExpiry);
  const excluded = category === 'expired_exclude' || category === 'quarantined' || category === 'recalled';
  const availableQty = excluded ? 0 : Math.max(0, batch.quantityOnHand - batch.reservedQuantity);
  const totalLocalDemand = Math.floor(dailyDemand * Math.max(0, daysToExpiry));
  const projectedConsumed = excluded ? 0 : Math.min(availableQty, Math.max(0, totalLocalDemand - priorConsumed));
  const unitsAtRisk = excluded ? batch.quantityOnHand : Math.max(0, availableQty - projectedConsumed);
  const action = chooseAction(category, unitsAtRisk, daysToExpiry);
  const explanation = buildExpiryExplanation({
    batch,
    medicine,
    category,
    daysToExpiry,
    unitsAtRisk,
    projectedConsumed,
    action,
  });

  return {
    nextPriorConsumed: priorConsumed + projectedConsumed,
    assessment: {
      batchId: batch.id,
      lotNumber: batch.lotNumber,
      facilityId: batch.facilityId,
      medicineId: batch.medicineId,
      expiryDate: batch.expiryDate,
      daysToExpiry,
      quantityOnHand: batch.quantityOnHand,
      reservedQuantity: batch.reservedQuantity,
      availableQuantity: availableQty,
      status: batch.status,
      category,
      projectedLocalConsumptionBeforeExpiry: projectedConsumed,
      unitsAtRisk,
      estimatedLossUsd: Math.round(unitsAtRisk * medicine.unitCostUsd * PRECISION_TWO) / PRECISION_TWO,
      recommendedAction: action,
      excludedFromUsableStock: excluded,
      explanation,
    },
  };
}

function assessBatchGroup(
  pairBatches: readonly InventoryBatch[],
  dailyDemand: number,
  referenceDate: string,
  medicineMap: ReadonlyMap<string, Medicine>,
): BatchExpiryAssessment[] {
  const sorted = [...pairBatches].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  const results: BatchExpiryAssessment[] = [];
  let priorConsumed = 0;

  for (const batch of sorted) {
    const medicine = medicineMap.get(batch.medicineId);
    if (!medicine) {
      continue;
    }
    const evaluated = evaluateSingleBatch(batch, medicine, dailyDemand, referenceDate, priorConsumed);
    priorConsumed = evaluated.nextPriorConsumed;
    results.push(evaluated.assessment);
  }
  return results;
}

/** Evaluates FEFO batch expiry exposure across all facilities and medicines. */
export function assessBatchExpiries(
  dataset: SupplyChainDataset,
  forecasts: readonly StockoutForecast[],
): BatchExpiryAssessment[] {
  const medicineMap = new Map(dataset.medicines.map((m) => [m.id, m]));
  const forecastMap = new Map(forecasts.map((f) => [`${f.facilityId}::${f.medicineId}`, f]));
  const batchesByPair = new Map<string, InventoryBatch[]>();

  for (const batch of dataset.batches) {
    const key = `${batch.facilityId}::${batch.medicineId}`;
    const list = batchesByPair.get(key) ?? [];
    list.push(batch);
    batchesByPair.set(key, list);
  }

  const assessments: BatchExpiryAssessment[] = [];
  for (const [key, pairBatches] of batchesByPair.entries()) {
    const dailyDemand = forecastMap.get(key)?.forecastDailyDemand ?? 0;
    assessments.push(...assessBatchGroup(pairBatches, dailyDemand, dataset.referenceDate, medicineMap));
  }
  return assessments.sort((a, b) => a.daysToExpiry - b.daysToExpiry);
}
