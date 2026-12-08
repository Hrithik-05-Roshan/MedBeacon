// @ts-check
/**
 * Sidebar interactions: simulated role/facility/horizon quick settings,
 * Ctrl/Cmd+K global search shortcut, and accessible mobile drawer with inert trap.
 */

import { queryAll } from '../dom.js';
import { lookup } from '../safe.js';

const MOBILE_MAX_WIDTH = 899;

/** @type {Record<string, string>} */
const ROLE_LABELS = {
  network_coordinator: 'Network Supply Coordinator',
  facility_pharmacist: 'Facility Pharmacist',
  procurement_officer: 'Procurement Officer',
  auditor: 'Supply Auditor (Read-only)',
};

/**
 * Updates topbar and brand chips when simulated role or facility scope changes.
 * @param {import('./elements.js').ShellElements} els
 * @param {import('../types.js').SessionState} session
 * @returns {void}
 */
export function syncRoleLabels(els, session) {
  const label = lookup(ROLE_LABELS, session.role, 'Network Supply Coordinator');
  const scopeText = session.role === 'facility_pharmacist' ? `${label} (${session.facilityId})` : label;
  els.brandRoleSub.textContent = scopeText;
  els.topbarRoleChip.textContent = `Role: ${scopeText}`;
  els.qsFacility.disabled = session.role !== 'facility_pharmacist';
}

/**
 * @param {HTMLElement} sidebar
 * @returns {{ first: HTMLElement; last: HTMLElement } | null}
 */
function getDrawerBounds(sidebar) {
  const focusables = queryAll(sidebar, 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled)');
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  return first && last ? { first, last } : null;
}

/**
 * @param {KeyboardEvent} evt
 * @param {HTMLElement} sidebar
 * @param {Document} doc
 * @returns {void}
 */
function trapDrawerTab(evt, sidebar, doc) {
  if (evt.key !== 'Tab' || !sidebar.classList.contains('is-open')) {
    return;
  }
  const bounds = getDrawerBounds(sidebar);
  if (!bounds) {
    return;
  }
  if (evt.shiftKey && doc.activeElement === bounds.first) {
    evt.preventDefault();
    bounds.last.focus();
  } else if (!evt.shiftKey && doc.activeElement === bounds.last) {
    evt.preventDefault();
    bounds.first.focus();
  }
}

/**
 * @param {import('./elements.js').ShellElements} els
 * @param {ReturnType<import('./state.js').createAppState>} state
 * @param {(open: boolean) => void} setDrawerOpen
 * @returns {void}
 */
function handleEscapeKey(els, state, setDrawerOpen) {
  if (!els.quickSettings.hidden) {
    els.quickSettings.hidden = true;
    els.brandBtn.setAttribute('aria-expanded', 'false');
    els.brandBtn.focus();
    return;
  }
  if (els.sidebar.classList.contains('is-open')) {
    setDrawerOpen(false);
    return;
  }
  if (els.search.value) {
    els.search.value = '';
    state.update({ searchQuery: '' });
  }
}

/**
 * @param {KeyboardEvent} evt
 * @param {import('./elements.js').ShellElements} els
 * @param {ReturnType<import('./state.js').createAppState>} state
 * @param {(open: boolean) => void} setDrawerOpen
 * @param {Window} win
 * @returns {void}
 */
function handleEscapeAndShortcut(evt, els, state, setDrawerOpen, win) {
  if ((evt.ctrlKey || evt.metaKey) && evt.key.toLowerCase() === 'k') {
    evt.preventDefault();
    const needsDrawer = win.innerWidth <= MOBILE_MAX_WIDTH && !els.sidebar.classList.contains('is-open');
    if (needsDrawer) {
      setDrawerOpen(true);
    } else {
      els.search.focus();
    }
    return;
  }
  if (evt.key === 'Escape') {
    handleEscapeKey(els, state, setDrawerOpen);
  }
}

/**
 * @param {import('./elements.js').ShellElements} els
 * @param {ReturnType<import('./state.js').createAppState>} state
 * @param {() => void} onReload
 * @param {AbortSignal} signal
 * @returns {void}
 */
function bindQuickSettings(els, state, onReload, signal) {
  els.brandBtn.addEventListener(
    'click',
    () => {
      const nextOpen = els.quickSettings.hidden;
      els.quickSettings.hidden = !nextOpen;
      els.brandBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    },
    { signal },
  );

  const syncFromControls = () => {
    state.update({
      role: /** @type {import('../types.js').Role} */ (els.qsRole.value),
      facilityId: els.qsFacility.value,
      horizonDays: Number(els.qsHorizon.value),
    });
    syncRoleLabels(els, state.get());
    onReload();
  };

  els.qsRole.addEventListener('change', syncFromControls, { signal });
  els.qsFacility.addEventListener('change', syncFromControls, { signal });
  els.qsHorizon.addEventListener('change', syncFromControls, { signal });
}

/**
 * @param {import('./elements.js').ShellElements} els
 * @returns {(open: boolean) => void}
 */
function createDrawerToggler(els) {
  return (/** @type {boolean} */ open) => {
    els.sidebar.classList.toggle('is-open', open);
    els.drawerBackdrop.classList.toggle('is-open', open);
    els.drawerToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    els.main.inert = open;
    els.mobilebar.inert = open;
    if (open) {
      els.search.focus();
    } else {
      els.drawerToggle.focus();
    }
  };
}

/**
 * Binds quick-settings controls, mobile drawer, keyboard shortcuts, and reset/print buttons.
 * @param {import('./elements.js').ShellElements} els
 * @param {ReturnType<import('./state.js').createAppState>} state
 * @param {Document} doc
 * @param {Window} win
 * @param {{ onReload: () => void; onReset: () => void; signal: AbortSignal }} opts
 */
export function bindSidebar(els, state, doc, win, opts) {
  const { signal } = opts;
  const setDrawerOpen = createDrawerToggler(els);

  els.drawerToggle.addEventListener(
    'click',
    () => {
      setDrawerOpen(!els.sidebar.classList.contains('is-open'));
    },
    { signal },
  );
  els.drawerBackdrop.addEventListener(
    'click',
    () => {
      setDrawerOpen(false);
    },
    { signal },
  );

  bindQuickSettings(els, state, opts.onReload, signal);
  els.search.addEventListener(
    'input',
    () => {
      state.update({ searchQuery: els.search.value.trim().toLowerCase() });
    },
    { signal },
  );
  els.resetDemoBtn.addEventListener('click', opts.onReset, { signal });
  els.printBtn.addEventListener(
    'click',
    () => {
      win.print?.();
    },
    { signal },
  );
  doc.addEventListener(
    'keydown',
    (evt) => {
      trapDrawerTab(evt, els.sidebar, doc);
      handleEscapeAndShortcut(evt, els, state, setDrawerOpen, win);
    },
    { signal },
  );
  syncRoleLabels(els, state.get());
}
