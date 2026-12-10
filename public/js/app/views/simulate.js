// @ts-check
/**
 * What-If Scenario Simulator controller (/app/simulate).
 */

import { clearNode, el } from '../../dom.js';
import { renderSimulationResults } from '../../render/advisorSim.js';
import { renderPanelCard } from '../../render/parts.js';
import { renderPageHeader } from '../../render/views.js';
import { errorMessage } from '../../safe.js';

const PCT_DIV = 100;
const SHOCK_NEG_20 = -20;
const SHOCK_25 = 25;
const SHOCK_50 = 50;
const SHOCK_OPTIONS = [0, SHOCK_25, SHOCK_50, SHOCK_NEG_20];
const DELAY_3 = 3;
const DELAY_7 = 7;
const DELAY_14 = 14;
const DELAY_OPTIONS = [0, DELAY_3, DELAY_7, DELAY_14];
const DEFAULT_MULT = 1.25;

/**
 * @param {Document} doc
 * @param {string} id
 * @param {string} labelText
 * @param {HTMLElement} control
 * @returns {HTMLElement}
 */
function wrapField(doc, id, labelText, control) {
  const grp = el(doc, 'div', { className: 'field-group' });
  const heading = id
    ? el(doc, 'label', { text: labelText, attrs: { for: id } })
    : el(doc, 'span', { className: 'field-caption', text: labelText });
  grp.append(heading, control);
  return grp;
}

/**
 * Builds scenario shock parameter controls.
 * @param {Document} doc
 * @param {(params: Record<string, unknown>) => void} onRun
 * @returns {HTMLElement}
 */
function buildSimulatorControls(doc, onRun) {
  const form = el(doc, 'form', { className: 'sim-form-grid', attrs: { novalidate: '' } });
  const shockSel = /** @type {HTMLSelectElement} */ (
    el(doc, 'select', { className: 'field-control', attrs: { id: 'sim-shock' } })
  );
  for (const pct of SHOCK_OPTIONS) {
    const label = pct === 0 ? 'Baseline (0%)' : `${pct > 0 ? '+' : ''}${String(pct)}% demand`;
    const opt = el(doc, 'option', { text: label, attrs: { value: String(pct) } });
    if (pct === SHOCK_25) {
      opt.setAttribute('selected', 'selected');
    }
    shockSel.appendChild(opt);
  }
  const delaySel = /** @type {HTMLSelectElement} */ (
    el(doc, 'select', { className: 'field-control', attrs: { id: 'sim-delay' } })
  );
  for (const d of DELAY_OPTIONS) {
    delaySel.appendChild(el(doc, 'option', { text: `+${String(d)}d supplier delay`, attrs: { value: String(d) } }));
  }
  const intSel = /** @type {HTMLSelectElement} */ (
    el(doc, 'select', { className: 'field-control', attrs: { id: 'sim-int' } })
  );
  intSel.append(
    el(doc, 'option', { text: 'Apply Recommended Redistributions & POs', attrs: { value: 'true' } }),
    el(doc, 'option', { text: 'Shock Only (No Interventions)', attrs: { value: 'false' } }),
  );
  const submitBtn = el(doc, 'button', {
    className: 'btn-dark btn-sm',
    text: 'Run Isolated Simulation',
    attrs: { type: 'submit' },
  });
  form.append(
    wrapField(doc, 'sim-shock', 'Demand Shock', shockSel),
    wrapField(doc, 'sim-delay', 'Lead-Time Disruption', delaySel),
    wrapField(doc, 'sim-int', 'Intervention Mode', intSel),
    wrapField(doc, '', 'Execute', submitBtn),
  );
  form.addEventListener('submit', (evt) => {
    evt.preventDefault();
    onRun({
      demandMultiplier: 1 + Number(shockSel.value) / PCT_DIV,
      supplierDelayDays: Number(delaySel.value),
      applyRecommendedInterventions: intSel.value === 'true',
    });
  });
  return renderPanelCard(doc, 'Scenario Stress Controls (Isolated Copy)', [form]);
}

/**
 * Renders the What-If Scenario Simulator route.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export async function renderSimulateRoute(ctx) {
  const { doc, api, state, viewEl, status } = ctx;
  const horizonDays = state.get().horizonDays;
  const fcRes = /** @type {import('../contextTypes.js').ForecastsResponse} */ (
    await api.get(`/api/forecasts?horizonDays=${String(horizonDays)}&facilityId=FAC-A&medicineId=MED-X`, ctx.signal)
  );
  const sampleForecast = fcRes.forecasts[0];

  clearNode(viewEl);
  viewEl.appendChild(
    renderPageHeader(
      doc,
      'What-If Scenario Simulator',
      'Compare baseline projections against demand surges, supplier delays, and staged transfers',
    ),
  );

  const outputSlot = el(doc, 'div', {
    attrs: { role: 'region', 'aria-live': 'polite', 'aria-label': 'Simulation results' },
  });
  /** @param {Record<string, unknown>} overrides */
  const runSim = async (overrides) => {
    try {
      const result = /** @type {import('../contextTypes.js').ScenarioSimulationResult} */ (
        await api.post('/api/simulate', { horizonDays, ...overrides })
      );
      clearNode(outputSlot);
      outputSlot.appendChild(renderSimulationResults(doc, result, sampleForecast));
    } catch (err) {
      status.showError(errorMessage(err, 'Simulation run failed.'));
    }
  };

  viewEl.append(
    buildSimulatorControls(doc, (params) => {
      void runSim(params);
    }),
    outputSlot,
  );
  await runSim({ demandMultiplier: DEFAULT_MULT, supplierDelayDays: 0, applyRecommendedInterventions: true });
}
