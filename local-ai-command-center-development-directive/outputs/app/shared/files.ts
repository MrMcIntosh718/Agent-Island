export type FileEntry = {
  name: string;
  path: string;
  kind: 'directory' | 'file';
  size: number | null;
};
export type FileListing = {
  path: string;
  parent: string | null;
  entries: FileEntry[];
  truncated: boolean;
  policy: string;
};
export type FilePreview = {
  path: string;
  name: string;
  size: number;
  modifiedAt: string;
  content: string;
  truncated: boolean;
  readOnly: true;
};
export type CompletionTarget = {
  kind: 'command' | 'file';
  start: number;
  end: number;
  query: string;
};
export function completionTarget(text: string, cursor = text.length): CompletionTarget | null {
  const prefix = text.slice(0, cursor);
  if (/^\/[a-z]*$/i.test(prefix))
    return { kind: 'command', start: 0, end: cursor, query: prefix.slice(1) };
  const match = /(?:^|\s)@(?:"([^"\r\n]*)|([^\s"@]*))$/.exec(prefix);
  return match
    ? {
        kind: 'file',
        start: prefix.lastIndexOf('@'),
        end: cursor,
        query: (match[1] ?? match[2]).replace(/\\/g, '/'),
      }
    : null;
}
export function referenceFor(path: string, directory = false) {
  const value = path + (directory && !path.endsWith('/') ? '/' : '');
  return /\s/.test(value)
    ? `@"${value}${directory ? '' : '" '}`
    : `@${value}${directory ? '' : ' '}`;
}
export function insertCompletion(text: string, target: CompletionTarget, value: string) {
  return {
    text: text.slice(0, target.start) + value + text.slice(target.end),
    cursor: target.start + value.length,
  };
}
