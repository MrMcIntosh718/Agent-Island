import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listProjectFiles, previewProjectFile, safeProjectPath } from '../server/files.ts';
import { completionTarget, referenceFor, insertCompletion } from '../shared/files.ts';
import { createApp } from '../server/app.ts';
const folders: string[] = [];
const apps: ReturnType<typeof createApp>[] = [];
function fixture() {
  const d = mkdtempSync(path.join(os.tmpdir(), 'command-center-files-'));
  folders.push(d);
  mkdirSync(path.join(d, 'src'));
  writeFileSync(path.join(d, 'src', 'hello world.ts'), 'export const message = "fixture";');
  writeFileSync(path.join(d, 'README.md'), '# Fixture project');
  writeFileSync(path.join(d, '.env'), 'PRIVATE_FIXTURE');
  writeFileSync(path.join(d, 'credentials.json'), '{}');
  mkdirSync(path.join(d, 'node_modules'));
  writeFileSync(path.join(d, 'binary.txt'), Buffer.from([0, 1, 2]));
  return d;
}
afterEach(async () => {
  for (const app of apps.splice(0)) await app.app.close();
  for (const d of folders.splice(0)) {
    const resolved = path.resolve(d);
    if (
      !resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) ||
      !path.basename(resolved).startsWith('command-center-files-')
    )
      throw new Error('Unsafe test cleanup path');
    rmSync(resolved, { recursive: true, force: true });
  }
});
describe('read-only project file boundary', () => {
  it('lists folders first and omits private and generated entries', async () => {
    const d = fixture();
    const result = await listProjectFiles(d);
    expect(result.entries[0].name).toBe('src');
    expect(result.entries.map((e) => e.name)).not.toContain('.env');
    expect(result.entries.map((e) => e.name)).not.toContain('credentials.json');
    expect(result.entries.map((e) => e.name)).not.toContain('node_modules');
    expect((await listProjectFiles(d, 'src', 'HELLO')).entries[0].path).toBe('src/hello world.ts');
  });
  it('rejects traversal, absolute paths, NTFS alternate streams and private paths', async () => {
    const d = fixture();
    for (const file of [
      '../secret.txt',
      'C:/Windows/win.ini',
      '/etc/passwd',
      'src/../../README.md',
      'README.md:secret',
      '.env',
      'credentials.json',
      'node_modules',
    ])
      await expect(safeProjectPath(d, file)).rejects.toThrow();
  });
  it('reads exact UTF-8 content without changing the source and rejects binary bytes', async () => {
    const d = fixture(),
      file = path.join(d, 'src', 'hello world.ts');
    const before = readFileSync(file);
    const preview = await previewProjectFile(d, 'src/hello world.ts');
    expect(preview.content).toBe(before.toString());
    expect(preview.readOnly).toBe(true);
    expect(readFileSync(file)).toEqual(before);
    await expect(previewProjectFile(d, 'binary.txt')).rejects.toThrow('Binary');
  });
  it('bounds file previews and reports truncation rather than pretending completeness', async () => {
    const d = fixture();
    writeFileSync(path.join(d, 'large.log'), 'x'.repeat(100000));
    const preview = await previewProjectFile(d, 'large.log');
    expect(preview.truncated).toBe(true);
    expect(preview.content.length).toBe(65536);
    expect(preview.size).toBe(100000);
  });
  it('rejects link escapes when the OS permits constructing a link', async (context) => {
    const d = fixture();
    try {
      symlinkSync(
        os.tmpdir(),
        path.join(d, 'linked'),
        process.platform === 'win32' ? 'junction' : 'dir',
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EPERM') {
        context.skip(
          'Temporary reparse-point creation denied by OS; native acceptance remains unverified',
        );
        return;
      }
      throw error;
    }
    await expect(safeProjectPath(d, 'linked')).rejects.toThrow('Symbolic');
    expect((await listProjectFiles(d)).entries.some((e) => e.name === 'linked')).toBe(false);
  });
  it('requires API authentication and confines all file requests to the recorded project', async () => {
    const d = fixture(),
      app = createApp({ directory: path.join(d, '.state'), port: 4317, token: 'd'.repeat(64) });
    apps.push(app);
    const headers = {
      host: '127.0.0.1:4317',
      authorization: `Bearer ${app.token}`,
      'content-type': 'application/json',
    };
    const created = await app.app.inject({
      url: '/api/projects',
      method: 'POST',
      headers,
      payload: { name: 'File fixture', root: d },
    });
    const id = created.json().id;
    const url = `/api/projects/${id}/files`;
    expect((await app.app.inject({ url, headers: { host: headers.host } })).statusCode).toBe(401);
    const listing = await app.app.inject({ url, headers });
    expect(listing.statusCode).toBe(200);
    expect(listing.json().entries.some((e: any) => e.name === 'README.md')).toBe(true);
    expect(
      (await app.app.inject({ url: `${url}/preview?path=..%2Foutside.txt`, headers })).statusCode,
    ).toBe(403);
    expect((await app.app.inject({ url: `${url}/preview?path=.env`, headers })).statusCode).toBe(
      403,
    );
    expect(
      (await app.app.inject({ url: `${url}/preview?path=src%2Fhello%20world.ts`, headers })).json()
        .content,
    ).toContain('fixture');
    expect(
      (
        await app.app.inject({
          url: '/api/integrations/goose/run',
          method: 'POST',
          headers,
          payload: {},
        })
      ).statusCode,
    ).toBe(403);
  });
});
describe('caret-aware completion', () => {
  it('identifies commands and project references at the actual caret', () => {
    expect(completionTarget('/he')).toEqual({ kind: 'command', query: 'he', start: 0, end: 3 });
    expect(completionTarget('Review @src/he')).toMatchObject({
      kind: 'file',
      query: 'src/he',
      start: 7,
    });
    expect(completionTarget('Review @"src/hello w')).toMatchObject({
      kind: 'file',
      query: 'src/hello w',
    });
    expect(completionTarget('Review @"src/hello.ts" ')).toBeNull();
    expect(completionTarget('email@example.com')).toBeNull();
    expect(completionTarget('/health now')).toBeNull();
  });
  it('quotes paths with spaces and preserves text after the caret', () => {
    expect(referenceFor('src/hello world.ts')).toBe('@"src/hello world.ts" ');
    expect(referenceFor('src')).toBe('@src ');
    expect(referenceFor('src', true)).toBe('@src/');
    expect(referenceFor('my folder', true)).toBe('@"my folder/');
    const text = 'Review @src/he carefully';
    const target = completionTarget(text, 14)!;
    const inserted = insertCompletion(text, target, referenceFor('src/hello.ts'));
    expect(inserted.text).toBe('Review @src/hello.ts  carefully');
    expect(inserted.cursor).toBe(21);
  });
});
