import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { buildNetworkIntelligenceSnapshot } from '../../src/domain/intelligence.js';
import { initWorkspace } from '../../public/js/app.js';
import { el } from '../../public/js/dom.js';
import { initLanding } from '../../public/js/landing.js';
import { initSkyCanvas } from '../../public/js/landing/clouds.js';
import { renderForecastTrajectoryChart } from '../../public/js/render/charts.js';
import { createIcon } from '../../public/js/render/icons.js';
import { renderExplanationBlock, renderProfileCard } from '../../public/js/render/parts.js';
import { renderTableCard } from '../../public/js/render/views.js';
import { renderRedistributionContent } from '../../public/js/render/workspaces.js';
import type { StockoutForecast } from '../../public/js/types.js';
import { createTestDeps } from '../helpers/appFixtures.js';

function createSupertestFetch(app: ReturnType<typeof createApp>, failPosts = false) {
  return async (input: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    const method = (init?.method ?? 'GET').toLowerCase();
    if (failPosts && method === 'post') {
      return {
        ok: false,
        status: 500,
        json: () => Promise.resolve({ error: { code: 'INTERNAL', message: 'Forced 500', requestId: 'r-err' } }),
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

async function waitForMatch(check: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for match');
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe('Final UI Branch Closure: Sidebar Tab Trap, Router Clicks, Clouds & Action Errors', () => {
  it('covers mobile drawer Tab/Shift+Tab focus trap, Escape closing drawer & desktop Ctrl+K', async () => {
    const appHtml = await fs.readFile(path.resolve(process.cwd(), 'public/app.html'), 'utf8');
    const app = createApp(createTestDeps());
    const dom = new JSDOM(appHtml, { url: 'http://localhost/app' });
    const doc = dom.window.document;
    Object.defineProperty(dom.window, 'fetch', { value: createSupertestFetch(app), configurable: true });
    Object.defineProperty(dom.window, 'scrollTo', { value: () => undefined, configurable: true });
    Object.defineProperty(dom.window, 'innerWidth', { value: 480, configurable: true });

    const ws = initWorkspace(doc, dom.window as unknown as Window);
    await ws.ready;

    doc.getElementById('drawer-toggle')?.click();
    expect(doc.getElementById('sidebar')?.classList.contains('is-open')).toBe(true);

    const links = [...(doc.getElementById('sidebar')?.querySelectorAll('a[href], button:not(:disabled)') ?? [])];
    const first = links[0] as HTMLElement;
    const last = links[links.length - 1] as HTMLElement;
    first.focus();
    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
    expect(doc.activeElement).toBe(last);
    last.focus();
    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: false, bubbles: true }));
    expect(doc.activeElement).toBe(first);

    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(doc.getElementById('sidebar')?.classList.contains('is-open')).toBe(false);

    Object.defineProperty(dom.window, 'innerWidth', { value: 1280, configurable: true });
    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    expect(doc.activeElement).toBe(doc.getElementById('search'));

    const link = el(doc, 'a', { attrs: { href: '/app/inventory/' } });
    const span = el(doc, 'span', { text: 'Go' });
    link.appendChild(span);
    doc.body.appendChild(link);
    span.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await waitForMatch(() => doc.body.textContent.includes('Inventory & Facilities'));
    await ws.navigate('/app/inventory');
    ws.dispose();
  }, 15_000);

  it('covers bootstrap fetch error catch, failing action POST catches across all interactive views', async () => {
    const appHtml = await fs.readFile(path.resolve(process.cwd(), 'public/app.html'), 'utf8');
    const app = createApp(createTestDeps());
    const dom = new JSDOM(appHtml, { url: 'http://localhost/app' });
    const doc = dom.window.document;
    Object.defineProperty(dom.window, 'fetch', { value: createSupertestFetch(app, true), configurable: true });
    Object.defineProperty(dom.window, 'scrollTo', { value: () => undefined, configurable: true });

    const ws = initWorkspace(doc, dom.window as unknown as Window);
    await ws.ready;

    await ws.navigate('/app/inventory');
    (doc.getElementById('inv-qty') as HTMLInputElement)
      .closest('form')
      ?.dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true }));
    await waitForMatch(() => !doc.getElementById('error')?.hidden);

    await ws.navigate('/app/redistribution?medicine=MED-X');
    [...doc.querySelectorAll('button')].find((b) => b.textContent === 'Propose Transfer')?.click();
    await waitForMatch(() => !doc.getElementById('error')?.hidden);

    await ws.navigate('/app/procurement');
    [...doc.querySelectorAll('button')].find((b) => b.textContent === 'Create Simulated PO')?.click();
    await waitForMatch(() => !doc.getElementById('error')?.hidden);

    await ws.navigate('/app/simulate');
    doc
      .getElementById('sim-shock')
      ?.closest('form')
      ?.dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true }));
    await waitForMatch(() => !doc.getElementById('error')?.hidden);
    ws.dispose();
  }, 15_000);

  it('covers chart toggle back, explanation constraints & failed donor constraints', () => {
    const dom = new JSDOM('<!doctype html><body><main id="main"></main></body>');
    const doc = dom.window.document;
    const snap = buildNetworkIntelligenceSnapshot(createSeedDataset(), 30, 1);
    const fc = structuredClone(snap.forecasts[0]) as unknown as StockoutForecast;
    const chart = renderForecastTrajectoryChart(doc, { title: 'Test', subtitle: 'Sub', forecast: fc });
    const toggle = chart.querySelector('button');
    toggle?.click();
    toggle?.click();
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');

    expect(createIcon(doc, 'unknown-icon')).toBeDefined();
    expect(
      renderTableCard(doc, [{ key: 'a', label: 'A', sortable: true }], [['1']], {
        label: 'Sort desc',
        sortKey: 'a',
        sortDir: 'descending',
        onSort: () => undefined,
      }),
    ).toBeDefined();
    expect(
      renderExplanationBlock(doc, {
        summary: 'S',
        whatDetected: 'W',
        entityContext: 'E',
        triggeredDrivers: ['D'],
        urgencyLabel: 'HIGH',
        preferredAction: 'A',
        rationale: 'R',
        alternativesAndConstraints: ['Alt 1'],
        estimatedImpact: 'Imp',
        assumptions: ['Assump'],
      }).textContent,
    ).toContain('D');
    expect(
      renderExplanationBlock(doc, {
        summary: 'S',
        whatDetected: 'W',
        entityContext: 'E',
        triggeredDrivers: [],
        urgencyLabel: 'LOW',
        preferredAction: 'A',
        rationale: 'R',
        alternativesAndConstraints: [],
        estimatedImpact: 'Imp',
        assumptions: [],
      }).querySelector('ul'),
    ).toBeNull();
    expect(
      renderProfileCard(doc, {
        badge: { label: 'OK', tone: 'ok', icon: 'check' },
        title: 'NoActions',
        subtitle: 'Sub',
        stats: [{ label: 'Qty', value: '10' }],
        bodyNodes: [],
      }).querySelector('.toolbar'),
    ).toBeNull();

    const cand = structuredClone(snap.redistributionPlan.candidates[0]);
    if (!cand) {
      throw new Error('Missing candidate');
    }
    const redisp = renderRedistributionContent(doc, {
      candidates: [{ ...cand, constraints: [{ constraint: 'Route', passed: false, detail: 'Blocked' }] }],
      transfers: [],
      canPropose: true,
      canApprove: true,
      onPropose: () => undefined,
      onTransition: () => undefined,
    });
    expect(redisp.textContent).toContain('WARN');
    initLanding(doc, dom.window as unknown as Window).dispose();
  });

  it('covers WebGL uniform null, canvas zero resize & intersection offscreen toggle', () => {
    let ioCb: IntersectionObserverCallback | undefined;
    const fakeGl = {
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
      deleteShader: () => undefined,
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
      getUniformLocation: () => null,
      viewport: () => undefined,
      uniform1f: () => undefined,
      drawArrays: () => undefined,
    };
    const c = {
      width: 0,
      height: 0,
      clientWidth: 0,
      clientHeight: 0,
      getContext: () => fakeGl,
    } as unknown as HTMLCanvasElement;
    const ac = new AbortController();
    const fakeWin = {
      matchMedia: () => ({ matches: false }),
      requestAnimationFrame: vi.fn().mockReturnValue(1),
      cancelAnimationFrame: vi.fn(),
      IntersectionObserver: class {
        constructor(cb: IntersectionObserverCallback) {
          ioCb = cb;
        }
        observe() {
          return undefined;
        }
        disconnect() {
          return undefined;
        }
      },
    } as unknown as Window;
    initSkyCanvas(c, fakeWin, ac.signal);
    ioCb?.([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
    ioCb?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    ac.abort();
  });
});
