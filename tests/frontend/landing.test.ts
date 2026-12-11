import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';
import { initLanding } from '../../public/js/landing.js';

describe('Landing Page Plain-English Value Prop & Interactive Scenario Tabs', () => {
  it('explains platform purpose clearly and supports keyboard scenario tab navigation and pause toggle', async () => {
    const html = await fs.readFile(path.resolve(process.cwd(), 'public/index.html'), 'utf8');
    const dom = new JSDOM(html, { url: 'http://localhost/' });
    const win = dom.window as unknown as Window;
    const doc = dom.window.document;

    expect(doc.body.textContent).toContain('Keep essential medicines in stock across every clinic.');
    expect(doc.body.textContent).toContain('Available Stock');
    expect(doc.body.textContent).toContain('Suggested Transfer');
    expect(doc.body.textContent).toContain('Spot a medicine shortage');

    vi.useFakeTimers();
    const handle = initLanding(doc, win);
    const tablist = doc.getElementById('feature-tablist');
    if (!tablist) {
      throw new Error('Missing feature-tablist');
    }
    const tabs = [...tablist.querySelectorAll('[role="tab"]')] as HTMLButtonElement[];
    const pauseBtn = doc.getElementById('pause-tabs-btn') as HTMLButtonElement;

    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');

    tabs[0]?.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(tabs[1]?.getAttribute('aria-selected')).toBe('true');

    tabs[1]?.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(tabs[3]?.getAttribute('aria-selected')).toBe('true');

    tabs[3]?.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');

    tabs[0]?.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(tabs[3]?.getAttribute('aria-selected')).toBe('true');

    vi.advanceTimersByTime(6100);
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');

    pauseBtn.click();
    expect(pauseBtn.getAttribute('aria-pressed')).toBe('true');
    vi.advanceTimersByTime(6100);
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');

    handle.dispose();
    vi.useRealTimers();
  });
});
