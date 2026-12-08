// @ts-check
/**
 * Static SVG icon definitions with zero data interpolation.
 */

import { svgEl } from '../dom.js';
import { lookup } from '../safe.js';

/** @type {Record<string, string>} */
const ICON_PATHS = {
  alert: 'M8 2L14.5 13.5H1.5L8 2ZM8 6V9.5M8 11.5V11.8',
  check: 'M3 8.5L6.5 12L13 4.5',
  clock: 'M8 2.5A5.5 5.5 0 1 1 8 13.5A5.5 5.5 0 1 1 8 2.5ZM8 5V8.5L10.5 10',
  truck:
    'M1.5 4.5H10V11.5H1.5V4.5ZM10 6.5H13L14.5 8.5V11.5H10V6.5ZM4.5 12.5A1 1 0 1 1 4.5 10.5A1 1 0 1 1 4.5 12.5ZM12 12.5A1 1 0 1 1 12 10.5A1 1 0 1 1 12 12.5Z',
  shield: 'M8 1.8L13 3.8V7.8C13 11 10.8 13.3 8 14.3C5.2 13.3 3 11 3 7.8V3.8L8 1.8Z',
  box: 'M2.5 5L8 2L13.5 5V11L8 14L2.5 11V5ZM2.5 5L8 8L13.5 5M8 8V14',
  sparkle: 'M8 1.5L9.5 6.5L14.5 8L9.5 9.5L8 14.5L6.5 9.5L1.5 8L6.5 6.5L8 1.5Z',
  info: 'M8 2.5A5.5 5.5 0 1 1 8 13.5A5.5 5.5 0 1 1 8 2.5ZM8 7V11M8 5V5.3',
};

/**
 * Creates a decorative 16x16 inline SVG icon node.
 * @param {Document} doc
 * @param {string} kind
 * @returns {SVGElement}
 */
export function createIcon(doc, kind) {
  const svg = svgEl(doc, 'svg', {
    class: 'badge-svg',
    viewBox: '0 0 16 16',
    fill: 'none',
    'aria-hidden': 'true',
  });
  const d = lookup(ICON_PATHS, kind, String(ICON_PATHS.info));
  const path = svgEl(doc, 'path', {
    d,
    stroke: 'currentColor',
    'stroke-width': '1.5',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  svg.appendChild(path);
  return svg;
}
