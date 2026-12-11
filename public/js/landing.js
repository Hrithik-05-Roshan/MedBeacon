// @ts-check
/**
 * Public landing page bootstrapper.
 */

import { byId } from './dom.js';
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
 * Initializes landing page interactive scenario tabs.
 * @param {Document} doc
 * @param {Window} win
 * @returns {{ dispose: () => void }}
 */
export function initLanding(doc, win) {
  const controller = createWindowAbortController(win);
  const tablist = doc.getElementById('feature-tablist');
  const pauseBtn = doc.getElementById('pause-tabs-btn');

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
