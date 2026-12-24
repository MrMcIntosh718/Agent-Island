import type { Store } from './store.ts';
import type { AgentStatus, WorldRoster, WorldTask, WorldPreferences } from '../shared/world.ts';
import { defaultWorldPreferences, agentLocations } from '../shared/world.ts';
import { loadedModels } from './lmstudio.ts';
import { discoverGoose } from './goose.ts';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';

export const preferencesSchema = z.strictObject({
  mode: z.enum(['manual', 'approve', 'autonomous']),
  quality: z.enum(['economy', 'balanced', 'quality']),
  reducedMotion: z.boolean(),
  harbor: z.boolean().default(true),
  dayCycle: z.boolean().default(false),
  camera: z
    .strictObject({
      x: z.number().min(-200).max(200),
      y: z.number().min(5).max(200),
      z: z.number().min(-200).max(200),
      targetX: z.number().min(-45).max(45),
      targetY: z.number().min(-10).max(30),
      targetZ: z.number().min(-45).max(45),
      zoom: z.number().min(0.65).max(3.2),
    })
    .optional(),
});
export function worldPreferences(store: Store, project: string): WorldPreferences {
  const row = store.get('SELECT value FROM settings WHERE key=?', `world:${project}`);
  return row ? preferencesSchema.parse(JSON.parse(row.value)) : { ...defaultWorldPreferences };
}
export function registeredProfiles(store: Store, project: string) {
  return store.all(
    'SELECT id,name,model,location_id FROM world_agent_profiles WHERE project_id=? ORDER BY created',
    project,
  );
}
export function worldAgentName(store: Store, project: string, id: string) {
  return (
    agentLocations.find((location) => location.id === id)?.name ??
    registeredProfiles(store, project).find((profile) => profile.id === id)?.name ??
    'Local assistant'
  );
}
export function assertWorldAgent(store: Store, project: string, id: string, model: string) {
  if (id === 'local-assistant') return;
  const profile = registeredProfiles(store, project).find((item) => item.id === id);
  if (!profile || profile.model !== model)
    throw new Error('Agent is locked, unknown, or model does not match its registered profile');
}
export async function registerWorldProfile(
  store: Store,
  project: string,
  name: string,
  model: string,
) {
  if (agentLocations.slice(0, 2).some((item) => item.name.toLowerCase() === name.toLowerCase()))
    throw new Error('Agent name already reserved');
  const warm = await loadedModels();
  if (!warm.some((item: { id: string }) => item.id === model))
    throw new Error('Select an already loaded model');
  return store.transaction(() => {
    const profiles = registeredProfiles(store, project);
    if (profiles.some((item) => item.name.toLowerCase() === name.toLowerCase()))
      throw new Error('Agent name already registered');
    const location = agentLocations
      .slice(2)
      .find((item) => !profiles.some((p) => p.location_id === item.id));
    if (!location) throw new Error('World office capacity reached');
    const id = randomUUID();
    store.run(
      'INSERT INTO world_agent_profiles VALUES(?,?,?,?,?,?)',
      id,
      project,
      name,
      model,
      location.id,
      new Date().toISOString(),
    );
    store.event(project, null, 'world.agent.registered', {
      agentId: id,
      locationId: location.id,
      model,
    });
    return { id, locationId: location.id };
  });
}
export function worldTasks(store: Store, project: string): WorldTask[] {
  return store
    .all(
      `SELECT t.*,r.status AS run_status FROM world_tasks t LEFT JOIN runs r ON r.id=t.run_id WHERE t.project_id=? ORDER BY t.rowid DESC LIMIT 100`,
      project,
    )
    .map((row) => {
      const events = row.run_id
        ? store.all(
            "SELECT type,payload,created FROM events WHERE run_id=? AND project_id=? AND type IN ('run.queued','model.delta','run.completed','run.cancelled','run.failed','world.task.reviewed') ORDER BY seq",
            row.run_id,
            project,
          )
        : [];
      const result = events
        .filter((e) => e.type === 'model.delta')
        .map((e) => JSON.parse(e.payload).text)
        .join('');
      const completed =
        row.run_status === 'complete' &&
        events.some((e) => e.type === 'run.completed') &&
        !!result.trim();
      const evidence: string[] = [];
      let progress: WorldTask['progress'] = 0;
      if (row.run_id) {
        progress = 25;
        evidence.push('Loaded model and queue preflight accepted');
      }
      if (result.trim()) {
        progress = 50;
        evidence.push('Adapter emitted nonempty response output');
      }
      if (completed) {
        progress = 75;
        evidence.push('Stream completed; response saved to project history');
      }
      if (completed && row.reviewed_at) {
        progress = 100;
        evidence.push('Operator reviewed and accepted result');
      }
      const review = events.find((e) => e.type === 'world.task.reviewed');
      const failure = events.find((e) => ['run.failed', 'run.cancelled'].includes(e.type));
      const blocker =
        row.blocker ??
        (failure
          ? (JSON.parse(failure.payload).error ?? 'Run cancelled')
          : row.run_status === 'interrupted'
            ? 'Interrupted by application restart'
            : null);
      let status: AgentStatus = 'ASSIGNED';
      if (row.state === 'waiting') status = 'WAITING_FOR_APPROVAL';
      else if (
        ['denied', 'blocked'].includes(row.state) ||
        ['cancelled', 'interrupted'].includes(row.run_status)
      )
        status = 'BLOCKED';
      else if (row.run_status === 'failed' || (row.run_status === 'complete' && !completed))
        status = 'FAILED';
      else if (completed) status = row.reviewed_at ? 'COMPLETED' : 'REVIEW_REQUIRED';
      else if (row.run_status === 'running') status = 'WORKING';
      const endedAt =
        row.reviewed_at ??
        (status === 'FAILED' || status === 'BLOCKED'
          ? (failure?.created ??
            store.get(
              "SELECT created FROM events WHERE project_id=? AND type IN ('world.task.approval.resolved','world.task.blocked') AND json_extract(payload,'$.taskId')=? ORDER BY seq DESC LIMIT 1",
              project,
              row.id,
            )?.created ??
            row.created)
          : null);
      return {
        id: row.id,
        agentId: row.agent_id,
        agentName: worldAgentName(store, project, row.agent_id),
        model: row.model,
        text: row.text,
        runId: row.run_id,
        created: row.created,
        mode: row.mode,
        status,
        progress,
        result,
        evidence,
        blocker,
        reviewedAt: row.reviewed_at,
        elapsedMs: Math.max(
          0,
          (endedAt ? Date.parse(endedAt) : Date.now()) - Date.parse(row.created),
        ),
        checkpointId: review ? (JSON.parse(review.payload).checkpointId ?? null) : null,
      };
    });
}
const statuses: Record<string, AgentStatus> = {
  queued: 'ASSIGNED',
  running: 'WORKING',
  complete: 'COMPLETED',
  failed: 'FAILED',
  cancelled: 'BLOCKED',
  interrupted: 'BLOCKED',
};
export async function worldRoster(store: Store, project?: string): Promise<WorldRoster> {
  const goose = discoverGoose(
    store.get('SELECT value FROM settings WHERE key=?', 'gooseExecutable')?.value,
  );
  let models: string[] = [],
    reachable = false;
  try {
    models = (await loadedModels()).map((model: { id: string }) => model.id);
    reachable = true;
  } catch {}
  const tasks = project ? worldTasks(store, project) : [];
  const approval =
    project &&
    store.get(
      "SELECT id FROM approvals WHERE project_id=? AND status='pending' AND expires>?",
      project,
      Date.now(),
    );
  const statusFor = (id: string, availableModels: string[]): AgentStatus => {
    if (!reachable) return 'OFFLINE';
    if (!availableModels.length) return 'BLOCKED';
    if (!project) return 'IDLE';
    const runs = store.all(
      `SELECT r.status FROM runs r LEFT JOIN world_run_agents a ON a.run_id=r.id WHERE r.project_id=? AND COALESCE(a.agent_id,'local-assistant')=? ORDER BY r.rowid DESC LIMIT 100`,
      project,
      id,
    );
    const active =
      runs.find((r) => r.status === 'running') ?? runs.find((r) => r.status === 'queued');
    const task = tasks.find(
      (t) =>
        t.agentId === id &&
        ['WAITING_FOR_APPROVAL', 'REVIEW_REQUIRED', 'ASSIGNED', 'WORKING'].includes(t.status),
    );
    return active
      ? statuses[active.status]
      : approval && id === 'local-assistant'
        ? 'WAITING_FOR_APPROVAL'
        : task
          ? task.status
          : runs[0]
            ? (statuses[runs[0].status] ?? 'IDLE')
            : 'IDLE';
  };
  const [local, gooseLocation] = agentLocations;
  const profiles = project ? registeredProfiles(store, project) : [];
  return {
    observedAt: new Date().toISOString(),
    agents: [
      {
        id: local.id,
        name: local.name,
        status: statusFor(local.id, models),
        models,
        locationId: local.id,
        home: local.home,
        office: local.office,
        reason: !reachable
          ? 'LM Studio endpoint unavailable'
          : !models.length
            ? 'No model currently loaded'
            : 'Project conversation and run status',
      },
      {
        id: gooseLocation.id,
        name: gooseLocation.name,
        status: goose.available ? 'LOCKED' : 'OFFLINE',
        models: [],
        installed: goose.available,
        locationId: gooseLocation.id,
        home: gooseLocation.home,
        office: gooseLocation.office,
        reason: goose.available
          ? 'Execution locked pending permission and confinement acceptance'
          : 'Goose executable unavailable',
      },
      ...profiles.map((profile) => {
        const location = agentLocations.find((item) => item.id === profile.location_id)!;
        const availableModels = models.filter((id) => id === profile.model);
        return {
          id: profile.id,
          name: profile.name,
          status: statusFor(profile.id, availableModels),
          models: availableModels,
          locationId: location.id,
          home: location.home,
          office: location.office,
          reason: availableModels.length
            ? 'Registered local model assistant'
            : !reachable
              ? 'LM Studio endpoint unavailable'
              : 'Registered model not loaded',
        };
      }),
    ],
  };
}
