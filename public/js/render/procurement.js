// @ts-check
/**
 * Pure DOM builders for the Procurement Planner workspace.
 */

import { el } from '../dom.js';
import { lookup } from '../safe.js';
import { poBadge, urgencyBadge } from './labels.js';
import { renderBadge } from './parts.js';
import { renderTableCard } from './views.js';

/** @type {Record<string, string[]>} */
const PO_NEXT_MAP = {
  draft: ['submitted', 'cancelled'],
  submitted: ['confirmed', 'cancelled'],
  confirmed: ['received'],
};

/**
 * @typedef {{
 *   recs: import('../types.js').ProcurementRecommendation[];
 *   orders: import('../types.js').PurchaseOrder[];
 *   canManage: boolean;
 *   onCreatePo: (r: import('../types.js').ProcurementRecommendation) => void;
 *   onTransitionPo: (id: string, nextStatus: string) => void;
 * }} ProcurementRenderOpts
 */

/**
 * @param {Document} doc
 * @param {ProcurementRenderOpts} opts
 * @returns {HTMLElement}
 */
function buildRecommendationsTable(doc, opts) {
  const recRows = opts.recs.map((r) => {
    const btn = /** @type {HTMLButtonElement} */ (
      el(doc, 'button', {
        className: 'btn-dark btn-sm',
        text: 'Create Simulated PO',
        attrs: { type: 'button', 'aria-label': `Create Simulated PO for ${r.medicineId} at ${r.facilityId}` },
      })
    );
    btn.disabled = !opts.canManage;
    btn.addEventListener('click', () => {
      opts.onCreatePo(r);
    });
    return [
      `${r.facilityId} · ${r.medicineId}`,
      el(doc, 'span', { className: 'tabular', text: `${String(r.inventoryPosition)} / ROP ${String(r.reorderPoint)}` }),
      el(doc, 'span', {
        className: 'tabular',
        text: `${String(r.recommendedOrderQty)} ($${String(r.estimatedCostUsd)})`,
      }),
      r.suggestedOrderDate,
      renderBadge(doc, urgencyBadge(r.urgency)),
      r.redistributionEvaluation,
      btn,
    ];
  });
  return renderTableCard(
    doc,
    [
      { key: 'pair', label: 'Facility & Medicine' },
      { key: 'pos', label: 'Position vs ROP' },
      { key: 'qty', label: 'Recommended Order' },
      { key: 'when', label: 'Order Timing' },
      { key: 'urg', label: 'Urgency' },
      { key: 'why', label: 'Redistribution Check' },
      { key: 'act', label: 'Action' },
    ],
    recRows,
    { label: 'Deduplicated procurement recommendations' },
  );
}

/**
 * @param {Document} doc
 * @param {ProcurementRenderOpts} opts
 * @returns {HTMLElement}
 */
function buildOrdersTable(doc, opts) {
  const poRows = opts.orders.map((po) => {
    const acts = el(doc, 'div', { className: 'toolbar' });
    for (const next of lookup(PO_NEXT_MAP, po.status, [])) {
      const b = /** @type {HTMLButtonElement} */ (
        el(doc, 'button', {
          className: 'btn-light btn-sm',
          text: next,
          attrs: { type: 'button', 'aria-label': `${next} simulated PO ${po.id}` },
        })
      );
      b.disabled = !opts.canManage;
      b.addEventListener('click', () => {
        opts.onTransitionPo(po.id, next);
      });
      acts.appendChild(b);
    }
    return [
      po.id,
      `${po.facilityId} · ${po.medicineId}`,
      el(doc, 'span', { className: 'tabular', text: `${String(po.quantity)} ($${String(po.estimatedCostUsd)})` }),
      po.expectedArrivalDate,
      renderBadge(doc, poBadge(po.status)),
      acts,
    ];
  });
  return renderTableCard(
    doc,
    [
      { key: 'id', label: 'PO ID' },
      { key: 'pair', label: 'Destination & Medicine' },
      { key: 'qty', label: 'Quantity & Cost' },
      { key: 'arr', label: 'Expected Arrival' },
      { key: 'st', label: 'Status' },
      { key: 'act', label: 'Actions' },
    ],
    poRows,
    { label: 'Simulated purchase orders' },
  );
}

/**
 * Renders procurement recommendations and simulated purchase order tables.
 * @param {Document} doc
 * @param {ProcurementRenderOpts} opts
 * @returns {HTMLElement}
 */
export function renderProcurementContent(doc, opts) {
  const wrap = el(doc, 'div');
  wrap.appendChild(
    el(doc, 'div', {
      className: 'disclaimer-note',
      text: 'SIMULATED PROCUREMENT WORKFLOW — Orders generated here model lead-time replenishment only and never transmit to real external suppliers.',
    }),
  );
  wrap.appendChild(buildRecommendationsTable(doc, opts));
  wrap.appendChild(buildOrdersTable(doc, opts));
  return wrap;
}
