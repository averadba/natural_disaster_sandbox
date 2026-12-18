import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SimWorld } from '../../engine/environment/rasterize';
import { runtime } from '../../simulation/runtime';
import { useUi } from '../../state/uiStore';
import { coneArrow } from '../objects/geometries';
import { turbo } from './colormaps';

/** Instanced arrows showing simulated flow direction and speed on a sub-sampled grid. */
export function FlowVectors({ simWorld }: { simWorld: SimWorld }) {
  const { n, dx, size } = simWorld.grid;
  const stride = Math.max(2, Math.round(n / 48));
  const count = Math.ceil(n / stride) ** 2;
  const mesh = useMemo(() => {
    const g = coneArrow();
    const m = new THREE.MeshBasicMaterial({ toneMapped: false });
    const im = new THREE.InstancedMesh(g, m, count);
    im.count = 0;
    im.frustumCulled = false;
    return im;
  }, [count]);
  useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); mesh.dispose(); }, [mesh]);
  const last = useRef(-1);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), p: new THREE.Vector3(), c: new THREE.Color(), up: new THREE.Vector3(0, 1, 0) }), []);

  useFrame(() => {
    const show = useUi.getState().showFlowVectors;
    mesh.visible = show;
    if (!show) return;
    const snap = runtime.snapshot;
    if (!snap || snap.n !== n || runtime.snapshotVersion === last.current) return;
    last.current = runtime.snapshotVersion;
    const f = snap.field;
    let c = 0;
    for (let j = 0; j < n; j += stride) {
      for (let i = 0; i < n; i += stride) {
        const k = j * n + i;
        const h = f[k * 4 + 1];
        const u = f[k * 4 + 2];
        const v = f[k * 4 + 3];
        const sp = Math.hypot(u, v);
        if (h < 0.15 || sp < 0.4) continue;
        const len = Math.min(3, 0.6 + sp / 4) * dx * 0.45;
        tmp.p.set(-size / 2 + (i + 0.5) * dx, f[k * 4] + 0.8, -size / 2 + (j + 0.5) * dx);
        tmp.q.setFromAxisAngle(tmp.up, Math.atan2(u, v));
        tmp.s.set(len * 0.6, len * 0.6, len);
        tmp.m.compose(tmp.p, tmp.q, tmp.s);
        mesh.setMatrixAt(c, tmp.m);
        const [r, g, b] = turbo(Math.min(1, sp / 12));
        mesh.setColorAt(c, tmp.c.setRGB(r, g, b));
        c++;
      }
    }
    mesh.count = c;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return <primitive object={mesh} />;
}
