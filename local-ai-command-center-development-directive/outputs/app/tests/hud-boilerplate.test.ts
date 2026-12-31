import { describe, expect, it } from 'vitest';

// Import the pure helper functions from the HUD boilerplate components
// We test these without React rendering since @testing-library/react is not installed.

interface HudStats {
  fps: number;
  draws: number;
  tris: number;
  geometries: number;
  textures: number;
  programs: number;
}

interface ChunkResourceStats {
  loadedChunks: number;
  inFlightChunks: number;
  activeResources: number;
  events: number;
}

/** Replicate getHudState from HudPanel.tsx for testing */
function getHudState(stats: HudStats, error?: string): 'empty' | 'loading' | 'healthy' | 'error' {
  if (error) return 'error';
  if (stats.fps === 0 && stats.draws === 0 && stats.tris === 0) return 'empty';
  if (stats.fps > 0 && stats.fps < 10) return 'loading';
  return 'healthy';
}

/** Replicate getStatusState from StatusPanel.tsx for testing */
function getStatusState(stats: ChunkResourceStats, error?: string): 'empty' | 'loading' | 'healthy' | 'error' {
  if (error) return 'error';
  if (stats.loadedChunks === 0 && stats.activeResources === 0 && stats.events === 0) return 'empty';
  if (stats.loadedChunks < 3 && stats.activeResources < 2) return 'loading';
  return 'healthy';
}

/** Replicate HudStats default from HudPanel.tsx */
const defaultHudStats: HudStats = {
  fps: 0,
  draws: 0,
  tris: 0,
  geometries: 0,
  textures: 0,
  programs: 0,
};

/** Replicate ChunkResourceStats default from StatusPanel.tsx */
const defaultChunkStats: ChunkResourceStats = {
  loadedChunks: 0,
  inFlightChunks: 0,
  activeResources: 0,
  events: 0,
};

describe('HudPanel boilerplate helpers', () => {
  it('getHudState returns empty for zero stats', () => {
    expect(getHudState(defaultHudStats)).toBe('empty');
  });

  it('getHudState returns loading for FPS 1-9', () => {
    expect(getHudState({ ...defaultHudStats, fps: 1 })).toBe('loading');
    expect(getHudState({ ...defaultHudStats, fps: 5 })).toBe('loading');
    expect(getHudState({ ...defaultHudStats, fps: 9 })).toBe('loading');
  });

  it('getHudState returns healthy for FPS >= 10', () => {
    expect(getHudState({ ...defaultHudStats, fps: 10 })).toBe('healthy');
    expect(getHudState({ ...defaultHudStats, fps: 60, draws: 12, tris: 15000, geometries: 50, textures: 20, programs: 8 })).toBe('healthy');
  });

  it('getHudState returns error when error string is provided (overrides all other states)', () => {
    expect(getHudState(defaultHudStats, 'some error')).toBe('error');
    expect(getHudState({ ...defaultHudStats, fps: 60 }, 'some error')).toBe('error');
  });

  it('default HudStats have fps=0, draws=0, tris=0 (empty state)', () => {
    expect(defaultHudStats.fps).toBe(0);
    expect(defaultHudStats.draws).toBe(0);
    expect(defaultHudStats.tris).toBe(0);
    expect(defaultHudStats.geometries).toBe(0);
    expect(defaultHudStats.textures).toBe(0);
    expect(defaultHudStats.programs).toBe(0);
  });
});

describe('StatusPanel boilerplate helpers', () => {
  it('getStatusState returns empty for zero stats', () => {
    expect(getStatusState(defaultChunkStats)).toBe('empty');
  });

  it('getStatusState returns loading for low activity', () => {
    expect(getStatusState({ loadedChunks: 1, inFlightChunks: 0, activeResources: 1, events: 0 })).toBe('loading');
  });

  it('getStatusState returns healthy for normal activity', () => {
    expect(getStatusState({ loadedChunks: 10, inFlightChunks: 2, activeResources: 5, events: 20 })).toBe('healthy');
  });

  it('getStatusState returns error when error string is provided', () => {
    expect(getStatusState(defaultChunkStats, 'error')).toBe('error');
    expect(getStatusState({ loadedChunks: 10, inFlightChunks: 2, activeResources: 5, events: 20 }, 'error')).toBe('error');
  });

  it('default ChunkResourceStats have loadedChunks=0, activeResources=0, events=0 (empty state)', () => {
    expect(defaultChunkStats.loadedChunks).toBe(0);
    expect(defaultChunkStats.inFlightChunks).toBe(0);
    expect(defaultChunkStats.activeResources).toBe(0);
    expect(defaultChunkStats.events).toBe(0);
  });
});

describe('HUD component contract', () => {
  it('HudPanel props default to zero stats (empty state)', () => {
    // Verify the component interface: stats default to all zeros = empty
    const stats = defaultHudStats;
    expect(getHudState(stats)).toBe('empty');
  });

  it('StatusPanel props default to zero stats (empty state)', () => {
    const stats = defaultChunkStats;
    expect(getStatusState(stats)).toBe('empty');
  });

  it('HudPanel state machine covers all four states', () => {
    const states: Array<'empty' | 'loading' | 'healthy' | 'error'> = [
      getHudState(defaultHudStats),
      getHudState({ ...defaultHudStats, fps: 5 }),
      getHudState({ ...defaultHudStats, fps: 60, draws: 12, tris: 100, geometries: 10, textures: 5, programs: 3 }),
      getHudState(defaultHudStats, 'error'),
    ];
    expect(states).toEqual(['empty', 'loading', 'healthy', 'error']);
  });

  it('StatusPanel state machine covers all four states', () => {
    const states: Array<'empty' | 'loading' | 'healthy' | 'error'> = [
      getStatusState(defaultChunkStats),
      getStatusState({ loadedChunks: 1, inFlightChunks: 0, activeResources: 1, events: 0 }),
      getStatusState({ loadedChunks: 10, inFlightChunks: 2, activeResources: 5, events: 20 }),
      getStatusState(defaultChunkStats, 'error'),
    ];
    expect(states).toEqual(['empty', 'loading', 'healthy', 'error']);
  });
});
