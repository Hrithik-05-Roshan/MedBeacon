/**
 * Redistribution hard-constraint evaluation: route compatibility, donor reserve lock,
 * arrival shelf-life validation, and candidate generation.
 */

import { daysBetween } from './dates.js';
import { buildScoredCandidate, type PairMaps } from './redistributionScorer.js';
import type { RedistributionCandidate, StockoutForecast } from './intelligenceTypes.js';
import type {
  HealthcareFacility,
  InventoryBatch,
  Medicine,
  SupplyChainDataset,
  TransportationRoute,
} from './schema.js';

const HOURS_PER_DAY = 24;
const MIN_SHELF_LIFE_ON_ARRIVAL_DAYS = 7;
const MIN_RECIPIENT_DEMAND_FLOOR = 0.5;

/** Context required to evaluate donor batches for a recipient shortfall. */
export interface CandidateEvalCtx {
  readonly dataset: SupplyChainDataset;
  readonly maps: PairMaps;
  readonly recipientForecast: StockoutForecast;
  readonly medicine: Medicine;
  readonly recipient: HealthcareFacility;
  readonly recipientNeed: number;
  readonly virtualBatchAllocated: Map<string, number>;
}

/** Validates active transport connectivity and 2-8C cold-chain capability. */
export function validateRouteEligibility(
  ctx: CandidateEvalCtx,
  donor: HealthcareFacility,
): { route: TransportationRoute } | { failure: string } {
  const route = ctx.maps.routeMap.get(`${donor.id}::${ctx.recipient.id}`);
  if (!route?.active) {
    return { failure: `No active transport route from ${donor.id} to ${ctx.recipient.id}` };
  }
  if (
    ctx.medicine.storageClass === 'cold_chain_2_8c' &&
    (!route.supportsColdChain || !ctx.recipient.coldStorageEnabled)
  ) {
    return {
      failure: `Cold-chain (2-8°C) transport or destination storage unsupported on ${donor.id} -> ${ctx.recipient.id}`,
    };
  }
  return { route };
}

/** Validates remaining arrival shelf life (>= 7d) and computes feasible transfer volume. */
export function checkShelfLifeAndQty(
  ctx: CandidateEvalCtx,
  batch: InventoryBatch,
  route: TransportationRoute,
  donorSurplus: number,
  batchFree: number,
): { quantity: number; arrivalDay: number; shelfLifeAtArrival: number } | { failure: string } {
  const arrivalDay = Math.max(1, Math.ceil(route.transitHours / HOURS_PER_DAY));
  const shelfLifeAtArrival = daysBetween(ctx.dataset.referenceDate, batch.expiryDate) - arrivalDay;
  if (shelfLifeAtArrival < MIN_SHELF_LIFE_ON_ARRIVAL_DAYS) {
    return {
      failure: `Batch ${batch.lotNumber} has only ${String(shelfLifeAtArrival)}d shelf life at arrival (min ${String(MIN_SHELF_LIFE_ON_ARRIVAL_DAYS)}d)`,
    };
  }
  const maxConsumable = Math.floor(
    shelfLifeAtArrival * Math.max(ctx.recipientForecast.forecastDailyDemand, MIN_RECIPIENT_DEMAND_FLOOR),
  );
  const quantity = Math.min(ctx.recipientNeed, donorSurplus, batchFree, route.maxUnitsPerShipment, maxConsumable);
  return quantity > 0
    ? { quantity, arrivalDay, shelfLifeAtArrival }
    : { failure: `Remaining shelf life (${String(shelfLifeAtArrival)}d) insufficient for recipient consumption rate` };
}

/** Evaluates a single donor lot against all operational constraints and scores eligible candidates. */
export function evaluateBatchCandidate(
  ctx: CandidateEvalCtx,
  donor: HealthcareFacility,
  batch: InventoryBatch,
  donorUsableTotal: number,
  donorReserve: number,
): { candidate: RedistributionCandidate } | { failure: string } {
  const routeCheck = validateRouteEligibility(ctx, donor);
  if ('failure' in routeCheck) {
    return { failure: routeCheck.failure };
  }
  const donorSurplus = Math.max(0, donorUsableTotal - donorReserve);
  if (donorSurplus <= 0) {
    return {
      failure: `${donor.id} holds ${String(donorUsableTotal)} usable vs ${String(donorReserve)} required safety/lead reserve (0 surplus)`,
    };
  }
  const batchFree = Math.max(
    0,
    batch.quantityOnHand - batch.reservedQuantity - (ctx.virtualBatchAllocated.get(batch.id) ?? 0),
  );
  if (batchFree <= 0) {
    return { failure: `Batch ${batch.lotNumber} has 0 unreserved units available` };
  }
  const qtyCheck = checkShelfLifeAndQty(ctx, batch, routeCheck.route, donorSurplus, batchFree);
  if ('failure' in qtyCheck) {
    return { failure: qtyCheck.failure };
  }
  return {
    candidate: buildScoredCandidate({
      referenceDate: ctx.dataset.referenceDate,
      donor,
      recipient: ctx.recipient,
      medicine: ctx.medicine,
      recipientForecast: ctx.recipientForecast,
      expiryByBatch: ctx.maps.expiryByBatch,
      batch,
      route: routeCheck.route,
      donorUsableTotal,
      donorReserve,
      recipientNeed: ctx.recipientNeed,
      ...qtyCheck,
    }),
  };
}
