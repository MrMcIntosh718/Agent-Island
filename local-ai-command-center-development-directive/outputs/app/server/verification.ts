import { spawn, spawnSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, realpathSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Verification } from '../shared/island-life.ts';
import type { Store } from './store.ts';

const guard = fileURLToPath(new URL('./local-only.cjs', import.meta.url));
const proposal = z.strictObject({
  projectId: z.uuid(), kind: z.enum(['build', 'test', 'check', 'custom']),
  directory: z.string().trim().max(240).default(''),
  command: z.string().trim().min(1).max(2048).optional(),
});
type Proposal = z.infer<typeof proposal>;
type Entry = { input: Proposal; review: Verification; fingerprint: string };
const win = process.platform === 'win32';
const unsafe = /[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069]|[a-z]+:\/\/|\\\\|^\/\/|(?:^|\s)(?:curl|wget|ssh|scp|ftp|telnet|npx|iwr|irm)(?:\.exe)?(?:\s|$)|\bgit\s+(?:clone|fetch|pull|push|ls-remote)\b|\bnpm\s+(?:install|i|ci|exec|publish|update)\b/i;

function folder(root: string, relative: string) {
  if (!path.isAbsolute(root) || /^[/\\]{2}/.test(root) || realpathSync.native(root) !== root)
    throw Error('The selected local project changed.');
  let dir = root;
  for (const part of relative === '' || relative === '.' ? [] : relative.split(/[/\\]/)) {
    if (!part || part.startsWith('.') || /[:*?"<>|\x00-\x1f]|[. ]$/.test(part))
      throw Error('Choose a relative project folder.');
    dir = path.join(dir, part);
    if (!lstatSync(dir).isDirectory() || realpathSync.native(dir) !== dir)
      throw Error('Select an existing folder without links or junctions.');
  }
  return dir;
}

// One executable with literal arguments. Never pass the typed line to a shell.
function words(line: string) {
  if (unsafe.test(line)) throw Error('Use one local command without network access.');
  const result: string[] = [];
  let quote = '', word = '', started = false;
  for (const ch of line) {
    if (quote) {
      if (ch === quote) quote = '';
      else word += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
    } else if (ch === ' ') {
      if (started) result.push(word);
      word = '';
      started = false;
    } else {
      if (/[;&|<>]/.test(ch)) throw Error('Pipes, redirects and chained commands are disabled.');
      word += ch;
      started = true;
    }
  }
  if (quote) throw Error('Close the quotation marks.');
  if (started) result.push(word);
  return result;
}

function installed(name: string) {
  if (!/^[\w.+-]+$/.test(name) || /^(cmd|powershell|pwsh|bash|sh|wsl|curl|ssh|scp|wget|npx|ftp|telnet|bitsadmin|mshta|cscript|wscript)(\.exe)?$/i.test(name))
    throw Error('Choose a local program by name. Shells and network tools are unavailable.');
  if (/^node(\.exe)?$/i.test(name)) return process.execPath;
  const program = win && !name.toLowerCase().endsWith('.exe') ? name + '.exe' : name;
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!path.isAbsolute(dir) || /^[/\\]{2}/.test(dir)) continue;
    const full = path.join(dir, program);
    if (existsSync(full) && lstatSync(full).isFile()) return realpathSync.native(full);
  }
  throw Error('Program not found on the local PATH.');
}

function plan(root: string, input: Proposal) {
  const cwd = folder(root, input.directory);
  if ((input.kind === 'custom') !== !!input.command) throw Error('Only custom commands accept typed arguments.');
  const command = input.command ?? 'npm run ' + input.kind;
  const [name, ...args] = words(command);
  let executable: string, script: string | undefined;
  const hash = createHash('sha256').update(readFileSync(guard));
  if (/^npm(\.cmd)?$/i.test(name)) {
    const key = args[0] === 'run' && args.length === 2 ? args[1] : args.length === 1 && args[0] === 'test' ? 'test' : '';
    if (!/^[\w][\w:.-]*$/.test(key)) throw Error('Use npm run followed by one existing script name.');
    const manifest = path.join(cwd, 'package.json');
    const stat = lstatSync(manifest, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > 1_000_000 || stat.nlink !== 1)
      throw Error('Choose a folder containing a regular package.json.');
    const json = readFileSync(manifest, 'utf8');
    hash.update(json);
    const value = JSON.parse(json.replace(/^\uFEFF/, '')).scripts?.[key];
    if (typeof value !== 'string' || !value.trim()) throw Error('No ' + key + ' script in this folder.');
    if (unsafe.test(value)) throw Error('Script contains network or hidden instructions.');
    script = value;
    executable = process.execPath;
    const cli = path.resolve(path.dirname(executable), win ? 'node_modules/npm/bin/npm-cli.js' : '../lib/node_modules/npm/bin/npm-cli.js');
    if (!existsSync(cli)) throw Error('npm CLI not found beside Node.');
    args.splice(0, args.length, cli, '--offline', '--ignore-scripts', '--no-update-notifier', 'run', key);
  } else {
    executable = installed(name);
    if (/^git(\.exe)?$/i.test(name) && !['status','diff','log','show','--version'].includes(args[0]))
      throw Error('Choose a local read-only Git command.');
  }
  // Detect changes to direct local script inputs as well as package.json.
  for (const token of (script ? script.split(/\s+/) : args)) {
    if (!/^[a-z0-9_@./\\-]+\.(?:[cm]?[jt]sx?|py|json)$/i.test(token) ||
        path.isAbsolute(token) || token.split(/[/\\]/).includes('..')) continue;
    const file = path.resolve(cwd,token);
    const stat = lstatSync(file,{throwIfNoEntry:false});
    if (!stat) continue;
    if (!stat.isFile() || realpathSync.native(file) !== file) throw Error('Linked script input refused.');
    hash.update(JSON.stringify([file,stat.ino,stat.size,stat.mtimeMs]));
  }
  const stat = lstatSync(executable);
  hash.update(JSON.stringify([stat.dev, stat.ino, stat.size, stat.mtimeMs, executable, args, cwd]));
  return { cwd, executable, args, script, command, fingerprint: hash.digest('hex') };
}

function environment(temp: string) {
  mkdirSync(temp, { recursive: true });
  const env: NodeJS.ProcessEnv = {};
  for (const key of ['SystemRoot','WINDIR','COMSPEC','PATH','PATHEXT','LANG','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS'])
    if (process.env[key]) env[key] = process.env[key];
  return Object.assign(env, {
    CI: 'true', NO_COLOR: '1', TEMP: temp, TMP: temp, TMPDIR: temp, HOME: temp, USERPROFILE: temp,
    APPDATA: temp, LOCALAPPDATA: temp, NODE_OPTIONS: '--require "' + guard.replaceAll('\\', '/') + '"',
    npm_config_offline: 'true', npm_config_cache: temp, npm_config_audit: 'false',
    npm_config_fund: 'false', npm_config_update_notifier: 'false', npm_config_ignore_scripts: 'true',
    GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', GIT_OPTIONAL_LOCKS: '0',
    PIP_NO_INDEX: '1', PIP_DISABLE_PIP_VERSION_CHECK: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1',
    NEXT_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1',
    HTTP_PROXY: 'http://127.0.0.1:1', HTTPS_PROXY: 'http://127.0.0.1:1', NO_PROXY: 'localhost,127.0.0.1,::1',
  });
}

export function registerVerification(app: FastifyInstance, store: Store, exists: (id: string) => string) {
  const entries = new Map<string, Entry>();
  const root = (id: string) => store.get('SELECT root FROM projects WHERE id=?', exists(id))!.root;
  let running: { stop: (reason: 'stopped' | 'timed out') => void; done: Promise<void> } | undefined;
  function current(id: string) {
    const r = entries.get(id)?.review;
    if (r?.status === 'pending' && Date.now() >= r.expires) r.status = 'expired';
    return r;
  }
  function propose(input: Proposal, reason: string) {
    const id = input.projectId;
    if (['running','pending'].includes(current(id)?.status ?? '')) throw Error('Resolve the previous command first.');
    const { fingerprint, ...details } = plan(root(id), input);
    const review: Verification = { ...details, id: randomUUID(), kind: input.kind, status: 'pending',
      reason, expires: Date.now() + 300_000, output: '' };
    entries.set(id, { input, review, fingerprint });
    store.event(id, null, 'world.command.pending', { id: review.id, kind: review.kind });
    return review;
  }
  function launch(entry: Entry) {
    const r = entry.review;
    const id = entry.input.projectId;
    const started = Date.now();
    const child = spawn(r.executable, r.args, {
      cwd: r.cwd, shell: false, windowsHide: true, detached: !win,
      stdio: ['ignore','pipe','pipe'], env: environment(path.join(path.dirname(store.file), 'verification-temp')),
    });
    let reason: 'stopped' | 'timed out' | undefined;
    const stop = (status: 'stopped' | 'timed out') => {
      if (reason || !child.pid) return;
      reason = status;
      if (child.exitCode !== null) {
        child.stdout.destroy();
        child.stderr.destroy();
        return;
      }
      if (win) {
        spawnSync(path.join(process.env.SystemRoot!, 'System32', 'taskkill.exe'),
          ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 5000, stdio: 'ignore' });
        if (child.exitCode === null) child.kill();
      } else {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill(); }
      }
    };
    const append = (data: string) => {
      r.output = (r.output + data.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '')
        .replace(/((?:password|token|api[_-]?key|authorization)\s*[:=]\s*)(?:Bearer\s+)?[^\s]+/gi, '$1[redacted]')).slice(-24000);
    };
    child.stdout.setEncoding('utf8').on('data', append);
    child.stderr.setEncoding('utf8').on('data', append);
    let failed = false;
    child.on('error', err => { failed = true; append(err.message); });
    const timer = setTimeout(() => stop('timed out'), 120_000);
    const done = new Promise<void>(resolve => child.once('close', code => {
      clearTimeout(timer);
      r.code = code;
      r.duration = Date.now() - started;
      r.status = reason ?? (!failed && code === 0 ? 'passed' : 'failed');
      running = undefined;
      store.event(id, null, 'world.command.' + r.status, { id: r.id, kind: r.kind, code, duration: r.duration });
      resolve();
    }));
    running = { done, stop };
  }
  app.post('/api/world/command/prepare', async req => {
    const input = proposal.parse(req.body);
    return propose(input, input.kind === 'custom' ? 'Review your typed command.' : 'Verify this project with its ' + input.kind + ' script.');
  });
  app.post('/api/world/command/decision', async req => {
    const input = z.strictObject({projectId:z.uuid(), id:z.uuid(), decision:z.enum(['approve','deny','stop'])}).parse(req.body);
    const entry = entries.get(exists(input.projectId));
    const r = current(input.projectId);
    if (!entry || !r || r.id !== input.id) throw Error('Unknown command review.');
    if (input.decision === 'stop' && r.status === 'running') {
      running?.stop('stopped');
      return r;
    }
    if (r.status !== 'pending' || input.decision === 'stop') throw Error('Approval expired or already consumed.');
    if (input.decision === 'deny') {
      r.status = 'denied';
      store.event(input.projectId, null, 'world.command.denied', {id:r.id});
      return r;
    }
    if (running) throw Error('Another local command is still running.');
    r.status = 'running';
    try {
      if (plan(root(input.projectId), entry.input).fingerprint !== entry.fingerprint)
        throw Error('Project or command changed. Request a new review.');
      launch(entry);
    } catch (error) {
      r.status = 'failed';
      r.output = error instanceof Error ? error.message : 'Could not start command.';
    }
    return r;
  });
  return {
    current,
    suggest(id: string, file: string) {
      const base = root(id);
      let dir = path.dirname(file);
      while (true) {
        if (existsSync(path.join(dir, 'package.json'))) {
          for (const kind of ['check','test','build'] as const) {
            try {
              propose({ projectId: id, directory: path.relative(base, dir), kind },
                'Check the team’s change to ' + path.basename(file) + ' before accepting the result.');
              return;
            } catch { /* Try the next local script. Never run without approval. */ }
          }
          break;
        }
        if (dir === base || path.dirname(dir) === dir) break;
        dir = path.dirname(dir);
      }
      if (/\.[cm]?[jt]s$/i.test(file)) {
        try {
          propose({projectId:id, directory:path.relative(base,path.dirname(file)), kind:'custom',
            command:'node --check "./' + path.basename(file) + '"'}, 'Check syntax of the saved source without running it.');
        } catch { /* The operator can still choose another check. */ }
      }
    },
    async shutdown() {
      running?.stop('stopped');
      await running?.done;
    },
  };
}
