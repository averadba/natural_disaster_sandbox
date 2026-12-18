import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { World } from '../../engine/environment/types';
import { paintGroundTexture } from './groundTexture';

const OUTER_SIZE = 9000;
const OUTER_SEGMENTS = 180; // 50 m spacing, aligned with the ±800 m domain edge

function outerColor(h: number, out: THREE.Color): THREE.Color {
  if (h < 0) return out.setRGB(0.55, 0.5, 0.38);
  if (h < 1.5) return out.setRGB(0.78, 0.72, 0.56);
  if (h < 25) return out.setRGB(0.33, 0.44, 0.26);
  return out.setRGB(0.42, 0.45, 0.36);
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
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [world, L]);

  useEffect(() => () => inner.dispose(), [inner]);
  useEffect(() => () => outer.dispose(), [outer]);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group>
      <mesh geometry={inner} receiveShadow={receiveShadow} name="terrain">
        <meshStandardMaterial map={texture} roughness={0.95} metalness={0} />
      </mesh>
      <mesh geometry={outer} receiveShadow={false}>
        <meshStandardMaterial vertexColors roughness={1} metalness={0} />
      </mesh>
    </group>
  );
}
