// @ts-check
/**
 * Consolidated Inventory, Expiring Stock, Clinic Profiles (/app/facilities/:id), and Dispense Log.
 */

import { facilityLabel, formatMedicineQty, medicineLabel } from '../../catalog.js';
import { clearNode, el } from '../../dom.js';
import { renderBadge } from '../../render/parts.js';
import { renderPageHeader, renderTableCard } from '../../render/views.js';
import { renderExpiryTabContent } from './expiry.js';
import { buildConsumeForm } from './inventoryForm.js';

/**
 * @param {Document} doc
 * @param {import('../../types.js').InventoryBatch['status']} status
 * @returns {HTMLElement}
 */
function renderBatchStatusBadge(doc, status) {
  return renderBadge(doc, {
    label: status === 'usable' ? 'Usable' : status,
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
      `${fac.region} · Cold storage: ${fac.coldStorageEnabled ? 'Available' : 'Ambient only'} (${String(fac.coldStorageCapacityUnits)} unit capacity)`,
    ),
  );
  const batchRows = detail.batches.map((b) => [
    b.lotNumber,
    medicineLabel(b.medicineId),
    el(doc, 'span', {
      className: 'tabular',
      text: `${formatMedicineQty(b.quantityOnHand, b.medicineId)} (${String(b.reservedQuantity)} reserved)`,
    }),
    b.expiryDate,
    renderBatchStatusBadge(doc, b.status),
  ]);
  viewEl.appendChild(
    renderTableCard(
      doc,
      [
        { key: 'lot', label: 'Batch #' },
        { key: 'med', label: 'Medicine' },
        { key: 'qty', label: 'Stock On Hand' },
        { key: 'exp', label: 'Expiry Date' },
        { key: 'st', label: 'Status' },
      ],
      batchRows,
      { label: 'Clinic inventory batches' },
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
      text: facilityLabel(fh.facility.id),
      attrs: { href: `/app/facilities/${fh.facility.id}` },
    }),
    fh.facility.region,
    fh.facility.coldStorageEnabled ? '2–8°C Cold Chain Ready' : 'Room Temp Only',
    el(doc, 'span', { className: 'tabular', text: `${String(fh.totalUsableUnits)} units` }),
    el(doc, 'span', { className: 'tabular', text: `${String(fh.expiringUnits30d)} units` }),
    el(doc, 'span', { className: 'tabular', text: `${String(fh.excludedUnits)} units` }),
  ]);
  return renderTableCard(
    doc,
    [
      { key: 'f', label: 'Clinic / Facility' },
      { key: 'r', label: 'Region' },
      { key: 'c', label: 'Storage' },
      { key: 'u', label: 'Available Stock' },
      { key: 'exp', label: 'Expiring (30d)' },
      { key: 'x', label: 'Excluded Stock' },
    ],
    facRows,
    { label: 'Clinic stock directory' },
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
    .filter((b) => {
      const hay =
        `${b.lotNumber} ${b.facilityId} ${facilityLabel(b.facilityId)} ${b.medicineId} ${medicineLabel(b.medicineId)} ${b.status}`.toLowerCase();
      return !query || hay.includes(query);
    })
    .map((b) => [
      b.lotNumber,
      el(doc, 'a', { text: facilityLabel(b.facilityId), attrs: { href: `/app/facilities/${b.facilityId}` } }),
      medicineLabel(b.medicineId),
      el(doc, 'span', { className: 'tabular', text: formatMedicineQty(b.quantityOnHand, b.medicineId) }),
      el(doc, 'span', { className: 'tabular', text: formatMedicineQty(b.reservedQuantity, b.medicineId) }),
      b.expiryDate,
      renderBatchStatusBadge(doc, b.status),
    ]);
  return renderTableCard(
    doc,
    [
      { key: 'lot', label: 'Batch #' },
      { key: 'fac', label: 'Clinic' },
      { key: 'med', label: 'Medicine' },
      { key: 'qty', label: 'Available' },
      { key: 'res', label: 'Reserved' },
      { key: 'exp', label: 'Expiry Date' },
      { key: 'st', label: 'Status' },
    ],
    batchRows,
    { label: 'Medicine batch inventory' },
  );
}

/**
 * @param {Document} doc
 * @param {'stock' | 'expiry'} activeTab
 * @param {(tab: 'stock' | 'expiry') => void} onTabSelect
 * @returns {HTMLElement}
 */
function buildInventoryTabs(doc, activeTab, onTabSelect) {
  const bar = el(doc, 'div', { className: 'tab-bar', attrs: { role: 'tablist', 'aria-label': 'Inventory sections' } });
  const tabs = [
    { id: /** @type {const} */ ('stock'), label: 'Stock & Batches' },
    { id: /** @type {const} */ ('expiry'), label: 'Expiring Soon' },
  ];
  for (const t of tabs) {
    const btn = el(doc, 'button', {
      className: 'tab-btn',
      text: t.label,
      attrs: {
        type: 'button',
        role: 'tab',
        'aria-selected': activeTab === t.id ? 'true' : 'false',
      },
    });
    btn.addEventListener('click', () => {
      onTabSelect(t.id);
    });
    bar.appendChild(btn);
  }
  return bar;
}

/**
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @param {HTMLElement} slot
 * @param {boolean} canMutate
 * @returns {Promise<void>}
 */
async function renderStockTab(ctx, slot, canMutate) {
  const { doc, api, state } = ctx;
  const [facRes, batchRes] = await Promise.all([
    api.get('/api/facilities', ctx.signal),
    api.get('/api/inventory/batches', ctx.signal),
  ]);
  const typedFac = /** @type {{ facilities: import('../../types.js').FacilityHealthEntry[] }} */ (facRes);
  const typedBatches = /** @type {{ batches: import('../../types.js').InventoryBatch[] }} */ (batchRes);
  clearNode(slot);
  slot.append(
    buildConsumeForm(ctx, canMutate),
    buildFacDirectoryCard(doc, typedFac.facilities),
    buildBatchLedgerCard(doc, typedBatches.batches, state.get().searchQuery),
  );
}

/**
 * Renders facility detail (/app/facilities/:id) or consolidated Inventory & Expiry view.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export async function renderInventoryRoute(ctx) {
  const { doc, state, viewEl, url } = ctx;
  const session = state.get();
  const facMatch = /^\/app\/facilities\/([^/]+)$/.exec(url.pathname);
  const canMutate = session.role === 'network_coordinator' || session.role === 'facility_pharmacist';

  clearNode(viewEl);
  if (facMatch?.[1]) {
    await renderFacilityDetail(ctx, facMatch[1]);
    return;
  }

  let activeTab = url.pathname === '/app/expiry' || url.searchParams.get('tab') === 'expiry' ? 'expiry' : 'stock';
  const tabSlot = el(doc, 'div');

  const paintPage = async () => {
    clearNode(viewEl);
    viewEl.append(
      renderPageHeader(
        doc,
        'Inventory & Expiring Stock',
        'Check medicine quantities by clinic and batch, flag upcoming expiry dates, and record daily usage',
      ),
      buildInventoryTabs(doc, /** @type {'stock' | 'expiry'} */ (activeTab), (next) => {
        activeTab = next;
        void paintPage();
      }),
      tabSlot,
    );
    if (activeTab === 'expiry') {
      await renderExpiryTabContent(ctx, tabSlot);
    } else {
      await renderStockTab(ctx, tabSlot, canMutate);
    }
  };

  await paintPage();
}
