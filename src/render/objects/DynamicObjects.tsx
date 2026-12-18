import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { World } from '../../engine/environment/types';
import { FLOATING_STRIDE, FloatKind } from '../../engine/debris/floatingObjects';
import { runtime } from '../../simulation/runtime';
import { carGeometry } from './geometries';

const MATERIAL_DEBRIS_COLORS = [0x8a6a48, 0x9b8f80, 0x7d8590, 0xa8a49c]; // wood, masonry, steel, concrete

interface Props {
  world: World;
  debrisLimit: number;
  castShadow: boolean;
}

/**
 * Vehicles (parked → displaced), floating building fragments and uprooted trees.
 * Positions of displaced objects come from the simulation's floating-object buffer.
 */
export function DynamicObjects({ world, debrisLimit, castShadow }: Props) {
  const vehicles = world.vehicles;
  const vehicleIndex = useMemo(() => new Map(vehicles.map((v, i) => [v.id, i])), [vehicles]);
  const treeIndex = useMemo(() => new Map(world.trees.map((t, i) => [t.id, i])), [world.trees]);

  const res = useMemo(() => {
    const carGeom = carGeometry();
    const carMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.4 });
    const cars = new THREE.InstancedMesh(carGeom, carMat, Math.max(1, vehicles.length));
    cars.count = vehicles.length;
    cars.castShadow = castShadow;
    const fragGeom = new THREE.BoxGeometry(1, 0.35, 0.7);
    const fragMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    const frags = new THREE.InstancedMesh(fragGeom, fragMat, Math.max(1, debrisLimit));
    frags.count = 0;
    frags.frustumCulled = false;
    const logGeom = new THREE.CylinderGeometry(0.18, 0.25, 1, 5).rotateZ(Math.PI / 2);
    const logMat = new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 1 });
    const logs = new THREE.InstancedMesh(logGeom, logMat, Math.max(1, debrisLimit));
    logs.count = 0;
    logs.frustumCulled = false;
    const leafGeom = new THREE.IcosahedronGeometry(0.5, 0);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x46702e, roughness: 0.9, flatShading: true });
    const leaves = new THREE.InstancedMesh(leafGeom, leafMat, Math.max(1, debrisLimit));
    leaves.count = 0;
    leaves.frustumCulled = false;
    return { cars, frags, logs, leaves, disposables: [carGeom, carMat, fragGeom, fragMat, logGeom, logMat, leafGeom, leafMat] };
  }, [vehicles, debrisLimit, castShadow]);

  const parked = useMemo(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    return (i: number) => {
      const v = vehicles[i];
      const s = v.kind === 'truck' ? 1.35 : 1;
      m.makeRotationY(v.yaw).scale(new THREE.Vector3(s, s * (v.kind === 'truck' ? 1.3 : 1), s * (v.kind === 'truck' ? 1.5 : 1)));
      m.setPosition(v.x, v.baseY, v.z);
      res.cars.setMatrixAt(i, m);
      res.cars.setColorAt(i, c.setHex(v.color));
    };
  }, [vehicles, res]);

  useEffect(() => {
    for (let i = 0; i < vehicles.length; i++) parked(i);
    res.cars.instanceMatrix.needsUpdate = true;
    if (res.cars.instanceColor) res.cars.instanceColor.needsUpdate = true;
    res.cars.computeBoundingSphere();
    return () => {
      res.cars.dispose();
      res.frags.dispose();
      res.logs.dispose();
      res.leaves.dispose();
      res.disposables.forEach((d) => d.dispose());
    };
  }, [vehicles, parked, res]);

  const lastVersion = useRef(-1);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color() }), []);
  const wasDisplaced = useRef<Uint8Array | null>(null);

  useFrame(() => {
    const snap = runtime.snapshot;
    if (!snap || runtime.snapshotVersion === lastVersion.current) return;
    lastVersion.current = runtime.snapshotVersion;
    // Restore parked vehicles after a reset.
    if (snap.vehicleState.length === vehicles.length) {
      const prev = wasDisplaced.current;
      let restored = false;
      for (let i = 0; i < vehicles.length; i++) {
        if (prev && prev[i] && !snap.vehicleState[i]) {
          parked(i);
          restored = true;
        }
      }
      wasDisplaced.current = snap.vehicleState;
      if (restored) res.cars.instanceMatrix.needsUpdate = true;
    }
    const d = snap.floating;
    let nf = 0;
    let nl = 0;
    let carsDirty = false;
    const { m, q, e, p, s, c } = tmp;
    for (let i = 0; i < snap.floatingCount; i++) {
      const o = i * FLOATING_STRIDE;
      const kind = d[o + 5] as FloatKind;
      const ref = d[o + 6];
      const size = d[o + 7];
      p.set(d[o], d[o + 1], d[o + 2]);
      e.set(d[o + 4], d[o + 3], d[o + 4] * 0.7);
      q.setFromEuler(e);
      if (kind === FloatKind.Vehicle) {
        const vi = vehicleIndex.get(ref);
        if (vi === undefined) continue;
        s.set(1, 1, 1);
        m.compose(p, q, s);
        res.cars.setMatrixAt(vi, m);
        carsDirty = true;
      } else if (kind === FloatKind.Tree) {
        const ti = treeIndex.get(ref);
        const h = ti !== undefined ? world.trees[ti].height : size;
        s.set(h * 0.8, 1.6, 1.6);
        m.compose(p, q, s);
        res.logs.setMatrixAt(nl, m);
        const off = new THREE.Vector3(h * 0.45, 0.6, 0).applyQuaternion(q);
        s.set(h * 0.5, h * 0.35, h * 0.5);
        m.compose(p.clone().add(off), q, s);
        res.leaves.setMatrixAt(nl, m);
        nl++;
      } else {
        s.set(size * 1.6, size * 0.8, size);
        m.compose(p, q, s);
        res.frags.setMatrixAt(nf, m);
        res.frags.setColorAt(nf, c.setHex(MATERIAL_DEBRIS_COLORS[Math.max(0, Math.min(3, ref | 0))]));
        nf++;
      }
    }
    res.frags.count = nf;
    res.logs.count = nl;
    res.leaves.count = nl;
    if (nf) {
      res.frags.instanceMatrix.needsUpdate = true;
      if (res.frags.instanceColor) res.frags.instanceColor.needsUpdate = true;
    }
    if (nl) {
      res.logs.instanceMatrix.needsUpdate = true;
      res.leaves.instanceMatrix.needsUpdate = true;
    }
    if (carsDirty) res.cars.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <primitive object={res.cars} />
      <primitive object={res.frags} />
      <primitive object={res.logs} />
      <primitive object={res.leaves} />
    </group>
  );
}
