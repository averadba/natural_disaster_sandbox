import { create } from 'zustand';
import type { TimelineMarker } from '../disasters/types';
import type { SimMetrics, SeriesPoint } from '../engine/analytics/metrics';

export type SimStatus = 'generating' | 'ready' | 'running' | 'paused' | 'completed' | 'error';

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'warn' | 'danger' | 'success';
}

interface SimState {
  status: SimStatus;
  time: number;
  speed: number;
  duration: number;
  metrics: SimMetrics | null;
  series: SeriesPoint[];
  markers: TimelineMarker[];
  dt: number;
  error: string | null;
  worldVersion: number;
  runId: number;
  computeMs: number;
  usingWorker: boolean;
  toasts: Toast[];
  setStatus: (s: SimStatus) => void;
  setSpeed: (v: number) => void;
  pushToast: (text: string, tone?: Toast['tone']) => void;
  dismissToast: (id: number) => void;
}

let toastId = 1;

export const useSim = create<SimState>((set) => ({
  status: 'generating',
  time: 0,
  speed: 2,
  duration: 480,
  metrics: null,
  series: [],
  markers: [],
  dt: 0,
  error: null,
  worldVersion: 0,
  runId: 0,
  computeMs: 0,
  usingWorker: true,
  toasts: [],
  setStatus: (status) => set({ status }),
  setSpeed: (speed) => set({ speed }),
  pushToast: (text, tone = 'info') => {
    const id = toastId++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
