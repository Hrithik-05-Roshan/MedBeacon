// @ts-check
/**
 * Ask a Question assistant controller (/app/advisor).
 */

import { clearNode, el } from '../../dom.js';
import { renderAdvisorAnswer } from '../../render/advisorSim.js';
import { renderPanelCard } from '../../render/parts.js';
import { renderPageHeader } from '../../render/views.js';
import { errorMessage } from '../../safe.js';
import { clearFieldError, setFieldError } from '../status.js';

const QUICK_PROMPTS = [
  'Which clinics are most likely to run out soon?',
  'Why is Medicine X running out at Facility A?',
  'Which clinic can safely send Medicine X?',
  'Which shortages still need a supplier order?',
  'Which batches are expiring before they get used?',
  'What happens if demand increases by 25%?',
];
const MIN_QUERY_LEN = 2;

/**
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @param {HTMLInputElement} input
 * @param {HTMLElement} errEl
 * @param {HTMLElement} outputSlot
 * @param {string} text
 * @returns {Promise<void>}
 */
async function executeAdvisorQuery(ctx, input, errEl, outputSlot, text) {
  clearFieldError(input, errEl);
  if (text.trim().length < MIN_QUERY_LEN) {
    setFieldError(input, errEl, 'Enter a question of at least 2 characters.');
    return;
  }
  try {
    const resp = /** @type {import('../contextTypes.js').AdvisorQueryResponse} */ (
      await ctx.api.post('/api/advisor/query', {
        query: text.trim(),
        horizonDays: ctx.state.get().horizonDays,
      })
    );
    clearNode(outputSlot);
    outputSlot.appendChild(renderAdvisorAnswer(ctx.doc, resp));
  } catch (err) {
    ctx.status.showError(errorMessage(err, 'Unable to answer question.'));
  }
}

/**
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @param {HTMLElement} outputSlot
 * @returns {HTMLElement}
 */
function buildAdvisorForm(ctx, outputSlot) {
  const { doc } = ctx;
  const form = el(doc, 'form', { attrs: { novalidate: '' } });
  const chips = el(doc, 'div', { className: 'prompt-chips' });
  const input = /** @type {HTMLInputElement} */ (
    el(doc, 'input', {
      className: 'field-control',
      attrs: {
        id: 'adv-query',
        type: 'text',
        maxlength: '500',
        placeholder: 'Ask a plain question about stock shortages, expiring batches, or nearby transfers…',
      },
    })
  );
  const errEl = el(doc, 'p', { className: 'field-error', attrs: { id: 'adv-err', hidden: '' } });

  for (const prompt of QUICK_PROMPTS) {
    const chip = el(doc, 'button', { className: 'btn-secondary btn-sm', text: prompt, attrs: { type: 'button' } });
    chip.addEventListener('click', () => {
      input.value = prompt;
      void executeAdvisorQuery(ctx, input, errEl, outputSlot, prompt);
    });
    chips.appendChild(chip);
  }

  const grp = el(doc, 'div', { className: 'field-group' });
  grp.append(
    el(doc, 'label', { text: 'Ask about clinic stock, shortages, or transfers', attrs: { for: 'adv-query' } }),
    input,
    errEl,
  );
  const row = el(doc, 'div', { className: 'toolbar' });
  row.appendChild(el(doc, 'button', { className: 'btn-dark btn-sm', text: 'Get Answer', attrs: { type: 'submit' } }));
  form.append(chips, grp, row);
  form.addEventListener('submit', (evt) => {
    evt.preventDefault();
    void executeAdvisorQuery(ctx, input, errEl, outputSlot, input.value);
  });
  return renderPanelCard(doc, 'Common Supply Questions', [form]);
}

/**
 * Renders the Ask a Question workspace view.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export async function renderAdvisorRoute(ctx) {
  const { doc, api, state, viewEl } = ctx;
  clearNode(viewEl);
  viewEl.appendChild(
    renderPageHeader(
      doc,
      'Ask a Supply Question',
      'Get direct answers calculated from your current clinic stock, usage rates, and transfer rules',
    ),
  );
  const outputSlot = el(doc, 'div', {
    attrs: { role: 'region', 'aria-live': 'polite', 'aria-label': 'Advisor response' },
  });
  viewEl.append(buildAdvisorForm(ctx, outputSlot), outputSlot);

  const initial = /** @type {import('../contextTypes.js').AdvisorQueryResponse} */ (
    await api.post(
      '/api/advisor/query',
      {
        query: QUICK_PROMPTS[0],
        horizonDays: state.get().horizonDays,
        useLlm: false,
      },
      ctx.signal,
    )
  );
  outputSlot.appendChild(renderAdvisorAnswer(doc, initial));
}
