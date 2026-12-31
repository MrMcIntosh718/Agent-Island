import { describe, expect, it, vi } from 'vitest';
import { ResourceRegistry } from '../src/world/resourceLifecycle';

describe('ResourceRegistry disposal contract', () => {
  it('tracks shared atlas/material/skeleton refcount and disposes only at zero', () => {
    const registry = new ResourceRegistry();
    const atlas = { dispose: vi.fn() };
    const mat = { dispose: vi.fn() };
    const skeleton = { dispose: vi.fn() };

    registry.acquire('shared:atlas', 'atlas', atlas, { shared: true });
    registry.acquire('shared:atlas', 'atlas', atlas, { shared: true });
    registry.acquire('shared:mat', 'material', mat, { shared: true });
    registry.acquire('shared:skel', 'skeleton', skeleton, { shared: true });

    expect(registry.getEntry('shared:atlas')?.refCount).toBe(2);
    expect(registry.getManifest()).toHaveLength(3);

    expect(registry.release('shared:atlas')).toBe(true);
    expect(atlas.dispose).not.toHaveBeenCalled();
    expect(registry.getEntry('shared:atlas')?.refCount).toBe(1);

    expect(registry.release('shared:atlas')).toBe(true);
    expect(atlas.dispose).toHaveBeenCalledTimes(1);
    expect(registry.getEntry('shared:atlas')?.disposed).toBe(true);

    expect(registry.release('shared:mat')).toBe(true);
    expect(registry.release('shared:skel')).toBe(true);
    expect(mat.dispose).toHaveBeenCalledTimes(1);
    expect(skeleton.dispose).toHaveBeenCalledTimes(1);
  });

  it('warns and keeps on unknown asset release without throwing', () => {
    const warn = vi.fn();
    const registry = new ResourceRegistry(warn);

    expect(registry.release('missing:texture')).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('missing:texture');
  });

  it('treats double-dispose as a safe no-op', () => {
    const registry = new ResourceRegistry();
    const geom = { dispose: vi.fn() };

    registry.acquire('geom:rock', 'geometry', geom, { shared: false });
    expect(registry.release('geom:rock')).toBe(true);
    expect(registry.release('geom:rock')).toBe(false);
    expect(geom.dispose).toHaveBeenCalledTimes(1);
  });

  it('aborts late load and immediately disposes resolved resource without registering', async () => {
    const registry = new ResourceRegistry();
    const lateAsset = { dispose: vi.fn() };
    const controller = new AbortController();

    let resolveLoad!: (value: typeof lateAsset) => void;
    const pending = registry.loadWithAbort(
      'chunk:late',
      'geometry',
      () =>
        new Promise<typeof lateAsset>((resolve) => {
          resolveLoad = resolve;
        }),
      controller,
    );

    controller.abort();
    resolveLoad(lateAsset);
    const entry = await pending;

    expect(entry).toBeNull();
    expect(lateAsset.dispose).toHaveBeenCalledTimes(1);
    expect(registry.getEntry('chunk:late')).toBeUndefined();
  });

  it('warns, disposes duplicate, and throws when acquiring same id with different resource', () => {
    const warn = vi.fn();
    const registry = new ResourceRegistry(warn);
    const first = { dispose: vi.fn() };
    const duplicate = { dispose: vi.fn() };

    registry.acquire('shared:atlas', 'atlas', first, { shared: true });
    expect(() => registry.acquire('shared:atlas', 'atlas', duplicate, { shared: true })).toThrow(
      /Conflicting resource instance/,
    );
    expect(warn).toHaveBeenCalledTimes(1);
    expect(duplicate.dispose).toHaveBeenCalledTimes(1);
    expect(first.dispose).not.toHaveBeenCalled();
  });

  it('never disposes pinned shared assets on chunk unload or disposeUnpinned', () => {
    const registry = new ResourceRegistry();
    const pinnedAtlas = { dispose: vi.fn() };
    const unpinnedChunk = { dispose: vi.fn() };

    registry.acquire('avatar:atlas', 'atlas', pinnedAtlas, { shared: true, pinned: true });
    registry.acquire('chunk:0,0', 'geometry', unpinnedChunk, { shared: false });

    expect(registry.release('avatar:atlas')).toBe(true);
    expect(pinnedAtlas.dispose).not.toHaveBeenCalled();
    expect(registry.getEntry('avatar:atlas')?.disposed).toBe(false);

    registry.disposeUnpinned();
    expect(unpinnedChunk.dispose).toHaveBeenCalledTimes(1);
    expect(pinnedAtlas.dispose).not.toHaveBeenCalled();

    registry.disposeAllForTest();
    expect(pinnedAtlas.dispose).toHaveBeenCalledTimes(1);
  });

  describe('disposeAll slot races', () => {
    it('disposeAllForTest un-pins, zeros refCount, disposes every entry exactly once', () => {
      const registry = new ResourceRegistry();
      const pinnedAtlas = { dispose: vi.fn() };
      const unpinnedMat = { dispose: vi.fn() };
      const normalGeo = { dispose: vi.fn() };

      registry.acquire('avatar:atlas', 'atlas', pinnedAtlas, { shared: true, pinned: true });
      registry.acquire('chunk:0,0', 'material', unpinnedMat, { shared: true });
      registry.acquire('geom:rock', 'geometry', normalGeo, { shared: false });

      // Pin and unpin one entry — should still dispose on disposeAllForTest
      registry.unpin('avatar:atlas');

      registry.disposeAllForTest();
      expect(pinnedAtlas.dispose).toHaveBeenCalledTimes(1);
      expect(unpinnedMat.dispose).toHaveBeenCalledTimes(1);
      expect(normalGeo.dispose).toHaveBeenCalledTimes(1);

      // All entries should be disposed
      const manifest = registry.getManifest();
      expect(manifest).toHaveLength(3);
      expect(manifest.every((e) => e.disposed)).toBe(true);
    });

    it('activeCount returns 0 after disposeAllForTest even for pinned assets', () => {
      const registry = new ResourceRegistry();
      registry.acquire('pinned:atlas', 'atlas', { dispose: vi.fn() }, { shared: true, pinned: true });
      expect(registry.activeCount()).toBe(1);

      registry.disposeAllForTest();
      expect(registry.activeCount()).toBe(0);
    });

    it('pin() after disposeAllForTest returns false for disposed entries', () => {
      const registry = new ResourceRegistry();
      registry.acquire('ghost:id', 'texture', { dispose: vi.fn() }, { shared: true });
      expect(registry.activeCount()).toBe(1);

      registry.disposeAllForTest();
      expect(registry.pin('ghost:id')).toBe(false);
      expect(registry.unpin('ghost:id')).toBe(false);
    });
  });
});
