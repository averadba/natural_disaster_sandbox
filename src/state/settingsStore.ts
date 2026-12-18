import { create } from 'zustand';
import { loadJSON, saveJSON, STORAGE_KEYS } from '../persistence/storage';

export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';

export interface GraphicsSettings {
  preset: QualityPreset | 'custom';
  /** Upper bound on device pixel ratio. */
  pixelRatio: number;
  /** Render resolution scale (0.5–1). */
  renderScale: number;
  shadows: 'off' | 'low' | 'high';
  /** Water simulation grid cells per side. */
  waterGrid: number;
  waterQuality: 'basic' | 'standard' | 'high';
  /** Ground texture resolution (px). */
  textureSize: number;
  particleDensity: number;
  debrisLimit: number;
  drawDistance: number;
  antialias: boolean;
  atmosphere: boolean;
}

export interface AtmosphereSettings {
  /** Hour of day, 5–20. */
  timeOfDay: number;
  weather: 'clear' | 'cloudy' | 'stormy';
  fogDensity: number;
}

export interface AudioSettings {
  master: number;
  ambient: number;
  effects: number;
  muted: boolean;
}

export const QUALITY_PRESETS: Record<QualityPreset, Omit<GraphicsSettings, 'preset'>> = {
  low: { pixelRatio: 1, renderScale: 0.75, shadows: 'off', waterGrid: 112, waterQuality: 'basic', textureSize: 1024, particleDensity: 0.3, debrisLimit: 200, drawDistance: 3000, antialias: false, atmosphere: false },
  medium: { pixelRatio: 1.25, renderScale: 1, shadows: 'low', waterGrid: 144, waterQuality: 'standard', textureSize: 2048, particleDensity: 0.6, debrisLimit: 450, drawDistance: 5000, antialias: true, atmosphere: true },
  high: { pixelRatio: 1.75, renderScale: 1, shadows: 'high', waterGrid: 176, waterQuality: 'high', textureSize: 2048, particleDensity: 0.85, debrisLimit: 800, drawDistance: 7000, antialias: true, atmosphere: true },
  ultra: { pixelRatio: 2, renderScale: 1, shadows: 'high', waterGrid: 224, waterQuality: 'high', textureSize: 4096, particleDensity: 1, debrisLimit: 1400, drawDistance: 9000, antialias: true, atmosphere: true },
};

interface SettingsState {
  graphics: GraphicsSettings;
  atmosphere: AtmosphereSettings;
  audio: AudioSettings;
  diagnostics: boolean;
  /** Automatic quality recommendation from measured performance (not persisted). */
  recommended: QualityPreset | null;
  measuredFps: number | null;
  setRecommendation: (p: QualityPreset | null, fps: number | null) => void;
  setGraphics: (patch: Partial<GraphicsSettings>) => void;
  applyPreset: (p: QualityPreset) => void;
  setAtmosphere: (patch: Partial<AtmosphereSettings>) => void;
  setAudio: (patch: Partial<AudioSettings>) => void;
  setDiagnostics: (v: boolean) => void;
}

interface Persisted {
  graphics: GraphicsSettings;
  atmosphere: AtmosphereSettings;
  audio: AudioSettings;
  diagnostics: boolean;
}

const defaults: Persisted = {
  graphics: { preset: 'medium', ...QUALITY_PRESETS.medium },
  atmosphere: { timeOfDay: 15.5, weather: 'clear', fogDensity: 0.35 },
  audio: { master: 0.7, ambient: 0.6, effects: 0.8, muted: true },
  diagnostics: false,
};

const stored = loadJSON<Partial<Persisted>>(STORAGE_KEYS.settings, {});
const initial: Persisted = {
  graphics: { ...defaults.graphics, ...(stored.graphics ?? {}) },
  atmosphere: { ...defaults.atmosphere, ...(stored.atmosphere ?? {}) },
  audio: { ...defaults.audio, ...(stored.audio ?? {}) },
  diagnostics: stored.diagnostics ?? false,
};

export const useSettings = create<SettingsState>((set) => ({
  ...initial,
  recommended: null,
  measuredFps: null,
  setRecommendation: (recommended, measuredFps) => set({ recommended, measuredFps }),
  setGraphics: (patch) => set((s) => ({ graphics: { ...s.graphics, ...patch, preset: patch.preset ?? 'custom' } })),
  applyPreset: (p) => set(() => ({ graphics: { preset: p, ...QUALITY_PRESETS[p] } })),
  setAtmosphere: (patch) => set((s) => ({ atmosphere: { ...s.atmosphere, ...patch } })),
  setAudio: (patch) => set((s) => ({ audio: { ...s.audio, ...patch } })),
  setDiagnostics: (v) => set({ diagnostics: v }),
}));

useSettings.subscribe((s) => {
  saveJSON(STORAGE_KEYS.settings, { graphics: s.graphics, atmosphere: s.atmosphere, audio: s.audio, diagnostics: s.diagnostics });
});
