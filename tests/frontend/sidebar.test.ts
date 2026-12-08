import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';
import { getShellElements } from '../../public/js/app/elements.js';
import { createAppState } from '../../public/js/app/state.js';
import { bindSidebar } from '../../public/js/app/sidebar.js';
import { clearFieldError, createStatusNotifier, setFieldError } from '../../public/js/app/status.js';
import { lookup, percent, safeHttpUrl, sanitizeCsvCell, str } from '../../public/js/safe.js';

describe('Sidebar Shortcuts, Inert Drawer Trap, Safe Helpers & Status Notifications', () => {
  it('supports Ctrl/Cmd+K, Escape, quick settings popover, and mobile drawer inert trapping', async () => {
    const html = await fs.readFile(path.resolve(process.cwd(), 'public/app.html'), 'utf8');
    const dom = new JSDOM(html, { url: 'http://localhost/app' });
    const doc = dom.window.document;
    const win = dom.window as unknown as Window;
    const els = getShellElements(doc);
    const state = createAppState();
    const ac = new dom.window.AbortController();
    const onReload = vi.fn();
    const onReset = vi.fn();

    bindSidebar(els, state, doc, win, { onReload, onReset, signal: ac.signal });

    // Quick settings toggle & role change
    els.brandBtn.click();
    expect(els.quickSettings.hidden).toBe(false);
    els.qsRole.value = 'facility_pharmacist';
    els.qsRole.dispatchEvent(new dom.window.Event('change'));
    expect(state.get().role).toBe('facility_pharmacist');
    expect(els.qsFacility.disabled).toBe(false);
    expect(onReload).toHaveBeenCalledTimes(1);

    // Escape closes quick settings popover
    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(els.quickSettings.hidden).toBe(true);

    // Mobile drawer sets inert on background landmarks and traps Tab
    els.drawerToggle.click();
    expect(els.sidebar.classList.contains('is-open')).toBe(true);
    expect(els.main.inert).toBe(true);
    expect(els.mobilebar.inert).toBe(true);

    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(els.sidebar.classList.contains('is-open')).toBe(false);
    expect(els.main.inert).toBe(false);

    // Ctrl+K focuses search bar
    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    expect(doc.activeElement).toBe(els.search);

    els.search.value = 'MED-X';
    els.search.dispatchEvent(new dom.window.Event('input'));
    expect(state.get().searchQuery).toBe('med-x');

    doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(els.search.value).toBe('');

    // Status toast & inline field error helpers
    vi.useFakeTimers();
    const notifier = createStatusNotifier(win, els, ac.signal);
    notifier.announce('Saved transfer');
    expect(els.status.hidden).toBe(false);
    vi.advanceTimersByTime(6100);
    expect(els.status.hidden).toBe(true);

    notifier.showError('Denied', 'req-12');
    expect(els.error.hidden).toBe(false);
    expect(els.errorText.textContent).toContain('req-12');
    els.errorDismissBtn.click();
    expect(els.error.hidden).toBe(true);

    const errEl = doc.createElement('p');
    errEl.id = 'f-err';
    setFieldError(els.search, errEl, 'Bad input');
    expect(els.search.getAttribute('aria-invalid')).toBe('true');
    expect(els.search.getAttribute('aria-describedby')).toBe('f-err');
    clearFieldError(els.search, errEl);
    expect(els.search.getAttribute('aria-invalid')).toBeNull();

    vi.useRealTimers();
    ac.abort();
  });

  it('guards prototype pollution, XSS URLs, and CSV injection in safe.js', () => {
    expect(lookup({ ok: 'yes' }, 'constructor', 'fallback')).toBe('fallback');
    expect(lookup({ ok: 'yes' }, 'ok', 'fallback')).toBe('yes');
    expect(safeHttpUrl('javascript:alert(1)')).toBe('/app');
    expect(safeHttpUrl('/app/forecasts')).toBe('/app/forecasts');
    expect(safeHttpUrl('https://example.org/test')).toBe('https://example.org/test');
    expect(sanitizeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(percent(0.25)).toBe('25%');
    expect(percent(null)).toBe('N/A');
    expect(str(42)).toBe('42');
  });
});
