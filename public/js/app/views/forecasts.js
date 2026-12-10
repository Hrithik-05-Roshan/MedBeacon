// @ts-check
/**
 * Predictive Stockout Intelligence workspace controller (/app/forecasts).
 */

import { clearNode, el } from '../../dom.js';
import { urgencyBadge } from '../../render/labels.js';
import { renderBadge } from '../../render/parts.js';
import { renderEmptyState, renderPageHeader, renderTableCard } from '../../render/views.js';
import { renderForecastInspector } from '../../render/workspaces.js';

const URGENCY_OPTS = ['', 'critical', 'high', 'moderate', 'low'];
const FACILITY_OPTS = ['', 'FAC-A', 'FAC-B', 'FAC-C', 'FAC-D', 'FAC-E', 'FAC-F'];

/**
 * @param {Document} doc
 * @param {{ id: string; label: string; options: string[]; active: string; onChange: (val: string) => void }} cfg
 * @returns {HTMLSelectElement}
 */
function buildSelectControl(doc, cfg) {
  const sel = /** @type {HTMLSelectElement} */ (
    el(doc, 'select', { className: 'field-control', attrs: { id: cfg.id, 'aria-label': cfg.label } })
  );
  for (const val of cfg.options) {
    const opt = el(doc, 'option', { text: val || `All (${cfg.label.toLowerCase()})`, attrs: { value: val } });
    if (val === cfg.active) {
      opt.setAttribute('selected', 'selected');
    }
    sel.appendChild(opt);
  }
  sel.addEventListener('change', () => {
    cfg.onChange(sel.value);
  });
  return sel;
}

/**
 * @param {Document} doc
 * @param {import('../../types.js').StockoutForecast[]} filtered
 * @param {(pairKey: string) => void} onSelect
 * @returns {HTMLElement}
 */
function buildForecastTable(doc, filtered, onSelect) {
  const rows = filtered.map((f) => {
    const inspectBtn = el(doc, 'button', {
      className: 'btn-light btn-sm',
      text: 'Inspect',
      attrs: { type: 'button', 'aria-label': `Inspect ${f.facilityId} ${f.medicineId}` },
    });
    inspectBtn.addEventListener('click', () => {
      onSelect(`${f.facilityId}::${f.medicineId}`);
    });
    return [
      el(doc, 'a', { text: f.facilityId, attrs: { href: `/app/facilities/${f.facilityId}` } }),
      f.medicineId,
      el(doc, 'span', { className: 'tabular', text: String(f.usableOnHand) }),
      el(doc, 'span', { className: 'tabular', text: `${String(f.forecastDailyDemand)}/d` }),
      el(doc, 'span', {
        className: 'tabular',
        text: f.daysOfStockRemaining !== null ? `${String(f.daysOfStockRemaining)}d` : '>90d',
      }),
      f.estimatedStockoutDate ?? 'Safe (>90d)',
      renderBadge(doc, urgencyBadge(f.urgency)),
      inspectBtn,
    ];
  });
  return renderTableCard(
    doc,
    [
      { key: 'fac', label: 'Facility' },
      { key: 'med', label: 'Medicine' },
      { key: 'usable', label: 'Usable' },
      { key: 'burn', label: 'Daily Demand' },
      { key: 'days', label: 'Days Left' },
      { key: 'date', label: 'Stockout Date' },
      { key: 'urg', label: 'Risk Tier' },
      { key: 'act', label: 'Inspector' },
    ],
    rows,
    { label: 'Predictive stockout forecast table' },
  );
}

/**
 * @param {import('../../types.js').StockoutForecast[]} items
 * @param {{ urgency: string; facility: string; query: string }} filter
 * @returns {import('../../types.js').StockoutForecast[]}
 */
function filterForecasts(items, filter) {
  return items.filter((f) => {
    const urgOk = !filter.urgency || f.urgency === filter.urgency;
    const facOk = !filter.facility || f.facilityId === filter.facility;
    const qOk = !filter.query || `${f.facilityId} ${f.medicineId} ${f.modelUsed}`.toLowerCase().includes(filter.query);
    return urgOk && facOk && qOk;
  });
}

/**
 * @param {Document} doc
 * @param {{ filterUrgency: string; filterFacility: string; onFilterChange: (patch: { urgency?: string; facility?: string; pair?: string }) => void }} ui
 * @returns {[HTMLElement, HTMLElement]}
 */
function buildForecastFilterSelects(doc, ui) {
  const urgSel = buildSelectControl(doc, {
    id: 'fc-urg',
    label: 'urgency',
    options: URGENCY_OPTS,
    active: ui.filterUrgency,
    onChange: (urgency) => {
      ui.onFilterChange({ urgency });
    },
  });
  const facSel = buildSelectControl(doc, {
    id: 'fc-fac',
    label: 'facilities',
    options: FACILITY_OPTS,
    active: ui.filterFacility,
    onChange: (facility) => {
      ui.onFilterChange({ facility });
    },
  });
  return [facSel, urgSel];
}

/**
 * @param {Document} doc
 * @param {HTMLElement} viewEl
 * @param {import('../contextTypes.js').ForecastsResponse} res
 * @param {{ filterUrgency: string; filterFacility: string; selectedPair: string; searchQuery: string; onFilterChange: (patch: { urgency?: string; facility?: string; pair?: string }) => void }} ui
 * @returns {void}
 */
function paintForecastsView(doc, viewEl, res, ui) {
  clearNode(viewEl);
  const filtered = filterForecasts(res.forecasts, {
    urgency: ui.filterUrgency,
    facility: ui.filterFacility,
    query: ui.searchQuery,
  });
  const [facSel, urgSel] = buildForecastFilterSelects(doc, ui);
  viewEl.appendChild(
    renderPageHeader(
      doc,
      'Predictive Stockout Forecasts',
      `FEFO depletion and rolling-origin backtest over ${String(res.horizonDays)}-day horizon`,
      [facSel, urgSel],
    ),
  );
  if (filtered.length === 0) {
    viewEl.appendChild(
      renderEmptyState(
        doc,
        'No matching forecasts',
        'Adjust filters or clear your search query.',
        'Show all',
        '/app/forecasts',
      ),
    );
    return;
  }
  const active = filtered.find((f) => `${f.facilityId}::${f.medicineId}` === ui.selectedPair) ?? filtered[0];
  viewEl.appendChild(
    buildForecastTable(doc, filtered, (pair) => {
      ui.onFilterChange({ pair });
    }),
  );
  if (active) {
    viewEl.appendChild(renderForecastInspector(doc, active));
  }
}

/**
 * @param {URL} url
 * @returns {{ urgency: string; facility: string; pair: string }}
 */
function initialForecastFilters(url) {
  return {
    urgency: url.searchParams.get('urgency') ?? '',
    facility: url.searchParams.get('facility') ?? '',
    pair: '',
  };
}

/**
 * Renders stockout forecasts table and selected pair FEFO inspector.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export async function renderForecastsRoute(ctx) {
  const { doc, api, state, viewEl, url } = ctx;
  const res = /** @type {import('../contextTypes.js').ForecastsResponse} */ (
    await api.get(`/api/forecasts?horizonDays=${String(state.get().horizonDays)}`, ctx.signal)
  );
  const filters = initialForecastFilters(url);

  const paint = () => {
    paintForecastsView(doc, viewEl, res, {
      filterUrgency: filters.urgency,
      filterFacility: filters.facility,
      selectedPair: filters.pair,
      searchQuery: state.get().searchQuery,
      onFilterChange: (patch) => {
        Object.assign(filters, patch);
        paint();
      },
    });
  };
  paint();
}
