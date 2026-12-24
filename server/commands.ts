import { randomUUID, createHash } from 'node:crypto';
import {
  commandNames,
  commandConfigSchema,
  handoffSchema,
  emptyManifest,
  type Handoff,
} from '../shared/contracts.ts';
import { Store } from './store.ts';
export const commands = commandNames.map((name) => ({
  name,
  enabled: true,
  description: (
    {
      handoff: 'Export or import a project handoff',
      resume: 'Restore a saved conversation checkpoint',
      checkpoint: 'Save conversation state',
      audit: 'Inspect recorded events and approvals',
      dashboard: 'Display objectives, constraints, and project knowledge',
      plan: 'Draft a plan using the selected model',
      diff: 'Compare a checkpoint with current conversation',
      dryrun: 'Preview a command without executing it',
      verify: 'Validate database integrity',
      rollback: 'Request conversation rollback',
      delegate: 'Queue a sequential model task',
      benchmark: 'Measure endpoint discovery latency',
      optimize: 'Draft optimization suggestions',
      debug: 'Inspect integration diagnostics',
      compare: 'Compare two recorded run results',
      compact: 'Create an editable handoff summary',
      context: 'Display current objectives, constraints, and project knowledge',
      approve: 'Resolve a pending backend approval',
      health: 'Check local services',
      report: 'Summarize recorded project activity',
    } as Record<string, string>
  )[name],
}));
export function registry(store: Store) {
  return commands.map((c) => {
    const saved = store.get('SELECT value FROM settings WHERE key=?', `command:${c.name}`);
    return saved ? commandConfigSchema.parse(JSON.parse(saved.value)) : c;
  });
}
export function exportHandoff(store: Store, project: string): Handoff {
  const p = store.get('SELECT * FROM projects WHERE id=?', project)!;
  return handoffSchema.parse({
    version: 1,
    exportedAt: new Date().toISOString(),
    project: { name: p.name, originalRoot: p.root },
    messages: store.all(
      'SELECT role,content FROM messages WHERE project_id=? ORDER BY rowid',
      project,
    ),
    summary: store.get('SELECT value FROM settings WHERE key=?', `summary:${project}`)?.value ?? '',
    manifest: JSON.parse(
      store.get('SELECT value FROM settings WHERE key=?', `manifest:${project}`)?.value ??
        JSON.stringify(emptyManifest()),
    ),
  });
}
export function markdownHandoff(h: Handoff) {
  return `# Local AI Command Center handoff\n\nProject: ${h.project.name.replace(/[\r\n]/g, ' ')}\n\n${h.summary}\n\n<!-- command-center-handoff-v1 -->\n\n\`\`\`json\n${JSON.stringify(h, null, 2).replace(/`/g, '\\u0060')}\n\`\`\`\n`;
}
export function importHandoff(raw: string) {
  if (raw.length > 4000000) throw new Error('Handoff exceeds 4 MB');
  let json = raw;
  if (raw.trimStart().startsWith('#')) {
    const match = raw.match(/<!-- command-center-handoff-v1 -->\s*```json\s*([\s\S]*?)\s*```/);
    if (!match) throw new Error('Markdown handoff is missing its versioned JSON payload');
    json = match[1];
  }
  return handoffSchema.parse(JSON.parse(json));
}
export function approvalDigest(
  id: string,
  project: string,
  kind: string,
  args: string,
  expires: number,
) {
  return createHash('sha256')
    .update(JSON.stringify([id, project, kind, args, expires]))
    .digest('hex');
}
export function requestApproval(
  store: Store,
  project: string,
  kind: 'restore' | 'import',
  args: unknown,
) {
  if (kind === 'restore') {
    const input = args as { checkpointId: string };
    const cp = store.get(
      'SELECT snapshot FROM checkpoints WHERE id=? AND project_id=?',
      input.checkpointId,
      project,
    );
    if (!cp) throw new Error('Checkpoint not found');
    args = { ...input, checkpointDigest: createHash('sha256').update(cp.snapshot).digest('hex') };
  }
  const id = randomUUID(),
    json = JSON.stringify(args),
    expires = Date.now() + 300000;
  store.run(
    'INSERT INTO approvals VALUES(?,?,?,?,?,?,?,?)',
    id,
    project,
    kind,
    json,
    'pending',
    expires,
    new Date().toISOString(),
    approvalDigest(id, project, kind, json, expires),
  );
  return id;
}
export function resolveApproval(store: Store, id: string, decision: 'approve' | 'deny') {
  return store.transaction(() => {
    const a = store.get('SELECT * FROM approvals WHERE id=?', id);
    if (!a || a.status !== 'pending')
      throw new Error('Approval is unavailable or already consumed');
    if (a.expires < Date.now()) throw new Error('Approval expired');
    if (a.action_digest !== approvalDigest(a.id, a.project_id, a.kind, a.args, a.expires))
      throw new Error('Approval action arguments changed');
    const args = JSON.parse(a.args);
    if (decision === 'approve') {
      if (a.kind === 'restore') {
        const cp = store.get(
          'SELECT * FROM checkpoints WHERE id=? AND project_id=?',
          args.checkpointId,
          a.project_id,
        );
        if (!cp) throw new Error('Checkpoint is unavailable');
        if (createHash('sha256').update(cp.snapshot).digest('hex') !== args.checkpointDigest)
          throw new Error('Checkpoint changed after approval request');
        const saved = JSON.parse(cp.snapshot);
        const messages = Array.isArray(saved) ? saved : saved.messages;
        store.checkpoint(a.project_id);
        store.run('DELETE FROM messages WHERE project_id=?', a.project_id);
        const ids = new Map<string, string>();
        for (const m of messages) ids.set(m.id, store.message(a.project_id, m.role, m.content));
        if (!Array.isArray(saved)) {
          store.run(
            'INSERT OR REPLACE INTO settings VALUES(?,?)',
            `summary:${a.project_id}`,
            saved.summary,
          );
          if (saved.manifest)
            store.run(
              'INSERT OR REPLACE INTO settings VALUES(?,?)',
              `manifest:${a.project_id}`,
              saved.manifest,
            );
          else store.run('DELETE FROM settings WHERE key=?', `manifest:${a.project_id}`);
          for (const item of saved.checklists ?? []) {
            const message = ids.get(item.message_id);
            if (message)
              store.run(
                'INSERT INTO checklists VALUES(?,?,?,?,?)',
                a.project_id,
                message,
                item.block_key,
                item.item_index,
                item.checked,
              );
          }
        }
      } else if (a.kind === 'import') {
        const h = handoffSchema.parse(args.handoff);
        store.checkpoint(a.project_id);
        for (const m of h.messages) store.message(a.project_id, m.role, m.content);
        store.run(
          'INSERT OR REPLACE INTO settings VALUES(?,?)',
          `summary:${a.project_id}`,
          h.summary,
        );
        if (h.manifest)
          store.run(
            'INSERT OR REPLACE INTO settings VALUES(?,?)',
            `manifest:${a.project_id}`,
            JSON.stringify(h.manifest),
          );
      } else throw new Error('Unknown approval action');
    }
    store.run(
      'UPDATE approvals SET status=? WHERE id=?',
      decision === 'approve' ? 'approved' : 'denied',
      id,
    );
    store.event(a.project_id, null, 'approval.resolved', { id, decision, kind: a.kind });
    return a.project_id as string;
  });
}
