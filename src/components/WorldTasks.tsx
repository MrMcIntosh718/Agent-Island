import { useState } from 'react';
import { worldMilestones, type WorldTask } from '../../shared/world';
import { parseRich } from '../../shared/contracts';
import { RichResponse } from './RichResponse';

type Props = {
  tasks: WorldTask[];
  project: string;
  request: (url: string, body?: unknown) => Promise<any>;
  refresh: () => Promise<void>;
};
export function WorldTasks({ tasks, project, request, refresh }: Props) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  async function decide(task: WorldTask, action: 'approve' | 'deny' | 'review') {
    setBusy(task.id);
    setError('');
    try {
      await request(`world/task/${task.id}/${action === 'review' ? 'review' : 'decision'}`, {
        projectId: project,
        ...(action === 'review' ? {} : { decision: action }),
      });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      await refresh().catch(() => {});
    } finally {
      setBusy('');
    }
  }
  if (!tasks.length) return null;
  return (
    <section className="island-tasks" aria-label="Island tasks">
      <h3>Island tasks</h3>
      {error && <p role="alert">{error}</p>}
      {tasks.map((task) => (
        <article
          className="island-task"
          key={task.id}
          id={`island-task-${task.id}`}
          aria-label={`Task ${task.text}`}
        >
          <div className="island-task-heading">
            <strong>{task.text}</strong>
            <span>{task.status.replaceAll('_', ' ')}</span>
          </div>
          <small>
            {task.agentName} · {task.model} · {new Date(task.created).toLocaleString()}
          </small>
          <small>
            Elapsed {Math.floor(task.elapsedMs / 60000)}m {Math.floor(task.elapsedMs / 1000) % 60}s
          </small>
          <div className="island-progress">
            <progress aria-label="Verified task progress" max={100} value={task.progress} />
            <b>{task.progress}%</b>
          </div>
          <details>
            <summary>Milestones and evidence</summary>
            <ol>
              {worldMilestones.map((m) => (
                <li key={m.value}>
                  {task.progress >= m.value ? '✓' : '○'} {m.value}% {m.label}
                  <small>{m.detail}</small>
                </li>
              ))}
            </ol>
            <small>
              Task {task.id}
              {task.runId && ` · Run ${task.runId}`}
              {task.checkpointId && ` · Checkpoint ${task.checkpointId}`}
            </small>
          </details>
          {task.result && (
            <div className="island-task-result" aria-label="Task result">
              <RichResponse content={task.result} />
            </div>
          )}
          {task.result && parseRich(task.result) && (
            <details>
              <summary>Raw model output</summary>
              <pre className="island-task-result">{task.result}</pre>
            </details>
          )}
          {task.blocker && <p role="alert">{task.blocker}</p>}
          {task.status === 'WAITING_FOR_APPROVAL' && (
            <div className="island-task-actions">
              <p>Send this objective to {task.model} for a local conversational result, then hold the result for your review.</p>
              <button disabled={busy === task.id} onClick={() => void decide(task, 'approve')}>
                Approve task
              </button>
              <button disabled={busy === task.id} onClick={() => void decide(task, 'deny')}>
                Deny task
              </button>
            </div>
          )}
          {task.status === 'REVIEW_REQUIRED' && (
            <button disabled={busy === task.id} onClick={() => void decide(task, 'review')}>
              Accept verified result
            </button>
          )}
        </article>
      ))}
    </section>
  );
}
