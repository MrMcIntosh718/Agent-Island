import { realpathSync, lstatSync } from 'node:fs';
import path from 'node:path';
export function canonicalProject(root: string) {
  if (!path.isAbsolute(root)) throw new Error('Use an absolute project directory');
  const resolved = realpathSync.native(root);
  if (!lstatSync(resolved).isDirectory()) throw new Error('Project root must be a directory');
  return resolved;
}
export function confinedPath(root: string, target: string) {
  const base = canonicalProject(root);
  const full = realpathSync.native(path.resolve(base, target));
  const rel = path.relative(base, full);
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel))
    throw new Error('Path escapes project root');
  return full;
}
export function validHost(value: string | undefined, port: number) {
  return value === `127.0.0.1:${port}` || value === `localhost:${port}`;
}
export function validOrigin(value: string | undefined, port: number) {
  return !value || value === `http://127.0.0.1:${port}` || value === `http://localhost:${port}`;
}
export function safeError(error: unknown) {
  return error instanceof Error ? error.message : 'Unexpected error';
}
