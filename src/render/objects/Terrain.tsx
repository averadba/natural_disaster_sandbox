import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { World } from '../../engine/environment/types';
import { coneFraction } from '../../engine/terrain/volcano';
import { runtime } from '../../simulation/runtime';
import { ASH_GLSL, ashCover, coverFor } from '../materials/ashUniforms';
import { paintGroundTexture } from './groundTexture';

const OUTER_SIZE = 9000;
const OUTER_SEGMENTS = 180; // 50 m spacing, aligned with the ±800 m domain edge

function outerColor(h: number, out: THREE.Color): THREE.Color {
  if (h < 0) return out.setRGB(0.55, 0.5, 0.38);
  if (h < 1.5) return out.setRGB(0.78, 0.72, 0.56);
  if (h < 25) return out.setRGB(0.33, 0.44, 0.26);
  return out.setRGB(0.42, 0.45, 0.36);
}

/** Terrain that turns grey where ash has settled: per cell inside the domain, uniformly outside. */
function createAshMaterial(params: THREE.MeshStandardMaterialParameters, map: THREE.Texture | null): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial(params);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAsh = map ? { value: map } : ashCover;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = vec2(uv.x, 1.0 - uv.y);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vGround; uniform ${map ? 'sampler2D' : 'float'} uAsh;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, ${ASH_GLSL}, 0.94 * ${map ? 'texture2D(uAsh, vGround).r' : 'uAsh'});`);
  };
  mat.customProgramCacheKey = () => (map ? 'ash-map' : 'ash-uniform');
  return mat;
}

function createAshTexture(n: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(n * n), n, n, THREE.RedFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

interface Props {
  world: World;
  textureSize: number;
  receiveShadow: boolean;
}

/** Detailed textured terrain over the simulation domain plus a coarse surrounding landscape. */
export function Terrain({ world, textureSize, receiveShadow }: Props) {
  const L = world.size;
  const inner = useMemo(() => {
    const seg = 320;
    const g = new THREE.PlaneGeometry(L, L, seg, seg);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, world.terrain.height(pos.getX(i), pos.getZ(i)));
    g.computeVertexNormals();
    return g;
  }, [world, L]);

  const texture = useMemo(() => paintGroundTexture(world, textureSize), [world, textureSize]);

  const outer = useMemo(() => {
    const g = new THREE.PlaneGeometry(OUTER_SIZE, OUTER_SIZE, OUTER_SEGMENTS, OUTER_SEGMENTS);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const half = L / 2;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const inside = Math.abs(x) < half - 1 && Math.abs(z) < half - 1;
      const h = world.terrain.height(x, z);
      pos.setY(i, inside ? -120 : h);
      outerColor(h, c);
      if (world.volcano && coneFraction(world.volcano, x, z) < 0.6) c.setRGB(0.08, 0.06, 0.055);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [world, L]);

  const n = runtime.simWorld?.grid.n ?? 1;
  const ash = useMemo(() => createAshTexture(n), [n]);
  const innerMat = useMemo(() => createAshMaterial({ map: texture, roughness: 0.95, metalness: 0 }, ash), [texture, ash]);
  const outerMat = useMemo(() => createAshMaterial({ vertexColors: true, roughness: 1, metalness: 0 }, null), []);
  const ashVersion = useRef(-1);
  useFrame(() => {
    if (ashVersion.current === runtime.ashVersion) return;
    ashVersion.current = runtime.ashVersion;
    const data = ash.image.data as Uint8Array;
    const src = runtime.ash;
    for (let k = 0; k < data.length; k++) data[k] = src && src.length === data.length ? 255 * coverFor(src[k]) : 0;
    ash.needsUpdate = true;
  });
  useEffect(() => () => ash.dispose(), [ash]);
  useEffect(() => () => innerMat.dispose(), [innerMat]);
  useEffect(() => () => outerMat.dispose(), [outerMat]);
  useEffect(() => () => inner.dispose(), [inner]);
  useEffect(() => () => outer.dispose(), [outer]);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group>
      <mesh geometry={inner} material={innerMat} receiveShadow={receiveShadow} name="terrain" />
      <mesh geometry={outer} material={outerMat} receiveShadow={false} />
    </group>
  );
}
