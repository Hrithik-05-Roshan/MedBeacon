// @ts-check
/**
 * Shared SVG chart axes, accessible label generator, and synchronized chart/data-table card wrapper.
 */

import { el, svgEl } from '../dom.js';

export const CHART_WIDTH = 640;
export const CHART_HEIGHT = 230;
export const PAD_LEFT = 42;
export const PAD_RIGHT = 16;
export const PAD_TOP = 16;
export const PAD_BOTTOM = 28;
const GRID_STEPS = 4;
const AXIS_X_OFFSET = 6;
const AXIS_Y_OFFSET = 4;

let chartSeq = 0;

/** @param {string} prefix @returns {string} */
function nextChartId(prefix) {
  chartSeq += 1;
  return `${prefix}-${String(chartSeq)}`;
}

/**
 * Creates a labeled responsive SVG canvas with accessible title and description IDs.
 * @param {Document} doc
 * @param {string} title
 * @param {string} subtitle
 * @param {string} prefix
 * @returns {SVGElement}
 */
export function createLabeledSvg(doc, title, subtitle, prefix) {
  const titleId = nextChartId(`${prefix}-title`);
  const descId = nextChartId(`${prefix}-desc`);
  const svg = svgEl(doc, 'svg', {
    class: 'chart-svg',
    viewBox: `0 0 ${String(CHART_WIDTH)} ${String(CHART_HEIGHT)}`,
    role: 'img',
    'aria-labelledby': `${titleId} ${descId}`,
  });
  const tNode = svgEl(doc, 'title', { id: titleId });
  tNode.textContent = title;
  const dNode = svgEl(doc, 'desc', { id: descId });
  dNode.textContent = subtitle;
  svg.append(tNode, dNode);
  return svg;
}

/**
 * Draws horizontal grid lines and numeric Y-axis labels onto the SVG plot area.
 * @param {Document} doc
 * @param {SVGElement} svg
 * @param {number} maxVal
 * @returns {{ plotW: number; plotH: number }}
 */
export function addGridAxes(doc, svg, maxVal) {
  const plotW = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

  for (let i = 0; i <= GRID_STEPS; i += 1) {
    const ratio = i / GRID_STEPS;
    const y = PAD_TOP + plotH * (1 - ratio);
    svg.appendChild(
      svgEl(doc, 'line', {
        class: 'chart-grid-line',
        x1: String(PAD_LEFT),
        y1: String(y),
        x2: String(CHART_WIDTH - PAD_RIGHT),
        y2: String(y),
      }),
    );
    const label = svgEl(doc, 'text', {
      class: 'chart-axis-text',
      x: String(PAD_LEFT - AXIS_X_OFFSET),
      y: String(y + AXIS_Y_OFFSET),
      'text-anchor': 'end',
    });
    label.textContent = String(Math.round(maxVal * ratio));
    svg.appendChild(label);
  }
  return { plotW, plotH };
}

/**
 * @param {Document} doc
 * @param {string} title
 * @param {string[]} headers
 * @param {string[][]} tableRows
 * @param {string} tableId
 * @returns {HTMLElement}
 */
function buildChartDataTable(doc, title, headers, tableRows, tableId) {
  const tableWrap = el(doc, 'div', {
    className: 'table-scroll',
    attrs: { id: tableId, tabindex: '0', hidden: '' },
  });
  const table = el(doc, 'table', { className: 'data-table' });
  const caption = el(doc, 'caption', { className: 'sr-only', text: `${title} data table` });
  const thead = el(doc, 'thead');
  const headRow = el(doc, 'tr');
  for (const h of headers) {
    headRow.appendChild(el(doc, 'th', { text: h, attrs: { scope: 'col' } }));
  }
  thead.appendChild(headRow);
  const tbody = el(doc, 'tbody');
  for (const r of tableRows) {
    const tr = el(doc, 'tr');
    for (const cell of r) {
      tr.appendChild(el(doc, 'td', { className: 'tabular', text: cell }));
    }
    tbody.appendChild(tr);
  }
  table.append(caption, thead, tbody);
  tableWrap.appendChild(table);
  return tableWrap;
}

/**
 * Wraps an SVG chart with legend chips and an accessible data-table toggle button.
 * @param {Document} doc
 * @param {{ title: string; svg: SVGElement; headers: string[]; tableRows: string[][]; legend: { label: string; className: string }[] }} cfg
 * @returns {HTMLElement}
 */
export function wrapAccessibleChart(doc, cfg) {
  const card = el(doc, 'section', { className: 'panel-card' });
  const head = el(doc, 'div', { className: 'chart-head' });
  head.appendChild(el(doc, 'h2', { text: cfg.title }));
  const tableId = nextChartId('chart-table');
  const toggleBtn = el(doc, 'button', {
    className: 'btn-secondary btn-sm',
    text: 'View as data table',
    attrs: {
      type: 'button',
      'aria-pressed': 'false',
      'aria-expanded': 'false',
      'aria-controls': tableId,
    },
  });
  head.appendChild(toggleBtn);
  card.appendChild(head);

  const chartBox = el(doc, 'div');
  chartBox.appendChild(cfg.svg);
  const legend = el(doc, 'div', { className: 'chart-legend' });
  for (const item of cfg.legend) {
    legend.appendChild(el(doc, 'span', { className: item.className, text: item.label }));
  }
  chartBox.appendChild(legend);
  const tableWrap = buildChartDataTable(doc, cfg.title, cfg.headers, cfg.tableRows, tableId);
  card.append(chartBox, tableWrap);

  toggleBtn.addEventListener('click', () => {
    const showTable = tableWrap.hidden;
    tableWrap.hidden = !showTable;
    chartBox.hidden = showTable;
    toggleBtn.setAttribute('aria-pressed', showTable ? 'true' : 'false');
    toggleBtn.setAttribute('aria-expanded', showTable ? 'true' : 'false');
    toggleBtn.textContent = showTable ? 'View as chart' : 'View as data table';
  });
  return card;
}
