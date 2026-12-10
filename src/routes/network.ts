/**
 * Network read-only intelligence routes: dashboard, facilities, medicines, forecasts, and expiry.
 */

import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { ALLOWED_HORIZONS, OptionalFilterIdSchema, SafeIdSchema, type HorizonDays } from '../domain/apiSchema.js';
import { UrgencyTierSchema } from '../domain/schema.js';
import type { IntelligenceService } from '../services/intelligenceService.js';
import type { SupplyChainStore } from '../services/store.js';

const DEFAULT_HORIZON = 30;
const DEFAULT_EXPIRY_WINDOW = 30;
const MAX_EXPIRY_WINDOW = 90;
const TOP_PREVIEW_COUNT = 5;
const PRECISION_TWO = 100;

const HorizonQuerySchema = z.object({
  horizonDays: z.coerce
    .number()
    .int()
    .refine((v): v is HorizonDays => (ALLOWED_HORIZONS as readonly number[]).includes(v), 'Unsupported horizonDays')
    .default(DEFAULT_HORIZON),
});

const ForecastsQuerySchema = HorizonQuerySchema.extend({
  facilityId: OptionalFilterIdSchema,
  medicineId: OptionalFilterIdSchema,
  urgency: UrgencyTierSchema.optional(),
});

const ExpiryQuerySchema = z.object({
  windowDays: z.coerce.number().int().min(1).max(MAX_EXPIRY_WINDOW).default(DEFAULT_EXPIRY_WINDOW),
  facilityId: OptionalFilterIdSchema,
  includeExpired: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

function handleDashboard(intelligence: IntelligenceService, req: Request, res: Response): void {
  const { horizonDays } = HorizonQuerySchema.parse(req.query);
  const snap = intelligence.getSnapshot(horizonDays);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    referenceDate: snap.referenceDate,
    horizonDays: snap.horizonDays,
    storeVersion: snap.storeVersion,
    kpis: snap.kpis,
    facilityHealth: snap.facilityHealth,
    priorityActions: snap.priorityActions,
    timeline: snap.timeline,
    criticalForecasts: snap.forecasts
      .filter((f) => f.urgency === 'critical' || f.urgency === 'high')
      .slice(0, TOP_PREVIEW_COUNT),
    topRedistributions: snap.redistributionPlan.candidates.slice(0, TOP_PREVIEW_COUNT),
    topProcurements: snap.procurementRecommendations.slice(0, TOP_PREVIEW_COUNT),
  });
}

function handleFacilityDetail(
  store: SupplyChainStore,
  intelligence: IntelligenceService,
  req: Request,
  res: Response,
): void {
  const id = SafeIdSchema.parse(req.params.id);
  const snap = intelligence.getSnapshot(DEFAULT_HORIZON);
  const dataset = store.getSnapshot();
  const health = snap.facilityHealth.find((f) => f.facility.id === id);
  if (!health) {
    throw new AppError('NOT_FOUND', `Facility '${id}' not found.`);
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    referenceDate: snap.referenceDate,
    health,
    forecasts: snap.forecasts.filter((f) => f.facilityId === id),
    batches: dataset.batches.filter((b) => b.facilityId === id),
    transfers: dataset.transfers.filter((t) => t.sourceFacilityId === id || t.destinationFacilityId === id),
    purchaseOrders: dataset.purchaseOrders.filter((p) => p.facilityId === id),
  });
}

function handleMedicines(intelligence: IntelligenceService, res: Response): void {
  const snap = intelligence.getSnapshot(DEFAULT_HORIZON);
  const summaries = snap.medicines.map((med) => {
    const batches = snap.expiryAssessments.filter((e) => e.medicineId === med.id);
    return {
      medicine: med,
      usableUnits: batches.reduce((s, b) => s + b.availableQuantity, 0),
      reservedUnits: batches.reduce((s, b) => s + (b.excludedFromUsableStock ? 0 : b.reservedQuantity), 0),
      excludedUnits: batches.filter((b) => b.excludedFromUsableStock).reduce((s, b) => s + b.quantityOnHand, 0),
      atRiskUnits30d: batches
        .filter((b) => !b.excludedFromUsableStock && b.daysToExpiry <= DEFAULT_EXPIRY_WINDOW)
        .reduce((s, b) => s + b.unitsAtRisk, 0),
    };
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ referenceDate: snap.referenceDate, medicines: summaries });
}

function handleForecasts(intelligence: IntelligenceService, req: Request, res: Response): void {
  const q = ForecastsQuerySchema.parse(req.query);
  const snap = intelligence.getSnapshot(q.horizonDays);
  const filtered = snap.forecasts.filter(
    (f) =>
      (!q.facilityId || f.facilityId === q.facilityId) &&
      (!q.medicineId || f.medicineId === q.medicineId) &&
      (!q.urgency || f.urgency === q.urgency),
  );
  res.setHeader('Cache-Control', 'no-store');
  res.json({ referenceDate: snap.referenceDate, horizonDays: q.horizonDays, forecasts: filtered });
}

function handleExpiry(intelligence: IntelligenceService, req: Request, res: Response): void {
  const q = ExpiryQuerySchema.parse(req.query);
  const snap = intelligence.getSnapshot(DEFAULT_HORIZON);
  const items = snap.expiryAssessments.filter((e) => {
    if (q.facilityId && e.facilityId !== q.facilityId) {
      return false;
    }
    return e.excludedFromUsableStock ? q.includeExpired : e.daysToExpiry <= q.windowDays;
  });
  const atRisk = items.filter((i) => !i.excludedFromUsableStock);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    referenceDate: snap.referenceDate,
    windowDays: q.windowDays,
    summary: {
      totalBatchesFlagged: items.length,
      usableUnitsAtRisk: atRisk.reduce((s, i) => s + i.unitsAtRisk, 0),
      estimatedLossUsd: Math.round(atRisk.reduce((s, i) => s + i.estimatedLossUsd, 0) * PRECISION_TWO) / PRECISION_TWO,
      excludedUnits: items.filter((i) => i.excludedFromUsableStock).reduce((s, i) => s + i.quantityOnHand, 0),
    },
    assessments: items,
  });
}

/** Creates network read routes backed by SupplyChainStore and IntelligenceService. */
export function createNetworkRouter(store: SupplyChainStore, intelligence: IntelligenceService): Router {
  const router = Router();
  router.get('/dashboard', (req, res) => {
    handleDashboard(intelligence, req, res);
  });
  router.get('/facilities', (_req, res) => {
    const snap = intelligence.getSnapshot(DEFAULT_HORIZON);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ referenceDate: snap.referenceDate, facilities: snap.facilityHealth });
  });
  router.get('/facilities/:id', (req, res) => {
    handleFacilityDetail(store, intelligence, req, res);
  });
  router.get('/medicines', (_req, res) => {
    handleMedicines(intelligence, res);
  });
  router.get('/forecasts', (req, res) => {
    handleForecasts(intelligence, req, res);
  });
  router.get('/expiry', (req, res) => {
    handleExpiry(intelligence, req, res);
  });
  return router;
}
