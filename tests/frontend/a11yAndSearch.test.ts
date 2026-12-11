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

function assertUniqueLabelsAndCaptions(doc: Document): void {
  const seenFor = new Set<string>();
  for (const label of doc.querySelectorAll('label[for]')) {
    const id = label.getAttribute('for') ?? '';
    expect(seenFor.has(id)).toBe(false);
    seenFor.add(id);
    expect(doc.getElementById(id)).not.toBeNull();
  }
  for (const table of doc.querySelectorAll('table')) {
    const caption = table.querySelector('caption');
    expect(caption).not.toBeNull();
    expect((caption?.textContent ?? '').trim().length).toBeGreaterThan(0);
  }
}

function assertUniqueActionNames(doc: Document): void {
  const seenNames = new Set<string>();
  const controls = doc.querySelectorAll('tbody button, tbody a.btn-light, .action-feed a.btn-light');
  for (const control of controls) {
    const visibleText = control.textContent.trim();
    const accessibleName = (control.getAttribute('aria-label') ?? visibleText).trim();
    expect(accessibleName.toLowerCase().startsWith(visibleText.toLowerCase())).toBe(true);
    expect(seenNames.has(accessibleName)).toBe(false);
    seenNames.add(accessibleName);
  }
}

describe('Accessibility Form Labels, Table Captions, Focus Restoration & Live Search', () => {
  it('enforces unique label associations, table captions, Escape focus restoration, and non-stealing live search', async () => {
    const html = await fs.readFile(path.resolve(process.cwd(), 'public/app.html'), 'utf8');
    const app = createApp(createTestDeps());
    const dom = new JSDOM(html, { url: 'http://localhost/app' });
    const doc = dom.window.document;
    Object.defineProperty(dom.window, 'fetch', { value: createSupertestFetch(app), configurable: true });
    Object.defineProperty(dom.window, 'scrollTo', { value: () => undefined, configurable: true });

    const ws = initWorkspace(doc, dom.window as unknown as Window);
    await ws.ready;

    for (const route of [
      '/app',
      '/app/forecasts',
      '/app/inventory',
      '/app/expiry',
      '/app/redistribution',
      '/app/procurement',
      '/app/advisor',
      '/app/simulate',
      '/app/reports',
    ]) {
      await ws.navigate(route);
      assertUniqueLabelsAndCaptions(doc);
      assertUniqueActionNames(doc);
    }

    await ws.navigate('/app/advisor');
    expect(doc.querySelector('[aria-live="polite"][aria-label="Advisor response"]')).not.toBeNull();
    await ws.navigate('/app/simulate');
    expect(doc.querySelector('[aria-live="polite"][aria-label="Simulation results"]')).not.toBeNull();

    const brandBtn = doc.getElementById('brand-btn') as HTMLButtonElement;
    const quickSettings = doc.getElementById('quick-settings');
    if (!quickSettings) {
      throw new Error('Missing #quick-settings');
    }
    expect(quickSettings.getAttribute('aria-label')).toBeTruthy();
    brandBtn.click();
    expect(quickSettings.hidden).toBe(false);
    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(quickSettings.hidden).toBe(true);
    expect(doc.activeElement).toBe(brandBtn);

    const search = doc.getElementById('search') as HTMLInputElement;
    search.value = 'FAC-A';
    search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    search.value = '';
    search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));

    await ws.navigate('/app/inventory');
    const allRowsBefore = doc.querySelectorAll('tbody tr').length;
    search.focus();
    search.value = 'MED';
    search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    search.value = 'LOT-CX-2602';
    search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));

    await new Promise((resolve) => setTimeout(resolve, 260));
    const filteredText = doc.getElementById('view')?.textContent ?? '';
    expect(filteredText).toContain('LOT-CX-2602');
    expect(doc.querySelectorAll('tbody tr').length).toBeLessThan(allRowsBefore);
    expect(doc.activeElement).toBe(search);

    search.value = 'MED-X';
    search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    ws.dispose();
  }, 15_000);
});
