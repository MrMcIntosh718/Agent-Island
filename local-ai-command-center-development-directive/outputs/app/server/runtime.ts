import os from 'node:os';

export type RuntimeTierName = '16gb-tier' | '32gb-tier';

export interface RuntimeTier {
  name: RuntimeTierName;
  maxWorkers: number;
  maxSnapshotBytes: number;
  maxSnapshotLines: number;
  reservedInteractiveSlots: number;
  contextRatio: { input: number; output: number };
}

export interface RuntimeContext {
  contextLength: number;
  source: 'loaded_context_length' | 'metadata' | 'v1' | 'default';
  modelId: string | null;
  probedAt: number;
  tier: RuntimeTier;
  inputTokens: number;
  outputTokens: number;
  interactiveOutputTokens: number;
}

export function tierForTotalMemory(totalMemory = os.totalmem(), env = process.env): RuntimeTier {
  const is32 = totalMemory >= 24 * 1024 ** 3;
  return is32
    ? {
        name: '32gb-tier',
        maxWorkers: 4,
        maxSnapshotBytes: 65536,
        maxSnapshotLines: 1200,
        reservedInteractiveSlots: 1,
        contextRatio: { input: 0.65, output: 0.35 },
      }
    : {
        name: '16gb-tier',
        maxWorkers: env.COMMAND_CENTER_LOW_LATENCY === '1' ? 1 : 2,
        maxSnapshotBytes: 32768,
        maxSnapshotLines: 600,
        reservedInteractiveSlots: 1,
        contextRatio: { input: 0.65, output: 0.35 },
      };
}

export class JobSemaphore {
  private active = 0;
  private waiting: Array<(value: void) => void> = [];
  constructor(private maxActive: number) {}
  get activeCount() {
    return this.active;
  }
  get waitingCount() {
    return this.waiting.length;
  }
  setLimit(limit: number) {
    this.maxActive = Math.max(1, limit);
  }
  async run<T>(job: () => Promise<T>): Promise<T> {
    await new Promise<void>((resolve) => {
      if (this.active < this.maxActive) {
        this.active++;
        resolve();
      } else {
        this.waiting.push(resolve);
      }
    });
    try {
      return await job();
    } finally {
      this.active--;
      const next = this.waiting.shift();
      if (next) {
        this.active++;
        next();
      }
    }
  }
}

export function boundSnapshot(
  content: string,
  tier: RuntimeTier,
): { content: string; truncated: boolean; bytes: number; lines: number } {
  const bytesLimit = tier.maxSnapshotBytes;
  let slice = content;
  const bytes = Buffer.from(slice, 'utf8');
  if (bytes.length > bytesLimit) slice = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, bytesLimit));
  const allLines = slice.split(/\r?\n/);
  if (allLines.length > tier.maxSnapshotLines) slice = allLines.slice(0, tier.maxSnapshotLines).join('\n');
  const truncated = slice !== content;
  return {
    content: slice,
    truncated,
    bytes: Buffer.byteLength(slice, 'utf8'),
    lines: slice.split(/\r?\n/).length,
  };
}

const V0_URL = 'http://localhost:1234/api/v0/models';
const V1_URL = 'http://localhost:1234/v1/models';

export class RuntimeController {
  readonly tier: RuntimeTier;
  readonly semaphore: JobSemaphore;
  readonly interactiveSemaphore: JobSemaphore;
  private cached: RuntimeContext | null = null;
  private readonly ttlMs = 15000;
  private readonly probeTimeoutMs = 1800;

  constructor(totalMemory = os.totalmem(), env = process.env) {
    this.tier = tierForTotalMemory(totalMemory, env);
    const hardMemoryFloor = 2 * 1024 ** 3;
    if (os.freemem() < hardMemoryFloor) {
      this.tier.maxWorkers = 1;
      this.tier.maxSnapshotBytes = Math.min(this.tier.maxSnapshotBytes, 32768);
      this.tier.maxSnapshotLines = Math.min(this.tier.maxSnapshotLines, 600);
    }
    const batchWorkers = Math.max(1, this.tier.maxWorkers - this.tier.reservedInteractiveSlots);
    this.semaphore = new JobSemaphore(batchWorkers);
    this.interactiveSemaphore = new JobSemaphore(this.tier.reservedInteractiveSlots);
  }

  async probe(force = false): Promise<RuntimeContext> {
    if (!force && this.cached && Date.now() - this.cached.probedAt < this.ttlMs) return this.cached;
    let contextLength: number | null = null;
    let source: RuntimeContext['source'] = 'default';
    let modelId: string | null = null;
    try {
      const r = await fetch(V0_URL, {
        signal: AbortSignal.timeout(this.probeTimeoutMs),
        redirect: 'error',
      });
      if (r.ok) {
        const data = await r.json() as { data?: Array<Record<string, unknown>> };
        if (Array.isArray(data.data)) {
          const active = data.data.find((m) =>
            m.state === 'loaded' || m.status === 'loaded' || m.loaded === true
          ) ?? data.data.find((m) => m.loaded_context_length);
          const candidate = active?.loaded_context_length;
          if (typeof candidate === 'number' && candidate > 0) {
            contextLength = candidate;
            source = 'loaded_context_length';
          }
          const metadataContext = active?.context_length ?? active?.max_context_length;
          if (!contextLength && typeof metadataContext === 'number' && metadataContext > 0) {
            contextLength = metadataContext;
            source = 'metadata';
          }
          if (typeof active?.id === 'string') modelId = active.id;
        }
      }
    } catch {
      // Fall through to /v1/models.
    }
    if (!contextLength) {
      try {
        const r = await fetch(V1_URL, {
          signal: AbortSignal.timeout(this.probeTimeoutMs),
          redirect: 'error',
        });
        if (r.ok) {
          const data = await r.json() as { data?: Array<Record<string, unknown>> };
          const active = data.data?.find((m) => m.loaded === true || m.state === 'loaded');
          if (typeof active?.id === 'string') modelId = active.id;
          source = 'v1';
        }
      } catch {
        // Safe default below.
      }
    }
    if (!contextLength) {
      contextLength = this.tier.name === '32gb-tier' ? 8192 : 4096;
      source = 'default';
    }
    contextLength = Math.min(contextLength, 131072);
    const inputTokens = Math.floor(contextLength * this.tier.contextRatio.input);
    const outputTokens = Math.floor(contextLength * this.tier.contextRatio.output);
    const result: RuntimeContext = {
      contextLength,
      source,
      modelId,
      probedAt: Date.now(),
      tier: this.tier,
      inputTokens,
      outputTokens,
      interactiveOutputTokens: Math.min(outputTokens, 512),
    };
    this.cached = result;
    return result;
  }

  getStatus() {
    return {
      tier: this.tier,
      host: {
        totalMemoryBytes: os.totalmem(),
        freeMemoryBytes: os.freemem(),
      },
      semaphore: {
        active: this.semaphore.activeCount,
        waiting: this.semaphore.waitingCount,
      },
      interactiveSemaphore: {
        active: this.interactiveSemaphore.activeCount,
        waiting: this.interactiveSemaphore.waitingCount,
      },
      context: this.cached,
    };
  }

  onContextOverflow(error: unknown) {
    const text = error instanceof Error ? error.message : String(error);
    if (/context|too many tokens|token limit|overflow/i.test(text)) return this.probe(true);
    return Promise.resolve(this.cached);
  }

  onRuntimeFailure(error: unknown) {
    const text = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    if (!/(oom|out of memory|timeout|timed out|aborted)/.test(text)) return false;
    const minimumWorkers = 1;
    this.tier.maxWorkers = Math.max(minimumWorkers, this.tier.maxWorkers - 1);
    this.tier.maxSnapshotBytes = Math.max(8192, Math.floor(this.tier.maxSnapshotBytes / 2));
    this.tier.maxSnapshotLines = Math.max(200, Math.floor(this.tier.maxSnapshotLines / 2));
    this.semaphore.setLimit(Math.max(1, this.tier.maxWorkers - this.tier.reservedInteractiveSlots));
    this.interactiveSemaphore.setLimit(this.tier.reservedInteractiveSlots);
    this.cached = null;
    return true;
  }
}
