// @ts-check
/**
 * Inventory, Facility Profiles (/app/facilities/:id), and simulated dispense controller (/app/inventory).
 */

import { clearNode, el } from '../../dom.js';
import { renderBadge } from '../../render/parts.js';
import { renderPageHeader, renderTableCard } from '../../render/views.js';
import { buildConsumeForm } from './inventoryForm.js';

/**
 * @param {Document} doc
 * @param {import('../../types.js').InventoryBatch['status']} status
 * @returns {HTMLElement}
 */
function renderBatchStatusBadge(doc, status) {
  return renderBadge(doc, {
    label: status,
    tone: status === 'usable' ? 'ok' : 'danger',
    icon: status === 'usable' ? 'check' : 'alert',
  });
}

/**
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @param {string} facilityId
 * @returns {Promise<void>}
 */
async function renderFacilityDetail(ctx, facilityId) {
  const { doc, api, viewEl } = ctx;
  const detail =
    /** @type {{ health: import('../../types.js').FacilityHealthEntry; batches: import('../../types.js').InventoryBatch[] }} */ (
      await api.get(`/api/facilities/${encodeURIComponent(facilityId)}`, ctx.signal)
    );
  const fac = detail.health.facility;
  viewEl.appendChild(
    renderPageHeader(
      doc,
      fac.name,
      `${fac.code} · ${fac.region} · Cold storage: ${fac.coldStorageEnabled ? 'Enabled' : 'Disabled'} (${String(fac.coldStorageCapacityUnits)} cap)`,
    ),
  );
  const batchRows = detail.batches.map((b) => [
    b.lotNumber,
    b.medicineId,
    el(doc, 'span', { className: 'tabular', text: `${String(b.quantityOnHand)} (res ${String(b.reservedQuantity)})` }),
    b.expiryDate,
    renderBatchStatusBadge(doc, b.status),
  ]);
  viewEl.appendChild(
    renderTableCard(
      doc,
      [
        { key: 'lot', label: 'Lot #' },
        { key: 'med', label: 'Medicine' },
        { key: 'qty', label: 'On Hand' },
        { key: 'exp', label: 'Expiry' },
        { key: 'st', label: 'Status' },
      ],
      batchRows,
      { label: 'Facility inventory batches' },
    ),
  );
}

/**
 * @param {Document} doc
 * @param {import('../../types.js').FacilityHealthEntry[]} facilities
 * @returns {HTMLElement}
 */
function buildFacDirectoryCard(doc, facilities) {
  const facRows = facilities.map((fh) => [
    el(doc, 'a', {
      text: `${fh.facility.code} · ${fh.facility.name}`,
      attrs: { href: `/app/facilities/${fh.facility.id}` },
    }),
    fh.facility.region,
    fh.facility.coldStorageEnabled ? '2–8°C Ready' : 'Ambient Only',
    el(doc, 'span', { className: 'tabular', text: String(fh.totalUsableUnits) }),
    el(doc, 'span', { className: 'tabular', text: String(fh.excludedUnits) }),
  ]);
  return renderTableCard(
    doc,
    [
      { key: 'f', label: 'Facility' },
      { key: 'r', label: 'Region' },
      { key: 'c', label: 'Cold Chain' },
      { key: 'u', label: 'Usable' },
      { key: 'x', label: 'Excluded' },
    ],
    facRows,
    { label: 'Healthcare facility directory' },
  );
}

/**
 * @param {Document} doc
 * @param {import('../../types.js').InventoryBatch[]} batches
 * @param {string} query
 * @returns {HTMLElement}
 */
function buildBatchLedgerCard(doc, batches, query) {
  const batchRows = batches
    .filter((b) => !query || `${b.lotNumber} ${b.facilityId} ${b.medicineId} ${b.status}`.toLowerCase().includes(query))
    .map((b) => [
      b.lotNumber,
      el(doc, 'a', { text: b.facilityId, attrs: { href: `/app/facilities/${b.facilityId}` } }),
      b.medicineId,
      el(doc, 'span', { className: 'tabular', text: String(b.quantityOnHand) }),
      el(doc, 'span', { className: 'tabular', text: String(b.reservedQuantity) }),
      b.expiryDate,
      renderBatchStatusBadge(doc, b.status),
    ]);
  return renderTableCard(
    doc,
    [
      { key: 'lot', label: 'Lot #' },
      { key: 'fac', label: 'Facility' },
      { key: 'med', label: 'Medicine' },
      { key: 'qty', label: 'On Hand' },
      { key: 'res', label: 'Reserved' },
      { key: 'exp', label: 'Expiry' },
      { key: 'st', label: 'Status' },
    ],
    batchRows,
    { label: 'Network batch inventory' },
  );
}

/**
 * @param {Document} doc
 * @param {import('../../types.js').FacilityHealthEntry[]} facilities
 * @param {import('../../types.js').InventoryBatch[]} batches
 * @param {string} query
 * @returns {{ facTable: HTMLElement; batchTable: HTMLElement }}
 */
function buildInventoryTables(doc, facilities, batches, query) {
  return {
    facTable: buildFacDirectoryCard(doc, facilities),
    batchTable: buildBatchLedgerCard(doc, batches, query),
  };
}

/**
 * Renders facility detail (/app/facilities/:id) or network inventory (/app/inventory).
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export async function renderInventoryRoute(ctx) {
  const { doc, api, state, viewEl, url } = ctx;
  const session = state.get();
  const facMatch = /^\/app\/facilities\/([^/]+)$/.exec(url.pathname);
  const canMutate = session.role === 'network_coordinator' || session.role === 'facility_pharmacist';

  clearNode(viewEl);
  if (facMatch?.[1]) {
    await renderFacilityDetail(ctx, facMatch[1]);
    return;
  }
  const [facRes, batchRes] = await Promise.all([
    api.get('/api/facilities', ctx.signal),
    api.get('/api/inventory/batches', ctx.signal),
  ]);
  const typedFac = /** @type {{ facilities: import('../../types.js').FacilityHealthEntry[] }} */ (facRes);
  const typedBatches = /** @type {{ batches: import('../../types.js').InventoryBatch[] }} */ (batchRes);
  const tables = buildInventoryTables(doc, typedFac.facilities, typedBatches.batches, session.searchQuery);
  viewEl.append(
    renderPageHeader(
      doc,
      'Inventory & Facilities',
      'Batch-level FEFO lots, reserved stock locks, and simulated dispensing',
    ),
    buildConsumeForm(ctx, canMutate),
    tables.facTable,
    tables.batchTable,
  );
}
