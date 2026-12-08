// @ts-check
/**
 * Command Center dashboard controller (/app).
 */

import { clearNode } from '../../dom.js';
import { renderDashboardView } from '../../render/dashboard.js';

/**
 * Renders the Command Center dashboard route.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export async function renderDashboardRoute(ctx) {
  const { doc, viewEl, api, state, onReload } = ctx;
  const session = state.get();
  const data = /** @type {import('../contextTypes.js').DashboardResponse} */ (
    await api.get(`/api/dashboard?horizonDays=${String(session.horizonDays)}`, ctx.signal)
  );
  clearNode(viewEl);
  viewEl.appendChild(
    renderDashboardView(doc, data, {
      onHorizonChange: (days) => {
        ctx.els.qsHorizon.value = String(days);
        state.update({ horizonDays: days });
        onReload();
      },
    }),
  );
  ctx.updateAlertChip(data.kpis.criticalStockoutAlerts, data.kpis.highStockoutAlerts);
}
