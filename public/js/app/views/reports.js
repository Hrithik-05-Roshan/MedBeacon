// @ts-check
/**
 * Reports export & Activity History controller (/app/reports).
 */

import { clearNode, el } from '../../dom.js';
import { renderPanelCard } from '../../render/parts.js';
import { renderPageHeader, renderTableCard } from '../../render/views.js';

const REPORT_TYPES = [
  { id: 'stockout', label: 'Shortages & Forecast Report' },
  { id: 'expiry', label: 'Expiring Stock Report' },
  { id: 'transfers', label: 'Stock Transfers Report' },
  { id: 'procurement', label: 'Supplier Orders Report' },
  { id: 'audit', label: 'Activity History Log' },
];

/**
 * Renders spreadsheet export links and recent activity log table.
 * @param {import('../contextTypes.js').RouteContext} ctx
 * @returns {Promise<void>}
 */
export async function renderReportsRoute(ctx) {
  const { doc, api, state, viewEl } = ctx;
  const auditData = /** @type {{ entries: import('../../types.js').AuditLogEntry[] }} */ (
    await api.get('/api/audit?limit=50', ctx.signal)
  );
  const search = state.get().searchQuery;
  const entries = auditData.entries.filter(
    (e) => !search || `${e.action} ${e.actorRole} ${e.entityId} ${e.summary}`.toLowerCase().includes(search),
  );

  clearNode(viewEl);
  const exportRow = el(doc, 'div', { className: 'toolbar' });
  for (const r of REPORT_TYPES) {
    exportRow.appendChild(
      el(doc, 'a', {
        className: 'btn-light btn-sm',
        text: `${r.label} (CSV)`,
        attrs: { href: `/api/reports/export?type=${r.id}&format=csv`, download: `medbeacon-${r.id}.csv` },
      }),
    );
  }
  const rows = entries.map((e) => [
    e.timestamp,
    e.actorRole.replace('_', ' '),
    e.action.replace('_', ' '),
    `${e.entityType}:${e.entityId}`,
    e.summary,
    e.requestId,
  ]);
  viewEl.append(
    renderPageHeader(
      doc,
      'Reports & Activity History',
      'Download spreadsheet reports and review recent stock, transfer, and order actions',
    ),
    renderPanelCard(doc, 'Download Spreadsheet Reports (CSV)', [exportRow]),
    renderTableCard(
      doc,
      [
        { key: 'ts', label: 'Time' },
        { key: 'role', label: 'Role' },
        { key: 'act', label: 'Action' },
        { key: 'ent', label: 'Record' },
        { key: 'sum', label: 'Details' },
        { key: 'req', label: 'Trace ID' },
      ],
      rows,
      { label: 'Activity history log' },
    ),
  );
}
