import fs from 'node:fs/promises';
import path from 'node:path';
import axe from 'axe-core';
import { JSDOM } from 'jsdom';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { initLanding } from '../../public/js/landing.js';
import { initWorkspace } from '../../public/js/app.js';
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

async function runAxeAudit(dom: JSDOM): Promise<void> {
  const results = await axe.run(dom.window.document.documentElement as unknown as Element, {
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(results.violations).toEqual([]);
}

describe('WCAG 2.2 AA Accessibility (axe-core)', () => {
  it('passes axe-core with zero violations on landing and 404 HTML pages', async () => {
    const indexHtml = await fs.readFile(path.resolve(process.cwd(), 'public/index.html'), 'utf8');
    const landingDom = new JSDOM(indexHtml, { url: 'http://localhost/' });
    Object.defineProperty(landingDom.window.HTMLCanvasElement.prototype, 'getContext', {
      value: () => null,
      configurable: true,
    });
    const landingHandle = initLanding(landingDom.window.document, landingDom.window as unknown as Window);
    await runAxeAudit(landingDom);
    landingHandle.dispose();

    const notFoundHtml = await fs.readFile(path.resolve(process.cwd(), 'public/404.html'), 'utf8');
    const nfDom = new JSDOM(notFoundHtml, { url: 'http://localhost/missing' });
    await runAxeAudit(nfDom);
  });

  it('passes axe-core with zero violations across every /app/* workspace route and open controls', async () => {
    const appHtml = await fs.readFile(path.resolve(process.cwd(), 'public/app.html'), 'utf8');
    const app = createApp(createTestDeps());
    const dom = new JSDOM(appHtml, { url: 'http://localhost/app' });
    Object.defineProperty(dom.window, 'fetch', { value: createSupertestFetch(app), configurable: true });
    Object.defineProperty(dom.window, 'scrollTo', { value: () => undefined, configurable: true });

    const workspace = initWorkspace(dom.window.document, dom.window as unknown as Window);
    await workspace.ready;

    const routes = [
      '/app',
      '/app/forecasts',
      '/app/inventory',
      '/app/facilities/FAC-A',
      '/app/expiry',
      '/app/redistribution',
      '/app/procurement',
      '/app/advisor',
      '/app/simulate',
      '/app/reports',
      '/app/methodology',
    ];

    for (const route of routes) {
      await workspace.navigate(route);
      expect(dom.window.document.querySelectorAll('main h1')).toHaveLength(1);
      await runAxeAudit(dom);
    }

    await workspace.navigate('/app/forecasts');
    const chartToggle = dom.window.document.querySelector('.chart-head button');
    if (chartToggle instanceof dom.window.HTMLButtonElement) {
      chartToggle.click();
    }
    const drawerBtn = dom.window.document.getElementById('drawer-toggle');
    if (drawerBtn instanceof dom.window.HTMLButtonElement) {
      drawerBtn.click();
    }
    await runAxeAudit(dom);
    workspace.dispose();
  }, 45_000);
});
