import { describe, expect, it } from 'vitest';
import { recentContext } from '../server/island-life.ts';
import {
  activeTalk,
  islandWeather,
  replyLimit,
  discussionModel,
  islandFeeling,
} from '../shared/island-life.ts';

describe('World conversations', () => {
  it('keeps the latest exchange and reserves space for replies without mutating history', () => {
    const history = [
      { role: 'user', content: 'old'.repeat(12000) },
      { role: 'assistant', content: 'last answer' },
    ];
    const result = recentContext('system', history, 'continue', 6656);
    expect(result.messages.at(-1)).toEqual({ role: 'user', content: 'continue' });
    expect(result.messages.at(-2)).toEqual(history[1]);
    expect(result.maxTokens).toBeGreaterThan(2500);
    expect(result.messages.map((x) => x.content).join('').length).toBeLessThan(8000);
    expect(history[0].content.length).toBe(36000);
  });
  it('rejects oversized prompts instead of silently truncating the question', () => {
    expect(() => recentContext('system', [], 'x'.repeat(18000), 4096)).toThrow(/too long/);
  });
  it('keeps the day cycle consistent with the island', () => {
    expect(islandWeather(new Date(2026, 1, 1, 0), true).light).toBe(0);
    expect(islandWeather(new Date(2026, 1, 1, 0), false).light).toBe(100);
    expect(islandWeather(new Date(2026, 1, 1, 12), true).light).toBe(100);
  });
  it('uses the sole loaded model despite a stale choice and supports explicit selection', () => {
    expect(discussionModel(['Qwen'], 'old', 'Gemma')).toBe('Qwen');
    expect(discussionModel(['Qwen', 'Gemma'], 'Qwen', 'Gemma')).toBe('Qwen');
    expect(discussionModel([], 'Qwen', 'Gemma')).toBe('');
    expect(discussionModel(['Qwen', 'Gemma'], '', 'other')).toBe('');
  });
  it('responds to light, temperature and wind with distinct character moods', () => {
    const day = { sky: 'Sunny', wind: 7, temperature: 23, light: 90 };
    for (const primary of [true, false]) {
      const moods = [
        day,
        { ...day, light: 2 },
        { ...day, temperature: 28 },
        { ...day, wind: 16 },
      ].map((w) => islandFeeling(w, primary));
      expect(new Set(moods).size).toBe(4);
    }
    expect(islandFeeling(day, true)).not.toBe(islandFeeling(day, false));
  });
  it('distinguishes active turns from completed discussions', () => {
    const talk = { id: 'id', topic: 'topic', speaker: 'Scout', draft: '', replies: [] };
    expect(replyLimit).toBe(6);
    expect(activeTalk({ ...talk, phase: 'queued' })).toBe(true);
    expect(activeTalk({ ...talk, phase: 'speaking' })).toBe(true);
    for (const phase of ['complete', 'failed', 'stopped'] as const)
      expect(activeTalk({ ...talk, phase })).toBe(false);
  });
});
