import { afterEach, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createApp } from '../server/app.ts';
let context: ReturnType<typeof createApp> | undefined;
let directory = '';
afterEach(async () => {
  if (context) await context.app.close();
  context = undefined;
  vi.unstubAllGlobals();
  if (directory) rmSync(directory, { recursive: true, force: true });
});
it('serializes real adapter requests, excludes future prompts, and records execution events', async () => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'command-center-queue-'));
  context = createApp({ directory, port: 4317, token: 'b'.repeat(64) });
  const { app, store, token } = context;
  const headers = {
    host: '127.0.0.1:4317',
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  };
  const project = (
    await app.inject({
      url: '/api/projects',
      method: 'POST',
      headers,
      payload: { name: 'Queue test', root: directory },
    })
  ).json().id;
  let running = 0;
  let max = 0;
  const prompts: any[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url, init) => {
      if (String(_url).includes('/api/v0/models'))
        return Response.json({
          data: [{ id: 'unchanged-model', state: 'loaded', loaded_context_length: 16384 }],
        });
      const body = JSON.parse(init.body);
      prompts.push(body);
      running++;
      max = Math.max(max, running);
      return new Response(
        new ReadableStream({
          start(c) {
            setTimeout(() => {
              c.enqueue(
                new TextEncoder().encode(
                  `data: ${JSON.stringify({ choices: [{ delta: { content: `reply-${prompts.length}` } }] })}\n\ndata: [DONE]\n\n`,
                ),
              );
              running--;
              c.close();
            }, 25);
          },
        }),
      );
    }),
  );
  for (const text of ['first task', 'second task']) {
    const response = await app.inject({
      url: '/api/chat',
      method: 'POST',
      headers,
      payload: { projectId: project, text, model: 'unchanged-model' },
    });
    expect(response.statusCode).toBe(200);
  }
  await vi.waitFor(() =>
    expect(store.get("SELECT COUNT(*) AS n FROM runs WHERE status='complete'")?.n).toBe(2),
  );
  expect(max).toBe(1);
  expect(prompts[0].messages.at(-1).content).toBe('first task');
  expect(prompts[0].messages.filter((m: any) => m.content === 'first task')).toHaveLength(1);
  expect(prompts[0].messages.some((m: any) => m.content === 'second task')).toBe(false);
  expect(prompts[1].messages.at(-1).content).toBe('second task');
  expect(prompts[1].messages.some((m: any) => m.content === 'reply-1')).toBe(true);
  expect(prompts.every((p) => p.model === 'unchanged-model')).toBe(true);
  expect(store.all("SELECT * FROM events WHERE type='run.completed'")).toHaveLength(2);
});
