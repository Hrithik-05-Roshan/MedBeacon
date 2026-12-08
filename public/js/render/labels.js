// @ts-check
/**
 * Safe own-property label, tone, and icon mappings for domain statuses and tiers.
 */

import { lookup } from '../safe.js';

/**
 * @typedef {{ label: string; tone: string; icon: string }} BadgeSpec
 */

/** @type {Record<string, BadgeSpec>} */
const URGENCY_MAP = {
  critical: { label: 'Critical', tone: 'critical', icon: 'alert' },
  high: { label: 'High Risk', tone: 'high', icon: 'clock' },
  moderate: { label: 'Moderate', tone: 'moderate', icon: 'info' },
  low: { label: 'Healthy', tone: 'low', icon: 'check' },
};

/** @type {Record<string, BadgeSpec>} */
const EXPIRY_MAP = {
  expired_exclude: { label: 'Expired (Excluded)', tone: 'danger', icon: 'alert' },
  quarantined: { label: 'Quarantined (Excluded)', tone: 'danger', icon: 'shield' },
  recalled: { label: 'Recalled (Excluded)', tone: 'danger', icon: 'alert' },
  critical_expiry: { label: 'Critical <=15d', tone: 'critical', icon: 'clock' },
  near_expiry: { label: 'Near Expiry <=30d', tone: 'warn', icon: 'clock' },
  watch_expiry: { label: 'Watch <=60d', tone: 'moderate', icon: 'info' },
  moderate_watch: { label: 'Monitor <=90d', tone: 'info', icon: 'info' },
  healthy: { label: 'Healthy >90d', tone: 'ok', icon: 'check' },
};

/** @type {Record<string, BadgeSpec>} */
const TRANSFER_MAP = {
  proposed: { label: 'Proposed', tone: 'info', icon: 'box' },
  under_review: { label: 'Under Review', tone: 'warn', icon: 'clock' },
  approved: { label: 'Approved & Reserved', tone: 'ok', icon: 'shield' },
  in_transit: { label: 'In Transit', tone: 'info', icon: 'truck' },
  completed: { label: 'Completed', tone: 'ok', icon: 'check' },
  rejected: { label: 'Rejected', tone: 'danger', icon: 'alert' },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: 'info' },
};

/** @type {Record<string, BadgeSpec>} */
const PO_MAP = {
  draft: { label: 'Draft', tone: 'neutral', icon: 'box' },
  submitted: { label: 'Submitted (Simulated)', tone: 'info', icon: 'clock' },
  confirmed: { label: 'Confirmed Incoming', tone: 'ok', icon: 'shield' },
  received: { label: 'Received to Stock', tone: 'ok', icon: 'check' },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: 'info' },
};

/** @param {string} urgency @returns {BadgeSpec} */
export function urgencyBadge(urgency) {
  return lookup(URGENCY_MAP, urgency, { label: urgency, tone: 'neutral', icon: 'info' });
}

/** @param {string} category @returns {BadgeSpec} */
export function expiryBadge(category) {
  return lookup(EXPIRY_MAP, category, { label: category, tone: 'neutral', icon: 'info' });
}

/** @param {string} status @returns {BadgeSpec} */
export function transferBadge(status) {
  return lookup(TRANSFER_MAP, status, { label: status, tone: 'neutral', icon: 'info' });
}

/** @param {string} status @returns {BadgeSpec} */
export function poBadge(status) {
  return lookup(PO_MAP, status, { label: status, tone: 'neutral', icon: 'info' });
}
