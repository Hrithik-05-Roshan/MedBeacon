// @ts-check
/**
 * Pure DOM builders for Supplier Purchase Orders (/app/procurement).
 */

import { facilityLabel, formatMedicineQty, medicineLabel } from '../catalog.js';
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

/** @type {Record<string, string>} */
const PO_BTN_LABELS = {
  submitted: 'Submit order',
  cancelled: 'Cancel',
  confirmed: 'Confirm arrival',
  received: 'Mark received',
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
        text: 'Create Order Draft',
        attrs: { type: 'button', 'aria-label': `Create Order Draft for ${r.medicineId} at ${r.facilityId}` },
      })
    );
    btn.disabled = !opts.canManage;
    btn.addEventListener('click', () => {
      opts.onCreatePo(r);
    });
    return [
      `${facilityLabel(r.facilityId)} · ${medicineLabel(r.medicineId)}`,
      el(doc, 'span', {
        className: 'tabular',
        text: `${formatMedicineQty(r.inventoryPosition, r.medicineId)} / ${formatMedicineQty(r.reorderPoint, r.medicineId)} target`,
      }),
      el(doc, 'span', {
        className: 'tabular',
        text:
          r.coveredByRedistributionUnits > 0 ? formatMedicineQty(r.coveredByRedistributionUnits, r.medicineId) : '0',
      }),
      el(doc, 'span', {
        className: 'tabular',
        text: `${formatMedicineQty(r.recommendedOrderQty, r.medicineId)} ($${String(r.estimatedCostUsd)})`,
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
      { key: 'pair', label: 'Clinic & Medicine' },
      { key: 'pos', label: 'Available vs Target' },
      { key: 'tr', label: 'Covered by Transfers' },
      { key: 'qty', label: 'Suggested Order' },
      { key: 'when', label: 'Order By' },
      { key: 'urg', label: 'Priority' },
      { key: 'why', label: 'Transfer Check' },
      { key: 'act', label: 'Action' },
    ],
    recRows,
    { label: 'Recommended supplier orders' },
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
      const actionLabel = lookup(PO_BTN_LABELS, next, next);
      const b = /** @type {HTMLButtonElement} */ (
        el(doc, 'button', {
          className: 'btn-light btn-sm',
          text: actionLabel,
          attrs: { type: 'button', 'aria-label': `${actionLabel} demo order ${po.id}` },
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
      `${facilityLabel(po.facilityId)} · ${medicineLabel(po.medicineId)}`,
      el(doc, 'span', {
        className: 'tabular',
        text: `${formatMedicineQty(po.quantity, po.medicineId)} ($${String(po.estimatedCostUsd)})`,
      }),
      po.expectedArrivalDate,
      renderBadge(doc, poBadge(po.status)),
      acts,
    ];
  });
  return renderTableCard(
    doc,
    [
      { key: 'id', label: 'Order ID' },
      { key: 'pair', label: 'Clinic & Medicine' },
      { key: 'qty', label: 'Quantity & Cost' },
      { key: 'arr', label: 'Expected Delivery' },
      { key: 'st', label: 'Status' },
      { key: 'act', label: 'Actions' },
    ],
    poRows,
    { label: 'Demo supplier purchase orders' },
  );
}

/**
 * Renders recommended supplier orders and demo purchase order lifecycle tables.
 * @param {Document} doc
 * @param {ProcurementRenderOpts} opts
 * @returns {HTMLElement}
 */
export function renderProcurementContent(doc, opts) {
  const wrap = el(doc, 'div');
  wrap.appendChild(
    el(doc, 'div', {
      className: 'disclaimer-note',
      text: 'Demo Order Workflow — Draft orders created here help estimate supplier needs and never place real vendor orders.',
    }),
  );
  wrap.appendChild(buildRecommendationsTable(doc, opts));
  wrap.appendChild(buildOrdersTable(doc, opts));
  return wrap;
}
