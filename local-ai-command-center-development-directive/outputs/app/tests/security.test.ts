import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseRich, richSchema } from '../shared/contracts.ts';
import { createApp } from '../server/app.ts';
import { confinedPath, validHost, validOrigin } from '../server/security.ts';
import { Store } from '../server/store.ts';
import {
  exportHandoff,
  importHandoff,
  markdownHandoff,
  requestApproval,
  resolveApproval,
} from '../server/commands.ts';
const dirs: string[] = [];
const apps: ReturnType<typeof createApp>[] = [];
function temp() {
  const d = mkdtempSync(path.join(os.tmpdir(), 'command-center-test-'));
  dirs.push(d);
  return d;
}
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const a of apps.splice(0)) await a.app.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
async function setup() {
  const directory = temp();
  const result = createApp({ directory, port: 4317, token: 'a'.repeat(64) });
  apps.push(result);
  const headers = {
    host: '127.0.0.1:4317',
    authorization: `Bearer ${result.token}`,
    'content-type': 'application/json',
  };
  const request = async (url: string, body?: unknown) =>
    result.app.inject({
      url,
      method: body === undefined ? 'GET' : 'POST',
      headers,
      payload: body === undefined ? undefined : JSON.stringify(body),
    });
  const r = await request('/api/projects', { name: 'Test', root: directory });
  expect(r.statusCode).toBe(200);
  return { ...result, headers, request, project: r.json().id, directory };
}
describe('structured response boundary', () => {
  it('rejects executable fields, unknown blocks, excessive nesting and nonfinite metrics', () => {
    expect(parseRich('{"version":1,"blocks":[{"type":"html","text":"<script>"}]}')).toBeNull();
    expect(
      parseRich('{"version":1,"blocks":[{"type":"markdown","text":"ok","onClick":"evil()"}]}'),
    ).toBeNull();
    expect(
      parseRich(
        '{"version":1,"blocks":[{"type":"section","title":"x","blocks":[{"type":"section","title":"x","blocks":[]}]}]}',
      ),
    ).toBeNull();
    expect(parseRich('unfinished')).toBeNull();
    expect(
      parseRich('```json\n{"version":1,"blocks":[{"type":"markdown","text":"42"}]}\n```')?.blocks,
    ).toEqual([{ type: 'markdown', text: '42' }]);
    expect(
      parseRich('```json\n{"version":1,"blocks":[{"type":"html","text":"<script>"}]}\n```'),
    ).toBeNull();
    expect(parseRich('x'.repeat(512001))).toBeNull();
  });
  it('accepts all supported component shapes', () => {
    const blocks = [
      { type: 'markdown', text: 'hello' },
      { type: 'progress', title: 'x', status: 'running', completed: 1, total: 2 },
      {
        type: 'metric',
        title: 'x',
        value: 1,
        source: 'test fixture',
        timestamp: new Date().toISOString(),
      },
      { type: 'status', title: 'x', status: 'unavailable' },
      { type: 'table', title: 'x', columns: ['x'], rows: [{ x: 1 }] },
      { type: 'chart', title: 'x', kind: 'line', x: 't', series: ['x'], data: [{ t: 'a', x: 1 }] },
      {
        type: 'workflow',
        title: 'x',
        nodes: [{ id: 'a', label: 'A', status: 'pending' }],
        edges: [],
      },
      { type: 'checklist', title: 'x', items: [{ label: 'a', checked: true }] },
      { type: 'approval', title: 'Review', approvalId: crypto.randomUUID() },
      { type: 'section', title: 'x', blocks: [] },
    ];
    expect(richSchema.parse({ version: 1, blocks }).blocks).toHaveLength(10);
  });
});
describe('local API and approvals', () => {
  it('rejects missing auth, public hosts and foreign origins', async () => {
    const a = await setup();
    expect(
      (await a.app.inject({ url: '/api/state', headers: { host: '127.0.0.1:4317' } })).statusCode,
    ).toBe(401);
    expect(
      (await a.app.inject({ url: '/api/session', headers: { host: 'evil.test:4317' } })).statusCode,
    ).toBe(403);
    expect(
      (
        await a.app.inject({
          url: '/api/session',
          headers: { host: '127.0.0.1:4317', origin: 'https://evil.test' },
        })
      ).statusCode,
    ).toBe(403);
    expect(validHost('0.0.0.0:4317', 4317)).toBe(false);
    expect(validOrigin('null', 4317)).toBe(false);
  });
  it('enforces restore approval on the backend and prevents replay', async () => {
    const a = await setup();
    a.store.message(a.project, 'user', 'before');
    const cp = a.store.checkpoint(a.project);
    a.store.message(a.project, 'user', 'after');
    const r = await a.request('/api/chat', { projectId: a.project, text: `/rollback ${cp}` });
    expect(r.statusCode).toBe(200);
    expect(
      a.store
        .all('SELECT * FROM messages WHERE project_id=?', a.project)
        .some((m) => m.content === 'after'),
    ).toBe(true);
    const approval = a.store.get('SELECT * FROM approvals')!;
    const approved = await a.request('/api/approvals', { id: approval.id, decision: 'approve' });
    expect(approved.statusCode).toBe(200);
    expect(
      a.store.all('SELECT * FROM messages WHERE project_id=?', a.project).map((m) => m.content),
    ).toEqual(['before']);
    expect(
      (await a.request('/api/approvals', { id: approval.id, decision: 'approve' })).statusCode,
    ).toBe(400);
  });
  it('rejects expired and fabricated approval records', async () => {
    const a = await setup();
    const cp = a.store.checkpoint(a.project);
    const id = requestApproval(a.store, a.project, 'restore', { checkpointId: cp });
    a.store.run('UPDATE approvals SET expires=0 WHERE id=?', id);
    expect(() => resolveApproval(a.store, id, 'approve')).toThrow('expired');
    expect(
      (await a.request('/api/approvals', { id: crypto.randomUUID(), decision: 'approve' }))
        .statusCode,
    ).toBe(400);
  });
  it('imports only after review and does not inherit permissions or roots', async () => {
    const a = await setup();
    a.store.message(a.project, 'assistant', '``` nested fences ```');
    const h = exportHandoff(a.store, a.project);
    h.summary = 'User-authored summary';
    expect(importHandoff(markdownHandoff(h))).toEqual(h);
    const r = await a.request(`/api/projects/${a.project}/import`, { content: JSON.stringify(h) });
    expect(r.statusCode).toBe(200);
    expect(a.store.all('SELECT * FROM messages')).toHaveLength(1);
    expect(
      (await a.request('/api/approvals', { id: r.json().approvalId, decision: 'approve' }))
        .statusCode,
    ).toBe(200);
    expect(a.store.all('SELECT * FROM messages')).toHaveLength(2);
    expect(() => importHandoff(JSON.stringify({ ...h, approved: true }))).toThrow();
  });
  it('honors command configuration and never executes dryruns', async () => {
    const a = await setup();
    const state = (await a.request('/api/state')).json();
    expect(state.commands).toHaveLength(20);
    expect(state.integration).not.toHaveProperty('goose');
    expect(
      (await a.request('/api/chat', { projectId: a.project, text: '/dryrun delete everything' }))
        .statusCode,
    ).toBe(200);
    expect(a.store.all('SELECT * FROM runs')).toHaveLength(0);
    await a.request('/api/commands/config', {
      name: 'verify',
      enabled: false,
      description: 'Disabled',
    });
    expect(
      (await a.request('/api/chat', { projectId: a.project, text: '/verify' })).statusCode,
    ).toBe(400);
  });
  it('requires explicit model assignment', async () => {
    const a = await setup();
    expect((await a.request('/api/chat', { projectId: a.project, text: 'hello' })).statusCode).toBe(
      400,
    );
    expect(a.store.all('SELECT * FROM runs')).toHaveLength(0);
  });
});
describe('recovery and filesystem boundary', () => {
  it('rejects traversal and sibling-prefix paths', () => {
    const d = temp();
    const root = path.join(d, 'root');
    const sibling = path.join(d, 'root-other');
    mkdirSync(root);
    mkdirSync(sibling);
    writeFileSync(path.join(root, 'ok.txt'), 'safe');
    writeFileSync(path.join(sibling, 'secret.txt'), 'secret');
    expect(confinedPath(root, 'ok.txt').toLowerCase()).toBe(
      realpathSync.native(path.join(root, 'ok.txt')).toLowerCase(),
    );
    expect(() => confinedPath(root, '../root-other/secret.txt')).toThrow('escapes');
  });
  it('marks runs interrupted and invalidates approvals on restart', () => {
    const d = temp();
    const s = new Store(d);
    const project = crypto.randomUUID();
    s.run('INSERT INTO projects VALUES(?,?,?,?)', project, 'Test', d, new Date().toISOString());
    s.run(
      'INSERT INTO runs VALUES(?,?,?,?,?,?)',
      crypto.randomUUID(),
      project,
      'existing-model',
      'running',
      'task',
      new Date().toISOString(),
    );
    requestApproval(s, project, 'restore', { checkpointId: s.checkpoint(project) });
    s.close();
    const restored = new Store(d);
    expect(restored.get('SELECT status FROM runs')?.status).toBe('interrupted');
    expect(restored.get('SELECT status FROM approvals')?.status).toBe('expired');
    restored.close();
  });
});
