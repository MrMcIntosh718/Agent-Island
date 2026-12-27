import { useState } from 'react';
import type { IslandLife, VerificationKind } from '../../shared/island-life';

type Props = {
  life: IslandLife;
  project: string;
  request: (path: string, body?: unknown) => Promise<unknown>;
  refresh: () => Promise<void>;
};

export function VerificationPanel({ life, project, request, refresh }: Props) {
  const run = life.verification;
  const [kind, setKind] = useState<VerificationKind>('test');
  const [directory, setDirectory] = useState('');
  const [command, setCommand] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const review = run?.status === 'pending';
  const running = run?.status === 'running';
  async function send(decision?: 'approve' | 'deny' | 'stop') {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      if (decision) await request('world/command/decision', { projectId: project, id: run?.id, decision });
      else await request('world/command/prepare', {
        projectId: project, kind, directory, command: kind === 'custom' ? command : undefined,
      });
      await refresh();
    } catch (e) { setError(String(e)); }
    finally { setPending(false); }
  }
  return <details key={run?.id ?? 'initial'} open={!!run} className="island-preferences">
    <summary>Verify work · Local commands</summary>
    <div className="team-review">
      {run && <>
        <strong>Gold · {review ? 'Approval required' : run.status}</strong>
        <small>{run.reason}</small>
        <pre>{run.command}</pre>
        <small>Working folder</small><code>{run.cwd}</code>
        {run.script && <><small>Project script</small><pre>{run.script}</pre></>}
        <details><summary>Executable and arguments</summary>
          <pre>{JSON.stringify([run.executable, ...run.args], null, 2)}</pre>
        </details>
        {review && <>
          <b>Local assistant · May I run this command once?</b>
          <small>Only approve trusted code. It runs with your account permissions and may change files or start other programs. npm is offline. Pre- and post-scripts are skipped. Network filters are not a sandbox.</small>
          <small>Back up affected files first. Stop cannot undo changes. Approval expires at {new Date(run.expires).toLocaleTimeString()}.</small>
          <button type="button" className="talk-start" disabled={pending} onClick={() => void send('approve')}>Approve and run once</button>
          <button type="button" disabled={pending} onClick={() => void send('deny')}>Decline command</button>
        </>}
        {running && <button type="button" disabled={pending} className="talk-stop" onClick={() => void send('stop')}>Stop command</button>}
        {run.duration != null && <small>Exit {run.code ?? 'unavailable'} · {run.duration} ms</small>}
        {run.output && <pre aria-label="Command output">{run.output}</pre>}
      </>}
      {!review && !running && <>
        <small>Project · {life.projectRoot}</small>
        <label>Working subfolder<input placeholder="Project root" value={directory} onChange={e => setDirectory(e.target.value)} /></label>
        <label>Local check<select value={kind} onChange={e => setKind(e.target.value as VerificationKind)}>
          <option value="test">Tests · npm run test</option>
          <option value="build">Build · npm run build</option>
          <option value="check">Type check · npm run check</option>
          <option value="custom">Custom command</option>
        </select></label>
        {kind === 'custom' && <>
          <label>Custom command<input placeholder="node --version" maxLength={2048} value={command} onChange={e => setCommand(e.target.value)} /></label>
          <small>Type one installed program and arguments, or npm run script-name. No shell pipes or secrets.</small>
        </>}
        <small>Each run needs approval. Two-minute limit. Only the last 24,000 output characters are shown locally.</small>
        <button type="button" disabled={pending || (kind === 'custom' && !command.trim())} onClick={() => void send()}>Request command review</button>
      </>}
      {run?.status === 'failed' && <small>Gold · This check did not pass. Review the output before requesting another change.</small>}
      {error && <small role="alert">{error}</small>}
    </div>
  </details>;
}
