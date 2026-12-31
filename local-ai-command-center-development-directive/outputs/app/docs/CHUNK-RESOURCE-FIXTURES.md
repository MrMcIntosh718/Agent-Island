# Chunk/Resource Test Fixtures

## Overview

Test fixtures for the chunk manager and resource lifecycle registry.
These fixtures cover the core lifecycle contracts and race conditions.

## Fixture Coverage

### ChunkManager (`src/world/chunkManager.ts`)

| Fixture | File | Verifies |
|---------|------|----------|
| Teleport-back requeue | `tests/chunk-manager.test.ts` | Moving center away then back re-queues evicted prefetch chunks |
| Concurrency cap | `tests/chunk-manager.test.ts` | maxConcurrent limits in-flight loaders to 2-3 |
| Evict-before-allocate | `tests/chunk-manager.test.ts` | Old chunks disposed before new ones allocated on move |
| Abort in-flight loads | `tests/chunk-manager.test.ts` | Loader aborts when chunks fall outside new window |
| Retry/no-retry events | `tests/chunk-manager.test.ts` | onError callback fires with retrying flag |
| Events capped at 200 | `tests/chunk-manager.test.ts` | `recordEvent()` enforces ring buffer at `maxEvents` (default 200) |
| disposeAll clears queue | `tests/chunk-manager.test.ts` | `disposeAll()` zeroes queue immediately |
| disposeAll preserves slots | `tests/chunk-manager.test.ts` | Concurrency slots stay occupied until settled loaders finish |
| Retry timers cleared | `tests/chunk-manager.test.ts` | `disposeAll()` cancels all retry timers |

### ResourceRegistry (`src/world/resourceLifecycle.ts`)

| Fixture | File | Verifies |
|---------|------|----------|
| Refcount tracking | `tests/resource-lifecycle.test.ts` | Shared assets dispose only at refCount 0 |
| Unknown asset release | `tests/resource-lifecycle.test.ts` | Warn-and-keep, no throw |
| Double-dispose no-op | `tests/resource-lifecycle.test.ts` | Second release returns false, dispose called once |
| Load-with-abort | `tests/resource-lifecycle.test.ts` | Aborted loaders dispose late asset, never enter manifest |
| Duplicate acquisition | `tests/resource-lifecycle.test.ts` | Throws on conflicting resource, disposes duplicate |
| Pinned survival | `tests/resource-lifecycle.test.ts` | `pin()` + `disposeUnpinned()` does not dispose pinned assets |
| disposeAllForTest | `tests/resource-lifecycle.test.ts` | Un-pins, zeros refCount, disposes every entry exactly once |
| activeCount after disposeAllForTest | `tests/resource-lifecycle.test.ts` | Returns 0 even for pinned assets |
| pin/unpin after disposeAllForTest | `tests/resource-lifecycle.test.ts` | Returns false for disposed entries |

## HUD Boilerplate

### HudPanel (`src/components/world/HudPanel.tsx`)

Renderer performance HUD component with four states:

| State | Condition | Display |
|-------|-----------|---------|
| `empty` | fps=0, draws=0, tris=0 | "Initializing…" |
| `loading` | FPS 1-9 | FPS, draws, tris + warning |
| `healthy` | FPS >= 10 | Full stats (fps, draws, tris, geometries, textures, programs) |
| `error` | error prop provided | Error message in alert role |

### StatusPanel (`src/components/world/StatusPanel.tsx`)

Chunk/resource lifecycle status panel with four states:

| State | Condition | Display |
|-------|-----------|---------|
| `empty` | loadedChunks=0, activeResources=0, events=0 | "Initializing…" |
| `loading` | loadedChunks < 3 AND activeResources < 2 | Stats + "starting up" warning |
| `healthy` | loadedChunks >= 3 OR activeResources >= 2 | Full stats |
| `error` | error prop provided | Error message in alert role |

## Design Decisions

- **No interface changes**: All fixtures test against existing ChunkManager and ResourceRegistry interfaces exactly as they are.
- **No wiring**: HudPanel and StatusPanel are standalone components — not wired into World.tsx.
- **Events capped at 200**: Default `maxEvents` is 200; the ring buffer uses `shift()` to evict oldest entries.
- **disposeAll slot races**: Slots remain occupied until settled loaders finish (not until disposeAll returns).
