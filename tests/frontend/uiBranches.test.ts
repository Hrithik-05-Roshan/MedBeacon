import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { buildNetworkIntelligenceSnapshot } from '../../src/domain/intelligence.js';
import { normalizePublicConfig } from '../../public/js/app/config.js';
import { normalizeAppPath } from '../../public/js/app/router.js';
import { initWorkspace } from '../../public/js/app.js';
import { byId, clearNode, el } from '../../public/js/dom.js';
import { initLanding } from '../../public/js/landing.js';
import { initSkyCanvas } from '../../public/js/landing/clouds.js';
import { renderForecastTrajectoryChart, renderTimelineBarChart } from '../../public/js/render/charts.js';
import { renderPanelCard } from '../../public/js/render/parts.js';
import { renderForecastInspector, renderRedistributionContent } from '../../public/js/render/workspaces.js';
import { errorMessage, lookup, sanitizeCsvCell, str } from '../../public/js/safe.js';
import type { DashboardResponse } from '../../public/js/app/contextTypes.js';
import type { StockoutForecast } from '../../public/js/types.js';
import { createTestDeps } from '../helpers/appFixtures.js';

function createSupertestFetch(app: ReturnType<typeof createApp>) {
  return async (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    const method = (init?.method ?? 'GET').toLowerCase();
    let req = method === 'post' ? request(app).post(input) : request(app).get(input);
    for (const [k, v] of Object.entries(init?.headers ?? {})) {
      req = req.set(k, v);
    }
    if (init?.body) {
      req = req.send(JSON.parse(init.body));
    }
    const res = await req;
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      json: () => Promise.resolve(res.body),
    };
  };
}

async function waitForMatch(check: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for condition');
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe('UI Branch Coverage: Safe, DOM, Config, Render Edge & WebGL Fallbacks', () => {
  it('covers safe/dom/config edge branches and non-Error formatting', () => {
    const dom = new JSDOM('<!doctype html><body><div id="box"><span>child</span></div></body>');
    const doc = dom.window.document;
    expect(() => byId(doc, 'missing')).toThrow();
    const box = byId(doc, 'box');
    clearNode(box);
    expect(box.children).toHaveLength(0);

    expect(errorMessage('raw string failure', 'fallback text')).toBe('fallback text');
    expect(errorMessage(new Error('boom'), 'fallback text')).toBe('boom');
    expect(lookup({ a: undefined } as unknown as Record<string, string>, 'a', 'fb')).toBe('fb');
    expect(lookup({}, 'toString', 'fb')).toBe('fb');
    expect(str(42)).toBe('42');
    expect(str({ nested: 1 }, 'fb')).toBe('fb');
    expect(sanitizeCsvCell('a,"b",c')).toBe('"a,""b"",c"');
    expect(normalizePublicConfig({ horizons: [], expiryWindows: [] }).horizons).toHaveLength(4);
    expect(normalizeAppPath('/app/forecasts/')).toBe('/app/forecasts');
  });

  it('covers chart zero-value edges, sparse forecast inspector & empty redistribution renderers', () => {
    const dom = new JSDOM('<!doctype html><body></body>');
    const doc = dom.window.document;
    const snap = buildNetworkIntelligenceSnapshot(createSeedDataset(), 30, 1);
    const facA = snap.forecasts[0];
    if (!facA) {
      throw new Error('Missing seed forecast');
    }
    const sparseForecast = structuredClone(facA) as unknown as StockoutForecast;
    sparseForecast.estimatedStockoutDate = null;
    sparseForecast.daysOfStockRemaining = null;
    sparseForecast.stockoutProbability = null;
    sparseForecast.calibrationMethod = 'insufficient_history';
    sparseForecast.backtest = { windowDays: 14, residualCount: 2, mae: null, rmse: null, wape: null };
    sparseForecast.safetyStockUnits = 0;
    sparseForecast.trajectory = sparseForecast.trajectory.map((pt) => ({ ...pt, endingUsableStock: 0 }));

    expect(
      renderForecastTrajectoryChart(doc, { title: 'Zero Curve', subtitle: 'Zero', forecast: sparseForecast }),
    ).toBeDefined();
    const zeroTl: DashboardResponse['timeline'] = [
      { date: '2026-12-09', dayOffset: 1, projectedStockoutsCount: 0, unitsExpiringOnDay: 0 },
    ];
    expect(renderTimelineBarChart(doc, 'Zero TL', zeroTl)).toBeDefined();
    expect(renderForecastInspector(doc, sparseForecast).textContent).toContain('Withheld');

    const redisp = renderRedistributionContent(doc, {
      candidates: [],
      transfers: [],
      canPropose: false,
      canApprove: false,
      onPropose: () => undefined,
      onTransition: () => undefined,
    });
    expect(redisp).toBeDefined();
    expect(renderPanelCard(doc, 'Empty Panel', [])).toBeDefined();
  });

  it('covers missing landing DOM nodes, WebGL null shader creation, offscreen pause & resize', () => {
    const dom = new JSDOM('<!doctype html><body><main id="main"></main><canvas id="hero-canvas"></canvas></body>');
    const doc = dom.window.document;
    const win = dom.window as unknown as Window;
    const handle = initLanding(doc, win);
    handle.dispose();

    const ac = new AbortController();
    const nullShaderGl = { createShader: () => null };
    const c1 = { width: 100, height: 100, getContext: () => nullShaderGl } as unknown as HTMLCanvasElement;
    expect(initSkyCanvas(c1, { matchMedia: () => ({ matches: false }) } as unknown as Window, ac.signal)).toEqual({
      active: false,
    });
    const noCtx = { width: 100, height: 100, getContext: () => null } as unknown as HTMLCanvasElement;
    expect(initSkyCanvas(noCtx, { matchMedia: () => ({ matches: true }) } as unknown as Window, ac.signal)).toEqual({
      active: false,
    });
  });
});

async function bootAppDom(urlPath: string) {
  const appHtml = await fs.readFile(path.resolve(process.cwd(), 'public/app.html'), 'utf8');
  const app = createApp(createTestDeps());
  const dom = new JSDOM(appHtml, { url: `http://localhost${urlPath}` });
  Object.defineProperty(dom.window, 'fetch', { value: createSupertestFetch(app), configurable: true });
  Object.defineProperty(dom.window, 'scrollTo', { value: () => undefined, configurable: true });
  return { dom, doc: dom.window.document };
}

describe('UI Branch Coverage: Sidebar Quick Settings, Router Edges & Action Error Alerts', () => {
  it('covers pharmacist scope select, quick settings horizon, Escape clear & popstate routing', async () => {
    const { dom, doc } = await bootAppDom('/app/forecasts');
    const printSpy = vi.fn();
    Object.defineProperty(dom.window, 'print', { value: printSpy, configurable: true });
    Object.defineProperty(dom.window, 'innerWidth', { value: 480, configurable: true });

    const ws = initWorkspace(doc, dom.window as unknown as Window);
    await ws.ready;

    (doc.getElementById('brand-btn') as HTMLButtonElement).click();
    const roleSel = doc.getElementById('qs-role') as HTMLSelectElement;
    roleSel.value = 'facility_pharmacist';
    roleSel.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    const facSel = doc.getElementById('qs-facility') as HTMLSelectElement;
    facSel.value = 'FAC-B';
    facSel.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    const hSel = doc.getElementById('qs-horizon') as HTMLSelectElement;
    hSel.value = '90';
    hSel.dispatchEvent(new dom.window.Event('change', { bubbles: true }));

    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    expect(doc.getElementById('sidebar')?.classList.contains('is-open')).toBe(true);
    doc.getElementById('drawer-backdrop')?.click();
    doc.getElementById('print-btn')?.click();
    expect(printSpy).toHaveBeenCalledTimes(1);

    await waitForMatch(() => Boolean(doc.getElementById('fc-urg')));
    const search = doc.getElementById('search') as HTMLInputElement;
    search.value = 'NONEXISTENT_QUERY';
    search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    const fcFac = doc.getElementById('fc-fac') as HTMLSelectElement;
    fcFac.value = 'FAC-A';
    fcFac.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    await waitForMatch(() => doc.body.textContent.includes('No matching forecasts'));
    expect(doc.body.textContent).toContain('No matching forecasts');
    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    const extAnchor = el(doc, 'a', { attrs: { href: '/app/reports' } });
    doc.body.appendChild(extAnchor);
    extAnchor.dispatchEvent(new dom.window.MouseEvent('click', { ctrlKey: true, bubbles: true }));
    dom.window.history.pushState({}, '', '/app/expiry');
    dom.window.dispatchEvent(new dom.window.PopStateEvent('popstate'));
    await waitForMatch(() => doc.body.textContent.includes('Batch Expiry Intelligence'));
    ws.dispose();
  });

  it('covers PO transitions and auditor RBAC error banners across reset', async () => {
    const { dom, doc } = await bootAppDom('/app/procurement');
    const ws = initWorkspace(doc, dom.window as unknown as Window);
    await ws.ready;

    const createPo = [...doc.querySelectorAll('button')].find((b) => b.textContent === 'Create Simulated PO');
    createPo?.click();
    await waitForMatch(() => [...doc.querySelectorAll('button')].some((b) => b.textContent === 'submitted'));
    const submitBtn = [...doc.querySelectorAll('button')].find((b) => b.textContent === 'submitted');
    submitBtn?.click();
    await waitForMatch(() => doc.body.textContent.includes('moved to submitted'));

    const roleSel = doc.getElementById('qs-role') as HTMLSelectElement;
    roleSel.value = 'auditor';
    roleSel.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    await waitForMatch(() => doc.getElementById('topbar-role-chip')?.textContent.includes('Auditor') ?? false);

    doc.getElementById('reset-demo-btn')?.click();
    await waitForMatch(() => !doc.getElementById('error')?.hidden);
    expect(doc.getElementById('error')?.hidden).toBe(false);
    ws.dispose();
  });
});
