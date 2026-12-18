import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { controller } from '../../simulation/controller';
import { renderStats } from '../camera/cameraBridge';
import { useSettings, type QualityPreset } from '../../state/settingsStore';
import { useSim } from '../../state/simStore';

const ORDER: QualityPreset[] = ['low', 'medium', 'high', 'ultra'];

/**
 * Per-frame housekeeping: pumps the simulation, gathers renderer statistics for the
 * diagnostics overlay, and derives an automatic quality recommendation from measured FPS.
 */
export function FrameProbe() {
  const { gl, scene } = useThree();
  const acc = useRef({ frames: 0, time: 0, objTimer: 0, perfFrames: 0, perfTime: 0, recommended: false });

  useFrame((_, delta) => {
    controller.pump(delta);
    const info = gl.info;
    renderStats.calls = info.render.calls;
    renderStats.triangles = info.render.triangles;
    renderStats.geometries = info.memory.geometries;
    renderStats.textures = info.memory.textures;
    const a = acc.current;
    a.frames++;
    a.time += delta;
    if (a.time >= 0.5) {
      renderStats.fps = a.frames / a.time;
      renderStats.frameMs = (a.time / a.frames) * 1000;
      a.frames = 0;
      a.time = 0;
    }
    a.objTimer += delta;
    if (a.objTimer > 1) {
      a.objTimer = 0;
      let count = 0;
      scene.traverseVisible((o) => {
        if (o instanceof THREE.InstancedMesh) count += o.count;
        else if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints) count += 1;
      });
      renderStats.objects = count;
    }
    // Quality recommendation: measure ~6 s of rendering while the simulation runs.
    if (!a.recommended && useSim.getState().status === 'running') {
      a.perfFrames++;
      a.perfTime += delta;
      if (a.perfTime > 6) {
        a.recommended = true;
        const fps = a.perfFrames / a.perfTime;
        const s = useSettings.getState();
        const cur = s.graphics.preset === 'custom' ? 'medium' : s.graphics.preset;
        const idx = ORDER.indexOf(cur);
        let rec: QualityPreset = cur;
        if (fps < 26 && idx > 0) rec = ORDER[idx - 1];
        else if (fps > 57 && idx < ORDER.length - 1) rec = ORDER[idx + 1];
        s.setRecommendation(rec === cur ? null : rec, Math.round(fps));
        if (rec !== cur) useSim.getState().pushToast(`Measured ~${Math.round(fps)} FPS — the "${rec}" graphics preset is recommended (Graphics menu).`, 'info');
      }
    }
  });
  return null;
}
