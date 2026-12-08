/**
 * Static synthetic network catalog: facilities, medicines, and suppliers.
 */

import type { HealthcareFacility, Medicine, Supplier } from '../domain/schema.js';

/** Default deterministic UTC reference date used by the synthetic dataset. */
export const DEFAULT_REFERENCE_DATE = '2026-12-08';

const COORD_FAC_A = { lat: 37.781, lng: -122.411 };
const COORD_FAC_B = { lat: 37.762, lng: -122.442 };
const COORD_FAC_C = { lat: 37.749, lng: -122.391 };
const COORD_FAC_D = { lat: 37.892, lng: -122.352 };
const COORD_FAC_E = { lat: 37.791, lng: -122.253 };
const COORD_FAC_F = { lat: 37.654, lng: -122.421 };

const CAP_A = 400;
const CAP_B = 600;
const CAP_C = 1200;
const CAP_D = 180;
const CAP_E = 60;
const CAP_F = 800;

const SAFETY_SEVEN = 7;
const SAFETY_TEN = 10;
const SAFETY_TWELVE = 12;

/** Six synthetic healthcare facilities across urban, depot, and rural zones. */
export const SEED_FACILITIES: readonly HealthcareFacility[] = [
  { id: 'FAC-A', code: 'FAC-A', name: 'District General Hospital — Facility A', type: 'district_hospital', region: 'North Metro', coordinates: COORD_FAC_A, coldStorageEnabled: true, coldStorageCapacityUnits: CAP_A, defaultSafetyStockDays: SAFETY_SEVEN },
  { id: 'FAC-B', code: 'FAC-B', name: 'Metro Medical Center — Facility B', type: 'tertiary_hospital', region: 'Central Metro', coordinates: COORD_FAC_B, coldStorageEnabled: true, coldStorageCapacityUnits: CAP_B, defaultSafetyStockDays: SAFETY_TEN },
  { id: 'FAC-C', code: 'FAC-C', name: 'Central Regional Depot — Facility C', type: 'regional_depot', region: 'Central Hub', coordinates: COORD_FAC_C, coldStorageEnabled: true, coldStorageCapacityUnits: CAP_C, defaultSafetyStockDays: SAFETY_TWELVE },
  { id: 'FAC-D', code: 'FAC-D', name: 'Rural PHC North — Facility D', type: 'community_clinic', region: 'North Valley', coordinates: COORD_FAC_D, coldStorageEnabled: true, coldStorageCapacityUnits: CAP_D, defaultSafetyStockDays: SAFETY_SEVEN },
  { id: 'FAC-E', code: 'FAC-E', name: 'East Valley Clinic — Facility E', type: 'community_clinic', region: 'East Basin', coordinates: COORD_FAC_E, coldStorageEnabled: true, coldStorageCapacityUnits: CAP_E, defaultSafetyStockDays: SAFETY_SEVEN },
  { id: 'FAC-F', code: 'FAC-F', name: 'Sub-Depot South — Facility F', type: 'regional_depot', region: 'South Corridor', coordinates: COORD_FAC_F, coldStorageEnabled: true, coldStorageCapacityUnits: CAP_F, defaultSafetyStockDays: SAFETY_TEN },
];

const SHELF_180 = 180;
const SHELF_240 = 240;
const SHELF_365 = 365;
const SHELF_540 = 540;
const COST_MED_X = 6.5;
const COST_MED_Y = 24;
const COST_MED_Z = 0.85;
const COST_EPI = 8.75;
const COST_AZI = 1.4;
const COST_AMOX = 0.9;
const COST_OXY = 4.5;
const COST_DORM = 3.2;
const COST_NEW = 3.8;
const MOQ_10 = 10;
const MOQ_15 = 15;
const MOQ_20 = 20;
const MOQ_30 = 30;
const MOQ_50 = 50;
const MULT_5 = 5;
const MULT_10 = 10;

/** Nine essential medicines spanning ambient and cold-chain storage requirements. */
export const SEED_MEDICINES: readonly Medicine[] = [
  { id: 'MED-X', code: 'MED-X', name: 'Ceftriaxone 1g Vial', genericName: 'Ceftriaxone sodium', category: 'antibiotic', strength: '1g', dosageForm: 'IV Vial', unitOfMeasure: 'vials', storageClass: 'ambient', standardShelfLifeDays: SHELF_365, unitCostUsd: COST_MED_X, minOrderQty: MOQ_20, orderMultiple: MULT_5, essentialTier: 'vital' },
  { id: 'MED-Y', code: 'MED-Y', name: 'Insulin Glargine 100 IU/mL', genericName: 'Insulin glargine', category: 'endocrine', strength: '100 IU/mL', dosageForm: 'Pre-filled Pen', unitOfMeasure: 'pens', storageClass: 'cold_chain_2_8c', standardShelfLifeDays: SHELF_180, unitCostUsd: COST_MED_Y, minOrderQty: MOQ_10, orderMultiple: MULT_5, essentialTier: 'vital' },
  { id: 'MED-Z', code: 'MED-Z', name: 'Oral Rehydration Salts', genericName: 'Sodium citrate + Glucose', category: 'rehydration', strength: '20.5g', dosageForm: 'Sachet', unitOfMeasure: 'sachets', storageClass: 'ambient', standardShelfLifeDays: SHELF_540, unitCostUsd: COST_MED_Z, minOrderQty: MOQ_50, orderMultiple: MULT_10, essentialTier: 'essential' },
  { id: 'MED-EPI', code: 'MED-EPI', name: 'Epinephrine 1mg/mL', genericName: 'Epinephrine', category: 'emergency_care', strength: '1mg/mL', dosageForm: 'Ampoule', unitOfMeasure: 'ampoules', storageClass: 'ambient', standardShelfLifeDays: SHELF_365, unitCostUsd: COST_EPI, minOrderQty: MOQ_20, orderMultiple: MULT_10, essentialTier: 'vital' },
  { id: 'MED-AZI', code: 'MED-AZI', name: 'Azithromycin 500mg', genericName: 'Azithromycin', category: 'antibiotic', strength: '500mg', dosageForm: 'Tablet', unitOfMeasure: 'tablets', storageClass: 'ambient', standardShelfLifeDays: SHELF_540, unitCostUsd: COST_AZI, minOrderQty: MOQ_30, orderMultiple: MULT_10, essentialTier: 'essential' },
  { id: 'MED-AMOX', code: 'MED-AMOX', name: 'Amoxicillin 500mg', genericName: 'Amoxicillin', category: 'antibiotic', strength: '500mg', dosageForm: 'Tablet', unitOfMeasure: 'tablets', storageClass: 'ambient', standardShelfLifeDays: SHELF_540, unitCostUsd: COST_AMOX, minOrderQty: MOQ_50, orderMultiple: MULT_10, essentialTier: 'essential' },
  { id: 'MED-OXY', code: 'MED-OXY', name: 'Oxytocin 10 IU/mL', genericName: 'Oxytocin', category: 'emergency_care', strength: '10 IU/mL', dosageForm: 'Ampoule', unitOfMeasure: 'ampoules', storageClass: 'cold_chain_2_8c', standardShelfLifeDays: SHELF_240, unitCostUsd: COST_OXY, minOrderQty: MOQ_15, orderMultiple: MULT_5, essentialTier: 'vital' },
  { id: 'MED-DORM', code: 'MED-DORM', name: 'Atropine 0.6mg/mL', genericName: 'Atropine sulfate', category: 'cardiovascular', strength: '0.6mg/mL', dosageForm: 'Ampoule', unitOfMeasure: 'ampoules', storageClass: 'ambient', standardShelfLifeDays: SHELF_365, unitCostUsd: COST_DORM, minOrderQty: MOQ_10, orderMultiple: MULT_5, essentialTier: 'desirable' },
  { id: 'MED-NEW', code: 'MED-NEW', name: 'Paracetamol IV 1g', genericName: 'Acetaminophen', category: 'analgesic', strength: '1g/100mL', dosageForm: 'Vial', unitOfMeasure: 'vials', storageClass: 'ambient', standardShelfLifeDays: SHELF_365, unitCostUsd: COST_NEW, minOrderQty: MOQ_20, orderMultiple: MULT_10, essentialTier: 'essential' },
];

const REL_HIGH = 0.94;
const REL_MED = 0.88;
const LEAD_SEVEN = 7;
const LEAD_TEN = 10;

/** Simulated wholesale medicine suppliers. */
export const SEED_SUPPLIERS: readonly Supplier[] = [
  { id: 'SUP-1', name: 'Apex Regional Pharma Supply (Simulated)', reliabilityScore: REL_HIGH, defaultLeadTimeDays: LEAD_SEVEN, delayActiveDays: 0 },
  { id: 'SUP-2', name: 'ColdLine Biologics Logistics (Simulated)', reliabilityScore: REL_MED, defaultLeadTimeDays: LEAD_TEN, delayActiveDays: 0 },
];
