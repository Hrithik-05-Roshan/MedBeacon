// @ts-check
/**
 * Batch Expiry panel helper rendered inside Inventory & Expiry (/app/inventory & /app/expiry).
 */

import { clearNode, el } from '../../dom.js';
import { renderKpiGrid } from '../../render/views.js';
import { renderExpiryTable } from '../../render/workspaces.js';

const WIN_7 = 7;
const WIN_15 = 15;
const WIN_30 = 30;
const WIN_60 = 60;
const WIN_90 = 90;
const WINDOWS = [WIN_7, WIN_15, WIN_30, WIN_60, WIN_90];

/**
 * @param {Document} doc
 * @param {number} activeWin
 * @param {(next: number) => void} onChange
 * @returns {HTMLSelectElement}
 */
function buildWindowSelect(doc, activeWin, onChange) {
  const winSel = /** @type {HTMLSelectElement} */ (
    el(doc, 'select', { className: 'field-control', attrs: { id: 'exp-win', 'aria-label': 'Expiry lookahead days' } })
  );
  for (const w of WINDOWS) {
    const opt = el(doc, 'option', { text: `Next ${String(w)} days`, attrs: { value: String(w) } });
    if (w === activeWin) {
      opt.setAttribute('selected', 'selected');
    }
    winSel.appendChild(opt);
  }
  winSel.addEventListener('change', () => {
    onChange(Number(winSel.value));
  });
  return winSel;
}

/**
 * Renders the Expiring Stock KPI strip, lookahead window selector, and expiry table into container.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @param {HTMLElement} slot
 * @returns {Promise<void>}
 */
export async function renderExpiryTabContent(ctx, slot) {
  const { doc, api, state, url } = ctx;
  let windowDays = WIN_30;
  const facilityParam = url.searchParams.get('facility') ?? '';

  const loadAndPaint = async () => {
    const queryUrl = `/api/expiry?windowDays=${String(windowDays)}${facilityParam ? `&facilityId=${encodeURIComponent(facilityParam)}` : ''}`;
    const data = /** @type {import('../contextTypes.js').ExpiryResponse} */ (await api.get(queryUrl, ctx.signal));
    const search = state.get().searchQuery;
    const filtered = data.assessments.filter(
      (a) => !search || `${a.lotNumber} ${a.facilityId} ${a.medicineId} ${a.category}`.toLowerCase().includes(search),
    );
    const winSel = buildWindowSelect(doc, windowDays, (next) => {
      windowDays = next;
      void loadAndPaint();
    });
    const bar = el(doc, 'div', { className: 'toolbar' });
    bar.append(el(doc, 'label', { text: 'Show batches expiring within:', attrs: { for: 'exp-win' } }), winSel);
    clearNode(slot);
    slot.append(
      bar,
      renderKpiGrid(doc, [
        {
          label: 'Batches Flagged',
          value: String(data.summary.totalBatchesFlagged),
          meta: `Expiring in ${String(data.windowDays)} days or excluded`,
        },
        {
          label: 'Units At Risk of Waste',
          value: `${String(data.summary.usableUnitsAtRisk)} units`,
          meta: 'Unlikely to be dispensed before expiry',
        },
        {
          label: 'Value At Risk',
          value: `$${String(data.summary.estimatedLossUsd)}`,
          meta: 'Estimated cost if left unused',
        },
        {
          label: 'Excluded Non-Usable',
          value: `${String(data.summary.excludedUnits)} units`,
          meta: 'Expired or quarantined batches blocked',
        },
      ]),
      renderExpiryTable(doc, filtered),
    );
  };

  await loadAndPaint();
}
