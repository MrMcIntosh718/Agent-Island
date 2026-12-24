import { afterEach, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MIN_PORTRAIT_VRAM_BYTES, PortraitJobManager } from '../server/portraits.ts';

let directory = '';
const originalWorkflow = process.env.COMFYUI_WORKFLOW_PATH;

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalWorkflow === undefined) delete process.env.COMFYUI_WORKFLOW_PATH;
  else process.env.COMFYUI_WORKFLOW_PATH = originalWorkflow;
  if (directory) rmSync(directory, { recursive: true, force: true });
  directory = '';
});

it('requires known free VRAM and prevents concurrent portrait jobs', async () => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'portraits-'));
  const manager = new PortraitJobManager(path.join(directory, 'output'));
  const options = {
    idle: true,
    freeVramBytes: MIN_PORTRAIT_VRAM_BYTES - 1,
    runHeavy: async <T>(job: () => Promise<T>) => job(),
    isIdle: () => true,
    probeVram: async () => MIN_PORTRAIT_VRAM_BYTES,
  };
  expect(() => manager.start(options)).toThrow('At least 6 GiB');

  process.env.COMFYUI_WORKFLOW_PATH = '';
  const job = manager.start({ ...options, freeVramBytes: MIN_PORTRAIT_VRAM_BYTES });
  expect(() => manager.start({ ...options, freeVramBytes: MIN_PORTRAIT_VRAM_BYTES }))
    .toThrow('already running');
  for (let attempt = 0; attempt < 20 && (await manager.list()).job?.status !== 'failed'; attempt++)
    await new Promise((resolve) => setTimeout(resolve, 0));
  expect((await manager.list()).job).toMatchObject({ id: job.id, status: 'failed' });
  expect((await manager.list()).missing).toEqual(['mira', 'pip', 'sol', 'nova']);
  expect(await manager.portraitPath('../secret')).toBeNull();
});

it('generates only missing images and atomically stores supported output', async () => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'portraits-success-'));
  const output = path.join(directory, 'output');
  const workflow = path.join(directory, 'workflow.json');
  writeFileSync(workflow, JSON.stringify({
    '1': { inputs: { text: '__PROMPT__', seed: '__SEED__', agent: '__AGENT_ID__' } },
  }));
  process.env.COMFYUI_WORKFLOW_PATH = workflow;
  const png = Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]);
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname === '/prompt' && init?.method === 'POST')
      return Response.json({ prompt_id: '12345678-1234-1234-1234-123456789abc' });
    if (url.pathname.startsWith('/history/'))
      return Response.json({
        '12345678-1234-1234-1234-123456789abc': {
          outputs: { '1': { images: [{ filename: 'portrait.png', subfolder: '', type: 'output' }] } },
          status: { status_str: 'success' },
        },
      });
    if (url.pathname === '/view')
      return new Response(png, { headers: { 'content-type': 'image/png' } });
    throw new Error(`Unexpected request ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  const manager = new PortraitJobManager(output);
  const job = manager.start({
    idle: true,
    freeVramBytes: MIN_PORTRAIT_VRAM_BYTES,
    runHeavy: async <T>(task: () => Promise<T>) => task(),
    isIdle: () => true,
    probeVram: async () => MIN_PORTRAIT_VRAM_BYTES,
  });
  for (let attempt = 0; attempt < 100 && (await manager.list()).job?.status !== 'complete'; attempt++)
    await new Promise((resolve) => setTimeout(resolve, 0));
  expect((await manager.list()).job).toMatchObject({ id: job.id, status: 'complete', completed: 4, total: 4 });
  expect((await manager.list()).missing).toEqual([]);
  expect(readFileSync(path.join(output, 'mira.png'))).toEqual(png);
  expect(fetchMock).toHaveBeenCalledTimes(12);
});
