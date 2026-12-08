/**
 * Batch-aware FEFO stockout forecasting engine for facility-medicine pairs.
 */

import { addDays } from './dates.js';
import {
  collectInboundLots,
  simulateFefoTrajectory,
  type FefoSimulationResult,
  type InboundLookupIndex,
  type InboundSummary,
  type SimLot,
} from './fefoTrajectory.js';
import { buildForecastDrivers, buildForecastExplanation, classifyForecastUrgency } from './forecastExplanation.js';
import { computeLeadTimeStockoutProbability, estimatePairDemand, type DemandEstimate } from './forecastModels.js';
import { isBatchUsable, summarizePairInventory } from './inventory.js';
import type { HorizonDays } from './apiSchema.js';
import type { StockoutForecast } from './intelligenceTypes.js';
import type {
  ConsumptionRecord,
  FacilityMedicinePolicy,
  HealthcareFacility,
  InventoryBatch,
  Medicine,
  PurchaseOrder,
  Supplier,
  SupplyChainDataset,
  TransferRecord,
  UrgencyTier,
} from './schema.js';

const TRAJECTORY_HORIZON_MAX = 90;
const DEFAULT_LEAD_DAYS = 10;

interface PreparedPair {
  readonly ref: string;
  readonly inv: ReturnType<typeof summarizePairInventory>;
  readonly inbound: InboundSummary;
  readonly safetyStockDays: number;
  readonly leadTimeDays: number;
  readonly estimate: DemandEstimate;
  readonly sim: FefoSimulationResult;
}

interface ForecastDatasetIndex extends InboundLookupIndex {
  readonly supplierMap: ReadonlyMap<string, Supplier>;
  readonly consumptionByPair: ReadonlyMap<string, readonly ConsumptionRecord[]>;
  readonly batchesByPair: ReadonlyMap<string, readonly InventoryBatch[]>;
}

function appendPairEntry<T>(map: Map<string, T[]>, key: string, item: T): void {
  const bucket = map.get(key);
  if (bucket) {
    bucket.push(item);
  } else {
    map.set(key, [item]);
  }
}

function buildForecastIndex(dataset: SupplyChainDataset): ForecastDatasetIndex {
  const consumptionByPair = new Map<string, ConsumptionRecord[]>();
  for (const r of dataset.consumptionHistory) {
    appendPairEntry(consumptionByPair, `${r.facilityId}::${r.medicineId}`, r);
  }
  const batchesByPair = new Map<string, InventoryBatch[]>();
  const batchesById = new Map<string, InventoryBatch>();
  for (const b of dataset.batches) {
    appendPairEntry(batchesByPair, `${b.facilityId}::${b.medicineId}`, b);
    batchesById.set(b.id, b);
  }
  const posByPair = new Map<string, PurchaseOrder[]>();
  for (const po of dataset.purchaseOrders) {
    appendPairEntry(posByPair, `${po.facilityId}::${po.medicineId}`, po);
  }
  const transfersByPair = new Map<string, TransferRecord[]>();
  for (const tr of dataset.transfers) {
    appendPairEntry(transfersByPair, `${tr.destinationFacilityId}::${tr.medicineId}`, tr);
  }
  return {
    supplierMap: new Map(dataset.suppliers.map((s) => [s.id, s])),
    consumptionByPair,
    batchesByPair,
    batchesById,
    posByPair,
    transfersByPair,
  };
}

function collectUsableLots(batches: readonly InventoryBatch[], ref: string, facId: string, medId: string): SimLot[] {
  return batches
    .filter((b) => b.facilityId === facId && b.medicineId === medId && isBatchUsable(b, ref))
    .map((b) => ({ qty: Math.max(0, b.quantityOnHand - b.reservedQuantity), expiryDate: b.expiryDate }))
    .filter((l) => l.qty > 0);
}

interface PairForecastInput {
  readonly dataset: SupplyChainDataset;
  readonly facility: HealthcareFacility;
  readonly medicine: Medicine;
  readonly policy: FacilityMedicinePolicy | undefined;
  readonly horizonDays: HorizonDays;
  readonly idx?: ForecastDatasetIndex;
}

function findSupplierForPolicy(
  dataset: SupplyChainDataset,
  policy: FacilityMedicinePolicy | undefined,
  supplierMap?: ReadonlyMap<string, Supplier>,
): Supplier | undefined {
  const id = policy?.supplierId;
  if (!id) {
    return dataset.suppliers[0];
  }
  return supplierMap?.get(id) ?? dataset.suppliers.find((s) => s.id === id) ?? dataset.suppliers[0];
}

function resolvePolicyTiming(
  dataset: SupplyChainDataset,
  facility: HealthcareFacility,
  policy: FacilityMedicinePolicy | undefined,
  supplierMap?: ReadonlyMap<string, Supplier>,
): { safetyStockDays: number; leadTimeDays: number } {
  const safetyStockDays = policy ? policy.safetyStockDays : facility.defaultSafetyStockDays;
  const supplier = findSupplierForPolicy(dataset, policy, supplierMap);
  const baseLead = policy ? policy.leadTimeDays : (supplier?.defaultLeadTimeDays ?? DEFAULT_LEAD_DAYS);
  const delayDays = supplier ? supplier.delayActiveDays : 0;
  return { safetyStockDays, leadTimeDays: baseLead + delayDays };
}

function preparePairSimulation(input: PairForecastInput): PreparedPair {
  const { dataset, facility, medicine, policy, horizonDays, idx } = input;
  const ref = dataset.referenceDate;
  const pairKey = `${facility.id}::${medicine.id}`;
  const { safetyStockDays, leadTimeDays } = resolvePolicyTiming(dataset, facility, policy, idx?.supplierMap);
  const pairHistory = idx
    ? (idx.consumptionByPair.get(pairKey) ?? [])
    : dataset.consumptionHistory.filter((r) => r.facilityId === facility.id && r.medicineId === medicine.id);
  const pairBatches = idx ? (idx.batchesByPair.get(pairKey) ?? []) : dataset.batches;
  const estimate = estimatePairDemand(pairHistory, ref, Math.max(horizonDays, TRAJECTORY_HORIZON_MAX));
  const inv = summarizePairInventory(pairBatches, facility.id, medicine.id, ref);
  const inbound = collectInboundLots(dataset, facility.id, medicine, ref, idx);
  const usableLots = collectUsableLots(pairBatches, ref, facility.id, medicine.id);
  const sim =
    inv.usableAvailable === 0 && estimate.forecastDailyDemand > 0
      ? {
          ...simulateFefoTrajectory([], inbound.lots, estimate, ref, horizonDays),
          exactDaysRemaining: 0,
          daysOfStockRemaining: 0,
          estimatedStockoutDate: ref,
        }
      : simulateFefoTrajectory(usableLots, inbound.lots, estimate, ref, horizonDays);
  return { ref, inv, inbound, safetyStockDays, leadTimeDays, estimate, sim };
}

function buildInventoryFields(p: PreparedPair, safetyStockUnits: number) {
  return {
    usableOnHand: p.inv.usableAvailable,
    reservedOnHand: p.inv.reservedOnHand,
    excludedExpiredOrQuarantined: p.inv.excludedNonUsable,
    incomingConfirmedPoUnits: p.inbound.incomingPoUnits,
    incomingApprovedTransferUnits: p.inbound.incomingTransferUnits,
    safetyStockDays: p.safetyStockDays,
    safetyStockUnits,
    leadTimeDays: p.leadTimeDays,
    forecastDailyDemand: p.estimate.forecastDailyDemand,
    modelUsed: p.estimate.modelUsed,
    dataQuality: p.estimate.dataQuality,
    observedDaysCount: p.estimate.observedDaysCount,
    missingDaysCount: p.estimate.missingDaysCount,
    spikeDetected: p.estimate.spikeDetected,
    spikeRatio: p.estimate.spikeRatio,
    spikeZScore: p.estimate.spikeZScore,
  };
}

function buildForecastResult(
  facility: HealthcareFacility,
  medicine: Medicine,
  horizonDays: HorizonDays,
  p: PreparedPair & {
    safetyStockUnits: number;
    urgency: UrgencyTier;
    prob: ReturnType<typeof computeLeadTimeStockoutProbability>;
    drivers: readonly string[];
  },
): StockoutForecast {
  const daysLeft = p.sim.daysOfStockRemaining;
  const deadline = p.sim.estimatedStockoutDate && daysLeft !== null ? addDays(p.ref, Math.max(0, daysLeft - 1)) : null;
  const explanation = buildForecastExplanation({
    facility,
    medicine,
    urgency: p.urgency,
    drivers: p.drivers,
    sim: p.sim,
    usableOnHand: p.inv.usableAvailable,
    dailyDemand: p.estimate.forecastDailyDemand,
  });
  return {
    facilityId: facility.id,
    medicineId: medicine.id,
    referenceDate: p.ref,
    horizonDays,
    ...buildInventoryFields(p, p.safetyStockUnits),
    daysOfStockRemaining: daysLeft,
    exactDaysRemaining: p.sim.exactDaysRemaining,
    estimatedStockoutDate: p.sim.estimatedStockoutDate,
    urgency: p.urgency,
    expectedShortageUnits: p.sim.expectedShortageUnits,
    interventionDeadlineDate: deadline,
    stockoutProbability: p.prob.stockoutProbability,
    calibrationMethod: p.prob.calibrationMethod,
    backtest: p.estimate.backtest,
    contributingFactors: p.drivers,
    observedSeries: p.estimate.observedSeries,
    trajectory: p.sim.trajectory.slice(0, horizonDays),
    explanation,
  };
}

function forecastWithContext(input: PairForecastInput): StockoutForecast {
  const { facility, medicine, horizonDays } = input;
  const prep = preparePairSimulation(input);
  const safetyStockUnits = Math.ceil(prep.estimate.forecastDailyDemand * prep.safetyStockDays);
  const urgency = classifyForecastUrgency(
    prep.inv.usableAvailable,
    prep.sim.daysOfStockRemaining,
    prep.leadTimeDays,
    prep.safetyStockDays,
    prep.estimate.forecastDailyDemand,
  );
  const inboundInLead = prep.inbound.lots
    .filter((l) => l.arrivalDay <= prep.leadTimeDays)
    .reduce((s, l) => s + l.qty, 0);
  const prob = computeLeadTimeStockoutProbability(
    prep.estimate.backtest,
    prep.leadTimeDays,
    prep.estimate.forecastDailyDemand,
    prep.inv.usableAvailable + inboundInLead,
  );
  const drivers = buildForecastDrivers({
    usableOnHand: prep.inv.usableAvailable,
    safetyStockUnits,
    daysRemaining: prep.sim.daysOfStockRemaining,
    leadTimeDays: prep.leadTimeDays,
    estimate: prep.estimate,
    excludedUnits: prep.inv.excludedNonUsable,
  });
  return buildForecastResult(facility, medicine, horizonDays, { ...prep, safetyStockUnits, urgency, prob, drivers });
}

/** Computes predictive FEFO stockout forecast for a single facility-medicine pair. */
export function forecastFacilityMedicine(
  dataset: SupplyChainDataset,
  facility: HealthcareFacility,
  medicine: Medicine,
  policy: FacilityMedicinePolicy | undefined,
  horizonDays: HorizonDays,
): StockoutForecast {
  return forecastWithContext({ dataset, facility, medicine, policy, horizonDays });
}

/** Forecasts every active (facility, medicine) pair in the dataset, sorted by urgency. */
export function forecastAllPairs(dataset: SupplyChainDataset, horizonDays: HorizonDays): StockoutForecast[] {
  const idx = buildForecastIndex(dataset);
  const facilityMap = new Map(dataset.facilities.map((f) => [f.id, f]));
  const medicineMap = new Map(dataset.medicines.map((m) => [m.id, m]));
  const policyMap = new Map(dataset.policies.map((p) => [`${p.facilityId}::${p.medicineId}`, p]));
  const pairKeys = new Map<string, { facilityId: string; medicineId: string }>();
  for (const p of dataset.policies) {
    pairKeys.set(`${p.facilityId}::${p.medicineId}`, { facilityId: p.facilityId, medicineId: p.medicineId });
  }
  for (const b of dataset.batches) {
    pairKeys.set(`${b.facilityId}::${b.medicineId}`, { facilityId: b.facilityId, medicineId: b.medicineId });
  }

  const rank: Readonly<Record<UrgencyTier, number>> = { critical: 0, high: 1, moderate: 2, low: 3 };
  const results: StockoutForecast[] = [];
  for (const pair of pairKeys.values()) {
    const facility = facilityMap.get(pair.facilityId);
    const medicine = medicineMap.get(pair.medicineId);
    if (facility && medicine) {
      results.push(
        forecastWithContext({
          dataset,
          facility,
          medicine,
          policy: policyMap.get(`${pair.facilityId}::${pair.medicineId}`),
          horizonDays,
          idx,
        }),
      );
    }
  }
  return results.sort(
    (a, b) =>
      rank[a.urgency] - rank[b.urgency] ||
      (a.daysOfStockRemaining ?? Number.POSITIVE_INFINITY) - (b.daysOfStockRemaining ?? Number.POSITIVE_INFINITY),
  );
}
