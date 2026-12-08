/**
 * Analytical report export routes supporting formula-safe CSV and JSON downloads.
 */

import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { buildCsvContent } from '../domain/inventory.js';
import type { NetworkIntelligenceSnapshot } from '../domain/intelligenceTypes.js';
import type { SupplyChainDataset } from '../domain/schema.js';
import type { IntelligenceService } from '../services/intelligenceService.js';
import type { SupplyChainStore } from '../services/store.js';

const DEFAULT_HORIZON = 30;
const REPORT_QUERY_SCHEMA = z.object({
  type: z.enum(['stockout', 'expiry', 'transfers', 'procurement', 'audit']).default('stockout'),
  format: z.enum(['json', 'csv']).default('json'),
});

interface ReportPayload {
  readonly headers: string[];
  readonly rows: (string | number | boolean | null)[][];
  readonly json: unknown;
}

function buildExpiryReport(snapshot: NetworkIntelligenceSnapshot): ReportPayload {
  return {
    headers: [
      'batchId',
      'lotNumber',
      'facilityId',
      'medicineId',
      'expiryDate',
      'daysToExpiry',
      'status',
      'unitsAtRisk',
      'estimatedLossUsd',
      'recommendedAction',
    ],
    rows: snapshot.expiryAssessments.map((e) => [
      e.batchId,
      e.lotNumber,
      e.facilityId,
      e.medicineId,
      e.expiryDate,
      e.daysToExpiry,
      e.status,
      e.unitsAtRisk,
      e.estimatedLossUsd,
      e.recommendedAction,
    ]),
    json: snapshot.expiryAssessments,
  };
}

function buildTransfersReport(dataset: SupplyChainDataset): ReportPayload {
  return {
    headers: [
      'id',
      'sourceFacilityId',
      'destinationFacilityId',
      'medicineId',
      'lotNumber',
      'quantity',
      'status',
      'transitHours',
      'simulatedTransportCostUsd',
    ],
    rows: dataset.transfers.map((t) => [
      t.id,
      t.sourceFacilityId,
      t.destinationFacilityId,
      t.medicineId,
      t.lotNumber,
      t.quantity,
      t.status,
      t.transitHours,
      t.simulatedTransportCostUsd,
    ]),
    json: dataset.transfers,
  };
}

function buildProcurementReport(snapshot: NetworkIntelligenceSnapshot): ReportPayload {
  return {
    headers: [
      'recommendationId',
      'facilityId',
      'medicineId',
      'inventoryPosition',
      'reorderPoint',
      'recommendedOrderQty',
      'estimatedCostUsd',
      'suggestedOrderDate',
      'urgency',
    ],
    rows: snapshot.procurementRecommendations.map((p) => [
      p.recommendationId,
      p.facilityId,
      p.medicineId,
      p.inventoryPosition,
      p.reorderPoint,
      p.recommendedOrderQty,
      p.estimatedCostUsd,
      p.suggestedOrderDate,
      p.urgency,
    ]),
    json: snapshot.procurementRecommendations,
  };
}

function buildAuditReport(dataset: SupplyChainDataset): ReportPayload {
  return {
    headers: ['id', 'timestamp', 'actorRole', 'action', 'entityType', 'entityId', 'summary', 'requestId'],
    rows: dataset.auditLogs.map((a) => [
      a.id,
      a.timestamp,
      a.actorRole,
      a.action,
      a.entityType,
      a.entityId,
      a.summary,
      a.requestId,
    ]),
    json: dataset.auditLogs,
  };
}

function buildStockoutReport(snapshot: NetworkIntelligenceSnapshot): ReportPayload {
  return {
    headers: [
      'facilityId',
      'medicineId',
      'usableOnHand',
      'forecastDailyDemand',
      'daysOfStockRemaining',
      'estimatedStockoutDate',
      'urgency',
      'expectedShortageUnits',
    ],
    rows: snapshot.forecasts.map((f) => [
      f.facilityId,
      f.medicineId,
      f.usableOnHand,
      f.forecastDailyDemand,
      f.daysOfStockRemaining,
      f.estimatedStockoutDate,
      f.urgency,
      f.expectedShortageUnits,
    ]),
    json: snapshot.forecasts,
  };
}

function buildReportPayload(
  type: z.infer<typeof REPORT_QUERY_SCHEMA>['type'],
  snapshot: NetworkIntelligenceSnapshot,
  dataset: SupplyChainDataset,
): ReportPayload {
  const builders: Readonly<Record<z.infer<typeof REPORT_QUERY_SCHEMA>['type'], () => ReportPayload>> = {
    expiry: () => buildExpiryReport(snapshot),
    transfers: () => buildTransfersReport(dataset),
    procurement: () => buildProcurementReport(snapshot),
    audit: () => buildAuditReport(dataset),
    stockout: () => buildStockoutReport(snapshot),
  };
  return builders[type]();
}

/** Creates GET /api/reports/export router. */
export function createReportsRouter(store: SupplyChainStore, intelligence: IntelligenceService): Router {
  const router = Router();
  router.get('/export', (req: Request, res: Response) => {
    const q = REPORT_QUERY_SCHEMA.parse(req.query);
    const snap = intelligence.getSnapshot(DEFAULT_HORIZON);
    const report = buildReportPayload(q.type, snap, store.getSnapshot());
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="medbeacon-${q.type}.${q.format}"`);
    if (q.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.send(buildCsvContent(report.headers, report.rows));
      return;
    }
    res.json({ referenceDate: snap.referenceDate, reportType: q.type, data: report.json });
  });
  return router;
}
