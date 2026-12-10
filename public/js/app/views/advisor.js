// @ts-check
/**
 * AI Decision Center controller (/app/advisor).
 */

import { clearNode, el } from '../../dom.js';
import { renderAdvisorAnswer } from '../../render/advisorSim.js';
import { renderPanelCard } from '../../render/parts.js';
import { renderPageHeader } from '../../render/views.js';
import { errorMessage } from '../../safe.js';
import { clearFieldError, setFieldError } from '../status.js';

const QUICK_PROMPTS = [
  'Which facilities are most vulnerable to stockouts?',
  'Why is Medicine X running out at Facility A?',
  'Which facility can supply Medicine X safely?',
  'Which shortages cannot be resolved by redistribution?',
  'Which batches will expire before being used?',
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
    ctx.status.showError(errorMessage(err, 'Advisor query failed.'));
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
        placeholder: 'Ask about stockouts, expiry risks, donors, or demand shocks…',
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
    el(doc, 'label', { text: 'Ask MedBeacon Decision Intelligence', attrs: { for: 'adv-query' } }),
    input,
    errEl,
  );
  const row = el(doc, 'div', { className: 'toolbar' });
  row.appendChild(
    el(doc, 'button', { className: 'btn-dark btn-sm', text: 'Analyze Live Network', attrs: { type: 'submit' } }),
  );
  form.append(chips, grp, row);
  form.addEventListener('submit', (evt) => {
    evt.preventDefault();
    void executeAdvisorQuery(ctx, input, errEl, outputSlot, input.value);
  });
  return renderPanelCard(doc, 'Decision Support Query Workbench', [form]);
}

/**
 * Renders the AI Decision Center route.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export async function renderAdvisorRoute(ctx) {
  const { doc, api, state, viewEl } = ctx;
  clearNode(viewEl);
  viewEl.appendChild(
    renderPageHeader(
      doc,
      'AI Decision Center',
      'Natural-language and structured intelligence strictly grounded in verified server computations',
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
