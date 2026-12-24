import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createApp } from './app.ts';
import { mkdirSync } from 'node:fs';
import { acquireLock } from './lock.ts';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.COMMAND_CENTER_PORT ?? 4317);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error('Invalid local application port');
const production = process.argv.includes('--production');
const directory = process.env.COMMAND_CENTER_DATA_DIR ?? path.join(root, '.data');
if (!path.isAbsolute(directory)) throw new Error('COMMAND_CENTER_DATA_DIR must be absolute');
mkdirSync(directory, { recursive: true });
const releaseLock = acquireLock(path.join(directory, 'application.lock'));
process.on('exit', releaseLock);
const { app, nonce } = createApp({ directory, port });
if (production) {
  app.get('/*', async (req, reply) => {
    const relative =
      req.url.split('?')[0] === '/'
        ? 'index.html'
        : decodeURIComponent(req.url.split('?')[0]).slice(1);
    const file = path.resolve(root, 'dist', relative);
    const base = path.join(root, 'dist') + path.sep;
    if (!file.startsWith(base)) return reply.code(403).send();
    try {
      const content = await readFile(file);
      const ext = path.extname(file);
      reply.type(
        (
          {
            '.html': 'text/html',
            '.js': 'text/javascript',
            '.css': 'text/css',
            '.svg': 'image/svg+xml',
            '.wav': 'audio/wav',
          } as Record<string, string>
        )[ext] ?? 'application/octet-stream',
      );
      return content;
    } catch {
      return reply.code(404).send({ error: 'Not found' });
    }
  });
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root,
    server: { middlewareMode: true, hmr: false },
    appType: 'spa',
    html: { cspNonce: nonce },
  });
  app.setNotFoundHandler((req, reply) => {
    reply.hijack();
    vite.middlewares(req.raw, reply.raw);
  });
  app.addHook('onClose', async () => {
    await vite.close();
  });
}
await app.listen({ host: '127.0.0.1', port });
console.log(`Local AI Command Center: http://127.0.0.1:${port}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
