import { describe, expect, it, vi } from 'vitest';
import {
  GpuGate,
  RuntimeController,
  boundSnapshot,
  tierForTotalMemory,
} from '../server/runtime.ts';

describe('runtime tiers', () => {
  it('selects 16 GB and 32 GB tiers at the memory boundary', () => {
    const giB = 1024 ** 3;
    expect(tierForTotalMemory(23 * giB).name).toBe('16gb-tier');
    expect(tierForTotalMemory(24 * giB).name).toBe('32gb-tier');
  });

  it('bounds snapshots by bytes and lines', () => {
    const tier = tierForTotalMemory(16 * 1024 ** 3);
    const result = boundSnapshot(`${'a'.repeat(40000)}\n${'b'.repeat(1000)}`, tier);
    expect(result.truncated).toBe(true);
    expect(result.bytes).toBeLessThanOrEqual(tier.maxSnapshotBytes);
    expect(result.lines).toBeLessThanOrEqual(tier.maxSnapshotLines);
  });

  it('uses native loaded context and splits input/output', async () => {
    vi.stubGlobal('fetch', vi.fn(async () =>
      Response.json({
        data: [{ id: 'active-model', state: 'loaded', loaded_context_length: 32768 }],
      }),
    ));
    const runtime = new RuntimeController(16 * 1024 ** 3);
    const result = await runtime.probe(true);
    expect(result.contextLength).toBe(32768);
    expect(result.source).toBe('loaded_context_length');
    expect(result.inputTokens).toBe(21299);
    expect(result.outputTokens).toBe(11468);
    expect(result.interactiveOutputTokens).toBe(512);
    vi.unstubAllGlobals();
  });

  it('falls back safely when both probe endpoints fail', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline');
    }));
    const runtime = new RuntimeController(16 * 1024 ** 3);
    const result = await runtime.probe(true);
    expect(result.contextLength).toBe(4096);
    expect(result.source).toBe('default');
    vi.unstubAllGlobals();
  });

  it('downgrades workers and snapshot caps after runtime failure', () => {
    const runtime = new RuntimeController(32 * 1024 ** 3);
    expect(runtime.interactiveSemaphore).toBeDefined();
    expect(runtime.tier.reservedInteractiveSlots).toBe(1);
    expect(runtime.onRuntimeFailure(new Error('CUDA out of memory'))).toBe(true);
    expect(runtime.tier.maxWorkers).toBeGreaterThanOrEqual(1);
    expect(runtime.tier.maxWorkers).toBeLessThanOrEqual(4);
    expect(runtime.tier.maxSnapshotBytes).toBeLessThanOrEqual(32768);
  });

  it('prioritizes interactive GPU work and blocks new heavy work during Genie holds', async () => {
    const gate = new GpuGate();
    const events: string[] = [];
    let finishHeavy!: () => void;
    const started = new Promise<void>((resolve) => {
      void gate.run('heavy', async () => {
        events.push('heavy-start');
        resolve();
        await new Promise<void>((done) => { finishHeavy = done; });
      });
    });
    await started;
    const holdReady = gate.acquireHold();
    const heavyWaiter = gate.run('heavy', async () => { events.push('queued-heavy'); });
    const interactiveWaiter = gate.run('interactive', async () => { events.push('interactive'); });
    finishHeavy();
    const holdId = await holdReady;
    await interactiveWaiter;
    expect(events).toEqual(['heavy-start', 'interactive']);
    expect(gate.heartbeat(holdId)).toBe(true);
    expect(gate.release(holdId)).toBe(true);
    await heavyWaiter;
    expect(events).toEqual(['heavy-start', 'interactive', 'queued-heavy']);
  });
});
