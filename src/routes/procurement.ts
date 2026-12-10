/**
 * Intelligent procurement recommendations and simulated purchase order workflow routes.
 */

import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { z } from 'zod';
import { AppError } from '../errors.js';
import {
  CreatePurchaseOrderRequestSchema,
  SafeIdSchema,
  TransitionPurchaseOrderRequestSchema,
} from '../domain/apiSchema.js';
import { assertCanManageProcurement } from '../domain/auth.js';
import { addDays } from '../domain/dates.js';
import type { PurchaseOrder, PurchaseOrderStatus, Role, SupplyChainDataset } from '../domain/schema.js';
import { getActor, getActorTransactionMeta } from '../middleware/auth.js';
import type { IntelligenceService } from '../services/intelligenceService.js';
import type { SupplyChainStore } from '../services/store.js';

const DEFAULT_HORIZON = 30;
const SHORT_ID_LEN = 8;
const PRECISION_TWO = 100;
const HTTP_CREATED = 201;

const ALLOWED_PO_TRANSITIONS: Readonly<Record<PurchaseOrderStatus, readonly PurchaseOrderStatus[]>> = {
  draft: ['submitted', 'cancelled'],
  submitted: ['confirmed', 'cancelled'],
  confirmed: ['received', 'cancelled'],
  received: [],
  cancelled: [],
};

function resolveSupplierAndLeadTime(
  draft: SupplyChainDataset,
  facilityId: string,
  medicineId: string,
  requestedSupplierId: string | undefined,
): { supplierId: string; leadDays: number } {
  const policy = draft.policies.find((p) => p.facilityId === facilityId && p.medicineId === medicineId);
  const supplierId = requestedSupplierId ?? policy?.supplierId ?? draft.suppliers[0]?.id ?? 'SUP-1';
  const supplier = draft.suppliers.find((s) => s.id === supplierId);
  if (!supplier) {
    throw new AppError('NOT_FOUND', `Supplier '${supplierId}' not found.`);
  }
  const baseLead = policy ? policy.leadTimeDays : supplier.defaultLeadTimeDays;
  return { supplierId, leadDays: baseLead + supplier.delayActiveDays };
}

function buildPurchaseOrderDraft(
  draft: SupplyChainDataset,
  body: z.infer<typeof CreatePurchaseOrderRequestSchema>,
  actorRole: Role,
): PurchaseOrder {
  const medicine = draft.medicines.find((m) => m.id === body.medicineId);
  const facility = draft.facilities.find((f) => f.id === body.facilityId);
  if (!medicine || !facility) {
    throw new AppError('NOT_FOUND', 'Facility or medicine not found.');
  }
  const { supplierId, leadDays } = resolveSupplierAndLeadTime(draft, body.facilityId, body.medicineId, body.supplierId);
  const nowIso = new Date().toISOString();
  const po: PurchaseOrder = {
    id: `PO-${crypto.randomUUID().slice(0, SHORT_ID_LEN).toUpperCase()}`,
    facilityId: body.facilityId,
    medicineId: body.medicineId,
    supplierId,
    quantity: body.quantity,
    estimatedCostUsd: Math.round(body.quantity * medicine.unitCostUsd * PRECISION_TWO) / PRECISION_TWO,
    status: body.status,
    orderDate: draft.referenceDate,
    expectedArrivalDate: addDays(draft.referenceDate, leadDays),
    reason: body.reason,
    createdByRole: actorRole,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  draft.purchaseOrders.unshift(po);
  return po;
}

function receivePurchaseOrderIntoBatch(draft: SupplyChainDataset, po: PurchaseOrder, expiryOverride?: string): void {
  const med = draft.medicines.find((m) => m.id === po.medicineId);
  if (!med) {
    throw new AppError('NOT_FOUND', `Medicine '${po.medicineId}' not found.`);
  }
  const expiryDate = expiryOverride ?? addDays(draft.referenceDate, med.standardShelfLifeDays);
  if (expiryDate <= draft.referenceDate) {
    throw new AppError('VALIDATION_ERROR', `Received batch expiry '${expiryDate}' must be after referenceDate.`);
  }
  draft.batches.push({
    id: `BATCH-PO-${po.id}`,
    lotNumber: `LOT-${po.id}`,
    medicineId: po.medicineId,
    facilityId: po.facilityId,
    quantityOnHand: po.quantity,
    reservedQuantity: 0,
    expiryDate,
    receivedDate: draft.referenceDate,
    storageClass: med.storageClass,
    status: 'usable',
  });
}

async function handleCreatePo(store: SupplyChainStore, req: Request, res: Response): Promise<void> {
  const body = CreatePurchaseOrderRequestSchema.parse(req.body);
  const actor = getActor(res);
  assertCanManageProcurement(actor);

  const created = await store.runTransaction(getActorTransactionMeta(res), (draft) => {
    const po = buildPurchaseOrderDraft(draft, body, actor.role);
    return {
      result: po,
      audit: {
        action: 'PURCHASE_ORDER_CREATED',
        entityType: 'purchase_order',
        entityId: po.id,
        summary: `Created simulated PO ${po.id} for ${String(po.quantity)} units ${po.medicineId} at ${po.facilityId}.`,
      },
    };
  });
  res.setHeader('Cache-Control', 'no-store');
  res.status(HTTP_CREATED).json({ status: 'ok', purchaseOrder: created, storeVersion: store.version });
}

async function handleTransitionPo(store: SupplyChainStore, req: Request, res: Response): Promise<void> {
  const poId = SafeIdSchema.parse(req.params.id);
  const body = TransitionPurchaseOrderRequestSchema.parse(req.body);
  const actor = getActor(res);
  assertCanManageProcurement(actor);

  const updated = await store.runTransaction(getActorTransactionMeta(res), (draft) => {
    const po = draft.purchaseOrders.find((p) => p.id === poId);
    if (!po) {
      throw new AppError('NOT_FOUND', `Purchase order '${poId}' not found.`);
    }
    if (!ALLOWED_PO_TRANSITIONS[po.status].includes(body.nextStatus)) {
      throw new AppError('CONFLICT', `Invalid PO transition from '${po.status}' to '${body.nextStatus}'.`);
    }
    if (body.nextStatus === 'confirmed') {
      po.approvedByRole = actor.role;
    } else if (body.nextStatus === 'received') {
      receivePurchaseOrderIntoBatch(draft, po, body.expiryDate);
    }
    po.status = body.nextStatus;
    po.updatedAt = new Date().toISOString();
    return {
      result: po,
      audit: {
        action: `PURCHASE_ORDER_${body.nextStatus.toUpperCase()}`,
        entityType: 'purchase_order',
        entityId: po.id,
        summary: `Transitioned simulated PO ${po.id} to '${po.status}'.`,
      },
    };
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ status: 'ok', purchaseOrder: updated, storeVersion: store.version });
}

/** Creates procurement planner and simulated purchase order workflow router. */
export function createProcurementRouter(store: SupplyChainStore, intelligence: IntelligenceService): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    const snap = intelligence.getSnapshot(DEFAULT_HORIZON);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      referenceDate: snap.referenceDate,
      recommendations: snap.procurementRecommendations,
      purchaseOrders: snap.activePurchaseOrders,
    });
  });
  router.post('/order', (req, res) => handleCreatePo(store, req, res));
  router.post('/:id/transition', (req, res) => handleTransitionPo(store, req, res));
  return router;
}
