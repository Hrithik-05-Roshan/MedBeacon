/**
 * Deterministic synthetic dataset builder for MedBeacon.
 * Produces the calibrated 3-facility reference scenario plus multi-facility edge cases.
 */

import { addDays } from '../domain/dates.js';
import type { ConsumptionRecord, SupplyChainDataset } from '../domain/schema.js';
import { createSeededRng, nextInt } from './prng.js';
import { DEFAULT_REFERENCE_DATE, SEED_FACILITIES, SEED_MEDICINES, SEED_SUPPLIERS } from './seedCatalog.js';
import { buildInitialAuditLogs, buildSeedBatches, buildSeedPurchaseOrders } from './seedFixtures.js';
import { SEED_POLICY_SPECS, SEED_ROUTES } from './seedNetwork.js';

const HISTORY_DAYS = 90;
const SEED_NUMBER = 20_261_208;
const TRAILING_FOURTEEN = 14;
const TRAILING_SEVEN = 7;
const QTY_THREE = 3;
const QTY_FOUR = 4;
const QTY_FIVE = 5;

const MED_X_FAC_A_TRAILING: readonly number[] = [1, 2, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1];
const MED_X_CYCLE: readonly number[] = [1, 1, 1, 2];
const MED_X_FAC_C_CYCLE: readonly number[] = [1, 2];
const MED_AZI_BASELINE: readonly number[] = [2, 2, 2, QTY_THREE, 1];
const MED_AZI_SPIKE: readonly number[] = [QTY_FOUR, QTY_FOUR, QTY_FIVE, QTY_FOUR, QTY_FOUR, QTY_FIVE, QTY_FOUR];
const MED_NEW_DAYS: readonly number[] = [2, 2, 1, 2];

interface SeriesSpec {
  readonly facilityId: string;
  readonly medicineId: string;
  readonly baseQty: number;
  readonly variance: number;
}

const STANDARD_SERIES_SPECS: readonly SeriesSpec[] = [
  { facilityId: 'FAC-A', medicineId: 'MED-Y', baseQty: 2, variance: 0 },
  { facilityId: 'FAC-B', medicineId: 'MED-Y', baseQty: QTY_THREE, variance: 1 },
  { facilityId: 'FAC-C', medicineId: 'MED-Y', baseQty: 1, variance: 0 },
  { facilityId: 'FAC-A', medicineId: 'MED-Z', baseQty: 2, variance: 1 },
  { facilityId: 'FAC-B', medicineId: 'MED-Z', baseQty: 2, variance: 0 },
  { facilityId: 'FAC-C', medicineId: 'MED-Z', baseQty: 2, variance: 0 },
  { facilityId: 'FAC-E', medicineId: 'MED-Z', baseQty: QTY_THREE, variance: 1 },
  { facilityId: 'FAC-A', medicineId: 'MED-EPI', baseQty: 1, variance: 0 },
  { facilityId: 'FAC-B', medicineId: 'MED-EPI', baseQty: 1, variance: 0 },
  { facilityId: 'FAC-C', medicineId: 'MED-EPI', baseQty: 1, variance: 0 },
  { facilityId: 'FAC-D', medicineId: 'MED-EPI', baseQty: 1, variance: 0 },
  { facilityId: 'FAC-C', medicineId: 'MED-AMOX', baseQty: QTY_THREE, variance: 1 },
  { facilityId: 'FAC-D', medicineId: 'MED-AMOX', baseQty: 2, variance: 1 },
  { facilityId: 'FAC-A', medicineId: 'MED-OXY', baseQty: 1, variance: 0 },
  { facilityId: 'FAC-E', medicineId: 'MED-OXY', baseQty: 2, variance: 0 },
];

function appendConstantSeries(
  records: ConsumptionRecord[],
  refDate: string,
  spec: SeriesSpec,
  rng: () => number,
): void {
  for (let i = HISTORY_DAYS - 1; i >= 0; i -= 1) {
    const offset = spec.variance > 0 ? nextInt(rng, -spec.variance, spec.variance) : 0;
    const qty = Math.max(0, spec.baseQty + offset);
    records.push({
      id: `CON-${spec.facilityId}-${spec.medicineId}-${String(i)}`,
      facilityId: spec.facilityId,
      medicineId: spec.medicineId,
      date: addDays(refDate, -i),
      quantity: qty,
    });
  }
}

function appendCalibratedMedXSeries(records: ConsumptionRecord[], refDate: string): void {
  for (let i = HISTORY_DAYS - 1; i >= 0; i -= 1) {
    const date = addDays(refDate, -i);
    const trailingIndex = TRAILING_FOURTEEN - 1 - i;
    const facAQty =
      i < TRAILING_FOURTEEN
        ? Number(MED_X_FAC_A_TRAILING[trailingIndex])
        : Number(MED_X_CYCLE[(HISTORY_DAYS - 1 - i) % MED_X_CYCLE.length]);
    const facCQty = Number(MED_X_FAC_C_CYCLE[(HISTORY_DAYS - 1 - i) % MED_X_FAC_C_CYCLE.length]);

    records.push(
      { id: `CON-FAC-A-MED-X-${String(i)}`, facilityId: 'FAC-A', medicineId: 'MED-X', date, quantity: facAQty },
      { id: `CON-FAC-B-MED-X-${String(i)}`, facilityId: 'FAC-B', medicineId: 'MED-X', date, quantity: 1 },
      { id: `CON-FAC-C-MED-X-${String(i)}`, facilityId: 'FAC-C', medicineId: 'MED-X', date, quantity: facCQty },
    );
  }
}

function appendSpecialScenarioSeries(records: ConsumptionRecord[], refDate: string): void {
  for (let i = HISTORY_DAYS - 1; i >= 0; i -= 1) {
    const date = addDays(refDate, -i);
    const spikeIdx = TRAILING_SEVEN - 1 - i;
    const aziQty =
      i < TRAILING_SEVEN
        ? Number(MED_AZI_SPIKE[spikeIdx])
        : Number(MED_AZI_BASELINE[(HISTORY_DAYS - 1 - i) % MED_AZI_BASELINE.length]);
    records.push({
      id: `CON-FAC-D-MED-AZI-${String(i)}`,
      facilityId: 'FAC-D',
      medicineId: 'MED-AZI',
      date,
      quantity: aziQty,
    });
    records.push({
      id: `CON-FAC-F-MED-DORM-${String(i)}`,
      facilityId: 'FAC-F',
      medicineId: 'MED-DORM',
      date,
      quantity: 0,
    });
  }
  for (const [idx, qty] of MED_NEW_DAYS.entries()) {
    const offsetDays = MED_NEW_DAYS.length - 1 - idx;
    records.push({
      id: `CON-FAC-D-MED-NEW-${String(offsetDays)}`,
      facilityId: 'FAC-D',
      medicineId: 'MED-NEW',
      date: addDays(refDate, -offsetDays),
      quantity: qty,
    });
  }
}

/** Builds a clean deep copy of the deterministic synthetic MedBeacon dataset. */
export function createSeedDataset(referenceDate: string = DEFAULT_REFERENCE_DATE): SupplyChainDataset {
  const rng = createSeededRng(SEED_NUMBER);
  const consumptionHistory: ConsumptionRecord[] = [];
  appendCalibratedMedXSeries(consumptionHistory, referenceDate);
  appendSpecialScenarioSeries(consumptionHistory, referenceDate);
  for (const spec of STANDARD_SERIES_SPECS) {
    appendConstantSeries(consumptionHistory, referenceDate, spec, rng);
  }

  return {
    referenceDate,
    facilities: structuredClone([...SEED_FACILITIES]),
    medicines: structuredClone([...SEED_MEDICINES]),
    suppliers: structuredClone([...SEED_SUPPLIERS]),
    policies: structuredClone([...SEED_POLICY_SPECS]),
    batches: buildSeedBatches(referenceDate),
    consumptionHistory,
    routes: structuredClone([...SEED_ROUTES]),
    transfers: [],
    purchaseOrders: buildSeedPurchaseOrders(referenceDate),
    auditLogs: buildInitialAuditLogs(referenceDate),
  };
}
