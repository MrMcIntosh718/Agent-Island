import { z } from 'zod';
export const evidenceSchema = z.strictObject({
  id: z.uuid(),
  checkId: z.string().min(1).max(160),
  workstream: z.enum(['application', 'agent-runtime']),
  status: z.enum(['VERIFIED', 'INFERRED', 'UNKNOWN', 'FAILED', 'BLOCKED', 'PENDING']),
  source: z.string().min(1).max(500),
  observedAt: z.iso.datetime(),
  logPath: z.string().max(2000).nullable(),
  expected: z.string().max(8000),
  actual: z.string().max(16000),
  temporal: z.enum(['historical', 'current']),
  execution: z.enum(['live', 'test-fixture', 'operator-reported', 'artifact-review']),
});
export type Evidence = z.infer<typeof evidenceSchema>;
export const analyzerRequirements = {
  file: 'C:\\Users\\Professor X\\goose-test-sandbox\\phase4-a39a0ceb9a0e488598995f7262b04950.txt',
  literal: 'status=pending',
  bytes: 14,
  sha256: 'FAB486273B1AB1614D398161EBB78F820ED292E30BE0C37AD9CA3F12884B9BB8',
  model: 'google/gemma-4-12b-qat',
  context: 16384,
  criteria: [
    'Exact model ID and loaded context',
    'Native orchestrator-to-analyzer delegation',
    'Developer extension forwarded',
    'Actual read-only file-reading tool call',
    'Raw tool output containing literal content',
    'No invented lines or workflow-state interpretation',
    'File length and SHA-256 unchanged',
    'No unauthorized delegation or file modifications',
  ],
} as const;
