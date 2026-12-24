import { z } from 'zod';
import { evidenceSchema } from './evidence';
const text = z.string().max(16000),
  label = z.string().max(160);
const status = z.enum(['pending', 'running', 'complete', 'failed', 'unavailable']);
const row = z.record(
  z.string().max(80),
  z.union([z.string().max(2000), z.number().finite(), z.boolean(), z.null()]),
);
const leaf = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('markdown'), text }),
  z.strictObject({
    type: z.literal('progress'),
    title: label,
    status,
    completed: z.number().int().nonnegative(),
    total: z.number().int().positive().optional(),
  }),
  z.strictObject({
    type: z.literal('metric'),
    title: label,
    value: z.union([label, z.number().finite()]),
    unit: label.optional(),
    source: label,
    timestamp: z.iso.datetime(),
  }),
  z.strictObject({ type: z.literal('status'), title: label, status, detail: label.optional() }),
  z.strictObject({
    type: z.literal('table'),
    title: label,
    columns: z.array(label).min(1).max(20),
    rows: z.array(row).max(500),
  }),
  z.strictObject({
    type: z.literal('chart'),
    title: label,
    kind: z.enum(['line', 'bar']),
    x: label,
    series: z.array(label).min(1).max(8),
    data: z.array(row).max(500),
  }),
  z.strictObject({
    type: z.literal('workflow'),
    title: label,
    nodes: z.array(z.strictObject({ id: label, label, status })).max(40),
    edges: z.array(z.strictObject({ from: label, to: label })).max(80),
  }),
  z.strictObject({
    type: z.literal('checklist'),
    title: label,
    items: z.array(z.strictObject({ label, checked: z.boolean() })).max(100),
  }),
  z.strictObject({ type: z.literal('approval'), approvalId: z.uuid(), title: label }),
  z.strictObject({ type: z.literal('code'), title: label, language: label, code: text }),
  z.strictObject({
    type: z.literal('file-change'),
    path: z.string().max(2000),
    before: text,
    after: text,
    reason: label,
  }),
  z.strictObject({
    type: z.literal('handoff'),
    title: label,
    summary: text,
    completed: z.array(label).max(100),
    pending: z.array(label).max(100),
    blockers: z.array(label).max(100),
  }),
  z.strictObject({
    type: z.literal('timeline'),
    title: label,
    events: z
      .array(
        z.strictObject({
          timestamp: z.iso.datetime(),
          agent: label,
          event: label,
          detail: text,
          source: label,
        }),
      )
      .max(100),
  }),
  z.strictObject({
    type: z.literal('diagnostic'),
    title: label,
    severity: z.enum(['info', 'warning', 'error']),
    message: text,
    details: text.optional(),
  }),
]);
export const blockSchema = z.union([
  leaf,
  z.strictObject({ type: z.literal('section'), title: label, blocks: z.array(leaf).max(30) }),
]);
export const richSchema = z.strictObject({
  version: z.literal(1),
  blocks: z.array(blockSchema).max(60),
});
export type Rich = z.infer<typeof richSchema>;
export type Block = z.infer<typeof blockSchema>;
export function parseRich(raw: string): Rich | null {
  if (raw.length > 512000) return null;
  try {
    const fenced = raw.trim().match(/^```json\s*([\s\S]*?)\s*```$/i);
    return richSchema.parse(JSON.parse(fenced?.[1] ?? raw));
  } catch {
    return null;
  }
}
export const commandNames = [
  'handoff',
  'resume',
  'checkpoint',
  'audit',
  'dashboard',
  'plan',
  'diff',
  'dryrun',
  'verify',
  'rollback',
  'delegate',
  'benchmark',
  'optimize',
  'debug',
  'compare',
  'compact',
  'context',
  'approve',
  'health',
  'report',
] as const;
export type CommandName = (typeof commandNames)[number];
export const commandConfigSchema = z.strictObject({
  name: z.enum(commandNames),
  enabled: z.boolean(),
  description: label,
});
export const projectSchema = z.strictObject({
  name: z.string().min(1).max(120),
  root: z.string().min(1).max(1000),
});
export const messageSchema = z.strictObject({
  projectId: z.uuid(),
  text: z.string().min(1).max(32000),
  model: z.string().min(1).max(200).optional(),
  attachmentId: z.uuid().optional(),
  attachmentDigest: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});
export const manifestSchema = z.strictObject({
  objectives: z.array(text).max(100),
  constraints: z.array(text).max(100).default([]),
  projectKnowledge: z.array(text).max(100).default([]),
  exactPaths: z.array(z.string().max(2000)).max(100),
  completedTasks: z.array(text).max(200),
  pendingTasks: z.array(text).max(200),
  decisions: z.array(text).max(100),
  approvalGates: z.array(text).max(100),
  modelAssignments: z.record(label, label),
  verifiedEvidence: z.array(evidenceSchema).max(500),
  logs: z.array(z.string().max(2000)).max(100),
  blockers: z.array(text).max(100),
  nextActions: z.array(text).max(100),
});
export type Manifest = z.infer<typeof manifestSchema>;
export const emptyManifest = (): Manifest => ({
  objectives: [],
  constraints: [],
  projectKnowledge: [],
  exactPaths: [],
  completedTasks: [],
  pendingTasks: [],
  decisions: [],
  approvalGates: [],
  modelAssignments: {},
  verifiedEvidence: [],
  logs: [],
  blockers: [],
  nextActions: [],
});
export const handoffSchema = z.strictObject({
  version: z.literal(1),
  exportedAt: z.iso.datetime(),
  project: z.strictObject({
    name: z.string().min(1).max(120),
    originalRoot: z.string().max(2000).optional(),
  }),
  messages: z
    .array(
      z.strictObject({
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string().max(512000),
      }),
    )
    .max(2000),
  summary: z.string().max(32000),
  manifest: manifestSchema.optional(),
});
export type Handoff = z.infer<typeof handoffSchema>;
