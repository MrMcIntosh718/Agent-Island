import { describe, expect, it, vi } from 'vitest';
import { ChunkAsset, ChunkManager, getWindowCoords } from '../src/world/chunkManager';

describe('ChunkManager skeleton', () => {
  it('computes 3x3 active (9) and 5x5 prefetch ring (16) coordinates', () => {
    const { active, prefetch } = getWindowCoords(0, 0);
    expect(active).toHaveLength(9);
    expect(prefetch).toHaveLength(16);
  });

  it('enforces concurrency cap of 2-3 and evicts before allocating on move', async () => {
    let currentInFlight = 0;
    let maxObservedInFlight = 0;
    const disposed: string[] = [];
    const resolvers = new Map<string, () => void>();

    const manager = new ChunkManager(async ({ cx, cz }, signal) => {
      const key = `${cx},${cz}`;
      currentInFlight += 1;
      maxObservedInFlight = Math.max(maxObservedInFlight, currentInFlight);
      await new Promise<void>((resolve) => {
        if (signal.aborted) {
          resolve();
          return;
        }
        signal.addEventListener('abort', () => resolve(), { once: true });
        resolvers.set(key, resolve);
      });
      currentInFlight -= 1;
      return { dispose: () => disposed.push(key) };
    }, 2);

    manager.updateCenter(0, 0);
    expect(manager.getInFlightCount()).toBeLessThanOrEqual(2);
    expect(maxObservedInFlight).toBeLessThanOrEqual(2);

    // Resolve all queued chunks for (0,0)
    for (let step = 0; step < 30; step += 1) {
      for (const [k, fn] of Array.from(resolvers.entries())) {
        resolvers.delete(k);
        fn();
      }
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(manager.getLoadedKeys()).toHaveLength(25);

    // Move far away so all 25 old chunks must evict before new allocations
    manager.events.length = 0;
    manager.updateCenter(10, 10);
    const firstAllocIdx = manager.events.findIndex((e) => e.startsWith('alloc:'));
    const lastEvictIdx = manager.events.map((e) => e.startsWith('evict:')).lastIndexOf(true);
    expect(lastEvictIdx).toBeGreaterThanOrEqual(0);
    expect(lastEvictIdx).toBeLessThan(firstAllocIdx);
    expect(disposed).toHaveLength(25);

    manager.disposeAll();
  });

  it('aborts in-flight loads outside the new 5x5 window', async () => {
    const abortedKeys: string[] = [];
    const manager = new ChunkManager(async ({ cx, cz }, signal) => {
      const key = `${cx},${cz}`;
      return new Promise<ChunkAsset>((resolve) => {
        signal.addEventListener(
          'abort',
          () => {
            abortedKeys.push(key);
            resolve({ dispose: vi.fn() });
          },
          { once: true },
        );
      });
    }, 3);

    manager.updateCenter(0, 0);
    expect(manager.getInFlightCount()).toBe(3);

    manager.updateCenter(20, 20);
    await Promise.resolve();
    expect(abortedKeys).toHaveLength(3);
    manager.disposeAll();
  });
});
