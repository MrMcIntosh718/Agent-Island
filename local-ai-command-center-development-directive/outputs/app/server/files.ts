import { opendir, lstat, realpath, open } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { FileEntry, FileListing, FilePreview } from '../shared/files.ts';
const omitted = new Set(['node_modules', 'dist', 'build', 'coverage', 'vendor', '__pycache__']);
const sensitive = /(^|[._-])(secrets?|credentials?|tokens?|passwords?)([._-]|$)/i;
const blockedExtensions = /\.(pem|key|pfx|p12|kdbx|sqlite|sqlite3|db)$/i;
const textExtensions = new Set([
  '.txt',
  '.md',
  '.markdown',
  '.json',
  '.yaml',
  '.yml',
  '.toml',
  '.ini',
  '.csv',
  '.tsv',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.css',
  '.scss',
  '.html',
  '.xml',
  '.svg',
  '.py',
  '.rs',
  '.go',
  '.java',
  '.c',
  '.h',
  '.cpp',
  '.hpp',
  '.cs',
  '.sql',
  '.ps1',
  '.bat',
  '.cmd',
  '.sh',
  '.log',
  '.conf',
]);
function allowed(name: string) {
  return (
    !!name &&
    !name.startsWith('.') &&
    !omitted.has(name.toLowerCase()) &&
    !sensitive.test(name) &&
    !blockedExtensions.test(name) &&
    !/[\x00-\x1f:]/.test(name)
  );
}
function failure(message: string, statusCode = 403) {
  return Object.assign(new Error(message), { statusCode });
}
function same(a: string, b: string) {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}
export async function safeProjectPath(root: string, relative: string) {
  const normalized = relative.replace(/\\/g, '/');
  if (
    path.isAbsolute(normalized) ||
    path.win32.isAbsolute(normalized) ||
    normalized.includes(':') ||
    /[\x00-\x1f]/.test(normalized)
  )
    throw failure('Only relative project paths are allowed');
  const parts = normalized.split('/').filter((p) => p && p !== '.');
  if (parts.some((p) => p === '..' || !allowed(p)))
    throw failure('This path is outside the browsable project scope');
  const base = path.resolve(root);
  if ((await lstat(base)).isSymbolicLink() || !same(await realpath(base), base))
    throw failure('Approved project root changed; select the project directory again');
  let current = base;
  for (const part of parts) {
    current = path.join(current, part);
    if ((await lstat(current)).isSymbolicLink())
      throw failure('Symbolic links and junctions are not browsable');
  }
  const canonical = await realpath(current);
  const rel = path.relative(base, canonical);
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel))
    throw failure('Path escapes the approved project');
  return { absolute: canonical, relative: parts.join('/') };
}
export async function listProjectFiles(
  root: string,
  relative = '',
  query = '',
): Promise<FileListing> {
  const target = await safeProjectPath(root, relative);
  if (!(await lstat(target.absolute)).isDirectory()) throw failure('Select a directory', 400);
  const entries: FileEntry[] = [];
  let visited = 0;
  let truncated = false;
  const directory = await opendir(target.absolute);
  for await (const item of directory) {
    if (++visited > 2000) {
      truncated = true;
      break;
    }
    if (
      !allowed(item.name) ||
      item.isSymbolicLink() ||
      (!item.isDirectory() && !item.isFile()) ||
      !item.name.toLowerCase().startsWith(query.toLowerCase())
    )
      continue;
    const relativePath = [target.relative, item.name].filter(Boolean).join('/');
    try {
      const checked = await safeProjectPath(root, relativePath);
      const stat = await lstat(checked.absolute);
      if (stat.isSymbolicLink()) continue;
      entries.push({
        name: item.name,
        path: relativePath,
        kind: stat.isDirectory() ? 'directory' : 'file',
        size: stat.isFile() ? stat.size : null,
      });
    } catch {
      /* A disappeared or changed entry is omitted. */
    }
  }
  entries.sort(
    (a, b) =>
      (a.kind === b.kind ? 0 : a.kind === 'directory' ? -1 : 1) || a.name.localeCompare(b.name),
  );
  if (entries.length > 200) truncated = true;
  return {
    path: target.relative,
    parent: target.relative ? target.relative.split('/').slice(0, -1).join('/') : null,
    entries: entries.slice(0, 200),
    truncated,
    policy:
      'Read-only approved project scope. Hidden, sensitive, generated, and linked entries are omitted. References insert paths only.',
  };
}
export async function previewProjectFile(root: string, relative: string): Promise<FilePreview> {
  const target = await safeProjectPath(root, relative);
  const name = path.basename(target.absolute);
  if (
    !textExtensions.has(path.extname(name).toLowerCase()) &&
    !/^(readme|license|dockerfile|makefile)$/i.test(name)
  )
    throw failure('Preview is available for text and source files only', 415);
  const before = await lstat(target.absolute);
  if (!before.isFile()) throw failure('Select a regular text file', 400);
  const handle = await open(target.absolute, 'r');
  try {
    const actual = await handle.stat();
    const checked = await safeProjectPath(root, relative);
    const after = await lstat(checked.absolute);
    if (
      !actual.isFile() ||
      actual.ino !== before.ino ||
      actual.dev !== before.dev ||
      actual.ino !== after.ino ||
      actual.dev !== after.dev ||
      !same(checked.absolute, target.absolute)
    )
      throw failure('File changed during preview; try again');
    const bytes = Buffer.alloc(Math.min(actual.size, 65536));
    const read = await handle.read(bytes, 0, bytes.length, 0);
    const sample = bytes.subarray(0, read.bytesRead);
    if (sample.includes(0)) throw failure('Binary or UTF-16 files cannot be previewed', 415);
    const truncated = actual.size > read.bytesRead;
    let content: string;
    try {
      content = new TextDecoder('utf-8', { fatal: true }).decode(sample, { stream: truncated });
    } catch {
      throw failure('This file is not valid UTF-8 text', 415);
    }
    return {
      path: target.relative,
      name,
      size: actual.size,
      modifiedAt: actual.mtime.toISOString(),
      content,
      truncated,
      readOnly: true,
    };
  } finally {
    await handle.close();
  }
}
export function registerFileRoutes(app: FastifyInstance, projectRoot: (id: string) => string) {
  const schema = z.strictObject({
    path: z.string().max(1500).default(''),
    q: z.string().max(200).default(''),
  });
  const handle = (read: boolean) => async (req: any, reply: any) => {
    try {
      const query = schema.parse(req.query);
      const root = projectRoot(z.uuid().parse(req.params.id));
      return read
        ? await previewProjectFile(root, query.path)
        : await listProjectFiles(root, query.path, query.q);
    } catch (e) {
      const error = e as NodeJS.ErrnoException & { statusCode?: number };
      return reply
        .code(error.code === 'ENOENT' ? 404 : (error.statusCode ?? 400))
        .send({
          error: error.code === 'ENOENT' ? 'Project entry no longer exists' : error.message,
        });
    }
  };
  app.get('/api/projects/:id/files', handle(false));
  app.get('/api/projects/:id/files/preview', handle(true));
}
