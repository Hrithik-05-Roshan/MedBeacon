import { describe, expect, it } from 'vitest';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import { buildDeterministicAdvisorResponse } from '../../src/domain/explainability.js';
import { buildNetworkIntelligenceSnapshot } from '../../src/domain/intelligence.js';

describe('Deterministic Explainable AI Q&A Engine', () => {
  const dataset = createSeedDataset();
  const snapshot = buildNetworkIntelligenceSnapshot(dataset, 30, 1);

  it('accurately answers all operational query topics grounded strictly in snapshot figures', () => {
    const vulnerable = buildDeterministicAdvisorResponse(
      'Which facilities are most vulnerable to stockouts?',
      dataset,
      snapshot,
    );
    expect(vulnerable.detectedTopic).toBe('vulnerable_facilities');
    expect(vulnerable.output.answerSummary).toContain('critical');

    const whyMedX = buildDeterministicAdvisorResponse(
      'Why is Medicine X expected to run out at Facility A?',
      dataset,
      snapshot,
    );
    expect(whyMedX.detectedTopic).toBe('pair_diagnosis');
    expect(whyMedX.output.answerSummary).toContain('FAC-A');

    const donorMedX = buildDeterministicAdvisorResponse('Which facility can supply Medicine X?', dataset, snapshot);
    expect(donorMedX.detectedTopic).toBe('redistribution_supply');
    expect(donorMedX.output.answerSummary).toContain('FAC-B');

    const nonRedist = buildDeterministicAdvisorResponse(
      'Which shortages cannot be resolved by redistribution?',
      dataset,
      snapshot,
    );
    expect(nonRedist.detectedTopic).toBe('non_redistributable');
    expect(nonRedist.output.keyFindings.some((f) => f.includes('MED-EPI') || f.includes('MED-OXY'))).toBe(true);

    const expiry = buildDeterministicAdvisorResponse('Which batches will expire before use?', dataset, snapshot);
    expect(expiry.detectedTopic).toBe('expiry_wastage');
    expect(expiry.output.keyFindings.some((f) => f.includes('LOT-CX-2602'))).toBe(true);

    const shock = buildDeterministicAdvisorResponse('What happens if demand increases by 25%?', dataset, snapshot);
    expect(shock.detectedTopic).toBe('demand_shock');
    expect(shock.output.answerSummary).toContain('+25%');

    const proc = buildDeterministicAdvisorResponse('What procurement orders should we approve?', dataset, snapshot);
    expect(proc.detectedTopic).toBe('procurement_plan');
  });
});
