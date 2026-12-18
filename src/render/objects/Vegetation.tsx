import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { TreeKind, World } from '../../engine/environment/types';
import { runtime } from '../../simulation/runtime';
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
  const mats = useMemo(
    () => ({
      trunk: new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 1 }),
      crown: new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }),
      palm: new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }),
    }),
    [],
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
    return (i: number, visible: boolean, lean: number) => {
      const t = trees[i];
      const s = visible ? 1 : 0;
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
        m.makeRotationY(i * 2.39).scale(new THREE.Vector3(s * t.height * 0.42, s * t.height * 0.42, s * t.height * 0.42));
        m.setPosition(t.x + lx * trunkH, t.baseY + trunkH, t.z - lz * trunkH);
      } else if (t.kind === 'conifer') {
        m.makeScale(s * t.height * 0.5, s * t.height * 0.75, s * t.height * 0.5);
        m.setPosition(t.x + lx * trunkH, t.baseY + t.height * 0.3, t.z - lz * trunkH);
      } else {
        m.makeRotationY(i).scale(new THREE.Vector3(s * t.height * 0.75, s * t.height * 0.62, s * t.height * 0.75));
        m.setPosition(t.x + lx * trunkH, t.baseY + t.height * 0.62, t.z - lz * trunkH);
      }
      crown.setMatrixAt(slot, m);
      const pal = CROWN_COLORS[t.kind];
      crown.setColorAt(slot, c.setHex(pal[i % pal.length]).multiplyScalar(lean > 0 ? 0.8 : 1));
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

  const last = useRef<Uint8Array | null>(null);
  useFrame(() => {
    const snap = runtime.snapshot;
    if (!snap || snap.treeState.length !== trees.length || snap.treeState === last.current) return;
    const prev = last.current;
    last.current = snap.treeState;
    let dirty = false;
    for (let i = 0; i < trees.length; i++) {
      const s = snap.treeState[i];
      if (prev && prev[i] === s) continue;
      if (!prev && s === 0) continue;
      place(i, s !== 2, s === 1 ? 0.12 : 0);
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
