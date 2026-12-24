import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
export function acquireLock(file: string) {
  if (existsSync(file)) {
    const pid = Number(readFileSync(file, 'utf8'));
    if (!Number.isSafeInteger(pid) || pid < 1)
      throw new Error('Invalid application lock; inspect it before removal');
    let alive = true;
    try {
      process.kill(pid, 0);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ESRCH') alive = false;
      else throw new Error('Unable to verify existing application process');
    }
    if (alive) throw new Error(`Application data is already in use by process ${pid}`);
    unlinkSync(file);
  }
  writeFileSync(file, String(process.pid), { flag: 'wx', mode: 0o600 });
  return () => {
    if (existsSync(file) && readFileSync(file, 'utf8') === String(process.pid)) unlinkSync(file);
  };
}
