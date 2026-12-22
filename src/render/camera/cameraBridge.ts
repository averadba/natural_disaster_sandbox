import * as THREE from 'three';

/** Initial camera placement: over the sea, looking at the coast. */
export const DEFAULT_VIEW = { position: new THREE.Vector3(-560, 330, -860), target: new THREE.Vector3(40, 0, -140) };

/** Farther out, with the summit and the lower column in frame. */
export const VOLCANO_VIEW = { position: new THREE.Vector3(-760, 330, -1080), target: new THREE.Vector3(20, 150, 120) };

/** Non-reactive handles to the live camera, controls and canvas for UI actions (save view, screenshot, record). */
export const cameraBridge = {
  camera: null as THREE.PerspectiveCamera | null,
  target: null as THREE.Vector3 | null,
  canvas: null as HTMLCanvasElement | null,
  gl: null as THREE.WebGLRenderer | null,
};

export const renderStats = {
  fps: 0,
  frameMs: 0,
  calls: 0,
  triangles: 0,
  objects: 0,
  geometries: 0,
  textures: 0,
};
