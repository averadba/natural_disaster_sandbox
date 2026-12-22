import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SimWorld } from '../../engine/environment/rasterize';
import { runtime } from '../../simulation/runtime';
import { useUi } from '../../state/uiStore';
import { createDynamicWaterMaterial, createStateTexture, createStaticOceanMaterial } from '../materials/waterMaterial';
import type { AtmosphereState } from '../scene/atmosphere';

interface Props {
  simWorld: SimWorld;
  atmosphere: AtmosphereState;
  quality: 'basic' | 'standard' | 'high';
  turbulence: number;
  oceanDepth: number;
  muddy: boolean;
}

function applyAtmosphere(mat: THREE.ShaderMaterial, a: AtmosphereState) {
  const u = mat.uniforms;
  (u.uSunDir.value as THREE.Vector3).copy(a.sunDir);
  (u.uSunColor.value as THREE.Color).copy(a.sunColor);
  (u.uSkyTop.value as THREE.Color).copy(a.skyTop);
  (u.uSkyHorizon.value as THREE.Color).copy(a.horizon);
  u.uLight.value = a.light;
}

/** Simulated water surface over the domain plus a static animated ocean to the horizon. */
export function Water({ simWorld, atmosphere, quality, turbulence, oceanDepth, muddy }: Props) {
  const { n, dx, size } = simWorld.grid;
  const half = size / 2;
  const texture = useMemo(() => createStateTexture(n), [n]);
  const material = useMemo(() => createDynamicWaterMaterial(texture, n, dx, half), [texture, n, dx, half]);
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(size - dx, size - dx, n - 1, n - 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [size, dx, n]);
  const oceanMaterial = useMemo(() => createStaticOceanMaterial(oceanDepth), [oceanDepth]);
  const oceanGeometry = useMemo(() => {
    const e = 30000;
    const shape = new THREE.Shape([new THREE.Vector2(-e, -e), new THREE.Vector2(e, -e), new THREE.Vector2(e, e), new THREE.Vector2(-e, e)]);
    const h = half - dx / 2;
    shape.holes.push(new THREE.Path([new THREE.Vector2(-h, -h), new THREE.Vector2(-h, h), new THREE.Vector2(h, h), new THREE.Vector2(h, -h)]));
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [half, dx]);
  const lastVersion = useRef(-1);
  const ocean = useRef<THREE.Mesh>(null);

  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => oceanMaterial.dispose(), [oceanMaterial]);
  useEffect(() => () => oceanGeometry.dispose(), [oceanGeometry]);

  useEffect(() => {
    applyAtmosphere(material, atmosphere);
    applyAtmosphere(oceanMaterial, atmosphere);
    const q = quality === 'basic' ? 0 : quality === 'standard' ? 0.7 : 1;
    material.uniforms.uQuality.value = q;
    oceanMaterial.uniforms.uQuality.value = q;
    // Mudflows are far browner than flood water.
    material.uniforms.uLahar.value = muddy ? 1 : 0;
    if (muddy) (material.uniforms.uMud.value as THREE.Color).setRGB(0.09, 0.055, 0.03);
    material.uniforms.uChop.value = 0.15 + 0.5 * turbulence;
  }, [atmosphere, material, oceanMaterial, quality, turbulence, muddy]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    material.uniforms.uTime.value = t;
    oceanMaterial.uniforms.uTime.value = t;
    material.uniforms.uLight.value = oceanMaterial.uniforms.uLight.value = atmosphere.light * (1 - 0.8 * runtime.dim);
    const snap = runtime.snapshot;
    // The unsimulated ocean follows storm surge so no step appears at the domain edge.
    if (ocean.current) ocean.current.position.y = (snap?.weather?.seaLevel ?? 0) - 0.05;
    if (snap && snap.n === n && runtime.snapshotVersion !== lastVersion.current) {
      lastVersion.current = runtime.snapshotVersion;
      (texture.image.data as Float32Array).set(snap.field);
      texture.needsUpdate = true;
    }
    const ui = useUi.getState();
    material.uniforms.uMode.value = ui.overlay === 'depth' ? 1 : ui.overlay === 'velocity' ? 2 : 0;
    material.uniforms.uOverlayOpacity.value = ui.overlayOpacity;
    material.uniforms.uShowLine.value = ui.showInundationLine ? 1 : 0;
  });

  return (
    <group>
      <mesh geometry={geometry} material={material} name="water" renderOrder={2} frustumCulled={false} />
      <mesh ref={ocean} geometry={oceanGeometry} material={oceanMaterial} position={[0, -0.05, 0]} renderOrder={1} />
    </group>
  );
}
