// @ts-check
/**
 * Pure CSP-safe SVG charts with semantic roles, descriptive text,
 * and synchronized "Show as data table" accessibility toggles.
 */

import { svgEl } from '../dom.js';
import {
  addGridAxes,
  CHART_WIDTH,
  createLabeledSvg,
  PAD_LEFT,
  PAD_RIGHT,
  PAD_TOP,
  wrapAccessibleChart,
} from './chartBase.js';

const DOT_RADIUS = 3;
const BAR_GAP = 4;
const MIN_BAR_WIDTH = 4;
const HALF = 0.5;
const MIN_Y_AXIS_LINE = 10;
const MIN_Y_AXIS_BAR = 5;
const SAFETY_HEADROOM_MULT = 1.5;

/**
 * @param {Document} doc
 * @param {SVGElement} svg
 * @param {import('../types.js').StockoutForecast} forecast
 * @param {import('../types.js').FefoTrajectoryPoint[] | undefined} interventionTrajectory
 * @param {{ xFor: (idx: number) => number; yFor: (val: number) => number }} scale
 */
function drawForecastSeries(doc, svg, forecast, interventionTrajectory, scale) {
  const { xFor, yFor } = scale;
  const traj = forecast.trajectory;
  const safetyY = yFor(forecast.safetyStockUnits);
  svg.appendChild(
    svgEl(doc, 'line', {
      class: 'chart-safety',
      x1: String(PAD_LEFT),
      y1: String(safetyY),
      x2: String(CHART_WIDTH - PAD_RIGHT),
      y2: String(safetyY),
    }),
  );

  const boundedPts = traj.filter((pt) => pt.lowerBound80 !== null && pt.upperBound80 !== null);
  if (boundedPts.length > 1) {
    const upperPts = boundedPts.map((pt) => `${String(xFor(pt.dayIndex))},${String(yFor(pt.upperBound80 ?? 0))}`);
    const lowerPts = [...boundedPts]
      .reverse()
      .map((pt) => `${String(xFor(pt.dayIndex))},${String(yFor(pt.lowerBound80 ?? 0))}`);
    svg.appendChild(svgEl(doc, 'polygon', { class: 'chart-band', points: [...upperPts, ...lowerPts].join(' ') }));
  }

  const startCoord = `${String(xFor(0))},${String(yFor(forecast.usableOnHand))}`;
  const fcCoords = [
    startCoord,
    ...traj.map((pt) => `${String(xFor(pt.dayIndex))},${String(yFor(pt.projectedInventory))}`),
  ];
  svg.appendChild(svgEl(doc, 'polyline', { class: 'chart-forecast', points: fcCoords.join(' ') }));
  svg.appendChild(
    svgEl(doc, 'circle', {
      class: 'chart-dot-observed',
      cx: String(xFor(0)),
      cy: String(yFor(forecast.usableOnHand)),
      r: String(DOT_RADIUS + 1),
    }),
  );

  if (interventionTrajectory && interventionTrajectory.length > 0) {
    const intCoords = [
      startCoord,
      ...interventionTrajectory.map((pt) => `${String(xFor(pt.dayIndex))},${String(yFor(pt.projectedInventory))}`),
    ];
    svg.appendChild(svgEl(doc, 'polyline', { class: 'chart-intervention', points: intCoords.join(' ') }));
  }
}

/**
 * Renders an accessible dual-series forecast SVG chart (observed + dashed FEFO trajectory + safety threshold).
 * @param {Document} doc
 * @param {{ title: string; subtitle: string; forecast: import('../types.js').StockoutForecast; interventionTrajectory?: import('../types.js').FefoTrajectoryPoint[] }} opts
 * @returns {HTMLElement}
 */
export function renderForecastTrajectoryChart(doc, opts) {
  const { forecast, interventionTrajectory } = opts;
  const traj = forecast.trajectory;
  const maxY = Math.max(
    MIN_Y_AXIS_LINE,
    forecast.usableOnHand,
    forecast.safetyStockUnits * SAFETY_HEADROOM_MULT,
    ...traj.map((t) => Math.max(t.projectedInventory, t.upperBound80 ?? 0)),
    ...(interventionTrajectory ?? []).map((t) => t.projectedInventory),
  );
  const svg = createLabeledSvg(doc, opts.title, opts.subtitle, 'fc');
  const { plotW, plotH } = addGridAxes(doc, svg, maxY);
  const count = Math.max(1, traj.length);

  /** @param {number} idx @returns {number} */
  const xFor = (idx) => PAD_LEFT + (idx / count) * plotW;
  /** @param {number} val @returns {number} */
  const yFor = (val) => PAD_TOP + plotH * (1 - Math.min(1, Math.max(0, val) / maxY));

  drawForecastSeries(doc, svg, forecast, interventionTrajectory, { xFor, yFor });
  const rows = traj.map((pt, i) => [
    `Day ${String(pt.dayIndex)} (${pt.date})`,
    String(pt.projectedInventory),
    String(pt.projectedDemand),
    String(pt.expiredOnDay),
    interventionTrajectory?.[i] ? String(interventionTrajectory[i].projectedInventory) : '—',
  ]);
  const legend = [
    { label: 'Dashed blue: FEFO Forecast', className: 'badge tone-info' },
    { label: 'Dotted amber: Safety Stock Target', className: 'badge tone-warn' },
    ...(interventionTrajectory ? [{ label: 'Green: Simulated Intervention', className: 'badge tone-ok' }] : []),
  ];
  return wrapAccessibleChart(doc, {
    title: opts.title,
    svg,
    headers: ['Day', 'Baseline Projected Stock', 'Daily Demand', 'Expired Units', 'Simulated Stock'],
    tableRows: rows,
    legend,
  });
}

/**
 * @param {Document} doc
 * @param {SVGElement} svg
 * @param {{ date: string; dayOffset: number; projectedStockoutsCount: number; unitsExpiringOnDay: number }[]} timeline
 * @param {{ plotW: number; plotH: number; maxVal: number }} dims
 */
function drawTimelineBars(doc, svg, timeline, dims) {
  const slotW = dims.plotW / Math.max(1, timeline.length);
  const barW = Math.max(MIN_BAR_WIDTH, slotW * HALF - BAR_GAP);
  timeline.forEach((pt, idx) => {
    const baseX = PAD_LEFT + idx * slotW + 1 + 1;
    const hStockout = (pt.projectedStockoutsCount / dims.maxVal) * dims.plotH;
    svg.appendChild(
      svgEl(doc, 'rect', {
        class: 'chart-bar-primary',
        x: String(baseX),
        y: String(PAD_TOP + dims.plotH - hStockout),
        width: String(barW),
        height: String(hStockout),
      }),
    );
    if (pt.unitsExpiringOnDay > 0) {
      const hExp = (pt.unitsExpiringOnDay / dims.maxVal) * dims.plotH;
      svg.appendChild(
        svgEl(doc, 'rect', {
          class: 'chart-bar-danger',
          x: String(baseX + barW + 1),
          y: String(PAD_TOP + dims.plotH - hExp),
          width: String(barW),
          height: String(hExp),
        }),
      );
    }
  });
}

/**
 * Renders an accessible bar chart of the 30-day network stockouts & expiring units timeline.
 * @param {Document} doc
 * @param {string} title
 * @param {{ date: string; dayOffset: number; projectedStockoutsCount: number; unitsExpiringOnDay: number }[]} timeline
 * @returns {HTMLElement}
 */
export function renderTimelineBarChart(doc, title, timeline) {
  const maxVal = Math.max(
    MIN_Y_AXIS_BAR,
    ...timeline.map((t) => Math.max(t.projectedStockoutsCount, t.unitsExpiringOnDay)),
  );
  const svg = createLabeledSvg(
    doc,
    title,
    'Daily count of projected stockouts and expiring medicine units over 30 days.',
    'tl',
  );
  const { plotW, plotH } = addGridAxes(doc, svg, maxVal);
  drawTimelineBars(doc, svg, timeline, { plotW, plotH, maxVal });
  const rows = timeline.map((pt) => [
    `Day ${String(pt.dayOffset)} (${pt.date})`,
    String(pt.projectedStockoutsCount),
    String(pt.unitsExpiringOnDay),
  ]);
  return wrapAccessibleChart(doc, {
    title,
    svg,
    headers: ['Date', 'Cumulative Stockout Pairs', 'Units Expiring'],
    tableRows: rows,
    legend: [
      { label: 'Blue: Projected Stockout Pairs', className: 'badge tone-info' },
      { label: 'Red: Units Expiring On Day', className: 'badge tone-danger' },
    ],
  });
}
