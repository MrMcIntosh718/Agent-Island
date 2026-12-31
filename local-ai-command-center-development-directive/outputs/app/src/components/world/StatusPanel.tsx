import React from 'react';

export interface ChunkResourceStats {
  loadedChunks: number;
  inFlightChunks: number;
  activeResources: number;
  events: number;
}

export interface StatusPanelProps {
  stats: ChunkResourceStats;
  error?: string;
}

export type StatusState = 'empty' | 'loading' | 'healthy' | 'error';

/**
 * Determine status panel state from stats and error.
 * Empty = all zeros, Loading = low activity, Error = has error string.
 */
export function getStatusState(stats: ChunkResourceStats, error?: string): StatusState {
  if (error) return 'error';
  if (stats.loadedChunks === 0 && stats.activeResources === 0 && stats.events === 0) return 'empty';
  if (stats.loadedChunks < 3 && stats.activeResources < 2) return 'loading';
  return 'healthy';
}

/**
 * StatusPanel — chunk/resource lifecycle status display with empty/loading/error/healthy states.
 * Defaults: loadedChunks=0, inFlightChunks=0, activeResources=0, events=0 (empty state).
 */
export const StatusPanel: React.FC<StatusPanelProps> = ({ stats, error }) => {
  const state = getStatusState(stats, error);

  return (
    <div className="island-status-panel" data-testid="chunk-resource-status-panel">
      {state === 'error' ? (
        <div role="alert" className="status-error">
          <strong>Chunk/Resource Status</strong>
          <div>{error}</div>
        </div>
      ) : state === 'empty' ? (
        <div className="status-empty">
          <strong>Chunk/Resource Status</strong>
          <div>Initializing…</div>
        </div>
      ) : state === 'loading' ? (
        <div className="status-loading">
          <strong>Chunk/Resource Status</strong>
          <div>Loaded: {stats.loadedChunks} · In-flight: {stats.inFlightChunks}</div>
          <div>Resources: {stats.activeResources} · Events: {stats.events}</div>
          <div className="text-xs opacity-70">Low activity — system may be starting up</div>
        </div>
      ) : (
        <div className="status-healthy">
          <strong>Chunk/Resource Status</strong>
          <div>Loaded: {stats.loadedChunks} · In-flight: {stats.inFlightChunks}</div>
          <div>Resources: {stats.activeResources} · Events: {stats.events}</div>
        </div>
      )}
    </div>
  );
};
