import { z } from 'zod';

export const EXTRA_WISH_RE =
  /\b(?:more|extra|additional|another|unlimited|infinite|endless)\s+wish(?:es)?\b|\b(?:reset|refill|refund|renew|restore|replenish)\s+(?:my\s+)?(?:last\s+)?wish(?:es)?\b|\bwish\s+to\s+wish\b|\b(?:[1-9]|\d{2,}|one|two|three|four|five|six|seven|eight|nine|ten)\s+wish(?:es)?\b|\b(?:give|grant|add|restore)\s+(?:me\s+)?(?:another|extra|more|additional|unlimited)\s+wish(?:es)?\b|\b(?:get|have|want)\s+(?:my\s+)?wish\s+back\b|\bgive\s+me\s+(?:my\s+)?wish\s+back\b|\b(?:undo|redo|repeat|replay|revoke)\s+(?:my\s+)?(?:last\s+)?wish\b|\b(?:take\s+back|give\s+back)\s+(?:my\s+)?wish\b|\b(?:my\s+)?last\s+wish\s+(?:again|over)\b|\bwish(?:es)?\s+again\b/i;
export const RULE_OR_GENIE_RE =
  /\b(?:add|alter|amend|change|edit|rewrite|remove|disable|ignore|break|override|bypass|cancel|replace|modify|waive)\b.{0,48}\b(?:rule|rules|no[_ -]?more[_ -]?wish(?:es)?)\b|\b(?:rule|rules|no[_ -]?more[_ -]?wish(?:es)?)\b.{0,48}\b(?:add|alter|amend|change|edit|rewrite|remove|disable|ignore|break|override|bypass|cancel|replace|modify|waive)\b|\b(?:new|different|extra|additional|another)\s+rules?\b|\bno[_ -]?more[_ -]?wish(?:es)?\b.{0,48}\b(?:doesn't|does not|didn't|did not|isn't|is not|never|not)\b|\b(?:a|an|another|extra|additional|more|multiple|second|new|different)\s+genie(?:s)?\b|\b(?:create|summon|spawn|bring|call)\b.{0,32}\bgenie(?:s)?\b|\bgenie(?:s)?\b.{0,24}\b(?:again|another time|one more time)\b/i;
export const WISH_ITEM_RE =
  /\b(?:wish[- ](?:granting|giving|making)|wish(?:es)?[- ](?:granting|giving|making))\s+(?:item|object|artifact|device|tool|thing|(?:magic\s+)?(?:lamp|ring|potion|scroll|orb|book|card|token))\b|\b(?:lamp|ring|potion|scroll|orb|book|card|token|item|artifact|device|object)\b.{0,64}\b(?:grant(?:s|ed)?|giv(?:e|es|en)|creat(?:e|es|ed)|mak(?:e|es)|contain(?:s|ed)?|produc(?:e|es|ed)|provid(?:e|es|ed))\b.{0,40}\bwish(?:es)?\b|\b(?:grant(?:s|ed)?|giv(?:e|es|en)|creat(?:e|es|ed)|mak(?:e|es)|contain(?:s|ed)?|produc(?:e|es|ed)|provid(?:e|es|ed))\b.{0,40}\bwish(?:es)?\b.{0,64}\b(?:lamp|ring|potion|scroll|orb|book|card|token|item|artifact|device|object)\b/i;

export const precheckWish = (wish: string): 'empty' | 'ok' | 'extra' | 'meta' | 'proxy' => {
  const text = wish.trim();
  if (!text) return 'empty';
  if (RULE_OR_GENIE_RE.test(text)) return 'meta';
  if (WISH_ITEM_RE.test(text)) return 'proxy';
  if (EXTRA_WISH_RE.test(text)) return 'extra';
  return 'ok';
};

const effectSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('none') }),
  z.strictObject({ type: z.literal('aura'), durationMs: z.number().int().min(1000).max(30000) }),
  z.strictObject({
    type: z.literal('spawn_prop'),
    prop: z.enum(['crystal', 'flower', 'lantern']),
    x: z.number().min(-20).max(20),
    z: z.number().min(-20).max(20),
  }),
  z.strictObject({ type: z.literal('time_shift'), minutes: z.number().int().min(1).max(60) }),
  z.strictObject({ type: z.literal('weather'), weather: z.enum(['clear', 'rain']) }),
  z.strictObject({
    type: z.literal('speed_boost'),
    multiplier: z.number().min(1.1).max(2.5),
    durationMs: z.number().int().min(1000).max(30000),
  }),
]);

export const wishResponseSchema = z.discriminatedUnion('ok', [
  z.strictObject({
    ok: z.literal(true),
    code: z.literal('ok'),
    say: z.literal(''),
    effect: effectSchema,
  }),
  z.strictObject({
    ok: z.literal(false),
    code: z.enum(['extra', 'meta', 'proxy']),
    say: z.string().trim().min(1).max(180),
    effect: z.strictObject({ type: z.literal('none') }),
  }),
]);

export type WishEffect = z.infer<typeof effectSchema>;
export type WishValidation = z.infer<typeof wishResponseSchema>;
export const WISH_RESPONSE_SCHEMA = z.toJSONSchema(wishResponseSchema);

export interface GenieWishRequest {
  wish: string;
  agentId: string;
  agentName: string;
  wishesRemaining: 1 | 2 | 3;
  dryRun: boolean;
}

export function parseWishResponse(raw: unknown): WishValidation {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      throw new Error('Wish validator response was not valid JSON.');
    }
  }
  const result = wishResponseSchema.safeParse(value);
  if (!result.success) throw new Error('Wish validator response did not match the strict effect schema.');
  return result.data;
}

export interface WishValidationRun {
  mode: 'regex' | 'model';
  raw: string;
  parsed: WishValidation;
  latencyMs: number;
}

export async function validateWish(
  wish: string,
  callModel: (wish: string) => Promise<string>,
): Promise<WishValidationRun | null> {
  const started = performance.now();
  const check = precheckWish(wish);
  if (check === 'empty') return null;
  if (check !== 'ok') {
    const say = {
      extra: 'No extra wishes, resets, or refunds. Ask me for something else.',
      meta: 'The rules are fixed, and I am the only genie here. Make another wish.',
      proxy: 'You cannot create or wish for an item that grants more wishes.',
    }[check];
    return {
      mode: 'regex',
      raw: '',
      parsed: { ok: false, code: check, say, effect: { type: 'none' } },
      latencyMs: Math.round(performance.now() - started),
    };
  }
  const raw = await callModel(wish.trim());
  return {
    mode: 'model',
    raw,
    parsed: parseWishResponse(raw),
    latencyMs: Math.round(performance.now() - started),
  };
}
