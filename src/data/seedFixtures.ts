/**
 * Deterministic initial inventory batch, purchase order, and audit fixture builders.
 */

import { addDays } from '../domain/dates.js';
import type { AuditLogEntry, InventoryBatch, PurchaseOrder } from '../domain/schema.js';

const NEG_FOUR = -4;
const NEG_TEN = -10;
const DAYS_THREE = 3;
const DAYS_FIFTEEN = 15;
const DAYS_TWENTY_TWO = 22;
const DAYS_TWENTY_EIGHT = 28;
const DAYS_FORTY = 40;
const DAYS_SIXTY = 60;
const DAYS_SIXTY_FIVE = 65;
const DAYS_EIGHTY = 80;
const DAYS_NINETY = 90;
const DAYS_ONE_TWENTY = 120;
const DAYS_ONE_FIFTY = 150;
const DAYS_ONE_EIGHTY = 180;
const QTY_THREE = 3;
const QTY_FOUR = 4;
const QTY_FIVE = 5;
const QTY_TEN = 10;
const QTY_TWELVE = 12;
const QTY_FOURTEEN = 14;
const QTY_FIFTEEN = 15;
const QTY_TWENTY = 20;
const QTY_TWENTY_FOUR = 24;
const QTY_TWENTY_FIVE = 25;
const QTY_THIRTY = 30;
const QTY_FORTY = 40;
const QTY_FORTY_FIVE = 45;
const QTY_SIXTY = 60;
const QTY_EIGHTY = 80;
const QTY_ONE_TWENTY = 120;
const COST_AMOX = 0.9;

interface BatchSeedSpec {
  readonly id: string;
  readonly lotNumber: string;
  readonly medicineId: string;
  readonly facilityId: string;
  readonly quantityOnHand: number;
  readonly expiryOffsetDays: number;
  readonly receivedOffsetDays: number;
  readonly storageClass: 'ambient' | 'cold_chain_2_8c';
  readonly status?: 'usable' | 'expired' | 'quarantined';
}

const SEED_BATCH_SPECS: readonly BatchSeedSpec[] = [
  { id: 'BATCH-AX-1', lotNumber: 'LOT-CX-2601', medicineId: 'MED-X', facilityId: 'FAC-A', quantityOnHand: QTY_FIVE, expiryOffsetDays: DAYS_SIXTY, receivedOffsetDays: -DAYS_TWENTY_EIGHT, storageClass: 'ambient' },
  { id: 'BATCH-BX-1', lotNumber: 'LOT-CX-2602', medicineId: 'MED-X', facilityId: 'FAC-B', quantityOnHand: QTY_FORTY, expiryOffsetDays: DAYS_TWENTY_TWO, receivedOffsetDays: -DAYS_FORTY, storageClass: 'ambient' },
  { id: 'BATCH-BX-2', lotNumber: 'LOT-CX-2603', medicineId: 'MED-X', facilityId: 'FAC-B', quantityOnHand: QTY_SIXTY, expiryOffsetDays: DAYS_ONE_FIFTY, receivedOffsetDays: -DAYS_FIFTEEN, storageClass: 'ambient' },
  { id: 'BATCH-CX-1', lotNumber: 'LOT-CX-2604', medicineId: 'MED-X', facilityId: 'FAC-C', quantityOnHand: QTY_TWENTY, expiryOffsetDays: DAYS_NINETY, receivedOffsetDays: -DAYS_TWENTY_EIGHT, storageClass: 'ambient' },
  { id: 'BATCH-AY-1', lotNumber: 'LOT-IN-2601', medicineId: 'MED-Y', facilityId: 'FAC-A', quantityOnHand: QTY_EIGHTY, expiryOffsetDays: DAYS_NINETY, receivedOffsetDays: -DAYS_TWENTY_EIGHT, storageClass: 'cold_chain_2_8c' },
  { id: 'BATCH-BY-1', lotNumber: 'LOT-IN-2602', medicineId: 'MED-Y', facilityId: 'FAC-B', quantityOnHand: QTY_TEN, expiryOffsetDays: DAYS_SIXTY_FIVE, receivedOffsetDays: -DAYS_TWENTY_EIGHT, storageClass: 'cold_chain_2_8c' },
  { id: 'BATCH-CY-1', lotNumber: 'LOT-IN-2603', medicineId: 'MED-Y', facilityId: 'FAC-C', quantityOnHand: QTY_FIFTEEN, expiryOffsetDays: DAYS_EIGHTY, receivedOffsetDays: -DAYS_TWENTY_EIGHT, storageClass: 'cold_chain_2_8c' },
  { id: 'BATCH-AZ-1', lotNumber: 'LOT-OR-2601', medicineId: 'MED-Z', facilityId: 'FAC-A', quantityOnHand: QTY_TWENTY, expiryOffsetDays: DAYS_ONE_TWENTY, receivedOffsetDays: -DAYS_FORTY, storageClass: 'ambient' },
  { id: 'BATCH-BZ-1', lotNumber: 'LOT-OR-2602', medicineId: 'MED-Z', facilityId: 'FAC-B', quantityOnHand: QTY_FIFTEEN, expiryOffsetDays: DAYS_ONE_TWENTY, receivedOffsetDays: -DAYS_FORTY, storageClass: 'ambient' },
  { id: 'BATCH-CZ-1', lotNumber: 'LOT-OR-2603', medicineId: 'MED-Z', facilityId: 'FAC-C', quantityOnHand: QTY_ONE_TWENTY, expiryOffsetDays: DAYS_ONE_EIGHTY, receivedOffsetDays: -DAYS_FIFTEEN, storageClass: 'ambient' },
  { id: 'BATCH-EZ-1', lotNumber: 'LOT-OR-2604', medicineId: 'MED-Z', facilityId: 'FAC-E', quantityOnHand: QTY_TWENTY_FIVE, expiryOffsetDays: NEG_FOUR, receivedOffsetDays: -DAYS_EIGHTY, storageClass: 'ambient', status: 'expired' },
  { id: 'BATCH-AE-1', lotNumber: 'LOT-EP-2601', medicineId: 'MED-EPI', facilityId: 'FAC-A', quantityOnHand: QTY_TWELVE, expiryOffsetDays: DAYS_NINETY, receivedOffsetDays: -DAYS_TWENTY_EIGHT, storageClass: 'ambient' },
  { id: 'BATCH-BE-1', lotNumber: 'LOT-EP-2602', medicineId: 'MED-EPI', facilityId: 'FAC-B', quantityOnHand: QTY_TEN, expiryOffsetDays: DAYS_NINETY, receivedOffsetDays: -DAYS_TWENTY_EIGHT, storageClass: 'ambient' },
  { id: 'BATCH-CE-1', lotNumber: 'LOT-EP-2603', medicineId: 'MED-EPI', facilityId: 'FAC-C', quantityOnHand: QTY_FOURTEEN, expiryOffsetDays: DAYS_NINETY, receivedOffsetDays: -DAYS_TWENTY_EIGHT, storageClass: 'ambient' },
  { id: 'BATCH-DE-1', lotNumber: 'LOT-EP-2604', medicineId: 'MED-EPI', facilityId: 'FAC-D', quantityOnHand: QTY_THREE, expiryOffsetDays: DAYS_SIXTY, receivedOffsetDays: -DAYS_FORTY, storageClass: 'ambient' },
  { id: 'BATCH-DAZ-1', lotNumber: 'LOT-AZ-2601', medicineId: 'MED-AZI', facilityId: 'FAC-D', quantityOnHand: QTY_TEN, expiryOffsetDays: DAYS_NINETY, receivedOffsetDays: -DAYS_TWENTY_EIGHT, storageClass: 'ambient' },
  { id: 'BATCH-CAM-1', lotNumber: 'LOT-AM-2601', medicineId: 'MED-AMOX', facilityId: 'FAC-C', quantityOnHand: QTY_TWELVE, expiryOffsetDays: DAYS_ONE_TWENTY, receivedOffsetDays: -DAYS_TWENTY_EIGHT, storageClass: 'ambient' },
  { id: 'BATCH-DAM-1', lotNumber: 'LOT-AM-2602', medicineId: 'MED-AMOX', facilityId: 'FAC-D', quantityOnHand: QTY_TWENTY, expiryOffsetDays: DAYS_NINETY, receivedOffsetDays: -DAYS_TWENTY_EIGHT, storageClass: 'ambient' },
  { id: 'BATCH-EXP-1', lotNumber: 'LOT-AM-2599', medicineId: 'MED-AMOX', facilityId: 'FAC-D', quantityOnHand: QTY_FIFTEEN, expiryOffsetDays: NEG_TEN, receivedOffsetDays: -DAYS_NINETY, storageClass: 'ambient', status: 'expired' },
  { id: 'BATCH-AOX-1', lotNumber: 'LOT-OX-2601', medicineId: 'MED-OXY', facilityId: 'FAC-A', quantityOnHand: QTY_FORTY_FIVE, expiryOffsetDays: DAYS_NINETY, receivedOffsetDays: -DAYS_TWENTY_EIGHT, storageClass: 'cold_chain_2_8c' },
  { id: 'BATCH-EOX-1', lotNumber: 'LOT-OX-2602', medicineId: 'MED-OXY', facilityId: 'FAC-E', quantityOnHand: QTY_THREE, expiryOffsetDays: DAYS_SIXTY, receivedOffsetDays: -DAYS_TWENTY_EIGHT, storageClass: 'cold_chain_2_8c' },
  { id: 'BATCH-FQU-1', lotNumber: 'LOT-CX-2699', medicineId: 'MED-X', facilityId: 'FAC-F', quantityOnHand: QTY_THIRTY, expiryOffsetDays: DAYS_ONE_TWENTY, receivedOffsetDays: -DAYS_FIFTEEN, storageClass: 'ambient', status: 'quarantined' },
  { id: 'BATCH-FDO-1', lotNumber: 'LOT-AT-2601', medicineId: 'MED-DORM', facilityId: 'FAC-F', quantityOnHand: QTY_TWENTY_FOUR, expiryOffsetDays: DAYS_ONE_FIFTY, receivedOffsetDays: -DAYS_FORTY, storageClass: 'ambient' },
  { id: 'BATCH-DNE-1', lotNumber: 'LOT-PA-2601', medicineId: 'MED-NEW', facilityId: 'FAC-D', quantityOnHand: QTY_TWELVE, expiryOffsetDays: DAYS_ONE_TWENTY, receivedOffsetDays: -QTY_FOUR, storageClass: 'ambient' },
];

/** Builds deterministic initial inventory batches anchored to referenceDate. */
export function buildSeedBatches(refDate: string): InventoryBatch[] {
  return SEED_BATCH_SPECS.map((spec) => ({
    id: spec.id,
    lotNumber: spec.lotNumber,
    medicineId: spec.medicineId,
    facilityId: spec.facilityId,
    quantityOnHand: spec.quantityOnHand,
    reservedQuantity: 0,
    expiryDate: addDays(refDate, spec.expiryOffsetDays),
    receivedDate: addDays(refDate, spec.receivedOffsetDays),
    storageClass: spec.storageClass,
    status: spec.status ?? 'usable',
  }));
}

/** Builds deterministic initial simulated confirmed purchase orders. */
export function buildSeedPurchaseOrders(refDate: string): PurchaseOrder[] {
  return [
    {
      id: 'PO-SEED-1',
      facilityId: 'FAC-C',
      medicineId: 'MED-AMOX',
      supplierId: 'SUP-1',
      quantity: QTY_ONE_TWENTY,
      estimatedCostUsd: QTY_ONE_TWENTY * COST_AMOX,
      status: 'confirmed',
      orderDate: addDays(refDate, -QTY_FOUR),
      expectedArrivalDate: addDays(refDate, DAYS_THREE),
      reason: 'Scheduled quarterly depot replenishment; already confirmed in transit.',
      createdByRole: 'procurement_officer',
      approvedByRole: 'procurement_officer',
      createdAt: `${addDays(refDate, -QTY_FOUR)}T09:00:00.000Z`,
      updatedAt: `${addDays(refDate, -DAYS_THREE)}T10:30:00.000Z`,
    },
  ];
}

/** Builds deterministic initial system audit trail entries. */
export function buildInitialAuditLogs(refDate: string): AuditLogEntry[] {
  return [
    {
      id: 'AUD-SEED-1',
      timestamp: `${refDate}T08:00:00.000Z`,
      requestId: 'seed-init',
      actorRole: 'network_coordinator',
      action: 'DATASET_INITIALIZED',
      entityType: 'system',
      entityId: 'network',
      summary: 'Initialized deterministic synthetic 6-facility healthcare supply-chain baseline.',
    },
  ];
}
