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
export type FileReview = {
  id: string;
  operation: 'create' | 'edit';
  target: string;
  before: string;
  after: string;
  range?: [number, number];
  expires: number;
  status: 'pending' | 'applied' | 'denied' | 'expired' | 'failed';
  bytes?: number;
  error?: string;
};
export type Exchange = {
  fileTarget?: string;
  fileInput?: { operation: 'create' | 'edit'; path: string; first?: number; last?: number };
  review?: FileReview;
  id: string;
  topic: string;
  models?: [string, string];
  team?: boolean;
  participants?: string[];
  phase: 'queued' | 'speaking' | 'complete' | 'stopped' | 'failed';
  speaker: string;
  draft: string;
  replies: { agentId: string; name: string; text: string }[];
  error?: string;
};
export const replyLimit = 6;
export const teamReplyLimit = 7;
export type VerificationKind = 'build' | 'test' | 'check' | 'custom';
export type Verification = {
  id: string;
  kind: VerificationKind;
  command: string;
  executable: string;
  args: string[];
  script?: string;
  cwd: string;
  expires: number;
  reason: string;
  status: 'pending' | 'running' | 'passed' | 'failed' | 'expired' | 'denied' | 'stopped' | 'timed out';
  output: string;
  code?: number | null;
  duration?: number;
};
export type IslandLife = {
  verification?: Verification;
  projectRoot?: string;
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
