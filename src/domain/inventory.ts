/**
 * Pure batch inventory eligibility, FEFO deduction, CSV sanitization,
 * and network conservation invariants.
 */

import { AppError } from '../errors.js';
import { daysBetween } from './dates.js';
import { ImportInventoryRowSchema, type ImportInventoryRow } from './apiSchema.js';
import type { InventoryBatch, TransferRecord } from './schema.js';

const FORMULA_PREFIXES = new Set(['=', '+', '-', '@', '\t', '\r', '\n']);
const CSV_COLUMNS = 6;
const INDEX_LOT = 0;
const INDEX_FACILITY = 1;
const INDEX_MEDICINE = 2;
const INDEX_QTY = 3;
const INDEX_EXPIRY = 4;
const INDEX_STATUS = 5;

/** Neutralizes potential spreadsheet formula injection in CSV cell values. */
export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const isFormula = FORMULA_PREFIXES.has(raw.charAt(0)) || FORMULA_PREFIXES.has(raw.trimStart().charAt(0));
  const safe = isFormula ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  if (escaped.includes(',') || escaped.includes('"') || escaped.includes('\n')) {
    return `"${escaped}"`;
  }
  return escaped;
}

/** Converts tabular rows into an RFC-4180 formula-safe CSV string. */
export function buildCsvContent(
  headers: readonly string[],
  rows: readonly (readonly (string | number | boolean | null | undefined)[])[],
): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(',');
  const bodyLines = rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(','));
  return [headerLine, ...bodyLines].join('\n');
}

/** True strictly when a batch is usable and unexpired on referenceDate. */
export function isBatchUsable(batch: InventoryBatch, referenceDate: string): boolean {
  return batch.status === 'usable' && daysBetween(referenceDate, batch.expiryDate) > 0;
}

/** Returns unreserved available units for a usable batch (0 for non-usable/expired). */
export function usableAvailableUnits(batch: InventoryBatch, referenceDate: string): number {
  if (!isBatchUsable(batch, referenceDate)) {
    return 0;
  }
  return Math.max(0, batch.quantityOnHand - batch.reservedQuantity);
}

/** Computes total usable, reserved, and excluded units for a facility-medicine pair. */
export function summarizePairInventory(
  batches: readonly InventoryBatch[],
  facilityId: string,
  medicineId: string,
  referenceDate: string,
): { usableAvailable: number; reservedOnHand: number; excludedNonUsable: number } {
  let usableAvailable = 0;
  let reservedOnHand = 0;
  let excludedNonUsable = 0;

  for (const batch of batches) {
    if (batch.facilityId !== facilityId || batch.medicineId !== medicineId) {
      continue;
    }
    if (isBatchUsable(batch, referenceDate)) {
      usableAvailable += Math.max(0, batch.quantityOnHand - batch.reservedQuantity);
      reservedOnHand += batch.reservedQuantity;
    } else {
      excludedNonUsable += batch.quantityOnHand;
    }
  }
  return { usableAvailable, reservedOnHand, excludedNonUsable };
}

/** Deducts consumed units across usable batches in strict FEFO order (mutates cloned draft). */
export function deductConsumptionFefo(
  batches: InventoryBatch[],
  facilityId: string,
  medicineId: string,
  quantity: number,
  referenceDate: string,
): void {
  const eligible = batches
    .filter(
      (b) => b.facilityId === facilityId && b.medicineId === medicineId && usableAvailableUnits(b, referenceDate) > 0,
    )
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  const totalAvailable = eligible.reduce((sum, b) => sum + (b.quantityOnHand - b.reservedQuantity), 0);
  if (quantity > totalAvailable) {
    throw new AppError(
      'CONFLICT',
      `Cannot dispense ${String(quantity)} units of ${medicineId} at ${facilityId}; only ${String(totalAvailable)} unreserved usable units remain.`,
    );
  }

  let remaining = quantity;
  for (const batch of eligible) {
    if (remaining <= 0) {
      break;
    }
    const available = batch.quantityOnHand - batch.reservedQuantity;
    const take = Math.min(available, remaining);
    batch.quantityOnHand -= take;
    remaining -= take;
  }
}

/** Computes total network stock across batches + in-transit transfers for conservation verification. */
export function computeNetworkStockByMedicine(
  batches: readonly InventoryBatch[],
  transfers: readonly TransferRecord[],
): Readonly<Record<string, number>> {
  const totals = Object.create(null) as Record<string, number>;
  for (const batch of batches) {
    totals[batch.medicineId] = (totals[batch.medicineId] ?? 0) + batch.quantityOnHand;
  }
  for (const transfer of transfers) {
    if (transfer.status === 'in_transit') {
      totals[transfer.medicineId] = (totals[transfer.medicineId] ?? 0) + transfer.quantity;
    }
  }
  return totals;
}

function parseInventoryCsvRow(line: string, rowNumber: number): ImportInventoryRow {
  const cols = line.split(',').map((c) => c.trim());
  if (cols.length < CSV_COLUMNS - 1) {
    throw new AppError('VALIDATION_ERROR', `CSV row ${String(rowNumber)} has insufficient columns.`);
  }
  const rawStatus = cols[INDEX_STATUS];
  const rawRow = {
    lotNumber: cols[INDEX_LOT],
    facilityId: cols[INDEX_FACILITY],
    medicineId: cols[INDEX_MEDICINE],
    quantityOnHand: Number(cols[INDEX_QTY]),
    expiryDate: cols[INDEX_EXPIRY],
    status: rawStatus && rawStatus.length > 0 ? rawStatus : undefined,
  };
  const parsed = ImportInventoryRowSchema.safeParse(rawRow);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]?.message ?? 'invalid row';
    throw new AppError('VALIDATION_ERROR', `CSV row ${String(rowNumber)} failed validation: ${issue}`);
  }
  return parsed.data;
}

/** Parses and validates CSV inventory import text (lotNumber,facilityId,medicineId,quantityOnHand,expiryDate,status). */
export function parseInventoryCsv(csvText: string): ImportInventoryRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length < 2) {
    throw new AppError('VALIDATION_ERROR', 'CSV import requires a header row and at least one batch row.');
  }
  const rows: ImportInventoryRow[] = [];
  for (const [idx, line] of lines.slice(1).entries()) {
    rows.push(parseInventoryCsvRow(line, idx + 2));
  }
  return rows;
}
