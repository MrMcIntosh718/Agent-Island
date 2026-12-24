import { randomUUID } from 'node:crypto';
import { access, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const PORTRAIT_AGENTS = [
  { id: 'mira', name: 'Mira', outfit: 'blue jacket with a pale blue rim highlight' },
  { id: 'pip', name: 'Pip', outfit: 'rose-pink jacket with a soft coral rim highlight' },
  { id: 'sol', name: 'Sol', outfit: 'sea-green jacket with a mint rim highlight' },
  { id: 'nova', name: 'Nova', outfit: 'lavender jacket with a violet rim highlight' },
] as const;

export const MIN_PORTRAIT_VRAM_BYTES = 6 * 1024 ** 3;
const MAX_WORKFLOW_BYTES = 2 * 1024 ** 2;
const MAX_IMAGE_BYTES = 20 * 1024 ** 2;
const AGENT_ID_RE = /^[a-z][a-z0-9_-]{0,39}$/;
const EXTENSIONS = ['png', 'webp', 'jpg', 'jpeg'] as const;

function comfyBaseUrl() {
  const configured = process.env.COMFYUI_BASE_URL ?? 'http://127.0.0.1:8188';
  const url = new URL(configured);
  if (
    url.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) throw new Error('COMFYUI_BASE_URL must be a plain loopback HTTP origin');
  return url.origin;
}

function deviceIndex() {
  const value = Number(process.env.COMFYUI_DEVICE_INDEX ?? '0');
  if (!Number.isInteger(value) || value < 0 || value > 32) throw new Error('Invalid COMFYUI_DEVICE_INDEX');
  return value;
}

export async function probeComfyUiVram() {
  try {
    const response = await fetch(`${comfyBaseUrl()}/system_stats`, {
      signal: AbortSignal.timeout(1500),
      redirect: 'error',
    });
    if (!response.ok) throw new Error(`ComfyUI stats HTTP ${response.status}`);
    const value = await response.json() as { devices?: Array<Record<string, unknown>> };
    const device = value.devices?.[deviceIndex()];
    const freeBytes = device?.vram_free;
    const totalBytes = device?.vram_total;
    if (
      typeof freeBytes !== 'number' || !Number.isFinite(freeBytes) || freeBytes < 0 ||
      typeof totalBytes !== 'number' || !Number.isFinite(totalBytes) || totalBytes <= 0
    ) throw new Error('ComfyUI did not report exact VRAM capacity for the selected device');
    return { available: true, freeBytes, totalBytes, source: 'ComfyUI /system_stats' };
  } catch (error) {
    return {
      available: false,
      freeBytes: null,
      totalBytes: null,
      source: 'ComfyUI /system_stats',
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

function agentPrompt(agent: (typeof PORTRAIT_AGENTS)[number]) {
  return `Photorealistic close-up portrait of the existing Agent Island character ${agent.name}. Preserve the character's youthful face, dark short hair, eye line, friendly expression, and ${agent.outfit}. Match the sprite identity and outfit silhouette, natural soft directional light, gentle shallow depth of field, 85mm portrait lens, no text, no border.`;
}

function replaceWorkflowValues(value: unknown, replacements: Record<string, string>): unknown {
  if (typeof value === 'string') {
    return Object.entries(replacements).reduce((text, [key, replacement]) => text.replaceAll(key, replacement), value);
  }
  if (Array.isArray(value)) return value.map((item) => replaceWorkflowValues(item, replacements));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, replaceWorkflowValues(item, replacements)]),
    );
  }
  return value;
}

function imageType(bytes: Buffer) {
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')
    return { extension: 'webp', contentType: 'image/webp' };
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
    return { extension: 'png', contentType: 'image/png' };
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return { extension: 'jpg', contentType: 'image/jpeg' };
  throw new Error('ComfyUI returned an unsupported image format');
}

async function boundedResponseBody(response: Response, maxBytes: number) {
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes)
    throw new Error('ComfyUI image exceeds the 20 MiB limit');
  if (!response.body) throw new Error('ComfyUI returned an empty image response');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error('ComfyUI image exceeds the 20 MiB limit');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

export class PortraitJobManager {
  private job:
    | { id: string; status: 'queued' | 'running' | 'complete' | 'failed'; completed: number; total: number; error: string; startedAt: string; finishedAt?: string }
    | null = null;
  constructor(private readonly directory: string) {}

  private async workflowFor(agent: (typeof PORTRAIT_AGENTS)[number]) {
    const workflowPath = process.env.COMFYUI_WORKFLOW_PATH;
    if (!workflowPath || !path.isAbsolute(workflowPath)) {
      throw new Error('Set COMFYUI_WORKFLOW_PATH to an API-format ComfyUI workflow containing __PROMPT__ and __SEED__ placeholders');
    }
    const info = await stat(workflowPath);
    if (info.size > MAX_WORKFLOW_BYTES) throw new Error('ComfyUI workflow exceeds the 2 MiB limit');
    const workflowText = await readFile(workflowPath, 'utf8');
    if (!workflowText.includes('__PROMPT__') || !workflowText.includes('__SEED__'))
      throw new Error('ComfyUI workflow must contain __PROMPT__ and __SEED__ placeholders');
    const workflow = JSON.parse(workflowText) as unknown;
    if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow))
      throw new Error('ComfyUI workflow must be an API-format JSON object');
    const replaced = replaceWorkflowValues(workflow, {
      __AGENT_ID__: agent.id,
      __PROMPT__: agentPrompt(agent),
      __SEED__: String(Math.floor(Math.random() * 2 ** 31)),
    });
    return replaced as Record<string, unknown>;
  }

  private async generateOne(agent: (typeof PORTRAIT_AGENTS)[number]) {
    if (!AGENT_ID_RE.test(agent.id)) throw new Error('Unsafe agent ID');
    const base = comfyBaseUrl();
    const prompt = await this.workflowFor(agent);
    const submitted = await fetch(`${base}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, client_id: randomUUID() }),
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    });
    if (!submitted.ok) throw new Error(`ComfyUI prompt rejected with HTTP ${submitted.status}`);
    const submission = await submitted.json() as { prompt_id?: string; error?: unknown };
    if (typeof submission.prompt_id !== 'string' || !/^[a-f0-9-]{16,80}$/i.test(submission.prompt_id))
      throw new Error('ComfyUI did not return a valid prompt ID');

    const deadline = Date.now() + 240000;
    let image: { filename: string; subfolder?: string; type?: string } | undefined;
    while (Date.now() < deadline) {
      const historyResponse = await fetch(`${base}/history/${encodeURIComponent(submission.prompt_id)}`, {
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      });
      if (!historyResponse.ok) throw new Error(`ComfyUI history HTTP ${historyResponse.status}`);
      const history = await historyResponse.json() as Record<string, {
        outputs?: Record<string, { images?: Array<{ filename?: string; subfolder?: string; type?: string }> }>;
        status?: { status_str?: string };
      }>;
      const run = history[submission.prompt_id];
      if (run?.status?.status_str === 'error') throw new Error('ComfyUI image generation failed');
      image = Object.values(run?.outputs ?? {}).flatMap((output) => output.images ?? [])
        .find((candidate): candidate is { filename: string; subfolder?: string; type?: string } =>
          typeof candidate.filename === 'string' &&
          /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,180}$/.test(candidate.filename),
        );
      if (image) break;
      await new Promise((resolve) => setTimeout(resolve, 750));
    }
    if (!image) throw new Error('ComfyUI portrait timed out waiting for an output image');
    const params = new URLSearchParams({
      filename: image.filename,
      subfolder: image.subfolder ?? '',
      type: image.type ?? 'output',
    });
    const imageResponse = await fetch(`${base}/view?${params}`, {
      signal: AbortSignal.timeout(20000),
      redirect: 'error',
    });
    if (!imageResponse.ok) throw new Error(`ComfyUI image download HTTP ${imageResponse.status}`);
    const bytes = await boundedResponseBody(imageResponse, MAX_IMAGE_BYTES);
    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new Error('ComfyUI image size is outside the allowed limit');
    const type = imageType(bytes);
    await mkdir(this.directory, { recursive: true });
    const finalPath = path.join(this.directory, `${agent.id}.${type.extension}`);
    const temporaryPath = `${finalPath}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporaryPath, bytes, { flag: 'wx', mode: 0o600 });
      await rename(temporaryPath, finalPath);
    } finally {
      await rm(temporaryPath, { force: true });
    }
  }

  async list() {
    let files: string[] = [];
    try {
      files = await readdir(this.directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    const available = PORTRAIT_AGENTS.map((agent) => ({
      ...agent,
      available: EXTENSIONS.some((extension) => files.includes(`${agent.id}.${extension}`)),
    }));
    return {
      agents: available,
      missing: available.filter((agent) => !agent.available).map((agent) => agent.id),
      job: this.job,
      minFreeVramBytes: MIN_PORTRAIT_VRAM_BYTES,
      workflowConfigured: Boolean(process.env.COMFYUI_WORKFLOW_PATH),
    };
  }

  async portraitPath(agentId: string) {
    if (!AGENT_ID_RE.test(agentId) || !PORTRAIT_AGENTS.some((agent) => agent.id === agentId)) return null;
    for (const extension of EXTENSIONS) {
      const file = path.join(this.directory, `${agentId}.${extension}`);
      try {
        await access(file);
        return { file, contentType: extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg' };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw error;
      }
    }
    return null;
  }

  start(options: {
    freeVramBytes: number | null;
    idle: boolean;
    runHeavy: <T>(job: () => Promise<T>) => Promise<T>;
    isIdle: () => boolean;
    probeVram: () => Promise<number | null>;
  }) {
    if (this.job && (this.job.status === 'queued' || this.job.status === 'running'))
      throw new Error('A portrait generation job is already running');
    if (!options.idle || !options.isIdle()) throw new Error('Portrait generation is available only while the GPU is idle');
    if (options.freeVramBytes === null || options.freeVramBytes < MIN_PORTRAIT_VRAM_BYTES)
      throw new Error('At least 6 GiB of measured free VRAM is required; the job was not started');
    const id = randomUUID();
    const now = new Date().toISOString();
    this.job = { id, status: 'queued', completed: 0, total: 0, error: '', startedAt: now };
    void options.runHeavy(async () => {
      if (!options.isIdle()) throw new Error('GPU became busy before portrait generation started');
      const currentFreeVram=await options.probeVram();
      if(currentFreeVram===null || currentFreeVram<MIN_PORTRAIT_VRAM_BYTES)
        throw new Error('At least 6 GiB of measured free VRAM is required; the job was not started');
      this.job = { ...this.job!, status: 'running', total: (await this.list()).missing.length };
      for (const agent of PORTRAIT_AGENTS) {
        if (!(await this.list()).missing.includes(agent.id)) continue;
        if (!AGENT_ID_RE.test(agent.id)) throw new Error('Unsafe agent ID');
        await this.generateOne(agent);
        this.job = { ...this.job!, completed: this.job!.completed + 1 };
      }
    }).then(() => {
      if (this.job?.id === id) this.job = { ...this.job, status: 'complete', finishedAt: new Date().toISOString() };
    }).catch((error: unknown) => {
      if (this.job?.id === id) this.job = {
        ...this.job,
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
        finishedAt: new Date().toISOString(),
      };
    });
    return this.job;
  }
}
