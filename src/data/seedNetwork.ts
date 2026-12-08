/**
 * Static synthetic transportation routes and facility-medicine replenishment policies.
 */

import type { FacilityMedicinePolicy, TransportationRoute } from '../domain/schema.js';

const DIST_SHORT = 18;
const DIST_MED = 34;
const DIST_LONG = 62;
const HRS_6 = 6;
const HRS_8 = 8;
const HRS_10 = 10;
const HRS_14 = 14;
const HRS_18 = 18;
const HRS_24 = 24;
const COST_FIXED_25 = 25;
const COST_FIXED_40 = 40;
const COST_FIXED_60 = 60;
const COST_UNIT_HALF = 0.5;
const COST_UNIT_ONE = 1.0;
const MAX_SHIP_100 = 100;
const MAX_SHIP_200 = 200;

const SAFETY_FIVE = 5;
const SAFETY_SEVEN = 7;
const SAFETY_TEN = 10;
const LEAD_SEVEN = 7;
const LEAD_TEN = 10;
const LEAD_TWELVE = 12;

/** Directed inter-facility transportation routes including cold-chain capabilities. */
export const SEED_ROUTES: readonly TransportationRoute[] = [
  { id: 'RTE-B-A', fromFacilityId: 'FAC-B', toFacilityId: 'FAC-A', distanceKm: DIST_SHORT, transitHours: HRS_6, fixedCostUsd: COST_FIXED_25, perUnitCostUsd: COST_UNIT_HALF, maxUnitsPerShipment: MAX_SHIP_100, supportsColdChain: true, active: true },
  { id: 'RTE-A-B', fromFacilityId: 'FAC-A', toFacilityId: 'FAC-B', distanceKm: DIST_SHORT, transitHours: HRS_6, fixedCostUsd: COST_FIXED_25, perUnitCostUsd: COST_UNIT_HALF, maxUnitsPerShipment: MAX_SHIP_100, supportsColdChain: true, active: true },
  { id: 'RTE-C-A', fromFacilityId: 'FAC-C', toFacilityId: 'FAC-A', distanceKm: DIST_MED, transitHours: HRS_10, fixedCostUsd: COST_FIXED_40, perUnitCostUsd: COST_UNIT_HALF, maxUnitsPerShipment: MAX_SHIP_200, supportsColdChain: true, active: true },
  { id: 'RTE-C-B', fromFacilityId: 'FAC-C', toFacilityId: 'FAC-B', distanceKm: DIST_MED, transitHours: HRS_8, fixedCostUsd: COST_FIXED_40, perUnitCostUsd: COST_UNIT_HALF, maxUnitsPerShipment: MAX_SHIP_200, supportsColdChain: true, active: true },
  { id: 'RTE-C-D', fromFacilityId: 'FAC-C', toFacilityId: 'FAC-D', distanceKm: DIST_LONG, transitHours: HRS_18, fixedCostUsd: COST_FIXED_60, perUnitCostUsd: COST_UNIT_ONE, maxUnitsPerShipment: MAX_SHIP_200, supportsColdChain: true, active: true },
  { id: 'RTE-A-D', fromFacilityId: 'FAC-A', toFacilityId: 'FAC-D', distanceKm: DIST_MED, transitHours: HRS_14, fixedCostUsd: COST_FIXED_40, perUnitCostUsd: COST_UNIT_HALF, maxUnitsPerShipment: MAX_SHIP_100, supportsColdChain: true, active: true },
  { id: 'RTE-A-E', fromFacilityId: 'FAC-A', toFacilityId: 'FAC-E', distanceKm: DIST_MED, transitHours: HRS_14, fixedCostUsd: COST_FIXED_40, perUnitCostUsd: COST_UNIT_ONE, maxUnitsPerShipment: MAX_SHIP_100, supportsColdChain: false, active: true },
  { id: 'RTE-F-C', fromFacilityId: 'FAC-F', toFacilityId: 'FAC-C', distanceKm: DIST_MED, transitHours: HRS_10, fixedCostUsd: COST_FIXED_40, perUnitCostUsd: COST_UNIT_HALF, maxUnitsPerShipment: MAX_SHIP_200, supportsColdChain: true, active: true },
  { id: 'RTE-F-E', fromFacilityId: 'FAC-F', toFacilityId: 'FAC-E', distanceKm: DIST_LONG, transitHours: HRS_24, fixedCostUsd: COST_FIXED_60, perUnitCostUsd: COST_UNIT_ONE, maxUnitsPerShipment: MAX_SHIP_100, supportsColdChain: false, active: true },
];

/** Policy configuration pairs referenced by the seeded dataset. */
export const SEED_POLICY_SPECS: readonly FacilityMedicinePolicy[] = [
  { facilityId: 'FAC-A', medicineId: 'MED-X', supplierId: 'SUP-1', safetyStockDays: SAFETY_FIVE, leadTimeDays: LEAD_TEN },
  { facilityId: 'FAC-B', medicineId: 'MED-X', supplierId: 'SUP-1', safetyStockDays: SAFETY_TEN, leadTimeDays: LEAD_SEVEN },
  { facilityId: 'FAC-C', medicineId: 'MED-X', supplierId: 'SUP-1', safetyStockDays: SAFETY_TEN, leadTimeDays: LEAD_TWELVE },
  { facilityId: 'FAC-F', medicineId: 'MED-X', supplierId: 'SUP-1', safetyStockDays: SAFETY_TEN, leadTimeDays: LEAD_TEN },
  { facilityId: 'FAC-A', medicineId: 'MED-Y', supplierId: 'SUP-2', safetyStockDays: SAFETY_SEVEN, leadTimeDays: LEAD_TEN },
  { facilityId: 'FAC-B', medicineId: 'MED-Y', supplierId: 'SUP-2', safetyStockDays: SAFETY_SEVEN, leadTimeDays: LEAD_TEN },
  { facilityId: 'FAC-C', medicineId: 'MED-Y', supplierId: 'SUP-2', safetyStockDays: SAFETY_TEN, leadTimeDays: LEAD_TEN },
  { facilityId: 'FAC-A', medicineId: 'MED-Z', supplierId: 'SUP-1', safetyStockDays: SAFETY_SEVEN, leadTimeDays: LEAD_SEVEN },
  { facilityId: 'FAC-B', medicineId: 'MED-Z', supplierId: 'SUP-1', safetyStockDays: SAFETY_SEVEN, leadTimeDays: LEAD_SEVEN },
  { facilityId: 'FAC-C', medicineId: 'MED-Z', supplierId: 'SUP-1', safetyStockDays: SAFETY_TEN, leadTimeDays: LEAD_SEVEN },
  { facilityId: 'FAC-E', medicineId: 'MED-Z', supplierId: 'SUP-1', safetyStockDays: SAFETY_SEVEN, leadTimeDays: LEAD_TEN },
  { facilityId: 'FAC-A', medicineId: 'MED-EPI', supplierId: 'SUP-1', safetyStockDays: SAFETY_SEVEN, leadTimeDays: LEAD_SEVEN },
  { facilityId: 'FAC-B', medicineId: 'MED-EPI', supplierId: 'SUP-1', safetyStockDays: SAFETY_TEN, leadTimeDays: LEAD_SEVEN },
  { facilityId: 'FAC-C', medicineId: 'MED-EPI', supplierId: 'SUP-1', safetyStockDays: SAFETY_TEN, leadTimeDays: LEAD_SEVEN },
  { facilityId: 'FAC-D', medicineId: 'MED-EPI', supplierId: 'SUP-1', safetyStockDays: SAFETY_SEVEN, leadTimeDays: LEAD_TEN },
  { facilityId: 'FAC-D', medicineId: 'MED-AZI', supplierId: 'SUP-1', safetyStockDays: SAFETY_SEVEN, leadTimeDays: LEAD_TEN },
  { facilityId: 'FAC-C', medicineId: 'MED-AMOX', supplierId: 'SUP-1', safetyStockDays: SAFETY_TEN, leadTimeDays: LEAD_SEVEN },
  { facilityId: 'FAC-D', medicineId: 'MED-AMOX', supplierId: 'SUP-1', safetyStockDays: SAFETY_SEVEN, leadTimeDays: LEAD_TEN },
  { facilityId: 'FAC-A', medicineId: 'MED-OXY', supplierId: 'SUP-2', safetyStockDays: SAFETY_SEVEN, leadTimeDays: LEAD_TEN },
  { facilityId: 'FAC-E', medicineId: 'MED-OXY', supplierId: 'SUP-2', safetyStockDays: SAFETY_SEVEN, leadTimeDays: LEAD_TEN },
  { facilityId: 'FAC-F', medicineId: 'MED-DORM', supplierId: 'SUP-1', safetyStockDays: SAFETY_TEN, leadTimeDays: LEAD_SEVEN },
  { facilityId: 'FAC-D', medicineId: 'MED-NEW', supplierId: 'SUP-1', safetyStockDays: SAFETY_SEVEN, leadTimeDays: LEAD_SEVEN },
];
