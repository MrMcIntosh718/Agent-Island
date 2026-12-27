import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { FileReview } from '../shared/island-life.ts';

export const fileRequest = z.strictObject({
  operation: z.enum(['create', 'edit']),
  path: z.string().trim().min(1).max(240),
  first: z.number().int().positive().optional(),
  last: z.number().int().positive().optional(),
});
type Request = z.infer<typeof fileRequest>;
const allowed = /\.(txt|md|mdx|json|css|scss|html|xml|yaml|yml|toml|csv|ts|tsx|js|jsx|mjs|cjs|py|rs|go|java|cpp|c|h|hpp|cs|sql|vue|svelte|rb|swift|kt)$/i;
const blocked = /^(node_modules|dist|build|coverage|vendor|__pycache__|con|prn|aux|nul|com\d|lpt\d)(\.|$)|secrets?|credentials?|password|token|private[ _-]?key|api[ _-]?key|^agents\.md$/i;
const invisible = /[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]/;
const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex');

function inspect(root: string, request: Request) {
  const parts = request.path.replaceAll('\\', '/').split('/');
  if (!allowed.test(request.path) || parts.some(part =>
    !/^[a-zA-Z0-9_@() -][a-zA-Z0-9_.@() -]*$/.test(part) ||
    part !== part.trim() || part.endsWith('.') || blocked.test(part)))
    throw Error('Use a relative source or text file path. Hidden, sensitive and reserved paths are blocked.');
  if (!path.isAbsolute(root) || /^[/\\]{2}/.test(root) || realpathSync.native(root) !== root)
    throw Error('The selected local project root changed or is unavailable.');
  let target = root;
  for (const [index, part] of parts.entries()) {
    target = path.join(target, part);
    const stat = lstatSync(target, { throwIfNoEntry: false });
    if (stat && (stat.isSymbolicLink() || realpathSync.native(target) !== target))
      throw Error('Use the exact path and case. Links and junctions are blocked.');
    if (index < parts.length - 1) {
      if (!stat?.isDirectory()) throw Error('Choose an existing project subfolder.');
    } else if (request.operation === 'create') {
      if (stat) throw Error('File already exists. Choose Edit to review a replacement.');
    } else if (!stat?.isFile() || stat.nlink !== 1 || stat.size > 512 * 1024) {
      throw Error('Edit requires a regular, unlinked file up to 512 KiB.');
    }
  }
  const bytes = request.operation === 'edit' ? readFileSync(target) : Buffer.alloc(0);
  const text = bytes.toString('utf8');
  if (!bytes.equals(Buffer.from(text)) || invisible.test(text))
    throw Error('Only UTF-8 text without hidden control characters is supported.');
  return { target, text, hash: digest(bytes) };
}

export function prepareFile(root: string, input: Request) {
  const { target, text, hash } = inspect(root, input);
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  const content = text.slice(bom.length);
  const lines = content.match(/[^\n]*\n|[^\n]+$/g) ?? [''];
  const first = input.first ?? 1, last = input.last ?? lines.length;
  if (first > last || last > lines.length || (input.operation === 'create' && (input.first || input.last)))
    throw Error('Select a valid inclusive line range for an existing file.');
  const prefix = bom + lines.slice(0, first - 1).join('');
  const before = lines.slice(first - 1, last).join('');
  const suffix = lines.slice(last).join('');
  if (before.length > 10000) throw Error('Select a smaller line range, up to 10,000 characters.');
  const newline = content.includes('\r\n') ? '\r\n' : '\n';
  return {
    root, target, before,
    stage(raw: string): FileReview {
      const fenced = raw.trim().match(/^\x60{3}[a-zA-Z0-9_+-]*\r?\n([\s\S]*?)\r?\n\x60{3}$/);
      const body = (fenced?.[1] ?? raw).replace(/\r?\n/g, newline).replace(/[\r\n]+$/, '');
      if (!body.trim() || invisible.test(body) || /\r(?!\n)/.test(body))
        throw Error('The team did not return safe plain text.');
      const after = body + (before.endsWith('\n') || input.operation === 'create' ? newline : '');
      if (before === after) throw Error('The proposed text is unchanged.');
      const result = prefix + after + suffix;
      if (/\.json$/i.test(target)) JSON.parse(result.replace(/^\uFEFF/, ''));
      return {
        id: randomUUID(), operation: input.operation, target, before, after,
        range: input.operation === 'edit' ? [first, last] : undefined,
        expires: Date.now() + 15 * 60_000, status: 'pending',
      };
    },
    apply(review: FileReview) {
      const result = Buffer.from(prefix + review.after + suffix);
      const check = () => {
        const current = inspect(root, input);
        if (current.target !== target || current.hash !== hash)
          throw Error('The destination changed. Prepare a fresh review.');
      };
      check();
      if (input.operation === 'create') {
        writeFileSync(target, result, { flag: 'wx', flush: true });
      } else {
        const tmp = path.join(path.dirname(target), '.agent-island-' + randomUUID() + '.tmp');
        writeFileSync(tmp, result, { flag: 'wx', flush: true, mode: lstatSync(target).mode & 0o777 });
        try {
          check();
          renameSync(tmp, target);
        } catch (error) {
          unlinkSync(tmp);
          throw error;
        }
      }
      if (!readFileSync(target).equals(result)) throw Error('Write could not be verified. Inspect the destination.');
      return result.length;
    },
  };
}
