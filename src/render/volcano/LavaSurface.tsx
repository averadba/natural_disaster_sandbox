import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { World } from '../../engine/environment/types';
import type { SimWorld } from '../../engine/environment/rasterize';
import { runtime } from '../../simulation/runtime';
import { useUi } from '../../state/uiStore';
import type { AtmosphereState } from '../scene/atmosphere';

const VERTEX = /* glsl */ `
  uniform sampler2D uLava; uniform float uHalf; uniform float uDx; uniform int uN;
  attribute float aGround;
  varying vec3 vWorld; varying float vThick; varying float vHeat;
  #include <fog_pars_vertex>
  vec2 cell(ivec2 c) { return texelFetch(uLava, clamp(c, ivec2(0), ivec2(uN - 1)), 0).rg; }
  void main() {
    // Manual bilinear filtering: float textures are not filterable everywhere.
    vec2 g = (position.xz + uHalf) / uDx - 0.5;
    ivec2 c = ivec2(floor(g));
    vec2 f = g - floor(g);
    vec2 s = mix(mix(cell(c), cell(c + ivec2(1, 0)), f.x), mix(cell(c + ivec2(0, 1)), cell(c + ivec2(1, 1)), f.x), f.y);
    vThick = s.x;
    vHeat = s.y;
    vec4 world = modelMatrix * vec4(position.x, aGround + s.x + 0.35 * smoothstep(0.0, 0.4, s.x) - 0.3, position.z, 1.0);
    vWorld = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const FRAGMENT = /* glsl */ `
  uniform float uTime; uniform vec3 uSunDir; uniform float uLight; uniform int uMode; uniform float uOpacity;
  varying vec3 vWorld; varying float vThick; varying float vHeat;
  #include <fog_pars_fragment>
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  vec3 turbo(float x) {
    const vec4 r4 = vec4(0.13572138, 4.61539260, -42.66032258, 132.13108234);
    const vec4 g4 = vec4(0.09140261, 2.19418839, 4.84296658, -14.18503333);
    const vec4 b4 = vec4(0.10667330, 12.64194608, -60.58204836, 110.36276771);
    vec4 v4 = vec4(1.0, x, x * x, x * x * x);
    vec2 v2 = v4.zw * v4.z;
    return clamp(vec3(dot(v4, r4) + dot(v2, vec2(-152.94239396, 59.28637943)), dot(v4, g4) + dot(v2, vec2(4.27729857, 2.82956604)), dot(v4, b4) + dot(v2, vec2(-89.90310912, 27.34824973))), 0.0, 1.0);
  }
  void main() {
    vec2 q = vWorld.xz;
    float grain = vnoise(q * 0.45) * 0.6 + vnoise(q * 1.7) * 0.4;
    // Break up the edge so it does not follow the grid.
    if (vThick < 0.1 + 0.18 * grain) discard;
    vec3 N = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (N.y < 0.0) N = -N;
    N = normalize(N + vec3(vnoise(q * 0.9) - 0.5, 0.0, vnoise(q * 0.9 + 31.0) - 0.5) * 0.9);
    vec3 rock = mix(vec3(0.028, 0.026, 0.027), vec3(0.075, 0.066, 0.062), grain);
    vec3 col = rock * (0.4 + 1.6 * max(dot(N, uSunDir), 0.0)) * uLight;
    float heat = clamp(vHeat, 0.0, 1.0);
    // Glowing cracks between rafts of crust; the hotter the lava, the less crust there is.
    vec2 flow = vec2(0.0, -uTime * 0.12 * heat);
    float ridge = 1.0 - abs(vnoise(q * 0.16 + flow) * 2.0 - 1.0);
    ridge = max(ridge, 1.0 - abs(vnoise(q * 0.43 + 9.0 + flow * 1.7) * 2.0 - 1.0));
    float crack = smoothstep(0.94 - 0.3 * heat * heat * heat, 1.0 - 0.12 * heat, ridge);
    vec3 glow = mix(vec3(0.6, 0.02, 0.0), vec3(1.0, 0.11, 0.004), smoothstep(0.15, 0.6, heat));
    glow = mix(glow, vec3(1.0, 0.22, 0.015), smoothstep(0.7, 1.0, heat));
    col += glow * (crack * 1.4 + 0.22 * heat * heat) * smoothstep(-0.05, 0.35, vHeat);
    if (uMode == 1) col = mix(col, turbo(clamp(vThick / 10.0, 0.0, 1.0)), uOpacity);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

interface Props {
  world: World;
  simWorld: SimWorld;
  atmosphere: AtmosphereState;
}

/** Lava surface displaced by the simulated thickness and coloured by the simulated temperature. */
export function LavaSurface({ world, simWorld, atmosphere }: Props) {
  const { n, dx, size } = simWorld.grid;
  const { geometry, material, texture } = useMemo(() => {
    const seg = 2 * n;
    const g = new THREE.PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const ground = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) ground[i] = world.terrain.height(pos.getX(i), pos.getZ(i));
    g.setAttribute('aGround', new THREE.BufferAttribute(ground, 1));
    const t = new THREE.DataTexture(new Float32Array(n * n * 2), n, n, THREE.RGFormat, THREE.FloatType);
    t.needsUpdate = true;
    const m = new THREE.ShaderMaterial({
      fog: true,
      side: THREE.DoubleSide,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uLava: { value: t },
        uHalf: { value: size / 2 },
        uDx: { value: dx },
        uN: { value: n },
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uLight: { value: 1 },
        uMode: { value: 0 },
        uOpacity: { value: 1 },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    });
    return { geometry: g, material: m, texture: t };
  }, [world, n, dx, size]);
  useEffect(() => () => { geometry.dispose(); material.dispose(); texture.dispose(); }, [geometry, material, texture]);

  const last = useRef(-1);
  useFrame((state) => {
    const u = material.uniforms;
    const ui = useUi.getState();
    u.uTime.value = state.clock.elapsedTime;
    (u.uSunDir.value as THREE.Vector3).copy(atmosphere.sunDir);
    u.uLight.value = atmosphere.light * (1 - 0.8 * runtime.dim);
    u.uMode.value = ui.overlay === 'lava' ? 1 : 0;
    u.uOpacity.value = ui.overlayOpacity;
    const lava = runtime.snapshot?.volcano?.lava;
    if (!lava || lava.length !== n * n * 2 || last.current === runtime.snapshotVersion) return;
    last.current = runtime.snapshotVersion;
    (texture.image.data as Float32Array).set(lava);
    texture.needsUpdate = true;
  });
  return <mesh geometry={geometry} material={material} frustumCulled={false} name="lava" />;
}
