/**
 * Atomic transactional inventory and workflow state store.
 * Serializes mutations through a promise mutex, clones state for rollback safety,
 * increments a monotonic version counter, and optionally persists via atomic temp-rename.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { AppError } from '../errors.js';
import { createSeedDataset } from '../data/seedDataset.js';
import { SupplyChainDatasetSchema, type AuditLogEntry, type Role, type SupplyChainDataset } from '../domain/schema.js';

/** Context passed into transactional mutations. */
export interface TransactionMeta {
  readonly requestId: string;
  readonly actorRole: Role;
  readonly actorFacilityId?: string;
}

/** Audit event data generated inside a transaction. */
export interface AuditDraft {
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string;
  readonly summary: string;
  readonly beforeSnapshot?: unknown;
  readonly afterSnapshot?: unknown;
}

/** Options configuring SupplyChainStore initialization and disk persistence. */
export interface StoreOptions {
  readonly dataFilePath?: string | null;
  readonly referenceDate?: string;
}

const AUDIT_ID_LEN = 8;
const JSON_INDENT = 2;
const MAX_AUDIT_LOGS = 2000;

function assertInvariants(dataset: SupplyChainDataset): void {
  for (const batch of dataset.batches) {
    if (batch.quantityOnHand < 0 || batch.reservedQuantity < 0) {
      throw new AppError('CONFLICT', `Invariant violation: negative quantity on batch ${batch.id}.`);
    }
    if (batch.reservedQuantity > batch.quantityOnHand) {
      throw new AppError('CONFLICT', `Invariant violation: reserved exceeds on-hand on batch ${batch.id}.`);
    }
  }
}

async function writeAtomicJson(filePath: string, payload: SupplyChainDataset): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tempPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(payload, null, JSON_INDENT), 'utf8');
  await fs.rename(tempPath, filePath);
}

/** In-memory + optional atomic JSON file transactional store for MedBeacon. */
export class SupplyChainStore {
  private dataset: SupplyChainDataset;
  private versionCounter = 1;
  private readonly dataFilePath: string | null;
  private readonly referenceDate?: string;
  private queue: Promise<void> = Promise.resolve();

  private constructor(dataset: SupplyChainDataset, options: StoreOptions) {
    this.dataset = dataset;
    this.dataFilePath = options.dataFilePath ?? null;
    if (options.referenceDate) {
      this.referenceDate = options.referenceDate;
    }
  }

  /** Creates a store synchronously from seeded baseline (ideal for deterministic tests). */
  public static createSeeded(options: StoreOptions = {}): SupplyChainStore {
    return new SupplyChainStore(createSeedDataset(options.referenceDate), options);
  }

  /** Loads persisted snapshot if DATA_FILE_PATH exists, else initializes and writes baseline. */
  public static async initialize(options: StoreOptions = {}): Promise<SupplyChainStore> {
    if (!options.dataFilePath) {
      return SupplyChainStore.createSeeded(options);
    }
    try {
      const raw = await fs.readFile(options.dataFilePath, 'utf8');
      const parsed = SupplyChainDatasetSchema.parse(JSON.parse(raw));
      return new SupplyChainStore(parsed, options);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        const seeded = SupplyChainStore.createSeeded(options);
        await writeAtomicJson(options.dataFilePath, seeded.getSnapshot());
        return seeded;
      }
      throw error;
    }
  }

  /** Monotonic state version used to invalidate memoized intelligence snapshots. */
  public get version(): number {
    return this.versionCounter;
  }

  /** Returns a read-only deep clone of the current dataset state. */
  public getSnapshot(): SupplyChainDataset {
    return structuredClone(this.dataset);
  }

  /** Executes a serialized atomic transaction with deep-cloned rollback on failure. */
  public async runTransaction<T>(
    meta: TransactionMeta,
    mutator: (draft: SupplyChainDataset) => { result: T; audit: AuditDraft },
  ): Promise<T> {
    const execution = this.queue.then(async () => {
      const draft = structuredClone(this.dataset);
      const { result, audit } = mutator(draft);
      assertInvariants(draft);

      const entry: AuditLogEntry = {
        id: `AUD-${crypto.randomUUID().slice(0, AUDIT_ID_LEN)}`,
        timestamp: new Date().toISOString(),
        requestId: meta.requestId,
        actorRole: meta.actorRole,
        ...(meta.actorFacilityId ? { actorFacilityId: meta.actorFacilityId } : {}),
        action: audit.action,
        entityType: audit.entityType,
        entityId: audit.entityId,
        summary: audit.summary,
        ...(audit.beforeSnapshot !== undefined ? { beforeSnapshot: audit.beforeSnapshot } : {}),
        ...(audit.afterSnapshot !== undefined ? { afterSnapshot: audit.afterSnapshot } : {}),
      };
      draft.auditLogs.unshift(entry);
      if (draft.auditLogs.length > MAX_AUDIT_LOGS) {
        draft.auditLogs.length = MAX_AUDIT_LOGS;
      }

      if (this.dataFilePath) {
        await writeAtomicJson(this.dataFilePath, draft);
      }
      this.dataset = draft;
      this.versionCounter += 1;
      return result;
    });

    this.queue = execution.then(
      () => undefined,
      () => undefined,
    );
    return execution;
  }

  /** Restores the clean seeded baseline dataset atomically. */
  public async resetDemo(meta: TransactionMeta): Promise<void> {
    await this.runTransaction(meta, (draft) => {
      const fresh = createSeedDataset(this.referenceDate);
      Object.assign(draft, fresh);
      return {
        result: undefined,
        audit: {
          action: 'SYSTEM_RESET_DEMO',
          entityType: 'system',
          entityId: 'network',
          summary: `Reset synthetic supply-chain dataset to clean baseline (${fresh.referenceDate}).`,
        },
      };
    });
  }
}
