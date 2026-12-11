// @ts-check
/**
 * Pure DOM builders for Forecast details, Expiry schedules, and Stock Transfers.
 */

import { facilityLabel, formatMedicineQty, medicineLabel } from '../catalog.js';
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

/** @type {Record<string, string>} */
const TRANSFER_BTN_LABELS = {
  under_review: 'Review',
  approved: 'Approve',
  rejected: 'Reject',
  in_transit: 'Mark in transit',
  cancelled: 'Cancel',
  completed: 'Mark delivered',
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
  const summary =
    item.backtest.wape !== null
      ? `Prediction check across 14 recent periods shows ${percent(item.backtest.wape)} average error (${String(item.observedDaysCount)} logged days).`
      : `Calculated from ${String(item.observedDaysCount)} days of recent clinic usage.`;
  return renderPanelCard(doc, 'Why this prediction was triggered', [el(doc, 'p', { text: summary }), driversList]);
}

/**
 * Renders the 2-column Forecast Inspector for a selected clinic-medicine pair.
 * @param {Document} doc
 * @param {import('../types.js').StockoutForecast} item
 * @returns {HTMLElement}
 */
export function renderForecastInspector(doc, item) {
  const layout = el(doc, 'div', { className: 'card-layout' });
  const mainCol = el(doc, 'div');
  const reqStock = item.safetyStockUnits + Math.ceil(item.leadTimeDays * item.forecastDailyDemand);
  mainCol.appendChild(
    renderForecastTrajectoryChart(doc, {
      title: `Stock Outlook: ${facilityLabel(item.facilityId)} · ${medicineLabel(item.medicineId)}`,
      subtitle: `Available ${formatMedicineQty(item.usableOnHand, item.medicineId)} vs. required ${formatMedicineQty(reqStock, item.medicineId)}.`,
      forecast: item,
    }),
  );
  mainCol.appendChild(buildInspectorDrivers(doc, item));

  const actionLink = el(doc, 'a', {
    className: 'btn-dark btn-sm',
    text: 'Find Transfer Options',
    attrs: { href: `/app/redistribution?medicine=${encodeURIComponent(item.medicineId)}` },
  });
  const aside = renderProfileCard(doc, {
    badge: urgencyBadge(item.urgency),
    title: `${medicineLabel(item.medicineId)}`,
    subtitle: `${facilityLabel(item.facilityId)} · ${item.estimatedStockoutDate ? `Predicted empty: ${item.estimatedStockoutDate}` : 'Safe past 90 days'}`,
    stats: [
      { label: 'Available', value: formatMedicineQty(item.usableOnHand, item.medicineId) },
      { label: 'Required', value: formatMedicineQty(reqStock, item.medicineId) },
      {
        label: 'Shortage',
        value: item.expectedShortageUnits > 0 ? formatMedicineQty(item.expectedShortageUnits, item.medicineId) : '0',
      },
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
      `${facilityLabel(c.sourceFacilityId)} -> ${facilityLabel(c.destinationFacilityId)}`,
      `${medicineLabel(c.medicineId)} (${c.lotNumber})`,
      el(doc, 'span', { className: 'tabular', text: formatMedicineQty(c.quantity, c.medicineId) }),
      el(doc, 'span', { className: 'tabular', text: formatMedicineQty(c.donorStockAfterTransfer, c.medicineId) }),
      el(doc, 'span', {
        className: 'tabular',
        text: `${String(c.transitHours)}h · ${String(c.wastageAvoidedUnits)} saved`,
      }),
      btn,
    ];
  });
  return renderTableCard(
    doc,
    [
      { key: 'route', label: 'From -> To Clinic' },
      { key: 'lot', label: 'Medicine & Batch' },
      { key: 'qty', label: 'Suggested Transfer' },
      { key: 'left', label: 'Sender Keeps' },
      { key: 'waste', label: 'Transit & Expiry Saved' },
      { key: 'act', label: 'Action' },
    ],
    rows,
    { label: 'Recommended clinic stock transfers' },
  );
}

/**
 * @param {Document} doc
 * @param {import('../types.js').RedistributionShortageReport[]} reports
 * @returns {HTMLElement | null}
 */
function buildRemainingNeedTable(doc, reports) {
  const active = reports.filter((r) => r.recipientNeedUnits > 0);
  if (active.length === 0) {
    return null;
  }
  const rows = active.map((r) => [
    facilityLabel(r.destinationFacilityId),
    medicineLabel(r.medicineId),
    el(doc, 'span', { className: 'tabular', text: formatMedicineQty(r.recipientNeedUnits, r.medicineId) }),
    el(doc, 'span', { className: 'tabular', text: formatMedicineQty(r.resolvedUnits, r.medicineId) }),
    el(doc, 'span', {
      className: 'tabular',
      text: r.unresolvedUnits > 0 ? formatMedicineQty(r.unresolvedUnits, r.medicineId) : 'Fully covered',
    }),
  ]);
  return renderTableCard(
    doc,
    [
      { key: 'fac', label: 'Clinic Needing Stock' },
      { key: 'med', label: 'Medicine' },
      { key: 'need', label: 'Total Shortage' },
      { key: 'cov', label: 'Suggested Transfer' },
      { key: 'rem', label: 'Remaining Requirement' },
    ],
    rows,
    { label: 'Shortage coverage and remaining requirement summary' },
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
      const actionLabel = lookup(TRANSFER_BTN_LABELS, next, next.replace('_', ' '));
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
      `${facilityLabel(tr.sourceFacilityId)} -> ${facilityLabel(tr.destinationFacilityId)}`,
      `${medicineLabel(tr.medicineId)} (${tr.lotNumber})`,
      el(doc, 'span', { className: 'tabular', text: formatMedicineQty(tr.quantity, tr.medicineId) }),
      renderBadge(doc, transferBadge(tr.status)),
      acts,
    ];
  });
  return renderTableCard(
    doc,
    [
      { key: 'id', label: 'Transfer ID' },
      { key: 'path', label: 'Route' },
      { key: 'med', label: 'Medicine & Batch' },
      { key: 'qty', label: 'Quantity' },
      { key: 'status', label: 'Status' },
      { key: 'act', label: 'Actions' },
    ],
    rows,
    { label: 'Active and completed clinic transfers' },
  );
}

/**
 * Renders the Redistribution candidates, remaining requirement summary, and transfer workflows.
 * @param {Document} doc
 * @param {{ candidates: import('../types.js').RedistributionCandidate[]; shortageReports?: import('../types.js').RedistributionShortageReport[]; transfers: import('../types.js').TransferRecord[]; canPropose: boolean; canApprove: boolean; onPropose: (c: import('../types.js').RedistributionCandidate) => void; onTransition: (id: string, nextStatus: string) => void }} opts
 * @returns {HTMLElement}
 */
export function renderRedistributionContent(doc, opts) {
  const wrap = el(doc, 'div');
  wrap.appendChild(buildCandidatesTable(doc, opts.candidates, opts.canPropose, opts.onPropose));
  const summaryTable = buildRemainingNeedTable(doc, opts.shortageReports ?? []);
  if (summaryTable) {
    wrap.appendChild(summaryTable);
  }
  const first = opts.candidates[0];
  if (first) {
    const checks = el(doc, 'ul', { className: 'constraint-list' });
    for (const ch of first.constraints) {
      checks.appendChild(
        el(doc, 'li', {
          className: 'constraint-item',
          text: `${ch.passed ? 'OK' : 'Check'} · ${ch.constraint}: ${ch.detail}`,
        }),
      );
    }
    wrap.appendChild(
      renderPanelCard(
        doc,
        `Safety Checks Passed (${facilityLabel(first.sourceFacilityId)} -> ${facilityLabel(first.destinationFacilityId)})`,
        [checks],
      ),
    );
  }
  wrap.appendChild(buildTransfersTable(doc, opts.transfers, opts.canApprove, opts.onTransition));
  return wrap;
}

/**
 * Renders batch expiry schedule with plain-English exclusion labels.
 * @param {Document} doc
 * @param {import('../types.js').BatchExpiryAssessment[]} items
 * @returns {HTMLElement}
 */
export function renderExpiryTable(doc, items) {
  const rows = items.map((e) => [
    e.lotNumber,
    facilityLabel(e.facilityId),
    medicineLabel(e.medicineId),
    el(doc, 'span', { className: 'tabular', text: `${e.expiryDate} (${String(e.daysToExpiry)}d)` }),
    el(doc, 'span', { className: 'tabular', text: formatMedicineQty(e.quantityOnHand, e.medicineId) }),
    el(doc, 'span', {
      className: 'tabular',
      text: `${formatMedicineQty(e.unitsAtRisk, e.medicineId)} ($${String(e.estimatedLossUsd)})`,
    }),
    renderBadge(doc, expiryBadge(e.category)),
    e.recommendedAction.replace('_', ' '),
  ]);
  return renderTableCard(
    doc,
    [
      { key: 'lot', label: 'Batch #' },
      { key: 'fac', label: 'Clinic' },
      { key: 'med', label: 'Medicine' },
      { key: 'exp', label: 'Expires On' },
      { key: 'qty', label: 'Total Stock' },
      { key: 'risk', label: 'May Go Unused' },
      { key: 'cat', label: 'Status' },
      { key: 'act', label: 'Next Step' },
    ],
    rows,
    { label: 'Expiring medicine batches table' },
  );
}
