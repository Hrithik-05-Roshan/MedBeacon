/**
 * Smart redistribution proposals and workflow transition routes.
 */

import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { AppError } from '../errors.js';
import {
  OptionalFilterIdSchema,
  ProposeTransferRequestSchema,
  SafeIdSchema,
  TransitionTransferRequestSchema,
} from '../domain/apiSchema.js';
import { assertCanProposeTransfer, assertCanTransitionTransfer } from '../domain/auth.js';
import { TransferStatusSchema } from '../domain/schema.js';
import { applyTransferTransition, proposeTransferDraft } from '../domain/transferWorkflow.js';
import { getActor, getActorTransactionMeta } from '../middleware/auth.js';
import type { IntelligenceService } from '../services/intelligenceService.js';
import type { SupplyChainStore } from '../services/store.js';

const DEFAULT_HORIZON = 30;
const HTTP_CREATED = 201;

const RedistributionQuerySchema = z.object({
  status: TransferStatusSchema.optional(),
  medicineId: OptionalFilterIdSchema,
});

function handleGetRedistribution(intelligence: IntelligenceService, req: Request, res: Response): void {
  const q = RedistributionQuerySchema.parse(req.query);
  const snap = intelligence.getSnapshot(DEFAULT_HORIZON);
  const candidates = snap.redistributionPlan.candidates.filter((c) => !q.medicineId || c.medicineId === q.medicineId);
  const transfers = snap.activeTransfers.filter(
    (t) => (!q.status || t.status === q.status) && (!q.medicineId || t.medicineId === q.medicineId),
  );
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    referenceDate: snap.referenceDate,
    candidates,
    shortageReports: snap.redistributionPlan.shortageReports,
    transfers,
  });
}

async function handlePropose(store: SupplyChainStore, req: Request, res: Response): Promise<void> {
  const body = ProposeTransferRequestSchema.parse(req.body);
  const actor = getActor(res);
  assertCanProposeTransfer(actor, body.sourceFacilityId, body.destinationFacilityId);

  const record = await store.runTransaction(getActorTransactionMeta(res), (draft) => {
    const created = proposeTransferDraft(draft, body, actor.role);
    return {
      result: created,
      audit: {
        action: 'TRANSFER_PROPOSED',
        entityType: 'transfer',
        entityId: created.id,
        summary: `Proposed simulated transfer ${created.id}: ${String(created.quantity)} units ${created.medicineId} (${created.sourceFacilityId} -> ${created.destinationFacilityId}).`,
      },
    };
  });
  res.setHeader('Cache-Control', 'no-store');
  res.status(HTTP_CREATED).json({ status: 'ok', transfer: record, storeVersion: store.version });
}

async function handleTransition(store: SupplyChainStore, req: Request, res: Response): Promise<void> {
  const transferId = SafeIdSchema.parse(req.params.id);
  const body = TransitionTransferRequestSchema.parse(req.body);
  const actor = getActor(res);

  const updated = await store.runTransaction(getActorTransactionMeta(res), (draft) => {
    const existing = draft.transfers.find((t) => t.id === transferId);
    if (!existing) {
      throw new AppError('NOT_FOUND', `Transfer '${transferId}' not found.`);
    }
    assertCanTransitionTransfer(actor, existing.sourceFacilityId, existing.destinationFacilityId, body.nextStatus);
    const prevStatus = existing.status;
    const result = applyTransferTransition(draft, transferId, body.nextStatus, actor.role, body.note);
    return {
      result,
      audit: {
        action: `TRANSFER_${body.nextStatus.toUpperCase()}`,
        entityType: 'transfer',
        entityId: result.id,
        summary: `Transitioned simulated transfer ${result.id} from ${prevStatus} to ${result.status}.`,
      },
    };
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ status: 'ok', transfer: updated, storeVersion: store.version });
}

/** Creates redistribution planner and workflow transition router. */
export function createRedistributionRouter(store: SupplyChainStore, intelligence: IntelligenceService): Router {
  const router = Router();
  router.get('/', (req, res) => {
    handleGetRedistribution(intelligence, req, res);
  });
  router.post('/propose', (req, res) => handlePropose(store, req, res));
  router.post('/:id/transition', (req, res) => handleTransition(store, req, res));
  return router;
}
