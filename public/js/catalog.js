// @ts-check
/**
 * Plain-English clinic names, medicine names, and unit labels with safe fallback lookups.
 */

import { lookup } from './safe.js';

/** @type {Record<string, string>} */
const FACILITY_NAMES = {
  'FAC-A': 'District General Hospital (FAC-A)',
  'FAC-B': 'Metro Medical Center (FAC-B)',
  'FAC-C': 'Central Regional Depot (FAC-C)',
  'FAC-D': 'Rural PHC North (FAC-D)',
  'FAC-E': 'East Valley Clinic (FAC-E)',
  'FAC-F': 'Sub-Depot South (FAC-F)',
};

/** @type {Record<string, { name: string; unit: string }>} */
const MEDICINE_INFO = {
  'MED-X': { name: 'Ceftriaxone 1g Vial', unit: 'vials' },
  'MED-Y': { name: 'Insulin Glargine 100 IU/mL', unit: 'pens' },
  'MED-Z': { name: 'Oral Rehydration Salts', unit: 'sachets' },
  'MED-EPI': { name: 'Epinephrine 1mg/mL', unit: 'ampoules' },
  'MED-AZI': { name: 'Azithromycin 500mg', unit: 'tablets' },
  'MED-AMOX': { name: 'Amoxicillin 500mg', unit: 'tablets' },
  'MED-OXY': { name: 'Oxytocin 10 IU/mL', unit: 'ampoules' },
  'MED-DORM': { name: 'Atropine 0.6mg/mL', unit: 'ampoules' },
  'MED-NEW': { name: 'Paracetamol IV 1g', unit: 'vials' },
};

/** @param {string} id @returns {string} */
export function facilityLabel(id) {
  return lookup(FACILITY_NAMES, id, id);
}

/** @param {string} id @returns {string} */
export function medicineLabel(id) {
  const hit = lookup(MEDICINE_INFO, id, null);
  return hit ? hit.name : id;
}

/** @param {string} id @returns {string} */
export function medicineUnit(id) {
  const hit = lookup(MEDICINE_INFO, id, null);
  return hit ? hit.unit : 'units';
}

/**
 * Formats a numeric quantity paired with its medicine unit label.
 * @param {number} qty
 * @param {string} medicineId
 * @returns {string}
 */
export function formatMedicineQty(qty, medicineId) {
  return `${String(qty)} ${medicineUnit(medicineId)}`;
}
