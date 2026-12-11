// @ts-check
/**
 * Workspace route table registry, matcher, and breadcrumb builder (/app/*).
 */

import { lookup } from '../safe.js';
import { normalizeAppPath } from './router.js';
import { renderAdvisorRoute } from './views/advisor.js';
import { renderDashboardRoute } from './views/dashboard.js';
import { renderForecastsRoute } from './views/forecasts.js';
import { renderInventoryRoute } from './views/inventory.js';
import { renderProcurementRoute } from './views/procurement.js';
import { renderRedistributionRoute } from './views/redistribution.js';
import { renderReportsRoute } from './views/reports.js';
import { renderSimulateRoute } from './views/simulate.js';

/**
 * @typedef {{ title: string; label: string; handler: (ctx: import('./contextTypes.js').RouteContext) => Promise<void>; isFacility: boolean }} MatchedRoute
 */

/** @type {Record<string, { title: string; label: string; handler: (ctx: import('./contextTypes.js').RouteContext) => Promise<void> }>} */
const ROUTE_TABLE = {
  '/app': { title: 'Supply Overview', label: 'Overview', handler: renderDashboardRoute },
  '/app/forecasts': { title: 'Shortages & Forecast', label: 'Shortages & Forecast', handler: renderForecastsRoute },
  '/app/inventory': { title: 'Inventory & Expiry', label: 'Inventory & Expiry', handler: renderInventoryRoute },
  '/app/expiry': { title: 'Expiring Stock', label: 'Inventory & Expiry', handler: renderInventoryRoute },
  '/app/redistribution': {
    title: 'Stock Transfers',
    label: 'Stock Transfers',
    handler: renderRedistributionRoute,
  },
  '/app/procurement': { title: 'Supplier Orders', label: 'Supplier Orders', handler: renderProcurementRoute },
  '/app/advisor': { title: 'Ask a Question', label: 'Ask a Question', handler: renderAdvisorRoute },
  '/app/simulate': { title: 'What-If Planner', label: 'What-If Planner', handler: renderSimulateRoute },
  '/app/reports': { title: 'Reports & History', label: 'Reports & History', handler: renderReportsRoute },
};

/**
 * Resolves pathname to route metadata and controller handler.
 * @param {string} pathname
 * @returns {MatchedRoute | null}
 */
export function matchRoute(pathname) {
  const norm = normalizeAppPath(pathname);
  if (norm.startsWith('/app/facilities/')) {
    return { title: 'Clinic Stock Profile', label: 'Clinic Profile', handler: renderInventoryRoute, isFacility: true };
  }
  const hit = lookup(ROUTE_TABLE, norm, null);
  return hit ? { ...hit, isFacility: false } : null;
}

/**
 * Builds breadcrumb segments for the current workspace route.
 * @param {string} pathname
 * @param {MatchedRoute} matched
 * @returns {{ label: string; href?: string }[]}
 */
export function buildBreadcrumbs(pathname, matched) {
  if (matched.isFacility) {
    return [
      { label: 'Overview', href: '/app' },
      { label: 'Inventory & Expiry', href: '/app/inventory' },
      { label: matched.label },
    ];
  }
  return pathname === '/app' ? [] : [{ label: 'Overview', href: '/app' }, { label: matched.label }];
}
