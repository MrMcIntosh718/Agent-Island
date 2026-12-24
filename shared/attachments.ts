import { z } from 'zod';
export const selectionSchema = z.strictObject({
  path: z.string().max(1500),
  kind: z.enum(['file', 'folder']),
});
export const attachmentRequestSchema = z.strictObject({
  selections: z.array(selectionSchema).min(1).max(20),
});
export type FileSelection = z.infer<typeof selectionSchema>;
export type AttachmentFile = {
  path: string;
  content: string;
  bytes: number;
  originalBytes: number;
  truncated: boolean;
  sha256: string;
  modifiedAt: string;
};
export type AttachmentBatch = {
  id: string;
  projectId: string;
  selections: FileSelection[];
  files: AttachmentFile[];
  omissions: string[];
  totalBytes: number;
  digest: string;
  status: 'staged' | 'reviewed' | 'sent';
  createdAt: string;
  expires: number;
};
export const ATTACHMENT_LIMITS = {
  files: 20,
  fileBytes: 32768,
  totalBytes: 65536,
  directories: 50,
  depth: 6,
};
