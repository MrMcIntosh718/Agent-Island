export type IslandEntity = {
  id: string;
  name: string;
  specialty: string;
  assignedModel?: string;
  personality: string;
  feeling: string;
  memory: string;
  lastError?: { id: string; reason: string } | null;
};
export type Exchange = {
  id: string;
  topic: string;
  models?: [string, string];
  phase: 'queued' | 'speaking' | 'complete' | 'stopped' | 'failed';
  speaker: string;
  draft: string;
  replies: { agentId: string; name: string; text: string }[];
  error?: string;
};
export const replyLimit = 6;
export type IslandLife = {
  weather: ReturnType<typeof islandWeather>;
  entities: IslandEntity[];
  talk: Exchange | null;
};
export function islandWeather(now: Date, cycle: boolean) {
  const hour = now.getHours() + now.getMinutes() / 60;
  const light = cycle ? Math.max(0, Math.sin(((hour - 6) * Math.PI) / 12)) : 1;
  const wind = Math.round(10 + 7 * Math.sin(now.getTime() / 420000));
  return {
    sky: light < 0.1 ? 'Moonlit' : light < 0.55 ? 'Golden light' : 'Sunny',
    temperature: Math.round(21 + 8 * light - wind / 6),
    wind,
    light: Math.round(light * 100),
  };
}
export function islandFeeling(weather: ReturnType<typeof islandWeather>, primary: boolean) {
  if (weather.light < 12) return primary ? 'reflective' : 'dreamy';
  if (weather.wind > 12) return primary ? 'alert' : 'adventurous';
  if (weather.temperature >= 26) return primary ? 'relaxed' : 'playful';
  return primary ? 'focused' : 'inspired';
}

export function discussionModel(loaded: string[], choice: string, preferred: string) {
  if (loaded.length === 1) return loaded[0];
  if (loaded.includes(choice)) return choice;
  return loaded.includes(preferred) ? preferred : '';
}

export function activeTalk(talk?: Exchange | null) {
  return talk?.phase === 'queued' || talk?.phase === 'speaking';
}
