export interface ChunkCoord {
  cx: number;
  cz: number;
}

export interface ChunkAsset {
  dispose(): void;
}

export interface ChunkRecord<T extends ChunkAsset = ChunkAsset> {
  key: string;
  cx: number;
  cz: number;
  tier: 'active' | 'prefetch';
  asset: T;
}

export type ChunkLoader<T extends ChunkAsset> = (
  coord: ChunkCoord,
  signal: AbortSignal,
) => Promise<T>;

export interface ChunkManagerOptions {
  maxConcurrent?: number;
  maxEvents?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  onError?: (key: string, error: unknown, retrying: boolean) => void;
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function getWindowCoords(
  centerX: number,
  centerZ: number,
): { active: ChunkCoord[]; prefetch: ChunkCoord[] } {
  const active: ChunkCoord[] = [];
  const prefetch: ChunkCoord[] = [];
  for (let dx = -2; dx <= 2; dx += 1) {
    for (let dz = -2; dz <= 2; dz += 1) {
      const coord = { cx: centerX + dx, cz: centerZ + dz };
      if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) {
        active.push(coord);
      } else {
        prefetch.push(coord);
      }
    }
  }
  return { active, prefetch };
}

export class ChunkManager<T extends ChunkAsset = ChunkAsset> {
  readonly maxConcurrent: number;
  readonly maxEvents: number;
  readonly maxRetries: number;
  readonly retryBaseDelayMs: number;
  private readonly loader: ChunkLoader<T>;
  private readonly onError?: (key: string, error: unknown, retrying: boolean) => void;
  private readonly loaded = new Map<string, ChunkRecord<T>>();
  private readonly inFlight = new Map<
    string,
    { coord: ChunkCoord; tier: 'active' | 'prefetch'; controller: AbortController; attempt: number }
  >();
  private readonly queue: Array<{ coord: ChunkCoord; key: string; tier: 'active' | 'prefetch'; attempt: number }> = [];
  private readonly retryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private center: ChunkCoord | null = null;
  readonly events: string[] = [];

  constructor(loader: ChunkLoader<T>, options: number | ChunkManagerOptions = 2) {
    const opts: ChunkManagerOptions = typeof options === 'number' ? { maxConcurrent: options } : options;
    this.loader = loader;
    this.maxConcurrent = Math.max(2, Math.min(3, opts.maxConcurrent ?? 2));
    this.maxEvents = Math.max(10, opts.maxEvents ?? 200);
    this.maxRetries = Math.max(0, opts.maxRetries ?? 0);
    this.retryBaseDelayMs = Math.max(0, opts.retryBaseDelayMs ?? 50);
    this.onError = opts.onError;
  }

  private recordEvent(event: string): void {
    if (this.events.length >= this.maxEvents) {
      this.events.shift();
    }
    this.events.push(event);
  }

  getLoadedKeys(): string[] {
    return Array.from(this.loaded.keys());
  }

  getInFlightCount(): number {
    return this.inFlight.size;
  }

  getCenter(): ChunkCoord | null {
    return this.center;
  }

  getQueueCount(): number {
    return this.queue.length;
  }

  getRetryTimerCount(): number {
    return this.retryTimers.size;
  }

  /**
   * Update active center (cx, cz). Always evicts out-of-range chunks before allocating new ones.
   * Aborted in-flight jobs keep their concurrency slot until their loader promise settles.
   */
  updateCenter(cx: number, cz: number): void {
    this.center = { cx, cz };
    const { active, prefetch } = getWindowCoords(cx, cz);
    const activeSet = new Set(active.map((c) => chunkKey(c.cx, c.cz)));
    const keepSet = new Set([...active, ...prefetch].map((c) => chunkKey(c.cx, c.cz)));

    // 1. Evict-before-allocate
    for (let i = this.queue.length - 1; i >= 0; i -= 1) {
      if (!keepSet.has(this.queue[i].key)) {
        this.queue.splice(i, 1);
      }
    }

    for (const [key, timer] of this.retryTimers.entries()) {
      if (!keepSet.has(key)) {
        clearTimeout(timer);
        this.retryTimers.delete(key);
      }
    }

    for (const [key, job] of this.inFlight.entries()) {
      if (!keepSet.has(key) && !job.controller.signal.aborted) {
        job.controller.abort();
        // Keep job in inFlight until loader settles so concurrency cap is respected
        this.recordEvent(`abort:${key}`);
      }
    }

    for (const [key, record] of this.loaded.entries()) {
      if (!keepSet.has(key)) {
        record.asset.dispose();
        this.loaded.delete(key);
        this.recordEvent(`evict:${key}`);
      } else {
        record.tier = activeSet.has(key) ? 'active' : 'prefetch';
      }
    }

    // 2. Enqueue active (3x3) first, then prefetch (5x5 ring).
    const ordered: Array<{ coord: ChunkCoord; tier: 'active' | 'prefetch' }> = [
      ...active.map((coord) => ({ coord, tier: 'active' as const })),
      ...prefetch.map((coord) => ({ coord, tier: 'prefetch' as const })),
    ];

    for (const item of ordered) {
      const key = chunkKey(item.coord.cx, item.coord.cz);
      const existingJob = this.inFlight.get(key);
      if (this.loaded.has(key) || (existingJob && !existingJob.controller.signal.aborted) || this.retryTimers.has(key)) {
        continue;
      }
      if (this.queue.some((q) => q.key === key)) continue;
      this.queue.push({ coord: item.coord, key, tier: item.tier, attempt: 0 });
    }

    this.pumpQueue();
  }

  private pumpQueue(): void {
    let idx = 0;
    while (this.inFlight.size < this.maxConcurrent && idx < this.queue.length) {
      const candidate = this.queue[idx];
      if (this.inFlight.has(candidate.key)) {
        idx += 1;
        continue;
      }
      const next = this.queue.splice(idx, 1)[0];

      const controller = new AbortController();
      this.inFlight.set(next.key, {
        coord: next.coord,
        tier: next.tier,
        controller,
        attempt: next.attempt,
      });
      this.recordEvent(`alloc:${next.key}`);

      void this.loader(next.coord, controller.signal)
        .then((asset) => {
          const current = this.inFlight.get(next.key);
          if (current?.controller === controller) {
            this.inFlight.delete(next.key);
          }
          if (controller.signal.aborted || !current || current.controller !== controller) {
            asset.dispose();
            this.pumpQueue();
            return;
          }
          this.loaded.set(next.key, {
            key: next.key,
            cx: next.coord.cx,
            cz: next.coord.cz,
            tier: next.tier,
            asset,
          });
          this.pumpQueue();
        })
        .catch((err) => {
          const current = this.inFlight.get(next.key);
          if (current?.controller === controller) {
            this.inFlight.delete(next.key);
          }
          if (controller.signal.aborted || !current || current.controller !== controller) {
            this.pumpQueue();
            return;
          }
          const msg = err instanceof Error ? err.message : String(err);
          this.recordEvent(`error:${next.key}:${msg}`);
          if (next.attempt < this.maxRetries) {
            const nextAttempt = next.attempt + 1;
            this.onError?.(next.key, err, true);
            this.recordEvent(`retry:${next.key}:attempt=${nextAttempt}`);
            const delay = this.retryBaseDelayMs * nextAttempt;
            const timer = setTimeout(() => {
              this.retryTimers.delete(next.key);
              if (!this.loaded.has(next.key) && !this.inFlight.has(next.key)) {
                this.queue.unshift({ coord: next.coord, key: next.key, tier: next.tier, attempt: nextAttempt });
                this.pumpQueue();
              }
            }, delay);
            this.retryTimers.set(next.key, timer);
          } else {
            this.onError?.(next.key, err, false);
            this.recordEvent(`no-retry:${next.key}`);
          }
          this.pumpQueue();
        });
    }
  }

  disposeAll(): void {
    this.queue.length = 0;
    for (const timer of this.retryTimers.values()) {
      clearTimeout(timer);
    }
    this.retryTimers.clear();
    for (const [key, job] of this.inFlight.entries()) {
      if (!job.controller.signal.aborted) {
        job.controller.abort();
        this.recordEvent(`abort:${key}`);
      }
      // Keep job in inFlight until its loader promise settles so concurrency slots are preserved
    }
    for (const [key, record] of this.loaded.entries()) {
      record.asset.dispose();
      this.recordEvent(`evict:${key}`);
    }
    this.loaded.clear();
  }
}
