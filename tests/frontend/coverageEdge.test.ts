import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { ApiClientError, createApiClient } from '../../public/js/app/api.js';
import { normalizePublicConfig } from '../../public/js/app/config.js';
import { createAppState } from '../../public/js/app/state.js';
import { initWorkspace } from '../../public/js/app.js';
import { closestOf, el, isDomElement } from '../../public/js/dom.js';
import { facilityLabel, formatMedicineQty, medicineLabel, medicineUnit } from '../../public/js/catalog.js';
import { renderAdvisorAnswer } from '../../public/js/render/advisorSim.js';
import { renderDemoGuideCard } from '../../public/js/render/demoGuide.js';
import { renderEmptyState, renderTableCard } from '../../public/js/render/views.js';
import { percent, safeHttpUrl } from '../../public/js/safe.js';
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
      throw new Error('Timed out waiting for DOM state');
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe('Frontend API Client, Safe Helpers & WebGL Error Branches', () => {
  it('handles JSON ErrorEnvelope, malformed non-JSON HTTP errors, and signal aborts', async () => {
    const ac = new AbortController();
    const fakeWin = {
      fetch: vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 403,
          json: () => Promise.resolve({ error: { code: 'FORBIDDEN', message: 'Denied', requestId: 'req-1' } }),
        })
        .mockResolvedValueOnce({
          ok: false,
          status: 502,
          json: () => Promise.reject(new Error('not json')),
        })
        .mockImplementationOnce((_p: string, opts?: { signal?: AbortSignal }) => {
          return new Promise((_res, rej) => {
            opts?.signal?.addEventListener('abort', () => {
              rej(new Error('aborted'));
            });
          });
        }),
    } as unknown as Window;

    const api = createApiClient(fakeWin, () => ({
      role: 'facility_pharmacist',
      facilityId: 'FAC-A',
      horizonDays: 30,
      searchQuery: '',
    }));
    await expect(api.get('/api/dashboard')).rejects.toBeInstanceOf(ApiClientError);
    await expect(api.post('/api/x', { a: 1 })).rejects.toMatchObject({ status: 502, code: 'HTTP_ERROR' });

    ac.abort();
    await expect(api.get('/api/y', ac.signal)).rejects.toMatchObject({ name: 'AbortError' });

    vi.useFakeTimers();
    const timed = api.get('/api/slow');
    vi.advanceTimersByTime(15_100);
    await expect(timed).rejects.toThrow();
    vi.useRealTimers();
  });

  it('exercises safe helpers, dom helpers, config fallback, and advisor/table render edge branches', () => {
    const dom = new JSDOM('<!doctype html><body><div id="a">hi</div></body>');
    const doc = dom.window.document;
    expect(percent(null)).toBe('N/A');
    expect(safeHttpUrl('javascript:alert(1)')).toBe('/app');
    expect(safeHttpUrl('https://medbeacon.example/x')).toBe('https://medbeacon.example/x');
    expect(isDomElement(doc.createTextNode('x'))).toBe(false);
    expect(closestOf(null, 'a')).toBeNull();
    expect(normalizePublicConfig(null).referenceDate).toBe('2026-12-08');

    let sortedKey = '';
    const emptyTbl = renderTableCard(doc, [{ key: 'k', label: 'Col', sortable: true }], [], {
      label: 'Sortable table',
      sortKey: 'k',
      onSort: (k) => {
        sortedKey = k;
      },
    });
    emptyTbl.querySelector('button')?.click();
    expect(sortedKey).toBe('k');
    expect(emptyTbl.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(renderEmptyState(doc, 'Empty', 'Nothing').querySelector('a')).toBeNull();

    const gemCard = renderAdvisorAnswer(doc, {
      answerSummary: 'Verified summary',
      keyFindings: [],
      citedMetrics: [],
      recommendedActions: [{ title: 'Open Forecasts', routePath: '/app/forecasts', rationale: 'Inspect burn' }],
      assumptions: [],
      limitations: ['Limited residuals'],
      mode: 'gemini_verified',
      notice: 'Fallback active notice',
      promptGuardTriggered: true,
    });
    expect(gemCard.textContent).toContain('AI Assisted');
    expect(gemCard.textContent).toContain('Fallback active notice');

    expect(facilityLabel('FAC-A')).toContain('District General Hospital');
    expect(facilityLabel('FAC-UNKNOWN')).toBe('FAC-UNKNOWN');
    expect(medicineLabel('MED-X')).toBe('Ceftriaxone 1g Vial');
    expect(medicineLabel('MED-UNKNOWN')).toBe('MED-UNKNOWN');
    expect(medicineUnit('MED-UNKNOWN')).toBe('units');
    expect(formatMedicineQty(12, 'MED-X')).toBe('12 vials');

    const state = createAppState();
    let seen = '';
    const unsub = state.subscribe((s) => {
      seen = s.role;
    });
    state.update({ role: 'auditor' });
    expect(seen).toBe('auditor');
    unsub();
  });

  it('renders empty-list demo scenarios gracefully without throwing', () => {
    const dom = new JSDOM('<!doctype html><body></body>');
    const doc = dom.window.document;
    const card = renderDemoGuideCard(doc, {
      referenceDate: '2026-12-08',
      horizonDays: 30,
      storeVersion: 1,
      kpis: {
        facilitiesMonitored: 6,
        medicinesTracked: 9,
        criticalStockoutAlerts: 0,
        highStockoutAlerts: 0,
        unitsAtExpiryRisk30d: 0,
        estimatedExpiryLossUsd30d: 0,
        excludedExpiredOrQuarantinedUnits: 0,
        activeRedistributionOpportunities: 0,
        approvedOrInTransitTransfers: 0,
        pendingProcurementRecommendations: 0,
        stockoutDaysAvoidedByApproved: 0,
        wastageUnitsAvoidedByApproved: 0,
      },
      facilityHealth: [],
      priorityActions: [],
      timeline: [],
      criticalForecasts: [],
      topRedistributions: [],
      topProcurements: [],
    });
    expect(card.textContent).toContain('All tracked clinics currently hold safe buffer stock');
    const btns = [...card.querySelectorAll<HTMLButtonElement>('.demo-step-btn')];
    for (const b of btns) {
      b.click();
    }
    expect(card.textContent).toContain('Test higher demand and supplier delays safely');
  });
});

describe('Frontend Workspace Filter, Validation & Multi-Route Branches', () => {
  it('covers dashboard horizon change, forecasts filters, expiry window, and unknown routes', async () => {
    const appHtml = await fs.readFile(path.resolve(process.cwd(), 'public/app.html'), 'utf8');
    const app = createApp(createTestDeps());
    const dom = new JSDOM(appHtml, { url: 'http://localhost/app' });
    const doc = dom.window.document;
    Object.defineProperty(dom.window, 'fetch', { value: createSupertestFetch(app), configurable: true });
    Object.defineProperty(dom.window, 'scrollTo', { value: () => undefined, configurable: true });

    const ws = initWorkspace(doc, dom.window as unknown as Window);
    await ws.ready;

    const horizonSel = doc.getElementById('dash-horizon') as HTMLSelectElement;
    horizonSel.value = '60';
    horizonSel.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    await waitForMatch(() => (doc.getElementById('dash-horizon') as HTMLSelectElement | null)?.value === '60');

    await ws.navigate('/app/forecasts');
    const fcUrg = doc.getElementById('fc-urg') as HTMLSelectElement;
    fcUrg.value = 'critical';
    fcUrg.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    const inspectBtn = [...doc.querySelectorAll('button')].find((b) => b.textContent === 'Inspect');
    inspectBtn?.click();

    await ws.navigate('/app/expiry');
    const expWin = doc.getElementById('exp-win') as HTMLSelectElement;
    expWin.value = '60';
    expWin.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    await waitForMatch(() => doc.body.textContent.includes('Expiring in 60 days'));

    await ws.navigate('/app/does-not-exist');
    expect(doc.body.textContent).toContain('Workspace route not found');
    ws.dispose();
  });

  it('covers inventory consumption, facility detail, advisor validation, simulate controls & reports', async () => {
    const appHtml = await fs.readFile(path.resolve(process.cwd(), 'public/app.html'), 'utf8');
    const app = createApp(createTestDeps());
    const dom = new JSDOM(appHtml, { url: 'http://localhost/app/facilities/FAC-A' });
    const doc = dom.window.document;
    Object.defineProperty(dom.window, 'fetch', { value: createSupertestFetch(app), configurable: true });
    Object.defineProperty(dom.window, 'scrollTo', { value: () => undefined, configurable: true });

    const ws = initWorkspace(doc, dom.window as unknown as Window);
    await ws.ready;
    expect(doc.body.textContent).toContain('FAC-A');

    await ws.navigate('/app/inventory');
    const qtyIn = doc.getElementById('inv-qty') as HTMLInputElement;
    const invForm = qtyIn.closest('form');
    qtyIn.value = '0';
    invForm?.dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true }));
    expect(doc.getElementById('inv-qty-err')?.hidden).toBe(false);

    qtyIn.value = '2';
    invForm?.dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true }));
    await waitForMatch(() => doc.body.textContent.includes('Recorded usage of'));

    await ws.navigate('/app/advisor');
    const advIn = doc.getElementById('adv-query') as HTMLInputElement;
    advIn.value = 'a';
    advIn.closest('form')?.dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true }));
    expect(doc.getElementById('adv-err')?.hidden).toBe(false);

    const chip = [...doc.querySelectorAll('.prompt-chips button')][0] as HTMLButtonElement | undefined;
    chip?.click();
    await waitForMatch(() => doc.body.textContent.includes('Calculated From Current Stock Data'));

    await ws.navigate('/app/simulate');
    const simShock = doc.getElementById('sim-shock') as HTMLSelectElement;
    simShock.value = '50';
    simShock.closest('form')?.dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true }));
    await waitForMatch(() => doc.body.textContent.includes('Simulated projection'));

    await ws.navigate('/app/reports');
    expect(doc.body.textContent).toContain('Reports & Activity History');
    el(doc, 'a', { attrs: { href: 'https://example.org', target: '_blank' } }).click();
    ws.dispose();
  });
});
