import {
  ATTACHMENT_LIMITS,
  type AttachmentBatch,
  type AttachmentFile,
  type FileSelection,
} from '../shared/attachments';

export async function droppedFiles(transfer: DataTransfer) {
  const files: { file: File; path: string }[] = [],
    omissions: string[] = [];
  const entries = Array.from(transfer.items).map((item) => item.webkitGetAsEntry?.());
  async function visit(entry: FileSystemEntry, depth: number) {
    if (files.length >= 100 || depth > 6) {
      omissions.push(`${entry.fullPath}: folder scan limit reached`);
      return;
    }
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      );
      files.push({ file, path: entry.fullPath.replace(/^\//, '') });
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    let count = 0;
    while (files.length < 100) {
      const page = await new Promise<FileSystemEntry[]>((resolve, reject) =>
        reader.readEntries(resolve, reject),
      );
      if (!page.length) break;
      count += page.length;
      for (const child of page) {
        if (files.length >= 100) break;
        await visit(child, depth + 1);
      }
    }
    if (!count) omissions.push(`${entry.fullPath}: empty folder`);
  }
  if (entries.some(Boolean)) {
    for (const entry of entries) if (entry) await visit(entry, 0);
  } else for (const file of Array.from(transfer.files)) files.push({ file, path: file.name });
  return { files, omissions };
}

export async function localPreview(
  projectId: string,
  items: { file: File; path: string }[],
  omissions: string[],
  previous?: AttachmentBatch | null,
): Promise<AttachmentBatch> {
  const files: AttachmentFile[] = [...(previous?.files ?? [])];
  let totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
  const seen = new Set(files.map((file) => file.path.toLowerCase()));
  const selections = new Map<string, FileSelection>(
    (previous?.selections ?? []).map((item) => [`${item.kind}:${item.path.toLowerCase()}`, item]),
  );
  for (const { file, path } of items) {
    if (seen.has(path.toLowerCase())) continue;
    if (
      path
        .split('/')
        .some(
          (part) =>
            !part ||
            part.startsWith('.') ||
            /^(node_modules|dist|build|coverage|vendor)$/i.test(part) ||
            /(^|[._-])(secrets?|credentials?|tokens?|passwords?)([._-]|$)/i.test(part),
        )
    ) {
      omissions.push(`${path}: excluded private or generated path`);
      continue;
    }
    if (
      !/\.(txt|md|markdown|json|ya?ml|toml|ini|csv|tsv|[jt]sx?|mjs|cjs|css|scss|html|xml|svg|py|rs|go|java|c|h|cpp|hpp|cs|sql|ps1|bat|cmd|sh|log|conf)$/i.test(
        path,
      ) &&
      !/^(readme|license|dockerfile|makefile)$/i.test(file.name)
    ) {
      omissions.push(`${path}: unsupported file type`);
      continue;
    }
    if (
      file.size > ATTACHMENT_LIMITS.fileBytes ||
      totalBytes + file.size > ATTACHMENT_LIMITS.totalBytes ||
      files.length >= ATTACHMENT_LIMITS.files
    ) {
      omissions.push(`${path}: oversized or attachment limit exceeded`);
      continue;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.includes(0)) throw new Error('Binary data');
      const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const included = new TextEncoder().encode(content).length;
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));
      files.push({
        path,
        content,
        bytes: included,
        originalBytes: file.size,
        truncated: false,
        sha256: Array.from(new Uint8Array(digest))
          .map((n) => n.toString(16).padStart(2, '0'))
          .join(''),
        modifiedAt: new Date(file.lastModified).toISOString(),
      });
      totalBytes += included;
      seen.add(path.toLowerCase());
      const root = path.includes('/') ? path.split('/')[0] : path;
      const selection: FileSelection = { path: root, kind: path.includes('/') ? 'folder' : 'file' };
      selections.set(`${selection.kind}:${root.toLowerCase()}`, selection);
    } catch {
      omissions.push(`${path}: unsupported non-UTF-8 or binary content`);
    }
  }
  if (!files.length) throw new Error(omissions.join('; ') || 'The selected folder is empty.');
  return {
    id: `local-${crypto.randomUUID()}`,
    projectId,
    selections: [...selections.values()],
    files,
    omissions: omissions.slice(0, 100),
    totalBytes,
    digest: '',
    status: 'staged',
    createdAt: new Date().toISOString(),
    expires: Date.now() + 1800000,
  };
}
