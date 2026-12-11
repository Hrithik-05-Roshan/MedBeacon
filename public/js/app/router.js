// @ts-check
/**
 * History API client router (/app/*) with active nav state, title sync,
 * and focus management moving to the newly rendered page h1.
 */

import { closestOf, isDomElement, queryAll } from '../dom.js';

/**
 * Normalizes /app/* pathnames stripping trailing slash except root /app.
 * @param {string} pathname
 * @returns {string}
 */
export function normalizeAppPath(pathname) {
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

/**
 * Synchronizes aria-current="page" across sidebar links matching active path.
 * @param {HTMLElement} sidebar
 * @param {string} pathname
 * @returns {void}
 */
function syncNavAriaCurrent(sidebar, pathname) {
  const normalized = normalizeAppPath(pathname);
  for (const link of queryAll(sidebar, 'a[data-route]')) {
    const route = String(link.getAttribute('data-route'));
    const active =
      route === '/app' ? normalized === '/app' : normalized === route || normalized.startsWith(`${route}/`);
    if (active) {
      link.setAttribute('aria-current', 'page');
      link.closest('details')?.setAttribute('open', '');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

/**
 * Moves keyboard focus to the new route's primary h1 without jumping scroll position.
 * @param {HTMLElement} viewEl
 * @param {Window} win
 * @returns {void}
 */
export function focusRouteHeading(viewEl, win) {
  const heading = viewEl.querySelector('h1');
  if (isDomElement(heading)) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  win.scrollTo?.(0, 0);
}

/**
 * Creates History API client router bound to document clicks and popstate.
 * @param {Document} doc
 * @param {Window} win
 * @param {HTMLElement} sidebar
 * @param {(pathWithSearch: string) => Promise<void>} onNavigate
 * @param {AbortSignal} signal
 */
export function createRouter(doc, win, sidebar, onNavigate, signal) {
  /**
   * @param {string} rawTarget
   * @param {boolean} push
   * @returns {Promise<void>}
   */
  async function navigate(rawTarget, push) {
    const url = new URL(rawTarget, win.location.origin);
    const full = `${normalizeAppPath(url.pathname)}${url.search}`;
    if (push && full !== `${normalizeAppPath(win.location.pathname)}${win.location.search}`) {
      win.history.pushState({}, '', full);
    }
    syncNavAriaCurrent(sidebar, url.pathname);
    await onNavigate(full);
  }

  doc.addEventListener(
    'click',
    (evt) => {
      const anchor = closestOf(evt.target, 'a[href^="/app"]');
      if (!anchor || anchor.tagName !== 'A') {
        return;
      }
      if (evt.metaKey || evt.ctrlKey || evt.shiftKey || evt.altKey) {
        return;
      }
      evt.preventDefault();
      void navigate(String(anchor.getAttribute('href')), true);
    },
    { signal },
  );

  win.addEventListener(
    'popstate',
    () => {
      void navigate(`${win.location.pathname}${win.location.search}`, false);
    },
    { signal },
  );

  return { navigate };
}
