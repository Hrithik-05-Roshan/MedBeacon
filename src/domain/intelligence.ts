/**
 * Aggregates forecasting, batch expiry, redistribution, and procurement engines
 * into a cohesive NetworkIntelligenceSnapshot.
 */

import { addDays } from './dates.js';
import { assessBatchExpiries } from './expiry.js';
import { forecastAllPairs } from './forecasting.js';
import { computeProcurementRecommendations } from './procurement.js';
import { computeRedistributionPlan } from './redistribution.js';
import type { HorizonDays } from './apiSchema.js';
import type {
  BatchExpiryAssessment,
  FacilityHealthSummary,
  NetworkIntelligenceSnapshot,
  NetworkKpis,
  NetworkTimelinePoint,
  PriorityActionItem,
  ProcurementRecommendation,
  RedistributionPlan,
  StockoutForecast,
} from './intelligenceTypes.js';
import type { HealthcareFacility, SupplyChainDataset, UrgencyTier } from './schema.js';

const EXPIRY_KPI_WINDOW_DAYS = 30;
const TIMELINE_DAYS = 30;
const PRECISION_TWO = 100;
const PRIORITY_LIMIT = 8;

const URGENCY_RANK: Readonly<Record<UrgencyTier, number>> = {
  critical: 0,
  high: 1,
  moderate: 2,
  low: 3,
};

function groupByFacility<T extends { readonly facilityId: string }>(items: readonly T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const item of items) {
    const list = grouped.get(item.facilityId);
    if (list) {
      list.push(item);
    } else {
      grouped.set(item.facilityId, [item]);
    }
  }
  return grouped;
}

function summarizeFacilityHealth(
  facility: HealthcareFacility,
  facForecasts: readonly StockoutForecast[],
  facExpiries: readonly BatchExpiryAssessment[],
): FacilityHealthSummary {
  return {
    facility,
    criticalCount: facForecasts.filter((f) => f.urgency === 'critical').length,
    highCount: facForecasts.filter((f) => f.urgency === 'high').length,
    moderateCount: facForecasts.filter((f) => f.urgency === 'moderate').length,
    healthyCount: facForecasts.filter((f) => f.urgency === 'low').length,
    totalUsableUnits: facExpiries.reduce((s, e) => s + e.availableQuantity, 0),
    expiringUnits30d: facExpiries
      .filter((e) => !e.excludedFromUsableStock && e.daysToExpiry <= EXPIRY_KPI_WINDOW_DAYS)
      .reduce((s, e) => s + e.unitsAtRisk, 0),
    excludedUnits: facExpiries.filter((e) => e.excludedFromUsableStock).reduce((s, e) => s + e.quantityOnHand, 0),
  };
}

function bucketExpiringByDay(expiries: readonly BatchExpiryAssessment[]): Map<number, number> {
  const expiringByDay = new Map<number, number>();
  for (const e of expiries) {
    if (!e.excludedFromUsableStock && e.daysToExpiry >= 1 && e.daysToExpiry <= TIMELINE_DAYS) {
      expiringByDay.set(e.daysToExpiry, (expiringByDay.get(e.daysToExpiry) ?? 0) + e.unitsAtRisk);
    }
  }
  return expiringByDay;
}

function bucketStockoutsByDay(forecasts: readonly StockoutForecast[]): number[] {
  const stockoutsByDay = new Array<number>(TIMELINE_DAYS + 1).fill(0);
  for (const f of forecasts) {
    if (f.daysOfStockRemaining !== null && f.daysOfStockRemaining <= TIMELINE_DAYS) {
      const startDay = Math.max(1, f.daysOfStockRemaining);
      stockoutsByDay[startDay] = Number(stockoutsByDay[startDay]) + 1;
    }
  }
  return stockoutsByDay;
}

function buildNetworkTimeline(
  referenceDate: string,
  forecasts: readonly StockoutForecast[],
  expiries: readonly BatchExpiryAssessment[],
): NetworkTimelinePoint[] {
  const expiringByDay = bucketExpiringByDay(expiries);
  const stockoutsByDay = bucketStockoutsByDay(forecasts);
  let cumulativeStockouts = 0;
  const points: NetworkTimelinePoint[] = [];
  for (let d = 1; d <= TIMELINE_DAYS; d += 1) {
    cumulativeStockouts += Number(stockoutsByDay[d]);
    points.push({
      date: addDays(referenceDate, d),
      dayOffset: d,
      projectedStockoutsCount: cumulativeStockouts,
      unitsExpiringOnDay: expiringByDay.get(d) ?? 0,
    });
  }
  return points;
}

type RankedAction = PriorityActionItem & { rank: number };

function collectTransferActions(
  plan: RedistributionPlan,
  forecastMap: ReadonlyMap<string, StockoutForecast>,
): RankedAction[] {
  return plan.candidates.map((cand) => {
    const urgency = forecastMap.get(`${cand.destinationFacilityId}::${cand.medicineId}`)?.urgency ?? 'high';
    return {
      id: cand.candidateId,
      kind: 'redistribution',
      urgency,
      title: `Transfer ${String(cand.quantity)} units ${cand.medicineId}: ${cand.sourceFacilityId} -> ${cand.destinationFacilityId}`,
      subtitle: `Donor lot ${cand.lotNumber} · ${String(cand.transitHours)}h transit`,
      impactSummary: `Adds +${String(cand.recipientDaysGained)}d coverage; saves ${String(cand.wastageAvoidedUnits)} expiring units`,
      routePath: `/app/redistribution?medicine=${encodeURIComponent(cand.medicineId)}`,
      rank: URGENCY_RANK[urgency],
    };
  });
}

function collectExpiryActions(expiries: readonly BatchExpiryAssessment[]): RankedAction[] {
  const flagged = expiries.filter(
    (exp) => !exp.excludedFromUsableStock && exp.unitsAtRisk > 0 && exp.daysToExpiry <= EXPIRY_KPI_WINDOW_DAYS,
  );
  return flagged.map((exp) => ({
    id: `EXP-${exp.batchId}`,
    kind: 'expiry',
    urgency: exp.category === 'critical_expiry' ? 'critical' : 'moderate',
    title: `FEFO Expiry Alert: ${exp.lotNumber} (${exp.facilityId} · ${exp.medicineId})`,
    subtitle: `Expires in ${String(exp.daysToExpiry)}d (${exp.expiryDate})`,
    impactSummary: `${String(exp.unitsAtRisk)} units at risk ($${String(exp.estimatedLossUsd)})`,
    routePath: `/app/expiry?facility=${encodeURIComponent(exp.facilityId)}`,
    rank: exp.category === 'critical_expiry' ? 0 : 2,
  }));
}

function buildPriorityActions(
  plan: RedistributionPlan,
  procurements: readonly ProcurementRecommendation[],
  expiries: readonly BatchExpiryAssessment[],
  forecastMap: ReadonlyMap<string, StockoutForecast>,
): PriorityActionItem[] {
  const procActions: RankedAction[] = procurements.map((rec) => ({
    id: rec.recommendationId,
    kind: 'procurement',
    urgency: rec.urgency,
    title: `Order ${String(rec.recommendedOrderQty)} units ${rec.medicineId} for ${rec.facilityId}`,
    subtitle: `${rec.suggestedOrderDate} · Lead time ${String(rec.leadTimeDays)}d`,
    impactSummary: rec.redistributionEvaluation,
    routePath: `/app/procurement?facility=${encodeURIComponent(rec.facilityId)}`,
    rank: URGENCY_RANK[rec.urgency],
  }));
  const combined = [...collectTransferActions(plan, forecastMap), ...procActions, ...collectExpiryActions(expiries)];
  return combined
    .sort((a, b) => a.rank - b.rank)
    .slice(0, PRIORITY_LIMIT)
    .map(({ rank: _rank, ...item }) => item);
}

function buildNetworkKpis(
  dataset: SupplyChainDataset,
  forecasts: readonly StockoutForecast[],
  expiries: readonly BatchExpiryAssessment[],
  plan: RedistributionPlan,
  procurements: readonly ProcurementRecommendation[],
): NetworkKpis {
  const atRisk30 = expiries.filter((e) => !e.excludedFromUsableStock && e.daysToExpiry <= EXPIRY_KPI_WINDOW_DAYS);
  const approvedOrTransit = dataset.transfers.filter((t) => t.status === 'approved' || t.status === 'in_transit');

  return {
    facilitiesMonitored: dataset.facilities.length,
    medicinesTracked: dataset.medicines.length,
    criticalStockoutAlerts: forecasts.filter((f) => f.urgency === 'critical').length,
    highStockoutAlerts: forecasts.filter((f) => f.urgency === 'high').length,
    unitsAtExpiryRisk30d: atRisk30.reduce((s, e) => s + e.unitsAtRisk, 0),
    estimatedExpiryLossUsd30d:
      Math.round(atRisk30.reduce((s, e) => s + e.estimatedLossUsd, 0) * PRECISION_TWO) / PRECISION_TWO,
    excludedExpiredOrQuarantinedUnits: expiries
      .filter((e) => e.excludedFromUsableStock)
      .reduce((s, e) => s + e.quantityOnHand, 0),
    activeRedistributionOpportunities: plan.candidates.length,
    approvedOrInTransitTransfers: approvedOrTransit.length,
    pendingProcurementRecommendations: procurements.length,
    stockoutDaysAvoidedByApproved:
      Math.round(approvedOrTransit.reduce((s, t) => s + t.recipientDaysGained, 0) * PRECISION_TWO) / PRECISION_TWO,
    wastageUnitsAvoidedByApproved: approvedOrTransit.reduce((s, t) => s + t.wastageAvoidedUnits, 0),
  };
}

/** Computes a complete intelligence snapshot for a dataset version and forecast horizon. */
export function buildNetworkIntelligenceSnapshot(
  dataset: SupplyChainDataset,
  horizonDays: HorizonDays,
  storeVersion: number,
): NetworkIntelligenceSnapshot {
  const forecasts = forecastAllPairs(dataset, horizonDays);
  const expiryAssessments = assessBatchExpiries(dataset, forecasts);
  const redistributionPlan = computeRedistributionPlan(dataset, forecasts, expiryAssessments);
  const procurementRecommendations = computeProcurementRecommendations(dataset, forecasts, redistributionPlan);
  const forecastMap = new Map(forecasts.map((f) => [`${f.facilityId}::${f.medicineId}`, f]));
  const forecastsByFac = groupByFacility(forecasts);
  const expiriesByFac = groupByFacility(expiryAssessments);

  return {
    referenceDate: dataset.referenceDate,
    horizonDays,
    storeVersion,
    kpis: buildNetworkKpis(dataset, forecasts, expiryAssessments, redistributionPlan, procurementRecommendations),
    facilityHealth: dataset.facilities.map((fac) =>
      summarizeFacilityHealth(fac, forecastsByFac.get(fac.id) ?? [], expiriesByFac.get(fac.id) ?? []),
    ),
    forecasts,
    expiryAssessments,
    redistributionPlan,
    procurementRecommendations,
    timeline: buildNetworkTimeline(dataset.referenceDate, forecasts, expiryAssessments),
    priorityActions: buildPriorityActions(
      redistributionPlan,
      procurementRecommendations,
      expiryAssessments,
      forecastMap,
    ),
    activeTransfers: dataset.transfers,
    activePurchaseOrders: dataset.purchaseOrders,
    medicines: dataset.medicines,
  };
}
