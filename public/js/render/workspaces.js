// @ts-check
/**
 * Pure DOM builders for Forecasts, Expiry Intelligence, and Redistribution inspectors.
 */

import { el } from '../dom.js';
import { lookup, percent } from '../safe.js';
import { renderForecastTrajectoryChart } from './charts.js';
import { expiryBadge, transferBadge, urgencyBadge } from './labels.js';
import { renderBadge, renderExplanationBlock, renderPanelCard, renderProfileCard } from './parts.js';
import { renderTableCard } from './views.js';

/** @type {Record<string, string[]>} */
const TRANSFER_NEXT_MAP = {
  proposed: ['under_review', 'approved', 'rejected'],
  under_review: ['approved', 'rejected'],
  approved: ['in_transit', 'cancelled'],
  in_transit: ['completed'],
};

/**
 * @param {Document} doc
 * @param {import('../types.js').StockoutForecast} item
 * @returns {HTMLElement}
 */
function buildInspectorDrivers(doc, item) {
  const driversList = el(doc, 'ul', { className: 'driver-list' });
  for (const driver of item.contributingFactors) {
    driversList.appendChild(el(doc, 'li', { className: 'driver-item', text: driver }));
  }
  const backtestText =
    item.backtest.mae !== null
      ? `Model: ${item.modelUsed} · Rolling 14d Backtest MAE ${String(item.backtest.mae)}, RMSE ${String(item.backtest.rmse)}, WAPE ${percent(item.backtest.wape)} (${String(item.backtest.residualCount)} residuals)`
      : `Model: ${item.modelUsed} · Calibration: ${item.calibrationMethod} (${String(item.observedDaysCount)} observed days)`;
  return renderPanelCard(doc, 'Contributing Drivers & Validation', [el(doc, 'p', { text: backtestText }), driversList]);
}

/**
 * Renders the 2-column Forecast Inspector for a selected facility-medicine pair.
 * @param {Document} doc
 * @param {import('../types.js').StockoutForecast} item
 * @returns {HTMLElement}
 */
export function renderForecastInspector(doc, item) {
  const layout = el(doc, 'div', { className: 'card-layout' });
  const mainCol = el(doc, 'div');
  mainCol.appendChild(
    renderForecastTrajectoryChart(doc, {
      title: `FEFO Trajectory: ${item.facilityId} · ${item.medicineId}`,
      subtitle: `Usable stock ${String(item.usableOnHand)} burning at ${String(item.forecastDailyDemand)}/day.`,
      forecast: item,
    }),
  );
  mainCol.appendChild(buildInspectorDrivers(doc, item));
  const probText = item.stockoutProbability !== null ? percent(item.stockoutProbability) : 'Withheld (<10 residuals)';
  const actionLink = el(doc, 'a', {
    className: 'btn-dark btn-sm',
    text: 'Check Redistribution Options',
    attrs: { href: `/app/redistribution?medicine=${encodeURIComponent(item.medicineId)}` },
  });
  const aside = renderProfileCard(doc, {
    badge: urgencyBadge(item.urgency),
    title: `${item.facilityId} · ${item.medicineId}`,
    subtitle: item.estimatedStockoutDate
      ? `Predicted stockout: ${item.estimatedStockoutDate}`
      : 'No stockout inside 90d horizon',
    stats: [
      {
        label: 'Days Left',
        value: item.daysOfStockRemaining !== null ? `${String(item.daysOfStockRemaining)}d` : '>90d',
      },
      { label: 'Daily Burn', value: `${String(item.forecastDailyDemand)}/d` },
      { label: 'Stockout Prob.', value: probText },
    ],
    actions: [actionLink],
    bodyNodes: [renderExplanationBlock(doc, item.explanation)],
  });
  layout.append(mainCol, aside);
  return layout;
}

/**
 * @param {Document} doc
 * @param {import('../types.js').RedistributionCandidate[]} candidates
 * @param {boolean} canPropose
 * @param {(c: import('../types.js').RedistributionCandidate) => void} onPropose
 * @returns {HTMLElement}
 */
function buildCandidatesTable(doc, candidates, canPropose, onPropose) {
  const rows = candidates.map((c) => {
    const btn = /** @type {HTMLButtonElement} */ (
      el(doc, 'button', {
        className: 'btn-dark btn-sm',
        text: 'Propose Transfer',
        attrs: {
          type: 'button',
          'aria-label': `Propose Transfer ${c.medicineId} from ${c.sourceFacilityId} to ${c.destinationFacilityId} lot ${c.lotNumber}`,
        },
      })
    );
    btn.disabled = !canPropose;
    btn.addEventListener('click', () => {
      onPropose(c);
    });
    return [
      `${c.sourceFacilityId} -> ${c.destinationFacilityId}`,
      `${c.medicineId} (${c.lotNumber})`,
      el(doc, 'span', { className: 'tabular', text: `${String(c.quantity)} units` }),
      el(doc, 'span', { className: 'tabular', text: `${String(c.transitHours)}h · Score ${String(c.score)}` }),
      el(doc, 'span', { className: 'tabular', text: `${String(c.wastageAvoidedUnits)} saved` }),
      btn,
    ];
  });
  return renderTableCard(
    doc,
    [
      { key: 'route', label: 'Route' },
      { key: 'lot', label: 'Medicine & Lot' },
      { key: 'qty', label: 'Qty' },
      { key: 'score', label: 'Transit & Score' },
      { key: 'waste', label: 'Expiry Saved' },
      { key: 'act', label: 'Action' },
    ],
    rows,
    { label: 'Constraint-verified redistribution candidates' },
  );
}

/**
 * @param {Document} doc
 * @param {import('../types.js').TransferRecord[]} transfers
 * @param {boolean} canApprove
 * @param {(id: string, nextStatus: string) => void} onTransition
 * @returns {HTMLElement}
 */
function buildTransfersTable(doc, transfers, canApprove, onTransition) {
  const rows = transfers.map((tr) => {
    const acts = el(doc, 'div', { className: 'toolbar' });
    for (const next of lookup(TRANSFER_NEXT_MAP, tr.status, [])) {
      const actionLabel = next.replace('_', ' ');
      const b = /** @type {HTMLButtonElement} */ (
        el(doc, 'button', {
          className: 'btn-light btn-sm',
          text: actionLabel,
          attrs: { type: 'button', 'aria-label': `${actionLabel} transfer ${tr.id}` },
        })
      );
      b.disabled = next === 'approved' && !canApprove;
      b.addEventListener('click', () => {
        onTransition(tr.id, next);
      });
      acts.appendChild(b);
    }
    return [
      tr.id,
      `${tr.sourceFacilityId} -> ${tr.destinationFacilityId} (${tr.medicineId})`,
      el(doc, 'span', { className: 'tabular', text: `${String(tr.quantity)} (${tr.lotNumber})` }),
      renderBadge(doc, transferBadge(tr.status)),
      acts,
    ];
  });
  return renderTableCard(
    doc,
    [
      { key: 'id', label: 'Transfer ID' },
      { key: 'path', label: 'Route & Medicine' },
      { key: 'qty', label: 'Quantity' },
      { key: 'status', label: 'Workflow State' },
      { key: 'act', label: 'Transitions' },
    ],
    rows,
    { label: 'Active transfer workflow records' },
  );
}

/**
 * Renders the Redistribution candidate / workflow inspector.
 * @param {Document} doc
 * @param {{ candidates: import('../types.js').RedistributionCandidate[]; transfers: import('../types.js').TransferRecord[]; canPropose: boolean; canApprove: boolean; onPropose: (c: import('../types.js').RedistributionCandidate) => void; onTransition: (id: string, nextStatus: string) => void }} opts
 * @returns {HTMLElement}
 */
export function renderRedistributionContent(doc, opts) {
  const wrap = el(doc, 'div');
  wrap.appendChild(buildCandidatesTable(doc, opts.candidates, opts.canPropose, opts.onPropose));
  const first = opts.candidates[0];
  if (first) {
    const checks = el(doc, 'ul', { className: 'constraint-list' });
    for (const ch of first.constraints) {
      checks.appendChild(
        el(doc, 'li', {
          className: 'constraint-item',
          text: `${ch.passed ? 'PASS' : 'WARN'} · ${ch.constraint}: ${ch.detail}`,
        }),
      );
    }
    wrap.appendChild(
      renderPanelCard(
        doc,
        `Top Candidate Constraint Verification (${first.sourceFacilityId} -> ${first.destinationFacilityId})`,
        [checks],
      ),
    );
  }
  wrap.appendChild(buildTransfersTable(doc, opts.transfers, opts.canApprove, opts.onTransition));
  return wrap;
}

/**
 * Renders batch expiry intelligence table with exclusion badges.
 * @param {Document} doc
 * @param {import('../types.js').BatchExpiryAssessment[]} items
 * @returns {HTMLElement}
 */
export function renderExpiryTable(doc, items) {
  const rows = items.map((e) => [
    e.lotNumber,
    `${e.facilityId} · ${e.medicineId}`,
    el(doc, 'span', { className: 'tabular', text: `${e.expiryDate} (${String(e.daysToExpiry)}d)` }),
    el(doc, 'span', { className: 'tabular', text: String(e.quantityOnHand) }),
    el(doc, 'span', { className: 'tabular', text: `${String(e.unitsAtRisk)} ($${String(e.estimatedLossUsd)})` }),
    renderBadge(doc, expiryBadge(e.category)),
    e.recommendedAction.replace('_', ' '),
  ]);
  return renderTableCard(
    doc,
    [
      { key: 'lot', label: 'Lot #' },
      { key: 'pair', label: 'Facility & Medicine' },
      { key: 'exp', label: 'Expiry Date' },
      { key: 'qty', label: 'On Hand' },
      { key: 'risk', label: 'Projected Excess' },
      { key: 'cat', label: 'Classification' },
      { key: 'act', label: 'Action' },
    ],
    rows,
    { label: 'Batch expiry intelligence schedule' },
  );
}
