// @ts-check
/**
 * Batch Expiry Intelligence workspace controller (/app/expiry).
 */

import { clearNode, el } from '../../dom.js';
import { renderKpiGrid, renderPageHeader } from '../../render/views.js';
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
    el(doc, 'select', { className: 'field-control', attrs: { id: 'exp-win', 'aria-label': 'Expiry lookahead window' } })
  );
  for (const w of WINDOWS) {
    const opt = el(doc, 'option', { text: `${String(w)}-day window`, attrs: { value: String(w) } });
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
 * @param {Document} doc
 * @param {HTMLElement} viewEl
 * @param {import('../contextTypes.js').ExpiryResponse} data
 * @param {HTMLSelectElement} winSel
 * @param {string} search
 * @returns {void}
 */
function paintExpiryView(doc, viewEl, data, winSel, search) {
  const filtered = data.assessments.filter(
    (a) => !search || `${a.lotNumber} ${a.facilityId} ${a.medicineId} ${a.category}`.toLowerCase().includes(search),
  );
  clearNode(viewEl);
  viewEl.append(
    renderPageHeader(
      doc,
      'Batch Expiry Intelligence',
      'FEFO local absorption projection and strict exclusion of expired/quarantined batches',
      [winSel],
    ),
    renderKpiGrid(doc, [
      {
        label: 'Flagged Lots',
        value: String(data.summary.totalBatchesFlagged),
        meta: `Within ${String(data.windowDays)}d or non-usable`,
      },
      {
        label: 'Usable Units At Risk',
        value: String(data.summary.usableUnitsAtRisk),
        meta: 'Projected unconsumed before expiry',
      },
      {
        label: 'Avoidable Value Loss',
        value: `$${String(data.summary.estimatedLossUsd)}`,
        meta: 'Estimated unit cost exposure',
      },
      {
        label: 'Excluded Non-Usable',
        value: String(data.summary.excludedUnits),
        meta: 'Expired/quarantined excluded from supply',
      },
    ]),
    renderExpiryTable(doc, filtered),
  );
}

/**
 * Renders batch expiry intelligence workspace.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export async function renderExpiryRoute(ctx) {
  const { doc, api, state, viewEl, url } = ctx;
  let windowDays = WIN_30;
  const facilityParam = url.searchParams.get('facility') ?? '';

  const loadAndPaint = async () => {
    const queryUrl = `/api/expiry?windowDays=${String(windowDays)}${facilityParam ? `&facilityId=${encodeURIComponent(facilityParam)}` : ''}`;
    const data = /** @type {import('../contextTypes.js').ExpiryResponse} */ (await api.get(queryUrl, ctx.signal));
    const winSel = buildWindowSelect(doc, windowDays, (next) => {
      windowDays = next;
      void loadAndPaint();
    });
    paintExpiryView(doc, viewEl, data, winSel, state.get().searchQuery);
  };

  await loadAndPaint();
}
