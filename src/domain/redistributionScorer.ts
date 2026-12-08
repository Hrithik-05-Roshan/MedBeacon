/**
 * Multi-factor candidate scoring, constraint checklist builder, and explanation generator
 * for the Smart Redistribution Engine.
 */

import { addDays } from './dates.js';
import { isBatchUsable } from './inventory.js';
import type {
  BatchExpiryAssessment,
  ConstraintCheckResult,
  RedistributionCandidate,
  StockoutForecast,
} from './intelligenceTypes.js';
import type {
  DecisionExplanation,
  HealthcareFacility,
  InventoryBatch,
  Medicine,
  SupplyChainDataset,
  TransportationRoute,
} from './schema.js';

const MIN_RECIPIENT_DEMAND_FLOOR = 0.5;
const MIN_PROTECTION_DAYS = 14;
const MIN_TARGET_DAYS = 14;
const MAX_TRANSIT_HOURS_REF = 72;
const MAX_UNIT_COST_REF = 10;
const WEIGHT_WASTAGE = 0.35;
const WEIGHT_TRANSIT = 0.3;
const WEIGHT_BUFFER = 0.2;
const WEIGHT_COST = 0.15;
const PRECISION_TWO = 100;
const PRECISION_THREE = 1000;

/** Lookup maps for fast multi-facility redistribution planning. */
export interface PairMaps {
  readonly facilities: ReadonlyMap<string, HealthcareFacility>;
  readonly medicines: ReadonlyMap<string, Medicine>;
  readonly forecasts: ReadonlyMap<string, StockoutForecast>;
  readonly expiryByBatch: ReadonlyMap<string, BatchExpiryAssessment>;
  readonly routeMap: ReadonlyMap<string, TransportationRoute>;
  readonly usableBatchesByPair: ReadonlyMap<string, readonly InventoryBatch[]>;
  readonly pendingTransfersByPair: ReadonlyMap<string, number>;
}

function indexUsableBatchesByPair(dataset: SupplyChainDataset): Map<string, InventoryBatch[]> {
  const usableBatchesByPair = new Map<string, InventoryBatch[]>();
  for (const b of dataset.batches) {
    if (!isBatchUsable(b, dataset.referenceDate)) {
      continue;
    }
    const key = `${b.facilityId}::${b.medicineId}`;
    const list = usableBatchesByPair.get(key);
    if (list) {
      list.push(b);
    } else {
      usableBatchesByPair.set(key, [b]);
    }
  }
  for (const list of usableBatchesByPair.values()) {
    list.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  }
  return usableBatchesByPair;
}

function indexPendingTransfersByPair(dataset: SupplyChainDataset): Map<string, number> {
  const pendingTransfersByPair = new Map<string, number>();
  for (const t of dataset.transfers) {
    if (t.status === 'proposed' || t.status === 'under_review') {
      const key = `${t.destinationFacilityId}::${t.medicineId}`;
      pendingTransfersByPair.set(key, (pendingTransfersByPair.get(key) ?? 0) + t.quantity);
    }
  }
  return pendingTransfersByPair;
}

/** Builds indexed lookup maps over facilities, medicines, forecasts, expiry, routes, usable lots, and queued transfers. */
export function buildPairMaps(
  dataset: SupplyChainDataset,
  forecasts: readonly StockoutForecast[],
  expiries: readonly BatchExpiryAssessment[],
): PairMaps {
  const routeMap = new Map<string, TransportationRoute>();
  for (const route of dataset.routes) {
    routeMap.set(`${route.fromFacilityId}::${route.toFacilityId}`, route);
  }
  return {
    facilities: new Map(dataset.facilities.map((f) => [f.id, f])),
    medicines: new Map(dataset.medicines.map((m) => [m.id, m])),
    forecasts: new Map(forecasts.map((f) => [`${f.facilityId}::${f.medicineId}`, f])),
    expiryByBatch: new Map(expiries.map((e) => [e.batchId, e])),
    routeMap,
    usableBatchesByPair: indexUsableBatchesByPair(dataset),
    pendingTransfersByPair: indexPendingTransfersByPair(dataset),
  };
}

/** Computes net unfulfilled shortage units at the recipient after queued inflows. */
export function computeRecipientNeed(
  dataset: SupplyChainDataset,
  forecast: StockoutForecast,
  pendingTransfersByPair?: ReadonlyMap<string, number>,
): number {
  if (forecast.forecastDailyDemand <= 0) {
    return 0;
  }
  const targetDays = Math.max(forecast.leadTimeDays + forecast.safetyStockDays, MIN_TARGET_DAYS);
  const rop = Math.ceil(forecast.forecastDailyDemand * forecast.leadTimeDays) + forecast.safetyStockUnits;
  const targetUnits = Math.max(Math.ceil(forecast.forecastDailyDemand * targetDays), rop);
  const queuedPending = pendingTransfersByPair
    ? (pendingTransfersByPair.get(`${forecast.facilityId}::${forecast.medicineId}`) ?? 0)
    : dataset.transfers
        .filter(
          (t) =>
            t.destinationFacilityId === forecast.facilityId &&
            t.medicineId === forecast.medicineId &&
            (t.status === 'proposed' || t.status === 'under_review'),
        )
        .reduce((sum, t) => sum + t.quantity, 0);
  return Math.max(
    0,
    targetUnits -
      forecast.usableOnHand -
      forecast.incomingConfirmedPoUnits -
      forecast.incomingApprovedTransferUnits -
      queuedPending,
  );
}

/** Computes minimum protected stock a donor facility must retain locally. */
export function computeDonorReserve(donorForecast: StockoutForecast | undefined): number {
  if (!donorForecast || donorForecast.forecastDailyDemand <= 0) {
    return 0;
  }
  return (
    Math.ceil(donorForecast.forecastDailyDemand * Math.max(donorForecast.leadTimeDays, MIN_PROTECTION_DAYS)) +
    donorForecast.safetyStockUnits
  );
}

/** Input context required to construct a scored redistribution candidate. */
export interface BuildCandidateInput {
  readonly referenceDate: string;
  readonly donor: HealthcareFacility;
  readonly recipient: HealthcareFacility;
  readonly medicine: Medicine;
  readonly recipientForecast: StockoutForecast;
  readonly expiryByBatch: ReadonlyMap<string, BatchExpiryAssessment>;
  readonly batch: InventoryBatch;
  readonly route: TransportationRoute;
  readonly donorUsableTotal: number;
  readonly donorReserve: number;
  readonly recipientNeed: number;
  readonly arrivalDay: number;
  readonly shelfLifeAtArrival: number;
  readonly quantity: number;
}

function buildConstraintChecklist(
  p: BuildCandidateInput,
  donorAfter: number,
  arrivesLate: boolean,
): ConstraintCheckResult[] {
  return [
    {
      constraint: 'Exact Medicine & Unit Match',
      passed: true,
      detail: `${p.medicine.name} (${p.medicine.unitOfMeasure})`,
    },
    {
      constraint: 'Usable Unexpired Batch',
      passed: true,
      detail: `Lot ${p.batch.lotNumber} (${p.batch.status}, exp ${p.batch.expiryDate})`,
    },
    {
      constraint: 'Cold-Chain Compatibility',
      passed: true,
      detail: `${p.medicine.storageClass} supported on ${p.route.id}`,
    },
    {
      constraint: 'Route Active & Capacity',
      passed: true,
      detail: `${String(p.quantity)} <= ${String(p.route.maxUnitsPerShipment)} max units`,
    },
    {
      constraint: 'Donor Safety Stock Preserved',
      passed: true,
      detail: `${String(donorAfter)} remaining >= ${String(p.donorReserve)} reserve`,
    },
    {
      constraint: 'Timely Arrival Before Stockout',
      passed: !arrivesLate,
      detail: `Arrives day ${String(p.arrivalDay)} (${String(p.route.transitHours)}h)`,
    },
    {
      constraint: 'Shelf Life at Arrival',
      passed: true,
      detail: `${String(p.shelfLifeAtArrival)}d remaining at destination`,
    },
    {
      constraint: 'No Overfill / Double Allocation',
      passed: true,
      detail: `Capped within need (${String(p.recipientNeed)}) and free batch stock`,
    },
  ];
}

function buildRedistributionExplanation(
  p: BuildCandidateInput,
  wastageAvoidedUnits: number,
  daysAdded: number,
  transportCost: number,
  score: number,
): DecisionExplanation {
  return {
    summary: `Transfer ${String(p.quantity)} ${p.medicine.unitOfMeasure} of ${p.medicine.name} (${p.batch.lotNumber}) from ${p.donor.id} to ${p.recipient.id}.`,
    whatDetected: `${p.recipient.code} faces ${p.recipientForecast.urgency} shortage; ${p.donor.code} holds transferable surplus.`,
    entityContext: `${p.donor.name} -> ${p.recipient.name} · ${p.medicine.name}`,
    triggeredDrivers: [
      `${p.recipient.code} usable stock: ${String(p.recipientForecast.usableOnHand)} (${String(p.recipientForecast.daysOfStockRemaining ?? 0)}d left)`,
      `${p.donor.code} holds ${String(p.donorUsableTotal)} usable vs ${String(p.donorReserve)} required reserve`,
      wastageAvoidedUnits > 0
        ? `Prevents ${String(wastageAvoidedUnits)} expiring units from wasting before ${p.batch.expiryDate}`
        : `Uses earliest eligible FEFO batch ${p.batch.lotNumber}`,
    ],
    urgencyLabel: p.recipientForecast.urgency.toUpperCase(),
    preferredAction: `Approve ${String(p.quantity)}-unit transfer from ${p.donor.id} (${String(p.route.transitHours)}h transit).`,
    rationale: `Composite optimization score ${String(score)} balances expiry recovery, transit speed, donor safety buffer, and cost ($${String(transportCost)}).`,
    alternativesAndConstraints: [],
    estimatedImpact: `Adds ~${String(daysAdded)} coverage days at ${p.recipient.code}; avoids ${String(wastageAvoidedUnits)} wasted units.`,
    assumptions: ['Assumes route transit schedule holds and batch passes visual inspection at dispatch.'],
  };
}

function computeCandidateScore(
  p: BuildCandidateInput,
  wastageAvoidedUnits: number,
  riskUnits: number,
  donorAfter: number,
  transportCost: number,
): number {
  const wastageScore = riskUnits > 0 ? Math.min(1, wastageAvoidedUnits / riskUnits) : 0;
  const transitScore = 1 - Math.min(1, p.route.transitHours / MAX_TRANSIT_HOURS_REF);
  const bufferScore = p.donorReserve > 0 ? Math.min(1, (donorAfter - p.donorReserve) / p.donorReserve) : 1;
  const costScore = 1 - Math.min(1, transportCost / p.quantity / MAX_UNIT_COST_REF);
  const raw =
    WEIGHT_WASTAGE * wastageScore +
    WEIGHT_TRANSIT * transitScore +
    WEIGHT_BUFFER * bufferScore +
    WEIGHT_COST * costScore;
  return Math.round(raw * PRECISION_THREE) / PRECISION_THREE;
}

/** Builds a scored, fully explained redistribution candidate from verified inputs. */
export function buildScoredCandidate(p: BuildCandidateInput): RedistributionCandidate {
  const expiryInfo = p.expiryByBatch.get(p.batch.id);
  const wastageAvoidedUnits = expiryInfo ? Math.min(p.quantity, expiryInfo.unitsAtRisk) : 0;
  const wastageAvoidedUsd = Math.round(wastageAvoidedUnits * p.medicine.unitCostUsd * PRECISION_TWO) / PRECISION_TWO;
  const transportCost =
    Math.round((p.route.fixedCostUsd + p.route.perUnitCostUsd * p.quantity) * PRECISION_TWO) / PRECISION_TWO;
  const donorAfter = p.donorUsableTotal - p.quantity;
  const recipientBefore = p.recipientForecast.daysOfStockRemaining;
  const daysAdded =
    Math.round(
      (p.quantity / Math.max(p.recipientForecast.forecastDailyDemand, MIN_RECIPIENT_DEMAND_FLOOR)) * PRECISION_TWO,
    ) / PRECISION_TWO;
  const recipientAfter = Math.round(((recipientBefore ?? 0) + daysAdded) * PRECISION_TWO) / PRECISION_TWO;
  const arrivesLate = recipientBefore !== null && recipientBefore > 0 && p.arrivalDay >= recipientBefore;
  const score = computeCandidateScore(p, wastageAvoidedUnits, expiryInfo?.unitsAtRisk ?? 0, donorAfter, transportCost);

  return {
    candidateId: `CAND-${p.donor.id}-${p.recipient.id}-${p.batch.id}`,
    sourceFacilityId: p.donor.id,
    destinationFacilityId: p.recipient.id,
    medicineId: p.medicine.id,
    batchId: p.batch.id,
    lotNumber: p.batch.lotNumber,
    quantity: p.quantity,
    score,
    transitHours: p.route.transitHours,
    arrivalDay: p.arrivalDay,
    estimatedArrivalDate: addDays(p.referenceDate, p.arrivalDay),
    simulatedTransportCostUsd: transportCost,
    remainingShelfLifeAtArrivalDays: p.shelfLifeAtArrival,
    donorStockBeforeTransfer: p.donorUsableTotal,
    donorRequiredReserve: p.donorReserve,
    donorStockAfterTransfer: donorAfter,
    recipientDaysBefore: recipientBefore,
    recipientDaysAfter: recipientAfter,
    recipientDaysGained: daysAdded,
    wastageAvoidedUnits,
    wastageAvoidedUsd,
    arrivesAfterStockoutWarning: arrivesLate,
    constraints: buildConstraintChecklist(p, donorAfter, arrivesLate),
    explanation: buildRedistributionExplanation(p, wastageAvoidedUnits, daysAdded, transportCost, score),
  };
}
