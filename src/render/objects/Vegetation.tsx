import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { TreeKind, World } from '../../engine/environment/types';
import { runtime } from '../../simulation/runtime';
import { applyWindSway, createSwayUniforms } from '../materials/windSway';
import { broadleafCrown, coniferCrown, palmCrown, trunkGeometry } from './geometries';

const CROWN_COLORS: Record<TreeKind, number[]> = {
  broadleaf: [0x3f6b2a, 0x4d7a32, 0x355e24, 0x5a8a3a],
  conifer: [0x2f5230, 0x2a4a2c, 0x375c35],
  palm: [0x5f8f3a, 0x6b9a40, 0x557f33],
};

interface Props {
  world: World;
  castShadow: boolean;
}

/** Instanced trees (trunks + three crown types). Uprooted trees are hidden here and drawn as floating debris. */
export function Vegetation({ world, castShadow }: Props) {
  const trees = world.trees;
  const geoms = useMemo(() => ({ trunk: trunkGeometry(), broadleaf: broadleafCrown(), conifer: coniferCrown(), palm: palmCrown() }), []);
  const sway = useMemo(() => createSwayUniforms(), []);
  const mats = useMemo(
    () => {
      const m = {
      trunk: new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 1 }),
      crown: new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }),
      palm: new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }),
      };
      Object.values(m).forEach((mat) => applyWindSway(mat, sway));
      return m;
    },
    [sway],
  );
  useEffect(() => () => { Object.values(geoms).forEach((g) => g.dispose()); Object.values(mats).forEach((m) => m.dispose()); }, [geoms, mats]);

  const meshes = useMemo(() => {
    const byKind: Record<TreeKind, number[]> = { broadleaf: [], conifer: [], palm: [] };
    trees.forEach((t, i) => byKind[t.kind].push(i));
    const trunk = new THREE.InstancedMesh(geoms.trunk, mats.trunk, Math.max(1, trees.length));
    trunk.count = trees.length;
    const crowns = {
      broadleaf: new THREE.InstancedMesh(geoms.broadleaf, mats.crown, Math.max(1, byKind.broadleaf.length)),
      conifer: new THREE.InstancedMesh(geoms.conifer, mats.crown, Math.max(1, byKind.conifer.length)),
      palm: new THREE.InstancedMesh(geoms.palm, mats.palm, Math.max(1, byKind.palm.length)),
    };
    (Object.keys(crowns) as TreeKind[]).forEach((k) => {
      crowns[k].count = byKind[k].length;
      crowns[k].castShadow = castShadow;
    });
    trunk.castShadow = castShadow;
    // Geometries are shared between meshes of one component only, so instance data can live on them.
    const baseY = (ids: number[]) => new THREE.InstancedBufferAttribute(Float32Array.from(ids.length ? ids : [0], (i) => trees[i]?.baseY ?? 0), 1);
    geoms.trunk.setAttribute('aBaseY', baseY(trees.map((_, i) => i)));
    (Object.keys(crowns) as TreeKind[]).forEach((k) => geoms[k].setAttribute('aBaseY', baseY(byKind[k])));
    return { trunk, crowns, byKind };
  }, [trees, geoms, mats, castShadow]);

  const crownSlot = useMemo(() => {
    const slot = new Int32Array(trees.length);
    (Object.keys(meshes.byKind) as TreeKind[]).forEach((k) => meshes.byKind[k].forEach((ti, s) => (slot[ti] = s)));
    return slot;
  }, [trees, meshes]);

  const place = useMemo(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const down = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    /** Lays a blown-down tree on the ground, pointing along (dx, dz) with some scatter. */
    const fell = (i: number, heading: number) => {
      const t = trees[i];
      const a = heading + Math.sin(i * 12.9) * 0.4;
      down.set(Math.sin(a), 0.06, Math.cos(a)).normalize();
      q.setFromUnitVectors(up, down);
      const palm = t.kind === 'palm';
      const trunkH = palm ? t.height * 0.92 : t.height * 0.45;
      const width = palm ? 1.4 : 1.8;
      m.compose(new THREE.Vector3(t.x, t.baseY + 0.3, t.z), q, new THREE.Vector3(width, trunkH, width));
      meshes.trunk.setMatrixAt(i, m);
      const along = palm ? trunkH : t.kind === 'conifer' ? t.height * 0.3 : t.height * 0.62;
      const size = palm ? [0.42, 0.42, 0.42] : t.kind === 'conifer' ? [0.4, 0.75, 0.4] : [0.55, 0.62, 0.55];
      m.compose(new THREE.Vector3(t.x + down.x * along, t.baseY + 0.3 + (palm ? 0 : t.height * 0.12), t.z + down.z * along), q, new THREE.Vector3(size[0] * t.height, size[1] * t.height, size[2] * t.height));
      meshes.crowns[t.kind].setMatrixAt(crownSlot[i], m);
    };
    return (i: number, visible: boolean, lean: number, fallHeading: number | null = null, burned = false) => {
      if (fallHeading !== null) return fell(i, fallHeading);
      const t = trees[i];
      const s = visible ? 1 : 0;
      // Fire leaves the trunk and a few charred branches.
      const c0 = burned ? 0.45 * s : s;
      const trunkH = t.kind === 'palm' ? t.height * 0.92 : t.height * 0.45;
      const lx = Math.sin(i * 1.7) * lean;
      const lz = Math.cos(i * 1.3) * lean;
      m.makeRotationFromEuler(new THREE.Euler(lz, 0, lx));
      m.scale(new THREE.Vector3(s * (t.kind === 'palm' ? 1.4 : 1.8), s * trunkH, s * (t.kind === 'palm' ? 1.4 : 1.8)));
      m.setPosition(t.x, t.baseY, t.z);
      meshes.trunk.setMatrixAt(i, m);
      const crown = meshes.crowns[t.kind];
      const slot = crownSlot[i];
      if (t.kind === 'palm') {
        m.makeRotationY(i * 2.39).scale(new THREE.Vector3(c0 * t.height * 0.42, c0 * t.height * 0.42, c0 * t.height * 0.42));
        m.setPosition(t.x + lx * trunkH, t.baseY + trunkH, t.z - lz * trunkH);
      } else if (t.kind === 'conifer') {
        m.makeScale(c0 * t.height * 0.5, s * t.height * 0.75, c0 * t.height * 0.5);
        m.setPosition(t.x + lx * trunkH, t.baseY + t.height * 0.3, t.z - lz * trunkH);
      } else {
        m.makeRotationY(i).scale(new THREE.Vector3(c0 * t.height * 0.75, c0 * t.height * 0.62, c0 * t.height * 0.75));
        m.setPosition(t.x + lx * trunkH, t.baseY + t.height * 0.62, t.z - lz * trunkH);
      }
      crown.setMatrixAt(slot, m);
      const pal = CROWN_COLORS[t.kind];
      crown.setColorAt(slot, burned ? c.setHex(0x17130f) : c.setHex(pal[i % pal.length]).multiplyScalar(lean > 0 ? 0.8 : 1));
    };
  }, [trees, meshes, crownSlot]);

  const flush = () => {
    meshes.trunk.instanceMatrix.needsUpdate = true;
    (Object.values(meshes.crowns) as THREE.InstancedMesh[]).forEach((c) => {
      c.instanceMatrix.needsUpdate = true;
      if (c.instanceColor) c.instanceColor.needsUpdate = true;
      c.computeBoundingSphere();
    });
    meshes.trunk.computeBoundingSphere();
  };

  useEffect(() => {
    for (let i = 0; i < trees.length; i++) place(i, true, 0);
    flush();
    return () => {
      meshes.trunk.dispose();
      Object.values(meshes.crowns).forEach((c) => c.dispose());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, meshes, trees]);

  const volcano = world.volcano;
  const last = useRef<Uint8Array | null>(null);
  useFrame((state) => {
    const snap = runtime.snapshot;
    const wind = snap?.weather;
    sway.uTime.value = state.clock.elapsedTime;
    sway.uWind.value.set(wind?.windX ?? 0, wind?.windZ ?? 0);
    if (!snap || snap.treeState.length !== trees.length || snap.treeState === last.current) return;
    const prev = last.current;
    last.current = snap.treeState;
    let dirty = false;
    for (let i = 0; i < trees.length; i++) {
      const s = snap.treeState[i];
      if (prev && prev[i] === s) continue;
      if (!prev && s === 0) continue;
      // Trees fall downwind in a storm and away from the vent in a pyroclastic flow.
      const heading = volcano ? Math.atan2(trees[i].x - volcano.x, trees[i].z - volcano.z) : Math.atan2(wind?.windX ?? 0, wind?.windZ ?? 1);
      place(i, s !== 2, s === 1 ? 0.12 : 0, s === 3 ? heading : null, s === 4);
      dirty = true;
    }
    if (!prev) {
      for (let i = 0; i < trees.length; i++) if (snap.treeState[i] === 0) place(i, true, 0);
      dirty = true;
    }
    if (dirty) flush();
  });

  return (
    <group>
      <primitive object={meshes.trunk} />
      <primitive object={meshes.crowns.broadleaf} />
      <primitive object={meshes.crowns.conifer} />
      <primitive object={meshes.crowns.palm} />
    </group>
  );
}
