/**
 * Intent and entity detection helpers for the deterministic Explainable AI Q&A engine.
 */

import type { NetworkIntelligenceSnapshot } from './intelligenceTypes.js';

/** Classified analytical question topic. */
export type AdvisorTopic =
  | 'demand_shock'
  | 'redistribution_supply'
  | 'non_redistributable'
  | 'expiry_wastage'
  | 'procurement_plan'
  | 'pair_diagnosis'
  | 'vulnerable_facilities';

/** Classifies a natural-language supply-chain query into a deterministic topic. */
export function detectAdvisorTopic(lowerQuery: string): AdvisorTopic {
  if (/what if|increase|surge|demand.*by|\d+\s*%/i.test(lowerQuery)) {
    return 'demand_shock';
  }
  if (/cannot be resolved|no donor|unable to redistribute|procurement only|non-redistributable/i.test(lowerQuery)) {
    return 'non_redistributable';
  }
  if (/supply|donor|redistribute|transfer|where can|which facility can/i.test(lowerQuery)) {
    return 'redistribution_supply';
  }
  if (/expir|wastage|waste|shelf life|dispose|quarantine/i.test(lowerQuery)) {
    return 'expiry_wastage';
  }
  if (/procure|purchase|order|reorder|rop/i.test(lowerQuery)) {
    return 'procurement_plan';
  }
  if (/why.*run out|why.*stockout|why is/i.test(lowerQuery)) {
    return 'pair_diagnosis';
  }
  return 'vulnerable_facilities';
}

/** Finds any explicitly mentioned medicine code/name in a lowercased query. */
export function findMentionedMedicine(lowerQuery: string, snapshot: NetworkIntelligenceSnapshot): string | undefined {
  for (const med of snapshot.medicines) {
    if (lowerQuery.includes(med.id.toLowerCase()) || lowerQuery.includes(med.name.toLowerCase())) {
      return med.id;
    }
  }
  if (/\bmedicine x\b/i.test(lowerQuery)) {
    return 'MED-X';
  }
  if (/\bmedicine y\b/i.test(lowerQuery)) {
    return 'MED-Y';
  }
  return /\bmedicine z\b/i.test(lowerQuery) ? 'MED-Z' : undefined;
}

/** Finds any explicitly mentioned facility code/label in a lowercased query. */
export function findMentionedFacility(lowerQuery: string, snapshot: NetworkIntelligenceSnapshot): string | undefined {
  for (const fac of snapshot.facilityHealth) {
    const id = fac.facility.id.toLowerCase();
    const letter = id.replace('fac-', '');
    if (lowerQuery.includes(id) || new RegExp(`\\bfacility\\s+${letter}\\b`, 'i').test(lowerQuery)) {
      return fac.facility.id;
    }
  }
  return undefined;
}
