import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { buildNetworkIntelligenceSnapshot } from '../../src/domain/intelligence.js';
import { initWorkspace } from '../../public/js/app.js';
import { clearFieldError, setFieldError } from '../../public/js/app/status.js';
import { createAppState } from '../../public/js/app/state.js';
import { byId, el } from '../../public/js/dom.js';
import { initSkyCanvas } from '../../public/js/landing/clouds.js';
import { initHeroCollapse } from '../../public/js/landing/hero.js';
import { initFeatureTabs } from '../../public/js/landing/tabs.js';
import { renderSimulationResults } from '../../public/js/render/advisorSim.js';
import { renderForecastTrajectoryChart, renderTimelineBarChart } from '../../public/js/render/charts.js';
import { renderTableCard } from '../../public/js/render/views.js';
import type { StockoutForecast } from '../../public/js/types.js';
import { createTestDeps } from '../helpers/appFixtures.js';

function createCustomFetch(
  app: ReturnType<typeof createApp>,
  opts: { failRoute?: string; nonErrorReject?: boolean; failPostSub?: string; emptyJsonErr?: boolean } = {},
) {
  return async (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    const method = (init?.method ?? 'GET').toLowerCase();
    if (opts.failRoute && input.includes(opts.failRoute)) {
      if (opts.nonErrorReject) {
        throw new Error('Route load failure');
      }
      return { ok: false, status: 500, json: () => Promise.resolve({ notAnErrorEnvelope: true }) };
    }
    if (opts.failPostSub && method === 'post' && input.includes(opts.failPostSub)) {
      return {
        ok: false,
        status: opts.emptyJsonErr ? 500 : 400,
        json: () =>
          Promise.resolve(
            opts.emptyJsonErr ? { ok: false } : { error: { code: 'BAD', message: 'Denied', requestId: 'r' } },
          ),
      };
    }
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

async function waitForMatch(check: () => boolean, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting');
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

const BASE_GL = {
  VERTEX_SHADER: 1,
  FRAGMENT_SHADER: 2,
  COMPILE_STATUS: 3,
  LINK_STATUS: 4,
  createShader: () => ({}),
  shaderSource: () => undefined,
  compileShader: () => undefined,
  getShaderParameter: () => true,
  deleteShader: () => undefined,
};

describe('Final Frontend Branch Closure Pass', () => {
  it('covers clouds createProgram null, LINK_STATUS false, missing IO, and aborted frame callback', () => {
    const c = { width: 100, height: 100, clientWidth: 120, clientHeight: 80 } as unknown as HTMLCanvasElement;
    const ac = new AbortController();
    const minWin = { matchMedia: () => ({ matches: false }) } as unknown as Window;

    c.getContext = (() => ({ ...BASE_GL, createProgram: () => null })) as unknown as typeof c.getContext;
    expect(initSkyCanvas(c, minWin, ac.signal)).toEqual({ active: false });

    c.getContext = (() => ({
      ...BASE_GL,
      createProgram: () => ({}),
      attachShader: () => undefined,
      linkProgram: () => undefined,
      getProgramParameter: () => false,
      deleteProgram: () => undefined,
    })) as unknown as typeof c.getContext;
    expect(initSkyCanvas(c, minWin, ac.signal)).toEqual({ active: false });

    const rafCallbacks: FrameRequestCallback[] = [];
    const activeGl = {
      ...BASE_GL,
      ARRAY_BUFFER: 5,
      STATIC_DRAW: 6,
      FLOAT: 7,
      TRIANGLE_STRIP: 8,
      createProgram: () => ({}),
      attachShader: () => undefined,
      linkProgram: () => undefined,
      getProgramParameter: () => true,
      deleteProgram: () => undefined,
      createBuffer: () => ({}),
      bindBuffer: () => undefined,
      bufferData: () => undefined,
      getAttribLocation: () => 0,
      enableVertexAttribArray: () => undefined,
      vertexAttribPointer: () => undefined,
      useProgram: () => undefined,
      getUniformLocation: () => ({}),
      viewport: () => undefined,
      uniform1f: () => undefined,
      drawArrays: () => undefined,
    };
    c.getContext = (() => activeGl) as unknown as typeof c.getContext;
    const ac2 = new AbortController();
    const noIoWin = {
      matchMedia: () => ({ matches: false }),
      requestAnimationFrame: (cb: FrameRequestCallback) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      },
      cancelAnimationFrame: () => undefined,
    } as unknown as Window;
    expect(initSkyCanvas(c, noIoWin, ac2.signal).active).toBe(true);
    ac2.abort();
    rafCallbacks[0]?.(50);
  });

  it('covers feature tabs empty/click/unknown-key, hero scroll restore & dom/status edges', () => {
    const dom = new JSDOM(
      '<!doctype html><body><div id="hero"></div><div id="tl"><button role="tab">T0</button><button role="tab" aria-controls="p1">T1</button></div><div id="p1"></div><button id="pb">Pause</button><input id="f" /><p id="e"></p></body>',
    );
    const doc = dom.window.document;
    Object.defineProperty(dom.window, 'requestAnimationFrame', {
      value: (cb: FrameRequestCallback) => {
        cb(16);
        return 1;
      },
      configurable: true,
    });
    const ac = new dom.window.AbortController();
    initFeatureTabs(el(doc, 'div'), el(doc, 'button'), doc, dom.window as unknown as Window, ac.signal);

    vi.useFakeTimers();
    const pb = byId(doc, 'pb');
    const tl = byId(doc, 'tl');
    initFeatureTabs(tl, pb, doc, dom.window as unknown as Window, ac.signal);
    const tabs = [...tl.querySelectorAll('[role="tab"]')] as HTMLButtonElement[];
    tabs[1]?.click();
    tabs[1]?.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    pb.click();
    pb.click();
    expect(pb.getAttribute('aria-pressed')).toBe('false');

    const hero = byId(doc, 'hero');
    Object.defineProperty(dom.window, 'scrollY', { value: 200, configurable: true });
    initHeroCollapse(hero, dom.window as unknown as Window, ac.signal);
    Object.defineProperty(dom.window, 'scrollY', { value: 0, configurable: true });
    dom.window.dispatchEvent(new dom.window.Event('scroll'));
    vi.advanceTimersByTime(60);
    expect(hero.classList.contains('is-scrolled')).toBe(false);
    vi.useRealTimers();
    ac.abort();

    const inp = doc.getElementById('f') as HTMLInputElement;
    const errEl = byId(doc, 'e');
    setFieldError(inp, errEl, 'Bad');
    clearFieldError(inp, errEl);
    expect(errEl.hidden).toBe(true);
  });

  it('covers charts, advisorSim null sample & views sortable column non-active branches', () => {
    const dom = new JSDOM('<!doctype html><body></body>');
    const doc = dom.window.document;
    const snap = buildNetworkIntelligenceSnapshot(createSeedDataset(), 30, 1);
    const fc = structuredClone(snap.forecasts[0]) as unknown as StockoutForecast;
    const simResult = {
      disclaimer: 'Sim only',
      deltas: {
        stockoutsPrevented: 1,
        shortageUnitsReduced: 10,
        expiryWastageUnitsAvoided: 0,
        expiryLossUsdAvoided: 0,
        procurementCostDeltaUsd: 0,
        samplePairDaysDelta: 0,
      },
      baseline: {
        criticalAlerts: 2,
        highAlerts: 1,
        totalShortageUnits: 20,
        unitsAtExpiryRisk: 0,
        estimatedExpiryLossUsd: 0,
        totalProcurementUnits: 0,
        totalProcurementCostUsd: 0,
        samplePairDaysRemaining: null,
        samplePairTrajectory: [],
      },
      simulated: {
        criticalAlerts: 1,
        highAlerts: 1,
        totalShortageUnits: 10,
        unitsAtExpiryRisk: 0,
        estimatedExpiryLossUsd: 0,
        totalProcurementUnits: 0,
        totalProcurementCostUsd: 0,
        samplePairDaysRemaining: null,
        samplePairTrajectory: [],
      },
      facilityMedicineComparisons: [
        {
          facilityId: 'FAC-F',
          medicineId: 'MED-DORM',
          baselineDaysRemaining: null,
          simulatedDaysRemaining: null,
          baselineShortageUnits: 0,
          simulatedShortageUnits: 0,
          actionApplied: 'None',
        },
      ],
    };
    expect(renderSimulationResults(doc, simResult, undefined).textContent).toContain('>90d');
    expect(
      renderForecastTrajectoryChart(doc, {
        title: 'Short',
        subtitle: 'S',
        forecast: fc,
        interventionTrajectory: fc.trajectory.slice(0, 2),
      }),
    ).toBeDefined();
    expect(renderTimelineBarChart(doc, 'Empty', []).querySelectorAll('rect')).toHaveLength(0);
    expect(
      renderTableCard(doc, [{ key: 'k', label: 'K', sortable: true }], [['v']], {
        label: 'Unsorted',
        sortKey: 'other',
        onSort: () => undefined,
      }),
    ).toBeDefined();
  });

  it('covers pharmacist inventory selection, transition errors, advisor failure, and empty route errors', async () => {
    const appHtml = await fs.readFile(path.resolve(process.cwd(), 'public/app.html'), 'utf8');
    const deps = createTestDeps();
    await deps.store.runTransaction({ requestId: 'r-cs', actorRole: 'network_coordinator' }, (draft) => {
      if (draft.facilities[4]) {
        draft.facilities[4].coldStorageEnabled = false;
      }
      return { result: 1, audit: { action: 'CFG', entityType: 'facility', entityId: 'FAC-E', summary: 'Disable CS' } };
    });
    const app = createApp(deps);
    const dom = new JSDOM(appHtml, { url: 'http://localhost/app/inventory' });
    const doc = dom.window.document;
    Object.defineProperty(dom.window, 'fetch', {
      value: createCustomFetch(app, { failPostSub: '/transition', emptyJsonErr: true }),
      configurable: true,
    });
    Object.defineProperty(dom.window, 'scrollTo', { value: () => undefined, configurable: true });
    Object.defineProperty(dom.window, 'innerWidth', { value: 480, configurable: true });

    const ws = initWorkspace(doc, dom.window as unknown as Window);
    await ws.ready;

    const roleSel = doc.getElementById('qs-role') as HTMLSelectElement;
    roleSel.value = 'facility_pharmacist';
    roleSel.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    await waitForMatch(() => (doc.getElementById('inv-fac') as HTMLSelectElement | null)?.value === 'FAC-A');

    await ws.navigate('/app/facilities/FAC-E');
    expect(doc.body.textContent).toContain('Disabled');
    await ws.navigate('/app/expiry?facility=FAC-B');
    const search = doc.getElementById('search') as HTMLInputElement;
    search.value = 'lot';
    search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    await ws.navigate('/app/reports');

    roleSel.value = 'network_coordinator';
    roleSel.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    await waitForMatch(() => doc.getElementById('topbar-role-chip')?.textContent.includes('Coordinator') ?? false);

    await ws.navigate('/app/redistribution');
    [...doc.querySelectorAll('button')].find((b) => b.textContent === 'Propose Transfer')?.click();
    await waitForMatch(() => [...doc.querySelectorAll('button')].some((b) => b.textContent === 'under review'));
    [...doc.querySelectorAll('button')].find((b) => b.textContent === 'under review')?.click();
    await waitForMatch(() => !doc.getElementById('error')?.hidden);
    doc.getElementById('error-dismiss-btn')?.click();

    await ws.navigate('/app/procurement');
    [...doc.querySelectorAll('button')].find((b) => b.textContent === 'Create Simulated PO')?.click();
    await waitForMatch(() => [...doc.querySelectorAll('button')].some((b) => b.textContent === 'submitted'));
    [...doc.querySelectorAll('button')].find((b) => b.textContent === 'submitted')?.click();
    await waitForMatch(() => !doc.getElementById('error')?.hidden);
    ws.dispose();
  }, 15_000);

  it('covers bootstrap error chip reset, view route load failure, advisor post failure & empty sidebar drawer', async () => {
    const appHtml = await fs.readFile(path.resolve(process.cwd(), 'public/app.html'), 'utf8');
    const deps = createTestDeps();
    await deps.store.runTransaction({ requestId: 'r-cs', actorRole: 'network_coordinator' }, (draft) => {
      if (draft.facilities[4]) {
        draft.facilities[4].coldStorageEnabled = false;
      }
      return { result: 1, audit: { action: 'CFG', entityType: 'facility', entityId: 'FAC-E', summary: 'Disable CS' } };
    });
    const app = createApp(deps);
    const dom = new JSDOM(appHtml, { url: 'http://localhost/app' });
    const doc = dom.window.document;
    Object.defineProperty(dom.window, 'fetch', {
      value: createCustomFetch(app, {
        failRoute: '/api/dashboard',
        nonErrorReject: true,
        failPostSub: '/api/advisor/query',
      }),
      configurable: true,
    });
    Object.defineProperty(dom.window, 'scrollTo', { value: () => undefined, configurable: true });
    Object.defineProperty(dom.window, 'innerWidth', { value: 480, configurable: true });

    const ws = initWorkspace(doc, dom.window as unknown as Window);
    await ws.ready;
    expect(doc.getElementById('topbar-alert-chip')?.textContent).toContain('0 Critical');
    expect(doc.getElementById('error')?.hidden).toBe(false);

    await ws.navigate('/app/advisor');
    const advIn = doc.getElementById('adv-query') as HTMLInputElement;
    advIn.value = 'Check error path';
    advIn.closest('form')?.dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true }));
    await waitForMatch(() => !doc.getElementById('error')?.hidden);

    const sb = byId(doc, 'sidebar');
    sb.innerHTML = '';
    sb.classList.add('is-open');
    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(createAppState()).toBeDefined();
    ws.dispose();
  }, 15_000);
});
