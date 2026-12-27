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
import { IslandTalk, AgentMemory } from './IslandTalk';
import { activeTalk, type IslandLife } from '../../shared/island-life';
import { WorldSound } from './WorldSound';

type Props = {
  life?: IslandLife;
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
  life,
  project,
  tasks,
  request,
  messages,
  drafts,
  runs,
  model: conversationModel,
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
  const [selected, setSelected] = useState<WorldAgent['id'] | null>('local-assistant');
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const input = inputs[selected ?? ''] ?? '';
  function setInput(value: string) {
    if (selected) setInputs(previous => ({ ...previous, [selected]: value }));
  }
  const history = useRef<HTMLDivElement>(null);
  const setup = useRef<HTMLDetailsElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const modelKey = 'island.localModel.' + project;
  const [localModel, setLocalModel] = useState(() => localStorage.getItem(modelKey) ?? conversationModel);
  const [talkOpen,setTalkOpen]=useState(false);
  const talking=activeTalk(life?.talk);
  const actor=life?.entities.find(e=>e.id===selected);
  function chooseModel(next:string) {
    setLocalModel(next);
    localStorage.setItem(modelKey, next);
    onModel(next);
  }
  function selectAgent(id: string) {
    setTalkOpen(false);
    setAssignmentModel('');
    setAssignmentStatus('');
    if (agentLocations.slice(2).some(location => location.id === id)) {
      setSlot(id);
      if (setup.current) {
        setup.current.open = true;
        setup.current.scrollIntoView({ block: 'nearest' });
        setup.current.querySelector('input')?.focus();
      } else setError('Select a project to add an assistant.');
      return;
    }
    setSelected(id);
    setError('');
    setTaskText('');
    requestAnimationFrame(() => composer.current?.focus());
  }
  const [taskText, setTaskText] = useState('');
  const [assignmentStatus,setAssignmentStatus]=useState('');
  const [slot, setSlot] = useState('');
  const [assignmentModel, setAssignmentModel] = useState('');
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
  // Registered profiles are pinned by Fastify. Only the primary avatar is freely selectable.
  const usesLocalModel = selected === 'local-assistant' || selected === 'goose';
  const model = usesLocalModel && localModel && agent?.models.includes(localModel)
    ? localModel : agent?.models.length === 1 ? agent.models[0] : '';
  const primaryModel=localModel || (local?.models.length===1 ? local.models[0] : '');
  const partner=roster?.agents.find(a=>a.locationId.endsWith('-slot'));
  const latestRun = runs.find(run=>run.agentId===selected);
  const latestError = actor?.lastError?.id===latestRun?.id ? actor?.lastError?.reason : '';
  const thread = messages.filter(m => (m.agentId ?? 'local-assistant') === selected && m.role !== 'system');
  const streams = Object.entries(drafts).filter(([id]) =>
    runs.some(run => run.id === id && (run.agentId ?? 'local-assistant') === selected));
  const streamLength = streams.reduce((sum, [,value]) => sum + value.length, 0);
  useEffect(() => {
    const el = history.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [selected, thread.length, streamLength]);
  const vacancies = agentLocations.slice(2).filter(location =>
    !roster?.agents.some(item => item.locationId === location.id));
  const availableSlot = vacancies.find(location => location.id === slot) ?? vacancies[0];
  const assignedProfile = roster?.agents.find(item => item.id === selected && item.locationId.endsWith('-slot')) ?? partner;
  async function registerProfile() {
    if (!project || !profileName.trim() || !profileModel || registering) return;
    setRegistering(true);
    setError('');
    try {
      const result = await request('world/agents/register', {
        projectId: project,
        name: profileName.trim(),
        locationId: availableSlot?.id,
        model: profileModel,
      });
      setRoster(await request(`world/agents?project=${encodeURIComponent(project)}`));
      setSelected(result.id);
      if (setup.current) setup.current.open = false;
      requestAnimationFrame(() => composer.current?.focus());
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
  async function send(continuing=false) {
    if (!ready || (!continuing && !input.trim())) return;
    setSending(true);
    setError('');
    try {
      const result = await request('world/chat', {
        projectId: project,
        agentId: selected,
        model,
        text: continuing ? 'Continue your previous answer from where it ended, without repeating earlier text. Finish the remaining points in plain Markdown.' : input.trim(),
      });
      if (!continuing) setInput('');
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
    const speaking = (life?.talk?.phase==='speaking' && life.talk.speaker===agent.id) || runs.some((run) => (run.agentId ?? 'local-assistant') === agent.id && !!drafts[run.id]);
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
          onAgentSelect={selectAgent}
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
            onClick={() => selectAgent(item.id)}
          >
            <strong>{item.name}</strong>
            <small>{life?.entities.find(entity => entity.id === item.id)?.specialty}</small>
            <span>{talking && life?.talk?.participants?.includes(item.id) ? (life.talk?.phase==='speaking' && life.talk.speaker===item.id ? 'SPEAKING' : 'LISTENING') : item.status}</span>
            <small>{talking && life?.talk?.participants?.includes(item.id) ? 'In discussion' : item.reason}</small>
            <small>
              {item.home} · {item.office}
            </small>
          </button>
        ))}
        {project && roster && (
          <details className="island-preferences island-setup" ref={setup}>
            <summary>Avatar assignments</summary>
            <div>
              {assignedProfile && (
                <form onSubmit={async event=>{
                  event.preventDefault();
                  if(!assignedProfile||!assignmentModel||registering)return;
                  setRegistering(true);
                  try{
                    await request('world/agents/model',{projectId:project,agentId:assignedProfile.id,model:assignmentModel});
                    setRoster(await request('world/agents?project='+encodeURIComponent(project)));
                    setAssignmentStatus('Assignment saved');
                    setAssignmentModel('');
                  }catch(e){setAssignmentStatus(String(e));}
                  finally{setRegistering(false);}
                }}>
                  <label>{assignedProfile?.name ?? 'Partner'} model
                    <select aria-label="Partner model" value={assignmentModel} onChange={event=>{setAssignmentModel(event.target.value);setAssignmentStatus('');}}>
                      <option value="">{assignedProfile?.models[0]??'Choose a loaded model'}</option>
                      {local?.models.filter(id=>id!==assignedProfile?.models[0]).map(id=><option key={id}>{id}</option>)}
                    </select>
                  </label>
                  <button type="submit" disabled={!assignmentModel||!assignedProfile||registering||talking}>Save assignment</button>
                  <small role="status">{assignmentStatus}</small>
                </form>
              )}
              {availableSlot && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void registerProfile();
                  }}
                >
                  <label>
                    Available avatar
                    <select value={availableSlot.id} onChange={event => setSlot(event.target.value)}>
                      {vacancies.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}
                    </select>
                  </label>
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
                    {local?.models.length === 1 && 'Only one model is loaded. Load another in LM Studio first to use a different one. '}
                    You can change the model under Avatar assignments. Replies run one at a time.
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
        {life && <div className="island-climate">
          <small>Simulated · {life.weather.sky} · {life.weather.temperature}°C · Wind {life.weather.wind} km/h · Light {life.weather.light}%</small>
        </div>}
        {(selected || life) && (
          <section className="island-chat" aria-label="Agent chat">
            {life && <div className="island-chat-tabs">
              <button type="button" aria-pressed={!talkOpen} onClick={()=>{setSelected(selected??'local-assistant');setTalkOpen(false);}}>Direct chat</button>
              <button type="button" aria-pressed={talkOpen} onClick={()=>setTalkOpen(true)}>{life.talk?.review?.status === 'pending' ? 'Review file change' : life.verification?.status === 'pending' ? 'Review command' : 'Let them talk'}</button>
            </div>}
            {life && talkOpen ? <IslandTalk key={life.talk?.id??'new'} life={life} project={project}
              request={request} refresh={onSent} models={local?.models??[]} model={primaryModel}
              partnerModel={partner?.models[0]}/> : selected ? <>
            {talking && <button className="talk-indicator" onClick={()=>setTalkOpen(true)}>
              {life?.entities.find(e=>e.id===life.talk?.speaker)?.name} · Discussion in progress
            </button>}
            <div className="island-chat-heading">
              <strong>{agent?.name ?? 'Agent'}</strong>
              <small>{actor ? [actor.specialty, actor.feeling].join(' · ') : agent?.status}</small>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close agent chat">
                ×
              </button>
            </div>
                {!project && <p>Select a project in the sidebar to chat.</p>}
                {usesLocalModel && !model && localModel && agent?.models.length && !agent.models.includes(localModel)
                  ? <small role="status">Load {localModel} in LM Studio or select another model.</small> : null}
                {agent && !agent.models.length && <small role="status">{actor?.assignedModel ? 'Load '+actor.assignedModel+' in LM Studio.' : agent.reason}</small>}
                <div
                  className="island-chat-history" ref={history}
                  aria-label="Agent conversation history"
                  aria-live="polite"
                >
                  {!thread.length && !streams.length && <small>Start a conversation with {agent?.name ?? 'your assistant'}.</small>}
                  {thread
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
                  {streams.map(([id, value]) => (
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
                    disabled={!usesLocalModel || !agent?.models.length}
                    onChange={event => chooseModel(event.target.value)}
                  >
                    <option value="" disabled>Select model</option>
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
                    ref={composer}
                    onKeyDown={event => {
                      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        void send();
                      }
                    }}
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    maxLength={32000}
                    placeholder={`Message ${agent?.name ?? 'assistant'}`}
                  />
                  <button type="submit" disabled={!ready || !input.trim()}>
                    Send to agent
                  </button>
                </form>
                <small>Enter to send · Shift+Enter for a new line</small>
                {latestError && <small role="alert">{latestError}</small>}
                {thread.at(-1)?.role==='assistant' && <button type="button" className="continue-answer"
                  disabled={!ready || latestRun?.status==='running'||latestRun?.status==='queued'}
                  onClick={()=>void send(true)}>Continue last answer</button>}
                <small>Each agent has a separate chat history.</small>
                {actor && <AgentMemory key={actor.id} actor={actor} project={project} request={request} refresh={onSent}/>}
                <details className="island-preferences">
                <summary>Assign a task</summary>
                <form onSubmit={(event) => {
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
                </details>
                {submitted && submittedRun?.agentId === selected && <small role="status">Run: {submittedRun?.status ?? 'queued'}</small>}
                {error && <p role="alert">{error}</p>}
            </> : <small>Choose an avatar to chat.</small>}
          </section>
        )}
        <WorldTasks tasks={tasks} project={project} request={request} refresh={onSent} />
      </aside>
    </div>
  );
}
