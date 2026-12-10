import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function parseCssVars(cssText: string): Map<string, string> {
  const vars = new Map<string, string>();
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let match = re.exec(cssText);
  while (match !== null) {
    const name = match[1]?.trim() ?? '';
    const value = match[2]?.trim() ?? '';
    if (name && value) {
      vars.set(name, value);
    }
    match = re.exec(cssText);
  }
  return vars;
}

function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

function linearize(channel: number): number {
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexColor(hex);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Design System WCAG 2.2 AA Contrast & Token Ownership', () => {
  it('enforces single-owner CSS tokens and WCAG AA contrast ratios across all color pairs', async () => {
    const baseCss = await fs.readFile(path.resolve(process.cwd(), 'public/css/base.css'), 'utf8');
    const shellCss = await fs.readFile(path.resolve(process.cwd(), 'public/css/app-shell.css'), 'utf8');
    const nfCss = await fs.readFile(path.resolve(process.cwd(), 'public/css/notFound.css'), 'utf8');

    const baseVars = parseCssVars(baseCss);
    const shellVars = parseCssVars(shellCss);
    const nfVars = parseCssVars(nfCss);

    // Ensure no duplicate custom properties across base, shell, and 404 stylesheets
    for (const key of shellVars.keys()) {
      expect(baseVars.has(key)).toBe(false);
    }
    expect(nfVars.size).toBe(0);

    const allVars = new Map([...baseVars.entries(), ...shellVars.entries()]);
    const getHex = (token: string): string => {
      const val = allVars.get(token);
      if (!val?.startsWith('#')) {
        throw new Error(`Expected hex token for ${token}, got ${String(val)}`);
      }
      return val;
    };

    const textPairs: [string, string][] = [
      ['--ink', '--surface'],
      ['--ink', '--surface-2'],
      ['--ink', '--side'],
      ['--ink', '--page'],
      ['--ink-2', '--surface'],
      ['--ink-2', '--surface-2'],
      ['--muted', '--surface'],
      ['--muted', '--surface-2'],
      ['--muted', '--side'],
      ['--muted', '--page'],
      ['--on-dark', '--dark'],
      ['--ok-fg', '--ok-bg'],
      ['--info-fg', '--info-bg'],
      ['--warn-fg', '--warn-bg'],
      ['--danger-fg', '--danger-bg'],
      ['--neutral-fg', '--neutral-bg'],
      ['--sev-critical-fg', '--sev-critical-bg'],
      ['--sev-high-fg', '--sev-high-bg'],
      ['--sev-moderate-fg', '--sev-moderate-bg'],
      ['--sev-low-fg', '--sev-low-bg'],
      ['--series-observed', '--surface'],
      ['--series-forecast', '--surface'],
      ['--series-safety', '--surface'],
      ['--series-expiry', '--surface'],
      ['--series-intervention', '--surface'],
    ];

    for (const [fg, bg] of textPairs) {
      expect(contrastRatio(getHex(fg), getHex(bg))).toBeGreaterThanOrEqual(4.5);
    }

    // WCAG 1.4.11 UI border and focus ring >= 3:1
    expect(contrastRatio(getHex('--border-input'), getHex('--surface'))).toBeGreaterThanOrEqual(3.0);
    expect(contrastRatio(getHex('--line-strong'), getHex('--surface'))).toBeGreaterThanOrEqual(3.0);
    expect(contrastRatio(getHex('--line-strong'), getHex('--surface-2'))).toBeGreaterThanOrEqual(3.0);
    expect(contrastRatio(getHex('--focus'), getHex('--surface'))).toBeGreaterThanOrEqual(3.0);
  });
});
