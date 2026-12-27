export type AgentStatus =
  | 'IDLE'
  | 'ASSIGNED'
  | 'WORKING'
  | 'COMPLETED'
  | 'FAILED'
  | 'BLOCKED'
  | 'WAITING_FOR_APPROVAL'
  | 'REVIEW_REQUIRED'
  | 'OFFLINE'
  | 'LOCKED';
export type WorldAgentId = string;
export type ControlMode = 'manual' | 'approve' | 'autonomous';
export type GraphicsQuality = 'economy' | 'balanced' | 'quality';
export interface WorldAgent {
  id: WorldAgentId;
  name: string;
  status: AgentStatus;
  models: string[];
  reason: string;
  installed?: boolean;
  locationId: string;
  home: string;
  office: string;
}
export interface WorldRoster {
  agents: WorldAgent[];
  observedAt: string;
}
export interface WorldTask {
  id: string;
  agentId: WorldAgentId;
  agentName: string;
  model: string;
  text: string;
  runId: string | null;
  created: string;
  mode: ControlMode;
  status: AgentStatus;
  progress: 0 | 25 | 50 | 75 | 100;
  result: string;
  evidence: string[];
  blocker: string | null;
  reviewedAt: string | null;
  elapsedMs: number;
  checkpointId: string | null;
}
export interface CameraPreference {
  x: number;
  y: number;
  z: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  zoom: number;
}
export interface WorldPreferences {
  mode: ControlMode;
  quality: GraphicsQuality;
  reducedMotion: boolean;
  harbor: boolean;
  dayCycle: boolean;
  camera?: CameraPreference;
}
export const defaultWorldPreferences: WorldPreferences = {
  mode: 'manual',
  quality: 'balanced',
  reducedMotion: false,
  harbor: true,
  dayCycle: true,
};
export const worldMilestones = [
  {
    value: 25,
    label: 'Preparation verified',
    detail: 'Task and loaded model validated; backend queue accepted the run.',
  },
  {
    value: 50,
    label: 'Execution output received',
    detail: 'First nonempty response chunk recorded by the adapter.',
  },
  {
    value: 75,
    label: 'Result available for review',
    detail: 'Provider stream completed and the response was persisted.',
  },
  {
    value: 100,
    label: 'Completion reviewed',
    detail: 'Operator explicitly accepted the recorded result.',
  },
] as const;

// Stable identities and their homes/offices. Only actual native integrations occupy these slots.
export const agentLocations = [
  {
    id: 'local-assistant',
    name: 'Local assistant',
    home: 'West cottage',
    office: 'Operations',
    spawn: { x: 4, z: 3 },
    homePosition: { x: -11, z: -3.5 },
    officePosition: { x: -2, z: -6.6 },
    color: '#ffd35b',
  },
  {
    id: 'goose',
    name: 'Goose',
    home: 'East cottage',
    office: 'Engineering',
    spawn: { x: 9, z: 2 },
    homePosition: { x: 11, z: -3.5 },
    officePosition: { x: 2, z: -6.6 },
    color: '#31ded4',
  },
  {
    id: 'research-slot',
    name: 'Research office',
    home: 'South cottage',
    office: 'Research',
    spawn: { x: -13, z: 6.5 },
    homePosition: { x: -13, z: 6.5 },
    officePosition: { x: 0, z: -6.6 },
    color: '#ff817b',
  },
  {
    id: 'violet-slot', name: 'Violet', color: '#b88aff',
    home: 'West garden', office: 'West desk',
    spawn: { x: -3, z: 0 }, homePosition: { x: -10, z: 6 },
    officePosition: { x: -2, z: -4 },
  },
  {
    id: 'emerald-slot', name: 'Emerald', color: '#4be08a',
    home: 'East garden', office: 'East desk',
    spawn: { x: 10, z: 7 }, homePosition: { x: 9, z: 9 },
    officePosition: { x: 2, z: -4 },
  },
  {
    id: 'guardian-slot', name: 'Black and white', color: '#eef4ff',
    home: 'South beach', office: 'South desk',
    spawn: { x: 1, z: 12 }, homePosition: { x: 4, z: 14 },
    officePosition: { x: 0, z: -4 },
  },
] as const;
export const qualityPresets = {
  economy: { pixelRatio: 0.8, shadows: false, maxFps: 30, waves: false },
  balanced: { pixelRatio: 1, shadows: true, maxFps: 60, waves: true },
  quality: { pixelRatio: 1.8, shadows: true, maxFps: 60, waves: true },
} as const;
