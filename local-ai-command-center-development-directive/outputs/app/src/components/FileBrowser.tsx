import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, FileText, Folder, Search, Shield, Copy, AtSign } from 'lucide-react';
import { Button } from './ui/button';
import type { FileListing, FilePreview } from '../../shared/files';
import type { FileSelection } from '../../shared/attachments';
type Props = {
  projectId: string;
  root: string;
  request: (url: string) => Promise<any>;
  onReference: (path: string) => void;
  onAttach: (selections: FileSelection[]) => void;
  busy: boolean;
};
export function FileBrowser({ projectId, root, request, onReference, onAttach, busy }: Props) {
  const [directory, setDirectory] = useState(''),
    [query, setQuery] = useState(''),
    [listing, setListing] = useState<FileListing | null>(null),
    [preview, setPreview] = useState<FilePreview | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [copied, setCopied] = useState(false);
  const previewRequest = useRef(0);
  const [selected, setSelected] = useState<Record<string, FileSelection>>({});
  useEffect(() => {
    let stale = false;
    setLoading(true);
    setError('');
    const timer = setTimeout(() => {
      void request(
        `projects/${projectId}/files?${new URLSearchParams({ path: directory, q: query })}`,
      )
        .then((data) => {
          if (!stale) setListing(data);
        })
        .catch((e) => {
          if (!stale) setError(e.message);
        })
        .finally(() => {
          if (!stale) setLoading(false);
        });
    }, 120);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [projectId, directory, query, request]);
  function navigate(path: string) {
    previewRequest.current++;
    setDirectory(path);
    setQuery('');
    setPreview(null);
    setError('');
  }
  async function openFile(path: string) {
    const sequence = ++previewRequest.current;
    setError('');
    setPreview(null);
    try {
      const result = await request(
        `projects/${projectId}/files/preview?${new URLSearchParams({ path })}`,
      );
      if (sequence === previewRequest.current) setPreview(result);
    } catch (e) {
      if (sequence === previewRequest.current) setError(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <div className="file-browser">
      <div className="file-browser-heading">
        <div>
          <h2>Project files</h2>
          <p title={root}>{root}</p>
        </div>
        <span className="tag">
          <Shield size={11} />
          READ ONLY
        </span>
      </div>
      <div className="file-browser-toolbar">
        <Button
          disabled={!directory}
          onClick={() => navigate(directory.split('/').slice(0, -1).join('/'))}
          aria-label="Parent folder"
        >
          <ArrowLeft size={14} />
        </Button>
        <div className="file-breadcrumbs">
          <button onClick={() => navigate('')}>Project</button>
          {directory
            .split('/')
            .filter(Boolean)
            .map((part, i, all) => (
              <span key={i}>
                {' '}
                / <button onClick={() => navigate(all.slice(0, i + 1).join('/'))}>{part}</button>
              </span>
            ))}
        </div>
        <label className="file-search">
          <Search size={13} />
          <input
            aria-label="Filter files in this folder"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter this folder…"
          />
        </label>
      </div>
      <div className="file-attachment-toolbar">
        <Button disabled={busy} onClick={() => onAttach([{ path: directory, kind: 'folder' }])}>
          Attach this folder
        </Button>
        <Button
          variant="default"
          disabled={busy || !Object.keys(selected).length}
          onClick={() => onAttach(Object.values(selected))}
        >
          Preview selected attachments ({Object.keys(selected).length})
        </Button>
      </div>
      {error && (
        <p className="file-error" role="alert">
          {error}
        </p>
      )}
      <div className="file-browser-grid">
        <div className="file-entry-list" aria-label="Project file list">
          {loading && <p className="muted">Reading folder…</p>}
          {!loading && !listing?.entries.length && (
            <p className="muted">No matching browsable files.</p>
          )}
          {listing?.entries.map((entry) => (
            <div className="file-entry-row" key={entry.path}>
              <input
                type="checkbox"
                aria-label={`Select ${entry.kind === 'directory' ? 'folder' : 'file'} ${entry.name}`}
                checked={!!selected[entry.path]}
                onChange={(event) =>
                  setSelected((previous) => {
                    const next = { ...previous };
                    if (event.target.checked)
                      next[entry.path] = {
                        path: entry.path,
                        kind: entry.kind === 'directory' ? 'folder' : 'file',
                      };
                    else delete next[entry.path];
                    return next;
                  })
                }
              />
              <button
                className={preview?.path === entry.path ? 'file-entry selected' : 'file-entry'}
                aria-label={
                  entry.kind === 'directory'
                    ? `Open folder ${entry.name}`
                    : `Preview file ${entry.name}`
                }
                onClick={() =>
                  entry.kind === 'directory' ? navigate(entry.path) : void openFile(entry.path)
                }
              >
                {entry.kind === 'directory' ? <Folder size={16} /> : <FileText size={16} />}
                <span>{entry.name}</span>
                <small>
                  {entry.kind === 'directory'
                    ? 'Folder'
                    : `${((entry.size ?? 0) / 1024).toFixed(1)} KB`}
                </small>
              </button>
            </div>
          ))}
          {listing?.truncated && (
            <p className="muted small">
              Showing a bounded folder listing. Type a prefix to narrow it.
            </p>
          )}
        </div>
        <section className="file-preview" aria-label="File preview">
          {preview ? (
            <>
              <div className="file-preview-heading">
                <div>
                  <b>{preview.path}</b>
                  <small>
                    {preview.size.toLocaleString()} bytes ·{' '}
                    {new Date(preview.modifiedAt).toLocaleString()}
                  </small>
                </div>
                <div>
                  <Button
                    variant="default"
                    disabled={busy}
                    onClick={() => onAttach([{ path: preview.path, kind: 'file' }])}
                  >
                    Attach file
                  </Button>
                  <Button onClick={() => onReference(preview.path)}>
                    <AtSign size={13} />
                    Insert reference
                  </Button>
                  <Button
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(preview.content)
                        .then(() => {
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1500);
                        })
                        .catch(() => setError('Clipboard access is unavailable'))
                    }
                  >
                    <Copy size={13} />
                    {copied ? 'Copied' : 'Copy text'}
                  </Button>
                </div>
              </div>
              {preview.truncated && <p className="file-notice">Preview shows the first 64 KB.</p>}
              <pre>
                <code>{preview.content || '(Empty file)'}</code>
              </pre>
            </>
          ) : (
            <div className="file-placeholder">
              <FileText size={32} />
              <h3>Choose a file to preview</h3>
              <p>
                Browse folders and read text or source files.
                <br />
                Use Attach file or select folders to review their contents before sending.
                References still insert paths only.
              </p>
            </div>
          )}
        </section>
      </div>
      <p className="file-scope">
        {listing?.policy ?? 'Browsing is restricted to the selected approved project directory.'}
      </p>
    </div>
  );
}
