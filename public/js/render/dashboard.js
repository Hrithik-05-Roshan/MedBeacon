// @ts-check
/**
 * Command Center dashboard pure DOM builder.
 */

import { el } from '../dom.js';
import { safeHttpUrl } from '../safe.js';
import { renderTimelineBarChart } from './charts.js';
import { urgencyBadge } from './labels.js';
import { renderBadge, renderPanelCard } from './parts.js';
import { renderKpiGrid, renderPageHeader, renderTableCard } from './views.js';

const HORIZON_14 = 14;
const HORIZON_30 = 30;
const HORIZON_60 = 60;
const HORIZON_90 = 90;
const HORIZONS = [HORIZON_14, HORIZON_30, HORIZON_60, HORIZON_90];

/**
 * @param {Document} doc
 * @param {import('../app/contextTypes.js').DashboardResponse['priorityActions']} actions
 * @returns {HTMLElement}
 */
function renderPriorityFeed(doc, actions) {
  const ul = el(doc, 'ul', { className: 'action-feed' });
  for (const act of actions) {
    const li = el(doc, 'li', { className: 'feed-item' });
    const left = el(doc, 'div');
    left.appendChild(renderBadge(doc, urgencyBadge(act.urgency)));
    left.appendChild(el(doc, 'div', { text: act.title }));
    left.appendChild(el(doc, 'div', { className: 'kpi-meta', text: `${act.subtitle} · ${act.impactSummary}` }));
    li.append(
      left,
      el(doc, 'a', {
        className: 'btn-light btn-sm',
        text: 'Inspect',
        attrs: { href: safeHttpUrl(act.routePath), 'aria-label': `Inspect ${act.title}` },
      }),
    );
    ul.appendChild(li);
  }
  return renderPanelCard(doc, 'Priority Decision Feed', [ul]);
}

/**
 * @param {Document} doc
 * @param {number} activeHorizon
 * @param {(days: number) => void} onHorizonChange
 * @returns {HTMLSelectElement}
 */
function buildHorizonSelect(doc, activeHorizon, onHorizonChange) {
  const sel = /** @type {HTMLSelectElement} */ (
    el(doc, 'select', {
      className: 'field-control',
      attrs: { id: 'dash-horizon', 'aria-label': 'Forecast horizon days' },
    })
  );
  for (const d of HORIZONS) {
    const opt = el(doc, 'option', { text: `${String(d)} days`, attrs: { value: String(d) } });
    if (d === activeHorizon) {
      opt.setAttribute('selected', 'selected');
    }
    sel.appendChild(opt);
  }
  sel.addEventListener('change', () => {
    onHorizonChange(Number(sel.value));
  });
  return sel;
}

/**
 * @param {Document} doc
 * @param {import('../app/contextTypes.js').DashboardResponse} data
 * @returns {HTMLElement}
 */
function buildFacilityMatrixCard(doc, data) {
  const facRows = data.facilityHealth.map((fh) => [
    el(doc, 'a', {
      text: `${fh.facility.code} · ${fh.facility.region}`,
      attrs: { href: `/app/facilities/${fh.facility.id}` },
    }),
    el(doc, 'span', { className: 'tabular', text: String(fh.criticalCount) }),
    el(doc, 'span', { className: 'tabular', text: String(fh.highCount) }),
    el(doc, 'span', { className: 'tabular', text: String(fh.totalUsableUnits) }),
    el(doc, 'span', { className: 'tabular', text: String(fh.expiringUnits30d) }),
  ]);
  return renderTableCard(
    doc,
    [
      { key: 'fac', label: 'Facility' },
      { key: 'crit', label: 'Critical' },
      { key: 'high', label: 'High' },
      { key: 'usable', label: 'Usable' },
      { key: 'exp', label: 'Expiry 30d' },
    ],
    facRows,
    { label: 'Facility health matrix' },
  );
}

/**
 * @param {Document} doc
 * @param {import('../app/contextTypes.js').DashboardResponse['kpis']} k
 * @returns {HTMLElement}
 */
function buildDashboardKpis(doc, k) {
  return renderKpiGrid(doc, [
    {
      label: 'Facilities Monitored',
      value: String(k.facilitiesMonitored),
      meta: `${String(k.medicinesTracked)} essential medicines`,
    },
    {
      label: 'Critical & High Risks',
      value: `${String(k.criticalStockoutAlerts)} / ${String(k.highStockoutAlerts)}`,
      meta: 'Inside lead-time or <=10d',
    },
    {
      label: 'Near-Expiry Risk (30d)',
      value: `${String(k.unitsAtExpiryRisk30d)} units`,
      meta: `$${String(k.estimatedExpiryLossUsd30d)} projected loss`,
    },
    {
      label: 'Transfer Opportunities',
      value: String(k.activeRedistributionOpportunities),
      meta: `${String(k.approvedOrInTransitTransfers)} active workflows`,
    },
    {
      label: 'Procurement Drafts',
      value: String(k.pendingProcurementRecommendations),
      meta: 'Deduplicated after transfers',
    },
    {
      label: 'Excluded Non-Usable',
      value: `${String(k.excludedExpiredOrQuarantinedUnits)} units`,
      meta: `${String(k.wastageUnitsAvoidedByApproved)} saved by approved`,
    },
  ]);
}

/**
 * Renders the complete Command Center dashboard view fragment.
 * @param {Document} doc
 * @param {import('../app/contextTypes.js').DashboardResponse} data
 * @param {{ onHorizonChange: (days: number) => void }} callbacks
 * @returns {DocumentFragment}
 */
export function renderDashboardView(doc, data, callbacks) {
  const frag = doc.createDocumentFragment();
  const horizonSelect = buildHorizonSelect(doc, data.horizonDays, callbacks.onHorizonChange);
  const simLink = el(doc, 'a', {
    className: 'btn-dark btn-sm',
    text: 'Run What-If Simulation',
    attrs: { href: '/app/simulate' },
  });
  frag.appendChild(
    renderPageHeader(
      doc,
      'Network Supply Command Center',
      `Live FEFO intelligence snapshot · Reference date ${data.referenceDate} · Store v${String(data.storeVersion)}`,
      [horizonSelect, simLink],
    ),
  );
  frag.appendChild(buildDashboardKpis(doc, data.kpis));

  const grid = el(doc, 'div', { className: 'two-col-grid' });
  const leftCol = el(doc, 'div');
  leftCol.append(
    renderTimelineBarChart(doc, '30-Day Network Risk & Expiry Timeline', data.timeline),
    renderPriorityFeed(doc, data.priorityActions),
  );
  const rightCol = el(doc, 'div');
  const k = data.kpis;
  rightCol.append(
    buildFacilityMatrixCard(doc, data),
    renderPanelCard(doc, 'Preventable Impact Summary', [
      el(doc, 'p', {
        text: `Approved/in-transit transfers protect ${String(k.stockoutDaysAvoidedByApproved)} facility-coverage days and prevent ${String(k.wastageUnitsAvoidedByApproved)} expiring units from going unused.`,
      }),
    ]),
  );
  grid.append(leftCol, rightCol);
  frag.appendChild(grid);
  return frag;
}
