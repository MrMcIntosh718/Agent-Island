import { useEffect, useRef, useState } from 'react';
import {
  defaultWorldPreferences,
  type WorldAgent,
  type WorldRoster,
  type WorldTask,
  type WorldPreferences,
  type CameraPreference,
  agentLocations,
} from '../../shared/world';
import { WorldTasks } from './WorldTasks';
import { RichResponse } from './RichResponse';
import { World } from './World';
import { WorldBoundary } from './WorldBoundary';
import { WorldSound } from './WorldSound';

type Props = {
  project: string;
  tasks: WorldTask[];
  request: (url: string, body?: unknown) => Promise<any>;
  messages: { id: string; role: string; content: string; agentId?: string }[];
  drafts: Record<string, string>;
  runs: { id: string; status: string; agentId?: string }[];
  model: string;
  onModel: (model: string) => void;
  onModels: (models: string[]) => void;
  onModelError: (error: string) => void;
  onSent: () => Promise<void>;
};
export function AgentIsland({
  project,
  tasks,
  request,
  messages,
  drafts,
  runs,
  model,
  onModel,
  onModels,
  onModelError,
  onSent,
}: Props) {
  const [roster, setRoster] = useState<WorldRoster | null>(null);
  const [preferences, setPreferences] = useState<WorldPreferences>(defaultWorldPreferences);
  const [preferencesReady, setPreferencesReady] = useState(!project);
  const preferenceRef = useRef(preferences);
  const preferenceQueue = useRef(Promise.resolve());
  const [selected, setSelected] = useState<WorldAgent['id'] | null>(null);
  const [input, setInput] = useState('');
  const [taskText, setTaskText] = useState('');
  const [profileName, setProfileName] = useState('');
  const [profileModel, setProfileModel] = useState('');
  const [registering, setRegistering] = useState(false);
  const [taskBusy, setTaskBusy] = useState(false);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [submitted, setSubmitted] = useState('');
  const [pollError, setPollError] = useState('');
  useEffect(() => {
    let stopped = false,
      pending = false;
    const poll = async () => {
      if (pending) return;
      pending = true;
      try {
        const data = await request(
          `world/agents${project ? `?project=${encodeURIComponent(project)}` : ''}`,
        );
        if (!stopped) {
          setRoster(data);
          setPollError('');
          const assistant = (data as WorldRoster).agents.find(
            (item) => item.id === 'local-assistant',
          );
          if (assistant) {
            onModels(assistant.models);
            onModelError(assistant.status === 'OFFLINE' ? assistant.reason : '');
          }
        }
      } catch {
        if (!stopped) {
          setRoster((previous) =>
            previous
              ? {
                  ...previous,
                  agents: previous.agents.map((agent) => ({
                    ...agent,
                    status: agent.status === 'LOCKED' ? 'LOCKED' : 'OFFLINE',
                    models: [],
                    reason: `Command Center unavailable (last state: ${agent.status})`,
                  })),
                }
              : null,
          );
          onModels([]);
          onModelError('Command Center connection unavailable');
          setPollError('Agent status unavailable. Retrying…');
        }
      } finally {
        pending = false;
      }
    };
    void poll();
    const timer = setInterval(poll, 5000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [project, request, onModels, onModelError]);
  useEffect(() => {
    let stopped = false;
    if (project)
      void request(`world/preferences?project=${encodeURIComponent(project)}`)
        .then((value) => {
          if (!stopped) {
            preferenceRef.current = value;
            setPreferences(value);
            setPreferencesReady(true);
          }
        })
        .catch((e) => {
          if (!stopped) setError(String(e));
        });
    return () => {
      stopped = true;
    };
  }, [project, request]);
  function savePreferences(patch: Partial<WorldPreferences>) {
    const next = { ...preferenceRef.current, ...patch };
    preferenceRef.current = next;
    setPreferences(next);
    if (!project) return;
    preferenceQueue.current = preferenceQueue.current.then(async () => {
      try {
        await request('world/preferences', { projectId: project, preferences: next });
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    });
  }

  const agent = roster?.agents.find((item) => item.id === selected);
  const local = roster?.agents.find((item) => item.id === 'local-assistant');
  const capacity = agentLocations.length - (roster?.agents.length ?? 2);
  async function registerProfile() {
    if (!project || !profileName.trim() || !profileModel || registering) return;
    setRegistering(true);
    setError('');
    try {
      const result = await request('world/agents/register', {
        projectId: project,
        name: profileName.trim(),
        model: profileModel,
      });
      setRoster(await request(`world/agents?project=${encodeURIComponent(project)}`));
      setSelected(result.id);
      onModel(profileModel);
      setProfileName('');
      setProfileModel('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRegistering(false);
    }
  }
  const submittedRun = runs.find((run) => run.id === submitted);
  const ready = !!project && !!agent?.models.includes(model) && !sending;
  async function send() {
    if (!ready || !input.trim()) return;
    setSending(true);
    setError('');
    try {
      const result = await request('world/chat', {
        projectId: project,
        agentId: selected,
        model,
        text: input.trim(),
      });
      setInput('');
      setSubmitted(result.runId);
      await onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }
  async function assignTask() {
    if (!ready || !taskText.trim() || taskBusy) return;
    setTaskBusy(true);
    setError('');
    try {
      await request('world/task', {
        projectId: project,
        agentId: selected,
        model,
        text: taskText.trim(),
      });
      setTaskText('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      await onSent().catch((e) => setError(String(e)));
      setTaskBusy(false);
    }
  }
  const workingAgents = tasks
    .filter((task) => ['ASSIGNED', 'WORKING', 'REVIEW_REQUIRED'].includes(task.status))
    .map((task) => task.agentId);
  const visualStatuses = Object.fromEntries((roster?.agents ?? []).map((agent) => {
    const waiting = tasks.some((task) => task.agentId === agent.id && task.status === 'WAITING_FOR_APPROVAL');
    const speaking = runs.some((run) => (run.agentId ?? 'local-assistant') === agent.id && !!drafts[run.id]);
    return [agent.id, speaking ? 'SPEAKING' : waiting ? 'WAITING_FOR_APPROVAL' : agent.status];
  }));
  const taskActive = workingAgents.includes('local-assistant');
  return (
    <div className="island-layout">
      <WorldBoundary>
        <World
          key={project}
          taskActive={taskActive}
          workingAgents={workingAgents}
          agentStatus={local?.status}
          visualStatuses={visualStatuses}
          agents={roster?.agents ?? []}
          preferences={preferences}
          preferencesReady={preferencesReady}
          onCamera={(camera: CameraPreference) => void savePreferences({ camera })}
          onAgentSelect={setSelected}
        />
      </WorldBoundary>
      <aside className="island-roster" aria-label="Agent roster">
        <h3>Agents</h3>
        <details className="island-preferences" aria-label="Island settings">
          <summary>World settings</summary>
          <div>
            <label>
              Control mode
              <select
                aria-label="Control mode"
                disabled={!preferencesReady || !project}
                value={preferences.mode}
                onChange={(event) =>
                  void savePreferences({ mode: event.target.value as WorldPreferences['mode'] })
                }
              >
                <option value="manual">Manual</option>
                <option value="approve">Plan then approve</option>
                <option value="autonomous">Autonomous</option>
              </select>
            </label>
            <small>
              {preferences.mode === 'manual'
                ? 'Submit one task at a time.'
                : preferences.mode === 'approve'
                  ? 'Every assigned task requires explicit approval.'
                  : 'Explicitly assigned tasks may queue automatically within the same conversational scope.'}
            </small>
            <label>
              Graphics quality
              <select
                aria-label="Graphics quality"
                disabled={!preferencesReady}
                value={preferences.quality}
                onChange={(event) =>
                  void savePreferences({
                    quality: event.target.value as WorldPreferences['quality'],
                  })
                }
              >
                <option value="economy">Economy</option>
                <option value="balanced">Balanced</option>
                <option value="quality">Quality</option>
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={preferences.reducedMotion}
                disabled={!preferencesReady}
                onChange={(event) => void savePreferences({ reducedMotion: event.target.checked })}
              />{' '}
              Reduced motion
            </label>
            <label>
              <input
                type="checkbox"
                checked={preferences.harbor}
                disabled={!preferencesReady}
                onChange={(event) => void savePreferences({ harbor: event.target.checked })}
              />{' '}
              Harbor district
            </label>{' '}
            <label>
              <input
                type="checkbox"
                checked={preferences.dayCycle}
                disabled={!preferencesReady}
                onChange={(event) => savePreferences({ dayCycle: event.target.checked })}
              />{' '}
              Day and night cycle
            </label>
            <WorldSound />
          </div>
        </details>
        {pollError && <p role="alert">{pollError}</p>}
        {!roster && !pollError && <p>Checking agent status…</p>}
        {roster?.agents.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`island-agent ${['LOCKED', 'OFFLINE', 'BLOCKED'].includes(item.status) ? 'unavailable' : ''}`}
            aria-pressed={selected === item.id}
            onClick={() => setSelected(item.id)}
          >
            <strong>{item.name}</strong>
            <span>{item.status}</span>
            <small>{item.reason}</small>
            <small>
              {item.home} · {item.office}
            </small>
          </button>
        ))}
        {project && roster && (
          <details className="island-preferences">
            <summary>Register model-backed assistant</summary>
            <div>
              {capacity <= 0 ? (
                <small>Office capacity reached. All homes and workstations are assigned.</small>
              ) : (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void registerProfile();
                  }}
                >
                  <label>
                    Agent name
                    <input
                      aria-label="New agent name"
                      value={profileName}
                      onChange={(event) => setProfileName(event.target.value)}
                      maxLength={60}
                    />
                  </label>
                  <label>
                    Model
                    <select
                      aria-label="New agent model"
                      value={profileModel}
                      onChange={(event) => setProfileModel(event.target.value)}
                    >
                      <option value="">Select loaded model</option>
                      {local?.models.map((id) => (
                        <option key={id}>{id}</option>
                      ))}
                    </select>
                  </label>
                  <small>
                    Uses the existing local model queue and the available home and office.
                  </small>
                  <button
                    type="submit"
                    disabled={registering || !profileModel || profileName.trim().length < 2}
                  >
                    Register assistant
                  </button>
                </form>
              )}
            </div>
          </details>
        )}
        {roster && <small>Updated {new Date(roster.observedAt).toLocaleTimeString()}</small>}
        {!selected && error && <p role="alert">{error}</p>}
        {selected && (
          <section className="island-chat" aria-label="Agent chat">
            <div className="island-chat-heading">
              <strong>{agent?.name ?? 'Agent'}</strong>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close agent chat">
                ×
              </button>
            </div>
            {selected === 'goose' ? (
              <p>{agent?.reason ?? 'Agent unavailable'}</p>
            ) : (
              <>
                {!project && <p>Select a project to chat.</p>}
                <div
                  className="island-chat-history"
                  aria-label="Shared conversation history"
                  aria-live="polite"
                >
                  {messages
                    .filter((message) => message.role !== 'system')
                    .map((message) => (
                      <article key={message.id}>
                        <b>
                          {message.role === 'user'
                            ? 'You'
                            : (roster?.agents.find((item) => item.id === message.agentId)?.name ??
                              'Local assistant')}
                        </b>
                        <div className="island-chat-message-content">
                          {message.role === 'assistant' ? (
                            <RichResponse content={message.content} />
                          ) : (
                            message.content
                          )}
                        </div>
                      </article>
                    ))}
                  {Object.entries(drafts).map(([id, value]) => (
                    <article key={id}>
                      <b>
                        {roster?.agents.find(
                          (item) => item.id === runs.find((run) => run.id === id)?.agentId,
                        )?.name ?? 'Local assistant'}{' '}
                        · Streaming…
                      </b>
                      <div>{value}</div>
                    </article>
                  ))}
                </div>
                <label>
                  Loaded model
                  <select
                    value={agent?.models.includes(model) ? model : ''}
                    onChange={(event) => onModel(event.target.value)}
                  >
                    <option value="">Select model</option>
                    {agent?.models.map((id) => (
                      <option key={id}>{id}</option>
                    ))}
                  </select>
                </label>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void send();
                  }}
                >
                  <textarea
                    aria-label="Message agent"
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    maxLength={32000}
                    placeholder={`Message ${agent?.name ?? 'assistant'}`}
                  />
                  <button type="submit" disabled={!ready || !input.trim()}>
                    Send to agent
                  </button>
                </form>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void assignTask();
                  }}
                >
                  <label>
                    Task objective
                    <textarea
                      aria-label="Task objective"
                      value={taskText}
                      onChange={(event) => setTaskText(event.target.value)}
                      maxLength={32000}
                      placeholder="Describe the result you need"
                    />
                  </label>
                  <button type="submit" disabled={!ready || !taskText.trim() || taskBusy}>
                    Assign task
                  </button>
                </form>
                {submitted && <small role="status">Run: {submittedRun?.status ?? 'queued'}</small>}
                {error && <p role="alert">{error}</p>}
              </>
            )}
          </section>
        )}
        <WorldTasks tasks={tasks} project={project} request={request} refresh={onSent} />
      </aside>
    </div>
  );
}
