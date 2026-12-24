import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
export const KNOWN_GOOSE = path.join(
  os.homedir(),
  'AppData',
  'Local',
  'Programs',
  'Goose',
  'resources',
  'bin',
  'goose.exe',
);
export function discoverGoose(
  explicit?: string,
  known = KNOWN_GOOSE,
  pathEnv = process.env.PATH ?? '',
) {
  const candidates = [
    ...(explicit ? [{ path: explicit, source: 'explicit application configuration' }] : []),
    { path: known, source: 'known installation location' },
    ...pathEnv
      .split(path.delimiter)
      .filter(Boolean)
      .map((p) => ({
        path: path.join(p, process.platform === 'win32' ? 'goose.exe' : 'goose'),
        source: 'current process PATH',
      })),
  ];
  const found = candidates.find((c) => path.isAbsolute(c.path) && existsSync(c.path));
  return found ? { available: true, ...found } : { available: false, path: null, source: null };
}
export function runHelp(executable: string, args: readonly string[]) {
  return new Promise<string>((resolve, reject) => {
    execFile(
      executable,
      [...args],
      { shell: false, windowsHide: true, timeout: 6000, maxBuffer: 128000 },
      (error, stdout, stderr) => {
        if (error)
          reject(
            new Error(`Goose capability probe failed: ${stderr.slice(0, 2000) || error.message}`),
          );
        else resolve(stdout + stderr);
      },
    );
  });
}
export async function probeGoose(explicit?: string) {
  const found = discoverGoose(explicit);
  if (!found.path)
    return {
      ...found,
      capabilities: null,
      executionEnabled: false,
      reason: 'Executable not found',
    };
  try {
    const version = await runHelp(found.path, ['--version']);
    const help = await runHelp(found.path, ['--help']);
    const run = await runHelp(found.path, ['run', '--help']);
    const acp = await runHelp(found.path, ['acp', '--help']);
    return {
      ...found,
      version: version.trim(),
      observedAt: new Date().toISOString(),
      capabilities: {
        acpStdio: /stdio/i.test(acp),
        streamJson: /stream-json/.test(run),
        recipe: /--recipe/.test(run),
        params: /--params/.test(run),
        httpServer: /\bserve\b/.test(help),
      },
      executionEnabled: false,
      reason: 'Capability inspection does not verify approval transport or filesystem confinement',
    };
  } catch (e) {
    return {
      ...found,
      capabilities: null,
      executionEnabled: false,
      reason: e instanceof Error ? e.message : String(e),
    };
  }
}
