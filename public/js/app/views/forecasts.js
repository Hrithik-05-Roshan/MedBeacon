// @ts-check
/**
 * Medicine Shortages & Forecast workspace controller (/app/forecasts).
 */

import { facilityLabel, formatMedicineQty, medicineLabel, medicineUnit } from '../../catalog.js';
import { clearNode, el } from '../../dom.js';
import { urgencyBadge } from '../../render/labels.js';
import { renderBadge } from '../../render/parts.js';
import { renderEmptyState, renderPageHeader, renderTableCard } from '../../render/views.js';
import { renderForecastInspector } from '../../render/workspaces.js';

const URGENCY_OPTS = ['', 'critical', 'high', 'moderate', 'low'];
const FACILITY_OPTS = ['', 'FAC-A', 'FAC-B', 'FAC-C', 'FAC-D', 'FAC-E', 'FAC-F'];

/**
 * @param {import('../../types.js').StockoutForecast} f
 * @returns {number}
 */
function requiredStockUnits(f) {
  return f.safetyStockUnits + Math.ceil(f.leadTimeDays * f.forecastDailyDemand);
}

/**
 * @param {string} val
 * @param {{ label: string; formatOption?: (v: string) => string }} cfg
 * @returns {string}
 */
function formatSelectLabel(val, cfg) {
  if (!val) {
    return `All (${cfg.label.toLowerCase()})`;
  }
  return cfg.formatOption ? cfg.formatOption(val) : val;
}

/**
 * @param {Document} doc
 * @param {{ id: string; label: string; options: string[]; formatOption?: (val: string) => string; active: string; onChange: (val: string) => void }} cfg
 * @returns {HTMLSelectElement}
 */
function buildSelectControl(doc, cfg) {
  const sel = /** @type {HTMLSelectElement} */ (
    el(doc, 'select', { className: 'field-control', attrs: { id: cfg.id, 'aria-label': cfg.label } })
  );
  for (const val of cfg.options) {
    const opt = el(doc, 'option', { text: formatSelectLabel(val, cfg), attrs: { value: val } });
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
 * @param {import('../../types.js').StockoutForecast} f
 * @param {(pairKey: string) => void} onSelect
 * @returns {(Node | string)[]}
 */
function buildForecastRow(doc, f, onSelect) {
  const reqUnits = requiredStockUnits(f);
  const inspectBtn = el(doc, 'button', {
    className: 'btn-light btn-sm',
    text: 'Inspect',
    attrs: { type: 'button', 'aria-label': `Inspect ${f.facilityId} ${f.medicineId}` },
  });
  inspectBtn.addEventListener('click', () => {
    onSelect(`${f.facilityId}::${f.medicineId}`);
  });
  const shortageText = f.expectedShortageUnits > 0 ? formatMedicineQty(f.expectedShortageUnits, f.medicineId) : 'None';
  const coverText =
    f.daysOfStockRemaining !== null
      ? `${String(f.daysOfStockRemaining)}d (${f.estimatedStockoutDate ?? ''})`
      : 'Safe (>90d)';
  return [
    el(doc, 'a', { text: facilityLabel(f.facilityId), attrs: { href: `/app/facilities/${f.facilityId}` } }),
    medicineLabel(f.medicineId),
    el(doc, 'span', { className: 'tabular', text: formatMedicineQty(f.usableOnHand, f.medicineId) }),
    el(doc, 'span', { className: 'tabular', text: formatMedicineQty(reqUnits, f.medicineId) }),
    el(doc, 'span', { className: 'tabular', text: `${String(f.forecastDailyDemand)} ${medicineUnit(f.medicineId)}/d` }),
    el(doc, 'span', { className: 'tabular', text: shortageText }),
    el(doc, 'span', { className: 'tabular', text: coverText }),
    renderBadge(doc, urgencyBadge(f.urgency)),
    inspectBtn,
  ];
}

/**
 * @param {Document} doc
 * @param {import('../../types.js').StockoutForecast[]} filtered
 * @param {(pairKey: string) => void} onSelect
 * @returns {HTMLElement}
 */
function buildForecastTable(doc, filtered, onSelect) {
  const rows = filtered.map((f) => buildForecastRow(doc, f, onSelect));
  return renderTableCard(
    doc,
    [
      { key: 'fac', label: 'Clinic / Facility' },
      { key: 'med', label: 'Medicine' },
      { key: 'usable', label: 'Available Stock' },
      { key: 'req', label: 'Required Stock' },
      { key: 'burn', label: 'Current Demand' },
      { key: 'short', label: 'Shortage' },
      { key: 'days', label: 'Runs Out' },
      { key: 'urg', label: 'Status' },
      { key: 'act', label: 'Details' },
    ],
    rows,
    { label: 'Medicine shortages and stock forecast table' },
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
    const hay =
      `${f.facilityId} ${facilityLabel(f.facilityId)} ${f.medicineId} ${medicineLabel(f.medicineId)}`.toLowerCase();
    return urgOk && facOk && (!filter.query || hay.includes(filter.query));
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
    label: 'clinics',
    options: FACILITY_OPTS,
    formatOption: facilityLabel,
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
      'Shortages & Stock Forecast',
      `Available vs. required stock, daily usage, and predicted run-out dates over the next ${String(res.horizonDays)} days`,
      [facSel, urgSel],
    ),
  );
  if (filtered.length === 0) {
    viewEl.appendChild(
      renderEmptyState(
        doc,
        'No matching medicines',
        'Adjust your clinic or urgency filters, or clear the search box.',
        'Show all medicines',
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
 * Renders stockout forecasts table and selected pair inspector.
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
