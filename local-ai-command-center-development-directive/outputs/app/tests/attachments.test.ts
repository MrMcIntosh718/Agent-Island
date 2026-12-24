import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.ts';
import { prepareBatch } from '../server/attachments.ts';
import { emptyManifest, handoffSchema } from '../shared/contracts.ts';
import { exportHandoff, requestApproval, resolveApproval } from '../server/commands.ts';
const apps: ReturnType<typeof createApp>[] = [];
const directories: string[] = [];
function fixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'command-center-attachments-'));
  directories.push(root);
  mkdirSync(path.join(root, 'notes'));
  writeFileSync(path.join(root, 'notes', 'one.txt'), 'ORIGINAL SNAPSHOT CONTENT');
  writeFileSync(path.join(root, 'notes', 'two.md'), '# Project fact');
  writeFileSync(path.join(root, 'notes', '.env'), 'PRIVATE_FIXTURE');
  return root;
}
async function setup() {
  const root = fixture(),
    context = createApp({
      directory: path.join(root, '.state'),
      port: 4317,
      token: 'e'.repeat(64),
    });
  apps.push(context);
  const headers = {
    host: '127.0.0.1:4317',
    authorization: `Bearer ${context.token}`,
    'content-type': 'application/json',
  };
  const request = (url: string, body?: unknown) =>
    context.app.inject({
      url,
      method: body === undefined ? 'GET' : 'POST',
      headers,
      payload: body === undefined ? undefined : JSON.stringify(body),
    });
  const project = (await request('/api/projects', { name: 'Attachment fixture', root })).json().id;
  return { ...context, root, request, project };
}
afterEach(async () => {
  for (const app of apps.splice(0)) await app.app.close();
  vi.unstubAllGlobals();
  for (const d of directories.splice(0)) {
    const resolved = path.resolve(d);
    if (
      !resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) ||
      !path.basename(resolved).startsWith('command-center-attachments-')
    )
      throw new Error('Unsafe cleanup target');
    rmSync(resolved, { recursive: true, force: true });
  }
});
describe('reviewed file snapshots', () => {
  it('expands folders, deduplicates paths and excludes hidden files', async () => {
    const root = fixture();
    const batch = await prepareBatch(root, crypto.randomUUID(), [
      { kind: 'file', path: 'notes/one.txt' },
      { kind: 'folder', path: 'notes' },
    ]);
    expect(batch.files.map((f) => f.path).sort()).toEqual(['notes/one.txt', 'notes/two.md']);
    expect(batch.status).toBe('staged');
    expect(batch.files[0].content).toContain('ORIGINAL');
    expect(batch.digest).toMatch(/^[a-f0-9]{64}$/);
  });
  it('bounds file and total content with explicit partial/omission reporting', async () => {
    const root = fixture();
    for (let i = 0; i < 3; i++)
      writeFileSync(path.join(root, 'notes', `large${i}.txt`), 'é'.repeat(40000));
    const batch = await prepareBatch(root, crypto.randomUUID(), [
      { kind: 'folder', path: 'notes' },
    ]);
    expect(batch.totalBytes).toBeLessThanOrEqual(65536);
    expect(batch.files.every((f) => f.bytes <= 32768)).toBe(true);
    expect(batch.files.some((f) => f.truncated)).toBe(true);
    expect(batch.omissions.length).toBeGreaterThan(0);
    expect(batch.files.every((f) => !f.content.includes('\ufffd'))).toBe(true);
  });
  it('requires exact preview confirmation in the backend before any model request', async () => {
    const a = await setup();
    const network = vi.fn(async () => {
      throw new Error('Unexpected model request');
    });
    vi.stubGlobal('fetch', network);
    const batch = (
      await a.request(`/api/projects/${a.project}/attachments`, {
        selections: [{ path: 'notes/one.txt', kind: 'file' }],
      })
    ).json();
    const denied = await a.request('/api/chat', {
      projectId: a.project,
      text: 'Read it',
      model: 'fixture-model',
      attachmentId: batch.id,
      attachmentDigest: batch.digest,
    });
    expect(denied.statusCode).toBe(400);
    expect(denied.json().error).toContain('Review');
    expect(network).not.toHaveBeenCalled();
    expect(
      (
        await a.request(`/api/projects/${a.project}/attachments/${batch.id}/review`, {
          digest: '0'.repeat(64),
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await a.request(`/api/projects/${a.project}/attachments/${batch.id}/review`, {
          digest: batch.digest,
        })
      ).statusCode,
    ).toBe(200);
  });
  it('sends the reviewed snapshot, not changed disk content, and consumes it once', async () => {
    const a = await setup();
    const batch = (
      await a.request(`/api/projects/${a.project}/attachments`, {
        selections: [{ path: 'notes/one.txt', kind: 'file' }],
      })
    ).json();
    await a.request(`/api/projects/${a.project}/attachments/${batch.id}/review`, {
      digest: batch.digest,
    });
    writeFileSync(path.join(a.root, 'notes', 'one.txt'), 'CHANGED AFTER PREVIEW');
    const requests: any[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init) => {
        if (String(url).endsWith('/api/v0/models'))
          return Response.json({
            data: [{ id: 'fixture-model', state: 'loaded', loaded_context_length: 16384 }],
          });
        requests.push(JSON.parse(init.body));
        return new Response(
          'data: {"choices":[{"delta":{"content":"Fixture answer"}}]}\n\ndata: [DONE]\n\n',
        );
      }),
    );
    const input = {
      projectId: a.project,
      text: 'Read the selected file',
      model: 'fixture-model',
      attachmentId: batch.id,
      attachmentDigest: batch.digest,
    };
    expect((await a.request('/api/chat', input)).statusCode).toBe(200);
    await vi.waitFor(() =>
      expect(a.store.get("SELECT COUNT(*) AS n FROM runs WHERE status='complete'")?.n).toBe(1),
    );
    expect(requests).toHaveLength(1);
    expect(requests[0].messages.at(-1).content).toContain('ORIGINAL SNAPSHOT CONTENT');
    expect(requests[0].messages.at(-1).content).not.toContain('CHANGED AFTER PREVIEW');
    expect((await a.request('/api/chat', input)).statusCode).toBe(400);
    expect(requests).toHaveLength(1);
  });
  it('rejects tampered snapshots, cross-project IDs and traversal selections', async () => {
    const a = await setup();
    const bad = await a.request(`/api/projects/${a.project}/attachments`, {
      selections: [{ path: '../outside.txt', kind: 'file' }],
    });
    expect(bad.statusCode).toBe(400);
    const batch = (
      await a.request(`/api/projects/${a.project}/attachments`, {
        selections: [{ path: 'notes/one.txt', kind: 'file' }],
      })
    ).json();
    const other = (await a.request('/api/projects', { name: 'Other fixture', root: a.root })).json()
      .id;
    expect(
      (
        await a.request(`/api/projects/${other}/attachments/${batch.id}/review`, {
          digest: batch.digest,
        })
      ).statusCode,
    ).toBe(400);
    const payload = JSON.parse(
      a.store.get('SELECT payload FROM attachment_batches WHERE id=?', batch.id)!.payload,
    );
    payload.files[0].content = 'tampered';
    a.store.run(
      'UPDATE attachment_batches SET payload=? WHERE id=?',
      JSON.stringify(payload),
      batch.id,
    );
    expect(
      (
        await a.request(`/api/projects/${a.project}/attachments/${batch.id}/review`, {
          digest: batch.digest,
        })
      ).statusCode,
    ).toBe(400);
  });
  it('persists reviewed drafts, supersedes previous selections and discards without resurrection', async () => {
    const a = await setup();
    let newest: any;
    for (const path of ['notes/one.txt', 'notes/two.md']) {
      newest = (
        await a.request(`/api/projects/${a.project}/attachments`, {
          selections: [{ path, kind: 'file' }],
        })
      ).json();
      await a.request(`/api/projects/${a.project}/attachments/${newest.id}/review`, {
        digest: newest.digest,
      });
    }
    expect(
      (await a.request(`/api/projects/${a.project}/attachments/current`)).json().batch.id,
    ).toBe(newest.id);
    await a.request(`/api/projects/${a.project}/attachments/${newest.id}/discard`, {});
    expect(
      (await a.request(`/api/projects/${a.project}/attachments/current`)).json().batch,
    ).toBeNull();
  });
});
describe('persistent project knowledge dashboard', () => {
  it('displays current objectives, immutable locks and knowledge through both commands', async () => {
    const a = await setup(),
      manifest = emptyManifest();
    manifest.objectives = ['Review architecture'];
    manifest.constraints = ['Keep changes reversible'];
    manifest.projectKnowledge = ['The local server uses port 4317'];
    await a.request(`/api/projects/${a.project}/manifest`, manifest);
    for (const text of ['/context', '/dashboard context']) {
      const response = await a.request('/api/chat', { projectId: a.project, text });
      expect(response.statusCode).toBe(200);
      expect(response.json().view).toBe('context');
    }
    const context = (await a.request(`/api/projects/${a.project}/context`)).json();
    expect(context.objectives).toEqual(manifest.objectives);
    expect(context.constraints).toContain('Goose execution and Phase 5 are locked.');
    expect(context.knowledge).toEqual(manifest.projectKnowledge);
    expect(context.executionLocked).toBe(true);
  });
  it('preserves knowledge/constraints in checkpoints and handoffs', async () => {
    const a = await setup(),
      manifest = emptyManifest();
    manifest.constraints = ['Read only'];
    manifest.projectKnowledge = ['Useful fixture fact'];
    await a.request(`/api/projects/${a.project}/manifest`, manifest);
    const checkpoint = a.store.checkpoint(a.project);
    await a.request(`/api/projects/${a.project}/manifest`, emptyManifest());
    const approval = requestApproval(a.store, a.project, 'restore', { checkpointId: checkpoint });
    resolveApproval(a.store, approval, 'approve');
    expect((await a.request(`/api/projects/${a.project}/context`)).json().knowledge).toEqual([
      'Useful fixture fact',
    ]);
    expect(handoffSchema.parse(exportHandoff(a.store, a.project)).manifest?.constraints).toEqual([
      'Read only',
    ]);
    expect((await a.request('/api/integrations/goose/run', {})).statusCode).toBe(403);
  });
});
