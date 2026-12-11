// @ts-check
/**
 * Supplier Purchase Orders controller (/app/procurement).
 */

import { formatMedicineQty, medicineLabel } from '../../catalog.js';
import { clearNode } from '../../dom.js';
import { renderProcurementContent } from '../../render/procurement.js';
import { renderPageHeader } from '../../render/views.js';
import { errorMessage } from '../../safe.js';

/**
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {{ onCreatePo: (rec: import('../../types.js').ProcurementRecommendation) => Promise<void>; onTransitionPo: (id: string, nextStatus: string) => Promise<void> }}
 */
function buildProcurementHandlers(ctx) {
  const { api, status, onReload } = ctx;
  return {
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
        status.announce(
          `Created demo order draft for ${formatMedicineQty(rec.recommendedOrderQty, rec.medicineId)} (${medicineLabel(rec.medicineId)}).`,
        );
        onReload();
      } catch (err) {
        status.showError(errorMessage(err, 'Unable to create order draft.'));
      }
    },
    onTransitionPo: async (id, nextStatus) => {
      try {
        await api.post(`/api/procurement/${encodeURIComponent(id)}/transition`, { nextStatus });
        status.announce(`Demo order ${id} moved to ${nextStatus}.`);
        onReload();
      } catch (err) {
        status.showError(errorMessage(err, 'Unable to update order status.'));
      }
    },
  };
}

/**
 * Renders recommended supplier orders and simulated purchase order workflows.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export async function renderProcurementRoute(ctx) {
  const { doc, api, state, viewEl } = ctx;
  const data =
    /** @type {{ recommendations: import('../../types.js').ProcurementRecommendation[]; purchaseOrders: import('../../types.js').PurchaseOrder[] }} */ (
      await api.get('/api/procurement', ctx.signal)
    );
  const role = state.get().role;
  const canManage = role === 'network_coordinator' || role === 'procurement_officer';

  clearNode(viewEl);
  viewEl.append(
    renderPageHeader(
      doc,
      'Supplier Purchase Orders',
      'Suggested restock orders after accounting for pending deliveries and planned clinic transfers',
    ),
    renderProcurementContent(doc, {
      recs: data.recommendations,
      orders: data.purchaseOrders,
      canManage,
      ...buildProcurementHandlers(ctx),
    }),
  );
}
