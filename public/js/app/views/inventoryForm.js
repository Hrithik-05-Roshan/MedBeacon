// @ts-check
/**
 * Simple medicine usage recording form builder for /app/inventory.
 */

import { facilityLabel, medicineLabel } from '../../catalog.js';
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
 * @param {(id: string) => string} formatLabel
 * @param {string} [selectedValue]
 * @returns {HTMLSelectElement}
 */
function createOptionSelect(doc, id, items, formatLabel, selectedValue) {
  const sel = /** @type {HTMLSelectElement} */ (el(doc, 'select', { className: 'field-control', attrs: { id } }));
  for (const item of items) {
    const o = el(doc, 'option', { text: formatLabel(item), attrs: { value: item } });
    if (selectedValue === item) {
      o.setAttribute('selected', 'selected');
    }
    sel.appendChild(o);
  }
  return sel;
}

/**
 * Builds plain-English daily stock usage form.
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
    facilityLabel,
    session.role === 'facility_pharmacist' ? session.facilityId : undefined,
  );
  const medSel = createOptionSelect(doc, 'inv-med', MEDICINES, medicineLabel);
  const qtyIn = /** @type {HTMLInputElement} */ (
    el(doc, 'input', { className: 'field-control', attrs: { id: 'inv-qty', type: 'number', min: '1', value: '1' } })
  );
  const qtyErr = el(doc, 'p', { className: 'field-error', attrs: { id: 'inv-qty-err', hidden: '' } });
  const submitBtn = /** @type {HTMLButtonElement} */ (
    el(doc, 'button', { className: 'btn-dark btn-sm', text: 'Record Stock Used', attrs: { type: 'submit' } })
  );
  submitBtn.disabled = !canMutate;

  const fGrp = el(doc, 'div', { className: 'field-group' });
  fGrp.append(el(doc, 'label', { text: 'Clinic', attrs: { for: 'inv-fac' } }), facSel);
  const mGrp = el(doc, 'div', { className: 'field-group' });
  mGrp.append(el(doc, 'label', { text: 'Medicine', attrs: { for: 'inv-med' } }), medSel);
  const qGrp = el(doc, 'div', { className: 'field-group' });
  qGrp.append(el(doc, 'label', { text: 'Quantity Used Today', attrs: { for: 'inv-qty' } }), qtyIn, qtyErr);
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
      status.announce(
        `Recorded usage of ${String(qty)} units of ${medicineLabel(medSel.value)} at ${facilityLabel(facSel.value)}.`,
      );
      onReload();
    } catch (err) {
      status.showError(errorMessage(err, 'Failed to record medicine use.'));
    }
  });
  return renderPanelCard(doc, 'Record Medicine Use (Earliest Expiring First)', [form]);
}
