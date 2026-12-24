import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { migrations } from './migrations.ts';
export class Store {
  db: DatabaseSync;
  readonly file: string;
  constructor(directory: string) {
    mkdirSync(directory, { recursive: true });
    this.file = path.join(directory, 'command-center.sqlite');
    this.db = new DatabaseSync(this.file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,name TEXT NOT NULL,root TEXT NOT NULL,created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id),role TEXT NOT NULL,content TEXT NOT NULL,created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id),model TEXT,status TEXT NOT NULL,prompt TEXT NOT NULL,created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT,project_id TEXT,run_id TEXT,type TEXT NOT NULL,payload TEXT NOT NULL,created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS checkpoints(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id),snapshot TEXT NOT NULL,created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS approvals(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id),kind TEXT NOT NULL,args TEXT NOT NULL,status TEXT NOT NULL,expires INTEGER NOT NULL,created TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 `);
    const version = Number((this.db.prepare('PRAGMA user_version').get() as any).user_version);
    if (version > Math.max(...migrations.map(migration => migration.version))) throw new Error('Database belongs to a newer application version');
    if (version < 1) this.db.exec('PRAGMA user_version=1');
    for (const migration of [...migrations].sort((a, b) => a.version - b.version)) {
      if (version < migration.version) {
        this.db.exec('BEGIN IMMEDIATE');
        try {
          this.db.exec(migration.sql);
          this.db.exec(`PRAGMA user_version=${migration.version}`);
          this.db.exec('COMMIT');
        } catch (e) {
          this.db.exec('ROLLBACK');
          throw e;
        }
      }
    }
    this.db
      .prepare("UPDATE runs SET status='interrupted' WHERE status IN ('queued','running')")
      .run();
    this.db.prepare("UPDATE world_tasks SET state='blocked', blocker='Application restarted before the task run was committed' WHERE state IN ('starting','pending') AND run_id IS NULL").run();
    this.db.prepare("UPDATE approvals SET status='expired' WHERE status='pending'").run();
  }
  all(sql: string, ...params: any[]) {
    return this.db.prepare(sql).all(...params) as Record<string, any>[];
  }
  get(sql: string, ...params: any[]) {
    return this.db.prepare(sql).get(...params) as Record<string, any> | undefined;
  }
  run(sql: string, ...params: any[]) {
    return this.db.prepare(sql).run(...params);
  }
  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      this.db.exec('COMMIT');
      return value;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  message(project: string, role: string, content: string) {
    const id = randomUUID();
    this.run(
      'INSERT INTO messages VALUES(?,?,?,?,?)',
      id,
      project,
      role,
      content,
      new Date().toISOString(),
    );
    return id;
  }
  event(project: string | null, run: string | null, type: string, payload: unknown) {
    this.run(
      'INSERT INTO events(project_id,run_id,type,payload,created) VALUES(?,?,?,?,?)',
      project,
      run,
      type,
      JSON.stringify(payload),
      new Date().toISOString(),
    );
  }
  checkpoint(project: string) {
    const id = randomUUID();
    const snapshot = JSON.stringify({
      version: 2,
      messages: this.all(
        'SELECT id,role,content FROM messages WHERE project_id=? ORDER BY rowid',
        project,
      ),
      summary:
        this.get('SELECT value FROM settings WHERE key=?', `summary:${project}`)?.value ?? '',
      manifest:
        this.get('SELECT value FROM settings WHERE key=?', `manifest:${project}`)?.value ?? null,
      checklists: this.all('SELECT * FROM checklists WHERE project_id=?', project),
    });
    this.run(
      'INSERT INTO checkpoints VALUES(?,?,?,?)',
      id,
      project,
      snapshot,
      new Date().toISOString(),
    );
    return id;
  }
  close() {
    this.db.close();
  }
}


