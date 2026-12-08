/**
 * Atomic transfer workflow state machine and batch reservation handler.
 * Guarantees strict transition validity and total network inventory conservation.
 */

import crypto from 'node:crypto';
import { AppError } from '../errors.js';
import { addDays, daysBetween } from './dates.js';
import { isBatchUsable } from './inventory.js';
import type { ProposeTransferRequest } from './apiSchema.js';
import type {
  DecisionExplanation,
  InventoryBatch,
  Medicine,
  Role,
  SupplyChainDataset,
  TransferRecord,
  TransferStatus,
  TransportationRoute,
} from './schema.js';

const HOURS_PER_DAY = 24;
const PRECISION_TWO = 100;
const SHORT_ID_LEN = 8;

const ALLOWED_TRANSITIONS: Readonly<Record<TransferStatus, readonly TransferStatus[]>> = {
  proposed: ['under_review', 'approved', 'rejected', 'cancelled'],
  under_review: ['approved', 'rejected', 'cancelled'],
  approved: ['in_transit', 'cancelled'],
  in_transit: ['completed'],
  completed: [],
  rejected: [],
  cancelled: [],
};

/** Verifies whether transitioning a transfer from currentStatus to nextStatus is valid. */
export function isValidTransferTransition(currentStatus: TransferStatus, nextStatus: TransferStatus): boolean {
  return ALLOWED_TRANSITIONS[currentStatus].includes(nextStatus);
}

function assertRouteAndStorage(
  draft: SupplyChainDataset,
  req: ProposeTransferRequest,
  medicine: Medicine,
  destinationColdStorage: boolean,
): TransportationRoute {
  const route = draft.routes.find(
    (r) => r.fromFacilityId === req.sourceFacilityId && r.toFacilityId === req.destinationFacilityId && r.active,
  );
  if (!route) {
    throw new AppError(
      'CONFLICT',
      `No active transport route exists from ${req.sourceFacilityId} to ${req.destinationFacilityId}.`,
    );
  }
  if (medicine.storageClass === 'cold_chain_2_8c' && (!route.supportsColdChain || !destinationColdStorage)) {
    throw new AppError('CONFLICT', 'Cold-chain compatibility failed for destination storage or route.');
  }
  return route;
}

function assertBatchAndRouteValid(
  draft: SupplyChainDataset,
  req: ProposeTransferRequest,
  medicine: Medicine,
  destinationColdStorage: boolean,
): { batch: InventoryBatch; route: TransportationRoute } {
  const batch = draft.batches.find((b) => b.id === req.batchId);
  if (batch?.facilityId !== req.sourceFacilityId || batch.medicineId !== req.medicineId) {
    throw new AppError('NOT_FOUND', 'Donor batch not found at source facility for requested medicine.');
  }
  if (!isBatchUsable(batch, draft.referenceDate)) {
    throw new AppError('CONFLICT', `Batch ${batch.lotNumber} is ${batch.status} or expired and cannot be transferred.`);
  }
  const route = assertRouteAndStorage(draft, req, medicine, destinationColdStorage);
  return { batch, route };
}

function validateProposalEntities(
  draft: SupplyChainDataset,
  req: ProposeTransferRequest,
): { medicine: Medicine; batch: InventoryBatch; route: TransportationRoute } {
  if (req.sourceFacilityId === req.destinationFacilityId) {
    throw new AppError('VALIDATION_ERROR', 'Source and destination facilities must differ.');
  }
  const medicine = draft.medicines.find((m) => m.id === req.medicineId);
  const destination = draft.facilities.find((f) => f.id === req.destinationFacilityId);
  if (!medicine || !destination) {
    throw new AppError('NOT_FOUND', 'Medicine or destination facility not found.');
  }
  const { batch, route } = assertBatchAndRouteValid(draft, req, medicine, destination.coldStorageEnabled);
  return { medicine, batch, route };
}

function buildProposedExplanation(
  req: ProposeTransferRequest,
  medicine: Medicine,
  lotNumber: string,
  freeUnits: number,
  cost: number,
): DecisionExplanation {
  return {
    summary: `Proposed transfer of ${String(req.quantity)} ${medicine.unitOfMeasure} of ${medicine.name} (${lotNumber}) from ${req.sourceFacilityId} to ${req.destinationFacilityId}.`,
    whatDetected: 'Operator-initiated redistribution workflow',
    entityContext: `${req.sourceFacilityId} -> ${req.destinationFacilityId} · ${medicine.name}`,
    triggeredDrivers: [`Unreserved donor batch quantity available: ${String(freeUnits)}`],
    urgencyLabel: 'PROPOSED',
    preferredAction: 'Review and approve transfer to reserve donor batch units.',
    rationale: req.note ?? 'Addresses destination deficit while preserving donor lot integrity.',
    alternativesAndConstraints: [],
    estimatedImpact: `Moves ${String(req.quantity)} usable units at simulated transit cost $${String(cost)}.`,
    assumptions: ['Stock remains unreserved until transition to approved state.'],
  };
}

/** Creates and appends a new proposed transfer after validating batch usability and route compatibility. */
export function proposeTransferDraft(
  draft: SupplyChainDataset,
  req: ProposeTransferRequest,
  actorRole: Role,
): TransferRecord {
  const { medicine, batch, route } = validateProposalEntities(draft, req);
  const freeUnits = batch.quantityOnHand - batch.reservedQuantity;
  if (req.quantity > freeUnits || req.quantity > route.maxUnitsPerShipment) {
    throw new AppError(
      'CONFLICT',
      `Requested ${String(req.quantity)} units exceeds free batch (${String(freeUnits)}) or route limit (${String(route.maxUnitsPerShipment)}).`,
    );
  }

  const arrivalDays = Math.max(1, Math.ceil(route.transitHours / HOURS_PER_DAY));
  const shelfLifeAtArrival = daysBetween(draft.referenceDate, batch.expiryDate) - arrivalDays;
  const cost = Math.round((route.fixedCostUsd + route.perUnitCostUsd * req.quantity) * PRECISION_TWO) / PRECISION_TWO;
  const nowIso = new Date().toISOString();

  const record: TransferRecord = {
    id: `TR-${crypto.randomUUID().slice(0, SHORT_ID_LEN).toUpperCase()}`,
    sourceFacilityId: req.sourceFacilityId,
    destinationFacilityId: req.destinationFacilityId,
    medicineId: req.medicineId,
    batchId: batch.id,
    lotNumber: batch.lotNumber,
    quantity: req.quantity,
    status: 'proposed',
    score: 1,
    transitHours: route.transitHours,
    estimatedArrivalDate: addDays(draft.referenceDate, arrivalDays),
    simulatedTransportCostUsd: cost,
    remainingShelfLifeAtArrivalDays: shelfLifeAtArrival,
    donorStockAfterTransfer: batch.quantityOnHand - req.quantity,
    recipientDaysGained: 0,
    wastageAvoidedUnits: 0,
    explanation: buildProposedExplanation(req, medicine, batch.lotNumber, freeUnits, cost),
    createdByRole: actorRole,
    ...(req.note ? { note: req.note } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  draft.transfers.unshift(record);
  return record;
}

function reserveBatchForApproval(
  draft: SupplyChainDataset,
  transfer: TransferRecord,
  sourceBatch: InventoryBatch,
  actorRole: Role,
): void {
  if (
    !isBatchUsable(sourceBatch, draft.referenceDate) ||
    sourceBatch.quantityOnHand - sourceBatch.reservedQuantity < transfer.quantity
  ) {
    throw new AppError(
      'CONFLICT',
      `Insufficient unreserved stock on batch ${sourceBatch.lotNumber} to approve transfer.`,
    );
  }
  sourceBatch.reservedQuantity += transfer.quantity;
  transfer.approvedByRole = actorRole;
}

function receiveCompletedBatch(draft: SupplyChainDataset, transfer: TransferRecord, sourceBatch: InventoryBatch): void {
  draft.batches.push({
    id: `BATCH-RCV-${transfer.id}`,
    lotNumber: transfer.lotNumber,
    medicineId: transfer.medicineId,
    facilityId: transfer.destinationFacilityId,
    quantityOnHand: transfer.quantity,
    reservedQuantity: 0,
    expiryDate: sourceBatch.expiryDate,
    receivedDate: draft.referenceDate,
    storageClass: sourceBatch.storageClass,
    status: 'usable',
  });
}

function applyBatchReservationEffect(
  draft: SupplyChainDataset,
  transfer: TransferRecord,
  sourceBatch: InventoryBatch,
  nextStatus: TransferStatus,
  actorRole: Role,
): void {
  if (nextStatus === 'approved') {
    reserveBatchForApproval(draft, transfer, sourceBatch, actorRole);
    return;
  }
  if (nextStatus === 'cancelled' && transfer.status === 'approved') {
    sourceBatch.reservedQuantity = Math.max(0, sourceBatch.reservedQuantity - transfer.quantity);
    return;
  }
  if (nextStatus === 'in_transit') {
    sourceBatch.quantityOnHand -= transfer.quantity;
    sourceBatch.reservedQuantity = Math.max(0, sourceBatch.reservedQuantity - transfer.quantity);
    return;
  }
  if (nextStatus === 'completed') {
    receiveCompletedBatch(draft, transfer, sourceBatch);
  }
}

/** Applies a validated state transition and atomic batch reservation/movement on draft state. */
export function applyTransferTransition(
  draft: SupplyChainDataset,
  transferId: string,
  nextStatus: TransferStatus,
  actorRole: Role,
  note?: string,
): TransferRecord {
  const transfer = draft.transfers.find((t) => t.id === transferId);
  if (!transfer) {
    throw new AppError('NOT_FOUND', `Transfer ${transferId} not found.`);
  }
  if (!isValidTransferTransition(transfer.status, nextStatus)) {
    throw new AppError('CONFLICT', `Invalid transfer transition from '${transfer.status}' to '${nextStatus}'.`);
  }
  const sourceBatch = draft.batches.find((b) => b.id === transfer.batchId);
  if (!sourceBatch) {
    throw new AppError('NOT_FOUND', `Source batch ${transfer.batchId} no longer exists.`);
  }
  applyBatchReservationEffect(draft, transfer, sourceBatch, nextStatus, actorRole);
  transfer.status = nextStatus;
  if (note) {
    transfer.note = note;
  }
  transfer.updatedAt = new Date().toISOString();
  return transfer;
}
