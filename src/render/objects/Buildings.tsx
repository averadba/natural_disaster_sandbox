import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { BuildingSpec, World } from '../../engine/environment/types';
import { damageState } from '../../engine/damage/damageModel';
import { runtime } from '../../simulation/runtime';
import { useUi } from '../../state/uiStore';
import { createBuildingMaterial } from '../materials/buildingMaterial';
import { houseGeometry, unitBox } from './geometries';

/** Visual height factor and colour darkening per damage state (visual approximation of collapse). */
const STATE_HEIGHT = [1, 1, 1, 0.9, 0.5, 0.1];
const STATE_SHADE = [1, 0.93, 0.84, 0.72, 0.64, 0.75];
const STATE_COLORS = [0x22c55e, 0xeab308, 0xf97316, 0xef4444, 0x991b1b, 0x3f3f46];
const RUBBLE = new THREE.Color(0x9a8f80);

interface Group {
  specs: BuildingSpec[];
  /** Index into world.buildings for each instance. */
  worldIndex: number[];
}

function useInstanced(group: Group, geometry: THREE.BufferGeometry, material: THREE.Material, castShadow: boolean) {
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(geometry, material, Math.max(1, group.specs.length));
    m.count = group.specs.length;
    m.castShadow = castShadow;
    m.receiveShadow = true;
    const mat = new THREE.Matrix4();
    const c = new THREE.Color();
    group.specs.forEach((b, i) => {
      mat.makeScale(b.w, b.h, b.d).setPosition(b.x, b.baseY, b.z);
      m.setMatrixAt(i, mat);
      m.setColorAt(i, c.setHex(b.color));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    return m;
  }, [group, geometry, material, castShadow]);
  useEffect(() => () => mesh.dispose(), [mesh]);
  return mesh;
}

interface Props {
  world: World;
  castShadow: boolean;
  night: number;
}

export function Buildings({ world, castShadow, night }: Props) {
  const groups = useMemo(() => {
    const boxes: Group = { specs: [], worldIndex: [] };
    const houses: Group = { specs: [], worldIndex: [] };
    world.buildings.forEach((b, i) => {
      const g = b.type === 'house' ? houses : boxes;
      g.specs.push(b);
      g.worldIndex.push(i);
    });
    return { boxes, houses };
  }, [world]);

  const boxGeom = useMemo(() => unitBox(), []);
  const houseGeom = useMemo(() => houseGeometry(), []);
  const boxMat = useMemo(() => createBuildingMaterial({ wallTop: 1, floorHeight: 3.6, windowWidth: 3.2 }), []);
  const houseMat = useMemo(() => createBuildingMaterial({ wallTop: 0.68, floorHeight: 3.0, windowWidth: 3.0 }), []);
  useEffect(() => () => { boxGeom.dispose(); houseGeom.dispose(); boxMat.dispose(); houseMat.dispose(); }, [boxGeom, houseGeom, boxMat, houseMat]);

  const boxMesh = useInstanced(groups.boxes, boxGeom, boxMat, castShadow);
  const houseMesh = useInstanced(groups.houses, houseGeom, houseMat, castShadow);

  useEffect(() => {
    boxMat.userData.uNight.value = night;
    houseMat.userData.uNight.value = night;
  }, [night, boxMat, houseMat]);

  const anim = useMemo(() => new Float32Array(world.buildings.length).fill(1), [world]);
  const lastVersion = useRef(-1);
  const lastStatus = useRef(false);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), c: new THREE.Color(), q: new THREE.Quaternion(), s: new THREE.Vector3(), p: new THREE.Vector3(), e: new THREE.Euler() }), []);

  useFrame((_, delta) => {
    boxMat.userData.uNight.value = houseMat.userData.uNight.value = Math.max(night, Math.min(1, Math.max(0, runtime.dim - 0.35) * 2));
    const damage = runtime.buildingDamage;
    const showStatus = useUi.getState().showBuildingStatus || useUi.getState().overlay === 'damage';
    const versionChanged = runtime.snapshotVersion !== lastVersion.current || showStatus !== lastStatus.current;
    let animating = false;
    if (!damage || damage.length !== world.buildings.length) {
      if (runtime.snapshotVersion !== lastVersion.current) {
        anim.fill(1);
        lastVersion.current = runtime.snapshotVersion;
      }
      return;
    }
    const update = (mesh: THREE.InstancedMesh, group: Group) => {
      let dirty = false;
      for (let i = 0; i < group.specs.length; i++) {
        const wi = group.worldIndex[i];
        const st = damageState(damage[wi]);
        const target = STATE_HEIGHT[st];
        const cur = anim[wi];
        if (Math.abs(cur - target) > 0.002) {
          // Collapse animates over ~1.5 s; the restored state (reset) is immediate.
          anim[wi] = target > cur ? target : Math.max(target, cur - delta * 0.6);
          animating = true;
        } else if (!versionChanged) continue;
        const b = group.specs[i];
        const f = anim[wi];
        const tilt = st >= 3 && st < 5 ? 0.05 * ((wi % 3) - 1) : 0;
        tmp.e.set(tilt, 0, tilt * 0.6);
        tmp.q.setFromEuler(tmp.e);
        tmp.s.set(b.w * (st === 5 ? 1.25 : 1), Math.max(0.6, b.h * f), b.d * (st === 5 ? 1.25 : 1));
        tmp.p.set(b.x, b.baseY, b.z);
        tmp.m.compose(tmp.p, tmp.q, tmp.s);
        mesh.setMatrixAt(i, tmp.m);
        if (showStatus) tmp.c.setHex(STATE_COLORS[st]);
        else {
          tmp.c.setHex(b.color).multiplyScalar(STATE_SHADE[st]);
          if (st === 5) tmp.c.lerp(RUBBLE, 0.7);
        }
        mesh.setColorAt(i, tmp.c);
        dirty = true;
      }
      if (dirty) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    };
    if (versionChanged || animating || anim.some((v, i) => Math.abs(v - STATE_HEIGHT[damageState(damage[i])]) > 0.002)) {
      update(boxMesh, groups.boxes);
      update(houseMesh, groups.houses);
    }
    lastVersion.current = runtime.snapshotVersion;
    lastStatus.current = showStatus;
  });

  return (
    <group>
      <primitive object={boxMesh} />
      <primitive object={houseMesh} />
    </group>
  );
}
