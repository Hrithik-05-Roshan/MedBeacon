// @ts-check
/**
 * Simulated FEFO consumption logging form builder for /app/inventory.
 */

import { el } from '../../dom.js';
import { renderPanelCard } from '../../render/parts.js';
import { errorMessage } from '../../safe.js';
import { clearFieldError, setFieldError } from '../status.js';

const FACILITIES = ['FAC-A', 'FAC-B', 'FAC-C', 'FAC-D', 'FAC-E', 'FAC-F'];
const MEDICINES = ['MED-X', 'MED-Y', 'MED-Z', 'MED-EPI', 'MED-AZI', 'MED-AMOX', 'MED-OXY', 'MED-DORM', 'MED-NEW'];

/**
 * @param {Document} doc
 * @param {string} id
 * @param {string[]} items
 * @param {string} [selectedValue]
 * @returns {HTMLSelectElement}
 */
function createOptionSelect(doc, id, items, selectedValue) {
  const sel = /** @type {HTMLSelectElement} */ (el(doc, 'select', { className: 'field-control', attrs: { id } }));
  for (const item of items) {
    const o = el(doc, 'option', { text: item, attrs: { value: item } });
    if (selectedValue === item) {
      o.setAttribute('selected', 'selected');
    }
    sel.appendChild(o);
  }
  return sel;
}

/**
 * Builds controlled simulated FEFO dispense submission form.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @param {boolean} canMutate
 * @returns {HTMLElement}
 */
export function buildConsumeForm(ctx, canMutate) {
  const { doc, api, status, state, onReload } = ctx;
  const session = state.get();
  const form = el(doc, 'form', { className: 'sim-form-grid', attrs: { novalidate: '' } });
  const facSel = createOptionSelect(
    doc,
    'inv-fac',
    FACILITIES,
    session.role === 'facility_pharmacist' ? session.facilityId : undefined,
  );
  const medSel = createOptionSelect(doc, 'inv-med', MEDICINES);
  const qtyIn = /** @type {HTMLInputElement} */ (
    el(doc, 'input', { className: 'field-control', attrs: { id: 'inv-qty', type: 'number', min: '1', value: '1' } })
  );
  const qtyErr = el(doc, 'p', { className: 'field-error', attrs: { id: 'inv-qty-err', hidden: '' } });
  const submitBtn = /** @type {HTMLButtonElement} */ (
    el(doc, 'button', { className: 'btn-dark btn-sm', text: 'Record FEFO Dispense', attrs: { type: 'submit' } })
  );
  submitBtn.disabled = !canMutate;

  const fGrp = el(doc, 'div', { className: 'field-group' });
  fGrp.append(el(doc, 'label', { text: 'Facility', attrs: { for: 'inv-fac' } }), facSel);
  const mGrp = el(doc, 'div', { className: 'field-group' });
  mGrp.append(el(doc, 'label', { text: 'Medicine', attrs: { for: 'inv-med' } }), medSel);
  const qGrp = el(doc, 'div', { className: 'field-group' });
  qGrp.append(el(doc, 'label', { text: 'Simulated Dispense Qty', attrs: { for: 'inv-qty' } }), qtyIn, qtyErr);
  const aGrp = el(doc, 'div', { className: 'field-group' });
  aGrp.append(el(doc, 'span', { className: 'field-caption', text: 'Action' }), submitBtn);

  form.append(fGrp, mGrp, qGrp, aGrp);
  form.addEventListener('submit', async (evt) => {
    evt.preventDefault();
    clearFieldError(qtyIn, qtyErr);
    const qty = Number(qtyIn.value);
    if (!Number.isInteger(qty) || qty <= 0) {
      setFieldError(qtyIn, qtyErr, 'Quantity must be a positive whole number.');
      return;
    }
    try {
      await api.post('/api/inventory/consume', { facilityId: facSel.value, medicineId: medSel.value, quantity: qty });
      status.announce(`Recorded simulated dispensing of ${String(qty)} units of ${medSel.value} at ${facSel.value}.`);
      onReload();
    } catch (err) {
      status.showError(errorMessage(err, 'Failed to record dispensing.'));
    }
  });
  return renderPanelCard(doc, 'Simulated FEFO Consumption Logging', [form]);
}
