import { afterEach, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.ts';

let appContext: ReturnType<typeof createApp> | undefined;
let directory = '';
afterEach(async () => {
  if (appContext) await appContext.app.close();
  appContext = undefined;
  vi.unstubAllGlobals();
  if (directory) rmSync(directory, { recursive: true, force: true });
});

it('logs dry runs, validates strict effects, and undoes applied effects newest-first', async () => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'genie-api-'));
  appContext = createApp({ directory, port: 4317, token: 'w'.repeat(64) });
  let modelRaw = JSON.stringify({
    ok: true, code: 'ok', say: '', effect: { type: 'weather', weather: 'rain' },
  });
  const fetchMock = vi.fn(async (url: string | URL | Request) => {
    const address = String(url);
    if (address === 'http://localhost:1234/api/v0/models')
      return Response.json({ data: [{ id: 'fixture', state: 'loaded', loaded_context_length: 8192 }] });
    if (address === 'http://localhost:1235/api/v0/models')
      return Response.json({ data: [{ id: 'fixture', state: 'loaded', loaded_context_length: 8192 }] });
    if (address === 'http://localhost:1235/v1/chat/completions') {
      return new Response(
        `data: ${JSON.stringify({ choices: [{ delta: { content: modelRaw } }] })}\n\ndata: [DONE]\n\n`,
      );
    }
    throw new Error(`Unexpected request: ${address}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  const request = (url: string, payload?: unknown) => appContext!.app.inject({
    url,
    method: payload === undefined ? 'GET' : 'POST',
    headers: {
      host: '127.0.0.1:4317',
      authorization: `Bearer ${appContext!.token}`,
      'content-type': 'application/json',
    },
    payload: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const common = { agentId: 'mira', agentName: 'Mira', wishesRemaining: 3 };

  const blocked = (await request('/api/genie/validate', {
    ...common, wish: 'I wish for extra wishes', dryRun: true,
  })).json();
  expect(blocked.mode).toBe('regex');
  expect(blocked.parsed.code).toBe('extra');
  expect(fetchMock).not.toHaveBeenCalled();

  const dryRun = (await request('/api/genie/validate', {
    ...common, wish: 'Make it rain', dryRun: true,
  })).json();
  expect(dryRun.raw).toContain('"weather":"rain"');
  expect(dryRun.parsed.effect).toEqual({ type: 'weather', weather: 'rain' });
  expect(dryRun.dryRun).toBe(true);

  const before = {
    aura: false, weather: 'clear', timeShifted: false, speedMultiplier: 1, props: [],
  };
  const first = (await request('/api/genie/validate', {
    ...common, wish: 'Glow around me', dryRun: false,
  })).json();
  await request(`/api/genie/wishes/${first.wishId}/applied`, { beforeState: before });
  const second = (await request('/api/genie/validate', {
    ...common, wish: 'Bring the rain', dryRun: false,
  })).json();
  const secondBefore = { ...before, weather: 'rain' };
  await request(`/api/genie/wishes/${second.wishId}/applied`, { beforeState: secondBefore });

  expect((await request('/api/genie/undo', {})).json()).toMatchObject({
    wishId: second.wishId,
    beforeState: secondBefore,
  });
  expect((await request('/api/genie/undo', {})).json()).toMatchObject({
    wishId: first.wishId,
    beforeState: before,
  });
  expect((await request('/api/genie/wishes')).json().wishes).toHaveLength(4);
});

it('rejects invalid model JSON without marking the wish as granted', async () => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'genie-invalid-'));
  appContext = createApp({ directory, port: 4317, token: 'x'.repeat(64) });
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL | Request) => {
    const address = String(url);
    if (address.endsWith('/api/v0/models'))
      return Response.json({ data: [{ id: 'fixture', state: 'loaded', loaded_context_length: 8192 }] });
    if (address.endsWith('/v1/chat/completions'))
      return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: '{bad json' } }] })}\n\ndata: [DONE]\n\n`);
    throw new Error(`Unexpected request: ${address}`);
  }));
  const response = await appContext.app.inject({
    url: '/api/genie/validate',
    method: 'POST',
    headers: {
      host: '127.0.0.1:4317',
      authorization: `Bearer ${appContext.token}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify({
      agentId: 'mira', agentName: 'Mira', wishesRemaining: 3, wish: 'A valid ordinary wish',
      dryRun: false,
    }),
  });
  expect(response.json().parsed).toBeNull();
  expect(response.json().error).toContain('not valid JSON');
  const row = appContext.store.get('SELECT verdict,applied FROM genie_wishes WHERE id=?', response.json().wishId);
  expect(row).toMatchObject({ verdict: 'rejected', applied: 0 });
});

it('does not start portrait generation when measured VRAM is unavailable', async () => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'genie-portraits-gate-'));
  appContext = createApp({ directory, port: 4317, token: 'p'.repeat(64) });
  vi.stubGlobal('fetch', vi.fn(async () => {
    throw new Error('ComfyUI is offline');
  }));
  const response = await appContext.app.inject({
    url: '/api/genie/portraits/generate',
    method: 'POST',
    headers: {
      host: '127.0.0.1:4317',
      authorization: `Bearer ${appContext.token}`,
      'content-type': 'application/json',
    },
    payload: '{}',
  });
  expect(response.statusCode).toBe(409);
  expect(response.json().error).toContain('measured free VRAM');
  expect((await appContext.app.inject({
    url: '/api/genie/portraits',
    headers: { host: '127.0.0.1:4317', authorization: `Bearer ${appContext.token}` },
  })).json().job).toBeNull();
});
