/**
 * API request/response Zod schemas and structured Gemini/Advisor output schemas.
 */

import { z } from 'zod';
import { IsoDateSchema, PurchaseOrderStatusSchema, RoleSchema, TransferStatusSchema } from './schema.js';

const MAX_IMPORT_ROWS = 200;
const MAX_QUERY_LENGTH = 500;
const MIN_QUERY_LENGTH = 2;
const MAX_NOTE_LEN = 500;
const MAX_ID_LEN = 64;
const MIN_DEMAND_MULT = 0.7;
const MAX_DEMAND_MULT = 2.0;
const MAX_DELAY_DAYS = 21;
const MAX_EXTRA_TRANSIT_HOURS = 72;
const MAX_SAFETY_DAYS = 60;
const HORIZON_FOURTEEN = 14;
const HORIZON_THIRTY = 30;
const HORIZON_SIXTY = 60;
const HORIZON_NINETY = 90;

/** Strict identifier validator for path params and entity IDs. */
export const SafeIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._-]{1,64}$/);

/** Optional query-string filter ID allowing empty string (normalized to undefined). */
export const OptionalFilterIdSchema = z
  .union([SafeIdSchema, z.literal('')])
  .optional()
  .transform((v) => (v === '' ? undefined : v));

/** Allowed forecast horizon lengths in days. */
export const ALLOWED_HORIZONS = [HORIZON_FOURTEEN, HORIZON_THIRTY, HORIZON_SIXTY, HORIZON_NINETY] as const;

/** Allowed horizon Zod schema. */
export const HorizonDaysSchema = z.union([
  z.literal(HORIZON_FOURTEEN),
  z.literal(HORIZON_THIRTY),
  z.literal(HORIZON_SIXTY),
  z.literal(HORIZON_NINETY),
]);

/** Request payload to propose a redistribution transfer. */
export const ProposeTransferRequestSchema = z
  .object({
    sourceFacilityId: z.string().min(1).max(MAX_ID_LEN),
    destinationFacilityId: z.string().min(1).max(MAX_ID_LEN),
    medicineId: z.string().min(1).max(MAX_ID_LEN),
    batchId: z.string().min(1).max(MAX_ID_LEN),
    quantity: z.number().int().positive(),
    note: z.string().max(MAX_NOTE_LEN).optional(),
  })
  .strict();

/** Request payload to transition a transfer state. */
export const TransitionTransferRequestSchema = z
  .object({
    nextStatus: TransferStatusSchema,
    note: z.string().max(MAX_NOTE_LEN).optional(),
  })
  .strict();

/** Request payload to create a simulated purchase order. */
export const CreatePurchaseOrderRequestSchema = z
  .object({
    facilityId: z.string().min(1).max(MAX_ID_LEN),
    medicineId: z.string().min(1).max(MAX_ID_LEN),
    supplierId: z.string().min(1).max(MAX_ID_LEN).optional(),
    quantity: z.number().int().positive(),
    status: z.enum(['draft', 'submitted']).default('draft'),
    reason: z.string().min(1).max(MAX_NOTE_LEN),
  })
  .strict();

/** Request payload to transition a simulated purchase order. */
export const TransitionPurchaseOrderRequestSchema = z
  .object({
    nextStatus: PurchaseOrderStatusSchema,
    expiryDate: IsoDateSchema.optional(),
  })
  .strict();

/** Request payload to record simulated consumption. */
export const ConsumeInventoryRequestSchema = z
  .object({
    facilityId: z.string().min(1).max(MAX_ID_LEN),
    medicineId: z.string().min(1).max(MAX_ID_LEN),
    quantity: z.number().int().positive(),
    date: IsoDateSchema.optional(),
    note: z.string().max(MAX_NOTE_LEN).optional(),
  })
  .strict();

const BATCH_BASE_FIELDS = {
  lotNumber: z.string().min(1).max(MAX_ID_LEN),
  medicineId: z.string().min(1).max(MAX_ID_LEN),
  facilityId: z.string().min(1).max(MAX_ID_LEN),
  quantityOnHand: z.number().int().positive(),
  expiryDate: IsoDateSchema,
  receivedDate: IsoDateSchema.optional(),
};

/** Request payload to add a received inventory batch. */
export const AddBatchRequestSchema = z
  .object({
    ...BATCH_BASE_FIELDS,
    status: z.enum(['usable', 'quarantined']).default('usable'),
  })
  .strict();

/** Single row for structured JSON inventory import. */
export const ImportInventoryRowSchema = z
  .object({
    ...BATCH_BASE_FIELDS,
    status: z.enum(['usable', 'quarantined', 'expired', 'recalled']).default('usable'),
  })
  .strict();

/** Request payload for CSV or JSON batch inventory import. */
export const ImportInventoryRequestSchema = z
  .object({
    format: z.enum(['json', 'csv']),
    rows: z.array(ImportInventoryRowSchema).max(MAX_IMPORT_ROWS).optional(),
    csvText: z
      .string()
      .max(MAX_IMPORT_ROWS * MAX_NOTE_LEN)
      .optional(),
  })
  .strict();

/** Request payload for isolated what-if scenario simulation. */
export const SimulationRequestSchema = z
  .object({
    horizonDays: HorizonDaysSchema.default(HORIZON_THIRTY),
    demandMultiplier: z.number().min(MIN_DEMAND_MULT).max(MAX_DEMAND_MULT).default(1),
    targetMedicineId: z.string().min(1).max(MAX_ID_LEN).optional(),
    targetFacilityId: z.string().min(1).max(MAX_ID_LEN).optional(),
    supplierDelayDays: z.number().int().min(0).max(MAX_DELAY_DAYS).default(0),
    disabledRouteIds: z.array(z.string().min(1).max(MAX_ID_LEN)).default([]),
    additionalTransitHours: z.number().min(0).max(MAX_EXTRA_TRANSIT_HOURS).default(0),
    disabledDonorFacilityIds: z.array(z.string().min(1).max(MAX_ID_LEN)).default([]),
    safetyStockDaysOverride: z.number().int().min(1).max(MAX_SAFETY_DAYS).optional(),
    applyRecommendedInterventions: z.boolean().default(true),
  })
  .strict();

/** Request payload for AI Decision Center queries. */
export const AdvisorQueryRequestSchema = z
  .object({
    query: z.string().trim().min(MIN_QUERY_LENGTH).max(MAX_QUERY_LENGTH),
    horizonDays: HorizonDaysSchema.default(HORIZON_THIRTY),
    useLlm: z.boolean().default(true),
    requireLlm: z.boolean().default(false),
  })
  .strict();

/** Structured output schema shared between Gemini responseJsonSchema and deterministic advisor. */
export const AdvisorOutputSchema = z
  .object({
    answerSummary: z.string().min(1),
    keyFindings: z.array(z.string()).min(1),
    citedMetrics: z
      .array(
        z
          .object({
            label: z.string().min(1),
            value: z.string().min(1),
            facilityId: z.string().optional(),
            medicineId: z.string().optional(),
          })
          .strict(),
      )
      .default([]),
    recommendedActions: z
      .array(
        z
          .object({
            title: z.string().min(1),
            routePath: z.string().min(1),
            rationale: z.string().min(1),
          })
          .strict(),
      )
      .default([]),
    assumptions: z.array(z.string()).default([]),
    limitations: z.array(z.string()).default([]),
  })
  .strict();

/** Simulated role header enum export. */
export const SimulatedRoleList = RoleSchema.options;

export type HorizonDays = z.infer<typeof HorizonDaysSchema>;
export type ProposeTransferRequest = z.infer<typeof ProposeTransferRequestSchema>;
export type TransitionTransferRequest = z.infer<typeof TransitionTransferRequestSchema>;
export type CreatePurchaseOrderRequest = z.infer<typeof CreatePurchaseOrderRequestSchema>;
export type TransitionPurchaseOrderRequest = z.infer<typeof TransitionPurchaseOrderRequestSchema>;
export type ConsumeInventoryRequest = z.infer<typeof ConsumeInventoryRequestSchema>;
export type AddBatchRequest = z.infer<typeof AddBatchRequestSchema>;
export type ImportInventoryRow = z.infer<typeof ImportInventoryRowSchema>;
export type ImportInventoryRequest = z.infer<typeof ImportInventoryRequestSchema>;
export type SimulationRequest = z.infer<typeof SimulationRequestSchema>;
export type AdvisorQueryRequest = z.infer<typeof AdvisorQueryRequestSchema>;
export type AdvisorOutput = z.infer<typeof AdvisorOutputSchema>;
