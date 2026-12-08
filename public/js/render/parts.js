// @ts-check
/**
 * Shared pure DOM builders for badges, section cards, explanations, and sticky inspectors.
 */

import { el } from '../dom.js';
import { list } from '../safe.js';
import { createIcon } from './icons.js';

/**
 * Renders a color-plus-icon-plus-text badge element.
 * @param {Document} doc
 * @param {{ label: string; tone: string; icon: string }} spec
 * @returns {HTMLElement}
 */
export function renderBadge(doc, spec) {
  const span = el(doc, 'span', { className: `badge tone-${spec.tone}` });
  span.appendChild(createIcon(doc, spec.icon));
  span.appendChild(doc.createTextNode(spec.label));
  return span;
}

/**
 * Renders a crisp panel card with heading and child elements.
 * @param {Document} doc
 * @param {string} title
 * @param {Node[]} children
 * @returns {HTMLElement}
 */
export function renderPanelCard(doc, title, children) {
  const card = el(doc, 'section', { className: 'panel-card' });
  card.appendChild(el(doc, 'h2', { text: title }));
  for (const child of children) {
    card.appendChild(child);
  }
  return card;
}

/**
 * Renders a grounded DecisionExplanation block cleanly.
 * @param {Document} doc
 * @param {import('../types.js').DecisionExplanation} exp
 * @returns {HTMLElement}
 */
export function renderExplanationBlock(doc, exp) {
  const wrap = el(doc, 'div');
  wrap.appendChild(el(doc, 'p', { text: exp.rationale }));
  wrap.appendChild(el(doc, 'p', { className: 'kpi-meta', text: `Impact: ${exp.estimatedImpact}` }));

  const drivers = list(exp.triggeredDrivers);
  if (drivers.length > 0) {
    const ul = el(doc, 'ul', { className: 'driver-list' });
    for (const d of drivers) {
      ul.appendChild(el(doc, 'li', { className: 'driver-item', text: d }));
    }
    wrap.appendChild(ul);
  }
  return wrap;
}

/**
 * @param {Document} doc
 * @param {{ label: string; value: string }[]} stats
 * @returns {HTMLElement}
 */
function buildStatList(doc, stats) {
  const dl = el(doc, 'dl', { className: 'pc-stats' });
  for (const stat of stats) {
    const item = el(doc, 'div');
    item.append(el(doc, 'dt', { text: stat.label }), el(doc, 'dd', { text: stat.value }));
    dl.appendChild(item);
  }
  return dl;
}

/**
 * Renders the sticky right-column inspector card (.profile-card).
 * @param {Document} doc
 * @param {{ badge: { label: string; tone: string; icon: string }; title: string; subtitle: string; stats: { label: string; value: string }[]; actions?: Node[]; bodyNodes: Node[] }} opts
 * @returns {HTMLElement}
 */
export function renderProfileCard(doc, opts) {
  const aside = el(doc, 'aside', { className: 'profile-card', attrs: { 'aria-label': opts.title } });
  const banner = el(doc, 'div', { className: 'pc-banner' });
  banner.appendChild(renderBadge(doc, opts.badge));

  const body = el(doc, 'div', { className: 'pc-body' });
  body.append(
    el(doc, 'h2', { className: 'pc-title', text: opts.title }),
    el(doc, 'p', { className: 'pc-sub', text: opts.subtitle }),
    buildStatList(doc, opts.stats),
  );

  if (opts.actions && opts.actions.length > 0) {
    const bar = el(doc, 'div', { className: 'toolbar' });
    bar.append(...opts.actions);
    body.appendChild(bar);
  }
  body.append(...opts.bodyNodes);
  aside.append(banner, body);
  return aside;
}
