export const migrations = [
  {
    version: 7,
    sql: `CREATE TABLE IF NOT EXISTS world_tasks(
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
      agent_id TEXT NOT NULL, model TEXT NOT NULL, text TEXT NOT NULL,
      mode TEXT NOT NULL, state TEXT NOT NULL, run_id TEXT UNIQUE REFERENCES runs(id),
      created TEXT NOT NULL, reviewed_at TEXT, blocker TEXT
    );
    CREATE INDEX IF NOT EXISTS world_tasks_project ON world_tasks(project_id,created);`,
  },
  {
    version: 6,
    sql: `CREATE TABLE IF NOT EXISTS genie_wishes(
      id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, prompt TEXT NOT NULL, verdict TEXT NOT NULL,
      effect TEXT NOT NULL, created TEXT NOT NULL, dry_run INTEGER NOT NULL,
      applied INTEGER NOT NULL DEFAULT 0, state_before TEXT, undone INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS genie_wishes_latest ON genie_wishes(created DESC);`,
  },
  {
    version: 5,
    sql: `CREATE TABLE IF NOT EXISTS world_agent_profiles(
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL,
      model TEXT NOT NULL, location_id TEXT NOT NULL, created TEXT NOT NULL,
      UNIQUE(project_id,name), UNIQUE(project_id,location_id)
    );
    CREATE TABLE IF NOT EXISTS world_run_agents(
      run_id TEXT PRIMARY KEY REFERENCES runs(id), agent_id TEXT NOT NULL,
      user_message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
      assistant_message_id TEXT REFERENCES messages(id) ON DELETE SET NULL
    );`,
  },
  {
    version: 4,
    sql: `CREATE TABLE IF NOT EXISTS world_tasks(
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
      agent_id TEXT NOT NULL, model TEXT NOT NULL, text TEXT NOT NULL,
      mode TEXT NOT NULL, state TEXT NOT NULL, run_id TEXT UNIQUE REFERENCES runs(id),
      created TEXT NOT NULL, reviewed_at TEXT, blocker TEXT
    );
    CREATE INDEX IF NOT EXISTS world_tasks_project ON world_tasks(project_id,created);`,
  },
  {
    version: 3,
    sql: `CREATE TABLE IF NOT EXISTS attachment_batches(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id),payload TEXT NOT NULL,status TEXT NOT NULL,created TEXT NOT NULL);`,
  },
  {
    version: 2,
    sql: `ALTER TABLE approvals ADD COLUMN action_digest TEXT NOT NULL DEFAULT '';
 CREATE TABLE IF NOT EXISTS evidence(id TEXT PRIMARY KEY,check_id TEXT NOT NULL,workstream TEXT NOT NULL,status TEXT NOT NULL,source TEXT NOT NULL,observed_at TEXT NOT NULL,log_path TEXT,expected TEXT NOT NULL,actual TEXT NOT NULL,temporal TEXT NOT NULL,execution TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS evidence_check ON evidence(check_id,observed_at);
 CREATE TABLE IF NOT EXISTS checklists(project_id TEXT NOT NULL REFERENCES projects(id),message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,block_key TEXT NOT NULL,item_index INTEGER NOT NULL,checked INTEGER NOT NULL,PRIMARY KEY(project_id,message_id,block_key,item_index));`,
  },
];
