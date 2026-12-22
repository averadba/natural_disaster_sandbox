import { create } from 'zustand';
import { loadJSON, saveJSON, STORAGE_KEYS } from '../persistence/storage';

export type OverlayMode = 'none' | 'depth' | 'velocity' | 'elevation' | 'maxDepth' | 'damage' | 'zones' | 'lava' | 'ash';
export type CameraMode = 'orbit' | 'cinematic' | 'topdown' | 'street' | 'aerial' | 'wave' | 'firstperson';
export type ModalId = 'help' | 'scenarios' | 'compare' | 'settings' | 'graphics' | null;

export interface SavedView {
  id: string;
  name: string;
  position: [number, number, number];
  target: [number, number, number];
}

interface UiState {
  leftOpen: boolean;
  rightOpen: boolean;
  overlay: OverlayMode;
  overlayOpacity: number;
  showFlowVectors: boolean;
  showInundationLine: boolean;
  showBuildingStatus: boolean;
  cameraMode: CameraMode;
  cameraSpeed: number;
  cameraResetToken: number;
  /** Requested jump to a saved view. */
  viewRequest: SavedView | null;
  savedViews: SavedView[];
  modal: ModalId;
  recording: boolean;
  setLeftOpen: (v: boolean) => void;
  setRightOpen: (v: boolean) => void;
  setOverlay: (m: OverlayMode) => void;
  setOverlayOpacity: (v: number) => void;
  toggle: (k: 'showFlowVectors' | 'showInundationLine' | 'showBuildingStatus') => void;
  setCameraMode: (m: CameraMode) => void;
  setCameraSpeed: (v: number) => void;
  resetCamera: () => void;
  requestView: (v: SavedView | null) => void;
  addView: (v: SavedView) => void;
  removeView: (id: string) => void;
  setModal: (m: ModalId) => void;
  setRecording: (v: boolean) => void;
}

const width = typeof window !== 'undefined' ? window.innerWidth : 1920;

export const useUi = create<UiState>((set) => ({
  leftOpen: width >= 1280,
  rightOpen: width >= 1100,
  overlay: 'none',
  overlayOpacity: 0.75,
  showFlowVectors: false,
  showInundationLine: false,
  showBuildingStatus: false,
  cameraMode: 'orbit',
  cameraSpeed: 1,
  cameraResetToken: 0,
  viewRequest: null,
  savedViews: loadJSON<SavedView[]>(STORAGE_KEYS.views, []),
  modal: null,
  recording: false,
  setLeftOpen: (v) => set({ leftOpen: v }),
  setRightOpen: (v) => set({ rightOpen: v }),
  setOverlay: (overlay) => set({ overlay }),
  setOverlayOpacity: (overlayOpacity) => set({ overlayOpacity }),
  toggle: (k) => set((s) => ({ [k]: !s[k] }) as Partial<UiState>),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setCameraSpeed: (cameraSpeed) => set({ cameraSpeed }),
  resetCamera: () => set((s) => ({ cameraMode: 'orbit', cameraResetToken: s.cameraResetToken + 1 })),
  requestView: (viewRequest) => set({ viewRequest, cameraMode: 'orbit' }),
  addView: (v) =>
    set((s) => {
      const savedViews = [...s.savedViews, v].slice(-12);
      saveJSON(STORAGE_KEYS.views, savedViews);
      return { savedViews };
    }),
  removeView: (id) =>
    set((s) => {
      const savedViews = s.savedViews.filter((v) => v.id !== id);
      saveJSON(STORAGE_KEYS.views, savedViews);
      return { savedViews };
    }),
  setModal: (modal) => set({ modal }),
  setRecording: (recording) => set({ recording }),
}));
