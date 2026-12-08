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
import { initSkyCanvas } from '../../public/js/landing/clouds.js';
import { initHeroCollapse } from '../../public/js/landing/hero.js';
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

  it('covers global AbortController fallback, clouds no-getContext/zero dim, hero double-scroll & auto-boot', async () => {
    const dom = new JSDOM('<!doctype html><body><div id="hero"></div><main id="main"></main></body>');
    const doc = dom.window.document;
    const ac = new dom.window.AbortController();
    const fakeNoAcWin = {
      location: { pathname: '/', search: '' },
      matchMedia: () => ({ matches: false }),
      requestAnimationFrame: vi.fn().mockReturnValue(1),
      cancelAnimationFrame: vi.fn(),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    } as unknown as Window;
    initLanding(doc, fakeNoAcWin).dispose();

    const cCanvas = { width: 50, height: 50, clientWidth: 0, clientHeight: 0 } as unknown as HTMLCanvasElement;
    expect(initSkyCanvas(cCanvas, fakeNoAcWin, ac.signal)).toEqual({ active: false });

    const glCtx = {
      VERTEX_SHADER: 1,
      FRAGMENT_SHADER: 2,
      COMPILE_STATUS: 3,
      LINK_STATUS: 4,
      ARRAY_BUFFER: 5,
      STATIC_DRAW: 6,
      FLOAT: 7,
      TRIANGLE_STRIP: 8,
      createShader: () => ({}),
      shaderSource: () => undefined,
      compileShader: () => undefined,
      getShaderParameter: () => true,
      createProgram: () => ({}),
      attachShader: () => undefined,
      linkProgram: () => undefined,
      getProgramParameter: () => true,
      useProgram: () => undefined,
      createBuffer: () => ({}),
      bindBuffer: () => undefined,
      bufferData: () => undefined,
      getAttribLocation: () => 0,
      enableVertexAttribArray: () => undefined,
      vertexAttribPointer: () => undefined,
      getUniformLocation: () => ({}),
      viewport: () => undefined,
      uniform1f: () => undefined,
      drawArrays: () => undefined,
    };
    const glWin = {
      requestAnimationFrame: () => 9,
      cancelAnimationFrame: () => undefined,
    } as unknown as Window;
    const glCanvas = {
      width: 0,
      height: 0,
      clientWidth: 0,
      clientHeight: 0,
      getContext: () => glCtx,
    } as unknown as HTMLCanvasElement;
    const glAc = new dom.window.AbortController();
    expect(initSkyCanvas(glCanvas, glWin, glAc.signal)).toEqual({ active: true });
    glAc.abort();
    const hero = byId(doc, 'hero');
    Object.defineProperty(dom.window, 'requestAnimationFrame', { value: () => 1, configurable: true });
    Object.defineProperty(dom.window, 'scrollY', { value: 200, configurable: true });
    initHeroCollapse(hero, dom.window as unknown as Window, ac.signal);
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    ac.abort();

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
      (b) => b.textContent === 'Create Simulated PO',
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
    expect(doc.body.textContent).toContain('MED-X');
    ws.dispose();
  });
});
