import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SimWorld } from '../../engine/environment/rasterize';
import { damageState } from '../../engine/damage/damageModel';
import { runtime } from '../../simulation/runtime';
import { useUi, type OverlayMode } from '../../state/uiStore';
import { ASH_OVERLAY_MAX, elevationColor, turbo, ZONE_COLORS } from './colormaps';

const DAMAGE_RGB: [number, number, number][] = [
  [0.13, 0.77, 0.37],
  [0.92, 0.7, 0.03],
  [0.98, 0.45, 0.09],
  [0.94, 0.27, 0.27],
  [0.6, 0.1, 0.1],
  [0.25, 0.25, 0.28],
];

interface Props {
  simWorld: SimWorld;
}

/**
 * Analytical ground overlays draped over the terrain: elevation, peak inundation depth,
 * structural damage heat map, and impact zones. Uses an RGBA texture at simulation resolution.
 */
export function GroundOverlay({ simWorld }: Props) {
  const { n, dx, size } = simWorld.grid;
  const texture = useMemo(() => {
    const t = new THREE.DataTexture(new Uint8Array(n * n * 4), n, n, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }, [n]);
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(size - dx, size - dx, n - 1, n - 1);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const i = Math.round((pos.getX(v) + size / 2) / dx - 0.5);
      const j = Math.round((pos.getZ(v) + size / 2) / dx - 0.5);
      const k = Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i));
      pos.setY(v, Math.max(simWorld.bed[k], -0.2) + 0.6);
      uv.setXY(v, (i + 0.5) / n, (j + 0.5) / n);
    }
    g.computeVertexNormals();
    return g;
  }, [simWorld, n, dx, size]);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), [texture]);
  useEffect(() => () => { texture.dispose(); geometry.dispose(); material.dispose(); }, [texture, geometry, material]);

  const meshRef = useRef<THREE.Mesh>(null);
  const state = useRef({ mode: 'none' as OverlayMode, version: -1 });

  const paint = (mode: OverlayMode) => {
    const data = texture.image.data as Uint8Array;
    const N = n * n;
    const put = (k: number, c: [number, number, number], a: number) => {
      data[k * 4] = c[0] * 255;
      data[k * 4 + 1] = c[1] * 255;
      data[k * 4 + 2] = c[2] * 255;
      data[k * 4 + 3] = a * 255;
    };
    if (mode === 'elevation') {
      for (let k = 0; k < N; k++) put(k, elevationColor(simWorld.terrain[k]), 1);
    } else if (mode === 'zones') {
      for (let k = 0; k < N; k++) put(k, ZONE_COLORS[simWorld.zone[k]], simWorld.zone[k] === 0 ? 0.35 : 0.85);
    } else if (mode === 'maxDepth') {
      const md = runtime.maxDepth;
      for (let k = 0; k < N; k++) {
        const v = md ? md[k] : 0;
        const onLand = simWorld.land[k] === 1;
        if (!onLand || v < 0.1) put(k, [0, 0, 0], 0);
        else put(k, turbo(Math.min(1, v / 8)), 0.9);
      }
    } else if (mode === 'ash') {
      const ash = runtime.ash;
      for (let k = 0; k < N; k++) {
        const v = ash && ash.length === N ? ash[k] : 0;
        if (v < 0.005 || !simWorld.land[k]) put(k, [0, 0, 0], 0);
        else put(k, turbo(Math.min(1, v / ASH_OVERLAY_MAX)), 0.9);
      }
    } else if (mode === 'damage') {
      data.fill(0);
      const dmg = runtime.buildingDamage;
      if (dmg) {
        // Splat each building's damage state onto its footprint and neighbourhood (heat map).
        const acc = new Float32Array(N);
        const w = new Float32Array(N);
        simWorld.buildings.forEach((b, bi) => {
          const st = damageState(dmg[bi] ?? 0);
          const c0 = b.cells[0];
          const ci = c0 % n;
          const cj = Math.floor(c0 / n);
          const r = 3;
          for (let dj = -r; dj <= r; dj++) {
            for (let di = -r; di <= r; di++) {
              const ii = ci + di;
              const jj = cj + dj;
              if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
              const k = jj * n + ii;
              const fall = Math.max(0, 1 - Math.hypot(di, dj) / (r + 0.5));
              acc[k] = Math.max(acc[k], st * fall);
              w[k] = Math.max(w[k], fall);
            }
          }
        });
        for (let k = 0; k < N; k++) {
          if (w[k] <= 0) continue;
          const s = Math.min(5, Math.round(acc[k] / Math.max(0.2, w[k])));
          put(k, DAMAGE_RGB[s], 0.85 * w[k]);
        }
      }
    }
    texture.needsUpdate = true;
  };

  useFrame(() => {
    const ui = useUi.getState();
    const mode = ui.overlay;
    const ground = mode === 'elevation' || mode === 'zones' || mode === 'maxDepth' || mode === 'damage' || mode === 'ash';
    if (meshRef.current) meshRef.current.visible = ground;
    material.opacity = ui.overlayOpacity;
    if (!ground) {
      state.current.mode = mode;
      return;
    }
    const version = mode === 'maxDepth' ? runtime.maxDepthVersion : mode === 'ash' ? runtime.ashVersion : mode === 'damage' ? Math.floor(runtime.snapshotVersion / 15) : 0;
    if (mode !== state.current.mode || version !== state.current.version) {
      paint(mode);
      state.current.mode = mode;
      state.current.version = version;
    }
  });

  return <mesh ref={meshRef} geometry={geometry} material={material} renderOrder={3} visible={false} />;
}
