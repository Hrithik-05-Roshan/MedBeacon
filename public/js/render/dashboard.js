// @ts-check
/**
 * Executive Supply Overview DOM builder.
 */

import { facilityLabel } from '../catalog.js';
import { el } from '../dom.js';
import { safeHttpUrl } from '../safe.js';
import { renderTimelineBarChart } from './charts.js';
import { renderDemoGuideCard } from './demoGuide.js';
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
  return renderPanelCard(doc, 'Next Recommended Actions', [ul]);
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
      attrs: { id: 'dash-horizon', 'aria-label': 'Forecast window in days' },
    })
  );
  for (const d of HORIZONS) {
    const opt = el(doc, 'option', { text: `Next ${String(d)} days`, attrs: { value: String(d) } });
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
      text: facilityLabel(fh.facility.id),
      attrs: { href: `/app/facilities/${fh.facility.id}` },
    }),
    el(doc, 'span', { className: 'tabular', text: String(fh.criticalCount) }),
    el(doc, 'span', { className: 'tabular', text: String(fh.highCount) }),
    el(doc, 'span', { className: 'tabular', text: `${String(fh.totalUsableUnits)} units` }),
    el(doc, 'span', { className: 'tabular', text: `${String(fh.expiringUnits30d)} units` }),
  ]);
  return renderTableCard(
    doc,
    [
      { key: 'fac', label: 'Clinic / Facility' },
      { key: 'crit', label: 'Urgent' },
      { key: 'high', label: 'Low Stock' },
      { key: 'usable', label: 'Usable Stock' },
      { key: 'exp', label: 'Expiring (30d)' },
    ],
    facRows,
    { label: 'Clinic stock summary' },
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
      label: 'Clinics Monitored',
      value: String(k.facilitiesMonitored),
      meta: `Tracking ${String(k.medicinesTracked)} essential medicines`,
    },
    {
      label: 'Shortage Warnings',
      value: `${String(k.criticalStockoutAlerts + k.highStockoutAlerts)} items`,
      meta: `${String(k.criticalStockoutAlerts)} urgent · ${String(k.highStockoutAlerts)} high priority`,
    },
    {
      label: 'Expiring Stock Risk (30d)',
      value: `${String(k.unitsAtExpiryRisk30d)} units`,
      meta: `$${String(k.estimatedExpiryLossUsd30d)} potential waste value`,
    },
    {
      label: 'Recommended Actions',
      value: String(k.activeRedistributionOpportunities + k.pendingProcurementRecommendations),
      meta: `${String(k.activeRedistributionOpportunities)} transfers · ${String(k.pendingProcurementRecommendations)} orders`,
    },
  ]);
}

/**
 * Renders the Supply Overview dashboard view fragment.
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
    text: 'Open What-If Planner',
    attrs: { href: '/app/simulate' },
  });
  frag.appendChild(
    renderPageHeader(
      doc,
      'Supply Overview',
      `Monitor stock shortages, expiring batches, and recommended clinic transfers (Sample data · ${data.referenceDate})`,
      [horizonSelect, simLink],
    ),
  );
  frag.appendChild(buildDashboardKpis(doc, data.kpis));
  frag.appendChild(renderDemoGuideCard(doc, data));

  const grid = el(doc, 'div', { className: 'two-col-grid' });
  const leftCol = el(doc, 'div');
  leftCol.append(
    renderTimelineBarChart(doc, '30-Day Shortage & Expiry Outlook', data.timeline),
    renderPriorityFeed(doc, data.priorityActions),
  );
  const rightCol = el(doc, 'div');
  const k = data.kpis;
  rightCol.append(
    buildFacilityMatrixCard(doc, data),
    renderPanelCard(doc, 'Impact of Approved Transfers', [
      el(doc, 'p', {
        text: `Approved or in-transit transfers add ${String(k.stockoutDaysAvoidedByApproved)} days of medicine coverage and keep ${String(k.wastageUnitsAvoidedByApproved)} expiring units from going to waste.`,
      }),
      el(doc, 'p', {
        className: 'kpi-meta',
        text: `${String(k.excludedExpiredOrQuarantinedUnits)} expired or quarantined units are excluded from usable supply.`,
      }),
    ]),
  );
  grid.append(leftCol, rightCol);
  frag.appendChild(grid);
  return frag;
}
