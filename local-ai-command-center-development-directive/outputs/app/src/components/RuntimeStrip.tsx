import { useCallback, useEffect, useRef, useState } from 'react';

interface RuntimeStripProps {
  request: (url: string, body?: unknown) => Promise<any>;
}

const unknown = 'unknown';

export function RuntimeStrip({ request }: RuntimeStripProps) {
  const [runtime, setRuntime] = useState<any>();
  const [error, setError] = useState('');
  const [holdId, setHoldId] = useState('');
  const holdRef = useRef('');
  const refresh = useCallback(async () => {
    try {
      const data = await request('runtime');
      setRuntime(data);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setRuntime(undefined);
    }
  }, [request]);
  const release = useCallback(async () => {
    const id = holdRef.current;
    if (!id) return;
    holdRef.current = '';
    setHoldId('');
    await request('runtime/genie-hold', { action: 'release', holdId: id });
  }, [request]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 8000);
    const pageExit = () => {
      const id = holdRef.current;
      if (!id) return;
      holdRef.current = '';
      void request('runtime/genie-hold', { action: 'release', holdId: id }).catch(() => {});
    };
    window.addEventListener('pagehide', pageExit);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', pageExit);
      void release().catch(() => {});
    };
  }, [refresh, release, request]);

  useEffect(() => {
    if (!holdId) return;
    const heartbeat = window.setInterval(() => {
      void request('runtime/genie-hold', { action: 'heartbeat', holdId })
        .catch(() => {
          holdRef.current = '';
          setHoldId('');
          setError('Genie GPU hold expired or disconnected; it has been released.');
        });
    }, 10000);
    return () => window.clearInterval(heartbeat);
  }, [holdId, request]);

  const toggleHold = async () => {
    if (holdId) {
      try {
        await release();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
      return;
    }
    try {
      const result = await request('runtime/genie-hold', { action: 'acquire' });
      holdRef.current = result.holdId;
      setHoldId(result.holdId);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const context = runtime?.context;
  const host = runtime?.host;
  const gpu = runtime?.gpu;
  const gpuMemory = gpu?.available && Array.isArray(gpu.memory)
    ? gpu.memory.reduce((sum: number, entry: any) => sum + Number(entry.DedicatedUsage || 0), 0)
    : null;
  const fmtGiB = (bytes: number | null | undefined) =>
    typeof bytes === 'number' && Number.isFinite(bytes) ? `${(bytes / 1024 ** 3).toFixed(1)} GiB` : unknown;

  return (
    <section className="panel" aria-label="Runtime resource strip" style={{ padding: 14, margin: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <strong>Runtime resources</strong>
        <button type="button" onClick={() => void toggleHold()}>
          {holdId ? 'Exit Genie Mode / release GPU hold' : 'Enter Genie Mode / reserve interactive GPU'}
        </button>
      </div>
      {error && <p className="error" role="status">{error}</p>}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 10 }}>
        <span>Model: <b>{context?.modelId ?? unknown}</b></span>
        <span>Loaded context: <b>{context?.reportedContextLength?.toLocaleString() ?? unknown}</b></span>
        <span>Budget: <b>65% input / 35% output</b>{context?.reportedContextLength ? ` (${context.inputTokens.toLocaleString()} / ${context.outputTokens.toLocaleString()} tokens)` : ` (${unknown} token counts)`}</span>
        <span>RAM tier: <b>{runtime?.tier?.name ?? unknown}</b></span>
        <span>Free RAM: <b>{fmtGiB(host?.freeMemoryBytes)}</b></span>
        <span>Free VRAM: <b>{fmtGiB(gpu?.freeDedicatedBytes)}</b></span>
        <span>GPU usage: <b>{fmtGiB(gpuMemory)}</b></span>
        <span>Workers: <b>{runtime ? `${runtime.semaphore.active}/${runtime.tier.maxWorkers} active · ${runtime.semaphore.waiting} waiting` : unknown}</b></span>
        <span>GPU gate: <b>{runtime ? `${runtime.gpu.active ?? 'idle'} · ${runtime.gpu.genieHolds} holds · ${runtime.gpu.waitingHeavy} heavy queued` : unknown}</b></span>
      </div>
      {!gpu?.freeDedicatedBytes && <small className="muted">{gpu?.vramReason ?? 'VRAM capacity probe unavailable; showing unknown.'}</small>}
    </section>
  );
}
