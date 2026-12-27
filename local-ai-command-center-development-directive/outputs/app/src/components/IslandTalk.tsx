import { VerificationPanel } from './VerificationPanel';
import { useEffect, useRef, useState } from 'react';
import {
  activeTalk,
  discussionModel,
  replyLimit,
  teamReplyLimit,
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
  const { talk } = life;
  const review = talk?.review;
  const awaiting = review?.status === 'pending';
  const [operation, setOperation] = useState<string>(talk?.fileInput?.operation ?? 'discussion');
  const [target, setTarget] = useState(talk?.fileInput?.path ?? '');
  const [first, setFirst] = useState(String(talk?.fileInput?.first ?? ''));
  const [last, setLast] = useState(String(talk?.fileInput?.last ?? ''));
  const partner = life.entities.find(e => e.assignedModel);
  const [team, setTeam] = useState(talk ? !!talk.team : life.entities.length === 6);
  const entities = team ? life.entities : life.entities.filter(e => e.id === 'local-assistant' || e === partner);
  const busy = activeTalk(talk);
  const writing = team && operation !== 'discussion';
  const [choice, setChoice] = useState(talk?.models?.[0] ?? '');
  const [separate, setSeparate] = useState(false);
  const model = discussionModel(models, choice, preferred);
  const useAssignedPartner = !team && separate && !!partnerModel && partnerModel !== model;
  const activeModels = busy ? talk?.models : undefined;
  const [topic, setTopic] = useState(talk?.topic ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [talk?.id, talk?.draft, talk?.replies.length]);
  async function decide(decision: 'approve' | 'deny') {
    if (!awaiting || pending) return;
    setPending(true);
    setError('');
    try {
      await request('world/file/decision', { projectId: project, id: review.id, decision });
      await refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setPending(false);
    }
  }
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
          team,
          file: writing ? {
            operation, path: target.trim(),
            first: operation === 'edit' && first ? Number(first) : undefined,
            last: operation === 'edit' && last ? Number(last) : undefined,
          } : undefined,
          partner: team ? undefined : partner?.id,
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
      <VerificationPanel project={project} life={life} request={request} refresh={refresh} />
      <label>
        Conversation
        <select aria-label="Discussion mode" disabled={busy || pending || awaiting} value={team ? 'team' : 'pair'}
          onChange={event => setTeam(event.target.value === 'team')}>
          <option value="team">Team of six · led by Local assistant</option>
          <option value="pair">Pair discussion</option>
        </select>
      </label>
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
      {team && entities.length !== 6 ? (
        <p>Register the remaining avatars under Avatar assignments.</p>
      ) : !partner ? (
        <p>Use Avatar assignments to register a partner.</p>
      ) : (
        <>
          {team && !busy && !awaiting && <>
            <label>Team action
              <select aria-label="Team action" disabled={pending} value={operation} onChange={e => setOperation(e.target.value)}>
                <option value="discussion">Discuss only</option>
                <option value="create">Create a file</option>
                <option value="edit">Edit a file</option>
              </select>
            </label>
            {writing && <>
              <small style={{ overflowWrap: 'anywhere' }}>Project folder · {life.projectRoot}</small>
              <label>File in this project
                <input aria-label="Project file path" value={target} maxLength={240} disabled={pending}
                  placeholder="src/example.ts" onChange={e => setTarget(e.target.value)} />
              </label>
              {operation === 'edit' && <>
                <small>Leave both lines blank for the whole file. Select up to 10,000 characters of UTF-8 text.</small>
                <div className="team-lines">
                  <label>First line<input type="number" min="1" value={first} onChange={e => setFirst(e.target.value)} /></label>
                  <label>Last line<input type="number" min="1" value={last} onChange={e => setLast(e.target.value)} /></label>
                </div>
              </>}
              <small>Use an existing folder. Only this file or selection goes to the local team. Exclude secrets.</small>
            </>}
          </>}
          <label>
            {team ? 'Team task or question' : 'Topic'}
            <textarea
              aria-label="Discussion topic"
              disabled={busy || pending || awaiting}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              maxLength={600}
              placeholder="What should we build on the island?"
            />
          </label>
          {!busy && !awaiting && (
            <label>
              {team ? 'Model for all six' : useAssignedPartner ? 'Local assistant model' : 'Model for both avatars'}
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
          {!team && !busy && partnerModel && partnerModel !== model && model && (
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
            {team
              ? writing ? 'Gold will request approval before writing. No commands will run.' : busy ? 'Team model · ' + activeModels?.[0] : 'Gold assigns the work, five specialists respond, then gold delivers the result. Text only. No external actions.'
              : busy && activeModels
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
            disabled={pending || awaiting || (!busy && ((writing && !target.trim()) || !topic.trim() || !models.includes(model)))}
          >
            {busy ? 'Stop' : awaiting ? 'Review required' : writing ? 'Prepare file change' : team ? 'Start team session' : 'Start'}
          </button>
          <small role="status">
            {awaiting ? 'Waiting for your approval' : busy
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
            · {talk?.replies.length ?? 0} of {(talk ? talk.team : team) ? teamReplyLimit : replyLimit} replies
          </small>
          {error && <p role="alert">{error}</p>}
          {talk?.error && <p role="alert">{talk.error}</p>}
          {review && <section className="team-review" aria-label="File review">
            <strong>Gold · {review.operation === 'edit' ? 'Replace lines ' + review.range?.join('–') : 'Create file'}</strong>
            <code>{review.target}</code>
            <small>Requested task · {talk?.topic}</small>
            {review.operation === 'edit' && <><b>Before</b><pre>{review.before || '(empty)'}</pre></>}
            <b>Proposed text</b><pre>{review.after}</pre>
            {awaiting && <>
              <b>Local assistant asks for your approval to write this change.</b>
              <small>Review the full text. A write can trigger local watchers. Approval expires at {new Date(review.expires).toLocaleTimeString()} and applies once.</small>
              <small>{review.operation === 'edit' ? 'To undo, restore the original lines shown above.' : 'To undo, remove the new file.'} Keep a copy before starting another session.</small>
              <button className="talk-start" disabled={pending} onClick={() => void decide('approve')}>Approve and write file</button>
              <button disabled={pending} onClick={() => void decide('deny')}>Decline change</button>
            </>}
            {review.status === 'applied' && <strong role="status">Saved and verified · {review.bytes} bytes</strong>}
            {review.status === 'denied' && <span>Declined. No file written.</span>}
            {review.status === 'expired' && <span>Expired. Prepare a fresh change.</span>}
            {review.error && <p role="alert">{review.error}</p>}
          </section>}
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
                    <b>{reply.name}{talk.team && i === 0 ? ' · Assignments' : talk.team && i === teamReplyLimit - 1 ? ' · Final answer' : ''}</b>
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
              <small>{team ? 'Team replies and the final answer appear here.' : 'Six alternating text replies. No tools or outside access.'}</small>
            )}
          </div>
        </>
      )}
    </div>
  );
}
