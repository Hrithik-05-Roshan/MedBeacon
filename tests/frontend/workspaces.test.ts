import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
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

async function waitForMatch(check: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for DOM update.');
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe('Interactive End-to-End Workspace Flows & XSS Resistance', () => {
  it('executes redistribution proposal/approval, procurement PO creation, advisor Q&A, simulation, and XSS-safe rendering', async () => {
    const appHtml = await fs.readFile(path.resolve(process.cwd(), 'public/app.html'), 'utf8');
    const deps = createTestDeps();
    const app = createApp(deps);
    const dom = new JSDOM(appHtml, { url: 'http://localhost/app' });
    const doc = dom.window.document;
    Object.defineProperty(dom.window, 'fetch', { value: createSupertestFetch(app), configurable: true });
    Object.defineProperty(dom.window, 'scrollTo', { value: () => undefined, configurable: true });

    const ws = initWorkspace(doc, dom.window as unknown as Window);
    await ws.ready;

    expect(doc.body.textContent).toContain('Supply Overview');
    expect(doc.body.textContent).toContain('Demo Mode · Sample Data');
    expect(doc.getElementById('topbar-alert-chip')?.textContent).toContain('Critical');

    const scenarioBtns = [...doc.querySelectorAll<HTMLButtonElement>('.demo-step-btn')];
    expect(scenarioBtns).toHaveLength(4);
    for (const btn of scenarioBtns) {
      btn.click();
      expect(btn.getAttribute('aria-pressed')).toBe('true');
    }

    await ws.navigate('/app/redistribution');
    const proposeBtn = [...doc.querySelectorAll('button')].find((b) => b.textContent === 'Propose Transfer');
    expect(proposeBtn).toBeDefined();
    proposeBtn?.click();

    await waitForMatch(() => [...doc.querySelectorAll('button')].some((b) => b.textContent === 'Approve'));
    const approveBtn = [...doc.querySelectorAll('button')].find((b) => b.textContent === 'Approve');
    approveBtn?.click();
    await waitForMatch(() => doc.body.textContent.includes('transitioned to approved'));
    expect(deps.store.getSnapshot().transfers[0]?.status).toBe('approved');

    await ws.navigate('/app/procurement');
    const poBtn = [...doc.querySelectorAll('button')].find((b) => b.textContent === 'Create Order Draft');
    expect(poBtn).toBeDefined();
    poBtn?.click();
    await waitForMatch(() => doc.body.textContent.includes('Created demo order draft'));
    expect(deps.store.getSnapshot().purchaseOrders.length).toBeGreaterThan(1);

    await ws.navigate('/app/advisor');
    const advInput = doc.getElementById('adv-query') as HTMLInputElement;
    advInput.value = '<img src=x onerror=alert(1)> Why is Medicine X running out at Facility A?';
    const advForm = advInput.closest('form');
    if (!advForm) {
      throw new Error('Missing advisor form');
    }
    advForm.dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true }));
    await waitForMatch(() => doc.body.textContent.includes('FAC-A'));
    expect(doc.querySelector('img[src="x"]')).toBeNull();
    expect(doc.body.textContent).toContain('FAC-A');

    const beforeStoreVersion = deps.store.version;
    await ws.navigate('/app/simulate');
    expect(doc.body.textContent).toContain('Simulated projection');
    expect(deps.store.version).toBe(beforeStoreVersion);

    const resetBtn = doc.getElementById('reset-demo-btn');
    resetBtn?.click();
    await waitForMatch(() => deps.store.getSnapshot().transfers.length === 0);
    expect(deps.store.getSnapshot().transfers).toHaveLength(0);

    ws.dispose();
  });
});
