import React from 'react';

export interface HudStats {
  fps: number;
  draws: number;
  tris: number;
  geometries: number;
  textures: number;
  programs: number;
}

export interface HudPanelProps {
  stats: HudStats;
  error?: string;
}

/**
 * Status indicator for HUD health states.
 * Empty = zero stats (initializing), Loading = low FPS, Error = has error string.
 */
export type HudState = 'empty' | 'loading' | 'healthy' | 'error';

export function getHudState(stats: HudStats, error?: string): HudState {
  if (error) return 'error';
  if (stats.fps === 0 && stats.draws === 0 && stats.tris === 0) return 'empty';
  if (stats.fps > 0 && stats.fps < 10) return 'loading';
  return 'healthy';
}

/**
 * HudPanel — renderer memory/performance HUD with empty/loading/error/healthy states.
 * Defaults: fps=0, draws=0, tris=0, geometries=0, textures=0, programs=0 (empty state).
 */
export const HudPanel: React.FC<HudPanelProps> = ({ stats, error }) => {
  const state = getHudState(stats, error);

  return (
    <div className="island-memory-hud" data-testid="renderer-memory-hud">
      {state === 'error' ? (
        <div role="alert" className="hud-error">
          <strong>Renderer HUD</strong>
          <div>{error}</div>
        </div>
      ) : state === 'empty' ? (
        <div className="hud-empty">
          <strong>Renderer HUD</strong>
          <div>Initializing…</div>
        </div>
      ) : state === 'loading' ? (
        <div className="hud-loading">
          <strong>Renderer HUD</strong>
          <div>FPS: {stats.fps} · Draws: {stats.draws} · Tris: {stats.tris.toLocaleString()}</div>
          <div className="text-xs opacity-70">Slow frame — rendering may be unstable</div>
        </div>
      ) : (
        <div className="hud-healthy">
          <strong>Renderer HUD</strong>
          <div>FPS: {stats.fps} · Draws: {stats.draws} · Tris: {stats.tris.toLocaleString()}</div>
          <div>Geometries: {stats.geometries} · Textures: {stats.textures} · Programs: {stats.programs}</div>
        </div>
      )}
    </div>
  );
};
