// @ts-check
/**
 * Pure DOM builders for the AI Decision Center (/app/advisor) and What-If Simulator (/app/simulate).
 */

import { el } from '../dom.js';
import { safeHttpUrl } from '../safe.js';
import { renderForecastTrajectoryChart } from './charts.js';
import { renderBadge, renderPanelCard } from './parts.js';
import { renderKpiGrid, renderTableCard } from './views.js';

/**
 * Renders the grounded AI Advisor response card.
 * @param {Document} doc
 * @param {import('../app/contextTypes.js').AdvisorQueryResponse} resp
 * @returns {HTMLElement}
 */
export function renderAdvisorAnswer(doc, resp) {
  const modeSpec =
    resp.mode === 'gemini_verified'
      ? { label: 'Gemini-Assisted · Numerically Verified', tone: 'ok', icon: 'sparkle' }
      : { label: 'Deterministic Grounded Engine', tone: 'info', icon: 'shield' };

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
  return renderPanelCard(doc, 'Grounded Intelligence Answer', nodes);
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
      label: 'Critical/High Alerts Reduced',
      value: String(d.stockoutsPrevented),
      meta: `Baseline ${String(baseAlerts)} -> Sim ${String(simAlerts)}`,
    },
    {
      label: 'Shortage Units Reduced',
      value: String(d.shortageUnitsReduced),
      meta: `From ${String(result.baseline.totalShortageUnits)} to ${String(result.simulated.totalShortageUnits)}`,
    },
    {
      label: 'Expiry Wastage Avoided',
      value: `${String(d.expiryWastageUnitsAvoided)} units`,
      meta: `$${String(d.expiryLossUsdAvoided)} saved`,
    },
    {
      label: 'Net Procurement Delta',
      value: `$${String(d.procurementCostDeltaUsd)}`,
      meta: `Sim total $${String(result.simulated.totalProcurementCostUsd)}`,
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
    `${c.facilityId} · ${c.medicineId}`,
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
      text: `${String(c.baselineShortageUnits)} -> ${String(c.simulatedShortageUnits)}`,
    }),
    c.actionApplied,
  ]);
  return renderTableCard(
    doc,
    [
      { key: 'pair', label: 'Facility & Medicine' },
      { key: 'base', label: 'Baseline Days' },
      { key: 'sim', label: 'Simulated Days' },
      { key: 'short', label: 'Shortage Delta' },
      { key: 'act', label: 'Mode' },
    ],
    rows,
    { label: 'Baseline versus simulated scenario comparison' },
  );
}

/**
 * Renders the side-by-side Baseline vs Simulated comparison view.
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
        title: `Baseline vs Simulated Trajectory (${sampleForecast.facilityId} · ${sampleForecast.medicineId})`,
        subtitle: 'Compares unmitigated baseline FEFO burn against simulated shock/intervention trajectory.',
        forecast: sampleForecast,
        interventionTrajectory: result.simulated.samplePairTrajectory,
      }),
    );
  }
  wrap.appendChild(buildSimComparisonTable(doc, result));
  return wrap;
}
