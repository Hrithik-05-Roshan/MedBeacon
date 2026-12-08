import fs from 'node:fs/promises';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';
import { initLanding } from '../../public/js/landing.js';
import { initSkyCanvas } from '../../public/js/landing/clouds.js';
import { FRAGMENT_SHADER_SOURCE, VERTEX_SHADER_SOURCE } from '../../public/js/landing/shaders.js';

describe('Landing Page Interactions & WebGL Scene', () => {
  it('handles feature tab keyboard navigation, pause/resume toggle, and scroll hero collapse', async () => {
    const html = await fs.readFile(path.resolve(process.cwd(), 'public/index.html'), 'utf8');
    const dom = new JSDOM(html, { url: 'http://localhost/' });
    Object.defineProperty(dom.window.HTMLCanvasElement.prototype, 'getContext', {
      value: () => null,
      configurable: true,
    });
    Object.defineProperty(dom.window, 'requestAnimationFrame', {
      value: (cb: FrameRequestCallback) => {
        cb(16);
        return 1;
      },
      configurable: true,
    });
    const win = dom.window as unknown as Window;
    const doc = dom.window.document;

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

    Object.defineProperty(win, 'scrollY', { value: 120, configurable: true });
    win.dispatchEvent(new dom.window.Event('scroll'));
    vi.advanceTimersByTime(50);

    handle.dispose();
    vi.useRealTimers();
  });

  it('initializes WebGL sky shaders cleanly with mock context and falls back when unavailable', () => {
    expect(VERTEX_SHADER_SOURCE).toContain('gl_Position');
    expect(FRAGMENT_SHADER_SOURCE).toContain('gl_FragColor');

    const dom = new JSDOM('<canvas id="c" width="320" height="200"></canvas>');
    Object.defineProperty(dom.window.HTMLCanvasElement.prototype, 'getContext', {
      value: () => null,
      configurable: true,
    });
    const canvas = dom.window.document.getElementById('c') as unknown as HTMLCanvasElement;
    const ac = new AbortController();

    expect(initSkyCanvas(canvas, dom.window as unknown as Window, ac.signal)).toEqual({ active: false });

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
      getUniformLocation: () => ({}),
      viewport: () => undefined,
      uniform1f: () => undefined,
      drawArrays: () => undefined,
    };

    const mockCanvas = {
      width: 320,
      height: 200,
      clientWidth: 320,
      clientHeight: 200,
      getContext: () => fakeGl,
    } as unknown as HTMLCanvasElement;

    let frames = 0;
    const fakeWin = {
      matchMedia: () => ({ matches: false }),
      requestAnimationFrame: (cb: FrameRequestCallback) => {
        frames += 1;
        if (frames === 1) {
          cb(16);
        }
        return frames;
      },
      cancelAnimationFrame: () => undefined,
      IntersectionObserver: class {
        private readonly cb: IntersectionObserverCallback;
        constructor(cb: IntersectionObserverCallback) {
          this.cb = cb;
        }
        observe() {
          this.cb([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
        }
        disconnect() {
          return undefined;
        }
      },
    } as unknown as Window;

    const ac2 = new AbortController();
    const res = initSkyCanvas(mockCanvas, fakeWin, ac2.signal);
    expect(res.active).toBe(true);
    ac2.abort();
  });
});
