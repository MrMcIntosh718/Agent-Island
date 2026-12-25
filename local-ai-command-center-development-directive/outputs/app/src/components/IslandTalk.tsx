import { useEffect, useRef, useState } from 'react';
import {
  activeTalk,
  discussionModel,
  replyLimit,
  type IslandLife,
  type IslandEntity,
} from '../../shared/island-life';
type Common = {
  project: string;
  request: (path: string, body?: unknown) => Promise<any>;
  refresh: () => Promise<void>;
};
export function AgentMemory({
  actor,
  project,
  request,
  refresh,
}: Common & { actor: IslandEntity }) {
  const [note, setNote] = useState(actor.memory);
  const [status, setStatus] = useState('');
  return (
    <details className="island-preferences island-memory">
      <summary>Memory · {actor.name}</summary>
      <small>
        Recent project messages provide short-term context. Pin a lasting note for this avatar’s
        direct replies. Avatar discussions use only the current exchange.
      </small>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setStatus('Saving…');
          try {
            await request('world/memory', { projectId: project, agentId: actor.id, note });
            await refresh();
            setStatus('Saved locally');
          } catch (error) {
            setStatus(String(error));
          }
        }}
      >
        <textarea
          aria-label="Pinned memory"
          placeholder="What should this avatar remember?"
          maxLength={600}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setStatus('');
          }}
        />
        <button disabled={status === 'Saving…'}>Save memory</button>
        <small role="status">{status}</small>
      </form>
    </details>
  );
}
export function IslandTalk({
  life,
  project,
  request,
  refresh,
  model: preferred,
  partnerModel,
  models,
}: Common & {
  life: IslandLife;
  model: string;
  partnerModel?: string;
  models: string[];
}) {
  const { talk, entities } = life;
  const partner = entities[1];
  const busy = activeTalk(talk);
  const [choice, setChoice] = useState(talk?.models?.[0] ?? '');
  const [separate, setSeparate] = useState(false);
  const model = discussionModel(models, choice, preferred);
  const useAssignedPartner = separate && !!partnerModel && partnerModel !== model;
  const activeModels = busy ? talk?.models : undefined;
  const [topic, setTopic] = useState(talk?.topic ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [talk?.id, talk?.draft, talk?.replies.length]);
  async function change() {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      if (busy && talk) await request('world/talk/stop', { projectId: project, id: talk.id });
      else
        await request('world/talk/start', {
          projectId: project,
          model,
          partner: partner.id,
          useAssignedPartner,
          topic: topic.trim(),
        });
      await refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setPending(false);
    }
  }
  const speaker = entities.find((e) => e.id === talk?.speaker);
  return (
    <div className="island-dialogue">
      {entities.map((e) => (
        <div
          className="island-person"
          key={e.id}
          data-speaking={talk?.phase === 'speaking' && talk.speaker === e.id}
        >
          <b>{e.name}</b>
          <small>
            {e.specialty} · {e.feeling}
          </small>
        </div>
      ))}
      {!partner ? (
        <p>Use Add second avatar to register a partner.</p>
      ) : (
        <>
          <label>
            Topic
            <textarea
              aria-label="Discussion topic"
              disabled={busy || pending}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              maxLength={600}
              placeholder="What should we build on the island?"
            />
          </label>
          {!busy && (
            <label>
              {useAssignedPartner ? 'Local assistant model' : 'Model for both avatars'}
              <select
                aria-label="Discussion model"
                value={models.includes(model) ? model : ''}
                onChange={(e) => setChoice(e.target.value)}
              >
                <option disabled value="">
                  Choose a loaded model
                </option>
                {models.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          )}
          {!busy && partnerModel && partnerModel !== model && model && (
            <label className="talk-assigned">
              <input
                type="checkbox"
                checked={separate}
                onChange={(e) => setSeparate(e.target.checked)}
              />
              Use {partner.name}’s assigned model ({partnerModel}) for their turns
            </label>
          )}
          <small>
            {busy && activeModels
              ? activeModels[0] === activeModels[1]
                ? 'Both using ' + activeModels[0]
                : activeModels.join(' · ')
              : models.length === 0
                ? 'Load a chat model in LM Studio to start.'
                : 'Discussion only. ' +
                  partner.name +
                  ' keeps ' +
                  partner.assignedModel +
                  ' for direct chat.'}
          </small>
          <button
            className={busy ? 'talk-stop' : 'talk-start'}
            type="button"
            onClick={() => void change()}
            disabled={pending || (!busy && (!topic.trim() || !models.includes(model)))}
          >
            {busy ? 'Stop' : 'Start'}
          </button>
          <small role="status">
            {busy
              ? talk?.phase === 'queued'
                ? 'Waiting for the queue'
                : speaker?.name + ' is speaking'
              : talk?.phase === 'complete'
                ? 'Finished'
                : talk?.phase === 'stopped'
                  ? 'Stopped'
                  : talk?.phase === 'failed'
                    ? 'Interrupted'
                    : 'Ready'}{' '}
            · {talk?.replies.length ?? 0} of {replyLimit} replies
          </small>
          {error && <p role="alert">{error}</p>}
          {talk?.error && <p role="alert">{talk.error}</p>}
          <div
            className="island-chat-history"
            ref={box}
            aria-label="Avatar discussion"
            aria-live="polite"
          >
            {talk ? (
              <>
                <small>{talk.topic}</small>
                {talk.replies.map((reply, i) => (
                  <article key={i} data-agent={reply.agentId}>
                    <b>{reply.name}</b>
                    {reply.text}
                  </article>
                ))}
                {talk.draft && (
                  <article>
                    <b>
                      {speaker?.name ?? entities[talk.replies.length % 2]?.name} ·{' '}
                      {busy ? 'Speaking' : 'Partial reply'}
                    </b>
                    {talk.draft}
                  </article>
                )}
              </>
            ) : (
              <small>Six alternating text replies. No tools or outside access.</small>
            )}
          </div>
        </>
      )}
    </div>
  );
}
