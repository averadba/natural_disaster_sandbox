import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { World } from '../../engine/environment/types';

interface Props {
  world: World;
  night: number;
  castShadow: boolean;
}

/** Static infrastructure: seawalls, bridges and streetlights (instanced). */
export function StaticProps({ world, night, castShadow }: Props) {
  const res = useMemo(() => {
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xb6b0a2, roughness: 0.9 });
    const walls = new THREE.InstancedMesh(box, wallMat, Math.max(1, world.barriers.length));
    walls.count = world.barriers.length;
    walls.castShadow = castShadow;
    walls.receiveShadow = true;
    const m = new THREE.Matrix4();
    world.barriers.forEach((b, i) => {
      const len = Math.hypot(b.x2 - b.x1, b.z2 - b.z1) + 0.6;
      const yaw = Math.atan2(b.x2 - b.x1, b.z2 - b.z1);
      m.makeRotationY(yaw).scale(new THREE.Vector3(b.thickness, b.height + 0.5, len));
      m.setPosition((b.x1 + b.x2) / 2, b.baseY, (b.z1 + b.z2) / 2);
      walls.setMatrixAt(i, m);
    });
    walls.computeBoundingSphere();

    const deckMat = new THREE.MeshStandardMaterial({ color: 0x8d8a83, roughness: 0.85 });
    const decks = new THREE.InstancedMesh(box, deckMat, Math.max(1, world.bridges.length * 3));
    decks.count = world.bridges.length * 3;
    decks.castShadow = castShadow;
    world.bridges.forEach((b, i) => {
      m.makeScale(b.w, 0.9, b.d).setPosition(b.x, b.deckY - 0.9, b.z);
      decks.setMatrixAt(i * 3, m);
      m.makeScale(b.w, 1.1, 0.4).setPosition(b.x, b.deckY, b.z - b.d / 2 + 0.2);
      decks.setMatrixAt(i * 3 + 1, m);
      m.makeScale(b.w, 1.1, 0.4).setPosition(b.x, b.deckY, b.z + b.d / 2 - 0.2);
      decks.setMatrixAt(i * 3 + 2, m);
    });
    decks.computeBoundingSphere();

    const poleGeom = new THREE.CylinderGeometry(0.09, 0.12, 7, 4).translate(0, 3.5, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.6, metalness: 0.6 });
    const poles = new THREE.InstancedMesh(poleGeom, poleMat, Math.max(1, world.streetlights.length));
    poles.count = world.streetlights.length;
    const lampGeom = new THREE.BoxGeometry(0.5, 0.2, 0.9).translate(0, 7, 0);
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xdedad0, emissive: new THREE.Color(1, 0.8, 0.5), emissiveIntensity: 0 });
    const lamps = new THREE.InstancedMesh(lampGeom, lampMat, Math.max(1, world.streetlights.length));
    lamps.count = world.streetlights.length;
    world.streetlights.forEach((s, i) => {
      m.makeTranslation(s.x, s.baseY, s.z);
      poles.setMatrixAt(i, m);
      lamps.setMatrixAt(i, m);
    });
    poles.computeBoundingSphere();
    lamps.computeBoundingSphere();
    return { walls, decks, poles, lamps, lampMat, disposables: [box, wallMat, deckMat, poleGeom, poleMat, lampGeom, lampMat] };
  }, [world, castShadow]);

  useEffect(() => {
    res.lampMat.emissiveIntensity = night * 3;
  }, [night, res]);

  useEffect(
    () => () => {
      [res.walls, res.decks, res.poles, res.lamps].forEach((x) => x.dispose());
      res.disposables.forEach((d) => d.dispose());
    },
    [res],
  );

  return (
    <group>
      <primitive object={res.walls} />
      <primitive object={res.decks} />
      <primitive object={res.poles} />
      <primitive object={res.lamps} />
    </group>
  );
}
