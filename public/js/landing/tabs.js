// @ts-check
/**
 * Accessible WAI-ARIA auto-rotating feature tablist with keyboard arrows and pause/play toggle.
 */

import { queryAll } from '../dom.js';

const ROTATE_INTERVAL_MS = 6000;

/**
 * @param {HTMLElement[]} tabs
 * @param {Document} doc
 * @param {number} targetIndex
 * @param {boolean} running
 * @returns {void}
 */
function activateTab(tabs, doc, targetIndex, running) {
  tabs.forEach((tab, idx) => {
    const selected = idx === targetIndex;
    tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    tab.tabIndex = selected ? 0 : -1;
    tab.classList.toggle('is-running', selected && running);
    const panelId = tab.getAttribute('aria-controls');
    const panel = panelId ? doc.getElementById(panelId) : null;
    if (panel) {
      panel.hidden = !selected;
    }
  });
}

/**
 * @param {string} key
 * @param {number} current
 * @param {number} count
 * @returns {number | null}
 */
function resolveKeyIndex(key, current, count) {
  if (key === 'ArrowRight' || key === 'ArrowDown') {
    return (current + 1) % count;
  }
  if (key === 'ArrowLeft' || key === 'ArrowUp') {
    return (current - 1 + count) % count;
  }
  if (key === 'Home') {
    return 0;
  }
  return key === 'End' ? count - 1 : null;
}

/**
 * @param {HTMLElement[]} tabs
 * @param {(idx: number, moveFocus: boolean) => void} select
 * @param {AbortSignal} signal
 * @returns {void}
 */
function bindTabListeners(tabs, select, signal) {
  tabs.forEach((tab, idx) => {
    tab.addEventListener(
      'click',
      () => {
        select(idx, false);
      },
      { signal },
    );
    tab.addEventListener(
      'keydown',
      (evt) => {
        const next = resolveKeyIndex(evt.key, idx, tabs.length);
        if (next !== null) {
          evt.preventDefault();
          select(next, true);
        }
      },
      { signal },
    );
  });
}

/**
 * @param {HTMLElement} pauseBtn
 * @param {boolean} running
 * @returns {void}
 */
function syncPauseButton(pauseBtn, running) {
  pauseBtn.setAttribute('aria-pressed', running ? 'false' : 'true');
  pauseBtn.textContent = running ? 'Pause rotation' : 'Resume rotation';
}

/**
 * Initializes the feature tablist with accessible rotation and pause button.
 * @param {HTMLElement} tablist
 * @param {HTMLElement} pauseBtn
 * @param {Document} doc
 * @param {Window} win
 * @param {AbortSignal} signal
 * @returns {void}
 */
export function initFeatureTabs(tablist, pauseBtn, doc, win, signal) {
  const tabs = queryAll(tablist, '[role="tab"]');
  if (tabs.length === 0) {
    return;
  }
  let activeIndex = 0;
  let running = !win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let timerId = 0;

  const resetTimer = () => {
    win.clearInterval(timerId);
    if (running) {
      timerId = win.setInterval(() => {
        activeIndex = (activeIndex + 1) % tabs.length;
        activateTab(tabs, doc, activeIndex, running);
      }, ROTATE_INTERVAL_MS);
    }
  };
  /** @param {number} idx @param {boolean} moveFocus */
  const select = (idx, moveFocus) => {
    activeIndex = idx;
    activateTab(tabs, doc, activeIndex, running);
    if (moveFocus) {
      tabs[activeIndex]?.focus();
    }
    resetTimer();
  };

  bindTabListeners(tabs, select, signal);
  pauseBtn.addEventListener(
    'click',
    () => {
      running = !running;
      syncPauseButton(pauseBtn, running);
      activateTab(tabs, doc, activeIndex, running);
      resetTimer();
    },
    { signal },
  );
  signal.addEventListener('abort', () => win.clearInterval(timerId));
  syncPauseButton(pauseBtn, running);
  activateTab(tabs, doc, activeIndex, running);
  resetTimer();
}
