// @ts-check
/**
 * Stock Transfers controller (/app/redistribution).
 */

import { facilityLabel, formatMedicineQty, medicineLabel } from '../../catalog.js';
import { clearNode } from '../../dom.js';
import { renderPageHeader } from '../../render/views.js';
import { renderRedistributionContent } from '../../render/workspaces.js';
import { errorMessage } from '../../safe.js';

/**
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {{ onPropose: (c: import('../../types.js').RedistributionCandidate) => Promise<void>; onTransition: (id: string, nextStatus: string) => Promise<void> }}
 */
function buildRedistributionHandlers(ctx) {
  return {
    onPropose: async (c) => {
      try {
        await ctx.api.post('/api/redistribution/propose', {
          sourceFacilityId: c.sourceFacilityId,
          destinationFacilityId: c.destinationFacilityId,
          medicineId: c.medicineId,
          batchId: c.batchId,
          quantity: c.quantity,
          note: `Recommended transfer (${c.lotNumber})`,
        });
        ctx.status.announce(
          `Proposed transfer of ${formatMedicineQty(c.quantity, c.medicineId)} (${facilityLabel(c.sourceFacilityId)} -> ${facilityLabel(c.destinationFacilityId)}).`,
        );
        ctx.onReload();
      } catch (err) {
        ctx.status.showError(errorMessage(err, 'Unable to propose transfer.'));
      }
    },
    onTransition: async (id, nextStatus) => {
      try {
        await ctx.api.post(`/api/redistribution/${encodeURIComponent(id)}/transition`, { nextStatus });
        ctx.status.announce(`Transfer ${id} transitioned to ${nextStatus}.`);
        ctx.onReload();
      } catch (err) {
        ctx.status.showError(errorMessage(err, 'Transfer transition denied.'));
      }
    },
  };
}

/**
 * Renders recommended stock transfers, shortage coverage summary, and workflow controls.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export async function renderRedistributionRoute(ctx) {
  const { doc, api, state, viewEl, url } = ctx;
  const medParam = url.searchParams.get('medicine') ?? '';
  const data =
    /** @type {{ candidates: import('../../types.js').RedistributionCandidate[]; shortageReports: import('../../types.js').RedistributionShortageReport[]; transfers: import('../../types.js').TransferRecord[] }} */ (
      await api.get(`/api/redistribution${medParam ? `?medicineId=${encodeURIComponent(medParam)}` : ''}`, ctx.signal)
    );
  const role = state.get().role;
  const handlers = buildRedistributionHandlers(ctx);

  clearNode(viewEl);
  viewEl.append(
    renderPageHeader(
      doc,
      'Clinic Stock Transfers',
      'Move extra doses from nearby clinics to prevent shortages and expiry waste while keeping sender safety buffers intact',
    ),
    renderRedistributionContent(doc, {
      candidates: data.candidates,
      shortageReports: data.shortageReports,
      transfers: data.transfers,
      canPropose: role === 'network_coordinator' || role === 'facility_pharmacist',
      canApprove: role === 'network_coordinator',
      ...handlers,
    }),
  );
  if (medParam) {
    ctx.status.announce(`Showing transfer options for ${medicineLabel(medParam)}.`);
  }
}
