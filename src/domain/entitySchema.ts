/**
 * Core primitive enums and static supply-chain entity Zod schemas.
 */

import { z } from 'zod';
import { isValidIsoDate } from './dates.js';

export const MAX_STRING_LEN = 240;
export const MAX_ID_LEN = 64;
export const MAX_NOTE_LEN = 500;
const MIN_LAT = -90;
const MAX_LAT = 90;
const MIN_LNG = -180;
const MAX_LNG = 180;

/** Strict ISO YYYY-MM-DD calendar date schema. */
export const IsoDateSchema = z.string().refine(isValidIsoDate, 'Expected valid YYYY-MM-DD calendar date');

/** Simulated RBAC user roles. */
export const RoleSchema = z.enum(['network_coordinator', 'facility_pharmacist', 'procurement_officer', 'auditor']);

/** Healthcare facility classification. */
export const FacilityTypeSchema = z.enum([
  'tertiary_hospital',
  'district_hospital',
  'community_clinic',
  'regional_depot',
]);

/** Medicine therapeutic classification. */
export const MedicineCategorySchema = z.enum([
  'antibiotic',
  'endocrine',
  'emergency_care',
  'rehydration',
  'cardiovascular',
  'analgesic',
]);

/** Standard dispensing and stocking units. */
export const UnitOfMeasureSchema = z.enum(['vials', 'pens', 'sachets', 'tablets', 'ampoules']);

/** Storage temperature requirement. */
export const StorageClassSchema = z.enum(['ambient', 'cold_chain_2_8c']);

/** Essential medicine criticality tier. */
export const EssentialTierSchema = z.enum(['vital', 'essential', 'desirable']);

/** Inventory batch lifecycle status. */
export const BatchStatusSchema = z.enum(['usable', 'expired', 'quarantined', 'recalled']);

/** Inter-facility transfer workflow states. */
export const TransferStatusSchema = z.enum([
  'proposed',
  'under_review',
  'approved',
  'in_transit',
  'completed',
  'rejected',
  'cancelled',
]);

/** Simulated purchase order workflow states. */
export const PurchaseOrderStatusSchema = z.enum(['draft', 'submitted', 'confirmed', 'received', 'cancelled']);

/** Operational urgency / risk severity tiers. */
export const UrgencyTierSchema = z.enum(['critical', 'high', 'moderate', 'low']);

/** Batch expiry risk category labels. */
export const ExpiryCategorySchema = z.enum([
  'expired_exclude',
  'critical_expiry',
  'near_expiry',
  'watch_expiry',
  'moderate_watch',
  'healthy',
  'quarantined',
  'recalled',
]);

/** Healthcare facility entity schema. */
export const HealthcareFacilitySchema = z
  .object({
    id: z.string().min(1).max(MAX_ID_LEN),
    code: z.string().min(1).max(MAX_ID_LEN),
    name: z.string().min(1).max(MAX_STRING_LEN),
    type: FacilityTypeSchema,
    region: z.string().min(1).max(MAX_STRING_LEN),
    coordinates: z
      .object({
        lat: z.number().min(MIN_LAT).max(MAX_LAT),
        lng: z.number().min(MIN_LNG).max(MAX_LNG),
      })
      .strict(),
    coldStorageEnabled: z.boolean(),
    coldStorageCapacityUnits: z.number().int().min(0),
    defaultSafetyStockDays: z.number().int().min(1),
  })
  .strict();

/** Medicine catalog entity schema. */
export const MedicineSchema = z
  .object({
    id: z.string().min(1).max(MAX_ID_LEN),
    code: z.string().min(1).max(MAX_ID_LEN),
    name: z.string().min(1).max(MAX_STRING_LEN),
    genericName: z.string().min(1).max(MAX_STRING_LEN),
    category: MedicineCategorySchema,
    strength: z.string().min(1).max(MAX_STRING_LEN),
    dosageForm: z.string().min(1).max(MAX_STRING_LEN),
    unitOfMeasure: UnitOfMeasureSchema,
    storageClass: StorageClassSchema,
    standardShelfLifeDays: z.number().int().positive(),
    unitCostUsd: z.number().nonnegative(),
    minOrderQty: z.number().int().positive(),
    orderMultiple: z.number().int().positive(),
    essentialTier: EssentialTierSchema,
  })
  .strict();

/** Supplier metadata entity schema. */
export const SupplierSchema = z
  .object({
    id: z.string().min(1).max(MAX_ID_LEN),
    name: z.string().min(1).max(MAX_STRING_LEN),
    reliabilityScore: z.number().min(0).max(1),
    defaultLeadTimeDays: z.number().int().positive(),
    delayActiveDays: z.number().int().min(0),
  })
  .strict();

/** Facility-medicine replenishment policy schema. */
export const FacilityMedicinePolicySchema = z
  .object({
    facilityId: z.string().min(1).max(MAX_ID_LEN),
    medicineId: z.string().min(1).max(MAX_ID_LEN),
    supplierId: z.string().min(1).max(MAX_ID_LEN),
    safetyStockDays: z.number().int().min(1),
    leadTimeDays: z.number().int().positive(),
  })
  .strict();

/** Batch-level inventory lot schema. */
export const InventoryBatchSchema = z
  .object({
    id: z.string().min(1).max(MAX_ID_LEN),
    lotNumber: z.string().min(1).max(MAX_ID_LEN),
    medicineId: z.string().min(1).max(MAX_ID_LEN),
    facilityId: z.string().min(1).max(MAX_ID_LEN),
    quantityOnHand: z.number().int().min(0),
    reservedQuantity: z.number().int().min(0),
    expiryDate: IsoDateSchema,
    receivedDate: IsoDateSchema,
    storageClass: StorageClassSchema,
    status: BatchStatusSchema,
  })
  .strict()
  .refine((b) => b.reservedQuantity <= b.quantityOnHand, 'reservedQuantity cannot exceed quantityOnHand');

/** Daily consumption record schema. */
export const ConsumptionRecordSchema = z
  .object({
    id: z.string().min(1).max(MAX_ID_LEN),
    facilityId: z.string().min(1).max(MAX_ID_LEN),
    medicineId: z.string().min(1).max(MAX_ID_LEN),
    date: IsoDateSchema,
    quantity: z.number().min(0),
    isCorrection: z.boolean().optional(),
    note: z.string().max(MAX_NOTE_LEN).optional(),
  })
  .strict();

/** Inter-facility transportation route schema. */
export const TransportationRouteSchema = z
  .object({
    id: z.string().min(1).max(MAX_ID_LEN),
    fromFacilityId: z.string().min(1).max(MAX_ID_LEN),
    toFacilityId: z.string().min(1).max(MAX_ID_LEN),
    distanceKm: z.number().positive(),
    transitHours: z.number().positive(),
    fixedCostUsd: z.number().nonnegative(),
    perUnitCostUsd: z.number().nonnegative(),
    maxUnitsPerShipment: z.number().int().positive(),
    supportsColdChain: z.boolean(),
    active: z.boolean(),
  })
  .strict();

export type Role = z.infer<typeof RoleSchema>;
export type FacilityType = z.infer<typeof FacilityTypeSchema>;
export type MedicineCategory = z.infer<typeof MedicineCategorySchema>;
export type UnitOfMeasure = z.infer<typeof UnitOfMeasureSchema>;
export type StorageClass = z.infer<typeof StorageClassSchema>;
export type EssentialTier = z.infer<typeof EssentialTierSchema>;
export type BatchStatus = z.infer<typeof BatchStatusSchema>;
export type TransferStatus = z.infer<typeof TransferStatusSchema>;
export type PurchaseOrderStatus = z.infer<typeof PurchaseOrderStatusSchema>;
export type UrgencyTier = z.infer<typeof UrgencyTierSchema>;
export type ExpiryCategory = z.infer<typeof ExpiryCategorySchema>;
export type HealthcareFacility = z.infer<typeof HealthcareFacilitySchema>;
export type Medicine = z.infer<typeof MedicineSchema>;
export type Supplier = z.infer<typeof SupplierSchema>;
export type FacilityMedicinePolicy = z.infer<typeof FacilityMedicinePolicySchema>;
export type InventoryBatch = z.infer<typeof InventoryBatchSchema>;
export type ConsumptionRecord = z.infer<typeof ConsumptionRecordSchema>;
export type TransportationRoute = z.infer<typeof TransportationRouteSchema>;
