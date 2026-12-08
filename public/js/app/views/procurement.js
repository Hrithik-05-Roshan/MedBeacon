// @ts-check
/**
 * Procurement Planner controller (/app/procurement).
 */

import { clearNode } from '../../dom.js';
import { renderPageHeader } from '../../render/views.js';
import { renderProcurementContent } from '../../render/procurement.js';
import { errorMessage } from '../../safe.js';

/**
 * Renders deduplicated procurement recommendations and simulated purchase orders.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export async function renderProcurementRoute(ctx) {
  const { doc, api, state, status, viewEl, onReload } = ctx;
  const data =
    /** @type {{ recommendations: import('../../types.js').ProcurementRecommendation[]; purchaseOrders: import('../../types.js').PurchaseOrder[] }} */ (
      await api.get('/api/procurement', ctx.signal)
    );
  const role = state.get().role;
  const canManage = role === 'network_coordinator' || role === 'procurement_officer';

  clearNode(viewEl);
  viewEl.appendChild(
    renderPageHeader(
      doc,
      'Intelligent Procurement Planner',
      'Reorder-point analysis netted against confirmed POs and planned redistribution offers',
    ),
  );

  viewEl.appendChild(
    renderProcurementContent(doc, {
      recs: data.recommendations,
      orders: data.purchaseOrders,
      canManage,
      onCreatePo: async (rec) => {
        try {
          await api.post('/api/procurement/order', {
            facilityId: rec.facilityId,
            medicineId: rec.medicineId,
            supplierId: rec.supplierId,
            quantity: rec.recommendedOrderQty,
            status: 'draft',
            reason: rec.reason,
          });
          status.announce(`Created simulated PO draft for ${String(rec.recommendedOrderQty)} units ${rec.medicineId}.`);
          onReload();
        } catch (err) {
          status.showError(errorMessage(err, 'Unable to create PO.'));
        }
      },
      onTransitionPo: async (id, nextStatus) => {
        try {
          await api.post(`/api/procurement/${encodeURIComponent(id)}/transition`, { nextStatus });
          status.announce(`Simulated PO ${id} moved to ${nextStatus}.`);
          onReload();
        } catch (err) {
          status.showError(errorMessage(err, 'Unable to transition PO.'));
        }
      },
    }),
  );
}
