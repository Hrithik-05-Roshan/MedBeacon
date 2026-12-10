import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { buildNetworkIntelligenceSnapshot } from '../../src/domain/intelligence.js';
import { renderForecastTrajectoryChart, renderTimelineBarChart } from '../../public/js/render/charts.js';
import type { DashboardResponse } from '../../public/js/app/contextTypes.js';
import type { StockoutForecast as MutableStockoutForecast } from '../../public/js/types.js';

describe('CSP-Safe SVG Charts & Accessible Data Table Toggles', () => {
  it('renders semantic SVG elements with zero inline style attributes and working data table toggles', () => {
    const dom = new JSDOM('<!doctype html><body></body>');
    const doc = dom.window.document;
    const snap = buildNetworkIntelligenceSnapshot(createSeedDataset(), 30, 1);
    const facA = snap.forecasts.find((f) => f.facilityId === 'FAC-A' && f.medicineId === 'MED-X');
    if (!facA) {
      throw new Error('Missing FAC-A MED-X forecast fixture');
    }
    const mutableForecast = structuredClone(facA) as unknown as MutableStockoutForecast;

    const chartCard = renderForecastTrajectoryChart(doc, {
      title: 'FAC-A MED-X Trajectory',
      subtitle: '4-day FEFO stockout curve',
      forecast: mutableForecast,
      interventionTrajectory: mutableForecast.trajectory,
    });
    doc.body.appendChild(chartCard);

    const svg = chartCard.querySelector('svg[role="img"]');
    expect(svg).not.toBeNull();
    expect(svg?.querySelector('title')?.textContent).toBe('FAC-A MED-X Trajectory');
    expect(svg?.querySelectorAll('[style]')).toHaveLength(0);

    const toggle = chartCard.querySelector('button');
    const tableWrap = chartCard.querySelector('.table-scroll');
    if (!toggle || !(tableWrap instanceof dom.window.HTMLElement)) {
      throw new Error('Missing chart toggle or table container');
    }
    expect(tableWrap.hidden).toBe(true);
    expect(tableWrap.id).toMatch(/^chart-table-\d+$/);
    expect(tableWrap.getAttribute('tabindex')).toBe('0');
    expect(toggle.getAttribute('aria-controls')).toBe(tableWrap.id);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    expect(tableWrap.hidden).toBe(false);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    const mutableTimeline = structuredClone([...snap.timeline]) as unknown as DashboardResponse['timeline'];
    const tlCard = renderTimelineBarChart(doc, 'Network 30d Timeline', mutableTimeline);
    expect(tlCard.querySelector('svg[role="img"]')).not.toBeNull();
    expect(tlCard.querySelectorAll('rect').length).toBeGreaterThan(0);
  });
});
