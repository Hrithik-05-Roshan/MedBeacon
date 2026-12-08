// @ts-check
/**
 * Reports export & Immutable Audit Log controller (/app/reports).
 */

import { clearNode, el } from '../../dom.js';
import { renderPanelCard } from '../../render/parts.js';
import { renderPageHeader, renderTableCard } from '../../render/views.js';

const REPORT_TYPES = [
  { id: 'stockout', label: 'Stockout Risk Report' },
  { id: 'expiry', label: 'Expiry Exposure Report' },
  { id: 'transfers', label: 'Redistribution Impact Report' },
  { id: 'procurement', label: 'Procurement Plan Report' },
  { id: 'audit', label: 'Immutable Audit Trail' },
];

/**
 * Renders analytical download links and paginated audit log table.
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
    e.actorRole,
    e.action,
    `${e.entityType}:${e.entityId}`,
    e.summary,
    e.requestId,
  ]);
  viewEl.append(
    renderPageHeader(
      doc,
      'Reports & Audit Trail',
      'Formula-safe CSV/JSON operational exports and request-tracked mutation history',
    ),
    renderPanelCard(doc, 'Downloadable Analytical Exports (Formula-Safe CSV)', [exportRow]),
    renderTableCard(
      doc,
      [
        { key: 'ts', label: 'Timestamp' },
        { key: 'role', label: 'Simulated Role' },
        { key: 'act', label: 'Action' },
        { key: 'ent', label: 'Entity' },
        { key: 'sum', label: 'Summary' },
        { key: 'req', label: 'Request ID' },
      ],
      rows,
      { label: 'Immutable audit trail entries' },
    ),
  );
}
