// @ts-check
/**
 * Reusable workspace structural views: breadcrumbs, page headers, KPI grids,
 * sortable tables with accessible horizontal scroll regions, empty states, and skeletons.
 */

import { clearNode, el } from '../dom.js';

const DEFAULT_SKELETON_COUNT = 4;

/**
 * Renders the top breadcrumb navigation or hides when empty.
 * @param {HTMLElement} container
 * @param {Document} doc
 * @param {{ label: string; href?: string }[]} crumbs
 * @returns {void}
 */
export function renderBreadcrumb(container, doc, crumbs) {
  clearNode(container);
  if (crumbs.length <= 1) {
    container.hidden = true;
    return;
  }
  container.hidden = false;
  const ol = el(doc, 'ol');
  crumbs.forEach((c, idx) => {
    const li = el(doc, 'li');
    if (c.href && idx < crumbs.length - 1) {
      li.appendChild(el(doc, 'a', { text: c.label, attrs: { href: c.href } }));
    } else {
      li.appendChild(el(doc, 'span', { text: c.label, attrs: { 'aria-current': 'page' } }));
    }
    ol.appendChild(li);
  });
  container.appendChild(ol);
}

/**
 * Renders the editorial serif page header with subtitle and optional action nodes.
 * @param {Document} doc
 * @param {string} title
 * @param {string} subtitle
 * @param {Node[]} [actions]
 * @returns {HTMLElement}
 */
export function renderPageHeader(doc, title, subtitle, actions = []) {
  const header = el(doc, 'div', { className: 'page-header' });
  const left = el(doc, 'div');
  left.appendChild(el(doc, 'h1', { className: 'page-title', text: title, attrs: { tabindex: '-1' } }));
  left.appendChild(el(doc, 'p', { className: 'page-subtitle', text: subtitle }));
  header.appendChild(left);

  if (actions.length > 0) {
    const right = el(doc, 'div', { className: 'toolbar' });
    for (const act of actions) {
      right.appendChild(act);
    }
    header.appendChild(right);
  }
  return header;
}

/**
 * Renders a responsive KPI metric grid.
 * @param {Document} doc
 * @param {{ label: string; value: string; meta: string }[]} items
 * @returns {HTMLElement}
 */
export function renderKpiGrid(doc, items) {
  const grid = el(doc, 'div', { className: 'kpi-grid' });
  for (const item of items) {
    const card = el(doc, 'div', { className: 'kpi-card' });
    card.appendChild(el(doc, 'p', { className: 'kpi-label', text: item.label }));
    card.appendChild(el(doc, 'p', { className: 'kpi-value', text: item.value }));
    card.appendChild(el(doc, 'p', { className: 'kpi-meta', text: item.meta }));
    grid.appendChild(card);
  }
  return grid;
}

/**
 * @param {Document} doc
 * @param {{ key: string; label: string; sortable?: boolean }} col
 * @param {{ sortKey?: string; sortDir?: 'ascending' | 'descending'; onSort?: (key: string) => void }} opts
 * @returns {HTMLElement}
 */
function buildHeaderCell(doc, col, opts) {
  const th = el(doc, 'th', { attrs: { scope: 'col' } });
  if (col.sortable && opts.onSort) {
    const active = opts.sortKey === col.key;
    th.setAttribute('aria-sort', active ? (opts.sortDir ?? 'ascending') : 'none');
    const btn = el(doc, 'button', { className: 'sort-btn', text: col.label, attrs: { type: 'button' } });
    btn.addEventListener('click', () => {
      opts.onSort?.(col.key);
    });
    th.appendChild(btn);
  } else {
    th.textContent = col.label;
  }
  return th;
}

/**
 * @param {Document} doc
 * @param {(Node | string)[]} rowCells
 * @returns {HTMLElement}
 */
function buildTableRow(doc, rowCells) {
  const tr = el(doc, 'tr');
  for (const cell of rowCells) {
    const td = el(doc, 'td');
    if (typeof cell === 'string') {
      td.textContent = cell;
    } else {
      td.appendChild(cell);
    }
    tr.appendChild(td);
  }
  return tr;
}

/**
 * Renders a sortable, horizontally scrollable accessible data table card.
 * @param {Document} doc
 * @param {{ key: string; label: string; sortable?: boolean }[]} columns
 * @param {(Node | string)[][]} rows
 * @param {{ label: string; sortKey?: string; sortDir?: 'ascending' | 'descending'; onSort?: (key: string) => void }} opts
 * @returns {HTMLElement}
 */
export function renderTableCard(doc, columns, rows, opts) {
  const card = el(doc, 'div', { className: 'table-card' });
  const scroll = el(doc, 'div', {
    className: 'table-scroll',
    attrs: { role: 'region', 'aria-label': opts.label, tabindex: '0' },
  });
  const table = el(doc, 'table', { className: 'data-table' });
  const caption = el(doc, 'caption', { className: 'sr-only', text: opts.label });
  const thead = el(doc, 'thead');
  const hRow = el(doc, 'tr');
  for (const col of columns) {
    hRow.appendChild(buildHeaderCell(doc, col, opts));
  }
  thead.appendChild(hRow);

  const tbody = el(doc, 'tbody');
  for (const rowCells of rows) {
    tbody.appendChild(buildTableRow(doc, rowCells));
  }
  table.append(caption, thead, tbody);
  scroll.appendChild(table);
  card.appendChild(scroll);
  return card;
}

/**
 * Renders a centered empty state card with corrective CTA.
 * @param {Document} doc
 * @param {string} title
 * @param {string} message
 * @param {string} [ctaLabel]
 * @param {string} [ctaHref]
 * @returns {HTMLElement}
 */
export function renderEmptyState(doc, title, message, ctaLabel, ctaHref) {
  const box = el(doc, 'div', { className: 'empty' });
  box.appendChild(el(doc, 'h2', { text: title }));
  box.appendChild(el(doc, 'p', { text: message }));
  if (ctaLabel && ctaHref) {
    box.appendChild(el(doc, 'a', { className: 'btn-dark btn-sm', text: ctaLabel, attrs: { href: ctaHref } }));
  }
  return box;
}

/**
 * Renders loading skeleton rows.
 * @param {Document} doc
 * @param {number} [count]
 * @returns {HTMLElement}
 */
export function renderLoadingSkeleton(doc, count = DEFAULT_SKELETON_COUNT) {
  const wrap = el(doc, 'div', { attrs: { 'aria-label': 'Loading workspace data' } });
  for (let i = 0; i < count; i += 1) {
    wrap.appendChild(el(doc, 'div', { className: 'skeleton' }));
  }
  return wrap;
}
