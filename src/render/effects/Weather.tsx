import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SimWorld } from '../../engine/environment/rasterize';
import { runtime } from '../../simulation/runtime';

const FALL_SPEED = 60;

/**
 * Rain streaks around the camera. Uses the simulated storm's rain intensity and wind when
 * the disaster provides them; otherwise steady vertical rain. Visual effect only.
 */
export function Rain({ density }: { density: number }) {
  const count = Math.round(7000 * density);
  const { geometry, material } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 6);
    const tail = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const p = [(Math.random() - 0.5) * 400, Math.random() * 200, (Math.random() - 0.5) * 400];
      pos.set(p, i * 6);
      pos.set(p, i * 6 + 3);
      tail[i * 2 + 1] = 1;
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aTail', new THREE.BufferAttribute(tail, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uDrift: { value: new THREE.Vector2() }, uWind: { value: new THREE.Vector2() }, uOpacity: { value: 0 } },
      vertexShader: `
        uniform float uTime; uniform vec3 uCam; uniform vec2 uDrift; uniform vec2 uWind;
        attribute float aTail;
        varying float vFade;
        void main() {
          vec3 p = position;
          p.y = mod(p.y - uTime * ${FALL_SPEED.toFixed(1)} - uCam.y + 100.0, 200.0) - 100.0 + uCam.y;
          p.xz = mod(p.xz + uDrift - uCam.xz + 200.0, 400.0) - 200.0 + uCam.xz;
          p -= vec3(uWind.x, -${FALL_SPEED.toFixed(1)}, uWind.y) * 0.04 * aTail;
          vFade = 1.0 - 0.8 * aTail;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        uniform float uOpacity; varying float vFade;
        void main() { gl_FragColor = vec4(0.75, 0.8, 0.88, uOpacity * vFade); }`,
      transparent: true,
      depthWrite: false,
    });
    return { geometry: g, material: m };
  }, [count]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame((state, delta) => {
    const weather = runtime.snapshot?.weather;
    const u = material.uniforms;
    const wind = u.uWind.value as THREE.Vector2;
    wind.set(weather?.windX ?? 0, weather?.windZ ?? 0);
    (u.uDrift.value as THREE.Vector2).addScaledVector(wind, Math.min(delta, 0.1));
    u.uTime.value = state.clock.elapsedTime;
    u.uOpacity.value = 0.6 * Math.sqrt(weather ? weather.rain : 1);
    (u.uCam.value as THREE.Vector3).copy(state.camera.position);
  });
  return <lineSegments geometry={geometry} material={material} frustumCulled={false} renderOrder={3} />;
}

/**
 * Spray and splash particles emitted from fast, shallow flow (wave fronts and impacts).
 * Emission locations come from the simulated velocity field; particle motion is visual only.
 */
export function Spray({ simWorld, density }: { simWorld: SimWorld; density: number }) {
  const count = Math.max(0, Math.round(2400 * density));
  const { geometry, material } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aDir', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const phase = new Float32Array(count);
    for (let i = 0; i < count; i++) phase[i] = Math.random();
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        uniform float uTime;
        attribute vec3 aDir; attribute float aPhase;
        varying float vAlpha;
        void main() {
          float life = fract(uTime * 0.9 + aPhase);
          float strength = aDir.y;
          vec3 p = position + vec3(aDir.x, 0.0, aDir.z) * life * 3.0;
          p.y += strength * (life * 9.0 - life * life * 9.0);
          vAlpha = strength > 0.0 ? (1.0 - life) * 0.8 : 0.0;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(900.0 / -mv.z, 1.0, 9.0) * (0.5 + life);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = 1.0 - smoothstep(0.2, 0.5, length(c));
          if (vAlpha * d < 0.02) discard;
          gl_FragColor = vec4(0.94, 0.97, 1.0, vAlpha * d);
        }`,
      transparent: true,
      depthWrite: false,
    });
    return { geometry: g, material: m };
  }, [count]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  const last = useRef(-1);
  const { n, dx, size } = simWorld.grid;

  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.elapsedTime;
    const snap = runtime.snapshot;
    if (!snap || snap.n !== n || count === 0) return;
    if (runtime.snapshotVersion - last.current < 6 && last.current >= 0) return;
    last.current = runtime.snapshotVersion;
    const f = snap.field;
    const candidates: number[] = [];
    for (let k = 0; k < n * n; k += 1) {
      const h = f[k * 4 + 1];
      if (h < 0.2 || h > 6) continue;
      const sp = Math.hypot(f[k * 4 + 2], f[k * 4 + 3]);
      if (sp > 4.5) candidates.push(k);
    }
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    const dir = geometry.attributes.aDir as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      if (candidates.length === 0) {
        dir.setXYZ(i, 0, 0, 0);
        continue;
      }
      const k = candidates[(Math.random() * candidates.length) | 0];
      const ci = k % n;
      const cj = (k - ci) / n;
      const u = f[k * 4 + 2];
      const v = f[k * 4 + 3];
      const sp = Math.hypot(u, v);
      pos.setXYZ(i, -size / 2 + (ci + Math.random()) * dx, f[k * 4] + 0.2, -size / 2 + (cj + Math.random()) * dx);
      dir.setXYZ(i, (u / sp) * (2 + Math.random() * 3), Math.min(1.6, sp / 8) * (0.5 + Math.random() * 0.7), (v / sp) * (2 + Math.random() * 3));
    }
    pos.needsUpdate = true;
    dir.needsUpdate = true;
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
