import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { buildNetworkIntelligenceSnapshot } from '../../src/domain/intelligence.js';
import { focusRouteHeading } from '../../public/js/app/router.js';
import { setFieldError } from '../../public/js/app/status.js';
import { initWorkspace } from '../../public/js/app.js';
import { byId, el, svgEl } from '../../public/js/dom.js';
import { initLanding } from '../../public/js/landing.js';
import { renderAdvisorAnswer } from '../../public/js/render/advisorSim.js';
import { renderForecastTrajectoryChart } from '../../public/js/render/charts.js';
import { list, sanitizeCsvCell } from '../../public/js/safe.js';
import type { StockoutForecast } from '../../public/js/types.js';
import { createTestDeps } from '../helpers/appFixtures.js';

function createStdFetch(app: ReturnType<typeof createApp>) {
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
    return { ok: res.status >= 200 && res.status < 300, status: res.status, json: () => Promise.resolve(res.body) };
  };
}

async function waitForMatch(check: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out');
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe('Ultimate Frontend Branch Closure', () => {
  it('covers dom attribute filters, safe list/csv undefined, chart single point & advisor empty actions', () => {
    const dom = new JSDOM('<!doctype html><body><div id="wrap"><a data-route="/app">A</a></div></body>');
    const doc = dom.window.document;
    const dNode = el(doc, 'div', { attrs: { style: 'x', onclick: 'y', 'data-ok': 'yes' } });
    expect(dNode.getAttribute('style')).toBeNull();
    expect(dNode.getAttribute('data-ok')).toBe('yes');
    const sNode = svgEl(doc, 'svg', { style: 'x', onload: 'y', class: 'ok' });
    expect(sNode.getAttribute('style')).toBeNull();

    expect(list(undefined)).toEqual([]);
    expect(sanitizeCsvCell(undefined)).toBe('');
    focusRouteHeading(byId(doc, 'wrap'), dom.window as unknown as Window);

    const errNoId = el(doc, 'span');
    setFieldError(el(doc, 'input'), errNoId, 'Oops');
    expect(errNoId.textContent).toContain('Oops');

    const snap = buildNetworkIntelligenceSnapshot(createSeedDataset(), 30, 1);
    const fc = structuredClone(snap.forecasts[0]) as unknown as StockoutForecast;
    fc.trajectory = fc.trajectory.slice(0, 2).map((p) => ({
      ...p,
      lowerBound80: 10,
      upperBound80: null,
    }));
    expect(renderForecastTrajectoryChart(doc, { title: 'TwoNoBounds', subtitle: '2pt', forecast: fc })).toBeDefined();

    const adv = renderAdvisorAnswer(doc, {
      answerSummary: 'Safe',
      keyFindings: [],
      citedMetrics: [],
      recommendedActions: [],
      assumptions: [],
      limitations: [],
      mode: 'deterministic',
      promptGuardTriggered: false,
    });
    expect(adv.querySelector('a')).toBeNull();
  });

  it('covers global AbortController fallback & landing auto-boot', async () => {
    const dom = new JSDOM('<!doctype html><body><main id="main"></main></body>');
    const doc = dom.window.document;
    const fakeNoAcWin = {
      location: { pathname: '/', search: '' },
      matchMedia: () => ({ matches: false }),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    } as unknown as Window;
    initLanding(doc, fakeNoAcWin).dispose();

    const bootDom = new JSDOM('<!doctype html><body><div id="hero-frame"></div><main id="main"></main></body>');
    Object.assign(globalThis, { document: bootDom.window.document, window: bootDom.window });
    vi.resetModules();
    await import('../../public/js/landing.js');
    delete (globalThis as Record<string, unknown>).document;
    delete (globalThis as Record<string, unknown>).window;
  });

  it('covers sidebar Tab non-last, Escape empty search, brand toggle close, and role-disabled views', async () => {
    const appHtml = await fs.readFile(path.resolve(process.cwd(), 'public/app.html'), 'utf8');
    const app = createApp(createTestDeps());
    const dom = new JSDOM(appHtml, { url: 'http://localhost/app/expiry' });
    const doc = dom.window.document;
    Object.defineProperty(dom.window, 'fetch', { value: createStdFetch(app), configurable: true });
    Object.defineProperty(dom.window, 'scrollTo', { value: () => undefined, configurable: true });
    Object.defineProperty(dom.window, 'innerWidth', { value: 480, configurable: true });

    const ws = initWorkspace(doc, dom.window as unknown as Window);
    await ws.ready;

    byId(doc, 'brand-btn').click();
    byId(doc, 'brand-btn').click();
    byId(doc, 'drawer-toggle').click();
    const sidebarLinks = [...byId(doc, 'sidebar').querySelectorAll('a[href], button:not(:disabled)')];
    (sidebarLinks[0] as HTMLElement).focus();
    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: false, bubbles: true }));
    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    const roleSel = byId(doc, 'qs-role') as HTMLSelectElement;
    roleSel.value = 'procurement_officer';
    roleSel.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    await waitForMatch(() => doc.body.textContent.includes('Procurement Officer'));

    await ws.navigate('/app/redistribution');
    const propBtn = [...doc.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent === 'Propose Transfer',
    );
    expect(propBtn?.disabled).toBe(true);

    const search = byId(doc, 'search') as HTMLInputElement;
    search.value = 'med-x';
    await ws.navigate('/app/expiry');
    search.value = '';
    search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));

    roleSel.value = 'auditor';
    roleSel.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    await waitForMatch(() => doc.body.textContent.includes('Supply Auditor'));

    await ws.navigate('/app/procurement');
    const poBtnDis = [...doc.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent === 'Create Order Draft',
    );
    expect(poBtnDis?.disabled).toBe(true);

    search.value = 'med-x';
    search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    const rawFetch = createStdFetch(app);
    Object.defineProperty(dom.window, 'fetch', {
      value: (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) =>
        input.includes('/api/forecasts')
          ? new Promise((resolve) => {
              setTimeout(() => {
                resolve(rawFetch(input, init));
              }, 25);
            })
          : rawFetch(input, init),
      configurable: true,
    });
    const nav1 = ws.navigate('/app/forecasts');
    await new Promise((r) => setTimeout(r, 5));
    const nav2 = ws.navigate('/app/inventory');
    await Promise.allSettled([nav1, nav2]);
    expect(doc.body.textContent).toContain('Ceftriaxone 1g Vial');
    ws.dispose();
  });
});
