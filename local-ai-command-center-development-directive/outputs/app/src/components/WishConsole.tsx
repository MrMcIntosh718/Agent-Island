import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';

interface WishConsoleProps {
  request: (url: string, body?: unknown) => Promise<any>;
}

const agents = [
  { id: 'mira', name: 'Mira' },
  { id: 'pip', name: 'Pip' },
  { id: 'sol', name: 'Sol' },
  { id: 'nova', name: 'Nova' },
];

export function WishConsole({ request }: WishConsoleProps) {
  const [agentId, setAgentId] = useState(agents[0].id);
  const [wish, setWish] = useState('');
  const [result, setResult] = useState<any>();
  const [wishes, setWishes] = useState<any[]>([]);
  const [undoResult, setUndoResult] = useState<any>();
  const [portraits, setPortraits] = useState<any>();
  const [portraitBusy, setPortraitBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = async () => {
    const data = await request('genie/wishes');
    setWishes(data.wishes);
  };
  useEffect(() => {
    void refresh().catch((e) => setError(e.message));
    void refreshPortraits().catch((e) => setError(e.message));
  }, []);

  const refreshPortraits = async () => {
    const data = await request('genie/portraits');
    setPortraits(data);
    return data;
  };

  useEffect(() => {
    if (!['queued', 'running'].includes(portraits?.job?.status)) return;
    const timer = window.setInterval(() => {
      void refreshPortraits().catch((e) => setError(e.message));
    }, 1500);
    return () => window.clearInterval(timer);
  }, [portraits?.job?.status]);

  const generatePortraits = async () => {
    setPortraitBusy(true);
    setError('');
    try {
      await request('genie/portraits/generate', {});
      await refreshPortraits();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      await refreshPortraits().catch(() => {});
    } finally {
      setPortraitBusy(false);
    }
  };

  const runDry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setUndoResult(undefined);
    try {
      const response = await request('genie/validate', {
        wish,
        agentId,
        agentName: agents.find((agent) => agent.id === agentId)?.name ?? agentId,
        wishesRemaining: 3,
        dryRun: true,
      });
      setResult(response);
      setWish('');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    setBusy(true);
    setError('');
    try {
      setUndoResult(await request('genie/undo', {}));
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'grid', gap: 16, padding: 20, overflow: 'auto' }}>
      <header>
        <h2 style={{ margin: 0 }}>Wish Console</h2>
        <p className="muted">Dry runs validate policy and effects but never change the world.</p>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      <section className="panel" aria-label="Portrait generation" style={{ padding: 16 }}>
        <h3>Agent portraits</h3>
        <p className="muted">
          Portraits are generated only when manually requested, while the GPU is idle and at least 6 GiB of VRAM is free.
          Genie Mode continues to use procedural portraits until an image exists.
        </p>
        <p>
          Workflow: <b>{portraits?.workflowConfigured ? 'configured' : 'not configured'}</b>
          {' · '}Missing: <b>{portraits?.missing?.join(', ') || (portraits ? 'none' : 'unknown')}</b>
        </p>
        {portraits?.job && (
          <p role="status">
            Job {portraits.job.status}: {portraits.job.completed}/{portraits.job.total}
            {portraits.job.error ? ` · ${portraits.job.error}` : ''}
          </p>
        )}
        <button
          type="button"
          disabled={portraitBusy || ['queued', 'running'].includes(portraits?.job?.status) || !portraits?.workflowConfigured || !portraits?.missing?.length}
          onClick={() => void generatePortraits()}
        >
          {portraitBusy || ['queued', 'running'].includes(portraits?.job?.status) ? 'Generating portraits…' : 'Generate missing portraits'}
        </button>
      </section>
      <form onSubmit={runDry} style={{ display: 'grid', gap: 10, maxWidth: 720 }}>
        <label>
          Agent
          <select value={agentId} onChange={(event) => setAgentId(event.target.value)}>
            {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
          </select>
        </label>
        <label>
          Wish to dry-run
          <textarea value={wish} onChange={(event) => setWish(event.target.value)} maxLength={500} rows={3} />
        </label>
        <button type="submit" disabled={busy}>{busy ? 'Validating…' : 'Dry run'}</button>
      </form>
      {result && (
        <section className="panel" aria-label="Wish validation result" style={{ padding: 16 }}>
          <h3>Validation result</h3>
          <p>
            {result.mode === 'regex' ? 'Regex policy block' : result.mode === 'model' ? 'Model validation' : 'Empty wish'}
            {' · '}{result.latencyMs} ms
          </p>
          {result.error && <p className="error" role="alert">{result.error}</p>}
          <h4>Raw model JSON</h4>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{result.raw || '(no model call)'}</pre>
          <h4>Parsed response</h4>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify(result.parsed, null, 2) ?? '(rejected)'}</pre>
          <p>Verdict: <strong>{result.parsed?.ok ? 'accepted' : result.parsed?.code ?? 'rejected'}</strong></p>
        </section>
      )}
      <section>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h3>Wish log</h3>
          <button type="button" disabled={busy} onClick={() => void refresh()}>Refresh</button>
          <button type="button" disabled={busy || !wishes.some((entry) => entry.applied && !entry.undone && !entry.dry_run)} onClick={() => void undo()}>
            Undo newest applied effect
          </button>
        </div>
        {undoResult && (
          <div className="panel" style={{ padding: 12 }}>
            <b>Undid wish:</b> {undoResult.prompt}
            <pre>{JSON.stringify(undoResult.beforeState, null, 2)}</pre>
          </div>
        )}
        {!wishes.length ? <p className="muted">No wishes have been logged.</p> : (
          <div style={{ display: 'grid', gap: 8 }}>
            {wishes.map((entry) => (
              <article className="panel" key={entry.id} style={{ padding: 12 }}>
                <b>{entry.agent_id}</b> · {entry.verdict} · {entry.dry_run ? 'dry run' : entry.applied ? entry.undone ? 'undone' : 'applied' : 'not applied'}
                <p style={{ margin: '6px 0' }}>{entry.prompt || '(empty wish)'}</p>
                <small>{new Date(entry.created).toLocaleString()} · {JSON.stringify(entry.effect)}</small>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
