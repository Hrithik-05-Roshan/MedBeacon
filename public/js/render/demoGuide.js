// @ts-check
/**
 * Interactive 4-Scenario Demo Walkthrough backed dynamically by live computed dashboard data.
 */

import { facilityLabel, formatMedicineQty, medicineLabel } from '../catalog.js';
import { clearNode, el } from '../dom.js';
import { renderPanelCard } from './parts.js';

const SCENARIO_1 = 'shortage';
const SCENARIO_2 = 'donor';
const SCENARIO_3 = 'transfer';
const SCENARIO_4 = 'prevent';

/**
 * @typedef {{ id: string; step: string; title: string; headline: string; body: string; metrics: { label: string; value: string }[]; ctaLabel: string; ctaHref: string }} DemoScenario
 */

/**
 * @param {import('../types.js').StockoutForecast | undefined} topRisk
 * @param {import('../app/contextTypes.js').DashboardResponse} data
 * @returns {DemoScenario}
 */
function buildShortageScenario(topRisk, data) {
  if (!topRisk) {
    return {
      id: SCENARIO_1,
      step: 'Scenario 1',
      title: 'Medicine Shortage',
      headline: 'All tracked clinics currently hold safe buffer stock',
      body: 'Every clinic currently holds enough stock to cover supplier delivery windows.',
      metrics: [{ label: 'Critical Alerts', value: String(data.kpis.criticalStockoutAlerts) }],
      ctaLabel: 'Open Shortages & Forecast',
      ctaHref: '/app/forecasts?urgency=critical',
    };
  }
  const reqStock = topRisk.safetyStockUnits + Math.ceil(topRisk.leadTimeDays * topRisk.forecastDailyDemand);
  const daysLeft = String(topRisk.daysOfStockRemaining ?? 0);
  return {
    id: SCENARIO_1,
    step: 'Scenario 1',
    title: 'Medicine Shortage',
    headline: `${medicineLabel(topRisk.medicineId)} is running low at ${facilityLabel(topRisk.facilityId)}`,
    body: `Only ${formatMedicineQty(topRisk.usableOnHand, topRisk.medicineId)} available with daily demand of ${String(topRisk.forecastDailyDemand)}/day. Stock runs out in ${daysLeft} days before a ${String(topRisk.leadTimeDays)}-day order arrives.`,
    metrics: [
      { label: 'Available Stock', value: formatMedicineQty(topRisk.usableOnHand, topRisk.medicineId) },
      { label: 'Required Stock', value: formatMedicineQty(reqStock, topRisk.medicineId) },
      { label: 'Predicted Shortage', value: formatMedicineQty(topRisk.expectedShortageUnits, topRisk.medicineId) },
    ],
    ctaLabel: 'Open Shortages & Forecast',
    ctaHref: '/app/forecasts?urgency=critical',
  };
}

/**
 * @param {import('../types.js').RedistributionCandidate | undefined} topTransfer
 * @param {import('../app/contextTypes.js').DashboardResponse} data
 * @returns {DemoScenario}
 */
function buildDonorScenario(topTransfer, data) {
  if (!topTransfer) {
    return {
      id: SCENARIO_2,
      step: 'Scenario 2',
      title: 'Find Available Stock',
      headline: 'Check clinic inventory & expiring batches',
      body: 'Browse clinic inventories and upcoming batch expiry dates to identify spare stock.',
      metrics: [{ label: 'Expiring Units (30d)', value: `${String(data.kpis.unitsAtExpiryRisk30d)} units` }],
      ctaLabel: 'Inspect Clinics & Expiry',
      ctaHref: '/app/inventory',
    };
  }
  return {
    id: SCENARIO_2,
    step: 'Scenario 2',
    title: 'Find Available Stock',
    headline: `${facilityLabel(topTransfer.sourceFacilityId)} holds extra usable stock nearby`,
    body: `Located ${String(topTransfer.transitHours)}h away with ${formatMedicineQty(topTransfer.donorStockBeforeTransfer, topTransfer.medicineId)} on hand. Moving ${formatMedicineQty(topTransfer.quantity, topTransfer.medicineId)} prevents waste.`,
    metrics: [
      {
        label: 'Nearby Available',
        value: formatMedicineQty(topTransfer.donorStockBeforeTransfer, topTransfer.medicineId),
      },
      {
        label: 'Donor Safety Reserve',
        value: formatMedicineQty(topTransfer.donorRequiredReserve, topTransfer.medicineId),
      },
      {
        label: 'Expiry Waste Avoided',
        value: formatMedicineQty(topTransfer.wastageAvoidedUnits, topTransfer.medicineId),
      },
    ],
    ctaLabel: 'Inspect Clinics & Expiry',
    ctaHref: `/app/facilities/${topTransfer.sourceFacilityId}`,
  };
}

/**
 * @param {import('../types.js').StockoutForecast | undefined} topRisk
 * @param {import('../types.js').RedistributionCandidate | undefined} topTransfer
 * @param {import('../app/contextTypes.js').DashboardResponse} data
 * @returns {DemoScenario}
 */
function buildTransferScenario(topRisk, topTransfer, data) {
  if (!topTransfer) {
    return {
      id: SCENARIO_3,
      step: 'Scenario 3',
      title: 'Recommend a Transfer',
      headline: 'Review active clinic transfer workflows',
      body: 'Proposed and approved inter-clinic transfers appear here once shortages match nearby donors.',
      metrics: [{ label: 'Active Transfers', value: String(data.kpis.approvedOrInTransitTransfers) }],
      ctaLabel: 'Review Stock Transfers',
      ctaHref: '/app/redistribution',
    };
  }
  const remainingNeed = topRisk ? Math.max(0, topRisk.expectedShortageUnits - topTransfer.quantity) : 0;
  return {
    id: SCENARIO_3,
    step: 'Scenario 3',
    title: 'Recommend a Transfer',
    headline: `Send ${formatMedicineQty(topTransfer.quantity, topTransfer.medicineId)} from ${facilityLabel(topTransfer.sourceFacilityId)}`,
    body: `Adds ${String(topTransfer.recipientDaysGained)} extra coverage days while leaving ${formatMedicineQty(topTransfer.donorStockAfterTransfer, topTransfer.medicineId)} at the sending clinic.`,
    metrics: [
      { label: 'Suggested Transfer', value: formatMedicineQty(topTransfer.quantity, topTransfer.medicineId) },
      { label: 'Remaining Requirement', value: formatMedicineQty(remainingNeed, topTransfer.medicineId) },
      { label: 'Transit Time', value: `${String(topTransfer.transitHours)} hours` },
    ],
    ctaLabel: 'Review Stock Transfers',
    ctaHref: '/app/redistribution',
  };
}

/**
 * @param {import('../types.js').ProcurementRecommendation | undefined} topPo
 * @param {import('../app/contextTypes.js').DashboardResponse} data
 * @returns {DemoScenario}
 */
function buildPreventionScenario(topPo, data) {
  return {
    id: SCENARIO_4,
    step: 'Scenario 4',
    title: 'Prevent Future Shortages',
    headline: topPo
      ? `Order ${formatMedicineQty(topPo.recommendedOrderQty, topPo.medicineId)} early for ${facilityLabel(topPo.facilityId)}`
      : 'Test higher demand and supplier delays safely',
    body: topPo
      ? `No nearby clinic transfer resolves this gap in time. Ordering ${formatMedicineQty(topPo.recommendedOrderQty, topPo.medicineId)} by ${topPo.suggestedOrderDate} protects stock.`
      : 'Use the What-If Planner to stress-test sudden patient demand spikes or delayed shipments before they occur.',
    metrics: [
      { label: 'Planned Orders Needed', value: String(data.kpis.pendingProcurementRecommendations) },
      { label: 'Days Saved by Transfers', value: `${String(data.kpis.stockoutDaysAvoidedByApproved)} days` },
      { label: 'Shortage Warnings', value: String(data.kpis.criticalStockoutAlerts + data.kpis.highStockoutAlerts) },
    ],
    ctaLabel: 'Open What-If Planner',
    ctaHref: '/app/simulate',
  };
}

/**
 * @param {Document} doc
 * @param {DemoScenario} sc
 * @returns {HTMLElement}
 */
function renderScenarioBody(doc, sc) {
  const panel = el(doc, 'div', { className: 'demo-scenario-panel' });
  panel.append(el(doc, 'strong', { text: sc.headline }), el(doc, 'p', { className: 'kpi-meta', text: sc.body }));
  const dl = el(doc, 'dl', { className: 'metric-pair-row' });
  for (const m of sc.metrics) {
    const box = el(doc, 'div', { className: 'metric-chip-box' });
    box.append(el(doc, 'dt', { text: m.label }), el(doc, 'dd', { text: m.value }));
    dl.appendChild(box);
  }
  const cta = el(doc, 'a', { className: 'btn-dark btn-sm', text: sc.ctaLabel, attrs: { href: sc.ctaHref } });
  const row = el(doc, 'div', { className: 'toolbar' });
  row.appendChild(cta);
  panel.append(dl, row);
  return panel;
}

/**
 * @param {Document} doc
 * @param {DemoScenario} sc
 * @param {string} activeId
 * @param {(id: string) => void} onSelect
 * @returns {HTMLElement}
 */
function buildScenarioButton(doc, sc, activeId, onSelect) {
  const btn = el(doc, 'button', {
    className: 'demo-step-btn',
    attrs: { type: 'button', 'data-scenario': sc.id, 'aria-pressed': sc.id === activeId ? 'true' : 'false' },
  });
  btn.append(
    el(doc, 'span', { className: 'demo-step-kicker', text: sc.step }),
    el(doc, 'span', { className: 'demo-step-title', text: sc.title }),
  );
  btn.addEventListener('click', () => {
    onSelect(sc.id);
  });
  return btn;
}

/**
 * Renders the Interactive 4-Scenario Demo Explorer card backed by live snapshot values.
 * @param {Document} doc
 * @param {import('../app/contextTypes.js').DashboardResponse} data
 * @returns {HTMLElement}
 */
export function renderDemoGuideCard(doc, data) {
  const topRisk = data.criticalForecasts?.[0];
  const topTransfer = data.topRedistributions?.[0];
  const scenarios = [
    buildShortageScenario(topRisk, data),
    buildDonorScenario(topTransfer, data),
    buildTransferScenario(topRisk, topTransfer, data),
    buildPreventionScenario(data.topProcurements?.[0], data),
  ];
  let activeId = SCENARIO_1;
  const btns = el(doc, 'div', {
    className: 'demo-guide-grid',
    attrs: { role: 'group', 'aria-label': 'Interactive demo scenarios' },
  });
  const slot = el(doc, 'div', {
    attrs: { role: 'region', 'aria-live': 'polite', 'aria-label': 'Selected demo scenario' },
  });

  const paintActive = () => {
    for (const child of Array.from(btns.children)) {
      child.setAttribute('aria-pressed', child.getAttribute('data-scenario') === activeId ? 'true' : 'false');
    }
    clearNode(slot);
    const hit = scenarios.find((s) => s.id === activeId) ?? scenarios[0];
    if (hit) {
      slot.appendChild(renderScenarioBody(doc, hit));
    }
  };

  for (const sc of scenarios) {
    btns.appendChild(
      buildScenarioButton(doc, sc, activeId, (id) => {
        activeId = id;
        paintActive();
      }),
    );
  }

  paintActive();
  return renderPanelCard(doc, 'Interactive Demo Scenarios (Sample Hospital Network)', [
    el(doc, 'p', {
      className: 'kpi-meta',
      text: 'Demo data is active below so you can test shortage alerts, transfers, and predictions safely without real patient records.',
    }),
    btns,
    slot,
  ]);
}
