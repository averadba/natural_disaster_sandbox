import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clamp } from '../../core/math';
import type { World, VolcanoShape } from '../../engine/environment/types';
import type { SimWorld } from '../../engine/environment/rasterize';
import { BOMB_STRIDE } from '../../engine/volcanic/Bombs';
import { runtime } from '../../simulation/runtime';
import { useConfig } from '../../state/configStore';
import { useSim } from '../../state/simStore';
import type { AtmosphereState } from '../scene/atmosphere';
import { createPuffMaterial, PuffPool } from './puffs';

/** The column is drawn at a fraction of its real height so that it fits the view. */
const visibleHeight = (km: number) => 220 + 46 * km;

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }`;

/** Rising ash column that bends with the wind and spreads into an umbrella. Visual effect only. */
function AshColumn({ vent, density, atmosphere }: { vent: THREE.Vector3; density: number; atmosphere: AtmosphereState }) {
  const count = Math.round(1700 * density);
  const { geometry, material } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uVent: { value: vent }, uTop: { value: 300 }, uStrength: { value: 0 }, uWind: { value: new THREE.Vector2() }, uScale: { value: 500 }, uLight: { value: 1 }, uGlow: { value: 0 } },
      vertexShader: `
        uniform float uTime, uTop, uStrength, uScale; uniform vec3 uVent; uniform vec2 uWind;
        attribute vec4 aSeed;
        varying float vAlpha, vRise, vSeed, vLow;
        void main() {
          float p = fract(aSeed.x + uTime * (0.028 + 0.012 * aSeed.w));
          float rise = 1.0 - pow(1.0 - p, 2.1);
          float y = uTop * rise;
          float ang = aSeed.y * 6.2832;
          float spread = 14.0 + 0.13 * y + smoothstep(0.72, 1.0, p) * uTop * 0.55;
          vec3 pos = uVent + vec3(cos(ang), 0.0, sin(ang)) * spread * sqrt(aSeed.z);
          pos.y += y + (aSeed.w - 0.5) * 0.1 * y;
          pos.xz += uWind * uTop * p * p;
          vRise = rise; vSeed = aSeed.w * 40.0; vLow = exp(-y / 70.0);
          // Fewer puffs when the eruption is weak.
          float alive = step(aSeed.z * 0.98, sqrt(uStrength));
          vAlpha = alive * smoothstep(0.0, 0.04, p) * smoothstep(1.0, 0.75, p) * 0.75;
          vec4 mv = viewMatrix * vec4(pos, 1.0);
          float size = mix(46.0, 0.3 * uTop, pow(rise, 1.2)) * (0.7 + 0.6 * aSeed.y);
          gl_PointSize = clamp(uScale * size / max(1.0, -mv.z), 1.0, 700.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uLight, uGlow;
        varying float vAlpha, vRise, vSeed, vLow;
        ${NOISE}
        void main() {
          if (vAlpha < 0.01) discard;
          vec2 c = gl_PointCoord - 0.5;
          float n = vnoise(gl_PointCoord * 5.0 + vSeed) * 0.6 + vnoise(gl_PointCoord * 11.0 - vSeed) * 0.4;
          float a = smoothstep(0.5, 0.18, length(c) + (n - 0.5) * 0.28) * vAlpha;
          if (a < 0.01) discard;
          float lit = 0.5 + 0.5 * (-c.y * 1.6) + (n - 0.5) * 0.7;
          vec3 col = mix(vec3(0.2, 0.18, 0.17), vec3(0.52, 0.5, 0.48), vRise * 0.75) * (0.5 + 0.7 * lit) * uLight;
          col += vec3(1.0, 0.32, 0.06) * vLow * uGlow * (0.5 + n);
          gl_FragColor = vec4(col, a);
        }`,
    });
    return { geometry: g, material: m };
  }, [count, vent]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame((state) => {
    const v = runtime.snapshot?.volcano;
    const u = material.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    u.uScale.value = pixelScale(state.camera, state.gl);
    u.uStrength.value = v ? v.explosivity * clamp(v.columnHeight / 6, 0.15, 1) : 0;
    u.uTop.value = visibleHeight(v?.columnHeight ?? 0);
    u.uLight.value = (0.25 + 0.85 * atmosphere.light) * (1 - 0.45 * runtime.dim);
    u.uGlow.value = v ? 0.9 * Math.max(v.explosivity, v.effusion * 0.7) : 0;
    const w = v ? (0.75 * v.windSpeed) / 15 : 0;
    (u.uWind.value as THREE.Vector2).set(Math.sin(v?.windHeading ?? 0) * w, -Math.cos(v?.windHeading ?? 0) * w);
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={6} />;
}

/** Pixels covered by one metre at a distance of one metre. */
function pixelScale(camera: THREE.Camera, gl: THREE.WebGLRenderer): number {
  return camera.projectionMatrix.elements[5] * 0.5 * gl.domElement.height;
}

/** Incandescent spray above a vent. Visual effect only; `strength` reads the simulated activity. */
function Fountain({ vent, density, strength }: { vent: THREE.Vector3; density: number; strength: () => number }) {
  const count = Math.round(700 * density);
  const { geometry, material } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uVent: { value: vent }, uStrength: { value: 0 }, uScale: { value: 500 } },
      vertexShader: `
        uniform float uTime, uStrength, uScale; uniform vec3 uVent; attribute vec4 aSeed;
        varying float vAlpha, vAge;
        void main() {
          float speed = (22.0 + 26.0 * aSeed.w) * sqrt(uStrength);
          float flight = max(0.5, 2.0 * speed / 9.81);
          float t = fract(aSeed.x + uTime / flight) * flight;
          float ang = aSeed.y * 6.2832;
          vec3 pos = uVent + vec3(cos(ang), 0.0, sin(ang)) * (2.0 + speed * 0.3 * aSeed.z * t);
          pos.y += speed * t - 4.905 * t * t;
          vAge = t / flight;
          vAlpha = step(0.03, uStrength) * (1.0 - vAge * 0.7);
          vec4 mv = viewMatrix * vec4(pos, 1.0);
          gl_PointSize = clamp(uScale * (1.2 + 1.8 * aSeed.z) / max(1.0, -mv.z), 1.5, 40.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vAlpha, vAge;
        void main() {
          float d = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
          vec3 col = mix(vec3(1.0, 0.75, 0.3), vec3(0.9, 0.16, 0.02), vAge);
          gl_FragColor = vec4(col, vAlpha * d);
        }`,
    });
    return { geometry: g, material: m };
  }, [count, vent]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.elapsedTime;
    material.uniforms.uStrength.value = strength();
    material.uniforms.uScale.value = pixelScale(state.camera, state.gl);
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={7} />;
}

const MAX_VISIBLE_BOMBS = 160;

/** Airborne bombs at their simulated positions (drawn larger than life so they can be seen). */
function BombMeshes() {
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.42, 0.08) }), MAX_VISIBLE_BOMBS);
    m.count = 0;
    m.frustumCulled = false;
    return m;
  }, []);
  useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); mesh.dispose(); }, [mesh]);
  const last = useRef(-1);
  const m = useMemo(() => new THREE.Matrix4(), []);
  useFrame(() => {
    if (last.current === runtime.snapshotVersion) return;
    last.current = runtime.snapshotVersion;
    const bombs = runtime.snapshot?.volcano?.bombs;
    const count = bombs ? Math.min(MAX_VISIBLE_BOMBS, bombs.length / BOMB_STRIDE) : 0;
    for (let i = 0; i < count && bombs; i++) {
      const o = i * BOMB_STRIDE;
      const s = 1 + 1.6 * bombs[o + 3];
      mesh.setMatrixAt(i, m.makeScale(s, s, s).setPosition(bombs[o], bombs[o + 1], bombs[o + 2]));
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={mesh} />;
}

/** Clouds of pyroclastic flows, steam where lava meets water, and fires, placed by simulation state. */
function FlowClouds({ world, simWorld, density, atmosphere }: { world: World; simWorld: SimWorld; density: number; atmosphere: AtmosphereState }) {
  const count = Math.round(3400 * density);
  const { pool, geometry, material } = useMemo(() => {
    const p = new PuffPool(count);
    return { pool: p, geometry: p.geometry, material: createPuffMaterial() };
  }, [count]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  const sources = useRef({ version: -1, current: [] as number[], steam: [] as number[], fires: [] as number[] });
  const { n, dx, size } = simWorld.grid;

  useFrame((state, delta) => {
    if (count === 0) return;
    const dt = Math.min(delta, 0.05);
    const v = runtime.snapshot?.volcano;
    const src = sources.current;
    const sim = useSim.getState();
    if (src.version !== runtime.snapshotVersion) {
      src.version = runtime.snapshotVersion;
      src.current = [];
      src.steam = [];
      src.fires = [];
      if (runtime.snapshot?.time === 0) pool.clear();
      if (v) {
        const pdc = v.pyroclastic;
        if (pdc) for (let k = 0; k < n * n; k++) if (pdc[k * 3] > 0.25) src.current.push(k);
        for (let k = 0; k < n * n; k++) if (!simWorld.land[k] && v.lava[k * 2] > 0.2 && v.lava[k * 2 + 1] > -0.4) src.steam.push(k);
        for (let b = 0; b < v.burning.length; b++) if (v.burning[b]) src.fires.push(b);
      }
    }
    const rand = Math.random;
    const at = (k: number): [number, number] => [-size / 2 + ((k % n) + rand()) * dx, -size / 2 + (Math.floor(k / n) + rand()) * dx];
    const running = sim.status === 'running';
    const speed = running ? sim.speed : 0;
    if (v && running) {
      const wx = Math.sin(v.windHeading) * v.windSpeed * 0.3;
      const wz = -Math.cos(v.windHeading) * v.windSpeed * 0.3;
      const pdc = v.pyroclastic;
      const clouds = pdc && src.current.length ? Math.ceil(count * dt * 0.4) : 0;
      for (let i = 0; i < clouds && pdc; i++) {
        const k = src.current[(rand() * src.current.length) | 0];
        const [x, z] = at(k);
        const depth = pdc[k * 3];
        const shade = 0.52 + 0.2 * rand();
        // Near the ground the cloud moves with the current; higher up it lags and rises.
        const lag = 0.35 + 0.45 * rand();
        pool.spawn(x, simWorld.bed[k] + rand() * Math.min(25, depth + 6), z, pdc[k * 3 + 1] * speed * lag, 3 + 5 * rand(), pdc[k * 3 + 2] * speed * lag, 2 + 2.2 * rand(), 22 + 12 * rand(), 48 + 34 * rand(), [shade, shade * 0.95, shade * 0.89], 0.78, 0);
      }
      const steam = Math.min(src.steam.length, 40) * dt * 6;
      for (let i = 0; i < steam || (i === 0 && rand() < steam); i++) {
        const [x, z] = at(src.steam[(rand() * src.steam.length) | 0]);
        pool.spawn(x, 1, z, wx, 9 + 6 * rand(), wz, 4 + 3 * rand(), 8, 45 + 25 * rand(), [0.86, 0.88, 0.9], 0.4, 0);
      }
      const flames = Math.min(src.fires.length, 120) * dt * 9 * Math.max(0.35, density);
      for (let i = 0; i + rand() < flames; i++) {
        const b = world.buildings[src.fires[(rand() * src.fires.length) | 0]];
        const x = b.x + (rand() - 0.5) * b.w;
        const z = b.z + (rand() - 0.5) * b.d;
        const top = b.baseY + b.h * (0.5 + 0.5 * rand());
        if (rand() < 0.6) pool.spawn(x, top, z, wx * 0.3, 5 + 5 * rand(), wz * 0.3, 0.5 + 0.6 * rand(), 7, 2.5, [1, 0.42, 0.1], 0.9, 1);
        else pool.spawn(x, top + 3, z, wx, 7 + 5 * rand(), wz, 3 + 3 * rand(), 6, 30 + 18 * rand(), [0.1, 0.095, 0.09], 0.45, 0);
      }
    }
    pool.update(dt);
    material.uniforms.uScale.value = pixelScale(state.camera, state.gl);
    material.uniforms.uLight.value = (0.25 + 0.85 * atmosphere.light) * (1 - 0.25 * runtime.dim);
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={5} />;
}

/** Ash drifting down around the camera, as thick as the simulated ashfall. Visual effect only. */
function AshFlakes({ density }: { density: number }) {
  const count = Math.round(6000 * density);
  const { geometry, material } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = Math.random() * 160;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector2() }, uOpacity: { value: 0 } },
      vertexShader: `
        uniform float uTime; uniform vec3 uCam; uniform vec2 uWind;
        void main() {
          vec3 p = position + vec3(uWind.x, -5.0, uWind.y) * uTime;
          p.x += 2.0 * sin(uTime * 0.7 + position.z);
          p = mod(p - uCam + 80.0, 160.0) - 80.0 + uCam;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(110.0 / -mv.z, 1.0, 5.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform float uOpacity; void main() { gl_FragColor = vec4(0.62, 0.6, 0.58, uOpacity); }`,
    });
    return { geometry: g, material: m };
  }, [count]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame((state) => {
    const w = runtime.snapshot?.weather;
    material.uniforms.uTime.value = state.clock.elapsedTime;
    (material.uniforms.uCam.value as THREE.Vector3).copy(state.camera.position);
    (material.uniforms.uWind.value as THREE.Vector2).set(w?.windX ?? 0, w?.windZ ?? 0);
    material.uniforms.uOpacity.value = 0.75 * Math.sqrt(runtime.dim);
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={4} />;
}

/** Orange light cast by the vent. */
function VentLight({ vent }: { vent: THREE.Vector3 }) {
  const light = useRef<THREE.PointLight>(null);
  useFrame((state) => {
    const v = runtime.snapshot?.volcano;
    if (!light.current) return;
    const flicker = 0.85 + 0.15 * Math.sin(state.clock.elapsedTime * 9) * Math.sin(state.clock.elapsedTime * 5.3);
    light.current.intensity = v ? 900 * flicker * Math.max(v.explosivity * 0.7, v.effusion) : 0;
  });
  return <pointLight ref={light} position={[vent.x, vent.y + 45, vent.z]} color={0xff6a20} intensity={0} distance={700} decay={1.3} />;
}

interface Props {
  world: World;
  simWorld: SimWorld;
  volcano: VolcanoShape;
  density: number;
  atmosphere: AtmosphereState;
}

/** Everything airborne in an eruption. */
export function EruptionEffects({ world, simWorld, volcano, density, atmosphere }: Props) {
  const fissure = useConfig((s) => s.params.fissureDistance ?? 0);
  const summit = useMemo(() => new THREE.Vector3(volcano.x, world.terrain.height(volcano.x, volcano.z) + 6, volcano.z), [world, volcano]);
  const lavaVent = useMemo(() => {
    if (fissure <= 0) return summit;
    const x = volcano.x + Math.sin(volcano.breachHeading) * fissure;
    const z = volcano.z - Math.cos(volcano.breachHeading) * fissure;
    return new THREE.Vector3(x, world.terrain.height(x, z) + 1, z);
  }, [world, volcano, summit, fissure]);
  return (
    <>
      <AshColumn vent={summit} density={density} atmosphere={atmosphere} />
      <Fountain vent={summit} density={density} strength={() => runtime.snapshot?.volcano?.explosivity ?? 0} />
      <Fountain vent={lavaVent} density={density * 0.6} strength={() => 0.45 * (runtime.snapshot?.volcano?.effusion ?? 0)} />
      <BombMeshes />
      <FlowClouds world={world} simWorld={simWorld} density={density} atmosphere={atmosphere} />
      <AshFlakes density={density} />
      <VentLight vent={lavaVent} />
    </>
  );
}
