import { afterEach, expect, it, vi } from 'vitest';
import { completion } from '../server/lmstudio.ts';
afterEach(() => vi.unstubAllGlobals());
function mockStream(chunks: string[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              for (const c of chunks) controller.enqueue(new TextEncoder().encode(c));
              controller.close();
            },
          }),
        ),
    ),
  );
}
it('decodes split SSE frames and preserves Unicode', async () => {
  mockStream(['data: {"choices":[{"delta":{"content":"Hel', 'lo 🌿"}}]}\r\n\r\ndata: [DONE]\n\n']);
  let result = '';
  for await (const s of completion('assigned-model', [], new AbortController().signal)) result += s;
  expect(result).toBe('Hello 🌿');
  expect(JSON.parse((vi.mocked(fetch).mock.calls[0][1] as any).body).model).toBe('assigned-model');
});
it('fails on truncated streams instead of claiming success', async () => {
  mockStream(['data: {"choices":[{"delta":{"content":"partial"}}]}\n\n']);
  await expect(async () => {
    for await (const _ of completion('m', [], new AbortController().signal)) {
      /* consume */
    }
  }).rejects.toThrow('before completion');
});
it('rejects model-generated tool requests', async () => {
  mockStream(['data: {"choices":[{"delta":{"tool_calls":[{"function":{"name":"shell"}}]}}]}\n\n']);
  await expect(async () => {
    for await (const _ of completion('m', [], new AbortController().signal)) {
      /* consume */
    }
  }).rejects.toThrow('not executable');
});
