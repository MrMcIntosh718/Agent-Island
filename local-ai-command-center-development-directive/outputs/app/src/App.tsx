import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowUp,
  Blocks,
  Check,
  ChevronDown,
  Command,
  Folder,
  Layers,
  MessageSquare,
  Monitor,
  Moon,
  Plus,
  Shield,
  Square,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { Button } from './components/ui/button';
import { Dialog } from './components/ui/dialog';
import { RichResponse } from './components/RichResponse';
import { ValidationDashboard } from './components/ValidationDashboard';
import { FileBrowser } from './components/FileBrowser';
import {droppedFiles,localPreview} from './nativeAttachments';
import { AttachmentReview } from './components/AttachmentReview';
import { AgentIsland } from './components/AgentIsland';
import { WorldTasks } from './components/WorldTasks';
import { ContextDashboard } from './components/ContextDashboard';
import { WishConsole } from './components/WishConsole';
import { RuntimeStrip } from './components/RuntimeStrip';
import type { AttachmentBatch, FileSelection } from '../shared/attachments';
import { completionTarget, insertCompletion, referenceFor, type FileEntry } from '../shared/files';
let sessionToken = '';
let sessionRefresh: Promise<string> | undefined;
function refreshSession() {
  if (!sessionRefresh) {
    sessionRefresh = fetch('/api/session').then(async response => {
      if (!response.ok) throw new Error('Local session unavailable');
      sessionToken = (await response.json()).token;
      return sessionToken;
    }).finally(() => { sessionRefresh = undefined; });
  }
  return sessionRefresh;
}
async function api(url: string, body?: unknown) {
  if (!sessionToken) await refreshSession();
  const request = () => fetch(`/api/${url}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let r: Response;
  try { r = await request(); } catch (error) { sessionToken = ''; throw error; }
  // Authentication middleware rejects before handlers run, so a single retry is safe.
  if (r.status === 401) {
    await refreshSession();
    r = await request();
  }
  const data = await r.json();
  if (!r.ok) throw new Error(data.error ?? `HTTP ${r.status}`);
  return data;
}
export function App() {
  const [state, setState] = useState<any>({ projects: [], commands: [] });
  const [project, setProject] = useState(localStorage.getItem('selectedProject') ?? '');
  const [detail, setDetail] = useState<any>({
    projectId: null,
    messages: [],
    runs: [],
    checkpoints: [],
    approvals: [],
  });
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState('');
  const [modelError, setModelError] = useState('Checking endpoint…');
  const [telemetry, setTelemetry] = useState<any>();
  const [events, setEvents] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(0),
    [completionIndex, setCompletionIndex] = useState(0),
    [dismissedCompletion, setDismissedCompletion] = useState(false),
    [fileOptions, setFileOptions] = useState<FileEntry[]>([]),
    [completionError, setCompletionError] = useState('');
  const target = completionTarget(input, caret);
  useEffect(() => {
    setCompletionIndex(0);
    setDismissedCompletion(false);
  }, [input, caret, project]);
  useEffect(() => {
    let stale = false;
    setFileOptions([]);
    setCompletionError('');
    if (!project || target?.kind !== 'file') return;
    const slash = target.query.lastIndexOf('/'),
      path = slash < 0 ? '' : target.query.slice(0, slash),
      q = target.query.slice(slash + 1);
    const timer = setTimeout(() => {
      void api(`projects/${project}/files?${new URLSearchParams({ path, q })}`)
        .then((data) => {
          if (!stale) setFileOptions(data.entries.slice(0, 10));
        })
        .catch((e) => {
          if (!stale) setCompletionError(e.message);
        });
    }, 120);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [project, target?.kind, target?.query]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [create, setCreate] = useState(false);
  const [approval, setApproval] = useState('');
  const [name, setName] = useState('');
  const [root, setRoot] = useState('');
  const [theme, setTheme] = useState(localStorage.getItem('theme') ?? 'dark');
  const [tab, setTab] = useState('world');
  const [settings, setSettings] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [evidence, setEvidence] = useState<any[]>([]);
  const [checklists, setChecklists] = useState<any[]>([]);
  const [manifestOpen, setManifestOpen] = useState(false);
  const [manifestText, setManifestText] = useState('');
    const [handoffProgress, setHandoffProgress] = useState(0);
  const [attachment, setAttachment] = useState<AttachmentBatch | null>(null),
    [attachmentPreview, setAttachmentPreview] = useState<AttachmentBatch | null>(null);
  useEffect(() => {
    let stale = false;
    setAttachment(null);
    setAttachmentPreview(null);
    if (!project) return;
    const timer = setTimeout(() => {
      if (!sessionToken) return;
      void api(`projects/${project}/attachments/current`)
        .then((value) => {
          if (!stale) setAttachment(value.batch);
        })
        .catch(() => {});
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [project]);
  const nativeFiles=useRef<HTMLInputElement>(null),nativeFolder=useRef<HTMLInputElement>(null);
  const [dragging,setDragging]=useState(false);
  async function previewNative(items:{file:File;path:string}[],omissions:string[]=[]){if(!project){setError('Select a project before attaching files.');return;}await action(async()=>{setAttachmentPreview(await localPreview(project,items,omissions,attachment?.projectId===project?attachment:null));});}
  const bottom = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const cursor = useRef(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const refresh = async () => {
    const next = await api('state');
    setState(next);
    if (!project && next.projects.length === 1 && tab === 'world') {
      setProject(current => current || next.projects[0].id);
    }
    if (project && !next.projects.some((p: any) => p.id === project)) {
      setProject('');
      localStorage.removeItem('selectedProject');
    }
    setEvidence((await api('validation')).evidence);
  };
  const load = async (id = project) => {
    if (id) setDetail({ ...(await api(`projects/${id}`)), projectId: id });
  };
  const checkModels = async () => {
    const r = await api('models');
    setModels(r.models);
    setModelError(r.available ? '' : r.error);
  };
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [theme]);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await refreshSession();
        if (cancelled) return;
        await refresh();
        await checkModels();
      } catch (e) {
        setError(String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (!project) return;
    let stopped = false;
    let polling = false;
    let pollError = '';
    let retryEventsAt = 0;
    let activityError = '';
    localStorage.setItem('selectedProject', project);
    cursor.current = 0;
    setEvents([]);
    setDrafts({});
    const poll = async () => {
      if (polling) return;
      polling = true;
      try {
        const [d, e, t, c] = await Promise.all([
          api(`projects/${project}`),
          Date.now() < retryEventsAt ? null :
            api(`events?project=${project}&after=${cursor.current}`).catch(error => {
              retryEventsAt = Date.now() + 30000;
              activityError = `Live activity unavailable. Retrying in 30 seconds. ${String(error)}`;
              return null;
            }),
          api('telemetry'),
          api(`projects/${project}/checklists`),
        ]);
        if (stopped) return;
        if (pollError) { const resolved = pollError; setError(current => current === resolved ? '' : current); pollError = ''; }
        setDetail({ ...d, projectId: project });
        setTelemetry(t);
        setChecklists(c.items);
        if (!e) {
          setError(current => current || activityError);
          setDrafts(previous => Object.keys(previous).length ? {} : previous);
          return;
        }
        if (activityError) {
          const resolved = activityError;
          setError(current => current === resolved ? '' : current);
          activityError = '';
        }
        if (e.events.length) {
          cursor.current = e.events.at(-1).seq;
          setEvents((previous) => [...previous, ...e.events].slice(-300));
          setDrafts((previous) => {
            const running = new Set(
              d.runs.filter((r: any) => r.status === 'running').map((r: any) => r.id),
            );
            const next = Object.fromEntries(
              Object.entries(previous).filter(([id]) => running.has(id)),
            );
            for (const event of e.events) {
              if (event.type === 'model.delta' && running.has(event.run_id))
                next[event.run_id] = (next[event.run_id] ?? '') + event.payload.text;
              if (['run.completed', 'run.failed', 'run.cancelled'].includes(event.type))
                delete next[event.run_id];
            }
            return next;
          });
        }
      } catch (e) {
        if (!stopped) { pollError = String(e); setError(pollError); }
      } finally {
        polling = false;
      }
    };
    void poll();
    const id = setInterval(() => void poll(), 1500);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [project]);
  useEffect(() => {
    if (tab !== 'world') bottom.current?.scrollIntoView({ behavior: 'smooth' });
  }, [detail.messages.length, Object.values(drafts).join('').length]);
  async function action(fn: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    if (!input.trim() || !project) return;
    const text = input;
    await action(async () => {
      let ready = attachment?.projectId === project ? attachment : null;
      if(ready?.id.startsWith('local-')){const staged=await api(`projects/${project}/attachments/native`,{files:ready.files.map(({path,content,originalBytes,truncated,modifiedAt})=>({path,content,originalBytes,truncated,modifiedAt})),omissions:ready.omissions});ready=await api(`projects/${project}/attachments/${staged.id}/review`,{digest:staged.digest});}
      const result = await api('chat', {
        projectId: project,
        text,
        model: model || undefined,
        ...(ready ? { attachmentId: ready.id, attachmentDigest: ready.digest } : {}),
      });
      if (result.runId) setAttachment(null);
      if (result.view) setTab(result.view);
      if (result.download) {
        const url = URL.createObjectURL(
          new Blob([result.download.content], { type: result.download.mime }),
        );
        const a = document.createElement('a');
        a.href = url;
        a.download = result.download.name;
        a.click();
        URL.revokeObjectURL(url);
      }
      setInput('');
      await load();
    });
  }
  async function stageAttachments(selections: FileSelection[], replace = false) {
    await action(async () => {
      const combined = replace
        ? selections
        : [...(attachment?.projectId === project ? attachment.selections : []), ...selections];
      const unique = Array.from(
        new Map(combined.map((item) => [`${item.kind}:${item.path}`, item])).values(),
      );
      const batch = await api(`projects/${project}/attachments`, { selections: unique });
      setAttachmentPreview(batch);
    });
  }
  async function confirmAttachments() {
    if (!attachmentPreview) return;
    await action(async () => {
      const batch =
        attachmentPreview.id.startsWith('local-')
          ? {...attachmentPreview,status:'reviewed' as const}
          : attachmentPreview.status === 'reviewed'
          ? attachmentPreview
          : await api(`projects/${project}/attachments/${attachmentPreview.id}/review`, {
              digest: attachmentPreview.digest,
            });
      setAttachment(batch);
      setAttachmentPreview(null);
      setTab('conversation');
      if (!input.trim()) {
        setInput('Please read these files.');
        setCaret('Please read these files.'.length);
      }
      requestAnimationFrame(() => composerRef.current?.focus());
    });
  }
  async function removeAttachments() {
    if (!attachment) return;
    await action(async () => {
      if(!attachment.id.startsWith('local-'))await api(`projects/${project}/attachments/${attachment.id}/discard`, {});
      setAttachment(null);
    });
  }
  async function editProjectState() {
    await action(async () => {
      setManifestText(JSON.stringify(await api(`projects/${project}/manifest`), null, 2));
      setManifestOpen(true);
    });
  }
  async function download(format: string) {
    await action(async () => {
      const r = await fetch(`/api/projects/${project}/handoff?format=${format}`, {
        headers: { Authorization: `Bearer ${sessionToken}` },
      });
      if (!r.ok) throw new Error('Export failed');
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `handoff.${format === 'markdown' ? 'md' : 'json'}`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }
  const current = state.projects.find((p: any) => p.id === project);
  const pending = detail.approvals.filter(
    (a: any) => a.status === 'pending' && a.expires > Date.now(),
  );
  const pendingWorld = detail.projectId === project ? (detail.worldTasks ?? []).filter((task: any) => task.status === 'WAITING_FOR_APPROVAL') : [];
  const selectedApproval = detail.approvals.find((a: any) => a.id === approval);
  const active = detail.runs.filter((r: any) => ['running', 'queued'].includes(r.status));
  const suggestions = (dismissedCompletion
    ? []
    : target?.kind === 'command'
      ? state.commands
          .filter((c: any) => c.enabled && c.name.startsWith(target.query))
          .map((c: any) => ({
            key: c.name,
            label: `/${c.name}`,
            detail: c.description,
            value: `/${c.name} `,
          }))
      : target?.kind === 'file'
        ? fileOptions.map((entry) => ({
            key: entry.path,
            label: entry.name + (entry.kind === 'directory' ? '/' : ''),
            detail: entry.kind === 'directory' ? 'Browse folder' : 'Insert file reference',
            value: referenceFor(entry.path, entry.kind === 'directory'),
          }))
        : []).slice(0, 6);
  function complete(value: string) {
    if (!target) return;
    const next = insertCompletion(input, target, value);
    setInput(next.text);
    setCaret(next.cursor);
    requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(next.cursor, next.cursor);
    });
  }
  function addReference(path: string) {
    const value = referenceFor(path);
    const next = input + (input && !/\s$/.test(input) ? ' ' : '') + value;
    setInput(next);
    setCaret(next.length);
    setTab('conversation');
    requestAnimationFrame(() => {
      composerRef.current?.focus();
      composerRef.current?.setSelectionRange(next.length, next.length);
    });
  }
  return (
    <div className={tab === 'world' ? 'shell world-active' : 'shell'}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <Command size={21} />
          </div>
          <div>
            LOCAL AI<small>COMMAND CENTER</small>
          </div>
          <span className="version">v0.1</span>
        </div>
        <Button className="new-project" onClick={() => setCreate(true)}>
          <Plus size={15} /> Add project
        </Button>
        <div className="nav-label">
          WORKSPACE <span>{state.projects.length}</span>
        </div>
        <nav>
          {state.projects.map((p: any) => (
            <button
              key={p.id}
              className={`project-link ${project === p.id ? 'selected' : ''}`}
              onClick={() => {
                setProject(p.id);
                if (tab !== 'world') setTab('conversation');
              }}
            >
              <Folder size={16} />
              <span>{p.name}</span>
              {project === p.id && <span className="tiny-dot" />}
            </button>
          ))}
          {!state.projects.length && (
            <p className="empty-nav">Approve a project directory to begin.</p>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-badge">
            <Shield size={15} />
            <div>
              Local by design<small>Loopback only · no cloud proxy</small>
            </div>
          </div>
          <button className="project-link" onClick={() => setSettings(true)}>
            <Terminal size={16} />
            Command registry
          </button>
          <button
            className="project-link"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}{' '}
            {theme === 'dark' ? 'Light' : 'Dark'} appearance
          </button>
        </div>
      </aside>
      <main>
        <header>
          <div className="breadcrumb">
            <Layers size={16} />
            <span>Workspace</span>
            <span>/</span>
            <b>{current?.name ?? 'Overview'}</b>
          </div>
          <span className="connection">
            <span className={`tiny-dot ${modelError ? 'offline' : ''}`} />
            {modelError ? 'LM Studio unavailable' : 'LM Studio connected'}
          </span>
        </header>
        <div className="release-banner">
          <Shield size={14} />
          <span>
            Production not approved · historical JIT/startup failures unresolved · analyzer fidelity
            0/3
          </span>
          <button onClick={() => setReleaseOpen(true)}>Review evidence status</button>
        </div>
        <div className="workspace-heading">
          <div>
            <span className="eyebrow">YOUR LOCAL WORKSPACE</span>
            <h1>{current?.name ?? 'Command center'}</h1>
            <p>
              {current
                ? 'Conversation, context, and execution in one place.'
                : 'Connect your tools. Keep control of your work.'}
            </p>
          </div>
          <div className="toolbar">
            <Button disabled={!project} onClick={() => setTab('files')}>
              <Folder size={14} />
              Browse files
            </Button>
            <Button
              disabled={!project}
              onClick={() =>
                void action(async () => {
                  setManifestText(
                    JSON.stringify(await api(`projects/${project}/manifest`), null, 2),
                  );
                  setManifestOpen(true);
                })
              }
            >
              Project state
            </Button>
            <Button
              disabled={!project || busy}
              onClick={() =>
                void action(async () => {
                  await api('chat', { projectId: project, text: '/checkpoint' });
                  await load();
                })
              }
            >
              <Layers size={14} />
              Checkpoint
            </Button>
            <Button disabled={!project} onClick={() => void download('json')}>
              <ArrowDownToLine size={14} />
              JSON
            </Button>
            <Button disabled={!project} onClick={() => void download('markdown')}>
              Markdown
            </Button>
            <Button disabled={!project} onClick={() => file.current?.click()}>
              <ArrowUpFromLine size={14} />
              Import
            </Button>
            <input
              ref={file}
              type="file"
              accept=".json,.md,.markdown"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f)
                  void action(async () => {
                    if (f.size > 4000000) throw new Error('Handoff exceeds 4 MB');
                    const r = await api(`projects/${project}/import`, { content: await f.text() });
                    await load();
                    setApproval(r.approvalId);
                  });
                e.target.value = '';
              }}
            />
          </div>
        </div>
        {error && (
          <div className="error" role="alert">
            {error}
            <button aria-label="Dismiss error" onClick={() => setError('')}>
              <X size={15} />
            </button>
          </div>
        )}
        <div className="content-grid">
          <section className="conversation panel">
            <div className="tabs">
              <button
                className={tab === 'conversation' ? 'active' : ''}
                onClick={() => setTab('conversation')}
              >
                <MessageSquare size={15} />
                Conversation
              </button>
              <button
                className={tab === 'activity' ? 'active' : ''}
                onClick={() => setTab('activity')}
              >
                <Activity size={15} />
                Activity{' '}
                <span className="count">
                  {events.filter((e) => e.type !== 'model.delta').length}
                </span>
              </button>
              <button
                className={tab === 'validation' ? 'active' : ''}
                onClick={() => {
                  setTab('validation');
                  void action(refresh);
                }}
              >
                <Shield size={15} />
                Validation
              </button>
              <button
                className={tab === 'files' ? 'active' : ''}
                disabled={!project}
                onClick={() => setTab('files')}
              >
                <Folder size={15} />
                Files
              </button>
              <button
                className={tab === 'context' ? 'active' : ''}
                disabled={!project}
                onClick={() => setTab('context')}
              >
                <Layers size={15} />
                Context
              </button>
              <button className={tab === 'world' ? 'active' : ''} onClick={() => setTab('world')}>World</button>
              <button className={tab === 'genie' ? 'active' : ''} onClick={() => setTab('genie')}>Genie</button>
              <span className="private-label">
                <Shield size={12} /> PRIVATE SESSION
              </span>
            </div>
            <div className="messages">
              {tab === 'world' ? <AgentIsland life={detail.projectId === project ? detail.island : undefined} key={project} project={project} tasks={detail.projectId === project ? detail.worldTasks ?? [] : []} request={api} messages={detail.projectId === project ? detail.messages : []} drafts={detail.projectId === project ? drafts : {}} runs={detail.projectId === project ? detail.runs : []} model={model} onModel={setModel} onModels={setModels} onModelError={setModelError} onSent={load} /> : tab === 'conversation' ? (
                <>
                  <WorldTasks tasks={detail.projectId === project ? detail.worldTasks ?? [] : []} project={project} request={api} refresh={load} />
                  {!detail.messages.length && (
                    <div className="welcome">
                      <div className="welcome-icon">
                        <Blocks size={32} />
                      </div>
                      <span className="eyebrow">READY WHEN YOU ARE</span>
                      <h2>A clear space for complex work.</h2>
                      <p>
                        Add a project, select an existing model, and start a conversation.
                        <br />
                        Your tools and configurations stay yours.
                      </p>
                      <div className="quick-grid">
                        {[
                          ['/plan', 'Think through the next step'],
                          ['/health', 'Check your local services'],
                          ['/context', 'Review project context'],
                          ['/audit', 'Inspect recorded activity'],
                        ].map(([cmd, desc]) => (
                          <button
                            key={cmd}
                            onClick={() => {
                              const value = cmd + (cmd === '/plan' ? ' ' : '');
                              setInput(value);
                              setCaret(value.length);
                              composerRef.current?.focus();
                            }}
                          >
                            <code>{cmd}</code>
                            <span>{desc}</span>
                          </button>
                        ))}
                      </div>
                      <div className="notice">
                        <Shield size={15} />
                        <span>
                          Goose execution is locked until its integration and filesystem boundary
                          are verified.
                        </span>
                      </div>
                    </div>
                  )}
                  {detail.messages.map((m: any) => (
                    <article className={`message ${m.role}`} key={m.id}>
                      <div className="avatar">
                        {m.role === 'user' ? (
                          'YOU'
                        ) : m.role === 'system' ? (
                          <Terminal size={16} />
                        ) : (
                          <Command size={16} />
                        )}
                      </div>
                      <div className="message-body">
                        <div className="message-meta">
                          <b>
                            {m.role === 'user'
                              ? 'You'
                              : m.role === 'system'
                                ? 'Command center'
                                : 'Local model'}
                          </b>
                          <time>
                            {new Date(m.created).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </time>
                        </div>
                        {m.role === 'assistant' && (
                          <small className="content-provenance">
                            Model-provided content · see Activity for execution evidence
                          </small>
                        )}
                        <RichResponse
                          content={m.content}
                          onApproval={setApproval}
                          values={Object.fromEntries(
                            checklists
                              .filter((c) => c.message_id === m.id)
                              .map((c) => [`${c.block_key}:${c.item_index}`, !!c.checked]),
                          )}
                          onChecklist={(blockKey, itemIndex, checked) =>
                            void action(async () => {
                              await api(`projects/${project}/checklists`, {
                                messageId: m.id,
                                blockKey,
                                itemIndex,
                                checked,
                              });
                              setChecklists((items: any[]) => [
                                ...items.filter(
                                  (c) =>
                                    !(
                                      c.message_id === m.id &&
                                      c.block_key === blockKey &&
                                      c.item_index === itemIndex
                                    ),
                                ),
                                {
                                  message_id: m.id,
                                  block_key: blockKey,
                                  item_index: itemIndex,
                                  checked,
                                },
                              ]);
                            })
                          }
                        />
                      </div>
                    </article>
                  ))}
                  {Object.entries(drafts).map(([id, text]) => (
                    <article className="message" key={id}>
                      <div className="avatar">
                        <Command size={16} />
                      </div>
                      <div className="message-body">
                        <div className="message-meta">
                          <b>Local model</b>
                          <span>Streaming…</span>
                        </div>
                        <div className="stream-text">{text}</div>
                      </div>
                    </article>
                  ))}
                </>
              ) : tab === 'genie' ? (
                <>
                  <RuntimeStrip request={api} />
                  <WishConsole request={api} />
                </>
              ) : tab === 'context' ? (
                <ContextDashboard
                  key={project + manifestText}
                  projectId={project}
                  request={api}
                  onEdit={() => void editProjectState()}
                />
              ) : tab === 'files' ? (
                project ? (
                  <FileBrowser
                    key={project}
                    projectId={project}
                    root={current?.root ?? ''}
                    request={api}
                    onReference={addReference}
                    onAttach={(selections) => void stageAttachments(selections)}
                    busy={busy}
                  />
                ) : (
                  <p>Select a project to browse files.</p>
                )
              ) : tab === 'validation' ? (
                <ValidationDashboard
                  evidence={evidence}
                  busy={busy}
                  onProbe={() =>
                    void action(async () => {
                      await api('runtime/probe', {});
                      await refresh();
                      await checkModels();
                    })
                  }
                />
              ) : (
                <div className="event-list">
                  {!events.length && (
                    <p className="muted">No recorded activity for this project.</p>
                  )}
                  {events
                    .filter((e) => e.type !== 'model.delta')
                    .map((e) => (
                      <div className="event" key={e.seq}>
                        <span className="tiny-dot" />
                        <div>
                          <b>{e.type}</b>
                          <pre>{JSON.stringify(e.payload, null, 2)}</pre>
                          <small>
                            {new Date(e.created).toLocaleString()} · event {e.seq}
                          </small>
                        </div>
                      </div>
                    ))}
                </div>
              )}
              <div ref={bottom} />
            </div>
            <div hidden={tab === 'world'} className={`composer-wrap ${dragging?'drop-active':''}`} onDragOver={event=>{if(event.dataTransfer.types.includes('Files')){event.preventDefault();setDragging(true);}}} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setDragging(false);}} onDrop={event=>{event.preventDefault();setDragging(false);if(busy)return;void droppedFiles(event.dataTransfer).then(result=>previewNative(result.files,result.omissions)).catch(error=>setError(String(error)));}}>
              <input ref={nativeFiles} type="file" multiple hidden onChange={event=>{const items=Array.from(event.target.files??[]).map(file=>({file,path:file.name}));event.target.value='';if(items.length)void previewNative(items);}}/>
              <input ref={nativeFolder} type="file" multiple {...{webkitdirectory:''}} hidden onChange={event=>{const items=Array.from(event.target.files??[]).map(file=>({file,path:file.webkitRelativePath||file.name}));event.target.value='';void previewNative(items,items.length?[]:['The selected folder is empty.']);}}/>
              <div className="native-attachment-tools"><Button disabled={!project||busy} onClick={()=>nativeFiles.current?.click()}>Browse files (Windows)</Button><Button disabled={!project||busy} onClick={()=>nativeFolder.current?.click()}>Browse folder (Windows)</Button><span>{dragging?'Drop to preview':'Drop files or folders here'}</span></div>
              {attachment?.projectId === project && (
                <div className="attachment-draft">
                  <span>
                    📎 {attachment.files.length} files · {(attachment.totalBytes / 1024).toFixed(1)}{' '}
                    KB · reviewed, not sent
                  </span>
                  <Button onClick={() => setAttachmentPreview(attachment)}>Preview</Button>
                  <Button
                    disabled={busy}
                    onClick={() => void removeAttachments()}
                    aria-label="Remove all attachments"
                  >
                    <X size={13} />
                  </Button>
                </div>
              )}
              {suggestions.length > 0 && (
                <div
                  className="suggestions"
                  id="composer-completions"
                  role="listbox"
                  aria-label={target?.kind === 'file' ? 'File suggestions' : 'Command suggestions'}
                >
                  {suggestions.map((item: any, i: number) => (
                    <button
                      key={item.key}
                      id={`completion-${i}`}
                      role="option"
                      aria-selected={i === completionIndex}
                      className={i === completionIndex ? 'completion-active' : ''}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => complete(item.value)}
                    >
                      <code>{item.label}</code>
                      <span>{item.detail}</span>
                    </button>
                  ))}
                  <small className="completion-help">
                    ↑ ↓ to choose · Tab or Enter to insert · Esc to dismiss
                  </small>
                </div>
              )}
              {target?.kind === 'file' && !dismissedCompletion && !suggestions.length && (
                <div className="completion-empty">
                  {completionError ||
                    'No file suggestions yet. Type a project path, or use Browse files.'}
                </div>
              )}
              <div className="composer">
                <textarea
                  ref={composerRef}
                  aria-label="Message or slash command"
                  aria-autocomplete="list"
                  aria-controls={suggestions.length ? 'composer-completions' : undefined}
                  aria-activedescendant={
                    suggestions.length ? `completion-${completionIndex}` : undefined
                  }
                  value={input}
                  onChange={(e) => {
                    setInput(e.target.value);
                    setCaret(e.target.selectionStart);
                  }}
                  onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === 'Escape') {
                      setDismissedCompletion(true);
                      return;
                    }
                    if (
                      suggestions.length &&
                      ['ArrowDown', 'ArrowUp', 'Tab', 'Enter'].includes(e.key) &&
                      !e.shiftKey
                    ) {
                      e.preventDefault();
                      if (e.key === 'ArrowDown')
                        setCompletionIndex((i) => (i + 1) % suggestions.length);
                      else if (e.key === 'ArrowUp')
                        setCompletionIndex(
                          (i) => (i + suggestions.length - 1) % suggestions.length,
                        );
                      else
                        complete(
                          suggestions[Math.min(completionIndex, suggestions.length - 1)].value,
                        );
                      return;
                    }
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder={
                    project
                      ? 'Ask your local model · / commands · @ project files…'
                      : 'Add and select a project to start…'
                  }
                  disabled={!project}
                />
                <div className="composer-footer">
                  <Button
                    disabled={!project || busy}
                    onClick={() => setTab('files')}
                    aria-label="Attach files or folders"
                  >
                    <Folder size={14} />
                    Attach
                  </Button>
                  <div className="model-select">
                    <span className="tiny-dot" />
                    <select
                      aria-label="Existing model"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                    >
                      <option value="">Select existing model</option>
                      {models.map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                    <ChevronDown size={12} />
                    <button title="Refresh model list" onClick={() => void action(checkModels)}>
                      <Activity size={13} />
                    </button>
                  </div>
                  <Button
                    variant="default"
                    disabled={!project || !input.trim() || busy}
                    onClick={() => void send()}
                    aria-label="Send message"
                  >
                    <ArrowUp size={17} />
                  </Button>
                </div>
              </div>
              <div className="composer-hint">
                <span>
                  <Command size={11} /> / commands · @ files · Tab to complete
                </span>
                <span>Enter to send · Shift + Enter for a new line</span>
              </div>
            </div>
          </section>
          <aside className="inspector">
            <details className="panel inspector-card">
              <summary className="card-heading">
                <Activity size={15} />
                <h3>System health</h3>
                <span className="tag">LIVE</span>
              </summary>
              <div className="service">
                <span className={`status-dot ${modelError ? 'unavailable' : 'complete'}`} />
                <div>
                  <b>LM Studio</b>
                  <small>localhost:1235/v1</small>
                </div>
                <span className="service-state">{modelError ? 'Offline' : 'Online'}</span>
              </div>
              <div className="service">
                <span className="status-dot unavailable" />
                <div>
                  <b>Goose</b>
                  <small>Integration not verified</small>
                </div>
                <span className="service-state">Locked</span>
              </div>
              <div className="divider" />
              {telemetry ? (
                <>
                  <div className="stat-row">
                    <span>Host memory used</span>
                    <b>
                      {(
                        (telemetry.host.totalMemory - telemetry.host.freeMemory) /
                        1073741824
                      ).toFixed(1)}{' '}
                      / {(telemetry.host.totalMemory / 1073741824).toFixed(1)} GB
                    </b>
                  </div>
                  <progress
                    value={telemetry.host.totalMemory - telemetry.host.freeMemory}
                    max={telemetry.host.totalMemory}
                  />
                  <div className="stat-row">
                    <span>Backend memory</span>
                    <b>{(telemetry.process.rss / 1048576).toFixed(0)} MB</b>
                  </div>
                  <div className="stat-row">
                    <span>GPU memory used</span>
                    <span>
                      {telemetry.gpu.available
                        ? `${(telemetry.gpu.memory.reduce((sum: number, m: any) => sum + Number(m.DedicatedUsage), 0) / 1073741824).toFixed(2)} GB dedicated`
                        : 'Unavailable'}
                    </span>
                  </div>
                  <small className="source">
                    {telemetry.source}
                    <br />
                    {new Date(telemetry.timestamp).toLocaleTimeString()}
                  </small>
                </>
              ) : (
                <p className="muted">Select a project to view measured telemetry.</p>
              )}
            </details>
            <details className="panel inspector-card">
              <summary className="card-heading">
                <Layers size={15} />
                <h3>Execution queue</h3>
                <span className="count">{active.length}</span>
              </summary>
              <p className="muted small">Sequential execution · existing models</p>
              {active.length ? (
                active.map((r: any) => (
                  <div className="run" key={r.id}>
                    <div>
                      <b>{r.status}</b>
                      <small>{r.model}</small>
                    </div>
                    <Button
                      aria-label="Cancel run"
                      onClick={() =>
                        void action(async () => {
                          await api(`runs/${r.id}/cancel`, {});
                          await load();
                        })
                      }
                    >
                      <Square size={12} />
                    </Button>
                  </div>
                ))
              ) : (
                <div className="quiet-state">
                  <Check size={16} />
                  No active runs
                </div>
              )}
              {detail.runs
                .slice(0, 3)
                .filter((r: any) => !['running', 'queued'].includes(r.status))
                .map((r: any) => (
                  <div className="run" key={r.id}>
                    <div>
                      <b>{r.status}</b>
                      <small>{r.model}</small>
                      <small title={r.id}>{r.id.slice(0, 8)}</small>
                    </div>
                  </div>
                ))}
            </details>
            <details className="panel inspector-card">
              <summary className="card-heading">
                <Shield size={15} />
                <h3>Approvals</h3>
                <span className="count">{pending.length + pendingWorld.length}</span>
              </summary>
              {pending.length + pendingWorld.length ? (
                <> {pending.map((a: any) => (
                  <Button key={a.id} onClick={() => setApproval(a.id)}>
                    Review {a.kind}
                  </Button>
                ))} {pendingWorld.map((task: any) => <Button key={task.id} onClick={() => {setTab('world');setTimeout(()=>document.getElementById(`island-task-${task.id}`)?.scrollIntoView({block:'nearest'}),100);}}>Review Island task</Button>)} </>
              ) : (
                <div className="quiet-state">
                  <Shield size={16} />
                  No pending requests
                </div>
              )}
            </details>
            <details className="panel inspector-card">
              <summary className="card-heading">
                <Monitor size={15} />
                <h3>Recovery points</h3>
              </summary>
              {detail.checkpoints.length ? (
                detail.checkpoints.slice(0, 5).map((cp: any) => (
                  <button
                    className="checkpoint"
                    key={cp.id}
                    onClick={() => setInput(`/resume ${cp.id}`)}
                  >
                    <Layers size={13} />
                    {new Date(cp.created).toLocaleString()}
                  </button>
                ))
              ) : (
                <p className="muted small">Save a checkpoint to recover your conversation later.</p>
              )}
              <small className="source">
                Conversation state only. External effects are not reversible.
              </small>
            </details>
          </aside>
        </div>
        <footer>
          <span>
            <span className="tiny-dot" />
            LOCAL AI COMMAND CENTER
          </span>
          <span>
            {window.location.host} <span className="footer-divider">|</span> Isolated application
            storage
          </span>
        </footer>
      </main>
      <AttachmentReview
        batch={attachmentPreview}
        busy={busy}
        onClose={() => setAttachmentPreview(null)}
        onConfirm={() => void confirmAttachments()}
        onRemove={(path) => {
          const remaining = attachmentPreview!.files
            .filter((f) => f.path !== path)
            .map((f) => ({ path: f.path, kind: 'file' as const }));
          if (!remaining.length) setAttachmentPreview(null);
          else {const batch=attachmentPreview!;const files=batch.files.filter(f=>f.path!==path);setAttachmentPreview({...batch,id:`local-${crypto.randomUUID()}`,files,selections:batch.selections.filter(selection=>files.some(file=>selection.kind==='folder'?(!selection.path||file.path.startsWith(selection.path+'/')):file.path===selection.path)),totalBytes:files.reduce((sum,f)=>sum+f.bytes,0),status:'staged'});}
        }}
      />
      <Dialog
        open={manifestOpen}
        onOpenChange={setManifestOpen}
        title="Persistent project state"
        description="Objectives, paths, tasks, decisions, model assignments, evidence, logs, blockers, and next actions travel with handoffs. Stored assignments do not change Goose or LM Studio."
      >
        <textarea
          className="manifest-editor"
          aria-label="Project state JSON"
          value={manifestText}
          onChange={(e) => setManifestText(e.target.value)}
        />
        <div className="dialog-actions">
          <Button onClick={() => setManifestOpen(false)}>Cancel</Button>
          <Button
            variant="default"
            disabled={busy}
            onClick={() =>
              void action(async () => {
                await api(`projects/${project}/manifest`, JSON.parse(manifestText));
                setManifestOpen(false);
              })
            }
          >
            Save state
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={releaseOpen}
        onOpenChange={setReleaseOpen}
        title="Integration release gate"
        description="Operator-reported observations are separate from application verification. Production is not approved."
      >
        <table>
          <thead>
            <tr>
              <th>Component</th>
              <th>Reported status</th>
            </tr>
          </thead>
          <tbody>
            {state.release?.checks.map((c: any) => (
              <tr key={c.component}>
                <td>{c.component}</td>
                <td>{c.status}</td>
              </tr>
            ))}
            <tr>
              <td>Analyzer fidelity</td>
              <td>0/3 accepted; all runs require native delegation and raw file-read evidence</td>
            </tr>
          </tbody>
        </table>
        <p>
          No JIT settings, recipes, context lengths, or model assignments are changed by this
          application. Historical checks do not certify current runtime behavior.
        </p>
        <Button onClick={() => setReleaseOpen(false)}>Close</Button>
      </Dialog>
      <Dialog
        open={create}
        onOpenChange={setCreate}
        title="Add an approved project"
        description="This records an existing directory as a project root. No project files are modified."
      >
        <label>
          Project name
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Absolute directory
          <input
            value={root}
            onChange={(e) => setRoot(e.target.value)}
            placeholder="C:\Projects\my-project"
          />
        </label>
        <div className="dialog-actions">
          <Button onClick={() => setCreate(false)}>Cancel</Button>
          <Button
            variant="default"
            disabled={busy || !name || !root}
            onClick={() =>
              void action(async () => {
                const p = await api('projects', { name, root });
                await refresh();
                setProject(p.id);
                setCreate(false);
                setName('');
                setRoot('');
              })
            }
          >
            Approve directory
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={!!approval}
        onOpenChange={(v) => {
          if (!v) setApproval('');
        }}
        title="Review sensitive operation"
        description="Only a pending backend record can authorize an operation. This decision is single use and expires after five minutes."
      >
        {selectedApproval ? (
          <>
            <pre>{JSON.stringify(selectedApproval, null, 2)}</pre>
            <p>
              {selectedApproval.kind === 'restore'
                ? 'Restores the selected conversation checkpoint and saves the current conversation first.'
                : 'Appends imported messages and replaces the handoff summary. Imported instructions cannot grant tool access.'}
            </p>
            <div className="dialog-actions">
              <Button
                disabled={busy || selectedApproval.status !== 'pending'}
                onClick={() =>
                  void action(async () => {
                    await api('approvals', { id: approval, decision: 'deny' });
                    setApproval('');
                    await load();
                  })
                }
              >
                Deny
              </Button>
              <Button
                variant="default"
                disabled={
                  busy ||
                  selectedApproval.status !== 'pending' ||
                  selectedApproval.expires < Date.now()
                }
                onClick={() =>
                  void action(async () => {
                    await api('approvals', { id: approval, decision: 'approve' });
                    setApproval('');
                    await load();
                  })
                }
              >
                Approve operation
              </Button>
            </div>
          </>
        ) : (
          <p>
            No matching backend approval exists. Model-generated approval references cannot
            authorize actions.
          </p>
        )}
      </Dialog>
      <Dialog
        open={settings}
        onOpenChange={setSettings}
        title="Slash-command registry"
        description="Enable or disable trusted built-in handlers. Custom executable handlers are not accepted."
      >
        <div className="registry">
          {state.commands.map((c: any) => (
            <label key={c.name}>
              <input
                type="checkbox"
                checked={c.enabled}
                onChange={(e) =>
                  void action(async () => {
                    await api('commands/config', { ...c, enabled: e.target.checked });
                    await refresh();
                  })
                }
              />
              <code>/{c.name}</code>
              <span>{c.description}</span>
            </label>
          ))}
        </div>
        <Button onClick={() => setSettings(false)}>Done</Button>
      </Dialog>
    </div>
  );
}










