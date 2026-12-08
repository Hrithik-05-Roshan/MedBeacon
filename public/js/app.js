// @ts-check
/**
 * MedBeacon Workspace application bootstrapper (public/app.html).
 * Injects Document and Window cleanly for browser runtime and jsdom unit tests.
 */

import { createApiClient } from './app/api.js';
import { normalizePublicConfig } from './app/config.js';
import { getShellElements } from './app/elements.js';
import { createRouter, focusRouteHeading } from './app/router.js';
import { buildBreadcrumbs, matchRoute } from './app/routes.js';
import { bindSidebar, syncRoleLabels } from './app/sidebar.js';
import { createAppState } from './app/state.js';
import { createStatusNotifier } from './app/status.js';
import { clearNode } from './dom.js';
import { renderBreadcrumb, renderEmptyState, renderLoadingSkeleton } from './render/views.js';
import { errorMessage } from './safe.js';

const SEARCH_DEBOUNCE_MS = 120;
const SEARCHABLE_ROUTES = new Set(['/app/forecasts', '/app/inventory', '/app/expiry', '/app/reports']);

/**
 * @typedef {object} ShellRendererDeps
 * @property {Document} doc
 * @property {Window} win
 * @property {import('./app/elements.js').ShellElements} els
 * @property {import('./app/contextTypes.js').ApiClient} api
 * @property {import('./app/contextTypes.js').AppStateStore} state
 * @property {import('./app/contextTypes.js').StatusNotifier} status
 * @property {AbortSignal} signal
 * @property {(critical: number, high: number) => void} updateAlertChip
 * @property {(path: string) => void} setActivePath
 */

/**
 * @typedef {object} ShellInteractionDeps
 * @property {import('./app/elements.js').ShellElements} els
 * @property {import('./app/contextTypes.js').AppStateStore} state
 * @property {import('./app/contextTypes.js').ApiClient} api
 * @property {import('./app/contextTypes.js').StatusNotifier} status
 * @property {Document} doc
 * @property {Window} win
 * @property {AbortSignal} signal
 * @property {() => string} getActivePath
 * @property {(pathWithSearch: string, options?: { preserveFocus?: boolean }) => Promise<void>} renderPath
 */

/** @param {Window} win @returns {AbortController} */
function createWindowAbortController(win) {
  const winRecord = /** @type {{ AbortController?: typeof AbortController }} */ (/** @type {unknown} */ (win));
  const Ctor = typeof winRecord.AbortController === 'function' ? winRecord.AbortController : AbortController;
  return new Ctor();
}

/**
 * @param {Window} win
 * @param {AbortSignal} parentSignal
 * @returns {AbortController}
 */
function createLinkedNavController(win, parentSignal) {
  const navCtrl = createWindowAbortController(win);
  if (parentSignal.aborted) {
    navCtrl.abort();
  } else {
    parentSignal.addEventListener('abort', () => navCtrl.abort(), { once: true });
  }
  return navCtrl;
}

/**
 * @param {Document} doc
 * @param {import('./app/elements.js').ShellElements} els
 * @param {string} pathname
 */
function paintMissingRoute(doc, els, pathname) {
  clearNode(els.view);
  els.view.appendChild(
    renderEmptyState(doc, 'Workspace route not found', `Unknown view: ${pathname}`, 'Return to Command Center', '/app'),
  );
  els.view.setAttribute('aria-busy', 'false');
}

/**
 * @param {ShellRendererDeps} ctx
 * @param {AbortController} navCtrl
 * @param {URL} url
 * @param {import('./app/routes.js').MatchedRoute} matched
 * @param {{ isCurrent: () => boolean; reloadCurrent: () => void; preserveFocus?: boolean }} routeHooks
 * @returns {Promise<void>}
 */
async function executeMatchedRoute(ctx, navCtrl, url, matched, routeHooks) {
  renderBreadcrumb(ctx.els.breadcrumb, ctx.doc, buildBreadcrumbs(url.pathname, matched));
  ctx.doc.title = `${matched.title} — MedBeacon`;
  try {
    await matched.handler({
      ...ctx,
      signal: navCtrl.signal,
      onReload: routeHooks.reloadCurrent,
      viewEl: ctx.els.view,
      url,
    });
    if (routeHooks.isCurrent() && !routeHooks.preserveFocus) {
      focusRouteHeading(ctx.els.view, ctx.win);
    }
  } catch (err) {
    if (routeHooks.isCurrent() && !navCtrl.signal.aborted) {
      ctx.status.showError(errorMessage(err, 'Unable to load workspace view.'));
    }
  } finally {
    if (routeHooks.isCurrent()) {
      ctx.els.view.setAttribute('aria-busy', 'false');
    }
  }
}

/**
 * @param {ShellRendererDeps} ctx
 * @returns {(pathWithSearch: string, options?: { preserveFocus?: boolean }) => Promise<void>}
 */
function createViewRenderer(ctx) {
  const { doc, win, els, status } = ctx;
  let navSeq = 0;
  /** @type {AbortController | null} */
  let activeNavAbort = null;

  /** @param {string} pathWithSearch @param {{ preserveFocus?: boolean }} [options] @returns {Promise<void>} */
  async function renderPath(pathWithSearch, options = {}) {
    navSeq += 1;
    const seq = navSeq;
    activeNavAbort?.abort();
    const navCtrl = createLinkedNavController(win, ctx.signal);
    activeNavAbort = navCtrl;
    ctx.setActivePath(pathWithSearch);
    const url = new URL(pathWithSearch, win.location.origin);
    const matched = matchRoute(url.pathname);
    status.clearError();
    els.view.setAttribute('aria-busy', 'true');
    clearNode(els.view);
    els.view.appendChild(renderLoadingSkeleton(doc));
    if (!matched) {
      paintMissingRoute(doc, els, url.pathname);
      return;
    }
    await executeMatchedRoute(ctx, navCtrl, url, matched, {
      isCurrent: () => seq === navSeq,
      preserveFocus: Boolean(options.preserveFocus),
      reloadCurrent: () => {
        if (seq === navSeq) {
          void renderPath(pathWithSearch);
        }
      },
    });
  }

  return renderPath;
}

/** @param {ShellInteractionDeps} ctx @returns {(query: string) => void} */
function createSearchRefresher(ctx) {
  let lastQuery = ctx.state.get().searchQuery;
  /** @type {number | null} */
  let timer = null;
  ctx.signal.addEventListener(
    'abort',
    () => {
      if (timer !== null) {
        ctx.win.clearTimeout(timer);
      }
    },
    { once: true },
  );
  return (query) => {
    if (query === lastQuery) {
      return;
    }
    lastQuery = query;
    const activeBase = String(ctx.getActivePath().split('?')[0]);
    if (!SEARCHABLE_ROUTES.has(activeBase)) {
      return;
    }
    if (timer !== null) {
      ctx.win.clearTimeout(timer);
    }
    const scheduledPath = ctx.getActivePath();
    timer = ctx.win.setTimeout(() => {
      timer = null;
      if (ctx.getActivePath() === scheduledPath) {
        void ctx.renderPath(scheduledPath, { preserveFocus: true });
      }
    }, SEARCH_DEBOUNCE_MS);
  };
}

/** @param {ShellInteractionDeps} ctx @returns {void} */
function wireShellInteractions(ctx) {
  const refreshSearch = createSearchRefresher(ctx);
  bindSidebar(ctx.els, ctx.state, ctx.doc, ctx.win, {
    signal: ctx.signal,
    onReload: () => {
      void ctx.renderPath(ctx.getActivePath());
    },
    onReset: () => {
      void ctx.api
        .post('/api/system/reset', {})
        .then(() => {
          ctx.status.announce('Simulated baseline dataset restored cleanly.');
          return ctx.renderPath(ctx.getActivePath());
        })
        .catch((/** @type {unknown} */ err) => {
          ctx.status.showError(errorMessage(err, 'Reset requires Network Coordinator role.'));
        });
    },
  });
  ctx.state.subscribe(() => {
    const snap = ctx.state.get();
    syncRoleLabels(ctx.els, snap);
    refreshSearch(snap.searchQuery);
  });
}

/**
 * @param {import('./app/contextTypes.js').ApiClient} api
 * @param {number} horizonDays
 * @param {AbortSignal} signal
 * @param {(c: number, h: number) => void} updateAlertChip
 * @param {() => Promise<void>} navigateInitial
 * @returns {Promise<void>}
 */
function bootstrapInitialLoad(api, horizonDays, signal, updateAlertChip, navigateInitial) {
  return Promise.all([
    api.get('/api/config', signal).then(normalizePublicConfig),
    api
      .get(`/api/dashboard?horizonDays=${String(horizonDays)}`, signal)
      .then((res) => /** @type {import('./app/contextTypes.js').DashboardResponse} */ (res)),
  ])
    .then(([, dash]) => {
      updateAlertChip(dash.kpis.criticalStockoutAlerts, dash.kpis.highStockoutAlerts);
    })
    .catch(() => {
      updateAlertChip(0, 0);
    })
    .then(navigateInitial);
}

/**
 * Initializes the MedBeacon SPA workspace and returns lifecycle handle for tests.
 * @param {Document} doc
 * @param {Window} win
 * @returns {{ ready: Promise<void>; dispose: () => void; navigate: (path: string) => Promise<void> }}
 */
export function initWorkspace(doc, win) {
  const controller = createWindowAbortController(win);
  const els = getShellElements(doc);
  const state = createAppState();
  const api = createApiClient(win, () => state.get());
  const status = createStatusNotifier(win, els, controller.signal);
  let activePath = `${win.location.pathname}${win.location.search}`;
  const updateAlertChip = (/** @type {number} */ critical, /** @type {number} */ high) => {
    els.topbarAlertChip.textContent = `${String(critical)} Critical · ${String(high)} High Alerts`;
  };
  const renderPath = createViewRenderer({
    doc,
    win,
    els,
    api,
    state,
    status,
    signal: controller.signal,
    updateAlertChip,
    setActivePath: (/** @type {string} */ p) => {
      activePath = p;
    },
  });
  const router = createRouter(doc, win, els.sidebar, renderPath, controller.signal);
  wireShellInteractions({
    els,
    state,
    api,
    status,
    doc,
    win,
    signal: controller.signal,
    getActivePath: () => activePath,
    renderPath,
  });
  const ready = bootstrapInitialLoad(api, state.get().horizonDays, controller.signal, updateAlertChip, () =>
    router.navigate(activePath, false),
  );

  return {
    ready,
    dispose: () => {
      controller.abort();
    },
    navigate: (path) => router.navigate(path, true),
  };
}

if (typeof document !== 'undefined' && typeof window !== 'undefined' && document.getElementById('app-shell')) {
  initWorkspace(document, window);
}
