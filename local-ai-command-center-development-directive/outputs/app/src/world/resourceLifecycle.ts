export type ResourceKind = 'atlas' | 'material' | 'skeleton' | 'geometry' | 'texture';

export interface DisposableResource {
  dispose(): void;
}

export interface OwnershipEntry {
  readonly id: string;
  readonly kind: ResourceKind;
  readonly shared: boolean;
  pinned: boolean;
  refCount: number;
  disposed: boolean;
  readonly loadedAt: number;
  readonly resource: DisposableResource;
}

export class ResourceRegistry {
  private readonly manifest = new Map<string, OwnershipEntry>();
  private readonly warnFn: (message: string) => void;

  constructor(warnFn: (message: string) => void = (msg) => console.warn(msg)) {
    this.warnFn = warnFn;
  }

  /**
   * Populate ownership manifest at load.
   * Same id + same resource increments refCount; same id + different resource warns, disposes the incoming duplicate, and throws.
   */
  acquire<T extends DisposableResource>(
    id: string,
    kind: ResourceKind,
    resource: T,
    options: { shared?: boolean; pinned?: boolean; now?: number } = {},
  ): OwnershipEntry {
    const existing = this.manifest.get(id);
    if (existing && !existing.disposed) {
      if (existing.resource !== resource) {
        this.warnFn(`[ResourceRegistry] Conflicting resource for "${id}" — disposing duplicate incoming resource.`);
        resource.dispose();
        throw new Error(`Conflicting resource instance acquired for "${id}"`);
      }
      existing.refCount += 1;
      if (options.pinned) {
        existing.pinned = true;
      }
      return existing;
    }

    const entry: OwnershipEntry = {
      id,
      kind,
      shared: options.shared ?? (kind === 'atlas' || kind === 'material' || kind === 'skeleton'),
      pinned: options.pinned ?? false,
      refCount: 1,
      disposed: false,
      loadedAt: options.now ?? Date.now(),
      resource,
    };
    this.manifest.set(id, entry);
    return entry;
  }

  pin(id: string): boolean {
    const entry = this.manifest.get(id);
    if (!entry || entry.disposed) return false;
    entry.pinned = true;
    return true;
  }

  unpin(id: string): boolean {
    const entry = this.manifest.get(id);
    if (!entry || entry.disposed) return false;
    entry.pinned = false;
    if (entry.refCount === 0) {
      entry.resource.dispose();
      entry.disposed = true;
    }
    return true;
  }

  /**
   * Load an asset with AbortController support. If aborted before or during load,
   * any late-resolved resource is immediately disposed and never enters the manifest.
   */
  async loadWithAbort<T extends DisposableResource>(
    id: string,
    kind: ResourceKind,
    loader: (signal: AbortSignal) => Promise<T>,
    controller: AbortController = new AbortController(),
    options: { shared?: boolean; pinned?: boolean } = {},
  ): Promise<OwnershipEntry | null> {
    if (controller.signal.aborted) {
      return null;
    }

    const resource = await loader(controller.signal);
    if (controller.signal.aborted) {
      resource.dispose();
      return null;
    }

    return this.acquire(id, kind, resource, options);
  }

  /**
   * Release one reference. Unknown assets warn-and-keep; double-dispose is a no-op; pinned assets stay alive at refCount 0.
   */
  release(id: string): boolean {
    const entry = this.manifest.get(id);
    if (!entry) {
      this.warnFn(`[ResourceRegistry] Unknown asset "${id}" — keeping without dispose.`);
      return false;
    }
    if (entry.disposed || entry.refCount <= 0) {
      return false;
    }

    entry.refCount -= 1;
    if (entry.refCount === 0 && !entry.pinned) {
      entry.resource.dispose();
      entry.disposed = true;
    }
    return true;
  }

  getEntry(id: string): OwnershipEntry | undefined {
    return this.manifest.get(id);
  }

  getManifest(): ReadonlyArray<Readonly<OwnershipEntry>> {
    return Array.from(this.manifest.values()).map((entry) => ({ ...entry }));
  }

  activeCount(): number {
    let count = 0;
    for (const entry of this.manifest.values()) {
      if (!entry.disposed && (entry.refCount > 0 || entry.pinned)) count += 1;
    }
    return count;
  }

  disposeUnpinned(): void {
    for (const entry of this.manifest.values()) {
      if (!entry.disposed && !entry.pinned) {
        entry.refCount = 0;
        entry.resource.dispose();
        entry.disposed = true;
      }
    }
  }

  disposeAllForTest(): void {
    for (const entry of this.manifest.values()) {
      if (!entry.disposed) {
        entry.pinned = false;
        entry.refCount = 0;
        entry.resource.dispose();
        entry.disposed = true;
      }
    }
  }
}
