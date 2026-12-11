// @ts-check
/**
 * Pure DOM builders for Ask a Question (/app/advisor) and What-If Planner (/app/simulate).
 */

import { facilityLabel, medicineLabel } from '../catalog.js';
import { el } from '../dom.js';
import { safeHttpUrl } from '../safe.js';
import { renderForecastTrajectoryChart } from './charts.js';
import { renderBadge, renderPanelCard } from './parts.js';
import { renderKpiGrid, renderTableCard } from './views.js';

/**
 * Renders the grounded Q&A answer card.
 * @param {Document} doc
 * @param {import('../app/contextTypes.js').AdvisorQueryResponse} resp
 * @returns {HTMLElement}
 */
export function renderAdvisorAnswer(doc, resp) {
  const modeSpec =
    resp.mode === 'gemini_verified'
      ? { label: 'AI Assisted · Verified Against Stock Data', tone: 'ok', icon: 'sparkle' }
      : { label: 'Calculated From Current Stock Data', tone: 'info', icon: 'shield' };

  const nodes = [renderBadge(doc, modeSpec), el(doc, 'p', { text: resp.answerSummary })];

  if (resp.notice) {
    nodes.push(el(doc, 'div', { className: 'disclaimer-note', text: resp.notice }));
  }
  if (resp.citedMetrics.length > 0) {
    const metricsRow = el(doc, 'div', { className: 'toolbar' });
    for (const m of resp.citedMetrics) {
      metricsRow.appendChild(el(doc, 'span', { className: 'badge tone-neutral', text: `${m.label}: ${m.value}` }));
    }
    nodes.push(metricsRow);
  }

  const findingsUl = el(doc, 'ul', { className: 'driver-list' });
  for (const f of resp.keyFindings) {
    findingsUl.appendChild(el(doc, 'li', { className: 'driver-item', text: f }));
  }
  nodes.push(findingsUl);

  if (resp.recommendedActions.length > 0) {
    const acts = el(doc, 'div', { className: 'toolbar' });
    for (const a of resp.recommendedActions) {
      acts.appendChild(
        el(doc, 'a', { className: 'btn-dark btn-sm', text: a.title, attrs: { href: safeHttpUrl(a.routePath) } }),
      );
    }
    nodes.push(acts);
  }
  return renderPanelCard(doc, 'Answer & Next Steps', nodes);
}

/**
 * @param {Document} doc
 * @param {import('../app/contextTypes.js').ScenarioSimulationResult} result
 * @returns {HTMLElement}
 */
function buildSimKpiGrid(doc, result) {
  const d = result.deltas;
  const baseAlerts = result.baseline.criticalAlerts + result.baseline.highAlerts;
  const simAlerts = result.simulated.criticalAlerts + result.simulated.highAlerts;
  return renderKpiGrid(doc, [
    {
      label: 'Shortage Warnings Reduced',
      value: String(d.stockoutsPrevented),
      meta: `Before: ${String(baseAlerts)} warnings -> After: ${String(simAlerts)}`,
    },
    {
      label: 'Total Shortage Reduced',
      value: `${String(d.shortageUnitsReduced)} units`,
      meta: `From ${String(result.baseline.totalShortageUnits)} to ${String(result.simulated.totalShortageUnits)} units`,
    },
    {
      label: 'Expiry Waste Avoided',
      value: `${String(d.expiryWastageUnitsAvoided)} units`,
      meta: `$${String(d.expiryLossUsdAvoided)} saved`,
    },
    {
      label: 'Order Spend Difference',
      value: `$${String(d.procurementCostDeltaUsd)}`,
      meta: `Planned total $${String(result.simulated.totalProcurementCostUsd)}`,
    },
  ]);
}

/**
 * @param {Document} doc
 * @param {import('../app/contextTypes.js').ScenarioSimulationResult} result
 * @returns {HTMLElement}
 */
function buildSimComparisonTable(doc, result) {
  const rows = result.facilityMedicineComparisons.map((c) => [
    `${facilityLabel(c.facilityId)} · ${medicineLabel(c.medicineId)}`,
    el(doc, 'span', {
      className: 'tabular',
      text: c.baselineDaysRemaining !== null ? `${String(c.baselineDaysRemaining)}d` : '>90d',
    }),
    el(doc, 'span', {
      className: 'tabular',
      text: c.simulatedDaysRemaining !== null ? `${String(c.simulatedDaysRemaining)}d` : '>90d',
    }),
    el(doc, 'span', {
      className: 'tabular',
      text: `${String(c.baselineShortageUnits)} -> ${String(c.simulatedShortageUnits)} units`,
    }),
    c.actionApplied,
  ]);
  return renderTableCard(
    doc,
    [
      { key: 'pair', label: 'Clinic & Medicine' },
      { key: 'base', label: 'Current Days Left' },
      { key: 'sim', label: 'After Test Days Left' },
      { key: 'short', label: 'Shortage Change' },
      { key: 'act', label: 'Response Applied' },
    ],
    rows,
    { label: 'Before and after scenario comparison table' },
  );
}

/**
 * Renders the side-by-side What-If comparison view.
 * @param {Document} doc
 * @param {import('../app/contextTypes.js').ScenarioSimulationResult} result
 * @param {import('../types.js').StockoutForecast | undefined} sampleForecast
 * @returns {HTMLElement}
 */
export function renderSimulationResults(doc, result, sampleForecast) {
  const wrap = el(doc, 'div');
  wrap.appendChild(el(doc, 'div', { className: 'disclaimer-note', text: result.disclaimer }));
  wrap.appendChild(buildSimKpiGrid(doc, result));
  if (sampleForecast) {
    wrap.appendChild(
      renderForecastTrajectoryChart(doc, {
        title: `Stock Projection: ${facilityLabel(sampleForecast.facilityId)} · ${medicineLabel(sampleForecast.medicineId)}`,
        subtitle: 'Compares normal usage vs. tested demand shock and recommended actions.',
        forecast: sampleForecast,
        interventionTrajectory: result.simulated.samplePairTrajectory,
      }),
    );
  }
  wrap.appendChild(buildSimComparisonTable(doc, result));
  return wrap;
}
