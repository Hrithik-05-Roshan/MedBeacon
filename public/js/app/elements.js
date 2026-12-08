// @ts-check
/**
 * Static workspace shell element registry validated once at boot.
 */

import { byId } from '../dom.js';

/**
 * @typedef {object} ShellElements
 * @property {HTMLElement} appShell
 * @property {HTMLElement} mobilebar
 * @property {HTMLButtonElement} drawerToggle
 * @property {HTMLElement} drawerBackdrop
 * @property {HTMLElement} sidebar
 * @property {HTMLButtonElement} brandBtn
 * @property {HTMLElement} brandRoleSub
 * @property {HTMLElement} quickSettings
 * @property {HTMLSelectElement} qsRole
 * @property {HTMLSelectElement} qsFacility
 * @property {HTMLSelectElement} qsHorizon
 * @property {HTMLInputElement} search
 * @property {HTMLElement} primaryNav
 * @property {HTMLButtonElement} resetDemoBtn
 * @property {HTMLElement} main
 * @property {HTMLElement} topbar
 * @property {HTMLElement} topbarRoleChip
 * @property {HTMLAnchorElement} topbarAlertChip
 * @property {HTMLButtonElement} printBtn
 * @property {HTMLElement} breadcrumb
 * @property {HTMLElement} error
 * @property {HTMLElement} errorText
 * @property {HTMLButtonElement} errorDismissBtn
 * @property {HTMLElement} view
 * @property {HTMLElement} status
 */

/**
 * Resolves and validates every required shell DOM element.
 * @param {Document} doc
 * @returns {ShellElements}
 */
export function getShellElements(doc) {
  return {
    appShell: byId(doc, 'app-shell'),
    mobilebar: byId(doc, 'mobilebar'),
    drawerToggle: /** @type {HTMLButtonElement} */ (byId(doc, 'drawer-toggle')),
    drawerBackdrop: byId(doc, 'drawer-backdrop'),
    sidebar: byId(doc, 'sidebar'),
    brandBtn: /** @type {HTMLButtonElement} */ (byId(doc, 'brand-btn')),
    brandRoleSub: byId(doc, 'brand-role-sub'),
    quickSettings: byId(doc, 'quick-settings'),
    qsRole: /** @type {HTMLSelectElement} */ (byId(doc, 'qs-role')),
    qsFacility: /** @type {HTMLSelectElement} */ (byId(doc, 'qs-facility')),
    qsHorizon: /** @type {HTMLSelectElement} */ (byId(doc, 'qs-horizon')),
    search: /** @type {HTMLInputElement} */ (byId(doc, 'search')),
    primaryNav: byId(doc, 'primary-nav'),
    resetDemoBtn: /** @type {HTMLButtonElement} */ (byId(doc, 'reset-demo-btn')),
    main: byId(doc, 'main'),
    topbar: byId(doc, 'topbar'),
    topbarRoleChip: byId(doc, 'topbar-role-chip'),
    topbarAlertChip: /** @type {HTMLAnchorElement} */ (byId(doc, 'topbar-alert-chip')),
    printBtn: /** @type {HTMLButtonElement} */ (byId(doc, 'print-btn')),
    breadcrumb: byId(doc, 'breadcrumb'),
    error: byId(doc, 'error'),
    errorText: byId(doc, 'error-text'),
    errorDismissBtn: /** @type {HTMLButtonElement} */ (byId(doc, 'error-dismiss-btn')),
    view: byId(doc, 'view'),
    status: byId(doc, 'status'),
  };
}
