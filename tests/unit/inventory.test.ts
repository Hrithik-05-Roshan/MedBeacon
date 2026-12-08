import { describe, expect, it } from 'vitest';
import { createSeedDataset } from '../../src/data/seedDataset.js';
import {
  buildCsvContent,
  deductConsumptionFefo,
  parseInventoryCsv,
  sanitizeCsvCell,
} from '../../src/domain/inventory.js';

describe('Inventory Safety, FEFO Deduction & CSV Sanitization', () => {
  it('neutralizes CSV spreadsheet formula prefixes and escapes quotes/commas cleanly', () => {
    expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeCsvCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(sanitizeCsvCell('-1+1')).toBe("'-1+1");
    expect(sanitizeCsvCell('@HYPERLINK("x")')).toBe(`"'@HYPERLINK(""x"")"`);
    expect(sanitizeCsvCell('normal, "quoted"')).toBe('"normal, ""quoted"""');
    const csv = buildCsvContent(['Col1', 'Col2'], [['=1+1', 'safe']]);
    expect(csv).toBe("Col1,Col2\n'=1+1,safe");
  });

  it('rejects negative/over-dispensing and enforces FEFO batch deduction', () => {
    const dataset = createSeedDataset();
    // FAC-B has BATCH-BX-1 (40 exp +22d) and BATCH-BX-2 (60 exp +150d)
    deductConsumptionFefo(dataset.batches, 'FAC-B', 'MED-X', 45, dataset.referenceDate);
    const bx1 = dataset.batches.find((b) => b.id === 'BATCH-BX-1');
    const bx2 = dataset.batches.find((b) => b.id === 'BATCH-BX-2');
    expect(bx1?.quantityOnHand).toBe(0);
    expect(bx2?.quantityOnHand).toBe(55);

    expect(() => {
      deductConsumptionFefo(dataset.batches, 'FAC-A', 'MED-X', 999, dataset.referenceDate);
    }).toThrow();
  });

  it('parses valid CSV imports and rejects malformed CSV rows', () => {
    const valid = parseInventoryCsv(
      'lotNumber,facilityId,medicineId,quantityOnHand,expiryDate,status\nLOT-99,FAC-A,MED-X,25,2027-06-01,usable',
    );
    expect(valid).toHaveLength(1);
    expect(valid[0]?.quantityOnHand).toBe(25);

    expect(() => parseInventoryCsv('onlyHeader')).toThrow();
    expect(() => parseInventoryCsv('a,b\nLOT-1,FAC-A')).toThrow();
    expect(() => parseInventoryCsv('lot,fac,med,qty,exp,status\nLOT-1,FAC-A,MED-X,-5,2027-01-01,usable')).toThrow();
  });
});
