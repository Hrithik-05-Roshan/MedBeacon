/**
 * Day-by-day FEFO trajectory simulator and inbound replenishment collector.
 */

import { addDays, daysBetween } from './dates.js';
import { trajectoryConfidenceHalfWidth, type DemandEstimate } from './forecastModels.js';
import type { FefoTrajectoryPoint } from './intelligenceTypes.js';
import type { InventoryBatch, Medicine, PurchaseOrder, SupplyChainDataset, TransferRecord } from './schema.js';

const TRAJECTORY_HORIZON_MAX = 90;
const DEPLETION_EPSILON = 1e-6;
const DECIMAL_TEN = 10;

/** Active lot bucket during FEFO simulation. */
export interface SimLot {
  qty: number;
  readonly expiryDate: string;
}

/** Scheduled inbound shipment lot from a confirmed PO or approved transfer. */
export interface InboundLot {
  readonly arrivalDay: number;
  readonly qty: number;
  readonly expiryDate: string;
}

/** Collected inbound lots and summary totals. */
export interface InboundSummary {
  readonly lots: InboundLot[];
  readonly incomingPoUnits: number;
  readonly incomingTransferUnits: number;
}

/** Result of simulating daily FEFO inventory burn over the horizon. */
export interface FefoSimulationResult {
  readonly trajectory: FefoTrajectoryPoint[];
  readonly exactDaysRemaining: number | null;
  readonly daysOfStockRemaining: number | null;
  readonly estimatedStockoutDate: string | null;
  readonly expectedShortageUnits: number;
}

/** Optional pre-indexed inbound collections for linear-time batch forecasting. */
export interface InboundLookupIndex {
  readonly batchesById: ReadonlyMap<string, InventoryBatch>;
  readonly posByPair: ReadonlyMap<string, readonly PurchaseOrder[]>;
  readonly transfersByPair: ReadonlyMap<string, readonly TransferRecord[]>;
}

function collectConfirmedPoLots(
  dataset: SupplyChainDataset,
  facilityId: string,
  medicine: Medicine,
  referenceDate: string,
  idx?: InboundLookupIndex,
): { lots: InboundLot[]; incomingPoUnits: number } {
  const lots: InboundLot[] = [];
  let incomingPoUnits = 0;
  const orders = idx ? (idx.posByPair.get(`${facilityId}::${medicine.id}`) ?? []) : dataset.purchaseOrders;
  for (const po of orders) {
    if (po.facilityId === facilityId && po.medicineId === medicine.id && po.status === 'confirmed') {
      incomingPoUnits += po.quantity;
      lots.push({
        arrivalDay: Math.max(1, daysBetween(referenceDate, po.expectedArrivalDate)),
        qty: po.quantity,
        expiryDate: addDays(po.expectedArrivalDate, medicine.standardShelfLifeDays),
      });
    }
  }
  return { lots, incomingPoUnits };
}

function isInboundTransferForPair(tr: TransferRecord, facilityId: string, medicineId: string): boolean {
  return (
    tr.destinationFacilityId === facilityId &&
    tr.medicineId === medicineId &&
    (tr.status === 'approved' || tr.status === 'in_transit')
  );
}

function collectCommittedTransferLots(
  dataset: SupplyChainDataset,
  facilityId: string,
  medicine: Medicine,
  referenceDate: string,
  idx?: InboundLookupIndex,
): { lots: InboundLot[]; incomingTransferUnits: number } {
  const lots: InboundLot[] = [];
  let incomingTransferUnits = 0;
  const transfers = idx ? (idx.transfersByPair.get(`${facilityId}::${medicine.id}`) ?? []) : dataset.transfers;
  for (const tr of transfers) {
    if (!isInboundTransferForPair(tr, facilityId, medicine.id)) {
      continue;
    }
    const batch = idx ? idx.batchesById.get(tr.batchId) : dataset.batches.find((b) => b.id === tr.batchId);
    incomingTransferUnits += tr.quantity;
    lots.push({
      arrivalDay: Math.max(1, daysBetween(referenceDate, tr.estimatedArrivalDate)),
      qty: tr.quantity,
      expiryDate: batch?.expiryDate ?? addDays(referenceDate, medicine.standardShelfLifeDays),
    });
  }
  return { lots, incomingTransferUnits };
}

/** Collects confirmed purchase orders and approved/in-transit inbound transfers. */
export function collectInboundLots(
  dataset: SupplyChainDataset,
  facilityId: string,
  medicine: Medicine,
  referenceDate: string,
  idx?: InboundLookupIndex,
): InboundSummary {
  const poData = collectConfirmedPoLots(dataset, facilityId, medicine, referenceDate, idx);
  const trData = collectCommittedTransferLots(dataset, facilityId, medicine, referenceDate, idx);
  return {
    lots: [...poData.lots, ...trData.lots],
    incomingPoUnits: poData.incomingPoUnits,
    incomingTransferUnits: trData.incomingTransferUnits,
  };
}

function consumeLotsFefo(lots: SimLot[], demand: number): { unmet: number; remaining: number } {
  lots.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  let toConsume = demand;
  for (const lot of lots) {
    if (toConsume <= 0) {
      break;
    }
    const take = Math.min(lot.qty, toConsume);
    lot.qty -= take;
    toConsume -= take;
  }
  const remaining = lots.reduce((sum, lot) => sum + lot.qty, 0);
  return { unmet: toConsume, remaining };
}

function expireLotsForDay(lots: SimLot[], currentDate: string): number {
  let expiredQty = 0;
  for (const lot of lots) {
    if (lot.qty > 0 && lot.expiryDate <= currentDate) {
      expiredQty += lot.qty;
      lot.qty = 0;
    }
  }
  return expiredQty;
}

function addInboundForDay(lots: SimLot[], inboundLots: readonly InboundLot[], day: number): number {
  let arrived = 0;
  for (const incoming of inboundLots) {
    if (incoming.arrivalDay === day) {
      lots.push({ qty: incoming.qty, expiryDate: incoming.expiryDate });
      arrived += incoming.qty;
    }
  }
  return arrived;
}

function buildTrajectoryPoint(
  estimate: DemandEstimate,
  point: {
    dayIndex: number;
    date: string;
    demand: number;
    remaining: number;
    expiredOnDay: number;
    inboundArrived: number;
  },
): FefoTrajectoryPoint {
  const halfWidth = trajectoryConfidenceHalfWidth(estimate.backtest, point.dayIndex);
  const lower =
    halfWidth !== null ? Math.max(0, Math.round((point.remaining - halfWidth) * DECIMAL_TEN) / DECIMAL_TEN) : null;
  const upper = halfWidth !== null ? Math.round((point.remaining + halfWidth) * DECIMAL_TEN) / DECIMAL_TEN : null;
  return {
    dayIndex: point.dayIndex,
    date: point.date,
    projectedDemand: Math.round(point.demand * DECIMAL_TEN) / DECIMAL_TEN,
    projectedInventory: Math.round(point.remaining * DECIMAL_TEN) / DECIMAL_TEN,
    expiredOnDay: point.expiredOnDay,
    inboundArrived: point.inboundArrived,
    lowerBound80: lower,
    upperBound80: upper,
  };
}

function stepSingleDay(
  lots: SimLot[],
  inboundLots: readonly InboundLot[],
  estimate: DemandEstimate,
  date: string,
  dayIndex: number,
): { unmet: number; remaining: number; startStock: number; demand: number; point: FefoTrajectoryPoint } {
  const expiredOnDay = expireLotsForDay(lots, date);
  const inboundArrived = addInboundForDay(lots, inboundLots, dayIndex);
  const startStock = lots.reduce((s, l) => s + l.qty, 0);
  const demand = estimate.horizonDailyDemands[dayIndex - 1] ?? estimate.forecastDailyDemand;
  const { unmet, remaining } = consumeLotsFefo(lots, demand);
  const point = buildTrajectoryPoint(estimate, { dayIndex, date, demand, remaining, expiredOnDay, inboundArrived });
  return { unmet, remaining, startStock, demand, point };
}

interface DepletionHit {
  readonly stockoutDay: number;
  readonly exactDays: number;
}

function checkDayDepletion(
  existingDay: number | null,
  dayIndex: number,
  step: { demand: number; startStock: number; remaining: number },
): DepletionHit | null {
  if (existingDay !== null || step.demand <= 0 || step.remaining > DEPLETION_EPSILON) {
    return null;
  }
  const fraction = step.startStock > 0 ? Math.min(1, step.startStock / step.demand) : 0;
  return {
    stockoutDay: dayIndex,
    exactDays: Math.round((dayIndex - 1 + fraction) * DECIMAL_TEN) / DECIMAL_TEN,
  };
}

/** Simulates day-by-day FEFO consumption and batch expiration over up to 90 days. */
export function simulateFefoTrajectory(
  initialLots: SimLot[],
  inboundLots: readonly InboundLot[],
  estimate: DemandEstimate,
  referenceDate: string,
  horizonDays: number,
): FefoSimulationResult {
  const maxDay = Math.max(horizonDays, TRAJECTORY_HORIZON_MAX);
  const lots = initialLots.map((l) => ({ ...l }));
  const trajectory: FefoTrajectoryPoint[] = [];
  let exactDays: number | null = null;
  let stockoutDay: number | null = null;
  let shortageWithinHorizon = 0;

  for (let h = 1; h <= maxDay; h += 1) {
    const step = stepSingleDay(lots, inboundLots, estimate, addDays(referenceDate, h), h);
    if (h <= horizonDays) {
      shortageWithinHorizon += step.unmet;
      trajectory.push(step.point);
    }
    const hit = checkDayDepletion(stockoutDay, h, step);
    if (hit) {
      stockoutDay = hit.stockoutDay;
      exactDays = hit.exactDays;
    }
  }

  const dormant = estimate.forecastDailyDemand <= 0;
  return {
    trajectory,
    exactDaysRemaining: dormant ? null : exactDays,
    daysOfStockRemaining: dormant ? null : stockoutDay,
    estimatedStockoutDate: !dormant && stockoutDay !== null ? addDays(referenceDate, stockoutDay) : null,
    expectedShortageUnits: Math.ceil(shortageWithinHorizon),
  };
}
