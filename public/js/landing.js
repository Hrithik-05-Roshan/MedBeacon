// @ts-check
/**
 * Public landing page bootstrapper.
 */

import { byId } from './dom.js';
import { initSkyCanvas } from './landing/clouds.js';
import { initHeroCollapse } from './landing/hero.js';
import { initFeatureTabs } from './landing/tabs.js';

/**
 * Creates an AbortController in the target Window realm when available (required by jsdom).
 * @param {Window} win
 * @returns {AbortController}
 */
function createWindowAbortController(win) {
  const winRecord = /** @type {{ AbortController?: typeof AbortController }} */ (/** @type {unknown} */ (win));
  const Ctor = typeof winRecord.AbortController === 'function' ? winRecord.AbortController : AbortController;
  return new Ctor();
}

/**
 * Initializes landing canvas backdrop, hero collapse, and interactive feature tabs.
 * @param {Document} doc
 * @param {Window} win
 * @returns {{ dispose: () => void }}
 */
export function initLanding(doc, win) {
  const controller = createWindowAbortController(win);
  const canvas = doc.getElementById('hero-canvas');
  const heroFrame = doc.getElementById('hero-frame');
  const tablist = doc.getElementById('feature-tablist');
  const pauseBtn = doc.getElementById('pause-tabs-btn');

  if (canvas && canvas.tagName === 'CANVAS') {
    initSkyCanvas(/** @type {HTMLCanvasElement} */ (canvas), win, controller.signal);
  }
  if (heroFrame) {
    initHeroCollapse(heroFrame, win, controller.signal);
  }
  if (tablist && pauseBtn) {
    initFeatureTabs(tablist, pauseBtn, doc, win, controller.signal);
  } else {
    byId(doc, 'main');
  }

  return {
    dispose: () => {
      controller.abort();
    },
  };
}

if (typeof document !== 'undefined' && typeof window !== 'undefined' && document.getElementById('hero-frame')) {
  initLanding(document, window);
}
