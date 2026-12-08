/**
 * Canonical domain Zod schemas and TypeScript entity types for MedBeacon.
 * Single source of truth shared across validation, persistence, and intelligence engines.
 */

import { z } from 'zod';
import {
  ConsumptionRecordSchema,
  FacilityMedicinePolicySchema,
  HealthcareFacilitySchema,
  InventoryBatchSchema,
  IsoDateSchema,
  MAX_ID_LEN,
  MAX_NOTE_LEN,
  MAX_STRING_LEN,
  MedicineSchema,
  PurchaseOrderStatusSchema,
  RoleSchema,
  SupplierSchema,
  TransferStatusSchema,
  TransportationRouteSchema,
} from './entitySchema.js';

export * from './entitySchema.js';

/** Grounded decision explanation schema attached to predictions and actions. */
export const DecisionExplanationSchema = z
  .object({
    summary: z.string().min(1),
    whatDetected: z.string().min(1),
    entityContext: z.string().min(1),
    triggeredDrivers: z.array(z.string()),
    urgencyLabel: z.string().min(1),
    preferredAction: z.string().min(1),
    rationale: z.string().min(1),
    alternativesAndConstraints: z.array(z.string()),
    estimatedImpact: z.string().min(1),
    assumptions: z.array(z.string()),
  })
  .strict();

/** Persisted transfer workflow record schema. */
export const TransferRecordSchema = z
  .object({
    id: z.string().min(1).max(MAX_ID_LEN),
    sourceFacilityId: z.string().min(1).max(MAX_ID_LEN),
    destinationFacilityId: z.string().min(1).max(MAX_ID_LEN),
    medicineId: z.string().min(1).max(MAX_ID_LEN),
    batchId: z.string().min(1).max(MAX_ID_LEN),
    lotNumber: z.string().min(1).max(MAX_ID_LEN),
    quantity: z.number().int().positive(),
    status: TransferStatusSchema,
    score: z.number().min(0).max(1),
    transitHours: z.number().positive(),
    estimatedArrivalDate: IsoDateSchema,
    simulatedTransportCostUsd: z.number().nonnegative(),
    remainingShelfLifeAtArrivalDays: z.number().int(),
    donorStockAfterTransfer: z.number().int().min(0),
    recipientDaysGained: z.number().min(0),
    wastageAvoidedUnits: z.number().int().min(0),
    explanation: DecisionExplanationSchema,
    createdByRole: RoleSchema,
    approvedByRole: RoleSchema.optional(),
    note: z.string().max(MAX_NOTE_LEN).optional(),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict();

/** Simulated purchase order record schema. */
export const PurchaseOrderSchema = z
  .object({
    id: z.string().min(1).max(MAX_ID_LEN),
    facilityId: z.string().min(1).max(MAX_ID_LEN),
    medicineId: z.string().min(1).max(MAX_ID_LEN),
    supplierId: z.string().min(1).max(MAX_ID_LEN),
    quantity: z.number().int().positive(),
    estimatedCostUsd: z.number().nonnegative(),
    status: PurchaseOrderStatusSchema,
    orderDate: IsoDateSchema,
    expectedArrivalDate: IsoDateSchema,
    reason: z.string().min(1).max(MAX_NOTE_LEN),
    createdByRole: RoleSchema,
    approvedByRole: RoleSchema.optional(),
    createdAt: z.string().min(1),
    updatedAt: z.string().min(1),
  })
  .strict();

/** Immutable audit trail record schema. */
export const AuditLogEntrySchema = z
  .object({
    id: z.string().min(1).max(MAX_ID_LEN),
    timestamp: z.string().min(1),
    requestId: z.string().min(1),
    actorRole: RoleSchema,
    actorFacilityId: z.string().max(MAX_ID_LEN).optional(),
    action: z.string().min(1).max(MAX_STRING_LEN),
    entityType: z.string().min(1).max(MAX_ID_LEN),
    entityId: z.string().min(1).max(MAX_ID_LEN),
    summary: z.string().min(1).max(MAX_NOTE_LEN),
    beforeSnapshot: z.unknown().optional(),
    afterSnapshot: z.unknown().optional(),
  })
  .strict();

/** Complete persisted supply-chain dataset schema. */
export const SupplyChainDatasetSchema = z
  .object({
    referenceDate: IsoDateSchema,
    facilities: z.array(HealthcareFacilitySchema),
    medicines: z.array(MedicineSchema),
    suppliers: z.array(SupplierSchema),
    policies: z.array(FacilityMedicinePolicySchema),
    batches: z.array(InventoryBatchSchema),
    consumptionHistory: z.array(ConsumptionRecordSchema),
    routes: z.array(TransportationRouteSchema),
    transfers: z.array(TransferRecordSchema),
    purchaseOrders: z.array(PurchaseOrderSchema),
    auditLogs: z.array(AuditLogEntrySchema),
  })
  .strict();

export type DecisionExplanation = z.infer<typeof DecisionExplanationSchema>;
export type TransferRecord = z.infer<typeof TransferRecordSchema>;
export type PurchaseOrder = z.infer<typeof PurchaseOrderSchema>;
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;
export type SupplyChainDataset = z.infer<typeof SupplyChainDatasetSchema>;
