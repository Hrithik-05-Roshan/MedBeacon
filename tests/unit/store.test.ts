import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SupplyChainStore } from '../../src/services/store.js';

describe('Atomic Transactional SupplyChainStore', () => {
  it('persists snapshots atomically via temp-rename, rolls back on errors, and resets cleanly', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'medbeacon-store-'));
    const filePath = path.join(tmpDir, 'state.json');

    try {
      const store1 = await SupplyChainStore.initialize({ dataFilePath: filePath });
      expect(store1.version).toBe(1);

      await store1.runTransaction({ requestId: 'req-1', actorRole: 'network_coordinator' }, (draft) => {
        if (draft.batches[0]) {
          draft.batches[0].quantityOnHand += 10;
        }
        return {
          result: undefined,
          audit: { action: 'TEST_ADD', entityType: 'batch', entityId: 'b1', summary: 'Added 10 units' },
        };
      });
      expect(store1.version).toBe(2);

      // Failed invariant rolls back cleanly without bumping version
      await expect(
        store1.runTransaction({ requestId: 'req-2', actorRole: 'network_coordinator' }, (draft) => {
          if (draft.batches[0]) {
            draft.batches[0].quantityOnHand = -5;
          }
          return {
            result: undefined,
            audit: { action: 'BAD', entityType: 'batch', entityId: 'b1', summary: 'Should fail' },
          };
        }),
      ).rejects.toThrow();
      expect(store1.version).toBe(2);

      // Reload from disk preserves committed changes
      const store2 = await SupplyChainStore.initialize({ dataFilePath: filePath });
      expect(store2.getSnapshot().batches[0]?.quantityOnHand).toBe(15);

      await store2.resetDemo({ requestId: 'req-3', actorRole: 'network_coordinator' });
      expect(store2.getSnapshot().batches[0]?.quantityOnHand).toBe(5);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
