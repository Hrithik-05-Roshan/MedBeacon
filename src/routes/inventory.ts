/**
 * Controlled inventory mutation routes (list batches, record consumption, add batch, CSV/JSON import).
 */

import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { z } from 'zod';
import { AppError } from '../errors.js';
import {
  AddBatchRequestSchema,
  ConsumeInventoryRequestSchema,
  ImportInventoryRequestSchema,
  type ImportInventoryRow,
} from '../domain/apiSchema.js';
import { assertCanMutateFacilityInventory, assertNetworkCoordinator } from '../domain/auth.js';
import { deductConsumptionFefo, parseInventoryCsv } from '../domain/inventory.js';
import type { InventoryBatch } from '../domain/schema.js';
import { getActor, getActorTransactionMeta } from '../middleware/auth.js';
import type { SupplyChainStore } from '../services/store.js';

const SHORT_ID_LEN = 8;
const HTTP_CREATED = 201;

function createBatchRecord(
  idPrefix: string,
  row: {
    lotNumber: string;
    medicineId: string;
    facilityId: string;
    quantityOnHand: number;
    expiryDate: string;
    receivedDate?: string;
    status: InventoryBatch['status'];
  },
  referenceDate: string,
  storageClass: InventoryBatch['storageClass'],
): InventoryBatch {
  const receivedDate = row.receivedDate ?? referenceDate;
  if (receivedDate > referenceDate || receivedDate > row.expiryDate) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Batch ${row.lotNumber} receivedDate '${receivedDate}' cannot exceed referenceDate or expiryDate.`,
    );
  }
  return {
    id: `${idPrefix}${crypto.randomUUID().slice(0, SHORT_ID_LEN).toUpperCase()}`,
    lotNumber: row.lotNumber,
    medicineId: row.medicineId,
    facilityId: row.facilityId,
    quantityOnHand: row.quantityOnHand,
    reservedQuantity: 0,
    expiryDate: row.expiryDate,
    receivedDate,
    storageClass,
    status: row.status,
  };
}

function resolveImportRows(body: z.infer<typeof ImportInventoryRequestSchema>): ImportInventoryRow[] {
  if (body.format === 'csv') {
    if (!body.csvText || body.csvText.trim().length === 0) {
      throw new AppError('VALIDATION_ERROR', 'csvText is required when format is csv.');
    }
    return parseInventoryCsv(body.csvText);
  }
  if (!body.rows || body.rows.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'rows array is required when format is json.');
  }
  return body.rows;
}

function handleGetBatches(store: SupplyChainStore, req: Request, res: Response): void {
  const facilityId = typeof req.query.facilityId === 'string' ? req.query.facilityId.trim() : undefined;
  const medicineId = typeof req.query.medicineId === 'string' ? req.query.medicineId.trim() : undefined;
  const dataset = store.getSnapshot();
  const batches = dataset.batches.filter(
    (b) => (!facilityId || b.facilityId === facilityId) && (!medicineId || b.medicineId === medicineId),
  );
  res.setHeader('Cache-Control', 'no-store');
  res.json({ referenceDate: dataset.referenceDate, batches });
}

async function handleConsume(store: SupplyChainStore, req: Request, res: Response): Promise<void> {
  const body = ConsumeInventoryRequestSchema.parse(req.body);
  assertCanMutateFacilityInventory(getActor(res), body.facilityId);
  const updated = await store.runTransaction(getActorTransactionMeta(res), (draft) => {
    if (
      !draft.facilities.some((f) => f.id === body.facilityId) ||
      !draft.medicines.some((m) => m.id === body.medicineId)
    ) {
      throw new AppError('NOT_FOUND', 'Facility or medicine not found.');
    }
    if (body.date && body.date > draft.referenceDate) {
      throw new AppError('VALIDATION_ERROR', `Consumption date '${body.date}' cannot exceed referenceDate.`);
    }
    deductConsumptionFefo(draft.batches, body.facilityId, body.medicineId, body.quantity, draft.referenceDate);
    const record = {
      id: `CON-${crypto.randomUUID().slice(0, SHORT_ID_LEN).toUpperCase()}`,
      facilityId: body.facilityId,
      medicineId: body.medicineId,
      date: body.date ?? draft.referenceDate,
      quantity: body.quantity,
      ...(body.note ? { note: body.note } : {}),
    };
    draft.consumptionHistory.push(record);
    return {
      result: record,
      audit: {
        action: 'INVENTORY_CONSUMPTION_RECORDED',
        entityType: 'inventory',
        entityId: `${body.facilityId}:${body.medicineId}`,
        summary: `Recorded simulated consumption of ${String(body.quantity)} units of ${body.medicineId} at ${body.facilityId}.`,
      },
    };
  });
  res.setHeader('Cache-Control', 'no-store');
  res.status(HTTP_CREATED).json({ status: 'ok', record: updated, storeVersion: store.version });
}

async function handleAddBatch(store: SupplyChainStore, req: Request, res: Response): Promise<void> {
  const body = AddBatchRequestSchema.parse(req.body);
  assertCanMutateFacilityInventory(getActor(res), body.facilityId);
  const created = await store.runTransaction(getActorTransactionMeta(res), (draft) => {
    const medicine = draft.medicines.find((m) => m.id === body.medicineId);
    if (!medicine || !draft.facilities.some((f) => f.id === body.facilityId)) {
      throw new AppError('NOT_FOUND', 'Facility or medicine not found.');
    }
    const batch = createBatchRecord('BATCH-', body, draft.referenceDate, medicine.storageClass);
    draft.batches.push(batch);
    return {
      result: batch,
      audit: {
        action: 'INVENTORY_BATCH_ADDED',
        entityType: 'batch',
        entityId: batch.id,
        summary: `Added lot ${batch.lotNumber} (${String(batch.quantityOnHand)} units ${batch.medicineId}) to ${batch.facilityId}.`,
      },
    };
  });
  res.setHeader('Cache-Control', 'no-store');
  res.status(HTTP_CREATED).json({ status: 'ok', batch: created, storeVersion: store.version });
}

async function handleImport(store: SupplyChainStore, req: Request, res: Response): Promise<void> {
  const body = ImportInventoryRequestSchema.parse(req.body);
  assertNetworkCoordinator(getActor(res), 'import network inventory batches');
  const rows = resolveImportRows(body);
  const count = await store.runTransaction(getActorTransactionMeta(res), (draft) => {
    for (const row of rows) {
      const med = draft.medicines.find((m) => m.id === row.medicineId);
      if (!med || !draft.facilities.some((f) => f.id === row.facilityId)) {
        throw new AppError(
          'VALIDATION_ERROR',
          `Unknown facility (${row.facilityId}) or medicine (${row.medicineId}) in import.`,
        );
      }
      draft.batches.push(createBatchRecord('BATCH-IMP-', row, draft.referenceDate, med.storageClass));
    }
    return {
      result: rows.length,
      audit: {
        action: 'INVENTORY_BATCH_IMPORTED',
        entityType: 'batch',
        entityId: 'import',
        summary: `Imported ${String(rows.length)} inventory batch row(s) via ${body.format.toUpperCase()}.`,
      },
    };
  });
  res.setHeader('Cache-Control', 'no-store');
  res.status(HTTP_CREATED).json({ status: 'ok', importedCount: count, storeVersion: store.version });
}

/** Creates controlled inventory mutation router. */
export function createInventoryRouter(store: SupplyChainStore): Router {
  const router = Router();
  router.get('/batches', (req, res) => {
    handleGetBatches(store, req, res);
  });
  router.post('/consume', (req, res) => handleConsume(store, req, res));
  router.post('/batches', (req, res) => handleAddBatch(store, req, res));
  router.post('/import', (req, res) => handleImport(store, req, res));
  return router;
}
