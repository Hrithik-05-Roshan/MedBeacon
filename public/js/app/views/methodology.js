// @ts-check
/**
 * Transparent Mathematical & Operational Methodology explainer view (/app/methodology).
 */

import { clearNode, el } from '../../dom.js';
import { renderPanelCard } from '../../render/parts.js';
import { renderPageHeader } from '../../render/views.js';

const METHODOLOGY_STEPS = [
  {
    title: '1. Observe & Normalize',
    text: 'Continuous UTC calendar alignment separating genuine zero-dispense days from missing logs and stock corrections.',
  },
  {
    title: '2. Predict & Backtest',
    text: 'Chronological rolling-origin validation selects WMA-14 or Damped Holt by lower WAPE with zero future leakage.',
  },
  {
    title: '3. FEFO & Constraints',
    text: 'Simulates daily FEFO lot burn and enforces 8 hard constraints across cold chain, safety locks, and shelf life.',
  },
  {
    title: '4. Deduplicate & Ground',
    text: 'Nets inbound POs and planned transfers before ordering; verifies every AI claim against computed server truth.',
  },
];

/**
 * Renders the Methodology & Verification Explainer page.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export function renderMethodologyRoute(ctx) {
  const { doc, viewEl } = ctx;
  clearNode(viewEl);
  const flow = el(doc, 'div', { className: 'flow-strip' });
  for (const s of METHODOLOGY_STEPS) {
    const box = el(doc, 'div', { className: 'flow-step' });
    box.append(el(doc, 'strong', { text: s.title }), el(doc, 'p', { className: 'kpi-meta', text: s.text }));
    flow.appendChild(box);
  }
  viewEl.append(
    renderPageHeader(
      doc,
      'How MedBeacon Intelligence Works',
      'Transparent forecasting equations, FEFO expiration cliffs, redistribution constraints, and AI grounding rules',
    ),
    flow,
    renderPanelCard(doc, '8 Hard Redistribution Constraints & Weighted Scoring', [
      el(doc, 'p', {
        text: 'Composite score weights: 35% expiry wastage avoided, 30% transit speed (<=72h scale), 20% donor buffer cushion above lead-time safety reserve, and 15% unit transport cost efficiency.',
      }),
      el(doc, 'p', {
        text: 'Expired, quarantined, and recalled batches are excluded from usable coverage, dispensing, and inter-facility transfer across all engines.',
      }),
    ]),
    renderPanelCard(doc, 'Simulation & Safety Boundaries', [
      el(doc, 'p', {
        text: 'MedBeacon operates strictly on synthetic healthcare supply-chain data. No real patient health information (PHI), clinical prescribing, physical transport dispatch, or live supplier procurement occurs.',
      }),
    ]),
  );
  return Promise.resolve();
}
