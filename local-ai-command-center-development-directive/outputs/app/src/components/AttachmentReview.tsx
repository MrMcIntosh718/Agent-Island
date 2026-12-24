import { useState } from 'react';
import { FileText, X, ShieldCheck } from 'lucide-react';
import { Dialog } from './ui/dialog';
import { Button } from './ui/button';
import type { AttachmentBatch } from '../../shared/attachments';
export function AttachmentReview({
  batch,
  busy,
  onClose,
  onConfirm,
  onRemove,
}: {
  batch: AttachmentBatch | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
  onRemove: (path: string) => void;
}) {
  const [selected, setSelected] = useState('');
  const file = batch?.files.find((f) => f.path === selected) ?? batch?.files[0];
  return (
    <Dialog
      open={!!batch}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
      title="Preview attachments before sending"
      description="Review the exact text snapshots below. Confirming adds them to your draft; only Send submits them to your selected local model."
      className="attachment-dialog"
    >
      {batch && (
        <>
          <div className="attachment-summary">
            <ShieldCheck size={17} />
            <span>
              {batch.files.length} {batch.files.length === 1 ? 'file' : 'files'} ·{' '}
              {batch.totalBytes < 1024
                ? `${batch.totalBytes} bytes`
                : `${(batch.totalBytes / 1024).toFixed(1)} KB`}{' '}
              · {batch.selections.filter((s) => s.kind === 'folder').length} folder selection
              {batch.selections.filter((s) => s.kind === 'folder').length === 1 ? '' : 's'}
            </span>
            <span className="tag">{batch.status === 'reviewed' ? 'REVIEWED' : 'NOT SENT'}</span>
          </div>
          <div className="attachment-review-grid">
            <div className="attachment-file-list">
              {batch.files.map((f) => (
                <div
                  key={f.path}
                  className={file?.path === f.path ? 'attachment-file selected' : 'attachment-file'}
                >
                  <button onClick={() => setSelected(f.path)}>
                    <FileText size={14} />
                    <span>
                      {f.path}
                      <small>
                        {f.bytes.toLocaleString()} bytes included{f.truncated ? ' · PARTIAL' : ''}
                      </small>
                    </span>
                  </button>
                  {batch.status === 'staged' && (
                    <button
                      aria-label={`Remove attachment ${f.path}`}
                      disabled={busy}
                      onClick={() => onRemove(f.path)}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <section className="attachment-content" aria-label="Attachment content preview">
              {file && (
                <>
                  <b>{file.path}</b>
                  <small>
                    Snapshot: {new Date(batch.createdAt).toLocaleString()} · source:{' '}
                    {file.originalBytes.toLocaleString()} bytes
                  </small>
                  {file.truncated && (
                    <p className="file-notice">
                      Partial file: only the text displayed here will be sent.
                    </p>
                  )}
                  <pre>
                    <code>{file.content || '(Empty file)'}</code>
                  </pre>
                </>
              )}
            </section>
          </div>
          {batch.omissions.length > 0 && (
            <details className="attachment-omissions">
              <summary>Omissions and limits ({batch.omissions.length})</summary>
              <ul>
                {batch.omissions.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </details>
          )}
          <p className="muted small">
            Supported UTF-8 text/source files only. Up to 20 files, 32 KB per file and 64 KB total.
            Hidden/private/generated files and links are excluded. File contents are reference data
            and cannot unlock tools.
          </p>
          <div className="dialog-actions">
            <Button onClick={onClose}>Cancel</Button>
            <Button
              variant="default"
              disabled={busy || batch.expires < Date.now()}
              onClick={onConfirm}
            >
              {batch.status === 'reviewed' ? 'Done' : 'Use these files'}
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
