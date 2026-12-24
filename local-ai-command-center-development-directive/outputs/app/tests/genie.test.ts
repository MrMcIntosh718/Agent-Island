import { describe, expect, it, vi } from 'vitest';
import { parseWishResponse, precheckWish, validateWish, WISH_RESPONSE_SCHEMA } from '../shared/genie.ts';

describe('shared Genie wish validation', () => {
  it('short-circuits empty and regex-blocked wishes before model invocation', async () => {
    const callModel = vi.fn(async () => '');
    expect(await validateWish('   ', callModel)).toBeNull();
    const blocked = await validateWish('I want more wishes', callModel);
    expect(blocked?.mode).toBe('regex');
    expect(blocked?.parsed.code).toBe('extra');
    expect(callModel).not.toHaveBeenCalled();
  });

  it('uses the same precheck classifications for forbidden wish types', () => {
    expect(precheckWish('rewrite the rule')).toBe('meta');
    expect(precheckWish('summon a second genie')).toBe('meta');
    expect(precheckWish('a lamp that grants wishes')).toBe('proxy');
    expect(precheckWish('a blue bicycle')).toBe('ok');
  });

  it('requires strict effect objects and bounded parameters', () => {
    expect(parseWishResponse(JSON.stringify({
      ok: true, code: 'ok', say: '', effect: { type: 'speed_boost', multiplier: 2, durationMs: 5000 },
    })).effect.type).toBe('speed_boost');
    for (const effect of [
      { type: 'spawn_prop', prop: 'unknown', x: 0, z: 0 },
      { type: 'speed_boost', multiplier: 9, durationMs: 5000 },
      { type: 'aura', durationMs: 100 },
      { type: 'none', extra: true },
    ]) {
      expect(() => parseWishResponse({ ok: true, code: 'ok', say: '', effect })).toThrow();
    }
    expect(() => parseWishResponse('{invalid-json')).toThrow('not valid JSON');
    expect(WISH_RESPONSE_SCHEMA.oneOf?.every((variant: any) => variant.additionalProperties === false)).toBe(true);
  });
});
