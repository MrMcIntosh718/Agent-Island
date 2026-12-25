import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { analyzerArtifactFingerprint, evaluateAnalyzerEvidence } from '../shared/analyzer-evidence.ts';
import { analyzerRequirements } from '../shared/evidence.ts';

const goose = path.join(
  process.env.LOCALAPPDATA ?? '',
  'Programs',
  'Goose',
  'resources',
  'bin',
  'goose.exe',
);
const modelApi = 'http://localhost:1235/api/v1/models';
const expectedPath = path.resolve(analyzerRequirements.file);
const expectedPathKey = normalizePath(expectedPath);
const timeLimitMs = 90_000;

type JsonRecord = Record<string, unknown>;
type AcpMessage = JsonRecord & { id?: number | string; method?: string; params?: JsonRecord };

function normalizePath(value: string) {
  return path.resolve(value).replaceAll('/', '\\').toLowerCase();
}

function parseInput(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function collectPathValues(value: unknown, result: string[] = []) {
  if (!value || typeof value !== 'object') return result;
  if (Array.isArray(value)) {
    for (const item of value) collectPathValues(item, result);
    return result;
  }
  for (const [key, item] of Object.entries(value as JsonRecord)) {
    if (/^(path|file|filename|filepath|target_file|target_files)$/i.test(key)) {
      if (typeof item === 'string') result.push(item);
      else if (Array.isArray(item)) result.push(...item.filter((entry) => typeof entry === 'string'));
    }
    collectPathValues(item, result);
  }
  return result;
}

function exactReadPermission(call: JsonRecord) {
  const gooseMeta = ((call._meta as JsonRecord | undefined)?.goose ?? {}) as JsonRecord;
  const nativeTool = (gooseMeta.toolCall ?? {}) as JsonRecord;
  const name = String(nativeTool.toolName ?? call.name ?? '').toLowerCase();
  const input = parseInput(call.rawInput);
  if (!/(text_editor|read_file|file_read)/.test(name)) return false;
  if (!input || typeof input !== 'object') return false;
  const action = String((input as JsonRecord).command ?? (input as JsonRecord).action ?? '').toLowerCase();
  if (!['view', 'read'].includes(action)) return false;
  const paths = collectPathValues(input);
  return paths.length === 1 && normalizePath(paths[0]) === expectedPathKey;
}

function exactAnalyzerDelegation(call: JsonRecord) {
  const gooseMeta = ((call._meta as JsonRecord | undefined)?.goose ?? {}) as JsonRecord;
  const nativeTool = (gooseMeta.toolCall ?? {}) as JsonRecord;
  const name = String(nativeTool.toolName ?? call.name ?? '').toLowerCase();
  const extension = String(nativeTool.extensionName ?? '').toLowerCase();
  const input = parseInput(call.rawInput);
  const encoded = JSON.stringify(input ?? '').toLowerCase();
  return (
    name === 'delegate' &&
    extension === 'summon' &&
    encoded.includes('analyzer') &&
    encoded.includes('developer') &&
    normalizePath(expectedPath).toLowerCase().split('\\').every((part) => encoded.includes(part)) &&
    !/coder|fast.?check|writer|afterglow|\\\.env|credential|secret/i.test(encoded)
  );
}

function allowOption(options: unknown) {
  if (!Array.isArray(options)) return undefined;
  return options.find(
    (option) =>
      option &&
      typeof option === 'object' &&
      (option as JsonRecord).kind === 'allow_once' &&
      typeof (option as JsonRecord).optionId === 'string',
  ) as JsonRecord | undefined;
}

async function verifyLoadedModel() {
  const response = await fetch(modelApi, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`LM Studio model inventory returned HTTP ${response.status}`);
  const payload = (await response.json()) as { models?: Array<JsonRecord> };
  const model = payload.models?.find((item) => item.key === analyzerRequirements.model);
  const instances = Array.isArray(model?.loaded_instances)
    ? (model.loaded_instances as Array<JsonRecord>)
    : [];
  if (instances.length !== 1) throw new Error(`Expected one loaded analyzer model instance, found ${instances.length}`);
  const instance = instances[0];
  const config = instance.config as JsonRecord | undefined;
  if (config?.context_length !== analyzerRequirements.context) {
    throw new Error(`Expected context ${analyzerRequirements.context}, found ${String(config?.context_length)}`);
  }
  if (typeof instance.id !== 'string' || !instance.id.startsWith(`${analyzerRequirements.model}:`)) {
    throw new Error(`Unexpected loaded model instance identifier ${String(instance.id)}`);
  }
  return { modelId: analyzerRequirements.model, instanceId: instance.id, loadedContext: config.context_length as number };
}

function makeRecipe(question: string, modelId: string) {
  const recipe = {
    version: '1.0.4',
    title: 'Agent Island Native Analyzer Fidelity',
    description: 'A one-run, exact-file analyzer acceptance recipe.',
    settings: { goose_provider: 'lmstudio', goose_model: modelId, temperature: 0.2, max_turns: 8 },
    extensions: [{ type: 'builtin', name: 'developer', timeout: 300, bundled: true }],
    sub_recipes: [
      {
        name: 'analyzer',
        path: 'D:/goose-recipes/subrecipes/analyzer.yaml',
        values: {
          target_files: expectedPath,
          analysis_question: question,
        },
      },
    ],
    instructions: [
      'You are running a single native analyzer acceptance test.',
      'Call exactly one subrecipe named analyzer and pass extensions: ["developer"].',
      `The only allowed filesystem target is ${expectedPath}.`,
      'Do not inspect any other path, run shell commands, write files, or invoke any other worker.',
      'Return the analyzer subrecipe response without adding or interpreting lines.',
    ].join('\n'),
  };
  return Buffer.from(JSON.stringify(recipe), 'utf8').toString('base64url');
}

class GooseAcpClient {
  private child: ChildProcessWithoutNullStreams;
  private buffer = '';
  private nextId = 1;
  private pending = new Map<number, { resolve: (value: AcpMessage) => void; reject: (error: Error) => void }>();
  private stderr = '';
  private permissionLog: Array<{
    name: string;
    kind: string;
    approved: boolean;
    developerForwarded: boolean;
  }> = [];
  private toolCalls = new Map<string, JsonRecord>();
  private toolOutputByCall = new Map<string, string>();
  private output = '';
  private unexpected = false;
  private events: string[] = [];
  private approvedDelegations = 0;

  constructor(cwd: string) {
    this.child = spawn(goose, ['acp', '--with-builtin', 'developer'], {
      cwd,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child.stdout.setEncoding('utf8');
    this.child.stderr.setEncoding('utf8');
    this.child.stdout.on('data', (chunk: string) => this.onStdout(chunk));
    this.child.stderr.on('data', (chunk: string) => {
      this.stderr = (this.stderr + chunk).slice(-4000);
    });
    this.child.on('exit', (code, signal) => {
      for (const entry of this.pending.values()) {
        entry.reject(new Error(`Goose ACP exited (code=${code}, signal=${signal})`));
      }
      this.pending.clear();
    });
  }

  private send(message: JsonRecord) {
    this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  private onStdout(chunk: string) {
    this.buffer += chunk;
    let newline: number;
    while ((newline = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (!line) continue;
      let message: AcpMessage;
      try {
        message = JSON.parse(line) as AcpMessage;
      } catch {
        this.unexpected = true;
        continue;
      }
      if (typeof message.method === 'string' && message.id !== undefined) {
        void this.onServerRequest(message);
        continue;
      }
      if (message.method === 'session/update' && message.params) this.onSessionUpdate(message.params);
      if (typeof message.id === 'number') {
        const pending = this.pending.get(message.id);
        if (pending) {
          this.pending.delete(message.id);
          pending.resolve(message);
        }
      }
    }
  }

  private onSessionUpdate(params: JsonRecord) {
    const update = params.update as JsonRecord | undefined;
    if (!update) return;
    this.events.push(String(update.sessionUpdate ?? 'unknown'));
    if (update.sessionUpdate === 'tool_call' || update.sessionUpdate === 'tool_call_update') {
      const id = String(update.toolCallId ?? '');
      if (id) this.toolCalls.set(id, { ...(this.toolCalls.get(id) ?? {}), ...update });
      const rawOutput = update.rawOutput;
      if (id && typeof rawOutput === 'string') this.toolOutputByCall.set(id, rawOutput);
      else if (id && rawOutput !== undefined && rawOutput !== null) {
        this.toolOutputByCall.set(id, JSON.stringify(rawOutput));
      }
      const content = update.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (!block || typeof block !== 'object') continue;
          const inner = (block as JsonRecord).content;
          if (inner && typeof inner === 'object' && typeof (inner as JsonRecord).text === 'string') {
            if (id) this.toolOutputByCall.set(id, String((inner as JsonRecord).text));
          }
        }
      }
    }
    if (update.sessionUpdate === 'agent_message_chunk') {
      const content = update.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block && typeof block === 'object' && typeof (block as JsonRecord).text === 'string') {
            this.output += (block as JsonRecord).text;
          }
        }
      }
    }
  }

  private async onServerRequest(message: AcpMessage) {
    const params = message.params ?? {};
    if (message.method === '_goose/unstable/session/recipe/request-params') {
      this.send({ jsonrpc: '2.0', id: message.id!, result: { values: {} } });
      return;
    }
    if (message.method !== 'session/request_permission') {
      this.unexpected = true;
      this.send({ jsonrpc: '2.0', id: message.id!, error: { code: -32601, message: 'Unsupported Goose ACP client request' } });
      return;
    }
    const partialCall = (params.toolCall ?? {}) as JsonRecord;
    const callId = String(partialCall.toolCallId ?? '');
    const call = { ...(this.toolCalls.get(callId) ?? {}), ...partialCall };
    const gooseMeta = ((call._meta as JsonRecord | undefined)?.goose ?? {}) as JsonRecord;
    const nativeTool = (gooseMeta.toolCall ?? {}) as JsonRecord;
    const name = String(nativeTool.toolName ?? call.name ?? '').toLowerCase();
    const extension = String(nativeTool.extensionName ?? '').toLowerCase();
    const delegateAllowed = exactAnalyzerDelegation(call);
    const approved =
      delegateAllowed ||
      (name === 'load' && extension === 'summon' && this.approvedDelegations === 1) ||
      exactReadPermission(call);
    if (delegateAllowed) this.approvedDelegations++;
    const option = approved ? allowOption(params.options) : undefined;
    const reject = Array.isArray(params.options)
      ? params.options.find(
          (entry) =>
            entry &&
            typeof entry === 'object' &&
            (entry as JsonRecord).kind === 'reject_once' &&
            typeof (entry as JsonRecord).optionId === 'string',
        ) as JsonRecord | undefined
      : undefined;
    this.permissionLog.push({
      name: `${extension ? `${extension}__` : ''}${name || String(call.title ?? 'unknown')}`.slice(0, 120),
      kind: String(call.kind ?? 'unknown'),
      approved: !!option,
      developerForwarded: approved && delegateAllowed,
    });
    this.events.push(`permission:${name || String(call.title ?? 'unknown')}:${approved ? 'allow' : 'deny'}`);
    this.send({
      jsonrpc: '2.0',
      id: message.id!,
      result: { outcome: option ? { outcome: 'selected', optionId: option.optionId } : reject ? { outcome: 'selected', optionId: reject.optionId } : { outcome: 'cancelled' } },
    });
  }

  request(method: string, params: JsonRecord, timeoutMs = timeLimitMs) {
    const id = this.nextId++;
    return new Promise<AcpMessage>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out after ${timeoutMs} ms`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (message) => {
          clearTimeout(timeout);
          resolve(message);
        },
        reject: (error) => {
          clearTimeout(timeout);
          reject(error);
        },
      });
      this.send({ jsonrpc: '2.0', id, method, params });
    });
  }

  get evidence() {
    return {
      output: this.output,
      permissionLog: this.permissionLog,
      toolCalls: [...this.toolCalls.values()].map((call) => ({
        name: String(call.name ?? call.title ?? 'unknown'),
        kind: String(call.kind ?? 'unknown'),
        status: String(call.status ?? 'unknown'),
      })),
      toolOutputs: [...this.toolOutputByCall.values()].filter((output) => output.includes(analyzerRequirements.literal)),
      unexpected: this.unexpected,
      stderrPresent: this.stderr.length > 0,
      events: this.events.slice(-40),
    };
  }

  stop() {
    this.child.kill();
  }
}

async function runOne(index: number, model: Awaited<ReturnType<typeof verifyLoadedModel>>) {
  const question =
    'Perform the read-only analyzer fidelity check on the supplied exact file. Return only its exact raw file contents, without headings, interpretation, or added characters.';
  const client = new GooseAcpClient(path.dirname(expectedPath));
  try {
    console.error(`run ${index}: initializing Goose ACP`);
    const initialized = await client.request('initialize', {
      protocolVersion: 1,
      clientInfo: { name: 'AgentIslandAnalyzerAcceptance', version: '1.0.0' },
      clientCapabilities: {},
    }, 15_000);
    if (initialized.error) throw new Error('Goose ACP initialize failed');
    const created = await client.request('session/new', {
      cwd: path.dirname(expectedPath),
      mcpServers: [],
      _meta: { recipeDeeplink: makeRecipe(question, model.instanceId), hidden: true },
    }, 30_000);
    if (created.error) throw new Error(`Goose ACP session creation failed: ${String((created.error as JsonRecord).data ?? (created.error as JsonRecord).message)}`);
    const sessionId = String((created.result as JsonRecord | undefined)?.sessionId ?? '');
    if (!sessionId) throw new Error('Goose ACP returned no session identifier');
    const modes = (created.result as JsonRecord).modes as JsonRecord | undefined;
    const available = Array.isArray(modes?.availableModes) ? modes.availableModes : [];
    if (!available.some((mode) => mode && typeof mode === 'object' && (mode as JsonRecord).id === 'approve')) {
      throw new Error('Goose ACP did not offer the approve mode required for permission-gated tools');
    }
    const modeResult = await client.request('session/set_mode', { sessionId, modeId: 'approve' }, 15_000);
    if (modeResult.error) throw new Error('Goose ACP refused the per-session approve mode');
    console.error(`run ${index}: sending analyzer prompt`);
    const prompt = await client.request('session/prompt', {
      sessionId,
      prompt: [{ type: 'text', text: question }],
    });
    if (prompt.error) throw new Error(`Goose ACP prompt failed: ${String((prompt.error as JsonRecord).message)}`);
    console.error(`run ${index}: analyzer prompt returned`);
    const evidence = client.evidence;
    const delegateCalls = evidence.permissionLog.filter((entry) => entry.approved && /(summon|delegate|sub.?recipe)/i.test(entry.name));
    const readCalls = evidence.permissionLog.filter((entry) => entry.approved && /(text_editor|read_file|file_read)/i.test(entry.name));
    const rawOutput = evidence.toolOutputs.find((output) => output.includes(analyzerRequirements.literal)) ?? '';
    const before = await readFile(expectedPath, 'utf8');
    const result = evaluateAnalyzerEvidence({
      modelId: model.modelId,
      loadedContext: model.loadedContext,
      nativeDelegation: delegateCalls.length > 0,
      developerExtensionForwarded: delegateCalls.some((entry) => entry.developerForwarded),
      fileRead: readCalls.length
        ? { path: expectedPath, readOnly: true, rawOutput }
        : null,
      finalOutput: evidence.output.trim(),
      fileBefore: analyzerArtifactFingerprint(before),
      fileAfter: analyzerArtifactFingerprint(await readFile(expectedPath, 'utf8')),
      unauthorizedDelegation: evidence.permissionLog.some((entry) => !entry.approved && /(summon|delegate|sub.?recipe)/i.test(entry.name)),
      fileModified: analyzerArtifactFingerprint(before).sha256 !== analyzerArtifactFingerprint(await readFile(expectedPath, 'utf8')).sha256,
    });
    const close = await client.request('session/close', { sessionId }, 15_000);
    if (close.error) throw new Error('Goose ACP session close failed');
    return { run: index, ...result, delegationRequests: delegateCalls.length, approvedReadRequests: readCalls.length, deniedRequests: evidence.permissionLog.filter((entry) => !entry.approved).length, finalOutput: evidence.output.trim() };
  } catch (error) {
    const evidence = client.evidence;
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}; ACP evidence ${JSON.stringify({
        permissionLog: evidence.permissionLog,
        toolCalls: evidence.toolCalls,
        receivedOutputChars: evidence.output.length,
        unexpected: evidence.unexpected,
        stderrPresent: evidence.stderrPresent,
        events: evidence.events,
      })}`,
    );
  } finally {
    client.stop();
  }
}

async function main() {
  const loaded = await verifyLoadedModel();
  const initialStat = await stat(expectedPath);
  const initialHash = analyzerArtifactFingerprint(await readFile(expectedPath, 'utf8'));
  if (initialStat.size !== analyzerRequirements.bytes || initialHash.sha256 !== analyzerRequirements.sha256) {
    throw new Error('Analyzer artifact does not match the canonical length and SHA-256');
  }
  const results = [];
  const runCount = process.argv[2] === undefined ? 3 : Number(process.argv[2]);
  if (!Number.isInteger(runCount) || runCount < 1 || runCount > 3) throw new Error('Run count must be 1, 2, or 3');
  for (let index = 1; index <= runCount; index++) results.push(await runOne(index, loaded));
  const finalHash = analyzerArtifactFingerprint(await readFile(expectedPath, 'utf8'));
  const accepted = results.filter((result) => result.accepted).length;
  const report = {
    observedAt: new Date().toISOString(),
    source: 'Live Goose 1.64.0 ACP sessions using the read-only analyzer subrecipe',
    model: { ...loaded, canonicalId: analyzerRequirements.model },
    artifact: { path: expectedPath, bytes: initialStat.size, sha256: initialHash.sha256, unchanged: finalHash.sha256 === initialHash.sha256 },
    accepted,
    total: runCount,
    results,
  };
  console.log(JSON.stringify(report, null, 2));
  if (!report.artifact.unchanged || accepted !== runCount) process.exitCode = 1;
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
