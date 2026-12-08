// @ts-check
/**
 * Workspace route table registry, matcher, and breadcrumb builder (/app/*).
 */

import { lookup } from '../safe.js';
import { normalizeAppPath } from './router.js';
import { renderAdvisorRoute } from './views/advisor.js';
import { renderDashboardRoute } from './views/dashboard.js';
import { renderExpiryRoute } from './views/expiry.js';
import { renderForecastsRoute } from './views/forecasts.js';
import { renderInventoryRoute } from './views/inventory.js';
import { renderMethodologyRoute } from './views/methodology.js';
import { renderProcurementRoute } from './views/procurement.js';
import { renderRedistributionRoute } from './views/redistribution.js';
import { renderReportsRoute } from './views/reports.js';
import { renderSimulateRoute } from './views/simulate.js';

/**
 * @typedef {{ title: string; label: string; handler: (ctx: import('./contextTypes.js').RouteContext) => Promise<void>; isFacility: boolean }} MatchedRoute
 */

/** @type {Record<string, { title: string; label: string; handler: (ctx: import('./contextTypes.js').RouteContext) => Promise<void> }>} */
const ROUTE_TABLE = {
  '/app': { title: 'Command Center', label: 'Command Center', handler: renderDashboardRoute },
  '/app/forecasts': { title: 'Stockout Forecasts', label: 'Stockout Forecasts', handler: renderForecastsRoute },
  '/app/inventory': { title: 'Inventory & Facilities', label: 'Inventory & Facilities', handler: renderInventoryRoute },
  '/app/expiry': { title: 'Expiry Intelligence', label: 'Expiry Intelligence', handler: renderExpiryRoute },
  '/app/redistribution': {
    title: 'Redistribution Center',
    label: 'Redistribution Center',
    handler: renderRedistributionRoute,
  },
  '/app/procurement': { title: 'Procurement Planner', label: 'Procurement Planner', handler: renderProcurementRoute },
  '/app/advisor': { title: 'AI Decision Center', label: 'AI Decision Center', handler: renderAdvisorRoute },
  '/app/simulate': { title: 'What-If Simulator', label: 'What-If Simulator', handler: renderSimulateRoute },
  '/app/reports': { title: 'Reports & Audit', label: 'Reports & Audit', handler: renderReportsRoute },
  '/app/methodology': { title: 'How Intelligence Works', label: 'Methodology', handler: renderMethodologyRoute },
};

/**
 * Resolves pathname to route metadata and controller handler.
 * @param {string} pathname
 * @returns {MatchedRoute | null}
 */
export function matchRoute(pathname) {
  const norm = normalizeAppPath(pathname);
  if (norm.startsWith('/app/facilities/')) {
    return { title: 'Facility Profile', label: 'Facility Profile', handler: renderInventoryRoute, isFacility: true };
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
      { label: 'Command Center', href: '/app' },
      { label: 'Inventory & Facilities', href: '/app/inventory' },
      { label: matched.label },
    ];
  }
  return pathname === '/app' ? [] : [{ label: 'Command Center', href: '/app' }, { label: matched.label }];
}
