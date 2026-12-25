export const BASE = 'http://localhost:1235/v1';
export const nativeModelsUrl = 'http://localhost:1235/api/v0/models';
export async function loadedModels() {
  const r = await fetch(nativeModelsUrl, {
    signal: AbortSignal.timeout(4000),
    redirect: 'error',
  });
  if (!r.ok) throw new Error(`Native status HTTP ${r.status}`);
  const json = (await r.json()) as any;
  if (!Array.isArray(json.data)) throw new Error('Invalid native model-status response');
  return json.data
    .filter((m: any) => m.state === 'loaded')
    .map((m: any) => ({
      id: String(m.id),
      context: typeof m.loaded_context_length === 'number' ? m.loaded_context_length : null,
    }));
}
export async function listModels() {
  const response = await fetch(`${BASE}/models`, {
    signal: AbortSignal.timeout(4000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`LM Studio HTTP ${response.status}`);
  const data = (await response.json()) as any;
  return (data.data ?? []).map((m: any) => String(m.id)).slice(0, 200) as string[];
}
export async function* completion(
  model: string,
  messages: { role: string; content: string }[],
  signal: AbortSignal,
  options: { maxTokens?: number; timeoutMs?: number; detectLength?: boolean; directReply?: boolean } = {},
): AsyncGenerator<string> {
  const response = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, stream: true, temperature: 0.4, ...(options.directReply ? { reasoning_effort: 'none' } : {}), ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}) }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(options.timeoutMs ?? 300000)]),
  });
  if (!response.ok || !response.body) throw new Error(`LM Studio HTTP ${response.status}`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let total = 0;
  let doneSeen = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      if (buffer.length > 1048576) throw new Error('Stream frame exceeded limit');
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trimEnd();
        buffer = buffer.slice(index + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') {
          doneSeen = true;
          return;
        }
        if (!data) continue;
        const parsed = JSON.parse(data);
        if (parsed.error) throw new Error('LM Studio reported a stream error');
        const choice = parsed.choices?.[0];
        const delta = choice?.delta;
        if (delta?.tool_calls)
          throw new Error('Model tool requests are not executable in direct chat');
        const chunk = delta?.content;
        if (typeof chunk === 'string') {
          total += chunk.length;
          if (total > 512000) throw new Error('Response exceeded 512 KB');
          yield chunk;
        }
        if (options.detectLength && choice?.finish_reason === 'length')
          throw new Error('LM Studio reached its reply or context limit. Continue the answer or use a larger loaded context.');
      }
    }
    if (!doneSeen) throw new Error('Model stream ended before completion');
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
