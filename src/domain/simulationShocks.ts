/**
 * Isolated What-If demand, supplier delay, route outage, and safety-stock shock mutators.
 */

import type { SimulationRequest } from './apiSchema.js';
import type { SupplyChainDataset } from './schema.js';

const PRECISION_TWO = 100;

function applyDemandShock(shocked: SupplyChainDataset, params: SimulationRequest): void {
  if (params.demandMultiplier === 1) {
    return;
  }
  for (const rec of shocked.consumptionHistory) {
    const matchesFac = !params.targetFacilityId || rec.facilityId === params.targetFacilityId;
    const matchesMed = !params.targetMedicineId || rec.medicineId === params.targetMedicineId;
    if (matchesFac && matchesMed && !rec.isCorrection) {
      rec.quantity = Math.round(rec.quantity * params.demandMultiplier * PRECISION_TWO) / PRECISION_TWO;
    }
  }
}

function applyRouteAndSupplierShocks(shocked: SupplyChainDataset, params: SimulationRequest): void {
  for (const supplier of shocked.suppliers) {
    supplier.delayActiveDays += params.supplierDelayDays;
  }
  const disabledRoutes = new Set(params.disabledRouteIds);
  const disabledDonors = new Set(params.disabledDonorFacilityIds);
  for (const route of shocked.routes) {
    if (disabledRoutes.has(route.id) || disabledDonors.has(route.fromFacilityId)) {
      route.active = false;
    } else if (params.additionalTransitHours > 0) {
      route.transitHours += params.additionalTransitHours;
    }
  }
}

function applySafetyStockOverride(shocked: SupplyChainDataset, overrideDays: number | undefined): void {
  if (overrideDays === undefined) {
    return;
  }
  for (const policy of shocked.policies) {
    policy.safetyStockDays = overrideDays;
  }
  for (const fac of shocked.facilities) {
    fac.defaultSafetyStockDays = overrideDays;
  }
}

/** Clones base dataset and applies requested simulation shocks without altering live state. */
export function applyScenarioShocks(base: SupplyChainDataset, params: SimulationRequest): SupplyChainDataset {
  const shocked = structuredClone(base);
  applyDemandShock(shocked, params);
  applyRouteAndSupplierShocks(shocked, params);
  applySafetyStockOverride(shocked, params.safetyStockDaysOverride);
  return shocked;
}
