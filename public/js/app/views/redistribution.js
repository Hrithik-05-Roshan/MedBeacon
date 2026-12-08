// @ts-check
/**
 * Smart Redistribution Center controller (/app/redistribution).
 */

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
          note: `Staged from optimizer candidate (${c.lotNumber})`,
        });
        ctx.status.announce(
          `Proposed transfer of ${String(c.quantity)} units ${c.medicineId} (${c.sourceFacilityId} -> ${c.destinationFacilityId}).`,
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
 * Renders smart redistribution candidates and active workflow transitions.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export async function renderRedistributionRoute(ctx) {
  const { doc, api, state, viewEl, url } = ctx;
  const medParam = url.searchParams.get('medicine') ?? '';
  const data =
    /** @type {{ candidates: import('../../types.js').RedistributionCandidate[]; transfers: import('../../types.js').TransferRecord[] }} */ (
      await api.get(`/api/redistribution${medParam ? `?medicineId=${encodeURIComponent(medParam)}` : ''}`, ctx.signal)
    );
  const role = state.get().role;
  const handlers = buildRedistributionHandlers(ctx);

  clearNode(viewEl);
  viewEl.append(
    renderPageHeader(
      doc,
      'Smart Redistribution Center',
      'Constraint-checked donor matching, safety-stock protection, and atomic batch reservations',
    ),
    renderRedistributionContent(doc, {
      candidates: data.candidates,
      transfers: data.transfers,
      canPropose: role === 'network_coordinator' || role === 'facility_pharmacist',
      canApprove: role === 'network_coordinator',
      ...handlers,
    }),
  );
}
